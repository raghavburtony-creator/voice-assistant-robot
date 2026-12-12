# Security policy

## Reporting a vulnerability

Please don't open a public issue for a security problem. Report it privately through GitHub: on the repository's **Security** tab, choose **Report a vulnerability**. Include what you found, how to reproduce it and what an attacker could do with it.

You'll get an acknowledgement within a week. Once a fix is ready it is released and the advisory is published, crediting you unless you'd rather stay anonymous.

## What counts

Otto's security rules are decisions in [docs/decisions/README.md](docs/decisions/README.md). A report that breaks one of these is in scope:

- the Gemini API key reaching the browser, a log line or an error message (D-01);
- a model-proposed action or tool argument that skips the server or browser checks (D-02);
- a way past the session caps, which cost money per minute (D-04);
- a wildcard or bypassed origin check on the WebSocket (D-09);
- the page snapshot reading a typed value, a password, hidden or payment field, or a `[data-otto-private]` subtree (D-17);
- stored visitor data (memory, tasks, continuity) readable by another visitor, or kept after a forget request (D-26, D-34, D-35).

Only the latest commit on `main` is supported.
