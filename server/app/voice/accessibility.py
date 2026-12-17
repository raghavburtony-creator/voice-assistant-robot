"""Accessibility profiles on the server (D-47): what the model may ask for, and what it is told back.

The data is web/src/otto/accessibility/profiles.json (or the file OTTO_PROFILES_FILE names), the same file the browser
checks. The server reads only what the model needs: each profile's id, name, the words a visitor might use, its optional
adaptations (to offer), and how Otto should speak. Everything that changes the page (tokens, CSS) stays in the browser's
copy, and the browser checks the id again before applying anything (D-02).

What a visitor says about their needs is health information: a profile is per visit, and is never proposed to memory.
"""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

DEFAULT_PROFILES_FILE = Path(__file__).resolve().parents[3] / "web" / "src" / "otto" / "accessibility" / "profiles.json"
_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")


@dataclass(frozen=True)
class OptionalAdaptation:
    id: str
    what: str
    evidence: str
    #: A behaviour the browser does not switch on yet (the data lacks `automatic`): Otto must not offer it as if it worked.
    pending: bool = False


@dataclass(frozen=True)
class Behaviour:
    """A `behaviour` adaptation. `automatic`: the browser switches it on by itself (behaviour.ts); the data says so."""
    id: str
    what: str
    automatic: bool


@dataclass(frozen=True)
class Profile:
    id: str
    name: str
    also_called: tuple[str, ...]
    otto_voice: tuple[str, ...]
    voice: tuple[str, ...]
    behaviour: tuple[Behaviour, ...]
    optional: tuple[OptionalAdaptation, ...] = field(default=())
    cautions: tuple[str, ...] = field(default=())


def _text(value: object, limit: int = 300) -> str:
    # No braces: ADK reads {name} in the instruction as a session-state placeholder.
    return re.sub(r"\s+", " ", str(value or "")).replace("{", "(").replace("}", ")").strip()[:limit]


def load_profiles(path: str | os.PathLike[str] | None = None) -> dict[str, Profile]:
    file = Path(path or os.environ.get("OTTO_PROFILES_FILE") or DEFAULT_PROFILES_FILE)
    try:
        raw = json.loads(file.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}  # no profiles: the tools refuse every id, and the prompt lists none
    out: dict[str, Profile] = {}
    for p in raw.get("profiles", []):
        pid = p.get("id")
        if not isinstance(pid, str) or not _ID.match(pid) or pid in out:
            raise ValueError(f"accessibility profiles: a bad or repeated id {pid!r} in {file}")
        adaptations = [a for a in p.get("adaptations", []) if isinstance(a, dict) and isinstance(a.get("id"), str)]
        default = [a for a in adaptations if a.get("strength") != "optional"]
        out[pid] = Profile(
            id=pid,
            name=_text(p.get("name"), 80) or pid,
            also_called=tuple(_text(w, 60) for w in p.get("also_called", []) if isinstance(w, str))[:8],
            otto_voice=tuple(_text(v) for v in p.get("otto_voice", []) if isinstance(v, str))[:4],
            voice=tuple(_text(a.get("what")) for a in default if a.get("kind") == "voice")[:6],
            behaviour=tuple(Behaviour(a["id"], _text(a.get("what")), a.get("automatic") is True)
                            for a in default if a.get("kind") == "behaviour")[:8],
            optional=tuple(OptionalAdaptation(a["id"], _text(a.get("what")), str(a.get("evidence") or ""),
                                              pending=a.get("kind") == "behaviour" and a.get("automatic") is not True)
                           for a in adaptations if a.get("strength") == "optional")[:10],
            cautions=tuple(_text(c) for c in p.get("cautions", []) if isinstance(c, str))[:4],
        )
    return out


PROFILES = load_profiles()
PROFILE_IDS = list(PROFILES)


def prompt_section() -> str:
    """The profiles as the model sees them: id, name and the words a visitor might use. Nothing that changes the page."""
    if not PROFILES:
        return ""
    lines = "\n".join(f"- {p.id}: {p.name} ({'; '.join(p.also_called)})" for p in PROFILES.values())
    return f"""

Accessibility profiles (change how the site looks and how you speak, for this visit only):
{lines}
Use set_accessibility_profile only when the visitor tells you, in their own words, about a need or asks for the change ("I'm colour blind", "the text is hard to read", "can you stop the animations"). Never guess a need from how someone talks, types or what they ask about, and never mention a profile they did not bring up. Before applying, say in one sentence what will change, ask if that is OK, and after applying, tell them they can say "change it back" at any time. Offer an optional adaptation only after the default ones, and add it only when they say yes. A visitor's need is health information: never propose it to memory, and never repeat it back more than needed. The page reports what is on under accessibility in get_screen_context."""


def describe(profile: Profile, optional: list[str]) -> dict:
    """What the model is told after a profile is turned on: how to speak now, what else to offer, what to be careful of."""
    chosen = [o for o in profile.optional if o.id in optional]
    # What the browser switches on by itself is the data's `automatic` flag (the browser checks the same flag against its
    # own list). What is not is listed so Otto does not claim it, including an optional one the visitor said yes to.
    not_yet = [b.what for b in profile.behaviour if not b.automatic] + [o.what for o in chosen if o.pending]
    return {
        "ok": True,
        "profile": profile.name,
        "speak_like_this": [*profile.otto_voice, *profile.voice],
        "also_on": [o.what for o in chosen if not o.pending],
        "switched_on_in_otto": [b.what for b in profile.behaviour if b.automatic],
        "can_offer": [{"id": o.id, "what": o.what, "evidence": o.evidence} for o in profile.optional
                      if o.id not in optional and not o.pending],
        "not_automatic_yet": not_yet,
        "careful": list(profile.cautions),
        "note": "Say in one sentence what changed and that they can say 'change it back'. Follow speak_like_this from now on. "
                "Offer at most one item from can_offer, only if it fits, and say when its evidence is weak. "
                "Items in switched_on_in_otto are on now (Otto's own panel changes by itself): you may say so only when "
                "the page's accessibility report in get_screen_context lists them under behaviours. A host with its own "
                "voice screen may not apply them: then say what you asked for, not that it happened. "
                "Items in not_automatic_yet are not switched on by this: do not claim them.",
    }
