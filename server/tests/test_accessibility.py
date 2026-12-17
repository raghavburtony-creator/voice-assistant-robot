"""Accessibility profiles on the server (D-47): the model may name a profile, never CSS; the browser applies the data."""
from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.voice import tools
from app.voice.accessibility import PROFILE_IDS, PROFILES, load_profiles, prompt_section
from app.voice.app_config import system_instruction
from app.voice.sink import sink
from app.voice.site_map import SiteMap


def _ctx():
    return SimpleNamespace(state={"page": "home", "page_title": "Home"}, session=SimpleNamespace(id="a11y-test"))


def test_the_shipped_profiles_load():
    assert len(PROFILES) == 26
    assert {"protanopia", "dyslexia", "deaf", "photosensitive-epilepsy"} <= set(PROFILE_IDS)
    assert any("red" in w.lower() for w in PROFILES["protanopia"].also_called)


def test_the_prompt_lists_ids_and_words_but_nothing_that_changes_the_page():
    prompt = system_instruction("Otto", "en", "Home")
    assert "- dyslexia:" in prompt and "set_accessibility_profile" in prompt
    assert "health information" in prompt and "never propose it to memory" in prompt
    assert "html.otto-a11y" not in prompt and "#B34700" not in prompt
    assert "{" not in prompt_section()  # ADK would read a brace as a state placeholder


def test_apply_sends_only_the_id_and_chosen_optional_ids_and_tells_the_model_how_to_speak():
    sink.open("a11y-test")
    optional = PROFILES["dyslexia"].optional[0].id
    out = tools.set_accessibility_profile("dyslexia", _ctx(), [optional])
    assert out["ok"] is True and out["speak_like_this"] and "not_automatic_yet" in out
    assert all(o["id"] != optional for o in out["can_offer"])
    assert sink.drain("a11y-test") == [{"action": "accessibility", "apply": "dyslexia", "optional": [optional]}]
    sink.close("a11y-test")


@pytest.mark.parametrize("profile, optional", [("wizard", []), ("dyslexia", ["steal-cookies"]), (None, [])])
def test_apply_refuses_anything_not_in_the_data(profile, optional):
    sink.open("a11y-test")
    assert tools.set_accessibility_profile(profile, _ctx(), optional)["ok"] is False
    assert sink.drain("a11y-test") == []
    sink.close("a11y-test")


def test_optional_that_is_not_a_list_takes_no_optional_ids():
    sink.open("a11y-test")
    assert tools.set_accessibility_profile("dyslexia", _ctx(), "clear-sans-font")["ok"] is True
    assert sink.drain("a11y-test") == [{"action": "accessibility", "apply": "dyslexia", "optional": []}]
    sink.close("a11y-test")


def test_clear_one_or_all():
    sink.open("a11y-test")
    assert tools.clear_accessibility_profile("dyslexia", _ctx())["ok"] is True
    assert tools.clear_accessibility_profile("all", _ctx())["ok"] is True
    assert tools.clear_accessibility_profile("wizard", _ctx())["ok"] is False
    assert sink.drain("a11y-test") == [{"action": "accessibility", "clear": "dyslexia"}, {"action": "accessibility", "clear": "all"}]
    sink.close("a11y-test")


def test_the_model_is_offered_exactly_the_profile_ids():
    decl = next(t for t in tools.TOOLS if t.name == "set_accessibility_profile")._get_declaration()
    assert (decl.parameters_json_schema or {})["properties"]["profile"]["enum"] == PROFILE_IDS


def test_a_missing_file_means_no_profiles_and_a_bad_one_is_refused(tmp_path):
    assert load_profiles(tmp_path / "none.json") == {}
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps({"profiles": [{"id": "Bad Id"}]}))
    with pytest.raises(ValueError):
        load_profiles(bad)


