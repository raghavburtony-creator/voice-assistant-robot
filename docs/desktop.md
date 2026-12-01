# Desktop companion development

Otto's desktop runtime is a Tauri v2 shell around the existing React application. The native host is the only component allowed to perform desktop actions; browser mode keeps the same web experience and reports desktop actions as unavailable.

## Local checks

From `web/`:

```bash
npm test
npm run build
npm run desktop:check
npm run desktop:test
```

For a development desktop window:

```bash
npm run desktop:dev
```

For a release bundle:

```bash
npm run desktop:build
```

The Tauri build uses the same `web/dist` output as the normal web build. Set `VITE_API_URL` to the reachable Otto server origin when the packaged application needs to connect to a remote server.

## CI and packaging

`.github/workflows/desktop.yml` runs the web tests/build plus native Rust checks on Ubuntu, Windows and macOS. The packaging job then builds a Tauri bundle on each platform and uploads the generated bundle as a workflow artifact.

The workflow deliberately does not require a Gemini API key: packaging and runtime-boundary tests exercise the shell without opening a live voice session.

## Permission and runtime boundary

The desktop host exposes a closed action enum and asks the visitor for confirmation inside the native command before execution. Supported actions are limited to:

- minimize/restore Otto
- move Otto to the centre, left, right, top or bottom of the current monitor
- launch Calculator
- launch Text Editor

Movement uses the current monitor work area, including monitors with negative desktop coordinates. Application launch reports process dispatch, not proof that the launched application's window is ready. A movement is not reported as successful solely because the native API accepted it: the bridge takes a fresh metadata-only desktop observation and compares Otto's final position with the requested named destination. If that observation does not match, the bridge repeats the read-only observation once; it never repeats the action. A missing observation, or a second mismatch, is returned as a verification failure. Application launch remains explicitly `process_spawned` because the current contract does not observe whether the launched application's window became ready.

Desktop awareness is separate from microphone consent. When enabled during a conversation it exposes only the bounded metadata already defined by the desktop contract; it does not capture screenshots, keystrokes, process ids or executable paths.

## Planned: Otto as a desktop personal assistant (E7)

