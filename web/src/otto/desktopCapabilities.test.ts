import { describe, expect, it } from 'vitest'
import { describeDesktopCapabilities } from './desktopCapabilities'
import type { DesktopStatus } from './desktop'

const status = (overrides: Partial<DesktopStatus> = {}): DesktopStatus => ({
  runtime: 'tauri',
  platform: 'linux',
  version: '0.1.0',
  sessionType: 'wayland',
  desktop: 'ubuntu:GNOME',
  gnomeExtensionAvailable: false,
  ...overrides,
})

describe('desktop capability status text', () => {
  it('shows the GNOME Wayland session and explains a missing extension', () => {
    const lines = describeDesktopCapabilities(status())
    expect(lines[0]).toContain('Session: wayland; desktop: ubuntu:GNOME')
    expect(lines).toContain('GNOME extension: not detected on the session D-Bus.')
    expect(lines.some(line => line.includes('install and enable') && line.includes('log out and back in'))).toBe(true)
    expect(lines.some(line => line.startsWith('Roaming: unavailable'))).toBe(true)
  })

  it('reports an extension that is responding without claiming the window tools have shipped', () => {
    const lines = describeDesktopCapabilities(status({ gnomeExtensionAvailable: true }))
    expect(lines).toContain('GNOME extension: connected on the session D-Bus.')
    expect(lines.some(line => line.includes('checked window tools are a separate rollout'))).toBe(true)
  })

  it('explains why the window extension is not available on other Linux desktops', () => {
    const lines = describeDesktopCapabilities(status({ desktop: 'KDE', gnomeExtensionAvailable: null }))
    expect(lines.some(line => line.includes('use a GNOME session'))).toBe(true)
    expect(lines.some(line => line.includes('Roaming: unavailable'))).toBe(true)
  })

  it('does not suggest GNOME controls on Windows or macOS', () => {
    const lines = describeDesktopCapabilities(status({ platform: 'windows', desktop: 'Windows', sessionType: null, gnomeExtensionAvailable: null }))
    expect(lines).toContain('Window control: unavailable; the current E7 window integration targets GNOME on Linux.')
    expect(lines.some(line => line.includes('GNOME Shell extension'))).toBe(false)
  })

  it('does not guess when the host cannot report its desktop environment', () => {
    const lines = describeDesktopCapabilities(status({ desktop: null, gnomeExtensionAvailable: null }))
    expect(lines.some(line => line.includes('unknown; the host did not report a desktop environment'))).toBe(true)
  })
})
