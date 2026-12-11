// The kit's layers (docs/decisions/README.md D-13). Fails when an import crosses a layer the wrong way.
//   core   pure rules and data: no React, no packages, no browser globals, no app config; imports only core
//   shell  everything else in otto/: adapters (Web Audio, WebSocket, storage, speech) and React; may read otto.config.ts
//   app    otto.config.ts, App.tsx, the lab: may import the kit; the kit never imports them, except shell -> otto.config.ts

import { describe, expect, it } from 'vitest'

/** Core files, relative to src/otto. A new pure module goes here, with its test. */
const CORE = [
  'awareness/ambient.ts',
  'awareness/avatar.ts',
  'awareness/busy.ts',
  'awareness/contextual.ts',
  'awareness/events.ts',
  'awareness/environmental.ts',
  'awareness/page.ts',
  'awareness/reactions.ts',
  'awareness/touch.ts',
  'capture.ts',
  'config.ts',
  'contextBudget.ts',
  'gemini/channels.ts',
  'gemini/prompt.ts',
  'gesture-control/gesture.ts',
  'guidance/friction.ts',
  'guidance/guide.ts',
  'guidance/help.ts',
  'guidance/task.ts',
  'idle.ts',
  'micDiagnostic.ts',
  'micFramePolicy.ts',
  'mouth.ts',
  'movement/stage.ts',
  'robot/gestures.ts',
  'robot/props.ts',
  'robot/phoneAR.ts',
  'robot/robot.ts',
  'runtimeId.ts',
  'soundCues.ts',
  'speechGate.ts',
  'turnTelemetry.ts',
  'sign/sign.ts',
  'signRecognition.ts',
]

const raw = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
/** Sources keyed by path relative to src/, e.g. 'otto/idle.ts'. */
const SRC = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.replace(/^\/src\//, ''), v]))

const BROWSER_GLOBALS = /\b(window|document|navigator|localStorage|sessionStorage|AudioContext|requestAnimationFrame|matchMedia|WebSocket)\b/

const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

function specifiers(code: string): string[] {
  const c = stripComments(code)
  return [...c.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map(m => m[1])
}

/** The src/-relative file an import points at, or the bare specifier for a package. */
function resolve(from: string, spec: string): string {
  if (!spec.startsWith('.')) return spec
  const parts = from.split('/').slice(0, -1)
  for (const seg of spec.split('?')[0].split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  const base = parts.join('/')
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(p => p in SRC) ?? base
}

describe('layers', () => {
  it('lists only files that exist', () => {
    for (const f of CORE) expect(SRC, f).toHaveProperty(`otto/${f}`)
  })

  it.each(CORE)('core %s imports only core', file => {
    const path = `otto/${file}`
    const wrong = specifiers(SRC[path]).map(s => resolve(path, s)).filter(t => !CORE.includes(t.replace(/^otto\//, '')))
    expect(wrong, `${path} may import only core files`).toEqual([])
  })

  it.each(CORE)('core %s uses no browser globals', file => {
    expect(stripComments(SRC[`otto/${file}`]).match(BROWSER_GLOBALS)?.[0]).toBeUndefined()
  })

  it('phone AR hit testing and anchor transforms stay inside the local browser adapter', () => {
    const source = stripComments(SRC['otto/robot/usePhoneAR.ts'] + SRC['otto/robot/phoneAR.ts'])
    expect(source).toContain('requestHitTestSource')
    expect(source).toContain('createAnchor')
    expect(source).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource)\b/)
    expect(source).not.toMatch(/\b(sendText|sendCapture|sendFrame)\b/)
  })

  it('phone AR depth buffers stay in the frame loop: never sent, never stored (#219)', () => {
    for (const file of ['otto/robot/usePhoneAR.ts', 'otto/robot/phoneAR.ts', 'otto/robot/PhoneARControls.tsx']) {
      const source = stripComments(SRC[file])
      expect(source, file).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource|postMessage)\b/)
      expect(source, file).not.toMatch(/\b(localStorage|sessionStorage|indexedDB|caches|cookie)\b/)
    }
    expect(stripComments(SRC['otto/robot/usePhoneAR.ts'])).toContain('getDepthInformation')
  })

  it('phone AR hand input and touch controls stay local and add no camera fallback', () => {
    for (const file of ['otto/robot/usePhoneAR.ts', 'otto/robot/phoneAR.ts', 'otto/robot/PhoneARControls.tsx']) {
      const source = stripComments(SRC[file])
      expect(source, file).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource)\b/)
      expect(source, file).not.toMatch(/\b(getUserMedia|getDisplayMedia|MediaPipe|HandLandmarker)\b/)
      expect(source, file).not.toMatch(/\bsend[A-Z]\w*\(/)
    }
  })

  it('the kit never imports the host app', () => {
    const app = /^(App|main|lab)(\.tsx?)?$|^lab\//
    const wrong = Object.keys(SRC).filter(f => f.startsWith('otto/'))
      .flatMap(f => specifiers(SRC[f]).map(s => [f, resolve(f, s)] as const))
      .filter(([, t]) => app.test(t))
    expect(wrong).toEqual([])
  })

  it('<otto-mascot> never reaches the app config', () => {
    const seen = new Set<string>()
    const walk = (f: string) => {
      if (seen.has(f) || !(f in SRC)) return
      seen.add(f)
      for (const s of specifiers(SRC[f])) walk(resolve(f, s))
    }
    walk('otto/element/index.ts')
    expect(seen.size).toBeGreaterThan(10)
    expect([...seen].filter(f => f === 'otto.config.ts')).toEqual([])
  })
})
