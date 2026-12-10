// Low device battery, as an awareness signal (shell adapter: reads navigator.getBattery, which only some browsers have).
// Where it is missing, or refuses, nothing happens. It reports each time the battery falls into "low" (below 15 % and not
// charging); useAwareness turns that into an `express` event (lowBattery face) through the normal reaction path (D-19).

export const LOW_BATTERY_LEVEL = 0.15

type BatteryLike = {
  level: number
  charging: boolean
  addEventListener(type: string, fn: () => void): void
  removeEventListener(type: string, fn: () => void): void
}
type NavigatorLike = { getBattery?: () => Promise<BatteryLike> }
const realNavigator = (): NavigatorLike | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as NavigatorLike))

export const isLowBattery = (b: Pick<BatteryLike, 'level' | 'charging'>): boolean =>
  Number.isFinite(b.level) && b.level < LOW_BATTERY_LEVEL && !b.charging

/** Calls `onLow` when the battery becomes low (and again only after it has recovered), and `onRecover` when it stops being low. Returns a stop function. */
export function watchLowBattery(onLow: () => void, nav: NavigatorLike | undefined = realNavigator(), onRecover?: () => void): () => void {
  if (!nav || typeof nav.getBattery !== 'function') return () => {}
  let stopped = false
  let release = () => {}
  let wasLow = false
  try {
    nav.getBattery().then(battery => {
      if (stopped) return
      const check = () => {
        const low = isLowBattery(battery)
        if (low && !wasLow) onLow()
        else if (!low && wasLow) onRecover?.()
        wasLow = low
      }
      battery.addEventListener('levelchange', check)
      battery.addEventListener('chargingchange', check)
      release = () => {
        battery.removeEventListener('levelchange', check)
        battery.removeEventListener('chargingchange', check)
      }
      check()
    }).catch(() => {})
  } catch { /* getBattery can throw synchronously under a permissions policy */ }
  return () => { stopped = true; release() }
}
