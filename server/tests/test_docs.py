"""The indexed topic-based decision register, labels, milestones and issue templates stay consistent."""
from __future__ import annotations

import html
import json
import os
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
DECISION_DIR = ROOT / "docs" / "decisions"
INDEX_TEXT = (DECISION_DIR / "README.md").read_text(encoding="utf-8")
TOPIC_FILES = sorted(p for p in DECISION_DIR.glob("*.md") if p.name != "README.md")
TOPIC_TEXTS = {p: p.read_text(encoding="utf-8") for p in TOPIC_FILES}
DECISIONS = "\n".join(TOPIC_TEXTS.values())
CONTRIBUTING = (ROOT / "CONTRIBUTING.md").read_text(encoding="utf-8")
LABELS = json.loads((ROOT / ".github" / "labels.json").read_text(encoding="utf-8"))
MILESTONES = json.loads((ROOT / ".github" / "milestones.json").read_text(encoding="utf-8"))
TEMPLATES = sorted((ROOT / ".github" / "ISSUE_TEMPLATE").glob("[0-9]-*.yml"))

SECTIONS = ["Why", "Scope", "Out of scope", "Done when", "Read first", "Blocks / Blocked by", "Parent"]
Q_STATUS = re.compile(r"^(open|dropped|answered by D-\d{2})$")
D_STATUS = re.compile(r"^(current|amended by D-\d{2}|superseded by D-\d{2})$")


def _section(text: str, heading: str) -> str:
    start = text.index(heading)
    end = text.find("\n## ", start + len(heading))
    return text[start:] if end == -1 else text[start:end]


def _table(text: str) -> list[list[str]]:
    """The body rows of the first markdown table in text, as stripped cells."""
    rows = [line for line in text.splitlines() if line.startswith("|")]
    return [[cell.strip() for cell in row.strip("|").split("|")] for row in rows[2:]]


def _sort_ids(ids: list[str]) -> list[str]:
    return sorted(ids, key=lambda value: int(value[2:]))


DECISION_IDS = _sort_ids(re.findall(r"^## (D-\d{2}) ", DECISIONS, flags=re.M))
QUESTION_ROWS = {
    row[0]: row
    for topic_text in TOPIC_TEXTS.values()
    if "## Open questions" in topic_text
    for row in _table(_section(topic_text, "## Open questions"))
    if row and row[0].startswith("Q-")
}
QUESTION_IDS = _sort_ids(list(QUESTION_ROWS))
INDEX = _table(_section(INDEX_TEXT, "## Complete ID index"))


def _decision_blocks():
    for path, topic_text in TOPIC_TEXTS.items():
        lines = topic_text.splitlines()
        for index, line in enumerate(lines):
            if not re.match(r"^## D-\d{2} ", line):
                continue
            end = index + 1
            while end < len(lines) and not lines[end].startswith("## "):
                end += 1
            yield line.split()[1], "\n".join(lines[index:end]), path


def test_decision_and_question_numbers_are_unique_and_have_no_gaps():
    for prefix, ids in (("D-", DECISION_IDS), ("Q-", QUESTION_IDS)):
        numbers = [int(item[2:]) for item in ids]
        assert len(numbers) == len(set(numbers)), f"{prefix} numbers repeat: {ids}"
        assert numbers == list(range(1, len(numbers) + 1)), f"{prefix} numbers skip or are out of order: {ids}"


def test_next_free_numbers_are_right():
    match = re.search(r"Next free: \*\*D-(\d{2})\*\*, \*\*Q-(\d{2})\*\*", INDEX_TEXT)
    assert match, "the Next free line is missing from decision register rules"
    assert int(match[1]) == len(DECISION_IDS) + 1
    assert int(match[2]) == len(QUESTION_IDS) + 1


def test_index_lists_every_decision_and_question_once_with_a_known_status():
    expected = DECISION_IDS + QUESTION_IDS
    assert [row[0] for row in INDEX] == expected
    for row in INDEX:
        pattern = D_STATUS if row[0].startswith("D-") else Q_STATUS
        assert pattern.match(row[-1]), f"{row[0]} has an unknown status: {row[-1]!r}"


