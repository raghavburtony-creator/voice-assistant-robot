"""The caps a live session applies to what the browser sends. The bridge re-exports every name here."""
from __future__ import annotations

import json
import re

MAX_AUDIO_FRAME_BYTES = 64 * 1024
MAX_TEXT_CHARS = 2000
#: A page's context: a JSON object (or null), at most this many UTF-8 bytes as compact JSON (`context_bytes`). The browser caps
#: its lists to the same number (web/src/otto/contextBudget.ts; a test checks they match), and a refused update clears its key (D-23).
MAX_CONTEXT_BYTES = 16 * 1024
MAX_CONTEXT_KEYS = 8
CONTEXT_KEY_CHARS = 40

#: At least this long between two unprompted event prompts, so a busy page cannot make Otto talk non-stop.
ANNOUNCE_GAP_SECONDS = 4.0
#: A shared camera or screen frame (D-21): a JPEG still, at most this big, at most one per second. The browser sends one
#: per 1.1 seconds, so network jitter doesn't squeeze two of them under the full second this side enforces.
CAPTURE_SOURCES = ("camera", "screen")
MAX_FRAME_BYTES = 256 * 1024
FRAME_GAP_SECONDS = 1.0
PENDING_TOKEN = re.compile(r"[A-Za-z0-9_-]{16,64}")  # `secrets.token_urlsafe(16)` is 22 of these
MAX_PENDING_TEXT = 400  # read before redaction; the engine keeps the first 200 of one line
APPROVAL_ID = re.compile(r"[0-9a-f]{32}")  # the form `uuid4().hex` gives an approval request id
OUTBOX_ID = re.compile(r"o-[0-9a-f]{32}")
#: At least this long between two "a background task ended" messages to the model. Each one costs a model turn (D-04), and a
#: model that can start tasks could otherwise make one per ending. Endings that land inside the gap are held and go out as
#: one message, listing at most `TASK_UPDATE_LINES` of them and counting the rest.
TASK_UPDATE_GAP_SECONDS = 4.0
TASK_UPDATE_LINES = 5


def context_bytes(data: object) -> int:
    """The UTF-8 length of `data` as compact JSON, as `contextBytes` in web/src/otto/contextBudget.ts measures it.

    A lone surrogate arrives escaped (`\\ud800`, 6 bytes) and json.loads makes it one character. It is counted as that
    escape again, so a client can't fit twice the budget into an update with them."""
    return len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8", "backslashreplace"))


def task_specs(data: object) -> list[object] | None:
    """Extract the browser's published task registry ({tasks: [...]}) safely."""
    if not isinstance(data, dict):
        return None
    tasks = data.get("tasks")
    return tasks if isinstance(tasks, list) else None
