import { test, expect } from './helpers'
import { installAndroidUserAgent, installFakeXRBasics } from './fakeXR'

test('the lab loads with no console errors', async ({ page }) => {
  await page.goto('/lab.html')
  await expect(page.getByRole('heading', { name: 'Otto lab' })).toBeVisible()
})

test('barge-in stops Otto mid-speech and the server log records it', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  // The dock button sits under the lab's <main> in this layout, so click it by event, not by pointer.
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()

  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled() // after the simulated connect and ready
  await input.fill('What can you do?')
  await panel.getByRole('button', { name: 'Send' }).click()

  const stop = panel.getByRole('button', { name: 'Stop talking' }) // only shown while status is speaking
  await expect(stop).toBeVisible()
  const log = page.getByRole('region', { name: 'Simulated server' })
  await expect(log).toContainText('reply:')

  await page.getByRole('button', { name: /^Barge in/ }).click()

  await expect(stop).toBeHidden() // speech stopped, state left speaking
  await expect(log).toContainText('interrupted (the server heard the visitor)')
  await expect(log).not.toContainText('Otto is not speaking')
  await expect(log).not.toContainText('turn_complete') // it was cut off, not finished
})

test('the server tells Otto how things are going: a permission request reaches the page and is announced (#58)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()

  await page.getByRole('button', { name: 'Server: asks permission' }).click()
  // The question reaches the page through the whole path (wire, check, Otto's event, his judgement) and is said to screen
  // readers, even in a conversation, where his own voice keeps the gestures.
  await expect(page.locator('.otto-sr').filter({ hasText: 'May I send this for you?' })).toHaveCount(1)
  // And in the panel as visible text, for a visitor who sees Otto but does not use a screen reader.
  await expect(panel.getByText('May I send this for you?')).toBeVisible()
  // The other answers and a job's start and end are accepted without error (the lab fails a test on any console error).
  for (const name of ['Server: permission denied', 'Server: a long job starts', 'Server: the job succeeds']) {
    await page.getByRole('button', { name }).click()
  }
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('avatar: {"kind":"success","id":"lab-job"')
})

test('the model hears what the app is busy with, only while a conversation is open', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  const ask = page.getByRole('button', { name: "What the server knows of the app's tasks" })
  const newest = page.locator('#lab-server + ol li').first()
  // No conversation yet: a task that runs and ends stays in the browser.
  await page.getByRole('button', { name: 'A 1 s task, then success' }).click()
  await page.waitForTimeout(1200)
  await ask.click()
  await expect(newest).toHaveText(/app tasks: null$/)

  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  // Opening the conversation sends what the browser already knew: that task, ended.
  await expect(async () => { await ask.click(); await expect(newest).toHaveText(/"outcome":"succeeded".*"message":"The lab task finished."/, { timeout: 250 }) }).toPass()
  // A task that is still running, then fails (sends are debounced, so poll).
  await page.getByRole('button', { name: 'A 3 s task, then failure' }).click()
  await expect(async () => { await ask.click(); await expect(newest).toContainText('"outcome":"running"', { timeout: 250 }) }).toPass()
  await expect(async () => { await ask.click(); await expect(newest).toHaveText(/"outcome":"failed".*"message":"The lab task failed."/, { timeout: 250 }) }).toPass({ timeout: 8000 })
  await expect(newest).toContainText('"running":[]')
})



test('a memory proposal is saved only after the visitor presses Save', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled()

  await input.fill('Remember that I prefer concise answers')
  await panel.getByRole('button', { name: 'Send' }).click()
  const request = panel.getByRole('article', { name: 'Memory request' })
  await expect(request).toContainText('I prefer concise answers')
  await request.getByRole('button', { name: 'Save' }).click()
  await expect(request).toContainText('Saved to this app profile.')

  await input.fill('Remember that I like green tea')
  await panel.getByRole('button', { name: 'Send' }).click()
  const second = panel.getByRole('article', { name: 'Memory request' }).filter({ hasText: 'I like green tea' })
  await expect(second).toBeVisible()
  await second.getByRole('button', { name: 'Not now' }).click()
  await expect(second).toContainText('Not saved.')

  const server = page.getByRole('region', { name: 'Simulated server' })
  await expect(server).toContainText('memory: saved')
  await expect(server).toContainText('memory: discarded')

  // An update and a forget read as what they do; a forget never offers "Save".
  await input.fill('Update that I prefer detailed answers')
  await panel.getByRole('button', { name: 'Send' }).click()
  const update = panel.getByRole('article', { name: 'Memory request' }).filter({ hasText: 'Update this memory' })
  await expect(update.getByRole('button', { name: 'Update' })).toBeVisible()
  await update.getByRole('button', { name: 'Not now' }).click()

  await input.fill('Forget that I like green tea')
  await panel.getByRole('button', { name: 'Send' }).click()
  const forget = panel.getByRole('article', { name: 'Memory request' }).filter({ hasText: 'Forget this memory?' })
  await expect(forget).toBeVisible()
  await expect(forget.getByRole('button', { name: 'Save' })).toHaveCount(0)
  await forget.getByRole('button', { name: 'Forget' }).click()
  await expect(forget).toContainText('Memory forgotten.')
})


test('the visitor can stop a task the server is running, and only that task goes', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()

  await page.getByRole('button', { name: 'Server: a long job starts' }).click()
  const running = panel.getByRole('list', { name: 'Running in the background' })
  await expect(running).toContainText('a long job')  // as text in the panel, not only in Otto's face (D-06)
  await running.getByRole('button', { name: 'Stop: a long job' }).click()
  await expect(running).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('cancelled lab-job')
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('"message":"Cancelled."')
})

test('work that needs the visitor shows as a text card and resumes on the answer (#174)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()

  // The server says a task needs the visitor: a card of words, with the buttons for its reason.
  await page.getByRole('button', { name: 'Server: a task needs your approval', exact: true }).click()
  const card = panel.getByRole('article', { name: 'Needs you: Send the weekly report' })
  await expect(card).toContainText('Needs your approval')
  await expect(card).toContainText('Risk: high.')
  await expect(card).toContainText('Answer by')
  await expect(card.getByRole('button')).toHaveText(['Approve', 'Deny'])
  await card.getByRole('button', { name: 'Approve: Send the weekly report' }).click()
  // Answering resumes the task: the card goes and the finished work arrives as a card.
  await expect(card).toHaveCount(0)
  await expect(panel).toContainText('Done: Send the weekly report.')
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('resumed lab-pending-task with {"approved":true}')

  // An input takes text.
  await page.getByRole('button', { name: 'Server: a task needs your answer' }).click()
  const ask = panel.getByRole('article', { name: /^Needs you: Which name/ })
  await ask.getByRole('textbox', { name: 'Your answer' }).fill('Ada')
  await ask.getByRole('button', { name: 'Send' }).click()
  await expect(ask).toHaveCount(0)
  await expect(panel).toContainText('Used the name "Ada".')

  // A high-risk tool's approval request uses the same card.
  await page.getByRole('button', { name: 'Server: a high-risk tool asks' }).click()
  const tool = panel.getByRole('article', { name: 'Needs you: Delete the draft' })
  await expect(tool.getByRole('button')).toHaveText(['Approve', 'Deny'])
  await tool.getByRole('button', { name: 'Deny: Delete the draft' }).click()
  await expect(tool).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('"state":"denied"')
})

