import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Main from 'resource:///org/gnome/shell/ui/main.js';

import {
  MAX_WINDOWS,
  serializeWindowInventory,
  toMonitorRecord,
  toWindowRecord,
  toWorkspaceRecord,
} from './metadata.js';
import { API_VERSION } from './protocol.js';

const CHANGE_SIGNAL_DELAY_MS = 100;
const MAX_MONITORS = 16;
const MAX_WORKSPACES = 64;
const MIN_WINDOW_WIDTH = 100;
const MIN_WINDOW_HEIGHT = 80;
const MAX_WINDOW_DIMENSION = 16_384;

function rectFromMeta(rect) {
  if (!rect) return null;
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

function isIntegerRect(x, y, width, height) {
  return Number.isInteger(x)
    && Number.isInteger(y)
    && Number.isInteger(width)
    && Number.isInteger(height)
    && width >= MIN_WINDOW_WIDTH
    && height >= MIN_WINDOW_HEIGHT
    && width <= MAX_WINDOW_DIMENSION
    && height <= MAX_WINDOW_DIMENSION;
}

function fitsWorkArea(x, y, width, height, area) {
  if (!area) return false;
  return x >= area.x
    && y >= area.y
    && x + width <= area.x + area.width
    && y + height <= area.y + area.height;
}

export class DesktopService {
  constructor() {
    this._impl = null;
    this._windowsById = new Map();
    this._windowSignalIds = new Map();
    this._displaySignalIds = [];
    this._workspaceSignalIds = [];
    this._changeTimeoutId = 0;
    this._destroyed = false;
    this._connectDisplaySignals();
    this._connectWorkspaceSignals();
  }

  setExportedObject(impl) {
    this._impl = impl;
  }

  GetVersion() {
    return API_VERSION;
  }

  ListWindows() {
    const allWindows = this._normalWindows();
    const visibleWindows = allWindows.slice(0, MAX_WINDOWS);

    this._pruneWindowSignals(visibleWindows);
    this._connectWindowSignals(visibleWindows);

    // An observation creates a fresh id set. A previous id therefore stops
    // resolving as soon as a newer successful ListWindows call is made.
    this._windowsById.clear();
    const records = visibleWindows.map((window) => {
      const id = 'w-' + GLib.uuid_string_random();
      this._windowsById.set(id, window);
      return toWindowRecord({
        id,
        app: this._applicationIdentity(window),
        title: window.get_title() ?? '',
        rect: rectFromMeta(window.get_frame_rect()),
        workspace: this._workspaceIndex(window),
        monitor: window.get_monitor(),
        focused: global.display.focus_window === window,
        minimized: window.minimized,
        maximized: window.maximized_horizontally && window.maximized_vertically,
      });
    }).filter(Boolean);

    return JSON.stringify(serializeWindowInventory(records, allWindows.length));
  }

  Monitors() {
    const allMonitors = Main.layoutManager.monitors ?? [];
    const monitors = allMonitors.slice(0, MAX_MONITORS);
    const records = monitors.map((monitor, index) => {
      let workArea = null;
      try {
        workArea = Main.layoutManager.getWorkAreaForMonitor(index);
      } catch (_error) {
        return null;
      }
      return toMonitorRecord(index, rectFromMeta(monitor), rectFromMeta(workArea));
    }).filter(Boolean);

    return JSON.stringify({
      version: API_VERSION,
      monitors: records,
      truncated: allMonitors.length > monitors.length,
    });
  }

  Workspaces() {
    const manager = global.workspace_manager;
    const totalCount = manager.get_n_workspaces();
    const count = Math.min(totalCount, MAX_WORKSPACES);
    const activeWorkspace = manager.get_active_workspace();
    const workspaces = [];

    for (let index = 0; index < count; index += 1) {
      const workspace = manager.get_workspace_by_index(index);
      const record = toWorkspaceRecord(index, workspace === activeWorkspace);
      if (record) workspaces.push(record);
    }

    return JSON.stringify({ version: API_VERSION, workspaces, truncated: totalCount > count });
  }

  Activate(windowId) {
    const window = this._resolveWindow(windowId);
    if (!window) return false;

    try {
      window.activate(global.get_current_time());
      this._scheduleWindowsChanged();
      return true;
    } catch (_error) {
      return false;
    }
  }

  MoveResize(windowId, x, y, width, height) {
    const window = this._resolveWindow(windowId);
    if (!window || !isIntegerRect(x, y, width, height)) return false;

    const withinAnyWorkArea = (Main.layoutManager.monitors ?? []).some((_monitor, index) => {
      try {
        const area = Main.layoutManager.getWorkAreaForMonitor(index);
        return fitsWorkArea(x, y, width, height, area);
      } catch (_error) {
        return false;
      }
    });
    if (!withinAnyWorkArea) return false;

    try {
      window.move_resize_frame(true, x, y, width, height);
      this._scheduleWindowsChanged();
      return true;
    } catch (_error) {
      return false;
    }
  }

  Minimize(windowId) {
    const window = this._resolveWindow(windowId);
    if (!window) return false;
    try {
      window.minimize();
      this._scheduleWindowsChanged();
      return true;
    } catch (_error) {
      return false;
    }
  }

  Maximize(windowId) {
    const window = this._resolveWindow(windowId);
    if (!window) return false;
    try {
      window.maximize(Meta.MaximizeFlags.BOTH);
      this._scheduleWindowsChanged();
      return true;
    } catch (_error) {
      return false;
    }
  }

  Unmaximize(windowId) {
    const window = this._resolveWindow(windowId);
    if (!window) return false;
    try {
      window.unmaximize(Meta.MaximizeFlags.BOTH);
      this._scheduleWindowsChanged();
      return true;
    } catch (_error) {
      return false;
    }
  }

  Close(_windowId) {
    // D-35 requires a fresh native confirmation for every close. WM-01 has no
    // Tauri confirmation-ticket caller yet, so this operation fails closed.
    return false;
  }

  MoveToWorkspace(windowId, workspaceIndex) {
    const window = this._resolveWindow(windowId);
    const manager = global.workspace_manager;
    if (!window || !Number.isInteger(workspaceIndex)
        || workspaceIndex < 0 || workspaceIndex >= manager.get_n_workspaces()) {
      return false;
    }

    const workspace = manager.get_workspace_by_index(workspaceIndex);
    if (!workspace) return false;
    try {
      window.change_workspace(workspace);
      this._scheduleWindowsChanged();
      return true;
    } catch (_error) {
      return false;
    }
  }

  destroy() {
    this._destroyed = true;
    if (this._changeTimeoutId) {
      GLib.source_remove(this._changeTimeoutId);
      this._changeTimeoutId = 0;
    }

    this._disconnectSignals(global.display, this._displaySignalIds);
    this._disconnectSignals(global.workspace_manager, this._workspaceSignalIds);
    for (const [window, ids] of this._windowSignalIds.entries()) {
      this._disconnectSignals(window, ids);
    }
    this._windowSignalIds.clear();
    this._windowsById.clear();
    this._impl = null;
  }

  _normalWindows() {
    try {
      return global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null)
        .filter((window) => {
          try {
            return window.get_window_type() === Meta.WindowType.NORMAL;
          } catch (_error) {
            return false;
          }
        });
    } catch (_error) {
      return [];
    }
  }

  _applicationIdentity(window) {
    try {
      const applicationId = typeof window.get_gtk_application_id === 'function'
        ? window.get_gtk_application_id()
        : null;
      if (typeof applicationId === 'string' && applicationId.trim()) return applicationId;
    } catch (_error) {
      // Fall through to WM_CLASS on older or non-GTK windows.
    }

    try {
      const wmClass = typeof window.get_wm_class === 'function' ? window.get_wm_class() : null;
      if (typeof wmClass === 'string' && wmClass.trim()) return wmClass;
    } catch (_error) {
      // Keep a bounded, non-sensitive fallback identity.
    }
    return 'Unknown application';
  }

  _workspaceIndex(window) {
    try {
      const workspace = window.get_workspace();
      return workspace ? workspace.index() : null;
    } catch (_error) {
      return null;
    }
  }

  _resolveWindow(windowId) {
    if (typeof windowId !== 'string' || !windowId.startsWith('w-')) return null;
    const window = this._windowsById.get(windowId);
    if (!window) return null;

    // Check the live normal-window inventory again at mutation time. A closed,
    // replaced or non-normal window never remains an actionable target.
    if (!this._normalWindows().includes(window)) {
      this._windowsById.delete(windowId);
      return null;
    }
    return window;
  }

  _connectDisplaySignals() {
    const signals = ['window-created', 'restacked', 'notify::focus-window', 'monitors-changed'];
    for (const signal of signals) {
      try {
        const id = global.display.connect(signal, () => this._scheduleWindowsChanged());
        this._displaySignalIds.push(id);
      } catch (_error) {
        // Signal availability differs slightly across supported Mutter releases.
      }
    }
  }

  _connectWorkspaceSignals() {
    const manager = global.workspace_manager;
    for (const signal of ['workspace-added', 'workspace-removed', 'active-workspace-changed']) {
      try {
        const id = manager.connect(signal, () => this._scheduleWindowsChanged());
        this._workspaceSignalIds.push(id);
      } catch (_error) {
        // Keep the service available if a shell release changes a notification.
      }
    }
  }

  _connectWindowSignals(windows) {
    const signals = [
      'unmanaged',
      'position-changed',
      'size-changed',
      'workspace-changed',
      'notify::title',
      'notify::minimized',
      'notify::maximized-horizontally',
      'notify::maximized-vertically',
    ];

    for (const window of windows) {
      if (this._windowSignalIds.has(window)) continue;
      const ids = [];
      for (const signal of signals) {
        try {
          const id = window.connect(signal, () => this._scheduleWindowsChanged());
          ids.push(id);
        } catch (_error) {
          // A missing optional signal must not break the window inventory.
        }
      }
      this._windowSignalIds.set(window, ids);
    }
  }

  _pruneWindowSignals(liveWindows) {
    const live = new Set(liveWindows);
    for (const [window, ids] of this._windowSignalIds.entries()) {
      if (live.has(window)) continue;
      this._disconnectSignals(window, ids);
      this._windowSignalIds.delete(window);
    }
  }

  _disconnectSignals(object, ids) {
    if (!object) return;
    for (const id of ids) {
      try {
        object.disconnect(id);
      } catch (_error) {
        // An object may already have been destroyed by Mutter.
      }
    }
    ids.length = 0;
  }

  _scheduleWindowsChanged() {
    if (this._destroyed || this._changeTimeoutId) return;
    this._changeTimeoutId = GLib.timeout_add(
      GLib.PRIORITY_DEFAULT,
      CHANGE_SIGNAL_DELAY_MS,
      () => {
        this._changeTimeoutId = 0;
        if (!this._destroyed && this._impl) {
          this._impl.emit_signal(
            'WindowsChanged',
            new GLib.Variant('(s)', [JSON.stringify({ version: API_VERSION })]),
          );
        }
        return GLib.SOURCE_REMOVE;
      },
    );
  }
}
