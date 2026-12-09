"""80%/95% context stewardship against the pinned Gemini 3.8 Live model window."""
from types import SimpleNamespace

from app.voice.context_steward import (
    COMPRESSION_TARGET_TOKENS,
    COMPRESSION_TRIGGER_TOKENS,
    CONTEXT_WINDOW_TOKENS,
    ContextSteward,
)


def test_warning_and_critical_thresholds_are_exact_and_escalate_once():
    steward = ContextSteward()
    assert COMPRESSION_TRIGGER_TOKENS == 104_858
    assert COMPRESSION_TARGET_TOKENS == 65_536
    assert steward.observe(SimpleNamespace(prompt_token_count=CONTEXT_WINDOW_TOKENS * 79 // 100)) is None

    warning = steward.observe(SimpleNamespace(prompt_token_count=COMPRESSION_TRIGGER_TOKENS))
    assert warning == {
        "type": "context_usage", "used_tokens": 104_858, "window_tokens": 131_072,
        "percent": 80, "level": "warning",
    }
    assert steward.observe(SimpleNamespace(prompt_token_count=120_000)) is None

    critical_tokens = (CONTEXT_WINDOW_TOKENS * 95 + 99) // 100
    critical = steward.observe(SimpleNamespace(prompt_token_count=critical_tokens))
    assert critical is not None and critical["level"] == "critical"
    assert critical["percent"] == 95
    assert steward.observe(SimpleNamespace(prompt_token_count=CONTEXT_WINDOW_TOKENS)) is None


def test_missing_or_non_integer_usage_is_unknown_not_estimated():
    steward = ContextSteward()
    for usage in (
        None, object(), SimpleNamespace(prompt_token_count=None),
        SimpleNamespace(prompt_token_count=True), SimpleNamespace(prompt_token_count=-1),
    ):
        assert steward.observe(usage) is None
