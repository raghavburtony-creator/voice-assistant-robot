export const MAX_WINDOWS = 128;
export const MAX_TITLE_LENGTH = 80;
export const MAX_APP_LENGTH = 120;
const MAX_ID_LENGTH = 64;

function cleanText(value, limit) {
  if (typeof value !== 'string') return '';
  const normalized = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return Array.from(normalized).slice(0, limit).join('');
}

function safeInteger(value, minimum, maximum) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum
    ? value
    : null;
}

function toRect(value) {
  if (!value || typeof value !== 'object') return null;
  const x = safeInteger(value.x, -1_000_000, 1_000_000);
  const y = safeInteger(value.y, -1_000_000, 1_000_000);
  const width = safeInteger(value.width, 1, 100_000);
  const height = safeInteger(value.height, 1, 100_000);
  if (x === null || y === null || width === null || height === null) return null;
  return { x, y, width, height };
}

export function toWindowRecord(input) {
  if (!input || typeof input !== 'object') return null;

  const id = cleanText(input.id, MAX_ID_LENGTH);
  const app = cleanText(input.app, MAX_APP_LENGTH);
  const rect = toRect(input.rect);
  if (!id || !app || !rect) return null;

  return {
    id,
    app,
    title: cleanText(input.title, MAX_TITLE_LENGTH),
    rect,
    workspace: safeInteger(input.workspace, 0, 1_000_000),
    monitor: safeInteger(input.monitor, 0, 1_000_000),
    focused: input.focused === true,
    minimized: input.minimized === true,
    maximized: input.maximized === true,
  };
}

export function serializeWindowInventory(records, totalCount = records?.length ?? 0) {
  const normalized = Array.isArray(records)
    ? records.map(toWindowRecord).filter(Boolean)
    : [];
  const reportedCount = Number.isSafeInteger(totalCount) && totalCount >= 0
    ? totalCount
    : normalized.length;

  return {
    version: 1,
    windows: normalized.slice(0, MAX_WINDOWS),
    truncated: reportedCount > MAX_WINDOWS || normalized.length > MAX_WINDOWS,
  };
}

export function toMonitorRecord(index, rect, workArea) {
  const safeIndex = safeInteger(index, 0, 1_000_000);
  const safeRect = toRect(rect);
  const safeWorkArea = toRect(workArea);
  if (safeIndex === null || !safeRect || !safeWorkArea) return null;
  return { index: safeIndex, rect: safeRect, workArea: safeWorkArea };
}

export function toWorkspaceRecord(index, active) {
  const safeIndex = safeInteger(index, 0, 1_000_000);
  if (safeIndex === null) return null;
  return { index: safeIndex, active: active === true };
}
