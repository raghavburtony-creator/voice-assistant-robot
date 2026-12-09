"""Token-pressure thresholds for the pinned Gemini 3.8 Live context window.

Only final per-turn prompt usage is observed. Missing usage is unknown, never estimated or persisted.
"""
from __future__ import annotations

from dataclasses import dataclass

CONTEXT_WINDOW_TOKENS = 131_072
WARNING_PERCENT = 80
CRITICAL_PERCENT = 95
COMPRESSION_TRIGGER_TOKENS = 104_858
COMPRESSION_TARGET_TOKENS = 65_536


@dataclass
class ContextSteward:
    """Emit each escalation at most once per live session; never store usage history."""

    highest_level: int = 0

    def observe(self, usage: object) -> dict | None:
        tokens = getattr(usage, "prompt_token_count", None)
        if type(tokens) is not int or tokens <= 0:
            return None
        level = 2 if tokens * 100 >= CONTEXT_WINDOW_TOKENS * CRITICAL_PERCENT else (
            1 if tokens * 100 >= CONTEXT_WINDOW_TOKENS * WARNING_PERCENT else 0
        )
        if level <= self.highest_level:
            return None
        self.highest_level = level
        percent = min(100, (tokens * 100) // CONTEXT_WINDOW_TOKENS)
        return {
            "type": "context_usage",
            "used_tokens": tokens,
            "window_tokens": CONTEXT_WINDOW_TOKENS,
            "percent": percent,
            "level": "critical" if level == 2 else "warning",
        }