Planned work, not shipped behaviour. The brief is [upgrade.md](../upgrade.md); the slices and milestones are in [roadmap.md](roadmap.md#e7-desktop-personal-assistant). Q-11 is answered by D-35, which amends D-24 and D-25; Q-13 remains open in [decisions.md](decisions.md). Q-12 is answered by D-32: the desktop memory identity, host-to-server binding, visitor controls and per-kind retention are decided, but implementation remains planned in #164–#166. Q-14 is answered by D-33: durable task, approval, outbox, handoff and audit state is separately consented, local-only and time-bounded, but implementation remains planned in #172–#176. The #158–#163 window-management implementation, the #143 roaming reader and the #144 launcher remain unshipped.

### What is wrong today

- **Window behaviour.** `tauri.conf.json` makes one 420×640 window with `alwaysOnTop: true` and `decorations: false`, and nothing in the app draws a title bar, a drag region or minimise, maximise and close buttons. Otto floats over every application instead of behaving like one.
- **No view of other windows.** The host can act only on Otto's own window, and reads the foreground window on Windows only. On Linux, desktop awareness reports the monitor, Otto's window and the cursor.
- **Wayland position.** GNOME Wayland does not give a client its own window position, so `otto.x`/`otto.y` are null and move verification in `desktop.ts` cannot pass there.

### Window model (0.4)

| Mode | Behaviour |
|---|---|
| Full | A normal decorated application window: taskbar entry, focus, minimise, maximise, restore, close, stacked by the window manager like any other app. Never on top unless the visitor asks. |
| Compact | A small second window with Otto and the voice controls. The visitor may pin it on top; the model can't. |

Size, position and mode are saved by the host between runs.

### App lifecycle (0.4, SHELL-04)

Taken as concepts from AnyModelBot's Electron shell and built with Tauri plugins:
- **One instance.** A second launch focuses the running window (`tauri-plugin-single-instance`).
- **Tray.** Show, hide and quit, with a badge counting pending items once 0.9 lands.
- **Close to tray.** A setting, off by default. When off, closing the window quits Otto.
- **Start at login.** A setting, off by default; it starts hidden in the tray (`tauri-plugin-autostart`, which supports Linux).

### Which session works

| Session on GNOME (Zorin OS 18.1, GNOME 46) | Listing and moving other windows |
|---|---|
| Wayland (the default) | Only through the Otto GNOME Shell extension. X11 tools (`xdotool`, `wmctrl`) see XWayland clients only, `org.gnome.Shell.Eval` is disabled, and `org.gnome.Shell.Introspect` is read-only and allow-listed. |
| Xorg ("Zorin OS on Xorg" at login) | Through the same extension. No second backend is planned. |
| Other desktops (KDE, wlroots), Windows, macOS | Not planned for E7; the shell (0.4) must not regress there. |

### Window management architecture (0.5)

1. **Otto GNOME Shell extension** (GJS, ES modules, GNOME 46 and later): runs inside the shell, reads `Meta.Window` (frame rect, WM class, title, workspace, monitor, focus, minimised or maximised) and performs `activate`, `move_resize_frame`, `minimize`, `maximize`, `unmaximize`, `delete` and workspace moves. It exports these on the session D-Bus and emits a signal when windows change. It is written for Otto; [gnomelets](https://github.com/raghavburtony-creator/gnomelets) is a design reference only (GPL-3.0, see [source-attribution.md](source-attribution.md)). Enabling a newly installed extension on Wayland needs a logout and login.
2. **Tauri host:** a `zbus` client reads `DesktopState` (monitors, workspaces, windows, Otto's own window) and computes what changed since the previous read. Window ids are opaque handles valid only until the window closes.
3. **Server and browser:** `desktop_observe` and `desktop_window` are checked tools on the server (closed kinds, an id from the latest observation, a closed layout vocabulary such as `left_half` or `beside`), and `toAssistantAction` checks the action again. The model never sends coordinates from free text.
AnyModelBot drives the desktop through the Cua Driver binary. On Wayland that reads windows through AT-SPI and acts only on the foreground window through XWayland, and nothing checks the result, so it is a reference for its bounded tool list, not the backend.

4. **Observe → act → verify:** every action reads the state, acts, reads again and compares with what was asked, re-reads once on a mismatch, and otherwise returns a verification failure that Otto says out loud. This generalises the shipped move check (`verifyDesktopMovement`).

### Consent and trust boundary (0.5; D-35)

D-35 is the policy contract. WM-01 now ships the standalone GNOME Shell extension and its typed D-Bus endpoint; it is not yet connected to Otto's Tauri host, session-consent controls or voice tools:

- **Read:** The session-only **Share desktop context with Otto** switch (D-24) gates fresh, on-demand window observations. A snapshot contains at most 128 normal GNOME application windows and bounded monitor/workspace metadata. Each window exposes only an opaque host id, app identity, an 80-character title, frame rectangle, monitor/workspace ids and focus/minimised/maximised state. It contains no content, screenshot, process id, executable path, command line, input events or activity history; it is discarded when the switch or conversation ends.
- **Control:** A second, separate **Allow Otto to arrange windows** switch is off by default and session-only. Sharing context does not grant control. While control is on, focus, move, resize, minimise, maximise, restore and workspace changes are allowed from the closed tool vocabulary. The host and extension accept only ids from the latest observation and re-check the live target before acting; layouts are named values, never model-supplied coordinates.
- **Higher-risk operations:** Closing another app's window and launching an app require a fresh native OS confirmation for the exact operation every time. Launch candidates come from a host-built list of up to 256 valid installed .desktop entries; the model sends only an opaque list id, never an executable, path, URL, arguments or shell text. A launch result means process spawned, not window ready.
- **GNOME trust boundary:** The Otto Shell extension is trusted host code on the same-user session bus, with a narrow typed D-Bus API and no Eval or generic command forwarding. The host and extension both validate consent, ids and operations. A missing extension, stale observation or failed verification denies the operation. Each mutation is observed, acted on, verified and recorded in a metadata-only audit. #143's roaming reader stays stricter: top-edge rectangles only, no titles.

### GNOME Shell bridge (WM-01)

The standalone extension lives in [desktop/gnome-extension](../desktop/gnome-extension/). It targets GNOME Shell 46 and later and owns the session-bus name `io.otto.Desktop` at `/io/otto/Desktop`, interface `io.otto.Desktop`, API version 1.

Install it for the current user from the repository root:

```bash
desktop/gnome-extension/scripts/install.sh
```

On Wayland, log out and back in after installing. Inspect the exported interface and version:

```bash
gdbus introspect --session --dest io.otto.Desktop --object-path /io/otto/Desktop
gdbus call --session --dest io.otto.Desktop --object-path /io.otto/Desktop --method io.otto.Desktop.GetVersion
gdbus call --session --dest io.otto.Desktop --object-path /io.otto/Desktop --method io.otto.Desktop.ListWindows
```

The API returns at most 128 normal application windows, title-capped at 80 Unicode code points, plus bounded monitor and workspace descriptors. Records are copied through an allow-list; no process ids, executable paths, screenshots or application contents are exposed. Window ids are opaque and are replaced on every fresh `ListWindows` call. Mutations re-check that an id still resolves to a live normal window. Move/resize coordinates are integer-bounded and must fit a monitor work area. The extension emits a debounced `WindowsChanged` signal.

`Close` is deliberately fail-closed for now: D-35 requires a fresh native confirmation for each close, and the native confirmation-ticket bridge is a later slice. This WM-01 endpoint is not yet called by Otto's voice assistant; the Tauri client, session-scoped consent checks, server/browser tools and observe → act → verify integration remain follow-up work (#159–#163). The install script enables the extension; remove it with `desktop/gnome-extension/scripts/uninstall.sh`.

Run the pure serializer and protocol tests from `web/`:

```bash
npm run test:gnome-extension
npm run check:gnome-extension
```

### Memory on the desktop (0.6)

Persistent memory already exists on the server (`memory_service.py`, SQLite) but switches on only with a trusted-proxy identity (D-26), which the desktop companion doesn't have. Q-12 proposes an opaque owner identity created by the Tauri host. See [roadmap.md](roadmap.md#06-personal-memory-blocked-by-q-12).

### Durable work on the desktop (0.9)

D-33 answers Q-14. A separate desktop setting, off by default, governs persistent background work; enabling memory does not enable task persistence. The planned local SQLite store keeps task metadata and replay-safe inputs/results for no more than 30 days, task-bound approvals as pending requests for at most 24 hours (requiring re-approval after a restart), unacknowledged control events for at most seven days, visitor-approved one-use handoff notes for 24 hours, and metadata-only policy audit rows for 30 days. No transcripts, audio, frames, page snapshots, desktop observations, typed values, files or arbitrary tool arguments/results are stored. This is a decision contract only; #172–#176 remain implementation work.

## Troubleshooting

- If `desktop:check` or `desktop:test` fails on Linux, install the Tauri WebKitGTK/system packages used by the CI workflow.
- If `desktop:build` cannot find native build tools, install the platform's Rust/Tauri prerequisites and retry.
- If the packaged application starts but cannot reach Otto, check `VITE_API_URL` and the server's network accessibility.
- Browser mode does not require Tauri and remains supported through the normal Vite commands.
- If the WM-01 D-Bus name is missing, run the install script, log out and back in on Wayland, then check `gnome-extensions list --enabled` and `gdbus introspect --session --dest io.otto.Desktop --object-path /io/otto/Desktop`.