test('the microphone check reports which processing the browser applied and the input level (#145)', async ({ page }) => {
  // A stand-in microphone: a steady tone whose track says echo cancellation was not applied, as a webview may.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const destination = context.createMediaStreamDestination()
      gain.gain.value = 0.3
      oscillator.connect(gain).connect(destination)
      oscillator.start()
      const track = destination.stream.getAudioTracks()[0]
      track.getSettings = () => ({ echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: 48000 })
      return destination.stream
    }
  })
  await page.goto('/lab.html')
  await page.getByRole('button', { name: 'Check my microphone' }).click()
  const result = page.getByRole('status', { name: 'Microphone check result' })
  await expect(result).toContainText('echoCancellation: NOT applied')
  await expect(result).toContainText('noiseSuppression: on, as asked')
  await expect(result).toContainText('channels: 1, sample rate: 48000')
  await expect(result).toContainText(/level over \d+ frames: average [\d.]+, peak [\d.]+/, { timeout: 8000 })
  await expect(result).not.toContainText('No signal')
})


test('an XR session ending during WebGL setup prevents later setup and releases the session', async ({ page }) => {
  await installAndroidUserAgent(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, '__xrSetup', { value: { ended: 0, referenceSpaceRequested: 0 }, configurable: true })
    let endListener: ((event: Event) => void) | undefined
    const session = {
      addEventListener: (_type: string, listener: (event: Event) => void) => { endListener = listener },
      removeEventListener: (_type: string, listener: (event: Event) => void) => {
        if (endListener === listener) endListener = undefined
      },
      end: async () => {
        const stats = window as Window & { __xrSetup: { ended: number; referenceSpaceRequested: number } }
        stats.__xrSetup.ended += 1
      },
      requestReferenceSpace: async () => {
        const stats = window as Window & { __xrSetup: { ended: number; referenceSpaceRequested: number } }
        stats.__xrSetup.referenceSpaceRequested += 1
        return {}
      },
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async () => session,
      },
    })
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      if (this.classList.contains('otto-ar-render-surface') && type === 'webgl2') {
        return {
          makeXRCompatible: async () => {
            endListener?.(new Event('end'))
          },
        } as WebGL2RenderingContext
      }
      return original.call(this, type as '2d', ...(args as []))
    }
  })
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'View Otto in AR' }).click()
  await expect(panel.getByRole('button', { name: 'View Otto in AR' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as Window & { __xrSetup: { ended: number } }).__xrSetup.ended)).toBe(1)
  expect(await page.evaluate(() => (window as Window & { __xrSetup: { referenceSpaceRequested: number } }).__xrSetup.referenceSpaceRequested)).toBe(0)
})

test('pagehide exits phone AR even when the session request resolves late', async ({ page }) => {
  await installAndroidUserAgent(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, '__xrEnded', { value: 0, writable: true, configurable: true })
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async () => new Promise(resolve => {
          Object.defineProperty(window, '__resolveXRSession', { value: resolve, configurable: true })
        }),
      },
    })
  })
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'View Otto in AR' }).click()
  await expect(panel).toContainText('Starting the AR session…')
  await expect(page.locator('.otto-ar-overlay__exit')).toBeVisible()

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await expect(panel.getByRole('button', { name: 'View Otto in AR' })).toBeVisible()
  await page.evaluate(() => {
    const target = window as Window & {
      __resolveXRSession?: (session: unknown) => void
    }
    target.__resolveXRSession?.({
      end: async () => {
        const state = window as Window & { __xrEnded: number }
        state.__xrEnded += 1
      },
    })
  })
  await expect.poll(() => page.evaluate(() => (window as Window & { __xrEnded: number }).__xrEnded)).toBe(1)
})

test('phone AR keeps the 2D Otto experience when WebXR immersive AR is unavailable', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await expect(panel.getByRole('heading', { name: 'Phone AR' })).toBeVisible()
  await expect(panel).toContainText('requires a compatible Android phone and browser with WebXR immersive AR')
  await expect(panel).toContainText('iPhones keep the regular 2D Otto experience')
})

test('Android WebXR permission denial reports an error and leaves the voice panel usable', async ({ page }) => {
  await installAndroidUserAgent(page)
  await page.addInitScript(() => {
    const calls: string[] = []
    const options: unknown[] = []
    Object.defineProperty(window, '__xrRequests', { value: calls, configurable: true })
    Object.defineProperty(window, '__xrOptions', { value: options, configurable: true })
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async (mode: string, init: unknown) => {
          calls.push(mode)
          options.push(init)
          throw new DOMException('Camera permission denied', 'NotAllowedError')
        },
      },
    })
  })
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  const arButton = panel.getByRole('button', { name: 'View Otto in AR' })
  await expect(arButton).toBeVisible()
  await arButton.click()
  await expect(panel).toContainText('AR permission was not granted')
  await expect(panel.getByRole('button', { name: 'Try AR again' })).toBeVisible()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeVisible()
  expect(await page.evaluate(() => (window as Window & { __xrRequests?: string[] }).__xrRequests)).toEqual(['immersive-ar'])
  expect(await page.evaluate(() => (window as Window & { __xrOptions?: { requiredFeatures?: string[] }[] }).__xrOptions?.[0]?.requiredFeatures)).toEqual(['dom-overlay'])
})


test('a supported Android WebXR session presents the existing Otto canvas and exits on touch', async ({ page }) => {
  await installFakeXRBasics(page, { observeDraws: true })
  await page.addInitScript(() => {
    const stats = { arDraws: 0, ended: 0, requests: 0, mode: '', requiredFeatures: [] as string[] }
    Object.defineProperty(window, '__arStats', { value: stats, configurable: true })
    Object.defineProperty(window, '__onARDraw', { value: () => { stats.arDraws += 1 }, configurable: true })


    const matrix = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ])

    const listeners = new Set<(event: Event) => void>()
    let nextFrame = 0
    const viewerPose = {
      getViewerPose: () => ({
        views: [{
          projectionMatrix: matrix,
          transform: { inverse: { matrix } },
        }],
      }),
    }
    const session = {
      addEventListener: (_type: string, listener: (event: Event) => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: Event) => void) => listeners.delete(listener),
      updateRenderState: () => {},
      requestReferenceSpace: async () => ({}),
      requestAnimationFrame: (callback: (time: number, frame: typeof viewerPose) => void) => {
        nextFrame += 1
        const id = nextFrame
        if (id === 1) window.setTimeout(() => callback(0, viewerPose), 120)
        return id
      },
      cancelAnimationFrame: () => {},
      end: async () => {
        stats.ended += 1
        for (const listener of listeners) listener(new Event('end'))
      },
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async (mode: string, init: { requiredFeatures?: string[] }) => {
          stats.mode = mode
          stats.requiredFeatures = init.requiredFeatures ?? []
          stats.requests += 1
          return session
        },
      },
    })
  })

  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'View Otto in AR' }).click()
  await expect(panel).toContainText('Otto is floating in front of you. Move your phone to look around him.')
  await expect(page.locator('.otto-ar-overlay__exit')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as Window & { __arStats: { arDraws: number } }).__arStats.arDraws)).toBeGreaterThan(0)
  expect(await page.evaluate(() => (window as Window & { __arStats: { requests: number; mode: string; requiredFeatures: string[] } }).__arStats))
    .toMatchObject({ requests: 1, mode: 'immersive-ar', requiredFeatures: ['dom-overlay'] })
  // The lab times XR frames for device measurement (#221); one fake frame is not enough to summarise yet.
  await expect(page.getByTestId('otto-ar-frames')).toHaveText('Measuring frames…')

  await page.locator('.otto-ar-overlay__exit').click()
  await expect(panel.getByRole('button', { name: 'View Otto in AR' })).toBeVisible()
  expect(await page.evaluate(() => (window as Window & { __arStats: { ended: number } }).__arStats.ended)).toBe(1)
})