def test_every_decision_and_question_is_indexed_in_exactly_one_topic_file():
    for row in INDEX:
        match = re.search(r"\]\(([^)]+\.md)\)", row[3])
        assert match, f"{row[0]} has no topic-file link"
        topic_path = (DECISION_DIR / match[1]).resolve()
        assert topic_path.is_relative_to(DECISION_DIR.resolve()) and topic_path.is_file(), row
        topic_text = topic_path.read_text(encoding="utf-8")
        assert len(re.findall(rf"^## {re.escape(row[0])} ", topic_text, flags=re.M)) == (1 if row[0].startswith("D-") else 0), row
        assert row[0] in topic_text, f"{row[0]} is not recorded in {topic_path.name}"


def test_index_status_of_a_question_matches_its_topic_row():
    for row in INDEX:
        if row[0] in QUESTION_ROWS:
            assert row[-1] == QUESTION_ROWS[row[0]][-1], f"{row[0]} index and topic status differ"


def test_every_decision_has_decision_why_and_where():
    blocks = list(_decision_blocks())
    assert len(blocks) == len(DECISION_IDS)
    for number, body, path in blocks:
        for part in ("**Decision:**", "**Why:**", "**Where:**"):
            assert part in body, f"{number} in {path.name} has no {part}"


def test_amended_or_superseded_decisions_point_at_a_real_one():
    for row in INDEX:
        target = re.search(r"by (D-\d{2})", row[-1])
        if target:
            assert target[1] in DECISION_IDS, f"{row[0]} points at {target[1]}, which doesn't exist"


def test_labels_are_well_formed_and_cover_type_priority_and_difficulty():
    names = [label["name"] for label in LABELS]
    assert len(names) == len(set(names)), "a label is defined twice"
    for label in LABELS:
        assert re.fullmatch(r"[0-9A-F]{6}", label["color"]), label
        assert 0 < len(label["description"]) <= 100, f"GitHub caps a label description at 100 characters: {label['name']}"
    for group in ("type: ", "priority: ", "difficulty: "):
        assert any(name.startswith(group) for name in names), f"no {group!r} labels"


def test_contributing_documents_exactly_the_defined_labels_and_milestones():
    documented = {row[0].strip("`"): row[1].replace("`", "") for row in _table(_section(CONTRIBUTING, "## Labels"))}
    assert documented == {label["name"]: label["description"] for label in LABELS}
    milestones = {row[0]: row[1] for row in _table(_section(CONTRIBUTING, "## Milestones"))}
    assert milestones == {m["title"]: m["description"] for m in MILESTONES}


def _markdown_without_fenced_code(text: str) -> str:
    """Remove fenced code blocks before checking links and headings."""
    kept: list[str] = []
    fence_char: str | None = None
    fence_size = 0
    for line in text.splitlines():
        fence_pattern = " {0,3}(" + chr(96) + "{3,}|~{3,})"
        match = re.match(fence_pattern, line)
        if fence_char is None:
            if match:
                marker = match.group(1)
                fence_char, fence_size = marker[0], len(marker)
                continue
            kept.append(line)
            continue
        if match and match.group(1)[0] == fence_char and len(match.group(1)) >= fence_size:
            fence_char, fence_size = None, 0
    return "\n".join(kept)


def _github_heading_anchors(text: str) -> set[str]:
    """Build GitHub-style automatic heading ids, including duplicate suffixes."""
    source = _markdown_without_fenced_code(text)
    seen: dict[str, int] = {}
    anchors: set[str] = set()
    for line in source.splitlines():
        match = re.match(r" {0,3}#{1,6}\s+(.+?)\s*#*\s*$", line)
        if not match:
            continue
        heading = html.unescape(match.group(1))
        heading = re.sub(r"!\[([^\]]+)\]\([^)]+\)", r"\1", heading)
        heading = heading.replace(chr(96), "").lower()
        slug = "".join(char for char in heading if char.isalnum() or char in " _-")
        slug = slug.strip().replace(" ", "-")
        count = seen.get(slug, 0)
        seen[slug] = count + 1
        anchors.add(slug if count == 0 else f"{slug}-{count}")
    return anchors


