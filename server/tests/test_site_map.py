"""The site map (D-45): one checked file for pages, sections, FAQ and commands, and the lead_to tool built on it."""
from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.voice import tools
from app.voice.app_config import COMMANDS, DESTINATION_IDS, PAGE_IDS, system_instruction
from app.voice.sink import sink
from app.voice.site_map import DEFAULT_SITE_FILE, SITE, SiteMap, load_site_map


def _context():
    return SimpleNamespace(state={"page": "home", "page_title": "Home"}, session=SimpleNamespace(id="lead-test"))


def _site(**pages) -> dict:
    return {"version": 1, "site": {"description": "a test site"},
            "pages": pages or {"home": {"title": "Home", "path": "/", "purpose": "Start here."}}}


def test_the_shipped_site_map_loads_and_feeds_the_config():
    assert load_site_map(DEFAULT_SITE_FILE) == SITE
    assert PAGE_IDS == list(SITE.pages)
    assert COMMANDS == [c.id for c in SITE.commands]
    assert DESTINATION_IDS == [*SITE.pages, "features.show-message", "about.privacy"]


def test_otto_site_file_points_at_another_site(tmp_path, monkeypatch):
    other = tmp_path / "site.json"
    other.write_text(json.dumps(_site(shop={"title": "Shop", "path": "/shop", "purpose": "Buy things.",
                                            "sections": {"cart": {"label": "the cart", "anchor": "cart"}}})))
    monkeypatch.setenv("OTTO_SITE_FILE", str(other))
    assert load_site_map().destinations() == ["shop", "shop.cart"]


def test_a_missing_file_says_where_it_looked(tmp_path):
    with pytest.raises(RuntimeError, match="site map is missing"):
        load_site_map(tmp_path / "nope.json")


@pytest.mark.parametrize("bad", [
    _site(**{"a.b": {"title": "Dotted", "path": "/", "purpose": "x"}}),                       # a dot would make page.section ambiguous
    _site(home={"title": "Home", "path": "https://evil.example/", "purpose": "x"}),           # another origin
    _site(home={"title": "Home", "path": "//evil.example/", "purpose": "x"}),                # protocol-relative
    _site(home={"title": "Home", "path": "javascript:alert(1)", "purpose": "x"}),            # a script
    _site(home={"title": "Home", "path": "/", "purpose": "x", "sections": {"s": {"label": "nowhere"}}}),  # can't be found
    _site(home={"title": "Home", "path": "/", "purpose": "x", "url": "/"}),                  # an unknown key is a typo
    {**_site(), "commands": [{"id": "go", "label": "Go"}, {"id": "go", "label": "Again"}]},  # a command twice
    {**_site(), "support": {"label": "Help desk", "destination": "nowhere"}},                 # not a place on this site
    {**_site(), "support": {"label": "Help desk", "destination": "home.nowhere"}},
    {**_site(), "suggestions": ["one", "two", "three", "four", "five"]},                    # more than the panel shows
    {**_site(), "version": 2},
    {**_site(), "pages": {}},
])
def test_a_bad_site_map_is_refused(bad):
    with pytest.raises(ValidationError):
        SiteMap.model_validate(bad)


def test_the_prompt_names_sections_but_never_where_they_are():
    prompt = system_instruction("Otto", "en", "Home")
    assert "about.privacy: the privacy note (also: privacy, is my voice saved, data, recording)" in prompt
    assert "lead_to" in prompt
    for page in SITE.pages.values():
        assert page.path not in prompt
    assert 'anchor' not in prompt and "#about" not in prompt


def test_lead_to_a_section_on_another_page():
    sink.open("lead-test")
    ctx = _context()
    out = tools.lead_to("about.privacy", ctx)
    assert out["ok"] is True and out["now_on"] == "About" and out["showing"] == "the privacy note"
    assert ctx.state["page"] == "about" and ctx.state["page_title"] == "About"
    assert sink.drain("lead-test") == [{"action": "lead", "page": "about", "section": "privacy"}]
    sink.close("lead-test")


def test_lead_to_a_page_sends_no_section():
    sink.open("lead-test")
    out = tools.lead_to("features", _context())
    assert out == {"ok": True, "now_on": "Features"}
    assert sink.drain("lead-test") == [{"action": "lead", "page": "features"}]
    sink.close("lead-test")


@pytest.mark.parametrize("bad", ["admin", "about.nowhere", "features.privacy", "/about#privacy", "", None, 3])
def test_lead_to_refuses_anything_not_in_the_site_map(bad):
    sink.open("lead-test")
    out = tools.lead_to(bad, _context())
    assert out["ok"] is False and out["known"] == DESTINATION_IDS
    assert sink.drain("lead-test") == []
    sink.close("lead-test")


def test_lead_to_offers_the_model_exactly_the_site_map_ids():
    declaration = next(t for t in tools.TOOLS if t.name == "lead_to")._get_declaration()
    schema = declaration.parameters_json_schema or {}
    assert schema["properties"]["destination"]["enum"] == DESTINATION_IDS


@pytest.mark.parametrize("announce, recorded, said", [
    ("lead_section_missing", "lead.section_missing", "could not find that part"),
    ("lead_section_hidden", "lead.section_hidden", "how to reveal it"),
])
def test_a_section_otto_could_not_show_is_counted_and_announced_without_saying_which(caplog, announce, recorded, said):
    import asyncio
    import logging

    from app.voice.session.page_context import update_context

    sent: list[str] = []

    async def send_text(text: str) -> None:
        sent.append(text)

    host = SimpleNamespace(live=SimpleNamespace(state={}, send_text=send_text), last_announce=-1e9,
                           perception=SimpleNamespace(ingest_context=lambda *_: None))
    caplog.set_level(logging.INFO, "otto.events")
    asyncio.run(update_context(host, {"key": "lead", "data": {"page": "about", "section": "privacy", "found": False},
                                      "announce": announce}))
    assert [r.otto for r in caplog.records if r.name == "otto.events"] == [{"event": recorded}]
    assert len(sent) == 1 and said in sent[0]
