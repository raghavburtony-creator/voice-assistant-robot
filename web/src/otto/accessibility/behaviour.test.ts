// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import data from './profiles.json'
import { parseProfiles } from './profiles'
import { createAccessibility } from './apply'
import { AUTOMATIC_BEHAVIOURS, BEHAVIOURS, NO_BEHAVIOUR, PATIENT_ENDPOINT, behaviourFor, vadFor } from './behaviour'
import { DEFAULT_GATE } from '../speechGate'

const PROFILES = parseProfiles(data)
const on = (...ids: string[]) => ids.map(id => ({ id, optional: [] as string[] }))
const settingsOf = (...ids: string[]) => behaviourFor(PROFILES, on(...ids)).settings
const changed = (b: ReturnType<typeof settingsOf>) => (Object.keys(b) as (keyof typeof b)[]).filter(k => b[k])

describe('the behaviour registry and the data agree (D-47, phase 1)', () => {
  it('every behaviour the data flags automatic has a setting, and every setting is flagged', () => {
    const flagged = new Set<string>()
    for (const p of PROFILES.list) for (const a of p.adaptations) {
      if (a.kind === 'behaviour' && a.automatic) flagged.add(a.id)
      if (a.automatic) expect(a.kind, `${p.id}/${a.id}`).toBe('behaviour')
    }
    expect([...flagged].sort()).toEqual([...AUTOMATIC_BEHAVIOURS].sort())
  })

  it('every registry id is a real behaviour adaptation of some profile', () => {
    const real = new Set(PROFILES.list.flatMap(p => p.adaptations.filter(a => a.kind === 'behaviour').map(a => a.id)))
    for (const id of Object.keys(BEHAVIOURS)) expect(real.has(id), id).toBe(true)
  })

  it('confirm-transcript and the phase 2 behaviours are not claimed', () => {
    for (const id of ['confirm-transcript', 'otto-still', 'point-to-captions']) expect(AUTOMATIC_BEHAVIOURS).not.toContain(id)
  })

  it('every setting is switched on by something, so none is dead', () => {
    const used = new Set(Object.values(BEHAVIOURS).flatMap(b => Object.keys(b)))
    expect([...used].sort()).toEqual(Object.keys(NO_BEHAVIOUR).sort())
  })
})

describe('what each profile switches on', () => {
  it('with nothing on, nothing changes', () => {
    expect(behaviourFor(PROFILES, [])).toEqual({ settings: NO_BEHAVIOUR, applied: [] })
  })

  it('deaf: text only, typing first, captions, a visual status and no sound cues', () => {
    expect(changed(settingsOf('deaf')).sort()).toEqual(['captions', 'cuesOff', 'textOnly', 'typingFirst', 'visualStatus'])
  })

  it('hard of hearing: captions, no cues with a visible status, quiet while he speaks, a Repeat button', () => {
    expect(changed(settingsOf('hard-of-hearing')).sort()).toEqual(['captions', 'cuesOff', 'quietWhileSpeaking', 'repeat', 'visualStatus'])
  })

  it('speech difficulties: typing first, a patient endpoint, held pauses; tap to talk only when chosen', () => {
    expect(changed(settingsOf('speech-difficulties')).sort()).toEqual(['holdPauses', 'patientEndpoint', 'typingFirst'])
    const optional = behaviourFor(PROFILES, [{ id: 'speech-difficulties', optional: ['tap-to-talk'] }])
    expect(optional.settings.tapToTalk).toBe(true)
    expect(optional.applied).toContain('tap-to-talk')
  })

  it('an optional behaviour the visitor did not choose is not on', () => {
    expect(settingsOf('speech-difficulties').tapToTalk).toBe(false)
  })

  it('a behaviour that is only planned changes nothing (confirm-transcript)', () => {
    expect(behaviourFor(PROFILES, on('speech-difficulties')).applied).not.toContain('confirm-transcript')
  })

  it('unknown profiles are ignored', () => {
    expect(behaviourFor(PROFILES, on('wizard')).settings).toEqual(NO_BEHAVIOUR)
  })
})

