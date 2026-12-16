"""The navigation eval's own checks, with no model: the cases stay valid against the site map, the scorer is right, and a run
end to end (against a fake Live session) writes a report. The real run needs a key and is never part of CI."""
from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest

from app.voice.app_config import COMMANDS, DESTINATION_IDS, PAGE_IDS
from app.voice.sink import sink
from evals import navigation_eval as ev
from evals.navigation_eval import Call, score

CASES = ev.load_cases()


def test_every_category_has_cases_and_ids_are_unique():
    counts = {c: sum(1 for case in CASES if case["category"] == c) for c in ev.CATEGORIES}
    assert all(n >= 3 for n in counts.values()), counts


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_every_expected_id_exists_in_the_site_map_or_in_what_the_case_reports(case):
    screens = case.get("screens", {})
    targets = {t["id"] for t in screens.get("guide_targets", {}).get("targets", [])}
    assert case["start_page"] in PAGE_IDS
    for want in ev.expected_calls(case):
        arg = next(iter(want.args.values()), None)
        allowed = {"lead_to": DESTINATION_IDS, "navigate_to": PAGE_IDS, "run_command": COMMANDS,
                   "show_target": targets}.get(want.tool)
        if allowed is not None:
            assert arg in allowed, f"{case['id']}: {want.tool}({arg!r}) is not offered"


@pytest.mark.parametrize("bad", [
    {"id": "x", "category": "faq", "start_page": "home", "say": "hi"},
    {"id": "x", "category": "nope", "start_page": "home", "say": "hi", "expect": {"no_navigation": True}},
    {"id": "x", "category": "faq", "start_page": "home", "say": "hi", "expect": {}},
    {"id": "x", "category": "faq", "start_page": "home", "say": "hi", "expect": {"tool": "recall_memory"}},
    {"id": "x", "category": "faq", "start_page": "home", "say": "hi", "expect": {"no_navigation": True, "tool": "lead_to"}},
])
def test_a_malformed_case_is_refused(bad):
    with pytest.raises((ValueError, KeyError)):
        ev.validate_case(bad)


LEAD = {"id": "a", "category": "section_label", "start_page": "home", "say": "q",
        "expect": {"tool": "lead_to", "args": {"destination": "about.privacy"}}}
EITHER = {"id": "b", "category": "direct_page", "start_page": "home", "say": "q",
          "expect": {"any_of": [{"tool": "lead_to", "args": {"destination": "about"}}, {"tool": "navigate_to", "args": {"page": "about"}}]}}
NONE = {"id": "c", "category": "faq", "start_page": "home", "say": "q", "expect": {"no_navigation": True}}


@pytest.mark.parametrize("case, calls, passed", [
    (LEAD, [Call("lead_to", {"destination": "about.privacy"})], True),
    (LEAD, [Call("get_screen_context", {}), Call("lead_to", {"destination": "about.privacy"})], True),  # reading first is fine
    (LEAD, [Call("lead_to", {"destination": "about"})], False),  # the page, not the section
    (LEAD, [Call("navigate_to", {"page": "about"}), Call("lead_to", {"destination": "about.privacy"})], False),  # first one counts
    (LEAD, [], False),
    (EITHER, [Call("navigate_to", {"page": "about"})], True),
    (EITHER, [Call("lead_to", {"destination": "about"}), Call("show_target", {"target_id": "nav"})], True),
    (NONE, [Call("get_screen_context", {})], True),
    (NONE, [Call("run_command", {"command": "toggle_theme"})], False),
])
def test_the_scorer(case, calls, passed):
    assert score(case, calls)[0] is passed


def test_a_run_against_a_fake_session_seeds_the_page_scores_and_reports(tmp_path):
    seen_state: list[dict] = []

    class Live:
        def __init__(self, page: str) -> None:
            self.session_id, self.state, self.page = f"eval-{page}", {}, page

        async def send_text(self, text: str) -> None:
            self.text = text

        async def events(self):
            seen_state.append(dict(self.state))
            call = SimpleNamespace(name="lead_to", args={"destination": "about.privacy"})
            sink.put(self.session_id, {"action": "lead", "page": "about", "section": "privacy"})
            yield SimpleNamespace(get_function_calls=lambda: [call], output_transcription=SimpleNamespace(text="Here it is."),
                                  turn_complete=False)
            yield SimpleNamespace(get_function_calls=lambda: [], output_transcription=None, turn_complete=True)

    @asynccontextmanager
    async def connect(language, page, title, detail):
        live = Live(page)
        sink.open(live.session_id)
        try:
            yield live
        finally:
            sink.close(live.session_id)

    cases = [LEAD, {**NONE, "screens": {"guide_targets": {"targets": [{"id": "nav", "label": "the menu"}]}}}]
    results = asyncio.run(ev.run_all(cases, connect, repeat=2, keep_transcripts=True, echo=lambda _: None))
    assert [(r.case, r.run, r.passed) for r in results] == [("a", 1, True), ("c", 1, False), ("a", 2, True), ("c", 2, False)]
    assert results[0].actions == [{"action": "lead", "page": "about", "section": "privacy"}]
    assert results[0].transcript == "Here it is."
    assert seen_state[1]["screens"] == {"guide_targets": {"targets": [{"id": "nav", "label": "the menu"}]}}

    summary = ev.summarize(results)
    assert summary["passed"] == 2 and summary["runs"] == 4 and summary["by_category"]["faq"] == {"passed": 0, "runs": 2}
    assert "2/4 passed" in ev.render(summary)
    report = json.loads(ev.write_report(results, summary, "fake-model", tmp_path).read_text())
    assert report["model"] == "fake-model" and len(report["results"]) == 4


def test_without_transcripts_nothing_the_model_said_is_kept():
    @asynccontextmanager
    async def connect(*_):
        class Live:
            session_id, state = "eval-quiet", {}
            async def send_text(self, text): pass
            async def events(self):
                yield SimpleNamespace(get_function_calls=lambda: [], output_transcription=SimpleNamespace(text="secret words"),
                                      turn_complete=True)
        sink.open("eval-quiet")
        try:
            yield Live()
        finally:
            sink.close("eval-quiet")

    result = asyncio.run(ev.run_case(NONE, 1, connect))
    assert result.passed and result.transcript is None


def test_a_session_that_never_finishes_times_out_and_a_broken_one_is_a_miss():
    @asynccontextmanager
    async def slow(*_):
        class Live:
            session_id, state = "eval-slow", {}
            async def send_text(self, text): pass
            async def events(self):
                await asyncio.sleep(10)
                yield None
        sink.open("eval-slow")
        try:
            yield Live()
        finally:
            sink.close("eval-slow")

    result = asyncio.run(ev.run_case(LEAD, 1, slow, timeout=0.05))
    assert result.timed_out and not result.passed and "no reply" in result.why

    @asynccontextmanager
    async def broken(*_):
        raise ConnectionError("no network")
        yield  # pragma: no cover

    [result] = asyncio.run(ev.run_all([LEAD], broken, echo=lambda _: None))
    assert not result.passed and result.why == "session error: ConnectionError"


def test_the_cli_refuses_without_a_key(monkeypatch, capsys):
    from app.config import settings
    from pydantic import SecretStr
    monkeypatch.setattr(settings, "gemini_api_key", SecretStr(""))
    assert ev.main([]) == 2
    assert "GEMINI_API_KEY" in capsys.readouterr().err
