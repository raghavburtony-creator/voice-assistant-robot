"""The anonymous per-browser owner cookie (D-34): signing, the endpoints, and the WebSocket seam."""
from __future__ import annotations

import json
from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from app.config import Settings, settings
from app.main import app
from app.voice import bridge as bridge_module, route
from app.voice.continuity import ContinuityContext, owner_from_cookie, sign_owner_cookie
from tests.test_voice import FakeLive, _receive_until_ended

SECRET = "s" * 40
KEY = SECRET.encode()
OID = "ab" * 32
NOW = 2_000_000_000
MAX_AGE = 180 * 86400
ORIGIN = "http://localhost:5173"


def read(cookie: str | None, *, key: bytes = KEY, now: int = NOW, name: str = "otto_owner"):
    return owner_from_cookie({name: cookie} if cookie is not None else {}, key=key, scope="Otto Demo", now=now, max_age=MAX_AGE)


def test_round_trip_is_a_cookie_owner_without_opt_ins():
    ctx = read(sign_owner_cookie(OID, NOW - 5, KEY))
    assert ctx == ContinuityContext("Otto Demo", OID, memory_opt_in=False, tasks_opt_in=False)


def test_tampering_wrong_key_expiry_and_malformed_values_are_rejected():
    good = sign_owner_cookie(OID, NOW, KEY)
    _, _, iat, mac = good.split(".")
    other = "cd" * 32
    assert read(good) is not None
    assert read(good.replace(OID, other)) is None
    assert read(good.replace(f".{iat}.", f".{NOW - 1}.")) is None
    assert read(good[:-2] + ("AA" if mac[-2:] != "AA" else "BB")) is None
    assert read(good, key=b"x" * 40) is None
    assert read(sign_owner_cookie(OID, NOW - MAX_AGE - 1, KEY)) is None
    assert read(sign_owner_cookie(OID, NOW + 10_000, KEY)) is None
    assert read(good + "x" * 200) is None
    assert read("garbage") is None and read("") is None and read(None) is None
    assert read(sign_owner_cookie("ZZ" * 32, NOW, KEY)) is None
    assert read(good, key=b"") is None


def test_secure_cookie_name_is_read_too():
    assert read(sign_owner_cookie(OID, NOW, KEY), name="__Host-otto_owner") is not None


@pytest.fixture
def owner(monkeypatch):
    monkeypatch.setattr(settings, "owner_cookie_secret", SecretStr(SECRET))
    return TestClient(app, base_url="http://localhost")


def set_cookie(r) -> str:
    return r.headers["set-cookie"]


def test_post_mints_a_flagged_cookie_and_never_returns_the_id(owner):
    r = owner.post("/api/v1/voice/owner", headers={"origin": ORIGIN})
    assert r.status_code == 200 and r.json() == {"memory": True}
    header = set_cookie(r).lower()
    assert header.startswith("otto_owner=v1.") and "httponly" in header and "samesite=lax" in header
    assert f"max-age={MAX_AGE}" in header and "secure" not in header
    assert owner.cookies.get("otto_owner").split(".")[1] not in r.text


def test_valid_cookie_is_kept_and_a_stale_one_is_refreshed_with_the_same_id(owner):
    cookie = sign_owner_cookie(OID, int(__import__("time").time()) - 86400, KEY)
    r = owner.post("/api/v1/voice/owner", headers={"origin": ORIGIN}, cookies={"otto_owner": cookie})
    assert r.json() == {"memory": True} and "set-cookie" not in r.headers
    stale = sign_owner_cookie(OID, int(__import__("time").time()) - 40 * 86400, KEY)
    r = owner.post("/api/v1/voice/owner", headers={"origin": ORIGIN}, cookies={"otto_owner": stale})
    new = r.headers["set-cookie"].split(";")[0].split("=", 1)[1]
    assert new != stale and new.split(".")[1] == OID


def test_production_sets_secure_host_prefixed_cookie_and_foreign_origin_is_refused(owner, monkeypatch):
    monkeypatch.setattr(settings, "cors_origins", "https://otto.example")
    r = owner.post("/api/v1/voice/owner", headers={"origin": "https://otto.example"})
    header = set_cookie(r)
    assert header.startswith("__Host-otto_owner=") and "Secure" in header and "Path=/" in header and "Domain" not in header
    assert owner.post("/api/v1/voice/owner", headers={"origin": "https://evil.example"}).status_code == 403
    assert owner.post("/api/v1/voice/owner").status_code == 403
    assert owner.delete("/api/v1/voice/owner", headers={"origin": "https://evil.example"}).status_code == 403


def test_delete_expires_the_cookie(owner):
    r = owner.delete("/api/v1/voice/owner", headers={"origin": ORIGIN})
    assert r.status_code == 200 and "max-age=0" in r.headers["set-cookie"].lower()


def test_empty_secret_is_identity_off(monkeypatch):
    monkeypatch.setattr(settings, "owner_cookie_secret", SecretStr(""))
    r = TestClient(app).post("/api/v1/voice/owner", headers={"origin": ORIGIN})
    assert r.status_code == 204 and "set-cookie" not in r.headers


