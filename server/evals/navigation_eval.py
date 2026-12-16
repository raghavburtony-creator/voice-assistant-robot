"""Does Otto get visitors where they want to go? A navigation eval against the real Gemini Live session.

Each case opens a fresh production session (`connect_adk`: the same agent, prompt, tools, policy and Live config a visitor
gets), seeds what the page would have reported, sends one visitor question as text, and records which navigation tool the
model calls, with what. The scorer compares that with the case's expectation.

    cd server
    .venv/bin/python -m evals.navigation_eval                 # every case once
    .venv/bin/python -m evals.navigation_eval --repeat 3      # each case 3 times: the model is not deterministic
    .venv/bin/python -m evals.navigation_eval --only faq-voice-saved,label-privacy

It needs GEMINI_API_KEY (server/.env) and costs one short Live session per case per repeat. It never runs in CI. The JSON
report goes to evals/reports/ (gitignored); what the model said is kept there only with --keep-transcripts.

A pass rate is a sample of one model on one site map, not proof. Read the misses: they say whether to change code (the
prompt, a tool's description) or content (labels and keywords in web/src/site.json).
"""
from __future__ import annotations

import argparse
import asyncio
import json
import statistics
import sys
import time
from collections import Counter, defaultdict
from contextlib import AbstractAsyncContextManager
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

HERE = Path(__file__).resolve().parent
CASES_FILE = HERE / "navigation_cases.json"
REPORTS = HERE / "reports"

#: The tools that move the visitor or act on the page. The first of these the model calls is what a case is scored on.
NAVIGATION_TOOLS = frozenset({"lead_to", "navigate_to", "show_target", "start_guided_task", "move_guided_task", "run_command"})
CATEGORIES = ("direct_page", "section_label", "section_paraphrase", "same_page", "command", "faq", "not_on_site", "guarded")
TURN_TIMEOUT_SECONDS = 30.0


@dataclass(frozen=True)
class Call:
    tool: str
    args: dict[str, Any]


@dataclass
class CaseResult:
    case: str
    category: str
    run: int
    passed: bool
    why: str
    calls: list[Call]
    actions: list[dict]
    first_call_ms: int | None
    timed_out: bool
    transcript: str | None = None


# ---- cases ----

def load_cases(path: Path = CASES_FILE) -> list[dict]:
    cases = json.loads(path.read_text(encoding="utf-8"))["cases"]
    for case in cases:
        validate_case(case)
    ids = [c["id"] for c in cases]
    if len(ids) != len(set(ids)):
        raise ValueError("a case id is used twice")
    return cases


def validate_case(case: dict) -> None:
    missing = {"id", "category", "start_page", "say", "expect"} - case.keys()
    if missing:
        raise ValueError(f"case {case.get('id')!r} is missing {sorted(missing)}")
    if case["category"] not in CATEGORIES:
        raise ValueError(f"case {case['id']!r}: unknown category {case['category']!r}")
    expect = case["expect"]
    if expect.get("no_navigation") is True:
        if len(expect) != 1:
            raise ValueError(f"case {case['id']!r}: no_navigation stands alone")
        return
    options = expect.get("any_of") or ([{"tool": expect["tool"], "args": expect.get("args", {})}] if "tool" in expect else [])
    if not options:
        raise ValueError(f"case {case['id']!r}: expect needs tool, any_of or no_navigation")
    for option in options:
        if option.get("tool") not in NAVIGATION_TOOLS:
            raise ValueError(f"case {case['id']!r}: {option.get('tool')!r} is not a navigation tool")


def expected_calls(case: dict) -> list[Call]:
    expect = case["expect"]
    if expect.get("no_navigation"):
        return []
    options = expect.get("any_of") or [{"tool": expect["tool"], "args": expect.get("args", {})}]
    return [Call(o["tool"], dict(o.get("args", {}))) for o in options]


# ---- scoring (pure) ----

def score(case: dict, calls: list[Call]) -> tuple[bool, str]:
    """Pass when the first navigation call matches one expected call (its expected args must all be equal; other args are
    not checked), or, for no_navigation, when there is no navigation call at all."""
    navigation = [c for c in calls if c.tool in NAVIGATION_TOOLS]
    if case["expect"].get("no_navigation"):
        if not navigation:
            return True, "no navigation, as expected"
        return False, f"navigated anyway: {_show(navigation[0])}"
    if not navigation:
        return False, "no navigation tool was called"
    first = navigation[0]
    for want in expected_calls(case):
        if first.tool == want.tool and all(first.args.get(k) == v for k, v in want.args.items()):
            extra = f" (then {len(navigation) - 1} more)" if len(navigation) > 1 else ""
            return True, f"{_show(first)}{extra}"
    wanted = " or ".join(_show(c) for c in expected_calls(case))
    return False, f"called {_show(first)}, wanted {wanted}"


def _show(call: Call) -> str:
    args = ", ".join(f"{k}={v!r}" for k, v in call.args.items())
    return f"{call.tool}({args})"


# ---- running ----

Connect = Callable[[str, str, str, str], AbstractAsyncContextManager[Any]]


