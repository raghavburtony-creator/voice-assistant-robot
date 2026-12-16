"""Provider-independent perception gateway for Otto's live session.

The gateway is the server-side boundary for page context the browser sends during a live
session. It keeps only the latest observation in memory for the lifetime of that session and
never writes anything to disk. Camera and screen frames are not part of Otto (D-44): they moved,
with phone AR, to their own repository.
"""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass
from typing import Literal

ObservationSource = Literal["browser", "document", "image"]
ObservationKind = Literal["context", "snapshot"]
ConsentState = Literal["granted", "revoked"]

@dataclass(frozen=True)
class Observation:
    id: str
    source: ObservationSource
    kind: ObservationKind
    timestamp: float
    consent: ConsentState
    size_bytes: int = 0
    metadata: dict[str, object] | None = None


class PerceptionRejected(ValueError):
    """A perception input was rejected by the gateway."""


class PerceptionGateway:
    """Normalize and enforce all perception inputs for one Otto live session.

    The gateway deliberately has no model, planner, or routing logic. It only validates
    consent, normalizes observations, and exposes the latest in-memory observation.
    """

    def __init__(self) -> None:
        self._consent: dict[ObservationSource, ConsentState] = {}
        self._latest: dict[ObservationSource, Observation] = {}

    def set_consent(self, source: ObservationSource, granted: bool) -> None:
        state: ConsentState = "granted" if granted else "revoked"
        self._consent[source] = state
        if state == "revoked":
            self._latest.pop(source, None)

    def consent(self, source: ObservationSource) -> ConsentState:
        return self._consent.get(source, "revoked")

    def ingest_context(
        self,
        source: ObservationSource,
        metadata: dict[str, object],
        *,
        timestamp: float | None = None,
    ) -> Observation:
        if source not in ("browser", "document", "image"):
            raise PerceptionRejected("Context source must be browser, document, or image.")
        if self.consent(source) != "granted":
            raise PerceptionRejected(f"{source} perception is not consented.")
        if not isinstance(metadata, dict):
            raise PerceptionRejected("Observation metadata must be an object.")

        observation = Observation(
            id=uuid.uuid4().hex,
            source=source,
            kind="context",
            timestamp=time.monotonic() if timestamp is None else timestamp,
            consent="granted",
            metadata=dict(metadata),
        )
        self._latest[source] = observation
        return observation

    def latest(self, source: ObservationSource) -> Observation | None:
        observation = self._latest.get(source)
        if observation is None or self.consent(source) != "granted":
            return None
        return observation

    def summary(self) -> list[dict[str, object]]:
        """Return provider-independent metadata only; never expose raw data."""
        return [
            {
                "id": item.id,
                "source": item.source,
                "kind": item.kind,
                "timestamp": item.timestamp,
                "consent": item.consent,
                "size_bytes": item.size_bytes,
                "metadata": item.metadata or {},
            }
            for item in self._latest.values()
            if self.consent(item.source) == "granted"
        ]

    def clear(self) -> None:
        """Drop all in-memory perception data at session teardown."""
        self._latest.clear()
        self._consent.clear()