def test_a_site_declares_its_own_tokens_per_role():
    base = {"version": 1, "site": {"description": "a site"}, "pages": {"home": {"title": "H", "path": "/", "purpose": "x"}}}
    ok = SiteMap.model_validate({**base, "accessibility": {"tokens": {"danger": "--brand-red"}}})
    assert ok.accessibility.tokens == {"danger": "--brand-red"}
    for bad in [{"tokens": {"everything": "--x"}}, {"tokens": {"danger": "red"}}, {"tokens": {"danger": "--x; } body {"}}, {"colors": {}}]:
        with pytest.raises(ValidationError):
            SiteMap.model_validate({**base, "accessibility": bad})


# ---- behaviour adaptations (issue 281): the browser switches some on; the model must not claim the rest ----

def test_a_deaf_visitor_is_told_what_is_already_on_and_nothing_is_left_pending():
    from app.voice.accessibility import describe
    out = describe(PROFILES["deaf"], [])
    assert out["not_automatic_yet"] == []
    on = " ".join(out["switched_on_in_otto"]).lower()
    assert "text conversation" in on and "every word otto speaks" in on and "visible status" in on
    assert all(o["id"] != "point-to-captions" for o in out["can_offer"])  # planned, not working: not offered as if it worked


def test_speech_difficulties_lists_only_confirm_transcript_as_not_yet_working():
    from app.voice.accessibility import describe
    out = describe(PROFILES["speech-difficulties"], [])
    assert len(out["not_automatic_yet"]) == 1
    assert "heard" in out["not_automatic_yet"][0].lower() and "correct" in out["not_automatic_yet"][0].lower()  # confirm-transcript
    assert len(out["switched_on_in_otto"]) == 3  # typing first, a longer endpoint, never answering over them
    assert [o["id"] for o in out["can_offer"]] == ["tap-to-talk", "big-input"]


def test_an_optional_behaviour_that_works_moves_to_also_on_when_chosen():
    from app.voice.accessibility import describe
    out = describe(PROFILES["speech-difficulties"], ["tap-to-talk"])
    assert any("hold-to-talk" in w or "tap" in w for w in out["also_on"])
    assert all(o["id"] != "tap-to-talk" for o in out["can_offer"])


def test_an_optional_behaviour_that_is_only_planned_is_never_claimed_even_if_chosen():
    from app.voice.accessibility import describe
    out = describe(PROFILES["deaf"], ["point-to-captions"])
    assert out["also_on"] == []
    assert len(out["not_automatic_yet"]) == 1


def test_profiles_whose_behaviour_is_phase_two_still_list_all_of_it_as_not_automatic():
    from app.voice.accessibility import describe
    profile = PROFILES["vestibular-motion"]
    out = describe(profile, [])
    assert out["switched_on_in_otto"] == []
    assert len(out["not_automatic_yet"]) == len(profile.behaviour) > 0


def test_the_data_decides_what_is_automatic(tmp_path):
    from app.voice.accessibility import describe
    raw = json.loads(json.dumps({"profiles": [{"id": "demo", "name": "Demo", "adaptations": [
        {"id": "a", "what": "Does A", "kind": "behaviour", "automatic": True},
        {"id": "b", "what": "Does B", "kind": "behaviour"},
        {"id": "c", "what": "Does C", "kind": "voice"},
    ]}]}))
    file = tmp_path / "p.json"
    file.write_text(json.dumps(raw))
    profile = load_profiles(file)["demo"]
    out = describe(profile, [])
    assert out["switched_on_in_otto"] == ["Does A"] and out["not_automatic_yet"] == ["Does B"]
    assert out["speak_like_this"] == ["Does C"]


def test_the_tool_result_carries_the_new_lists():
    sink.open("a11y-test")
    out = tools.set_accessibility_profile("hard-of-hearing", _ctx(), [])
    assert out["ok"] is True and out["not_automatic_yet"] == [] and len(out["switched_on_in_otto"]) == 4
    sink.drain("a11y-test")
    sink.close("a11y-test")
