import type { Page } from '@playwright/test'

/** An Android phone user agent: the phone AR slice is offered only on Android mobile browsers. */
export const ANDROID_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36'

/** Make the page look like an Android phone. Call before `page.goto`. */
export async function installAndroidUserAgent(page: Page): Promise<void> {
  await page.addInitScript((userAgent: string) => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent })
  }, ANDROID_USER_AGENT)
}

/**
 * The shared fake-WebXR plumbing: the Android user agent, a mock `XRWebGLLayer`, and `makeXRCompatible` on the AR
 * render surface's WebGL2 context. The test still installs its own `navigator.xr` and session.
 * With `observeDraws`, each AR draw calls `window.__onARDraw?.()`.
 * With `observeDepthMode`, the last value the AR shader's `uDepthMode` uniform was set to (0 off, 1 or 2 occluding)
 * is kept in `window.__arDepthMode`.
 * `depthSensing` decides whether the page sees the WebXR depth-sensing interface (`XRCPUDepthInformation`). It is
 * hidden by default, so a test's requested features do not depend on what the desktop Chromium build exposes.
 */
export async function installFakeXRBasics(
  page: Page,
  options: { observeDraws?: boolean; depthSensing?: boolean; observeDepthMode?: boolean } = {},
): Promise<void> {
  await installAndroidUserAgent(page)
  await page.addInitScript((depthSensing: boolean) => {
    Object.defineProperty(window, 'XRCPUDepthInformation', {
      value: depthSensing ? class MockXRCPUDepthInformation {} : undefined,
      configurable: true,
      writable: true,
    })
  }, options.depthSensing ?? false)
  await page.addInitScript(({ observeDraws, observeDepthMode }: { observeDraws: boolean; observeDepthMode: boolean }) => {
    class MockXRWebGLLayer {
      framebuffer = null
      constructor(_session: unknown, _context: unknown, _options: unknown) {}
      getViewport() { return { x: 0, y: 0, width: 300, height: 150 } }
    }
    Object.defineProperty(window, 'XRWebGLLayer', { value: MockXRWebGLLayer, configurable: true })
    const originalGetContext = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...args: unknown[]) => unknown
    // A later AR session asks the same canvas for its context again and gets the same object back. Patch each
    // context once: redefining the non-configurable observers would throw, and wrapping them twice would double-count.
    const patched = new WeakSet<object>()
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      const context = originalGetContext.call(this, type, ...args)
      if (this.classList.contains('otto-ar-render-surface') && type === 'webgl2' && context && !patched.has(context)) {
        patched.add(context)
        Object.defineProperty(context, 'makeXRCompatible', { value: async () => {}, configurable: true })
        if (observeDepthMode) {
          const gl = context as WebGL2RenderingContext
          const depthModeLocations = new WeakSet<object>()
          const getUniformLocation = gl.getUniformLocation.bind(gl)
          const uniform1i = gl.uniform1i.bind(gl)
          Object.defineProperty(gl, 'getUniformLocation', {
            value: (program: WebGLProgram, name: string) => {
              const location = getUniformLocation(program, name)
              if (location && name === 'uDepthMode') depthModeLocations.add(location)
              return location
            },
          })
          Object.defineProperty(gl, 'uniform1i', {
            value: (location: WebGLUniformLocation | null, value: number) => {
              if (location && depthModeLocations.has(location)) {
                (window as Window & { __arDepthMode?: number }).__arDepthMode = value
              }
              uniform1i(location, value)
            },
          })
        }
        if (observeDraws) {
          const draw = (context as WebGL2RenderingContext).drawArrays.bind(context)
          Object.defineProperty(context, 'drawArrays', {
            value: (mode: number, first: number, count: number) => {
              (window as Window & { __onARDraw?: () => void }).__onARDraw?.()
              draw(mode, first, count)
            },
          })
        }
      }
      return context
    }
  }, { observeDraws: options.observeDraws ?? false, observeDepthMode: options.observeDepthMode ?? false })
}