test('phone AR places Otto on a visitor-confirmed hit-test pose, supports repositioning and returns to floating', async ({ page }) => {
  await installFakeXRBasics(page)
  await page.addInitScript(() => {
    const stats = { requests: 0, requiredFeatures: [] as string[], optionalFeatures: [] as string[], hitTestRequests: 0, anchors: 0, anchorDeletes: 0, sourceCancels: 0, ended: 0 }
    Object.defineProperty(window, '__placementStats', { value: stats, configurable: true })
    const matrix = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, -1.8, 1,
    ])
    const anchorSpace = {}
    const hit = {
      getPose: () => ({ transform: { matrix } }),
      createAnchor: async () => {
        stats.anchors += 1
        return {
          anchorSpace,
          delete: () => { stats.anchorDeletes += 1 },
        }
      },
    }
    const viewPose = {
      getViewerPose: () => ({
        views: [{
          projectionMatrix: matrix,
          transform: { inverse: { matrix } },
        }],
      }),
      getHitTestResults: () => [hit],
      getPose: () => ({ transform: { matrix } }),
    }
    // A real requestSession() always gives the caller a fresh XRSession. Reusing one ended
    // session made the second (target-attachment) pass unrealistic and left its end listeners
    // coupled to the first pass.
    const createSession = () => {
      const hitSource = { cancel: () => { stats.sourceCancels += 1 } }
      const callbacks = new Map<number, number>()
      let frameId = 0
      const listeners = new Set<(event: Event) => void>()
      return {
        addEventListener: (_type: string, listener: (event: Event) => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: (event: Event) => void) => listeners.delete(listener),
        updateRenderState: () => {},
        requestReferenceSpace: async (_type: string) => ({}),
        requestHitTestSource: async () => {
          stats.hitTestRequests += 1
          return hitSource
        },
        requestAnimationFrame: (callback: (time: number, frame: typeof viewPose) => void) => {
          const id = ++frameId
          const timer = window.setTimeout(() => {
            callbacks.delete(id)
            callback(performance.now(), viewPose)
          }, 40)
          callbacks.set(id, timer)
          return id
        },
        cancelAnimationFrame: (id: number) => {
          const timer = callbacks.get(id)
          if (timer !== undefined) window.clearTimeout(timer)
          callbacks.delete(id)
        },
        end: async () => {
          stats.ended += 1
          for (const listener of listeners) listener(new Event('end'))
        },
      }
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async (mode: string, init: { requiredFeatures?: string[]; optionalFeatures?: string[] }) => {
          stats.requests += 1
          stats.requiredFeatures = init.requiredFeatures ?? []
          stats.optionalFeatures = init.optionalFeatures ?? []
          if (mode !== 'immersive-ar') throw new Error('Unexpected XR mode')
          return createSession()
        },
      },
    })
  })

  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  const reticle = page.locator('.otto-ar-overlay__reticle')
  await expect(reticle).toBeVisible()
  await expect(reticle).toHaveAttribute('data-hit', 'true')
  // An ordinary phone session grants no hand tracking: touch is the whole interface and says so.
  await expect(page.locator('.otto-ar-overlay__input')).toContainText('Use the buttons to place Otto.')
  const place = page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Place Otto here' })
  await expect(place).toBeEnabled()
  await place.click()
  await expect(page.locator('.otto-ar-overlay__placement')).toContainText('Otto is anchored to the surface you selected.')
  await expect(page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Reposition Otto' })).toBeVisible()
  await page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Reposition Otto' }).click()
  await expect(reticle).toBeVisible()
  await expect(place).toBeEnabled()
  await place.click()
  await expect(page.locator('.otto-ar-overlay__placement')).toContainText('Otto is anchored to the surface you selected.')
  await page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Return to floating' }).click()
  await expect(panel).toContainText('Otto is floating in front of you.')
  await expect(reticle).toHaveCount(0)

  // A visitor-selected real-world target uses the same explicit hit-test/confirm flow; no object classifier is involved.
  await page.locator('.otto-ar-overlay__exit').click()
  await expect(panel.getByRole('button', { name: 'Attach Otto to a chosen target' })).toBeVisible()
  await panel.getByRole('button', { name: 'Attach Otto to a chosen target' }).click()
  await expect(reticle).toBeVisible()
  await expect(place).toBeEnabled()
  await place.click()
  await expect(page.locator('.otto-ar-overlay__placement')).toContainText('Otto is attached to the target pose you selected.')
  await page.locator('.otto-ar-overlay__exit').click()

  const stats = await page.evaluate(() => (window as Window & { __placementStats: {
    requests: number; requiredFeatures: string[]; optionalFeatures: string[]
    hitTestRequests: number; anchors: number; anchorDeletes: number; sourceCancels: number
  } }).__placementStats)
  expect(stats).toMatchObject({
    requests: 2,
    requiredFeatures: ['dom-overlay'],
    optionalFeatures: ['local', 'hit-test', 'anchors', 'hand-tracking'],
    hitTestRequests: 2,
    anchors: 3,
    anchorDeletes: 3,
    sourceCancels: 2,
  })
})


