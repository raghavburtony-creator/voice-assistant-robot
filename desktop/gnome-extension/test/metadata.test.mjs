import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_TITLE_LENGTH,
  MAX_WINDOWS,
  serializeWindowInventory,
  toMonitorRecord,
  toWindowRecord,
} from '../extension/metadata.js';

test('window serialiser exposes only the D-35 metadata allow-list', () => {
  const record = toWindowRecord({
    id: 'w-opaque-id',
    app: 'org.example.Editor',
    title: 'Draft',
    rect: { x: -120, y: 40, width: 800, height: 600 },
    workspace: 2,
    monitor: 1,
    focused: true,
    minimized: false,
    maximized: true,
    pid: 4321,
    executablePath: '/home/visitor/editor',
    contents: 'must not escape',
  });

  assert.deepEqual(record, {
    id: 'w-opaque-id',
    app: 'org.example.Editor',
    title: 'Draft',
    rect: { x: -120, y: 40, width: 800, height: 600 },
    workspace: 2,
    monitor: 1,
    focused: true,
    minimized: false,
    maximized: true,
  });
});

test('window titles are capped at 80 Unicode code points', () => {
  const title = '🪟'.repeat(MAX_TITLE_LENGTH + 8);
  const record = toWindowRecord({
    id: 'w-opaque-id',
    app: 'Editor',
    title,
    rect: { x: 0, y: 0, width: 640, height: 480 },
  });

  assert.equal(Array.from(record.title).length, MAX_TITLE_LENGTH);
  assert.equal(record.title, '🪟'.repeat(MAX_TITLE_LENGTH));
});

test('metadata text strips control characters and folds whitespace', () => {
  const record = toWindowRecord({
    id: 'w-opaque-id',
    app: '  Editor\n\t',
    title: '  private\u0000 title\n  ',
    rect: { x: 0, y: 0, width: 640, height: 480 },
  });

  assert.equal(record.app, 'Editor');
  assert.equal(record.title, 'private title');
});

test('invalid rectangles and missing opaque identifiers fail closed', () => {
  assert.equal(toWindowRecord({
    id: 'w-one',
    app: 'Editor',
    title: '',
    rect: { x: 0, y: 0, width: 0, height: 480 },
  }), null);
  assert.equal(toWindowRecord({
    id: '',
    app: 'Editor',
    title: '',
    rect: { x: 0, y: 0, width: 640, height: 480 },
  }), null);
});

test('inventory is capped at 128 records and reports truncation', () => {
  const records = Array.from({ length: MAX_WINDOWS + 5 }, (_value, index) => ({
    id: 'w-' + index,
    app: 'Editor',
    title: 'Window ' + index,
    rect: { x: 0, y: 0, width: 640, height: 480 },
  }));

  const inventory = serializeWindowInventory(records, records.length);
  assert.equal(inventory.version, 1);
  assert.equal(inventory.windows.length, MAX_WINDOWS);
  assert.equal(inventory.truncated, true);
});

test('monitor serialiser keeps only index and bounded rectangles', () => {
  const monitor = toMonitorRecord(
    1,
    { x: -1920, y: 0, width: 1920, height: 1080 },
    { x: -1920, y: 0, width: 1920, height: 1040 },
  );
  assert.deepEqual(monitor, {
    index: 1,
    rect: { x: -1920, y: 0, width: 1920, height: 1080 },
    workArea: { x: -1920, y: 0, width: 1920, height: 1040 },
  });
});
