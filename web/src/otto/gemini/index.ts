// otto-mascot/gemini: an optional proxy-only adapter that wires the host's backend voice session into Otto.
// Import it only if you use it; the mascot itself does not load it. Gemini credentials and provider traffic stay server-side
// (D-01, D-33, D-40).
//
// Through your own backend, speaking this repo's protocol (server/app/voice/route.py):
//
//   import { createGeminiVoiceBridge } from 'otto-mascot/gemini'
//   const bridge = createGeminiVoiceBridge(document.querySelector('otto-mascot')!, {
//     transport: { type: 'proxy', url: 'wss://example.com/ws/voice' }, microphone: true,
//   })
//   talkButton.onclick = () => bridge.connect()   // from a click: audio and the mic need a gesture
//   hangUp.onclick = () => bridge.close()
//
// The backend owns Gemini session creation, credentials, SDK protocol and checked tool execution. The browser adapter
// accepts only Otto's proxy protocol; it does not connect to Google endpoints or parse Gemini SDK messages.
//
// Two channels: the bubble gets only what reads well aloud; code blocks and links come to `onVisual` for your panel.
// Your backend builds its own system prompt with the exported buildOttoSystemPrompt helper.
export { createGeminiVoiceBridge, mapEvent } from './bridge'
export type { BridgeState, GeminiVoiceBridge, GeminiVoiceBridgeOptions, OttoAction, VoiceBridgeTarget } from './bridge'
export { createChannelSplitter, splitChannels, toSpoken } from './channels'
export type { ChannelChunk, ChannelSplitter, VisualPart } from './channels'
export { buildOttoSystemPrompt } from './prompt'
export type { OttoPromptContext } from './prompt'
export { parseProxyMessage } from './transports'
export type { BridgeEvent, ProxyTransportOptions, TransportOptions } from './transports'