test('phone AR tells the visitor in the overlay when a placement loses its hit, and when they return to floating (D-06)', async ({ page }) => {
  await installFakeXRBasics(page)
  await page.addInitScript(() => {
    const matrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1.8, 1])
    Object.defineProperty(window, '__hitAvailable', { value: { on: true }, configurable: true })
    const hit = { getPose: () => ({ transform: { matrix } }), createAnchor: async () => ({ anchorSpace: {}, delete: () => {} }) }
    const frame = {
      getViewerPose: () => ({ views: [{ projectionMatrix: matrix, transform: { inverse: { matrix } } }] }),
      getHitTestResults: () => ((window as unknown as { __hitAvailable: { on: boolean } }).__hitAvailable.on ? [hit] : []),
      getPose: () => ({ transform: { matrix } }),
    }
    const listeners = new Set<(event: Event) => void>()
    const timers = new Map<number, number>()
    let frameId = 0
    const session = {
      inputSources: [],
      addEventListener: (_type: string, listener: (event: Event) => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: Event) => void) => listeners.delete(listener),
      updateRenderState: () => {},
      requestReferenceSpace: async () => ({}),
      requestHitTestSource: async () => ({ cancel: () => {} }),
      requestAnimationFrame: (callback: (time: number, next: typeof frame) => void) => {
        const id = ++frameId
        timers.set(id, window.setTimeout(() => { timers.delete(id); callback(performance.now(), frame) }, 30))
        return id
      },
      cancelAnimationFrame: (id: number) => { window.clearTimeout(timers.get(id)); timers.delete(id) },
      end: async () => { for (const listener of listeners) listener(new Event('end')) },
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: { isSessionSupported: async (mode: string) => mode === 'immersive-ar', requestSession: async () => session },
    })
  })

  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  const overlay = page.locator('.otto-ar-overlay')
  await expect(page.locator('.otto-ar-overlay__reticle')).toHaveAttribute('data-hit', 'true')
  // Press Place, and lose the hit before the next frame reads it: the same tick, so the frame sees no result.
  await page.evaluate(() => {
    const place = Array.from(document.querySelectorAll<HTMLButtonElement>('.otto-ar-overlay__actions button'))
      .find(button => button.textContent === 'Place Otto here')
    place?.click()
    ;(window as unknown as { __hitAvailable: { on: boolean } }).__hitAvailable.on = false
  })
  await expect(overlay.getByRole('status')).toHaveText('No valid surface or target pose was detected. Aim again and retry.')
  await expect(overlay.getByRole('status')).toHaveCount(1)

  // Hit comes back and the visitor places: the stale notice is replaced, not left behind.
  await page.evaluate(() => { (window as unknown as { __hitAvailable: { on: boolean } }).__hitAvailable.on = true })
  const place = page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Place Otto here' })
  await expect(place).toBeEnabled()
  // Once the hit is back, the "aim again" notice is gone before the visitor presses anything (it would contradict "Target found").
  await expect(page.locator('.otto-ar-overlay__reticle')).toHaveAttribute('data-hit', 'true')
  await expect(overlay.getByRole('status')).not.toContainText('No valid surface')
  await place.click()
  await expect(overlay.getByRole('status')).not.toContainText('No valid surface')
  await expect(overlay.getByRole('status')).toHaveCount(1)

  // Returning to floating removes the placement group; the notice moves to its own quiet status and Exit stays.
  await page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Return to floating' }).click()
  await expect(page.locator('.otto-ar-overlay__placement')).toHaveCount(0)
  await expect(overlay.getByRole('status')).toHaveText('Otto is floating in front of you.')
  await expect(overlay.getByRole('status')).toHaveCount(1)
  await expect(page.locator('.otto-ar-overlay__exit')).toBeFocused()
  await page.locator('.otto-ar-overlay__exit').click()
})

test('phone AR falls back to viewer-relative floating when hit testing is unavailable', async ({ page }) => {
  await installFakeXRBasics(page)
  await page.addInitScript(() => {
    const stats = { optionalFeatures: [] as string[], ended: 0 }
    Object.defineProperty(window, '__placementFallbackStats', { value: stats, configurable: true })
    const listeners = new Set<(event: Event) => void>()
    const session = {
      addEventListener: (_type: string, listener: (event: Event) => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: Event) => void) => listeners.delete(listener),
      updateRenderState: () => {},
      requestReferenceSpace: async () => ({}),
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
      end: async () => {
        stats.ended += 1
        for (const listener of listeners) listener(new Event('end'))
      },
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async (_mode: string, init: { optionalFeatures?: string[] }) => {
          stats.optionalFeatures = init.optionalFeatures ?? []
          return session
        },
      },
    })
  })

  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  await expect(panel).toContainText('Surface placement is unavailable in this browser. Otto has opened in floating mode instead.')
  await expect(page.locator('.otto-ar-overlay__placement')).toHaveCount(0)
  // The fallback is also spoken in the immersive overlay (D-06): the 2D panel is not visible during a session.
  await expect(page.locator('.otto-ar-overlay').getByRole('status'))
    .toHaveText('Surface placement is unavailable in this browser. Otto has opened in floating mode instead.')
  await expect(page.locator('.otto-ar-overlay__exit')).toBeVisible()
  expect(await page.evaluate(() => (window as Window & { __placementFallbackStats: {
    optionalFeatures: string[]
  } }).__placementFallbackStats.optionalFeatures)).toEqual(['local', 'hit-test', 'anchors', 'hand-tracking'])
  await page.locator('.otto-ar-overlay__exit').click()
})


