// The per-frame microphone route. Pure rules shared by the voice hook and tests (#145).
// "barge-in" means the frame is held locally until BargeInGate accepts sustained speech;
// it is not a permission to forward audio while Otto is audible.

export type MicTalkMode = 'push' | 'open'

export type MicTransmitState = {
  recorderReady: boolean
  live: boolean
  talkMode: MicTalkMode
  muted: boolean
  talking: boolean
}

/** Whether the visitor has intentionally opened the microphone stream for this frame. */
export function isMicTransmitting(state: MicTransmitState): boolean {
  if (!state.recorderReady || !state.live) return false
  return state.talkMode === 'open' ? !state.muted : state.talking
}

export type MicFrameRoute = 'idle' | 'echo-tail' | 'barge-in' | 'send'

export type MicFrameRouteInput = {
  transmitting: boolean
  assistantBusy: boolean
  assistantPlaying: boolean
  bargeInEnabled: boolean
}

/**
 * Selects one of four paths:
 * - idle: the visitor is not sending (push-to-talk is released, muted or not connected);
 * - echo-tail: Otto is settling; discard the microphone frame;
 * - barge-in: Otto is audible; hold the frame for the barge-in gate, never forward it yet;
 * - send: Otto is silent and the visitor deliberately has the mic open.
 */
export function micFrameRoute(input: MicFrameRouteInput): MicFrameRoute {
  if (!input.transmitting) return 'idle'
  if (!input.assistantBusy) return 'send'
  return input.assistantPlaying && input.bargeInEnabled ? 'barge-in' : 'echo-tail'
}
