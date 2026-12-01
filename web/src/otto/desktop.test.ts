// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeDesktopAction, getDesktopContext, getDesktopStatus, getDesktopWindowPreferences, isDesktopPermissionEnabled, isDesktopRuntime, onCompactCommand, onCompactState, onDesktopError, onDesktopMovement, onDesktopReady, publishCompactState, sendCompactCommand, setCompactAlwaysOnTop, setDesktopPermissionEnabled, setDesktopWindowMode, verifyDesktopMovement } from './desktop'
import { toAssistantAction } from './messages'

describe('desktop bridge in browser mode', () => {
  it('does not mistake an ordinary browser for the native runtime', () => {
    expect(isDesktopRuntime()).toBe(false)
  })

  it('returns no native status when Tauri is unavailable', async () => {
    await expect(getDesktopStatus()).resolves.toBeNull()
  })

  it('returns the host session facts without enabling desktop awareness', async () => {
    const status = {
      runtime: 'tauri' as const,
      platform: 'linux',
      version: '0.1.0',
      sessionType: 'wayland',
      desktop: 'ubuntu:GNOME',
      gnomeExtensionAvailable: false,
    }
    const invoke = vi.fn().mockResolvedValue(status)
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never

    await expect(getDesktopStatus()).resolves.toEqual(status)
    expect(invoke).toHaveBeenCalledWith('desktop_status')
    delete window.__TAURI__
  })

  it('keeps compact-window helpers inert in browser mode', async () => {
    await expect(getDesktopWindowPreferences()).resolves.toBeNull()
    await expect(setDesktopWindowMode('compact')).rejects.toThrow('desktop app')
    await expect(setCompactAlwaysOnTop(true)).rejects.toThrow('desktop app')
    const commandOff = await onCompactCommand(() => undefined)
    const stateOff = await onCompactState(() => undefined)
    expect(commandOff()).toBeUndefined()
    expect(stateOff()).toBeUndefined()
    await expect(sendCompactCommand({ type: 'ready' })).resolves.toBeUndefined()
    await expect(publishCompactState({
      status: 'idle', micMuted: false, micReady: false, talkMode: 'push', talking: false, latestLine: '',
    })).resolves.toBeUndefined()
  })

  it('makes lifecycle and error subscriptions safe no-ops in browser mode', async () => {
    const ready = await onDesktopReady(() => {
      throw new Error('browser mode must not emit desktop lifecycle events')
    })
    const error = await onDesktopError(() => {
      throw new Error('browser mode must not emit native errors')
    })

    expect(ready()).toBeUndefined()
    expect(error()).toBeUndefined()
  })
})

describe('compact window event bridge', () => {
  it('sends compact state and visitor controls to their owning webviews', async () => {
    const invoke = vi.fn().mockImplementation(async (command: string) => {
      if (command === 'desktop_window_preferences') return { mode: 'compact', compactAlwaysOnTop: false }
      return undefined
    })
    const listen = vi.fn().mockResolvedValue(() => undefined)
    const emitTo = vi.fn().mockResolvedValue(undefined)
    window.__TAURI__ = { core: { invoke }, event: { listen, emitTo } } as never

    const state = { status: 'listening', micMuted: false, micReady: true, talkMode: 'push', talking: true, latestLine: '' }
    await publishCompactState(state)
    await sendCompactCommand({ type: 'toggle_talk' })
    expect(emitTo).toHaveBeenNthCalledWith(1, 'compact', 'otto://compact-state', state)
    expect(emitTo).toHaveBeenNthCalledWith(2, 'main', 'otto://compact-command', { type: 'toggle_talk' })

    const stopCommand = await onCompactCommand(() => undefined)
    const stopState = await onCompactState(() => undefined)
    expect(listen).toHaveBeenCalledWith('otto://compact-command', expect.any(Function))
    expect(listen).toHaveBeenCalledWith('otto://compact-state', expect.any(Function))
    expect(stopCommand()).toBeUndefined()
    expect(stopState()).toBeUndefined()

    await expect(getDesktopWindowPreferences()).resolves.toEqual({ mode: 'compact', compactAlwaysOnTop: false })
    await setDesktopWindowMode('full')
    await setCompactAlwaysOnTop(true)
    expect(invoke).toHaveBeenNthCalledWith(1, 'desktop_window_preferences')
    expect(invoke).toHaveBeenNthCalledWith(2, 'desktop_set_window_mode', { mode: 'full' })
    expect(invoke).toHaveBeenNthCalledWith(3, 'desktop_set_compact_always_on_top', { enabled: true })
    delete window.__TAURI__
  })
})

