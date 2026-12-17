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
