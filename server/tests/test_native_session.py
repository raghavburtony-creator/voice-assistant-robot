from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import settings
from app.main import app
from app.voice import route
from app.voice.continuity import ContinuityContext, NativeSessionTicketStore
from tests.test_voice import FakeLive, _receive_until_ended


def test_native_ticket_is_single_use_scoped_and_expires():
    store = NativeSessionTicketStore()
    identity = "a" * 64
    token = store.issue("otto-app", identity, now=100.0)

    result = store.consume(token, "otto-app", now=100.0)
    assert result == ContinuityContext("otto-app", identity, memory_opt_in=False)
    assert store.consume(token, "otto-app", now=100.0) is None

    wrong_scope = store.issue("otto-app", identity, now=200.0)
    assert store.consume(wrong_scope, "another-app", now=200.0) is None
    assert store.consume(wrong_scope, "otto-app", now=200.0) is None

    expired = store.issue("otto-app", identity, now=300.0)
    assert store.consume(expired, "otto-app", now=330.0) is None


def test_native_ticket_refuses_invalid_identity_and_bounds_pending_tickets():
    store = NativeSessionTicketStore(max_pending=1)
    try:
        store.issue("otto-app", "not-an-identity", now=0.0)
        assert False, "invalid owner identity must be rejected"
    except ValueError:
        pass

    store.issue("otto-app", "b" * 64, now=0.0)
    try:
        store.issue("otto-app", "c" * 64, now=0.0)
        assert False, "the pending ticket cap must be enforced"
    except RuntimeError:
        pass


def test_ticket_subprotocol_must_be_the_only_protocol_and_is_consumed_once():
    store = NativeSessionTicketStore()
    token = store.issue("otto-app", "d" * 64, now=1.0)
    ticket_protocol = "otto-session." + token

    identity, selected, present = store.consume_subprotocols([ticket_protocol], "otto-app")
    assert present is True
    assert selected == ticket_protocol
    assert identity is not None and identity.identity == "d" * 64
    assert identity.memory_opt_in is False

    replay, _, present = store.consume_subprotocols([ticket_protocol], "otto-app")
    assert present is True and replay is None


def test_ticket_endpoint_only_issues_tickets_to_loopback_native_requests(monkeypatch):
    store = NativeSessionTicketStore()
    monkeypatch.setattr(route, "native_session_tickets", store)
    identity = "e" * 64
    client = TestClient(app, client=("127.0.0.1", 43120))

    response = client.post("/api/v1/voice/native-session-ticket", json={"identity": identity})
    assert response.status_code == 200
    ticket = response.json()["ticket"]
    assert len(ticket) >= 40
    assert identity not in response.text
    assert store.consume(ticket, settings.app_name) is not None

    browser = client.post(
        "/api/v1/voice/native-session-ticket",
        json={"identity": identity},
        headers={"origin": "https://example.invalid"},
    )
    assert browser.status_code == 403

    remote_client = TestClient(app, client=("192.0.2.25", 43120))
    remote = remote_client.post("/api/v1/voice/native-session-ticket", json={"identity": identity})
    assert remote.status_code == 403


def test_native_websocket_ticket_binds_identity_server_side_without_enabling_memory(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", SecretStr("test-key"))
    store = NativeSessionTicketStore()
    monkeypatch.setattr(route, "native_session_tickets", store)
    made: list[FakeLive] = []

    @asynccontextmanager
    async def fake_connect(language, page, page_title, detail):
        live = FakeLive()
        made.append(live)
        yield live

    monkeypatch.setattr(route, "connect_adk", fake_connect)
    identity = "f" * 64
    ticket = store.issue(settings.app_name, identity)
    protocol = "otto-session." + ticket

    with TestClient(app, client=("127.0.0.1", 43121)).websocket_connect(
        "/api/v1/voice/live", subprotocols=[protocol],
    ) as ws:
        assert ws.subprotocol == protocol
        ws.send_json({"type": "start", "language": "en", "page": "home"})
        assert ws.receive_json()["type"] == "ready"
        _receive_until_ended(ws)

    assert len(made) == 1
    live = made[0]
    assert live.continuity == ContinuityContext(settings.app_name, identity, memory_opt_in=False)
    assert live.state["memory_enabled"] is False
    assert live.state["memory_context"] == "[]"
    assert identity not in repr(live.state)
    assert identity not in repr(live.sent_text)