describe('desktop movement events', () => {
  it('subscribes to structured native movement events', async () => {
    const listen = vi.fn().mockResolvedValue(() => undefined)
    window.__TAURI__ = { core: { invoke: vi.fn() }, event: { listen } } as never
    const unlisten = await onDesktopMovement(() => undefined)
    expect(listen).toHaveBeenCalledWith('otto://desktop-movement', expect.any(Function))
    expect(unlisten()).toBeUndefined()
    delete window.__TAURI__
  })
})

describe('desktop action bridge', () => {
  beforeEach(() => setDesktopPermissionEnabled(true))
  afterEach(() => setDesktopPermissionEnabled(false))

  it('requires explicit desktop permission before invoking the native gateway', async () => {
    setDesktopPermissionEnabled(false)
    const invoke = vi.fn()
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never

    await expect(executeDesktopAction('launch_calculator', 'a'.repeat(32))).resolves.toMatchObject({
      ok: false, status: 'denied', verification: 'unavailable',
    })
    expect(invoke).not.toHaveBeenCalled()
    delete window.__TAURI__
  })

  it('permission defaults to off and can be revoked for the rest of the session', () => {
    setDesktopPermissionEnabled(false)
    expect(isDesktopPermissionEnabled()).toBe(false)
    setDesktopPermissionEnabled(true)
    expect(isDesktopPermissionEnabled()).toBe(true)
    setDesktopPermissionEnabled(false)
    expect(isDesktopPermissionEnabled()).toBe(false)
  })
  it('accepts only the permissioned desktop action allow-list', () => {
    expect(toAssistantAction({ action: 'desktop_action', desktop_action: 'move_top', request_id: 'a'.repeat(32) })).toEqual({
      action: 'desktop_action', desktop_action: 'move_top', request_id: 'a'.repeat(32),
    })
    expect(toAssistantAction({ action: 'desktop_action', desktop_action: 'move_top' })).toBeNull()
    expect(toAssistantAction({ action: 'desktop_action', desktop_action: 'run_shell' })).toBeNull()
    expect(toAssistantAction({ action: 'desktop_action', desktop_action: 12 })).toBeNull()
  })

  it('sends only an allow-listed action to the native gateway', async () => {
    const invoke = vi.fn().mockResolvedValue({
      action: 'launch_calculator', ok: true, status: 'started',
      verification: 'process_spawned', message: 'Calculator was launched.',
      consentCertificate: {
        certificateId: 'a'.repeat(32) + '-123', requestId: 'a'.repeat(32),
        action: 'launch_calculator', decision: 'approved', method: 'native_os_dialog', issuedAtUnixMs: 123,
      },
    })
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never
    await expect(executeDesktopAction('launch_calculator', 'a'.repeat(32))).resolves.toMatchObject({
      ok: true, status: 'started', verification: 'process_spawned',
      consentCertificate: { requestId: 'a'.repeat(32), decision: 'approved' },
    })
    expect(invoke).toHaveBeenCalledWith('desktop_action', { action: 'launch_calculator', requestId: 'a'.repeat(32) })
    delete window.__TAURI__
  })

  it('does not open the native prompt if desktop awareness is revoked during movement preflight', async () => {
    let resolvePreflight!: (context: {
      platform: string
      monitor: { x: number; y: number; width: number; height: number }
      otto: { x: number | null; y: number | null; width: number; height: number; visible: boolean }
      cursor: { x: number; y: number }
      activeWindow: null
    }) => void
    const preflight = new Promise<{
      platform: string
      monitor: { x: number; y: number; width: number; height: number }
      otto: { x: number | null; y: number | null; width: number; height: number; visible: boolean }
      cursor: { x: number; y: number }
      activeWindow: null
    }>(resolve => { resolvePreflight = resolve })
    const invoke = vi.fn().mockReturnValueOnce(preflight)
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never

    const action = executeDesktopAction('move_left', 'f'.repeat(32))
    setDesktopPermissionEnabled(false)
    resolvePreflight({
      platform: 'linux',
      monitor: { x: 0, y: 0, width: 1920, height: 1080 },
      otto: { x: 200, y: 200, width: 420, height: 640, visible: true },
      cursor: { x: 300, y: 300 },
      activeWindow: null,
    })

    await expect(action).resolves.toMatchObject({
      ok: false, status: 'failed', verification: 'unavailable',
      message: expect.stringContaining('turned off'),
    })
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('desktop_context')
    delete window.__TAURI__
  })

  it('requires a fresh matching observation before reporting a native move as successful', async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1500, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
      .mockResolvedValueOnce({
        action: 'move_left', ok: true, status: 'completed',
        verification: 'native_api_completed', message: 'Native movement completed.',
      })
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1900, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never

    await expect(executeDesktopAction('move_left', 'd'.repeat(32))).resolves.toMatchObject({
      ok: true, status: 'completed', verification: 'verified',
    })
    expect(invoke).toHaveBeenNthCalledWith(1, 'desktop_context')
    expect(invoke).toHaveBeenNthCalledWith(2, 'desktop_action', { action: 'move_left', requestId: 'd'.repeat(32) })
    expect(invoke).toHaveBeenNthCalledWith(3, 'desktop_context')
    delete window.__TAURI__
  })

  it('retries one stale post-action observation without repeating the desktop action', async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1500, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
      .mockResolvedValueOnce({
        action: 'move_left', ok: true, status: 'completed',
        verification: 'native_api_completed', message: 'Native movement completed.',
      })
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1200, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1900, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never

    await expect(executeDesktopAction('move_left', 'c'.repeat(32))).resolves.toMatchObject({
      ok: true, status: 'completed', verification: 'verified',
    })
    expect(invoke).toHaveBeenCalledTimes(4)
    expect(invoke.mock.calls.filter(([command]) => command === 'desktop_action')).toHaveLength(1)
    delete window.__TAURI__
  })

  it('reports failure when native movement completes but observation disagrees', async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1500, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
      .mockResolvedValueOnce({
        action: 'move_left', ok: true, status: 'completed',
        verification: 'native_api_completed', message: 'Native movement completed.',
      })
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1200, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
      .mockResolvedValueOnce({
        platform: 'linux',
        monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
        otto: { x: -1200, y: 220, width: 420, height: 640, visible: true },
        cursor: { x: -1500, y: 400 },
        activeWindow: null,
      })
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never

    await expect(executeDesktopAction('move_left', 'd'.repeat(32))).resolves.toMatchObject({
      ok: false, status: 'failed', verification: 'not_verified',
    })
    expect(invoke).toHaveBeenCalledTimes(4)
    expect(invoke.mock.calls.filter(([command]) => command === 'desktop_action')).toHaveLength(1)
    delete window.__TAURI__
  })

  it('rejects a missing or malformed server request id before invoking the host', async () => {
    const invoke = vi.fn()
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never
    await expect(executeDesktopAction('launch_calculator', 'not-a-request-id')).resolves.toMatchObject({
      ok: false, status: 'failed', verification: 'unavailable',
    })
    expect(invoke).not.toHaveBeenCalled()
    delete window.__TAURI__
  })

  it('does not execute desktop actions in browser mode', async () => {
    delete window.__TAURI__
    await expect(executeDesktopAction('launch_calculator', 'e'.repeat(32))).resolves.toMatchObject({
      ok: false, status: 'failed', verification: 'unavailable',
    })
  })
})


