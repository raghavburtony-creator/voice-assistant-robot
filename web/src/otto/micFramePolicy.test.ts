import { describe, expect, it } from 'vitest'
import { isMicTransmitting, micFrameRoute, type MicTransmitState } from './micFramePolicy'

const ready: MicTransmitState = {
  recorderReady: true,
  live: true,
  talkMode: 'push',
  muted: false,
  talking: false,
}

describe('push-to-talk and open-mic intent', () => {
  it('keeps push-to-talk silent until the visitor holds Talk', () => {
    expect(isMicTransmitting(ready)).toBe(false)
    expect(isMicTransmitting({ ...ready, talking: true })).toBe(true)
  })

  it('allows an open mic only while it is unmuted', () => {
    expect(isMicTransmitting({ ...ready, talkMode: 'open', muted: false })).toBe(true)
    expect(isMicTransmitting({ ...ready, talkMode: 'open', muted: true, talking: true })).toBe(false)
  })

  it('never transmits before the recorder is ready or after the session ends', () => {
    expect(isMicTransmitting({ ...ready, talking: true, recorderReady: false })).toBe(false)
    expect(isMicTransmitting({ ...ready, talking: true, live: false })).toBe(false)
    expect(isMicTransmitting({ ...ready, talkMode: 'open', recorderReady: false })).toBe(false)
    expect(isMicTransmitting({ ...ready, talkMode: 'open', live: false })).toBe(false)
  })
})

describe('microphone frames while Otto speaks (D-05)', () => {
  const playing = { transmitting: true, assistantBusy: true, assistantPlaying: true, bargeInEnabled: true }

  it('holds a PTT frame for the barge-in gate instead of sending it directly', () => {
    expect(micFrameRoute(playing)).toBe('barge-in')
  })

  it('does not buffer echo-tail frames after playback has ended', () => {
    expect(micFrameRoute({ ...playing, assistantPlaying: false })).toBe('echo-tail')
  })

  it('discards frames while barge-in is disabled, even if the mic is open', () => {
    expect(micFrameRoute({ ...playing, bargeInEnabled: false })).toBe('echo-tail')
  })

  it('keeps the mic silent when push-to-talk is released over Otto', () => {
    expect(micFrameRoute({ ...playing, transmitting: false })).toBe('idle')
  })

  it('stays idle when not transmitting and Otto is quiet', () => {
    expect(micFrameRoute({
      transmitting: false, assistantBusy: false, assistantPlaying: false, bargeInEnabled: true,
    })).toBe('idle')
  })

  it('sends frames only when the visitor is transmitting and Otto is quiet', () => {
    expect(micFrameRoute({
      transmitting: true, assistantBusy: false, assistantPlaying: false, bargeInEnabled: true,
    })).toBe('send')
  })
})
