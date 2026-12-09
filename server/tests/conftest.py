"""Keep the tests' stores out of the repository: `app.voice.bridge` opens them when it is imported."""
import os
import tempfile

import pytest

_DIR = tempfile.mkdtemp(prefix="otto-tests-")
os.environ.setdefault("CONTINUITY_STORE_PATH", os.path.join(_DIR, "continuity.sqlite3"))
os.environ.setdefault("WORK_STORE_PATH", os.path.join(_DIR, "work.sqlite3"))


@pytest.fixture(autouse=True)
def fresh_task_engine(monkeypatch):
    """The bridge's task engine is one per process, so each test gets a new in-memory one: task ids start at task-1 and no test
    sees another's tasks. Durable behaviour is tested with engines that have a store (test_durable_tasks.py)."""
    from app.voice import bridge
    from app.voice.tasks import TaskEngine

    monkeypatch.setattr(bridge, "task_engine", TaskEngine(kinds=bridge.WORKER_KINDS))


@pytest.fixture(autouse=True)
def fresh_ip_counters(monkeypatch):
    """The per-IP caps are module state; every TestClient is one address, so each test starts with empty counters."""
    from app.voice import route

    monkeypatch.setattr(route, "_ip_active", {})
    monkeypatch.setattr(route, "_ip_starts", {})
