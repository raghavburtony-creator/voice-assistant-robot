> **Section:** A10 · **Scope:** The browser/server deployment split, secret handling, allowed origins, session caps and optional persistence/extension configuration.
> **Responsibilities and boundaries:** The web app is static/browser-hosted; the server is a WebSocket-capable FastAPI service. Deployment controls server secrets and the trusted proxy/extension boundaries.
> **Relationships and contracts:** Environment-backed settings are validated in server/app/config.py. Continuity, memory and extensions require separate configuration and consent.
> **Status:** Current hosting/config behaviour is described in the root README and implemented in config.py. No provider is prescribed by this specification.
> **Decisions:** D-01, D-04, D-09, D-26, D-32, D-34, D-45.
> **Implementation:** server/app/config.py; server/app/main.py; server/app/voice/route.py; web/vite.config.ts; web/src/otto.config.ts.
> **Tests:** Server configuration, voice, continuity and privacy test files; CI workflows.
> **Related:** A3–A4, A7–A9; voice-and-sessions and memory-and-privacy decisions; UML 03.
# A10 Deployment and configuration

## Hosting model

The project has two deployable surfaces: a WebSocket-capable FastAPI server and a static web application. The root README's [Deploying](../../README.md#deploying) section is authoritative for operator-facing setup and environment examples.

## Server settings

`server/app/config.py` defines environment settings and validators. Important boundaries include:

- `GEMINI_API_KEY` is a server-side secret and never a browser build variable (D-01).
- `CORS_ORIGINS` is an explicit comma-separated list; wildcards are rejected (D-09).
- `MAX_SESSION_SECONDS` and `MAX_SESSIONS` bound live-session cost (D-04).
- `CONTINUITY_TRUST_PROXY` is off by default. Continuity requires a trusted proxy boundary and opaque identity headers (D-26).
- `OWNER_COOKIE_SECRET` is separately used for anonymous per-browser owner identity; an empty secret leaves that owner-cookie feature disabled (D-34).
- `WORK_STORE_PATH` is the SQLite file for durable background work (tasks and their inputs, kept 30 days; D-35). It must be on storage that survives a restart, or recovery has nothing to read.
- `OTTO_SITE_FILE` names the site map the server loads (D-45). The default is `web/src/site.json` in this repository; a server deployed without the `web/` folder must set it, or it refuses to start. Deploy the web build and the server from the same commit: each end checks Otto's actions against its own copy of the file, so two different copies reject each other's ids.
- `OTTO_SITE_CONTENT_FILE` names the reviewed passages `search_site` answers from. The default is `site.content.json` in the site map's folder. Without the file the server starts with no passages; a file that is not valid, or names a page the site map lacks, stops it.
- `OTTO_ENABLED_EXTENSIONS` and `OTTO_MCP_SERVERS` are deployment-controlled opt-in capabilities; the default configuration enables none.

## Single process

The server assumes one process: run one uvicorn worker. The live-session counter (`route._active`) is already a process global, and the durable task engine (`bridge.task_engine`, started and closed by the lifespan in `main.py`) holds its running tasks and the visitor's attached sessions in memory. Two workers on one `WORK_STORE_PATH` would each re-run the other's interrupted tasks at start. Scale by sharding visitors across processes with separate store files, not by adding workers to one.

## Deployment lifecycle

The deployment operator owns secret management, origin registration, any trusted proxy, storage paths and explicitly enabled extensions. A deployment must not enable continuity, memory or external capabilities merely because feature code exists. Verify the site/domain relationship and cookie settings described in the root README before enabling owner-scoped features.

## CI and build

The workflow boundaries are catalogued in [A9](testing.md). The root README and [CONTRIBUTING.md](../../CONTRIBUTING.md#build-test-and-lint) retain the exact developer commands; this fragment does not replace them.
