"""A web owner's saved name survives a server restart (D-34). No model key: a fake live session, real route,
real Bridge, real SQLite memory file; "restart" is a new SQLiteMemoryService over the same file."""
from __future__ import annotations

import asyncio
import time
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import settings
from app.main import app
from app.voice import bridge as bridge_module, memory_runtime, route, tools
from app.voice.continuity import sign_owner_cookie
from app.voice.memory_service import SQLiteMemoryService
from app.voice.sink import sink
from app.voice.tool_registry import TOOL_METADATA, ToolRegistry

SECRET = "s" * 40
KEY = SECRET.encode()
ORIGIN = "http://localhost:5173"
NAME = "My name is Raghav"


class HeldLive:
    """Stays open until the visitor stops; the tools read its state like ADK's tool context does."""

    def __init__(self, session_id: str) -> None:
        self.session_id, self.continuity = session_id, None
        self.state = {"page": "home", "page_title": "Home", "screens": {}}
        self.stop = asyncio.Event()
        sink.open(session_id)

    async def events(self):
        # An empty event every tick lets the Bridge drain the sink, as a real model's events do after a tool call.
        while not self.stop.is_set():
            await asyncio.sleep(0.02)
            yield SimpleNamespace()

    async def send_audio(self, pcm: bytes) -> None: ...
    async def send_text(self, text: str) -> None: ...
    async def send_image(self, jpeg: bytes) -> None: ...
    async def audio_end(self) -> None: ...

    def close(self) -> None:
        self.stop.set()
        sink.close(self.session_id)


def tool(name: str, live: HeldLive, **args):
    metadata = next(item for item in TOOL_METADATA if item.name == name)
    context = SimpleNamespace(session=SimpleNamespace(id=live.session_id), state=live.state)
    return ToolRegistry._gateway(getattr(tools, name), metadata)(**args, tool_context=context)


@pytest.fixture
def server(monkeypatch, tmp_path):
    """Each call starts a "server process": a fresh service over the same SQLite file."""
    monkeypatch.setattr(settings, "gemini_api_key", SecretStr("test-key"))
    monkeypatch.setattr(settings, "owner_cookie_secret", SecretStr(SECRET))
    monkeypatch.setattr(bridge_module, "continuity_store", bridge_module.continuity_store.__class__(tmp_path / "c.sqlite3"))
    lives: list[HeldLive] = []

    @asynccontextmanager
    async def fake_connect(language, page, page_title, detail):
        live = HeldLive(f"live-{len(lives)}")
        lives.append(live)
        try:
            yield live
        finally:
            live.close()

    monkeypatch.setattr(route, "connect_adk", fake_connect)

    def restart() -> SQLiteMemoryService:
        service = SQLiteMemoryService(tmp_path / "memory.sqlite3")
        monkeypatch.setattr(memory_runtime, "memory_service", service)
        monkeypatch.setattr(bridge_module, "memory_service", service)
        return service

    return restart, lives


def session(cookie: str | None):
    client = TestClient(app)
    if cookie:
        client.cookies.set("otto_owner", cookie)
    ws = client.websocket_connect("/api/v1/voice/live", headers={"origin": ORIGIN})
    return ws


def recv(ws, kind: str) -> dict:
    while True:
        message = ws.receive_json()
        if message["type"] == kind:
            return message


def open_and_opt_in(ws) -> None:
    ws.send_json({"type": "start", "language": "en", "page": "home"})
    recv(ws, "ready")
    ws.send_json({"type": "memory_settings", "enabled": True})
    assert recv(ws, "memory_state") == {"type": "memory_state", "available": True, "enabled": True}


def names(result: dict) -> list[str]:
    assert result["status"] == "success"
    return [record["content"] for record in result["data"]["records"]]


def test_web_owner_name_survives_a_restart_and_other_owners_see_nothing(server):
    restart, lives = server
    cookie = sign_owner_cookie("ab" * 32, int(time.time()), KEY)

    restart()
    with session(cookie) as ws:
        open_and_opt_in(ws)
        live = lives[-1]
        assert tool("recall_memory", live, limit=8)["data"]["records"] == []
        assert tool("propose_memory", live, content=NAME, kind="user_fact")["status"] == "success"
        proposal = recv(ws, "memory_proposal")
        ws.send_json({"type": "memory_consent", "request_id": proposal["request_id"], "accepted": True})
        assert recv(ws, "memory_result")["status"] == "saved"
        assert names(tool("recall_memory", live, limit=8)) == [NAME]
        ws.send_json({"type": "stop"})

    restart()  # a new service instance on the same file
    with session(cookie) as ws:  # same cookie owner, a new session
        ws.send_json({"type": "start", "language": "en", "page": "home"})
        recv(ws, "ready")
        live = lives[-1]
        # Cookie owners start with memory off; the visitor's switch brings it back, and the name is there.
        assert live.state["memory_enabled"] is False
        ws.send_json({"type": "memory_settings", "enabled": True})
        items = recv(ws, "memory_items")["items"]
        assert [item["content"] for item in items] == [NAME]
        assert names(tool("recall_memory", live, limit=8)) == [NAME]
        assert names(tool("search_memory", live, query="name Raghav", limit=5)) == [NAME]
        assert "ab" * 32 not in repr(live.state)
        ws.send_json({"type": "stop"})

    other = sign_owner_cookie("cd" * 32, int(time.time()), KEY)
    for cookie_value in (other, None):
        with session(cookie_value) as ws:
            ws.send_json({"type": "start", "language": "en", "page": "home"})
            recv(ws, "ready")
            live = lives[-1]
            ws.send_json({"type": "memory_settings", "enabled": True})
            state = recv(ws, "memory_state")
            assert state["available"] is (cookie_value is not None)
            assert recv(ws, "memory_items")["items"] == []
            recalled = tool("recall_memory", live, limit=8)
            if cookie_value:
                assert names(recalled) == []  # a different owner sees nothing
            else:
                assert recalled["status"] != "success"  # no owner, no memory tools
            ws.send_json({"type": "stop"})
