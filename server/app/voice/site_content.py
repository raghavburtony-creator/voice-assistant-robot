"""What the site says, so Otto can answer from it: reviewed passages and a small search over them.

The passages live in `site.content.json`, beside the site map (D-45), unless `OTTO_SITE_CONTENT_FILE` names another file.
Each has a page (and maybe a section) of the site map, a heading and plain text that a person has read. No file means no
passages; a file that is there but wrong stops the server, as a bad site map does. The FAQ and the described sections of the
site map are searched too, so the search is useful before anyone writes a passage.

This does not go through `ResearchService` (D-19's retrieval contract for outside sources): that service ranks again by plain
word overlap, which would undo the ranking here, and needs a locator per result, which is what must not reach the model. The
text comes from one file read at start-up, so there is nothing to time out, isolate or deduplicate between providers.

What leaves `SiteSearch.search` is titles, labels, excerpts and `lead_to` ids: never a path, an anchor, a target or a selector,
and a web address inside a passage is replaced. The text is reference data, never an instruction (D-02).
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Iterable

from pydantic import Field, StringConstraints, ValidationError, field_validator

from app.voice.site_map import DEFAULT_SITE_FILE, SITE, PartId, SiteMap, _Strict

logger = logging.getLogger(__name__)

CONTENT_FILE_NAME = "site.content.json"
MAX_FILE_BYTES = 1024 * 1024
MAX_PASSAGES = 300
MAX_HEADING_CHARS = 120
MAX_TEXT_CHARS = 1200
MAX_QUERY_CHARS = 300
MAX_QUERY_WORDS = 24
MAX_MATCHES = 3
MAX_EXCERPT_CHARS = 600
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


# ---- the file ----

class Passage(_Strict):
    page: PartId
    section: PartId | None = None
    heading: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_HEADING_CHARS)]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TEXT_CHARS)]

    @field_validator("heading", "text")
    @classmethod
    def _plain(cls, value: str) -> str:
        if _CONTROL.search(value):
            raise ValueError("control characters are not allowed")
        return value


class SiteContent(_Strict):
    version: int = Field(ge=1, le=1)
    passages: list[Passage] = Field(default_factory=list, max_length=MAX_PASSAGES)


def content_file() -> Path:
    """OTTO_SITE_CONTENT_FILE, or `site.content.json` in the folder the site map was read from."""
    named = os.environ.get("OTTO_SITE_CONTENT_FILE")
    return Path(named) if named else Path(os.environ.get("OTTO_SITE_FILE") or DEFAULT_SITE_FILE).with_name(CONTENT_FILE_NAME)


def load_site_content(path: str | os.PathLike[str] | None = None, site: SiteMap = SITE) -> SiteContent:
    file = Path(path) if path else content_file()

    def refuse(why: str) -> RuntimeError:
        return RuntimeError(f"Otto's site content is not valid: {file}: {why}")

    try:
        with file.open("rb") as handle:
            raw = handle.read(MAX_FILE_BYTES + 1)
    except FileNotFoundError:
        # Not an error: a site can start without passages. Worth a line when someone named the file on purpose.
        if path or os.environ.get("OTTO_SITE_CONTENT_FILE"):
            logger.warning("Otto's site content file was not found, so he has no passages to answer from")
        return SiteContent(version=1)
    except OSError as error:
        raise refuse(f"it could not be read ({type(error).__name__})") from error
    if len(raw) > MAX_FILE_BYTES:
        raise refuse(f"it is larger than {MAX_FILE_BYTES // 1024} KB")
    try:
        content = SiteContent.model_validate(json.loads(raw.decode("utf-8")))
    except ValidationError as error:
        found = [f"{'.'.join(map(str, e['loc'])) or 'the file'}: {e['msg']}" for e in error.errors()]
        raise refuse("; ".join(found[:5]) + (f"; and {len(found) - 5} more" if len(found) > 5 else "")) from error
    except (ValueError, RecursionError) as error:  # not UTF-8, or not JSON
        raise refuse(f"it is not JSON ({error})") from error
    for index, passage in enumerate(content.passages):
        page = site.pages.get(passage.page)
        if page is None:
            raise refuse(f"passages.{index}.page: {passage.page!r} is not a page of the site map")
        if passage.section is not None and passage.section not in page.sections:
            raise refuse(f"passages.{index}.section: {passage.section!r} is not a section of the page {passage.page!r}")
    return content


# ---- words ----

#: Words that say nothing about the topic: English, and the commonest little words of a few other languages.
_STOPWORDS = frozenset("""
a about all also am an and any anyone anything are arent as at be been but by can cant could couldnt did do does doesnt doing
dont explain find for from get give gonna got guys had has have he hello her hey hi how i id if ill im in into is isnt it its
ive just know let like look looking many may maybe me might my need no not of oh ok okay on once one or our out please really
say says see she should so some something tell than thank thanks that thats the their them then there theres these they thing
things this those to too uh um us want wanna was wasnt we well were what whats when where wheres which who whos why will with
wont would yes you your youre yours
de la el los las un una es son en y o que cual como para con por del se su sus mi hay puedo
le les des du et est ce cette dans pour avec sur je vous votre quel quelle quels quelles qu au aux ou sont une
der die das den dem ein eine ist sind und oder wie wo ich sie ihr ihre mit auf zu im kann
что как где это ли на не по за для есть вас ваш ваша ваши мне мои мой или
क्या है हैं का की के को में से पर और यह वह आप आपकी आपका आपके मैं मुझे मेरा मेरी कैसे कहाँ कहां
""".split())

#: English words visitors swap for each other. A swap counts for less than the word itself.
_SAME = (
    "price pricing cost fee charge much",
    "refund return exchange money back",
    "ship shipping deliver delivery postage dispatch parcel arrive",
    "cancel cancellation unsubscribe terminate",
    "hours open opening close closing",
    "contact phone email call support help",
    "save store keep record retain",
    "guarantee warranty broken faulty damaged repair",
    "job career hiring vacancy",
    "data information personal details privacy",
    "bulk wholesale trade",
)
_SWAP_WEIGHT = 0.5
_NEAR_WEIGHT = 0.6

#: Scripts written without spaces between words (or, for Hangul, with endings attached): cut into overlapping pairs.
_UNSPACED = re.compile(r"[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+")
_ELISION = re.compile(r"(?<![^\W_])(?:[cdjlmnst]|qu)['\u2019](?=[^\W\d_])")
_APOSTROPHE = re.compile(r"['\u2019\u02bc]")
_VOWEL = re.compile(r"[aeiouy]")


def _fold(text: str) -> str:
    """Lower case, one spelling per letter, and no accents ("Café" and "cafe" are the same word). Only the accents of the
    Latin, Greek and Cyrillic scripts go: the vowel signs of Hindi and its neighbours are letters, not decoration."""
    text = unicodedata.normalize("NFKD", text.casefold())
    text = re.sub("[\u0300-\u036f\u200b-\u200d\ufeff]", "", text)
    return _APOSTROPHE.sub("", _ELISION.sub(" ", unicodedata.normalize("NFC", text)))


def _stem(word: str) -> str:
    """Drops an English ending, lightly: "refunds", "refunded" and "refundable" become "refund". Other scripts are left as
    they are; `_near` matches their endings."""
    if not word.isascii() or not word.isalpha() or len(word) < 4:
        return word
    if word.endswith("ies") and len(word) > 4:
        word = word[:-3] + "y"
    elif re.search(r"(?:s|x|z|ch|sh)es$", word):
        word = word[:-2]
    elif word.endswith("s") and not word.endswith(("ss", "us", "is")):
        word = word[:-1]
    for ending, least in (("ation", 4), ("able", 3), ("ment", 3), ("ing", 3), ("ed", 3), ("ly", 4)):
        stem = word[:-len(ending)]
        if word.endswith(ending) and len(stem) >= least and _VOWEL.search(stem):
            word = stem
            break
    if len(word) >= 4 and word.endswith("e") or len(word) >= 6 and word.endswith("y"):
        word = word[:-1]
    if len(word) >= 4 and word[-1] == word[-2]:
        word = word[:-1]
    return word


def words(text: str) -> list[str]:
    """The words of `text` that can carry its topic, in any script, ready to compare."""
    # Letters, digits and combining marks make words. `\w` alone would cut Hindi at every vowel sign.
    spaced = "".join(c if unicodedata.category(c)[0] in "LNM" else " " for c in _fold(text))
    out: list[str] = []
    for word in spaced.split():
        at = 0
        for run in _UNSPACED.finditer(word):
            out += _plain_word(word[at:run.start()])
            piece = run.group()
            out += [piece] if len(piece) == 1 else [piece[i:i + 2] for i in range(len(piece) - 1)]
            at = run.end()
        out += _plain_word(word[at:])
    return out


def _plain_word(word: str) -> list[str]:
    if not word or word in _FOLDED_STOPWORDS or len(word) == 1 and not word.isdigit():
        return []
    return [_stem(word)]


_FOLDED_STOPWORDS = frozenset(_fold(w) for w in _STOPWORDS)
_SWAPS: dict[str, set[str]] = {}
for _group in _SAME:
    _stems = {_stem(w) for w in _group.split()}
    for _word in _stems:
        _SWAPS.setdefault(_word, set()).update(_stems - {_word})


def _near(a: str, b: str) -> bool:
    """The same word with another ending ("privacy" and "private", or a Russian case): most of it is shared from the start."""
    least = max(5 if a.isascii() else 4, math.ceil(0.7 * max(len(a), len(b))))
    return min(len(a), len(b)) >= least and a[:least] == b[:least]


# ---- the search ----

_WEB_ADDRESS = re.compile(r"(?:\b[a-z][a-z0-9+.-]*://|\bwww\.)\S+", re.IGNORECASE)
_SENTENCE = re.compile(r"(?<=[.!?])\s+|(?<=[\u0964\u3002\uff01\uff1f])\s*|\n+")
#: How much a word counts for by where it was found.
_HEADING, _LABEL, _TEXT = 3.0, 2.0, 1.0
#: Of what the question asks, by weight, how much a passage must hold when only its body matches.
_LEAST_COVERAGE = 0.3
#: A match much weaker than the best one is noise.
_LEAST_OF_BEST = 0.35


def _clean(text: str) -> str:
    """Web addresses out, spaces tidied; the lines stay, because a list item often ends without a full stop."""
    lines = (" ".join(line.split()) for line in _WEB_ADDRESS.sub("(a link on the page)", text).splitlines())
    return "\n".join(line for line in lines if line)


@dataclass(frozen=True)
class SiteMatch:
    title: str
    excerpt: str
    page: str | None = None
    section: str | None = None
    #: An id `lead_to` accepts; None for an FAQ answer, which is not on one page.
    destination: str | None = None


@dataclass(frozen=True)
class _Entry:
    match: SiteMatch  # its excerpt is the whole text; `search` cuts it
    heading: frozenset[str]
    label: frozenset[str]
    text: Counter


class SiteSearch:
    """An index over the passages, the FAQ and the described sections, built once."""

    def __init__(self, site: SiteMap, content: SiteContent) -> None:
        self._entries: list[_Entry] = []
        covered = set()
        for p in content.passages:
            self._add_place(site, p.page, p.section, p.heading, p.text)
            covered.add((p.page, p.section))
        for page_id, page in site.pages.items():
            for section_id, section in page.sections.items():
                if section.description and (page_id, section_id) not in covered:
                    self._add_place(site, page_id, section_id, section.label, section.description)
        for item in site.faq:
            self._add(SiteMatch(title=_clean(item.q), excerpt=_clean(item.a)), ())
        self._by_start: dict[str, set[str]] = {}
        for entry in self._entries:
            for word in entry.heading | entry.label | set(entry.text):
                self._by_start.setdefault(word[:4], set()).add(word)

    def _add_place(self, site: SiteMap, page_id: str, section_id: str | None, heading: str, text: str) -> None:
        page = site.pages[page_id]
        section = page.sections[section_id] if section_id else None
        self._add(
            SiteMatch(title=_clean(heading), excerpt=_clean(text), page=page.title, section=section.label if section else None,
                      destination=f"{page_id}.{section_id}" if section_id else page_id),
            [page.title, *([section.label, *section.keywords] if section else [])],
        )

    def _add(self, match: SiteMatch, labels: Iterable[str]) -> None:
        self._entries.append(_Entry(match, frozenset(words(match.title)), frozenset(words(" ".join(labels))),
                                    Counter(words(match.excerpt))))

    def _meanings(self, word: str) -> dict[str, float]:
        """The indexed words that answer to `word`, and how well: itself, the same word with another ending, a swap."""
        found = {w: _NEAR_WEIGHT for w in self._by_start.get(word[:4], ()) if _near(word, w)}
        for swap in _SWAPS.get(word, ()):
            found.setdefault(swap, _SWAP_WEIGHT)
        found[word] = 1.0
        return found

    def search(self, query: str, limit: int = MAX_MATCHES) -> list[SiteMatch]:
        """The passages most likely to answer `query`, best first; empty when none shares a telling word with it."""
        asked = [self._meanings(w) for w in list(dict.fromkeys(words(query[:MAX_QUERY_CHARS])))[:MAX_QUERY_WORDS]]
        if not asked:
            return []
        # Per entry and asked word: how well it matched, and the weight of the best places it was found in.
        table = [[self._found(entry, meanings) for meanings in asked] for entry in self._entries]
        rarity = []
        for column in range(len(asked)):
            holding = sum(1 for row in table if row[column][0])
            rarity.append(math.log(1 + (len(self._entries) - holding + 0.5) / (holding + 0.5)))
        scored = []
        for index, row in enumerate(table):
            coverage = sum(r * strength for r, (strength, _, _) in zip(rarity, row)) / sum(rarity)
            if not coverage or not (coverage >= _LEAST_COVERAGE or any(named for _, _, named in row)):
                continue
            score = sum(r * places for r, (_, places, _) in zip(rarity, row)) * (0.5 + coverage)
            scored.append((-score, index))
        scored.sort()
        out: list[SiteMatch] = []
        told = set()
        for negative, index in scored:
            match = self._entries[index].match
            if len(out) >= limit or -negative < _LEAST_OF_BEST * -scored[0][0]:
                break
            if match.excerpt in told:  # an FAQ answer that repeats a passage
                continue
            told.add(match.excerpt)
            out.append(SiteMatch(match.title, _excerpt(match.excerpt, asked), match.page, match.section, match.destination))
        return out

    @staticmethod
    def _found(entry: _Entry, meanings: dict[str, float]) -> tuple[float, float, bool]:
        """(how well the word matched at best, its score over the places it is in, whether a heading or a label has it)."""
        def held(place) -> list[str]:
            few, many = (meanings, place) if len(meanings) < len(place) else (place, meanings)
            return [word for word in few if word in many]
        heading, label, text = (max((meanings[word] for word in held(place)), default=0.0)
                                for place in (entry.heading, entry.label, entry.text))
        times = max((entry.text[word] for word in held(entry.text)), default=0)
        places = _HEADING * heading + _LABEL * label + _TEXT * text * (1 + times / (times + 2) if times else 0)
        return max(heading, label, text), places, bool(heading or label)


def _excerpt(text: str, asked: list[dict[str, float]]) -> str:
    """At most MAX_EXCERPT_CHARS of `text`: the run of whole sentences that holds the most of what was asked."""
    if len(text) <= MAX_EXCERPT_CHARS:
        return text
    room = MAX_EXCERPT_CHARS - 4  # an ellipsis and a space at each end
    sentences = [s for s in _SENTENCE.split(text) if s]
    best, best_hits, cut_before, cut_after = "", -1.0, False, False
    for start in range(len(sentences)):
        run, end = sentences[start][:room], start + 1
        while end < len(sentences) and len(run) + 1 + len(sentences[end]) <= room:
            run += " " + sentences[end]
            end += 1
        here = set(words(run))
        hits = sum(max((s for w, s in meanings.items() if w in here), default=0.0) for meanings in asked)
        if hits > best_hits:
            best, best_hits, cut_before = run, hits, start > 0
            cut_after = end < len(sentences) or len(sentences[start]) > room
    return f"{'… ' if cut_before else ''}{best}{' …' if cut_after else ''}"


SITE_SEARCH = SiteSearch(SITE, load_site_content())
