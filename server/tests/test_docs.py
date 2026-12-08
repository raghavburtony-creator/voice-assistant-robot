"""The indexed topic-based decision register, labels, milestones and issue templates stay consistent."""
from __future__ import annotations

import json
import re
from pathlib import Path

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