test('phone AR accepts a hand pinch only when hand tracking is granted, and touch keeps working', async ({ page }) => {
  await installFakeXRBasics(page)
  await page.addInitScript(() => {
    const stats = { ended: 0, listenersLeft: 0 }
    Object.defineProperty(window, '__handStats', { value: stats, configurable: true })
    const matrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1.8, 1])
    const hit = { getPose: () => ({ transform: { matrix } }) }
    const frame = {
      getViewerPose: () => ({ views: [{ projectionMatrix: matrix, transform: { inverse: { matrix } } }] }),
      getHitTestResults: () => [hit],
      getPose: () => ({ transform: { matrix } }),
    }
    const listeners = new Map<string, Set<(event: Event) => void>>()
    const inputSources: { hand?: object }[] = []
    const emit = (type: string, extra: object = {}) => {
      for (const listener of listeners.get(type) ?? []) listener(Object.assign(new Event(type), extra))
    }
    Object.defineProperty(window, '__emitXR', { value: emit, configurable: true })
    Object.defineProperty(window, '__setHandSources', {
      value: (present: boolean) => { inputSources.length = 0; if (present) inputSources.push({ hand: {} }); emit('inputsourceschange') },
      configurable: true,
    })
    let frameId = 0
    const timers = new Map<number, number>()
    const session = {
      enabledFeatures: new Set(['local', 'hit-test', 'hand-tracking']),
      inputSources,
      addEventListener: (type: string, listener: (event: Event) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(listener)
      },
      removeEventListener: (type: string, listener: (event: Event) => void) => { listeners.get(type)?.delete(listener) },
      updateRenderState: () => {},
      requestReferenceSpace: async () => ({}),
      requestHitTestSource: async () => ({ cancel: () => {} }),
      requestAnimationFrame: (callback: (time: number, frame: typeof frame) => void) => {
        const id = ++frameId
        timers.set(id, window.setTimeout(() => { timers.delete(id); callback(performance.now(), frame) }, 40))
        return id
      },
      cancelAnimationFrame: (id: number) => { window.clearTimeout(timers.get(id)); timers.delete(id) },
      end: async () => {
        stats.ended += 1
        emit('end')
        stats.listenersLeft = [...listeners.values()].reduce((n, set) => n + set.size, 0)
      },
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: { isSessionSupported: async (mode: string) => mode === 'immersive-ar', requestSession: async () => session },
    })
  })

  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  const group = page.getByRole('group', { name: 'Choose where Otto should appear' })
  const place = group.getByRole('button', { name: 'Place Otto here' })
  await expect(place).toBeEnabled()

  // Requested but not present: still touch-only, and a hand-less select (a phone tap) must not place Otto.
  await expect(page.locator('.otto-ar-overlay__input')).toContainText('Use the buttons to place Otto.')
  await page.evaluate(() => (window as unknown as { __emitXR: (t: string, e?: object) => void }).__emitXR('select', { inputSource: {} }))
  await expect(group).toBeVisible()

  // A hand input source appears: the pinch is offered as a shortcut and confirms the same placement.
  await page.evaluate(() => (window as unknown as { __setHandSources: (p: boolean) => void }).__setHandSources(true))
  await expect(page.locator('.otto-ar-overlay__input')).toContainText('Hand tracking is on: pinch confirms a placement.')
  await page.evaluate(() => (window as unknown as { __emitXR: (t: string, e?: object) => void }).__emitXR('select', { inputSource: { hand: {} } }))
  const placed = page.getByRole('group', { name: 'Otto placement controls' })
  await expect(placed).toBeVisible()
  await expect(placed).toBeFocused()
  await expect(placed).toContainText('Otto stays at the selected pose')
  // The live region is one persistent element, so the placed announcement is a text change, not a new node.
  await expect(placed.getByRole('status')).toHaveCount(1)

  // The hand drops out mid-session: touch still repositions and exits, and Exit releases every listener.
  await page.evaluate(() => (window as unknown as { __setHandSources: (p: boolean) => void }).__setHandSources(false))
  await expect(page.locator('.otto-ar-overlay__input')).toHaveCount(0)
  await placed.getByRole('button', { name: 'Reposition Otto' }).click()
  await expect(group).toBeFocused()
  await group.getByRole('button', { name: 'Return to floating' }).click()
  await expect(page.locator('.otto-ar-overlay__exit')).toBeFocused()
  await page.locator('.otto-ar-overlay__exit').click()
  await expect(panel.getByRole('button', { name: 'Place Otto on a surface' })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __handStats: { ended: number; listenersLeft: number } }).__handStats))
    .toEqual({ ended: 1, listenersLeft: 0 })
})


test('phone AR hides a placed Otto behind nearer real surfaces only while usable depth arrives, and stops reading depth on exit (#219)', async ({ page }) => {
  // Three sessions and three half-second depth gaps: give busy CI runners room.
  test.setTimeout(60_000)
  await installFakeXRBasics(page, { depthSensing: true, observeDepthMode: true })
  await page.addInitScript(() => {
    type Depth = 'valid' | 'none' | 'malformed' | 'throws'
    const stats = {
      requests: 0, optionalFeatures: [] as string[], depthSensing: null as unknown,
      depthReads: 0, depth: 'valid' as Depth, ended: 0, listenersLeft: 0,
    }
    Object.defineProperty(window, '__depthStats', { value: stats, configurable: true })
    const matrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1.8, 1])
    const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    // A 4x2 luminance-alpha buffer: a real surface 1 m away on the left half, 3 m away on the right.
    const depthBuffer = () => new Uint8Array([
      0xe8, 0x03, 0xe8, 0x03, 0xb8, 0x0b, 0xb8, 0x0b,
      0xe8, 0x03, 0xe8, 0x03, 0xb8, 0x0b, 0xb8, 0x0b,
    ]).buffer
    const hit = { getPose: () => ({ transform: { matrix } }) }
    const frame = {
      getViewerPose: () => ({ views: [{ projectionMatrix: matrix, transform: { inverse: { matrix } } }] }),
      getHitTestResults: () => [hit],
      getPose: () => ({ transform: { matrix } }),
      getDepthInformation: () => {
        stats.depthReads += 1
        if (stats.depth === 'throws') throw new DOMException('Depth is not ready', 'InvalidStateError')
        if (stats.depth === 'none') return null
        return {
          width: 4,
          height: 2,
          data: stats.depth === 'malformed' ? new ArrayBuffer(3) : depthBuffer(),
          rawValueToMeters: 0.001,
          normDepthBufferFromNormView: { matrix: identity },
        }
      },
    }
    const createSession = () => {
      const listeners = new Map<string, Set<(event: Event) => void>>()
      let frameId = 0
      const timers = new Map<number, number>()
      return {
        enabledFeatures: new Set(['local', 'hit-test', 'depth-sensing']),
        depthUsage: 'cpu-optimized',
        depthDataFormat: 'luminance-alpha',
        inputSources: [],
        addEventListener: (type: string, listener: (event: Event) => void) => {
          if (!listeners.has(type)) listeners.set(type, new Set())
          listeners.get(type)!.add(listener)
        },
        removeEventListener: (type: string, listener: (event: Event) => void) => { listeners.get(type)?.delete(listener) },
        updateRenderState: () => {},
        requestReferenceSpace: async () => ({}),
        requestHitTestSource: async () => ({ cancel: () => {} }),
        requestAnimationFrame: (callback: (time: number, next: typeof frame) => void) => {
          const id = ++frameId
          timers.set(id, window.setTimeout(() => { timers.delete(id); callback(performance.now(), frame) }, 20))
          return id
        },
        cancelAnimationFrame: (id: number) => { window.clearTimeout(timers.get(id)); timers.delete(id) },
        end: async () => {
          stats.ended += 1
          for (const listener of listeners.get('end') ?? []) listener(new Event('end'))
          stats.listenersLeft = [...listeners.values()].reduce((n, set) => n + set.size, 0)
        },
      }
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async (_mode: string, init: { optionalFeatures?: string[]; depthSensing?: unknown }) => {
          stats.requests += 1
          stats.optionalFeatures = init.optionalFeatures ?? []
          stats.depthSensing = init.depthSensing ?? null
          return createSession()
        },
      },
    })
  })
  type DepthStats = {
    requests: number; optionalFeatures: string[]; depthSensing: unknown
    depthReads: number; depth: string; ended: number; listenersLeft: number
  }
  const stats = () => page.evaluate(() => (window as unknown as { __depthStats: DepthStats }).__depthStats)
  // The shader's occlusion switch, as last set on a draw: 0 off, 1 luminance-alpha occlusion.
  const depthMode = () => page.evaluate(() => (window as Window & { __arDepthMode?: number }).__arDepthMode)
  const setDepth = (mode: string) => page.evaluate(value => {
    (window as unknown as { __depthStats: DepthStats }).__depthStats.depth = value
  }, mode)

  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  const depthLine = page.locator('.otto-ar-overlay__depth')

  // Floating mode never asks for depth: a viewer-relative Otto is never hidden behind the room.
  await panel.getByRole('button', { name: 'View Otto in AR' }).click()
  await expect(page.locator('.otto-ar-overlay__exit')).toBeVisible()
  expect((await stats()).optionalFeatures).not.toContain('depth-sensing')
  await expect.poll(depthMode).toBe(0)
  await page.locator('.otto-ar-overlay__exit').click()

  // A placement mode asks for optional CPU depth because the browser exposes it.
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  expect(await stats()).toMatchObject({
    optionalFeatures: ['local', 'hit-test', 'anchors', 'hand-tracking', 'depth-sensing'],
    depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
  })
  // Depth is read while aiming but says nothing until Otto is placed.
  await expect.poll(async () => (await stats()).depthReads).toBeGreaterThan(0)
  await expect(depthLine).toHaveCount(0)
  await expect.poll(depthMode).toBe(0)
  const place = page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Place Otto here' })
  await expect(place).toBeEnabled()
  await place.click()
  await expect(depthLine).toHaveText('Depth is on: real objects in front of Otto can hide him.')
  await expect(depthLine).toHaveAttribute('data-depth', 'active')
  await expect.poll(depthMode).toBe(1)

  // Depth stops arriving, arrives malformed, or the browser throws: after a short grace Otto is drawn in front again.
  for (const gap of ['none', 'malformed', 'throws']) {
    await setDepth(gap)
    await expect(depthLine).toHaveAttribute('data-depth', 'paused')
    await expect(depthLine).toHaveText('Depth is not ready, so Otto is drawn in front of everything.')
    await expect(page.locator('.otto-ar-overlay__exit')).toBeVisible()
    await expect.poll(depthMode).toBe(0)
    await setDepth('valid')
    await expect(depthLine).toHaveAttribute('data-depth', 'active')
    await expect.poll(depthMode).toBe(1)
  }

  // Returning to floating turns occlusion off and stops reading depth.
  await page.locator('.otto-ar-overlay__actions').getByRole('button', { name: 'Return to floating' }).click()
  await expect(depthLine).toHaveCount(0)
  await expect.poll(depthMode).toBe(0)
  const floatingReads = (await stats()).depthReads
  await page.waitForTimeout(300)
  expect((await stats()).depthReads).toBe(floatingReads)
  await page.locator('.otto-ar-overlay__exit').click()
  await expect(panel.getByRole('button', { name: 'Place Otto on a surface' })).toBeVisible()

  // Page hide ends a session that is reading depth; no frame, and so no depth read, runs after it.
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  await expect(place).toBeEnabled()
  await place.click()
  await expect(depthLine).toHaveAttribute('data-depth', 'active')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await expect(panel.getByRole('button', { name: 'Place Otto on a surface' })).toBeVisible()
  const afterHide = await stats()
  await page.waitForTimeout(300)
  expect(await stats()).toMatchObject({ depthReads: afterHide.depthReads, listenersLeft: 0 })
  expect(afterHide.ended).toBeGreaterThanOrEqual(3)
})

