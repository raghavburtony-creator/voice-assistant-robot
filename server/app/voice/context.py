"""Page-scoped browser context rules shared by the voice tools and bridge (D-23)."""
from __future__ import annotations

#: What the page can show, e.g. {"cards": false}. One per session, sent by our own adapter: it is never cleared on navigation,
#: and never refused for lack of room (session/page_context.py), or Otto would promise a card nobody sees.
CHANNELS_CONTEXT_KEY = "channels"
PAGE_SCOPED_CONTEXT_KEYS = ("guide_targets", "guide_tasks", "destinations")


def clear_page_context(screens: dict) -> None:
    """Invalidate lists reported by the page being left; retain conversation/task state."""
    for key in PAGE_SCOPED_CONTEXT_KEYS:
        if key in screens:
            screens[key] = None
