import assert from 'node:assert/strict';
import test from 'node:test';

import {
  API_VERSION,
  BUS_NAME,
  DBUS_INTERFACE_XML,
  OBJECT_PATH,
} from '../extension/protocol.js';

test('D-Bus API is versioned and uses the fixed Otto interface', () => {
  assert.equal(API_VERSION, 1);
  assert.equal(BUS_NAME, 'io.otto.Desktop');
  assert.equal(OBJECT_PATH, '/io/otto/Desktop');
  assert.match(DBUS_INTERFACE_XML, /interface name="io\.otto\.Desktop"/);
});

test('D-Bus surface contains only the named methods and typed arguments', () => {
  for (const method of [
    'GetVersion',
    'ListWindows',
    'Monitors',
    'Workspaces',
    'Activate',
    'MoveResize',
    'Minimize',
    'Maximize',
    'Unmaximize',
    'Close',
    'MoveToWorkspace',
  ]) {
    assert.match(DBUS_INTERFACE_XML, new RegExp('<method name="' + method + '">'));
  }

  assert.match(DBUS_INTERFACE_XML, /<arg type="s" direction="in" name="windowId"\/>/);
  assert.match(DBUS_INTERFACE_XML, /<arg type="i" direction="in" name="x"\/>/);
  assert.match(DBUS_INTERFACE_XML, /<signal name="WindowsChanged">/);
  assert.doesNotMatch(DBUS_INTERFACE_XML, /Eval|Exec|Command|Shell/);
});