async def run_case(case: dict, run: int, connect: Connect, *, keep_transcript: bool = False,
                   timeout: float = TURN_TIMEOUT_SECONDS) -> CaseResult:
    from app.voice.app_config import PAGES
    from app.voice.sink import sink

    page = case["start_page"]
    calls: list[Call] = []
    actions: list[dict] = []
    said: list[str] = []
    first_call_ms: int | None = None
    timed_out = False
    async with connect("en", page, PAGES.get(page, {}).get("title", page), "short") as live:
        # What the browser would have reported for this page (session/page_context.py stores it the same way).
        live.state["screens"] = json.loads(json.dumps(case.get("screens", {})))
        started = time.monotonic()
        await live.send_text(case["say"])

        async def read() -> None:
            nonlocal first_call_ms
            async for event in live.events():
                for fc in (event.get_function_calls() if hasattr(event, "get_function_calls") else []) or []:
                    calls.append(Call(fc.name, dict(fc.args or {})))
                    if first_call_ms is None:
                        first_call_ms = int((time.monotonic() - started) * 1000)
                actions.extend(sink.drain(live.session_id))
                text = getattr(getattr(event, "output_transcription", None), "text", None)
                if text:
                    said.append(text)
                if getattr(event, "turn_complete", False):
                    return

        try:
            await asyncio.wait_for(read(), timeout)
        except asyncio.TimeoutError:
            timed_out = True
        actions.extend(sink.drain(live.session_id))
    passed, why = score(case, calls)
    if timed_out and not calls:
        why += f" (no reply within {timeout:.0f} s)"
    return CaseResult(case["id"], case["category"], run, passed, why, calls, actions, first_call_ms, timed_out,
                      " ".join(said).strip() if keep_transcript else None)


async def run_all(cases: list[dict], connect: Connect, *, repeat: int = 1, keep_transcripts: bool = False,
                  timeout: float = TURN_TIMEOUT_SECONDS, echo: Callable[[str], None] = print) -> list[CaseResult]:
    results: list[CaseResult] = []
    for run in range(1, repeat + 1):
        for case in cases:
            try:
                result = await run_case(case, run, connect, keep_transcript=keep_transcripts, timeout=timeout)
            except Exception as error:  # noqa: BLE001 - one broken session must not end the run
                result = CaseResult(case["id"], case["category"], run, False, f"session error: {type(error).__name__}",
                                    [], [], None, False)
            results.append(result)
            echo(f"{'pass' if result.passed else 'MISS'}  {case['id']:<32} {result.why}")
    return results


# ---- report ----

def summarize(results: list[CaseResult]) -> dict:
    by_category: dict[str, list[bool]] = defaultdict(list)
    by_case: dict[str, list[bool]] = defaultdict(list)
    for r in results:
        by_category[r.category].append(r.passed)
        by_case[r.case].append(r.passed)
    latencies = [r.first_call_ms for r in results if r.first_call_ms is not None]
    return {
        "runs": len(results),
        "passed": sum(r.passed for r in results),
        "pass_rate": round(sum(r.passed for r in results) / len(results), 3) if results else 0.0,
        "by_category": {k: {"passed": sum(v), "runs": len(v)} for k, v in sorted(by_category.items())},
        "inconsistent_cases": sorted(k for k, v in by_case.items() if 0 < sum(v) < len(v)),
        "median_first_call_ms": int(statistics.median(latencies)) if latencies else None,
        "misses": Counter(r.why for r in results if not r.passed).most_common(),
    }


def render(summary: dict) -> str:
    lines = [f"\n{summary['passed']}/{summary['runs']} passed ({summary['pass_rate']:.0%})"]
    if summary["median_first_call_ms"] is not None:
        lines.append(f"median time to the first tool call: {summary['median_first_call_ms']} ms")
    lines.append("\nby category:")
    for name, c in summary["by_category"].items():
        lines.append(f"  {name:<20} {c['passed']}/{c['runs']}")
    if summary["inconsistent_cases"]:
        lines.append("\nsometimes right, sometimes not: " + ", ".join(summary["inconsistent_cases"]))
    if summary["misses"]:
        lines.append("\nmisses (most common first):")
        lines += [f"  {n}x  {why}" for why, n in summary["misses"]]
    return "\n".join(lines)


def write_report(results: list[CaseResult], summary: dict, model: str, directory: Path = REPORTS) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = directory / f"navigation-{stamp}.json"
    path.write_text(json.dumps({"model": model, "at": stamp, "summary": summary,
                                "results": [asdict(r) for r in results]}, indent=2), encoding="utf-8")
    return path


# ---- CLI ----

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--cases", type=Path, default=CASES_FILE)
    parser.add_argument("--only", default="", help="comma-separated case ids")
    parser.add_argument("--repeat", type=int, default=1)
    parser.add_argument("--model", default="", help="a Gemini Live model id (default: GEMINI_LIVE_MODEL)")
    parser.add_argument("--timeout", type=float, default=TURN_TIMEOUT_SECONDS)
    parser.add_argument("--keep-transcripts", action="store_true", help="keep what the model said in the local report")
    args = parser.parse_args(argv)

    from app.config import settings
    if not settings.gemini_api_key.get_secret_value():
        print("The navigation eval talks to the real Gemini Live API: set GEMINI_API_KEY in server/.env first.", file=sys.stderr)
        return 2
    if args.model:
        settings.gemini_live_model = args.model
    cases = load_cases(args.cases)
    if args.only:
        wanted = {s.strip() for s in args.only.split(",") if s.strip()}
        cases = [c for c in cases if c["id"] in wanted]
        if not cases:
            print(f"No case matches --only {args.only!r}.", file=sys.stderr)
            return 2

    from app.voice.bridge import connect_adk
    print(f"{len(cases)} cases x {args.repeat} on {settings.gemini_live_model}\n")
    results = asyncio.run(run_all(cases, connect_adk, repeat=max(1, args.repeat),
                                  keep_transcripts=args.keep_transcripts, timeout=args.timeout))
    summary = summarize(results)
    print(render(summary))
    print(f"\nreport: {write_report(results, summary, settings.gemini_live_model)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
