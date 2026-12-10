"""A shared camera or screen (D-21): which source is on, and each frame checked again on this side before the model sees it."""
from __future__ import annotations

import asyncio
import base64
from typing import Any

from app.voice.perception import JPEG_MAGIC, PerceptionRejected
from app.voice.session.limits import CAPTURE_SOURCES, FRAME_GAP_SECONDS, MAX_FRAME_BYTES
from app.voice.session.ports import SessionHost


def set_capture(host: SessionHost, event: dict) -> None:
    """The browser's `capture` message: a share started (camera or screen) or stopped (None)."""
    generation = event.get("generation")
    # Every start and Stop advances a client-owned generation. Late proposals from an earlier
    # share cannot become valid again if the visitor starts a new camera share quickly.
    if type(generation) is not int or generation <= host.capture_generation:
        return
    host.capture_generation = generation
    host.capture = event.get("source")
    host.live.state["capture_source"] = host.capture
    host.live.state["capture_generation"] = generation
    for source in CAPTURE_SOURCES:
        host.perception.set_consent(source, source == host.capture)
    if host.capture is None:
        host.live.state["perception"] = {"latest": host.perception.summary()}


async def send_frame(host: SessionHost, data: Any) -> None:
    """D-21's limits, again on this side: a share is on, the data is a JPEG within the cap, and not too soon."""
    now = asyncio.get_running_loop().time()
    # The gap is checked first: a client that floods frames costs no decoding.
    if host.capture is None or now - host.last_frame < FRAME_GAP_SECONDS:
        return
    if not isinstance(data, str) or len(data) > MAX_FRAME_BYTES * 4 // 3 + 4:
        return
    try:
        jpeg = base64.b64decode(data, validate=True)
    except ValueError:
        return
    if not 0 < len(jpeg) <= MAX_FRAME_BYTES or not jpeg.startswith(JPEG_MAGIC):
        return
    try:
        observation = host.perception.ingest_frame(host.capture, jpeg, timestamp=now)
    except PerceptionRejected:
        return
    host.last_frame = now
    host.frames += 1
    host.live.state["perception"] = {"latest": host.perception.summary(), "last_observation_id": observation.id}
    await host.live.send_image(observation.data or b"")
    # D-21: once the frame has been forwarded successfully, retain only metadata.
    host.perception.drop_frame_data(host.capture, observation.id)
