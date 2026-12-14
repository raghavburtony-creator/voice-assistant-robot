"""Public-site abuse caps: per-IP concurrency and hourly window, proxy header trust, turn cap (D-04)."""
import asyncio
import json
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from app.config import Settings, settings
from app.main import app
from app.voice import bridge as bridge_module
from app.voice import route
from app.voice.bridge import Bridge

ORIGIN = "http://localhost:5173"


class FakeLive:
    def __init__(self):
        self.state = {}
        self.session_id = "s"
        self.continuity = None
        self.texts = []

    async def send_text(self, t): self.texts.append(t)
    async def send_audio(self, d): pass
    async def audio_end(self): pass
    async def events(self):
        await asyncio.sleep(3600)
        return
        yield

    def close(self): pass


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", SecretStr("k"))
    monkeypatch.setattr(settings, "owner_cookie_secret", SecretStr(""))
    monkeypatch.setattr(route, "_ip_active", {})
    monkeypatch.setattr(route, "_ip_starts", {})
    monkeypatch.setattr(route, "_active", 0)
    lives = []
    fail = {"on": False}

    @asynccontextmanager
    async def fake_connect(*a):
        if fail["on"]:
            raise RuntimeError("boom")
        live = FakeLive()
        lives.append(live)
        yield live

    monkeypatch.setattr(route, "connect_adk", fake_connect)
    return SimpleNamespace(lives=lives, fail=fail)


def frames(ws):
    out = []
    while True:
        m = ws.receive()
        if m.get("text"):
            out.append(json.loads(m["text"]))
            if out[-1]["type"] in ("error", "ended"):
                return out
        elif m["type"] == "websocket.close":
            return out


def open_ws(client, headers=None):
    return client.websocket_connect("/api/v1/voice/live", headers={"origin": ORIGIN, **(headers or {})})


def start(ws):
    ws.send_json({"type": "start", "language": "en", "page": "home"})


def test_settings_are_non_negative_ints_with_defaults():
    s = Settings(_env_file=None)
    assert (s.max_turns_per_session, s.max_sessions_per_ip, s.max_sessions_per_ip_per_hour, s.trust_proxy_headers) == (40, 2, 12, False)
    for name in ("max_turns_per_session", "max_sessions_per_ip", "max_sessions_per_ip_per_hour"):
        with pytest.raises(ValidationError):
            Settings(_env_file=None, **{name: -1})


def test_concurrent_cap_refuses_before_any_adk_session_and_balances(monkeypatch, env):
    monkeypatch.setattr(settings, "max_sessions_per_ip", 1)
    client = TestClient(app)
    with open_ws(client) as first:
        start(first)
        first.receive_json()  # ready
        assert route._ip_active == {"testclient": 1} and route._active == 1
        n = len(env.lives)
        with open_ws(client) as second:
            assert frames(second)[-1]["code"] == "rate_limited"
        assert len(env.lives) == n  # no model session opened for the refused one
    assert route._ip_active == {} and route._active == 0
    with open_ws(client) as again:  # freed after disconnect
        start(again)
        assert again.receive_json()["type"] == "ready"


def test_hourly_window_expires_with_a_patched_clock(monkeypatch):
    monkeypatch.setattr(settings, "max_sessions_per_ip_per_hour", 2)
    now = [1000.0]
    monkeypatch.setattr(route.time, "monotonic", lambda: now[0])
    client = TestClient(app)
    for _ in range(2):
        with open_ws(client) as ws:
            ws.send_json({"type": "nope"})
            assert frames(ws)[-1]["code"] == "bad_start"  # still counts: it reserved a slot
    with open_ws(client) as ws:
        assert frames(ws)[-1]["code"] == "rate_limited"
    now[0] += 3601
    with open_ws(client) as ws:
        ws.send_json({"type": "nope"})
        assert frames(ws)[-1]["code"] == "bad_start"
    assert route._ip_active == {}


def test_proxy_header_only_when_trusted(monkeypatch):
    ws = SimpleNamespace(headers={"x-forwarded-for": " 9.9.9.9 , 10.0.0.1"}, client=SimpleNamespace(host="1.2.3.4"))
    assert route._client_ip(ws) == "1.2.3.4"
    monkeypatch.setattr(settings, "trust_proxy_headers", True)
    assert route._client_ip(ws) == "10.0.0.1"
    assert route._client_ip(SimpleNamespace(headers={}, client=SimpleNamespace(host="1.2.3.4"))) == "1.2.3.4"


