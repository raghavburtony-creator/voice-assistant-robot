from __future__ import annotations

import pytest

from app.voice.perception import PerceptionGateway, PerceptionRejected


def test_context_requires_explicit_consent() -> None:
    gateway = PerceptionGateway()
    with pytest.raises(PerceptionRejected):
        gateway.ingest_context("browser", {"page": "home"}, timestamp=1.0)


def test_context_is_timestamped_and_consent_checked() -> None:
    gateway = PerceptionGateway()
    gateway.set_consent("browser", True)
    observation = gateway.ingest_context("browser", {"page": "home"}, timestamp=5.0)

    assert observation.source == "browser"
    assert observation.kind == "context"
    assert observation.timestamp == 5.0
    assert gateway.latest("browser") == observation


def test_camera_and_screen_are_not_sources_any_more() -> None:
    # D-44: camera and screen sharing moved out of Otto with phone AR.
    gateway = PerceptionGateway()
    for source in ("camera", "screen"):
        gateway.set_consent(source, True)  # type: ignore[arg-type]
        with pytest.raises(PerceptionRejected):
            gateway.ingest_context(source, {"x": 1}, timestamp=1.0)  # type: ignore[arg-type]
    assert not hasattr(gateway, "ingest_frame")


def test_revoking_consent_removes_latest_observation() -> None:
    gateway = PerceptionGateway()
    gateway.set_consent("browser", True)
    gateway.ingest_context("browser", {"page": "home"}, timestamp=1.0)

    gateway.set_consent("browser", False)

    assert gateway.latest("browser") is None
    assert gateway.summary() == []


def test_summary_is_metadata_only() -> None:
    gateway = PerceptionGateway()
    gateway.set_consent("browser", True)
    gateway.ingest_context("browser", {"page": "home"}, timestamp=1.0)

    summary = gateway.summary()

    assert summary[0]["source"] == "browser"
    assert summary[0]["metadata"] == {"page": "home"}
    assert "data" not in summary[0]