def test_cors_allows_credentials_and_delete(owner):
    r = owner.options("/api/v1/voice/owner", headers={"origin": ORIGIN, "access-control-request-method": "DELETE"})
    assert r.headers["access-control-allow-credentials"] == "true" and "DELETE" in r.headers["access-control-allow-methods"]
    assert "*" not in settings.cors_origin_list


def test_short_secret_and_bad_samesite_are_rejected():
    with pytest.raises(ValidationError):
        Settings(owner_cookie_secret="short", _env_file=None)
    with pytest.raises(ValidationError):
        Settings(owner_cookie_samesite="bogus", _env_file=None)
    assert Settings(owner_cookie_secret=SECRET, _env_file=None).owner_cookie_max_age_days == 180


class Store:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def __getattr__(self, name):
        def call(*args, **kwargs):
            self.calls.append(name)
            return None
        return call


@pytest.fixture
def ws_env(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", SecretStr("test-key"))
    monkeypatch.setattr(settings, "owner_cookie_secret", SecretStr(SECRET))
    seen: list[FakeLive] = []
    store = Store()
    monkeypatch.setattr(bridge_module, "continuity_store", store)

    @asynccontextmanager
    async def fake_connect(language, page, page_title, detail):
        live = FakeLive()
        seen.append(live)
        try:
            yield live
        finally:
            live.close()

    monkeypatch.setattr(route, "connect_adk", fake_connect)
    return seen, store


def run_ws(headers=None, cookie=None) -> list[str]:
    client = TestClient(app)
    if cookie:
        client.cookies.set("otto_owner", cookie)
    frames = []
    with client.websocket_connect("/api/v1/voice/live", headers={"origin": ORIGIN, **(headers or {})}) as ws:
        ws.send_json({"type": "start", "language": "en", "page": "home"})
        while True:
            message = ws.receive()
            text = message.get("text")
            if text:
                frames.append(text)
                if json.loads(text).get("type") == "ended":
                    return frames
            elif message.get("type") == "websocket.close":
                return frames


def test_ws_cookie_owner_has_identity_but_no_memory_or_task_resume(ws_env):
    seen, store = ws_env
    frames = run_ws(cookie=sign_owner_cookie(OID, int(__import__("time").time()), KEY))
    live = seen[0]
    assert live.continuity.identity == OID and live.continuity.memory_opt_in is False
    assert live.state["memory_enabled"] is False and live.state["memory_context"] == "[]"
    assert store.calls == []
    assert all(OID not in frame for frame in frames)


def test_ws_without_or_with_a_tampered_cookie_has_no_identity(ws_env):
    seen, _ = ws_env
    run_ws()
    good = sign_owner_cookie(OID, int(__import__("time").time()), KEY)
    run_ws(cookie=good[:-3] + "xyz")
    assert [live.continuity for live in seen] == [None, None]


def test_ws_proxy_header_wins_and_keeps_memory_and_task_behaviour(ws_env, monkeypatch):
    seen, store = ws_env
    monkeypatch.setattr(settings, "continuity_trust_proxy", True)
    run_ws(headers={"x-otto-continuity-enabled": "true", "x-otto-continuity-identity": "proxy-id"},
           cookie=sign_owner_cookie(OID, int(__import__("time").time()), KEY))
    live = seen[0]
    assert live.continuity.identity == "proxy-id" and live.continuity.memory_opt_in and live.continuity.tasks_opt_in
    assert live.state["memory_enabled"] is True
    assert "enable" in store.calls and "load" in store.calls


def test_future_iat_beyond_skew_and_oversized_cookie_are_rejected():
    assert read(sign_owner_cookie(OID, NOW + 299, KEY)) is not None
    assert read(sign_owner_cookie(OID, NOW + 301, KEY)) is None
    assert read(sign_owner_cookie(OID, NOW, KEY) + "x" * 200) is None
    assert read(sign_owner_cookie(OID, 0o7, KEY).replace(".7.", ".07.")) is None


def test_production_ignores_a_plain_name_cookie(owner, ws_env, monkeypatch):
    monkeypatch.setattr(settings, "cors_origins", "https://otto.example")
    prod = {"origin": "https://otto.example"}
    cookie = sign_owner_cookie(OID, int(__import__("time").time()) - 40 * 86400, KEY)  # stale: a trusted one would be refreshed
    r = owner.post("/api/v1/voice/owner", headers=prod, cookies={"otto_owner": cookie})
    header = set_cookie(r)
    assert header.startswith("__Host-otto_owner=") and OID not in header  # minted anew, not refreshed with the planted id
    seen, _ = ws_env
    run_ws(headers=prod, cookie=sign_owner_cookie(OID, int(__import__("time").time()), KEY))
    assert seen[0].continuity is None


def test_foreign_origin_delete_with_a_valid_cookie_is_refused_and_keeps_it(owner, monkeypatch):
    monkeypatch.setattr(settings, "cors_origins", "https://otto.example")
    cookie = sign_owner_cookie(OID, int(__import__("time").time()), KEY)
    r = owner.delete("/api/v1/voice/owner", headers={"origin": "https://evil.example"}, cookies={"__Host-otto_owner": cookie})
    assert r.status_code == 403 and "set-cookie" not in r.headers