describe('desktop awareness bridge', () => {
  it('does not expose desktop metadata in browser mode', async () => {
    delete window.__TAURI__
    await expect(getDesktopContext()).resolves.toBeNull()
  })

  it('refuses desktop metadata when permission is disabled', async () => {
    const invoke = vi.fn()
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never
    await expect(getDesktopContext()).resolves.toBeNull()
    expect(invoke).not.toHaveBeenCalled()
    delete window.__TAURI__
  })

  it('requests desktop metadata from the native host when permission is enabled', async () => {
    setDesktopPermissionEnabled(true)
    const invoke = vi.fn().mockResolvedValue({
      platform: 'windows',
      monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
      otto: { x: -1800, y: 100, width: 420, height: 640, visible: true },
      cursor: { x: -1500, y: 400 },
      activeWindow: { application: 'browser.exe', title: 'Example page' },
    })
    window.__TAURI__ = { core: { invoke }, event: { listen: vi.fn() } } as never
    await expect(getDesktopContext()).resolves.toMatchObject({ platform: 'windows', activeWindow: { application: 'browser.exe' } })
    expect(invoke).toHaveBeenCalledWith('desktop_context')
    delete window.__TAURI__
  })
})

describe('desktop movement verification', () => {
  const context = {
    platform: 'linux',
    monitor: { x: -1920, y: 0, width: 1920, height: 1080 },
    otto: { x: -1900, y: 220, width: 420, height: 640, visible: true },
    cursor: { x: -1500, y: 400 },
    activeWindow: null,
  }

  it('verifies a movement from a fresh observation, including negative monitor origins', () => {
    expect(verifyDesktopMovement('move_left', context)).toBe(true)
  })

  it('rejects a native completion when the observed position is wrong', () => {
    expect(verifyDesktopMovement('move_right', context)).toBe(false)
  })

  it('does not verify an observation without a usable window position', () => {
    expect(verifyDesktopMovement('move_home', {
      ...context,
      otto: { ...context.otto, x: null, y: null },
    })).toBe(false)
  })
})

