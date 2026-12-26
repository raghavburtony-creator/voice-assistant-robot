// The one way Otto's panel and cards copy text: the browser's clipboard, and only from the visitor's press. Nothing is sent
// or stored. A browser with no clipboard (an insecure page) or one that refuses gets a clear answer instead of silence.

/** What the visitor is told, on screen and to a screen reader. */
export const COPY_NOTES = {
  done: 'Copied.',
  failed: "Couldn't copy: the browser didn't allow it. Select the text and copy it yourself.",
} as const

/** Copies `text`. False when the clipboard is missing or refused it. Call it straight from the click. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