describe('turning profiles off restores everything, in either order', () => {
  it('two profiles that want the same setting: the setting stays until both are off, whichever goes first', () => {
    // deaf and hard-of-hearing both want captions and no cues.
    const both = settingsOf('deaf', 'hard-of-hearing')
    expect(both.captions && both.cuesOff).toBe(true)
    for (const [first, second] of [['deaf', 'hard-of-hearing'], ['hard-of-hearing', 'deaf']]) {
      const afterFirstOff = settingsOf(second)
      expect(afterFirstOff.captions, `${first} off, ${second} still on`).toBe(true)
      expect(afterFirstOff.cuesOff).toBe(true)
      expect(settingsOf()).toEqual(NO_BEHAVIOUR) // and nothing is left behind once both are off
    }
  })

  it('the answer does not depend on the order the profiles were turned on', () => {
    const ids = ['deaf', 'hard-of-hearing', 'speech-difficulties']
    const orders = [ids, [...ids].reverse(), [ids[1], ids[2], ids[0]]]
    const answers = orders.map(order => behaviourFor(PROFILES, on(...order)))
    for (const answer of answers) expect(answer).toEqual(answers[0])
  })

  it('driven by createAccessibility: on, on, off, off leaves the settings as they were at the start', () => {
    sessionStorage.clear()
    const a11y = createAccessibility({ profiles: PROFILES, storageKey: 'test:a11y-behaviour', document })
    const seen: ReturnType<typeof settingsOf>[] = []
    a11y.onChange(active => seen.push(behaviourFor(PROFILES, active).settings))
    a11y.apply('deaf')
    a11y.apply('hard-of-hearing')
    a11y.clear('deaf')
    expect(seen[2].captions).toBe(true) // hard of hearing still wants captions
    expect(seen[2].textOnly).toBe(false) // text mode was deaf's alone, and went with it
    a11y.clear('hard-of-hearing')
    expect(seen[3]).toEqual(NO_BEHAVIOUR)
    a11y.dispose()
  })

  it('clearing "all" restores everything at once', () => {
    sessionStorage.clear()
    const a11y = createAccessibility({ profiles: PROFILES, storageKey: 'test:a11y-behaviour-all', document })
    let last = NO_BEHAVIOUR
    a11y.onChange(active => { last = behaviourFor(PROFILES, active).settings })
    a11y.apply('deaf'); a11y.apply('speech-difficulties', ['tap-to-talk'])
    expect(last.tapToTalk && last.textOnly && last.patientEndpoint).toBe(true)
    a11y.clear('all')
    expect(last).toEqual(NO_BEHAVIOUR)
    a11y.dispose()
  })

  beforeEach(() => sessionStorage.clear())
})

describe('the patient end-of-speech timeout (VAD settings)', () => {
  it('is much longer than the default for the turn, and the wait for a first word', () => {
    const patient = vadFor(DEFAULT_GATE, { patientEndpoint: true, holdPauses: false })
    expect(patient.silenceTimeoutMs).toBe(PATIENT_ENDPOINT.silenceTimeoutMs)
    expect(patient.silenceTimeoutMs).toBeGreaterThanOrEqual(DEFAULT_GATE.silenceTimeoutMs * 3)
    expect(patient.noSpeechTimeoutMs).toBeGreaterThan(DEFAULT_GATE.noSpeechTimeoutMs)
    // Nothing else about the gate changes.
    expect(patient.maxTurnDurationMs).toBeGreaterThan(DEFAULT_GATE.maxTurnDurationMs) // a long turn is not cut at 30 s
    expect({ ...patient, silenceTimeoutMs: 0, noSpeechTimeoutMs: 0, maxTurnDurationMs: 0 }).toEqual({ ...DEFAULT_GATE, silenceTimeoutMs: 0, noSpeechTimeoutMs: 0, maxTurnDurationMs: 0 })
  })

  it('is the very same settings when the profile is off', () => {
    expect(vadFor(DEFAULT_GATE, { patientEndpoint: false, holdPauses: false })).toBe(DEFAULT_GATE)
  })

  it('held pauses bring the long wait with them, or they would still end the turn at 1 s', () => {
    expect(vadFor(DEFAULT_GATE, { patientEndpoint: false, holdPauses: true }).silenceTimeoutMs).toBe(PATIENT_ENDPOINT.silenceTimeoutMs)
  })

  it('never shortens what the app already configured', () => {
    const slow = { ...DEFAULT_GATE, silenceTimeoutMs: 9000, noSpeechTimeoutMs: 30_000 }
    const out = vadFor(slow, { patientEndpoint: true, holdPauses: false })
    expect([out.silenceTimeoutMs, out.noSpeechTimeoutMs]).toEqual([9000, 30_000])
  })
})
