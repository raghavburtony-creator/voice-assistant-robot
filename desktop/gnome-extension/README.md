# Otto GNOME Shell bridge (WM-01)

This directory contains an independently written GNOME Shell extension for Otto. It exposes a small, versioned session-D-Bus interface so the later Tauri host can observe and arrange ordinary application windows on GNOME 46 and later.

It is not connected to Otto's voice tools yet. Do not treat installing this extension as enabling voice control. The host bridge, session consent, server/browser policy and observe → act → verify flow are separate follow-up work (#159–#163).

## Install

From the repository root, run:

```bash
desktop/gnome-extension/scripts/install.sh
```

The installer checks for GNOME Shell 46+, copies the extension into the current user's GNOME extension directory and enables it. On Wayland, log out and back in before use. Remove it with:

```bash
desktop/gnome-extension/scripts/uninstall.sh
```

## D-Bus contract

- Bus name: `io.otto.Desktop`
- Object path: `/io/otto/Desktop`
- Interface: `io.otto.Desktop`
- API version: `1`

Introspect and inspect the API:

```bash
gdbus introspect --session --dest io.otto.Desktop --object-path /io/otto/Desktop
gdbus call --session --dest io.otto.Desktop --object-path /io/otto/Desktop --method io.otto.Desktop.GetVersion
gdbus call --session --dest io.otto.Desktop --object-path /io/otto/Desktop --method io.otto.Desktop.ListWindows
```

The interface returns bounded JSON for windows, monitors and workspaces; typed methods expose focus, move/resize, minimise, maximise, restore and workspace changes. Window records are capped at 128, titles at 80 Unicode code points, and metadata is copied through an explicit allow-list. Opaque ids are scoped to the latest successful inventory read and revalidated against live normal windows for every mutation.

Move/resize requires integer geometry within a monitor work area. `Close` returns `false` until the native host supplies the fresh one-use confirmation required by D-35. No generic command, Eval or arbitrary method forwarding exists.

## Tests

From `web/`:

```bash
npm run test:gnome-extension
npm run check:gnome-extension
```

These tests cover the pure metadata serializers and fixed D-Bus schema. They do not replace a real GNOME Wayland check. The owner acceptance step is to verify `ListWindows` and `MoveResize` with `gdbus` on Zorin after logging out and back in.

The extension is written independently. gnomelets is a design reference only; no GPL-3.0 source is copied.
