// What the hearing and speech profiles change in Otto himself (D-47, phase 1). Core: plain data in, answers out, no DOM.
//
// A profile's `behaviour` adaptations name a change to how Otto works (text only, captions, a longer wait for the visitor to
// finish). Each id here maps to the settings it switches on. The settings in force are worked out from what is on right now:
// an OR over every active adaptation. So there is nothing to remember and nothing to put back: turning a profile off simply
// leaves its adaptations out of the next answer, and two profiles that want the same setting never undo each other, in either
// order (a stack of apply/undo pairs would). The shell (Otto.tsx, useVoiceAssistant.ts, VoiceAssistant.tsx) reads the answer.
//
// Per visit only, like the rest of D-47: nothing here is stored, and nothing it changes is written to the visitor's saved
// choices (consent, talk mode, the config's sound switch). The profile itself lives in this tab's storage (apply.ts).

import { chosen, type ActiveProfile, type Profiles } from './profiles'

/** Everything a behaviour adaptation can switch on. All off is how Otto works with no profile. */
export type Behaviour = {
  /** The session is text: the microphone is not asked for and not required. The visitor may still choose it. */
  textOnly: boolean
  /** The typing box is shown and takes focus first. */
  typingFirst: boolean
  /** The conversation log is the captions: always there, scrollable, and not snapped away from what the visitor is reading. */
  captions: boolean
  /** The state (listening, thinking, answering, done, error) is shown as text plus an icon in the status line. */
  visualStatus: boolean
  /** No sound cues (the chirps that follow Otto's gestures). */
  cuesOff: boolean
  /** No ambient chirps while Otto speaks. */
  quietWhileSpeaking: boolean
  /** The last answer stays on screen, with a Repeat button that plays it again. */
  repeat: boolean
  /** A much longer end-of-speech timeout, and a button to end the turn by hand. */
  patientEndpoint: boolean
  /** Otto never answers while the visitor may still be talking: pauses inside a turn are not sent to the server. */
  holdPauses: boolean
  /** Push-to-talk instead of an open microphone. */
  tapToTalk: boolean
}

export const NO_BEHAVIOUR: Behaviour = {
  textOnly: false, typingFirst: false, captions: false, visualStatus: false, cuesOff: false, quietWhileSpeaking: false,
  repeat: false, patientEndpoint: false, holdPauses: false, tapToTalk: false,
}

/** adaptation id -> the settings it switches on. The ids are the `behaviour` ids in profiles.json that carry `automatic`. */
export const BEHAVIOURS: Readonly<Record<string, Partial<Behaviour>>> = {
  // deaf
  'text-mode': { textOnly: true, typingFirst: true },
  'captions-always': { captions: true },
  'visual-status': { visualStatus: true, cuesOff: true },
  // hard of hearing (captions-on is also in older-adults)
  'captions-on': { captions: true },
  'cues-optional': { cuesOff: true, visualStatus: true },
  'reduce-background': { quietWhileSpeaking: true },
  'repeat-on-request': { repeat: true },
  // speech difficulties
  'type-first-class': { typingFirst: true },
  'long-endpoint': { patientEndpoint: true },
  'no-barge-in': { holdPauses: true },
  'tap-to-talk': { tapToTalk: true },
}

/** The ids the browser switches on by itself. profiles.json must flag exactly these `automatic` (a test checks both ways). */
export const AUTOMATIC_BEHAVIOURS: readonly string[] = Object.keys(BEHAVIOURS)

export type BehaviourResult = {
  settings: Behaviour
  /** The adaptation ids in force (each once), for the page context the server reads. */
  applied: string[]
}

/** The settings in force for the profiles that are on. Pure, and the same whatever order the profiles were turned on in. */
export function behaviourFor(profiles: Profiles, active: readonly ActiveProfile[]): BehaviourResult {
  const settings: Behaviour = { ...NO_BEHAVIOUR }
  const applied = new Set<string>()
  for (const entry of active) {
    const profile = profiles.get(entry.id)
    if (!profile) continue
    for (const a of chosen(profile, entry.optional)) {
      const on = a.kind === 'behaviour' ? BEHAVIOURS[a.id] : undefined
      if (!on) continue
      applied.add(a.id)
      for (const [key, value] of Object.entries(on) as [keyof Behaviour, boolean][]) if (value) settings[key] = true
    }
  }
  return { settings, applied: [...applied].sort() }
}

/** The end-of-speech timeouts of a patient visitor (ms): a pause, a block or a long search for a word is not the end. */
export const PATIENT_ENDPOINT = { silenceTimeoutMs: 4000, noSpeechTimeoutMs: 15_000, maxTurnDurationMs: 90_000 } as const

/** The microphone's end-of-turn settings with the patient endpoint applied. Never shorter than what the app configured. */
export function vadFor<T extends { silenceTimeoutMs: number; noSpeechTimeoutMs: number; maxTurnDurationMs: number }>(base: T, behaviour: Pick<Behaviour, 'patientEndpoint' | 'holdPauses'>): T {
  // Never answering over the visitor needs the long wait too: held pauses under a 1 s timeout would still end the turn early.
  if (!behaviour.patientEndpoint && !behaviour.holdPauses) return base
  return {
    ...base,
    maxTurnDurationMs: Math.max(base.maxTurnDurationMs, PATIENT_ENDPOINT.maxTurnDurationMs),
    silenceTimeoutMs: Math.max(base.silenceTimeoutMs, PATIENT_ENDPOINT.silenceTimeoutMs),
    noSpeechTimeoutMs: Math.max(base.noSpeechTimeoutMs, PATIENT_ENDPOINT.noSpeechTimeoutMs),
  }
}