/**
 * A fake runtime for saved placement (#220). The runtime's persistent-anchor map lives in sessionStorage, so it outlives a
 * reload the way a device's map would. `fake-xr:persist` picks the runtime: 'supported' (the default), 'unsupported'
 * (anchors for one session only, as on Chrome for Android today) or 'deny' (restoring is refused).
 */
async function installPersistentAnchorXR(page: import('@playwright/test').Page) {
  await installFakeXRBasics(page)
  await page.addInitScript(() => {
    const MAP = 'fake-xr:persistent-anchors'
    const runtime = () => sessionStorage.getItem('fake-xr:persist') ?? 'supported'
    const readMap = (): string[] => JSON.parse(sessionStorage.getItem(MAP) ?? '[]')
    const writeMap = (handles: string[]) => sessionStorage.setItem(MAP, JSON.stringify(handles))
    const stats = { handles: 0, restores: 0, deletes: [] as string[], hitTestRequests: 0 }
    Object.defineProperty(window, '__persistStats', { value: stats, configurable: true })
    const matrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1.8, 1])
    let next = 0
    const makeAnchor = (persistent: boolean) => {
      const anchor: Record<string, unknown> = { anchorSpace: {}, delete: () => {} }
      if (persistent) {
        anchor.requestPersistentHandle = async () => {
          stats.handles += 1
          next += 1
          const handle = `0b7e4a2c-5d1f-4c3a-9e8b-${String(next).padStart(12, '0')}`
          writeMap([...readMap(), handle])
          return handle
        }
      }
      return anchor
    }
    const frame = {
      getViewerPose: () => ({ views: [{ projectionMatrix: matrix, transform: { inverse: { matrix } } }] }),
      getHitTestResults: () => [{
        getPose: () => ({ transform: { matrix } }),
        createAnchor: async () => makeAnchor(runtime() !== 'unsupported'),
      }],
      getPose: () => ({ transform: { matrix } }),
    }
    const createSession = () => {
      const listeners = new Map<string, Set<(event: Event) => void>>()
      const timers = new Map<number, number>()
      let frameId = 0
      const session: Record<string, unknown> = {
        inputSources: [],
        addEventListener: (type: string, listener: (event: Event) => void) => {
          if (!listeners.has(type)) listeners.set(type, new Set())
          listeners.get(type)!.add(listener)
        },
        removeEventListener: (type: string, listener: (event: Event) => void) => { listeners.get(type)?.delete(listener) },
        updateRenderState: () => {},
        requestReferenceSpace: async () => ({}),
        requestHitTestSource: async () => {
          stats.hitTestRequests += 1
          return { cancel: () => {} }
        },
        requestAnimationFrame: (callback: (time: number, next: typeof frame) => void) => {
          const id = ++frameId
          timers.set(id, window.setTimeout(() => { timers.delete(id); callback(performance.now(), frame) }, 30))
          return id
        },
        cancelAnimationFrame: (id: number) => { window.clearTimeout(timers.get(id)); timers.delete(id) },
        end: async () => { for (const listener of listeners.get('end') ?? []) listener(new Event('end')) },
      }
      if (runtime() !== 'unsupported') {
        Object.defineProperty(session, 'persistentAnchors', { get: () => Object.freeze(readMap()) })
        session.restorePersistentAnchor = async (handle: string) => {
          stats.restores += 1
          if (runtime() === 'deny') throw new DOMException('Not allowed', 'NotAllowedError')
          if (!readMap().includes(handle)) throw new DOMException('Unknown handle', 'InvalidStateError')
          return makeAnchor(true)
        }
        session.deletePersistentAnchor = async (handle: string) => {
          stats.deletes.push(handle)
          if (!readMap().includes(handle)) throw new DOMException('Unknown handle', 'InvalidStateError')
          writeMap(readMap().filter(item => item !== handle))
        }
      }
      return session
    }
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode: string) => mode === 'immersive-ar',
        requestSession: async () => createSession(),
      },
    })
  })
}

type PersistStats = { handles: number; restores: number; deletes: string[]; hitTestRequests: number }
const persistStats = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __persistStats: PersistStats }).__persistStats)
const savedSpot = (page: import('@playwright/test').Page) => page.evaluate(() => localStorage.getItem('otto-kit:ar-placement'))
const runtimeHandles = (page: import('@playwright/test').Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem('fake-xr:persistent-anchors') ?? '[]') as string[])

