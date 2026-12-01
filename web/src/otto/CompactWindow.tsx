import { useEffect, useState } from 'react'
import {
  getDesktopWindowPreferences,
  onCompactState,
  sendCompactCommand,
  setCompactAlwaysOnTop,
  setDesktopWindowMode,
  type CompactVoiceState,
  type DesktopWindowPreferences,
} from './desktop'
import OttoRobot from './robot/OttoRobot'
import './compact-window.css'

const INITIAL_STATE: CompactVoiceState = {
  status: 'idle',
  micMuted: false,
  micReady: false,
  talkMode: 'push',
  talking: false,
  latestLine: '',
}
const DEFAULT_PREFERENCES: DesktopWindowPreferences = {
  mode: 'compact',
  compactAlwaysOnTop: false,
}

function statusLabel(status: string): string {
  switch (status) {
    case 'connecting': return 'Connecting'
    case 'listening': return 'Listening'
    case 'speaking': return 'Otto is speaking'
    case 'error': return 'Needs attention'
    case 'ended': return 'Conversation ended'
    default: return 'Ready when you are'
  }
}

export default function CompactWindow() {
  const [voice, setVoice] = useState(INITIAL_STATE)
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES)
  const [pinError, setPinError] = useState('')
  const [pinSaving, setPinSaving] = useState(false)
  const active = ['connecting', 'listening', 'speaking'].includes(voice.status)

  useEffect(() => {
    let disposed = false
    let unlisten: (() => void) | undefined
    void (async () => {
      const stop = await onCompactState(next => { if (!disposed) setVoice(next) })
      if (disposed) { stop(); return }
      unlisten = stop
      const saved = await getDesktopWindowPreferences()
      if (!disposed && saved) setPreferences(saved)
      await sendCompactCommand({ type: 'ready' })
    })().catch(() => {
      if (!disposed) setPinError('The full assistant window is not responding.')
    })
    return () => { disposed = true; unlisten?.() }
  }, [])

  async function changePin(enabled: boolean) {
    setPinSaving(true)
    setPinError('')
    try {
      await setCompactAlwaysOnTop(enabled)
      setPreferences(current => ({ ...current, compactAlwaysOnTop: enabled }))
    } catch {
      setPinError('Otto could not update the window pin setting.')
    } finally {
      setPinSaving(false)
    }
  }

  async function showFullWindow() {
    try { await setDesktopWindowMode('full') }
    catch { setPinError('The full assistant window could not be opened.') }
  }

  return <main className="compact-window">
    <header className="compact-window__header">
      <div className="compact-window__avatar" aria-hidden="true">
        <span>O</span>
        <OttoRobot
          className="compact-window__robot"
          pose={voice.status === 'speaking' ? 'talking' : voice.status === 'listening' ? 'listening' : voice.status === 'connecting' ? 'thinking' : 'idle'}
          expression={voice.status === 'error' ? 'alert' : voice.status === 'connecting' ? 'searching' : voice.status === 'speaking' ? 'excited' : 'happy'}
        />
      </div>
      <div className="compact-window__identity">
        <h1>Otto</h1>
        <p role="status">{statusLabel(voice.status)}</p>
      </div>
      <span className={active ? 'compact-window__indicator is-active' : 'compact-window__indicator'} aria-hidden="true" />
    </header>

    <section className="compact-window__message" aria-live="polite">
      {voice.latestLine || (active ? 'Your conversation is in progress.' : 'Your desktop companion is ready.')}
    </section>

    <section className="compact-window__controls" aria-label="Voice controls">
      {active && voice.micReady && voice.talkMode === 'open' && <button type="button" onClick={() => { void sendCompactCommand({ type: 'toggle_mute' }) }}>
        {voice.micMuted ? 'Turn microphone on' : 'Mute microphone'}
      </button>}
      {active && voice.micReady && voice.talkMode === 'push' && <button type="button" aria-pressed={voice.talking}
        onClick={() => { void sendCompactCommand({ type: 'toggle_talk' }) }}>
        {voice.talking ? 'Release Talk' : 'Talk'}
      </button>}
      {voice.status === 'speaking' && <button type="button" onClick={() => { void sendCompactCommand({ type: 'stop_speaking' }) }}>
        Stop Otto speaking
      </button>}
      {active && <button type="button" className="is-quiet" onClick={() => { void sendCompactCommand({ type: 'stop' }) }}>
        End conversation
      </button>}
      <button type="button" className="is-primary" onClick={() => { void sendCompactCommand({ type: 'show_full' }) }}>
        Open full controls
      </button>
    </section>

    <footer className="compact-window__footer">
      <label>
        <input type="checkbox" checked={preferences.compactAlwaysOnTop} disabled={pinSaving}
          onChange={event => { void changePin(event.target.checked) }} />
        Keep on top
      </label>
      <button type="button" className="compact-window__full" onClick={() => { void showFullWindow() }}>
        Full window
      </button>
    </footer>
    {pinError && <p className="compact-window__error" role="status">{pinError}</p>}
  </main>
}
