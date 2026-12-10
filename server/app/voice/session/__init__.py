"""What one `Bridge` does, split by concern. The bridge (`app/voice/bridge.py`) stays the one entry point (D-22).

Each module here holds the behaviour for one area of a live session: page context, capture frames, continuity, the
Memory panel, pending items and approvals, handoffs, and background tasks. The per-session state stays on the `Bridge`;
these functions receive it as a `SessionHost` (ports.py) and receive the process-wide stores from the bridge as
arguments, so nothing here builds a store, an engine or an agent, and nothing here imports the bridge, the route, the
tools list or an SDK (`tests/test_architecture.py` checks it).

The rule for calls between areas: inside one module, functions call each other directly; across areas, they go through
the host's method (`host._send_pending()`), so the bridge stays the one hub and injects the stores it owns.
"""
