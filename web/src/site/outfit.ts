// The wardrobe's rules, pure: what to wear, what comes off, a random outfit, and how Otto reacts. The site folder is
// shell, but this file imports only the robot's own prop contract.
import { NO_PROPS, PROPS, PROP_SLOTS, type PropName, type PropSet, type PropSlot, type RobotExpression } from '../otto/robot/robot'

export const SLOT_LABEL: Record<PropSlot, string> = { eyes: 'Eyes', head: 'Head', neck: 'Neck' }

/** The words for a prop, as the visitor reads them. */
export const PROP_LABEL: Record<PropName, string> = {
  roundGlasses: 'round glasses', sunglasses: 'sunglasses', glasses3d: '3D glasses', monocle: 'monocle', heartGlasses: 'heart glasses',
  skiGoggles: 'ski goggles', headsetMic: 'headset', gradCap: 'graduation cap', spaceHelmet: 'space helmet', partyHat: 'party hat',
  crown: 'crown', topHat: 'top hat', beanie: 'beanie', chefHat: 'chef hat', cowboyHat: 'cowboy hat', halo: 'halo',
  antennaBobble: 'antenna', flower: 'flower', bowTie: 'bow tie', scarf: 'scarf',
}

/** The face Otto pulls when a prop goes on; every other prop makes him happy. */
const REACTIONS: Partial<Record<PropName, RobotExpression>> = {
  sunglasses: 'smug', heartGlasses: 'love', crown: 'proud', partyHat: 'excited', monocle: 'smug', halo: 'shy',
  skiGoggles: 'thrilled', spaceHelmet: 'starry', glasses3d: 'curious', cowboyHat: 'playful',
}
export const reactionFor = (name: PropName): RobotExpression => REACTIONS[name] ?? 'happy'
/** How long the reaction face stays before the chapter's own face returns. */
export const REACTION_MS = 2000

/** `set` with `name` on, or off again when it is already worn. */
export function toggleProp(set: PropSet, slot: PropSlot, name: PropName): PropSet {
  return { ...set, [slot]: set[slot] === name ? null : name } as PropSet
}
export const wear = (set: PropSet, slot: PropSlot, name: PropName): PropSet => ({ ...set, [slot]: name }) as PropSet
export const takeOff = (set: PropSet, slot: PropSlot): PropSet => ({ ...set, [slot]: null })

/** The worn props in slot order. */
export const wornNames = (set: PropSet): PropName[] => PROP_SLOTS.flatMap(s => (set[s] ? [set[s] as PropName] : []))
export const describe = (set: PropSet): string => wornNames(set).map(n => PROP_LABEL[n]).join(', ') || 'nothing'
export const sameOutfit = (a: PropSet, b: PropSet) => PROP_SLOTS.every(s => a[s] === b[s])

/** A random outfit that differs from `current`. Each slot is filled about two times in three. `rand` is injectable. */
export function randomOutfit(current: PropSet, rand: () => number = Math.random): PropSet {
  const draw = (): PropSet => {
    const next: PropSet = { ...NO_PROPS }
    for (const s of PROP_SLOTS) {
      const list = PROPS[s] as readonly PropName[]
      if (rand() < 0.67) (next as Record<PropSlot, PropName | null>)[s] = list[Math.min(list.length - 1, Math.floor(rand() * list.length))]
    }
    return next
  }
  let next = draw()
  for (let i = 0; i < 8 && sameOutfit(next, current); i++) next = draw()
  if (sameOutfit(next, current)) { // a stubborn random source: change one slot for certain
    const list = PROPS.eyes as readonly PropName[]
    next = wear(next, 'eyes', list[(list.indexOf(current.eyes as PropName) + 1) % list.length])
  }
  return next
}

/** The first prop in `next` that was not in `prev`: the one to react to. */
export function newlyWorn(prev: PropSet, next: PropSet): PropName | null {
  for (const s of PROP_SLOTS) if (next[s] && next[s] !== prev[s]) return next[s] as PropName
  return null
}