async function openARPanel(page: import('@playwright/test').Page) {
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  return page.getByRole('region', { name: 'Voice guide' })
}

test('phone AR remembers a placed spot only when asked, restores it after a reload, and forgets it on request (#220)', async ({ page }) => {
  test.setTimeout(60_000)
  await installPersistentAnchorXR(page)
  await page.goto('/lab.html')
  let panel = await openARPanel(page)
  const overlay = page.locator('.otto-ar-overlay__placement')
  const actions = page.locator('.otto-ar-overlay__actions')
  const reticle = page.locator('.otto-ar-overlay__reticle')

  // Placing alone saves nothing: the anchor lives for this session until the visitor presses Remember.
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  await expect(actions.getByRole('button', { name: 'Place Otto here' })).toBeEnabled()
  await actions.getByRole('button', { name: 'Place Otto here' }).click()
  await expect(overlay).toContainText('Otto is anchored to the surface you selected.')
  expect(await savedSpot(page)).toBeNull()
  expect((await persistStats(page)).handles).toBe(0)

  await actions.getByRole('button', { name: 'Remember this spot' }).click()
  await expect(overlay).toContainText('Spot saved.')
  await expect(actions.getByRole('button', { name: 'Forget this spot' })).toBeFocused()
  const handles = await runtimeHandles(page)
  expect(handles).toHaveLength(1)
  // Only the runtime's opaque handle, the mode and the time are kept: no pose, frame, depth, mesh or label.
  const stored = JSON.parse((await savedSpot(page))!)
  expect(Object.keys(stored).sort()).toEqual(['handle', 'mode', 'savedAt', 'v'])
  expect(stored).toMatchObject({ v: 1, handle: handles[0], mode: 'surface' })
  await page.locator('.otto-ar-overlay__exit').click()
  await expect(panel.getByRole('button', { name: 'Forget the saved AR spot' })).toBeVisible()

  // A new page load: the same mode brings Otto straight back, with no aiming and no new handle.
  await page.reload()
  panel = await openARPanel(page)
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  await expect(overlay).toContainText('Otto is back at the spot you saved.')
  await expect(reticle).toHaveCount(0)
  expect(await persistStats(page)).toMatchObject({ restores: 1, handles: 0 })

  // Forget in the session: the runtime deletes the handle, this device keeps nothing, Otto stays for this session.
  await actions.getByRole('button', { name: 'Forget this spot' }).click()
  await expect(overlay).toContainText('The saved spot is forgotten. Otto stays here for this AR session only.')
  await expect.poll(() => runtimeHandles(page)).toEqual([])
  expect(await savedSpot(page)).toBeNull()
  expect((await persistStats(page)).deletes).toEqual(handles)
  await page.locator('.otto-ar-overlay__exit').click()
  await expect(panel.getByRole('button', { name: 'Place Otto on a surface' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Forget the saved AR spot' })).toHaveCount(0)

  // With nothing saved, the next placement aims as usual.
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  await expect(reticle).toBeVisible()
  expect((await persistStats(page)).restores).toBe(1)
  await page.locator('.otto-ar-overlay__exit').click()

  // Forget outside a session: the device marks the handle, and the next session deletes it before anything else.
  await page.evaluate(() => sessionStorage.setItem('fake-xr:persistent-anchors', JSON.stringify(['0b7e4a2c-5d1f-4c3a-9e8b-00000000beef'])))
  await page.evaluate(() => localStorage.setItem('otto-kit:ar-placement',
    JSON.stringify({ v: 1, handle: '0b7e4a2c-5d1f-4c3a-9e8b-00000000beef', mode: 'surface', savedAt: Date.now() })))
  await page.reload()
  panel = await openARPanel(page)
  await panel.getByRole('button', { name: 'Forget the saved AR spot' }).click()
  await expect(panel.getByRole('status').filter({ hasText: 'The saved AR spot is forgotten.' })).toBeFocused()
  await expect(panel.getByRole('button', { name: 'Forget the saved AR spot' })).toHaveCount(0)
  expect(JSON.parse((await savedSpot(page))!)).toMatchObject({ forget: true })
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  await expect(reticle).toBeVisible()
  await expect.poll(() => runtimeHandles(page)).toEqual([])
  expect(await savedSpot(page)).toBeNull()
  expect((await persistStats(page)).restores).toBe(0)
})

test('phone AR opens floating and says why when a saved spot cannot come back, and offers no save without persistent anchors (#220)', async ({ page }) => {
  test.setTimeout(60_000)
  await installPersistentAnchorXR(page)
  const handle = '0b7e4a2c-5d1f-4c3a-9e8b-000000000123'
  const seed = async (runtime: string, listed: string[], record: string | null) => {
    await page.evaluate(({ runtime, listed, record }) => {
      sessionStorage.setItem('fake-xr:persist', runtime)
      sessionStorage.setItem('fake-xr:persistent-anchors', JSON.stringify(listed))
      if (record === null) localStorage.removeItem('otto-kit:ar-placement')
      else localStorage.setItem('otto-kit:ar-placement', record)
    }, { runtime, listed, record })
    await page.reload()
    return openARPanel(page)
  }
  const record = JSON.stringify({ v: 1, handle, mode: 'surface', savedAt: Date.now() })
  const overlay = page.locator('.otto-ar-overlay__placement')
  const actions = page.locator('.otto-ar-overlay__actions')
  await page.goto('/lab.html')

  // Chrome for Android today: anchors for one session only, so Remember is never offered.
  let panel = await seed('unsupported', [], null)
  await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
  await actions.getByRole('button', { name: 'Place Otto here' }).click()
  await expect(overlay).toContainText('Otto is anchored to the surface you selected.')
  await expect(actions.getByRole('button', { name: 'Remember this spot' })).toHaveCount(0)
  await page.locator('.otto-ar-overlay__exit').click()

  // Each failure opens floating, explains it, and clears the saved spot.
  const cases: [string, string[], string][] = [
    ['unsupported', [], 'This browser can no longer restore saved spots, so Otto opened in floating mode.'],
    ['supported', [], 'The browser no longer has the spot you saved, so Otto opened in floating mode.'],
    ['deny', [handle], 'The browser did not allow Otto to restore the spot you saved, so Otto opened in floating mode.'],
  ]
  for (const [runtime, listed, notice] of cases) {
    panel = await seed(runtime, listed, record)
    await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
    await expect(page.locator('.otto-ar-overlay__exit')).toBeVisible()
    await expect(panel).toContainText(notice)
    await expect(overlay).toHaveCount(0)
    const left = await savedSpot(page)
    if (runtime === 'unsupported') {
      // This runtime can't delete the handle, so it is kept only as a mark for one that can, and never restored.
      expect(JSON.parse(left!)).toMatchObject({ handle, forget: true })
    } else {
      expect(left, runtime).toBeNull()
      expect(await runtimeHandles(page), runtime).toEqual([])
    }
    await page.locator('.otto-ar-overlay__exit').click()
  }

  // A malformed record is dropped; an expired one is deleted from the runtime too. Neither is restored.
  const expired = JSON.stringify({ v: 1, handle, mode: 'surface', savedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 })
  for (const [bad, handlesLeft] of [['{"v":1,"handle":"kitchen","mode":"surface","savedAt":1}', [handle]], [expired, []]] as const) {
    panel = await seed('supported', [handle], bad)
    await expect(panel.getByRole('button', { name: 'Place Otto on a surface' })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Forget the saved AR spot' })).toHaveCount(0)
    await panel.getByRole('button', { name: 'Place Otto on a surface' }).click()
    await expect(page.locator('.otto-ar-overlay__reticle')).toBeVisible()
    await expect.poll(() => runtimeHandles(page)).toEqual(handlesLeft)
    expect(await savedSpot(page)).toBeNull()
    expect((await persistStats(page)).restores).toBe(0)
    await page.locator('.otto-ar-overlay__exit').click()
  }

  // A spot saved for surfaces is not used by target attachment.
  panel = await seed('supported', [handle], record)
  await panel.getByRole('button', { name: 'Attach Otto to a chosen target' }).click()
  await expect(page.locator('.otto-ar-overlay__reticle')).toBeVisible()
  expect((await persistStats(page)).restores).toBe(0)
  expect(await savedSpot(page)).toBe(record)
})

test('the page reports a turn back to the server: playback start and finish, and an action it refused (D-38)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled()
  await input.fill('What can you do?')
  await panel.getByRole('button', { name: 'Send' }).click()

  const log = page.getByRole('region', { name: 'Simulated server' })
  await expect(log).toContainText('telemetry playback_started')
  await expect(log).toContainText('turn_complete', { timeout: 15_000 })
  await expect(log).toContainText('telemetry playback_finished') // after the last chunk has played, not when it arrived

  await page.getByRole('button', { name: 'Voice: start a task the page never offered' }).click()
  await expect(log).toContainText('telemetry action_rejected')
})

// What Otto wears reaches the robot from every source. The robot is an aria-hidden canvas, so the test reads the text hook
// `data-worn` that OttoRobot puts on its root from the `worn` prop it hands the scene.
test.describe('what Otto wears', () => {
  type Lab = { __ottoLab: { avatar: (event: Record<string, unknown>) => boolean } }
  const openFull = async (page: import('@playwright/test').Page) => {
    await page.goto('/lab.html')
    await page.getByLabel('Use the real Otto').check()
    await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
    const panel = page.getByRole('region', { name: 'Voice guide' })
    await panel.getByRole('button', { name: 'Start talking' }).click()
    await panel.getByRole('button', { name: 'Use text only' }).click()
    await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
    return panel
  }
  const worn = (page: import('@playwright/test').Page) => page.locator('.otto-robot[data-worn]').first()
  const send = (page: import('@playwright/test').Page, event: Record<string, unknown>) =>
    page.evaluate(e => (window as unknown as Lab).__ottoLab.avatar(e), event)
  // An open conversation puts the headset on by itself (contextual props); a slot the avatar sets, even to null, beats that.
  const LIVE = 'eyes:headsetMic head:none neck:none'

  test('an avatar prop event puts a prop on, takes it off, and an invalid one changes nothing', async ({ page }) => {
    await openFull(page)
    await expect(worn(page)).toHaveAttribute('data-worn', LIVE)
    expect(await send(page, { kind: 'prop', slot: 'eyes', prop: 'sunglasses' })).toBe(true)
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:sunglasses head:none neck:none')
    // A wrong slot for the prop, an unknown name, an unknown slot: nothing moves.
    for (const bad of [{ slot: 'head', prop: 'sunglasses' }, { slot: 'eyes', prop: 'lasers' }, { slot: 'feet', prop: 'bowTie' }, { slot: 'neck', prop: 7 }]) {
      await send(page, { kind: 'prop', ...bad })
    }
    // A valid event after the bad ones lands, so the bad ones were handled (not still in flight).
    await send(page, { kind: 'prop', slot: 'neck', prop: 'bowTie' })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:sunglasses head:none neck:bowTie')
    await send(page, { kind: 'prop', slot: 'eyes', prop: null })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:none head:none neck:bowTie')
  })

  test('the avatar overlay wins on the slot it sets and the host\'s other slots stay', async ({ page }) => {
    await openFull(page)
    const wears = page.locator('fieldset', { has: page.getByText('Wears', { exact: true }) })
    await wears.locator('label', { hasText: /^eyes / }).locator('select').selectOption('roundGlasses')
    await wears.locator('label', { hasText: /^head / }).locator('select').selectOption('crown')
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:roundGlasses head:crown neck:none')
    await send(page, { kind: 'prop', slot: 'eyes', prop: 'monocle' })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:monocle head:crown neck:none')
    // The host changes another slot: the overlay still holds its own.
    await wears.locator('label', { hasText: /^neck / }).locator('select').selectOption('scarf')
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:monocle head:crown neck:scarf')
    // The overlay takes off a slot the host set.
    await send(page, { kind: 'prop', slot: 'head', prop: null })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:monocle head:none neck:scarf')
  })

  test('the event still lands while Otto is talking', async ({ page }) => {
    const panel = await openFull(page)
    await panel.getByRole('textbox', { name: 'Type a question instead' }).fill('What can you do?')
    await panel.getByRole('button', { name: 'Send' }).click()
    await expect(panel.getByRole('button', { name: 'Stop talking' })).toBeVisible() // speaking
    await send(page, { kind: 'prop', slot: 'head', prop: 'partyHat' })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:headsetMic head:partyHat neck:none')
  })

  // Asleep is only seen on the lab's own robot (the real Otto's status is not reported there), so this one goes onto the
  // host's bus: the same express event the avatar message becomes (toOttoEvents), handled by the same useAwareness path.
  test('the event still lands while Otto is asleep', async ({ page }) => {
    await page.goto('/lab.html')
    await page.getByRole('button', { name: 'Sleep now' }).click()
    await expect(page.locator('strong[role="status"]')).toHaveText('asleep')
    await page.evaluate(() => (window as unknown as { __ottoLab: { notify: (e: unknown) => void } }).__ottoLab
      .notify({ type: 'express', importance: 'minor', topic: 'prop', data: { slot: 'neck', prop: 'scarf' } }))
    await expect(page.locator('strong[role="status"]')).toHaveText('asleep') // still asleep: the prop did not wake him
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:none head:none neck:scarf')
  })
})

test('a reply the visitor stops after the server finished it reports no playback_finished (D-38)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled()
  await input.fill('What can you do?')
  await panel.getByRole('button', { name: 'Send' }).click()

  const log = page.getByRole('region', { name: 'Simulated server' })
  await expect(log).toContainText('telemetry playback_started')
  // The fake server sends audio faster than real time, so turn_complete arrives while speech is still queued.
  await expect(log).toContainText('turn_complete', { timeout: 15_000 })
  await panel.getByRole('button', { name: 'Stop talking' }).click()
  await page.waitForTimeout(600) // the flush and any late report have happened by now
  await expect(log).not.toContainText('telemetry playback_finished')
})