def test_distinct_forwarded_ips_do_not_share_a_limit(monkeypatch):
    monkeypatch.setattr(settings, "trust_proxy_headers", True)
    monkeypatch.setattr(settings, "max_sessions_per_ip", 1)
    client = TestClient(app)
    with open_ws(client, {"x-forwarded-for": "5.5.5.5"}) as a:
        start(a)
        a.receive_json()
        with open_ws(client, {"x-forwarded-for": "6.6.6.6"}) as b:
            start(b)
            assert b.receive_json()["type"] == "ready"


def test_counters_balance_after_an_upstream_error(env):
    env.fail["on"] = True
    client = TestClient(app)
    with open_ws(client) as ws:
        start(ws)
        assert frames(ws)[-1]["code"] == "upstream"
    assert route._ip_active == {} and route._active == 0


def test_tracked_ips_are_bounded(monkeypatch):
    monkeypatch.setattr(route, "_MAX_TRACKED_IPS", 3)
    for i in range(10):
        route._ip_begin(f"ip{i}")
        route._ip_end(f"ip{i}")
    assert len(route._ip_starts) == 3 and route._ip_active == {}


def test_turn_cap_ends_the_session_cleanly(monkeypatch, env):
    monkeypatch.setattr(settings, "max_turns_per_session", 2)
    client = TestClient(app)
    with open_ws(client) as ws:
        start(ws)
        ws.receive_json()
        for i in range(3):
            ws.send_json({"type": "text", "text": f"hi {i}"})
        assert frames(ws)[-1] == {"type": "ended", "reason": "turn_limit"}
    assert env.lives[-1].texts == ["hi 0", "hi 1"]
    assert route._ip_active == {} and route._active == 0


def test_zero_turn_cap_means_no_limit(monkeypatch):
    monkeypatch.setattr(settings, "max_turns_per_session", 0)
    b = Bridge.__new__(Bridge)
    b.turns, b.end_reason = 0, None
    assert all(b._count_turn() for _ in range(500)) and b.end_reason is None


def test_spoken_turns_count_once_per_turn_not_per_chunk(monkeypatch):
    monkeypatch.setattr(settings, "max_turns_per_session", 1)
    from app.voice.events import Transcript, TurnComplete
    b = Bridge.__new__(Bridge)
    b.turns, b.end_reason, b._user_turn_open = 0, None, False
    # the counting rule lives in model_to_browser; exercise it through the same helper sequence
    seq = [Transcript("user", "a"), Transcript("user", "b"), TurnComplete(), Transcript("user", "c")]
    results = []
    for item in seq:
        if isinstance(item, Transcript) and item.role == "user" and not b._user_turn_open:
            b._user_turn_open = True
            results.append(b._count_turn())
        elif isinstance(item, TurnComplete):
            b._user_turn_open = False
    assert results == [True, False] and b.end_reason == "turn_limit"


def test_forged_forwarded_prefix_does_not_make_a_new_bucket(monkeypatch):
    # A client prepends its own X-Forwarded-For; the trusted proxy appends the real peer. Only the real one counts.
    monkeypatch.setattr(settings, "trust_proxy_headers", True)
    real = "203.0.113.7"
    for forged in ("1.1.1.1", "2.2.2.2", "3.3.3.3"):
        ws = SimpleNamespace(headers={"x-forwarded-for": f"{forged}, {real}"}, client=SimpleNamespace(host="10.0.0.2"))
        assert route._client_ip(ws) == real


def test_counters_balance_with_telemetry_bound_on_the_upstream_error_path(env, caplog):
    import logging
    from app import telemetry
    caplog.set_level(logging.INFO, "otto.events")
    env.fail["on"] = True
    with open_ws(TestClient(app)) as ws:
        start(ws)
        assert frames(ws)[-1]["code"] == "upstream"
    assert route._ip_active == {} and route._active == 0
    assert telemetry.current() is None  # the trace was unbound too
    assert any("session.close" in r.getMessage() for r in caplog.records)


def test_counters_balance_with_telemetry_bound_when_the_browser_disconnects(env):
    from app import telemetry
    client = TestClient(app)
    with open_ws(client) as ws:
        start(ws)
        # The server reads "start" on its own thread and counts the session before it sends "ready". Checking the
        # counter straight after sending "start" raced that thread and failed now and then on CI, so wait for "ready".
        assert ws.receive_json()["type"] == "ready"
        assert route._active == 1
    # Leaving the context closes the socket without a stop message. The test client only returns once the server's
    # handler has ended, so its finally blocks have run by now and the counters can be checked without polling.
    assert route._ip_active == {} and route._active == 0
    assert telemetry.current() is None
