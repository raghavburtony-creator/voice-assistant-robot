// Browser signals for contextual props (awareness/contextual.ts). Shell: reads matchMedia, window and scroll. Each helper
// returns a stop function that removes every listener and timer it added. They only report a boolean; no value of the page
// is read (D-17).

/** Calls `onChange` with whether the visitor prefers a dark colour scheme, now and on every change. */
export function watchPrefersDark(onChange: (dark: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const report = () => onChange(query.matches)
  report()
  query.addEventListener('change', report)
  return () => query.removeEventListener('change', report)
}

/** True when scrolling `pxPerSecond` or more over a sample of at least `sampleMs`. Pure, so it is tested without a browser. */
export const isFastScroll = (deltaPx: number, elapsedMs: number, pxPerSecond: number): boolean =>
  elapsedMs > 0 && Math.abs(deltaPx) / (elapsedMs / 1000) >= pxPerSecond

export type FastScrollOptions = { pxPerSecond?: number; sampleMs?: number; settleMs?: number }

/**
 * Calls `onChange(true)` while the page scrolls at least `pxPerSecond` (default 2500), and `onChange(false)` once it has been
 * calmer for `settleMs` (default 1200). Reports only changes.
 */
export function watchFastScroll(onChange: (fast: boolean) => void, options: FastScrollOptions = {}): () => void {
  if (typeof window === 'undefined') return () => {}
  const { pxPerSecond = 2500, sampleMs = 100, settleMs = 1200 } = options
  let lastY = window.scrollY
  let lastT = performance.now()
  let fast = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const set = (value: boolean) => { if (value !== fast) { fast = value; onChange(value) } }
  const onScroll = () => {
    const now = performance.now()
    const elapsed = now - lastT
    if (elapsed < sampleMs) return
    const y = window.scrollY
    if (isFastScroll(y - lastY, elapsed, pxPerSecond)) {
      set(true)
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(() => { timer = undefined; set(false) }, settleMs)
    }
    lastY = y
    lastT = now
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    window.removeEventListener('scroll', onScroll)
    if (timer !== undefined) clearTimeout(timer)
  }
}