def test_tracked_markdown_links_and_heading_anchors_resolve():
    """Every relative Markdown link/image and local heading anchor must resolve."""
    root = ROOT.resolve()
    skipped = {".git", "node_modules", ".venv", "dist", "dist-lib", "test-results", "playwright-report"}
    markdown_files: list[Path] = []
    # os.walk prunes the skipped folders instead of walking all of node_modules and then filtering.
    for folder, subfolders, files in os.walk(root):
        subfolders[:] = [name for name in subfolders if name not in skipped]
        markdown_files.extend(Path(folder, name) for name in files if name.endswith(".md"))
    markdown_files.sort()
    documents = {path: path.read_text(encoding="utf-8") for path in markdown_files}
    anchor_cache = {path: _github_heading_anchors(text) for path, text in documents.items()}
    link_pattern = re.compile(r"!?\[[^]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))")
    reference_pattern = re.compile(r"(?m)^ {0,3}\[[^]]+\]:\s*(?:<([^>]+)>|([^\s]+))")
    failures: list[str] = []

    for source, raw in documents.items():
        visible = _markdown_without_fenced_code(raw)
        visible = re.sub(r"\x60+[^\n]*?\x60+", "", visible)
        targets = [
            match.group(1) or match.group(2)
            for match in link_pattern.finditer(visible)
        ]
        targets.extend(
            match.group(1) or match.group(2)
            for match in reference_pattern.finditer(visible)
        )
        for target in targets:
            parsed = urlsplit(target)
            if parsed.scheme or parsed.netloc or target.startswith("//"):
                continue
            relative_path = unquote(parsed.path)
            destination = (
                (root / relative_path.lstrip("/"))
                if relative_path.startswith("/")
                else (source.parent / relative_path)
            ).resolve()
            if not destination.is_relative_to(root):
                failures.append(f"{source.relative_to(root)}: link escapes repository: {target}")
                continue
            if not destination.exists():
                failures.append(f"{source.relative_to(root)}: missing target: {target}")
                continue
            if parsed.fragment and destination.is_file() and destination.suffix.lower() == ".md":
                anchors = anchor_cache.get(destination)
                if anchors is None:
                    anchors = _github_heading_anchors(destination.read_text(encoding="utf-8"))
                    anchor_cache[destination] = anchors
                fragment = unquote(parsed.fragment)
                if fragment not in anchors:
                    failures.append(f"{source.relative_to(root)}: missing anchor #{fragment} in {destination.relative_to(root)}")

    assert not failures, "Broken Markdown links/anchors:\n" + "\n".join(failures)


@pytest.mark.parametrize("template", TEMPLATES, ids=lambda p: p.name)
def test_issue_templates_have_every_section_and_only_defined_labels(template: Path):
    form = yaml.safe_load(template.read_text(encoding="utf-8"))
    assert form["name"] and form["description"], f"{template.name} needs a name and a description"
    fields = [field for field in form["body"] if field["type"] != "markdown"]
    ids = [field["id"] for field in fields]
    assert len(ids) == len(set(ids)), f"{template.name} repeats a field id"
    sections = [field["attributes"]["label"] for field in fields]
    for section in SECTIONS:
        assert section in sections, f"{template.name} has no {section!r} section"
        assert fields[sections.index(section)]["validations"]["required"], f"{template.name}: {section!r} must be required"
    names = {label["name"] for label in LABELS}
    for used in form.get("labels", []):
        assert used in names, f"{template.name} uses a label that .github/labels.json doesn't define: {used}"


def test_template_chooser_and_label_workflow_are_valid_yaml():
    config = yaml.safe_load((ROOT / ".github" / "ISSUE_TEMPLATE" / "config.yml").read_text(encoding="utf-8"))
    assert isinstance(config["blank_issues_enabled"], bool)
    workflow = yaml.safe_load((ROOT / ".github" / "workflows" / "sync-labels.yml").read_text(encoding="utf-8"))
    assert workflow["permissions"] == {"contents": "read", "issues": "write"}


def test_there_is_a_template_for_tasks_epics_and_questions():
    assert [p.name for p in TEMPLATES] == ["1-task.yml", "2-epic.yml", "3-question.yml"]
