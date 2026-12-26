"""The site map (D-45): one JSON file that the server and the web kit both read.

It lists the site's pages, the sections inside them Otto can lead a visitor to, the FAQ and the commands. The file is
`web/src/site.json` unless `OTTO_SITE_FILE` names another one. It is checked once, at import: a bad file stops the server
rather than letting Otto guess.

What reaches the model is ids, titles, labels, descriptions and keywords. A page's `path` and a section's `anchor`, `target`
and `selector` stay in the browser, which maps the id to the place (D-23).
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.voice.runtime import RUNTIME_ID

DEFAULT_SITE_FILE = Path(__file__).resolve().parents[3] / "web" / "src" / "site.json"

#: A page or section id: a runtime id (D-23) without dots, so "<page>.<section>" can be split back unambiguously.
_PART = r"^[A-Za-z0-9][A-Za-z0-9_:-]{0,30}$"
PartId = Annotated[str, StringConstraints(pattern=_PART)]
CommandId = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,39}$")]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Section(_Strict):
    label: Short
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    anchor: PartId | None = None
    target: Annotated[str, StringConstraints(pattern=RUNTIME_ID.pattern)] | None = None
    selector: Annotated[str, StringConstraints(min_length=1, max_length=200)] | None = None
    keywords: list[Short] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def _located(self) -> Section:
        if not (self.anchor or self.target or self.selector):
            raise ValueError("a section needs an anchor, a target or a selector")
        return self


class Page(_Strict):
    title: Short
    path: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    purpose: Text
    how_to: list[Text] = Field(default_factory=list, max_length=8)
    sections: dict[PartId, Section] = Field(default_factory=dict, max_length=20)
    #: Questions the voice panel offers on this page before the first message, instead of the site-wide ones.
    suggestions: list[Short] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def _relative(self) -> Page:
        # Same-site only: a path, a hash route or a query, never another origin or a script.
        if not self.path.startswith(("/", "#", "?")) or self.path.startswith("//"):
            raise ValueError(f"path {self.path!r} must start with /, # or ?")
        return self


class Faq(_Strict):
    q: Text
    a: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=600)]


class Command(_Strict):
    id: CommandId
    label: Short


class SiteInfo(_Strict):
    description: Text


class Support(_Strict):
    """Where a person can help when Otto can't: spoken text and a place on this site, never a URL or an address."""

    label: Short
    #: When and how people answer, for example "Weekdays 9 to 5; replies take a day."
    details: Text | None = None
    #: A page id or "<page>.<section>" id that `lead_to` accepts.
    destination: str


#: The roles a site can map to its own CSS custom properties, so an accessibility profile (D-47) can recolour it.
ACCESSIBILITY_ROLES = ("background", "text", "muted", "link", "danger", "success", "warning", "info")
CssVar = Annotated[str, StringConstraints(pattern=r"^--[A-Za-z0-9_-]{1,60}$")]


class SiteAccessibility(_Strict):
    #: role -> the site's CSS custom property, e.g. {"danger": "--brand-red"}.
    tokens: dict[str, CssVar] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _known_roles(self) -> SiteAccessibility:
        unknown = sorted(set(self.tokens) - set(ACCESSIBILITY_ROLES))
        if unknown:
            raise ValueError(f"unknown accessibility roles {unknown}; use {', '.join(ACCESSIBILITY_ROLES)}")
        return self


class SiteMap(_Strict):
    version: int = Field(ge=1, le=1)
    site: SiteInfo
    pages: dict[PartId, Page] = Field(min_length=1, max_length=50)
    faq: list[Faq] = Field(default_factory=list, max_length=30)
    commands: list[Command] = Field(default_factory=list, max_length=30)
    accessibility: SiteAccessibility = Field(default_factory=SiteAccessibility)
    #: Questions the voice panel offers before the first message, on a page that lists none of its own.
    suggestions: list[Short] = Field(default_factory=list, max_length=4)
    support: Support | None = None

    @model_validator(mode="after")
    def _support_is_on_the_site(self) -> SiteMap:
        if self.support and self.support.destination not in self.destinations():
            raise ValueError(f"support.destination {self.support.destination!r} is not a page or page.section of this site map")
        return self

    @model_validator(mode="after")
    def _unique_commands(self) -> SiteMap:
        ids = [c.id for c in self.commands]
        if len(ids) != len(set(ids)):
            raise ValueError("a command id is listed twice")
        return self

    def destinations(self) -> list[str]:
        """Every id `lead_to` accepts: each page, then each "<page>.<section>"."""
        return [*self.pages, *(f"{pid}.{sid}" for pid, page in self.pages.items() for sid in page.sections)]


def load_site_map(path: str | os.PathLike[str] | None = None) -> SiteMap:
    file = Path(path or os.environ.get("OTTO_SITE_FILE") or DEFAULT_SITE_FILE)
    try:
        raw = json.loads(file.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise RuntimeError(f"Otto's site map is missing: {file}. Set OTTO_SITE_FILE or add web/src/site.json.") from error
    return SiteMap.model_validate(raw)


SITE = load_site_map()
