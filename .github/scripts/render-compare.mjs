// TEMPORARY (render comparison for #248): screenshots Otto on the old (5a6ff67) and current renderer and prints them
// as base64 so they can be read from the job log. Not merged.
import { chromium } from '@playwright/test'

const targets = [['old', 'http://localhost:5301/lab.html'], ['new', 'http://localhost:5302/lab.html'], ['tuned', 'http://localhost:5303/lab.html']]
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
for (const [name, url] of targets) {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 3 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  const robot = page.locator('.otto-robot').first()
  await robot.waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(6000)
  const shot = await robot.screenshot()
  console.log(`=====BEGIN ${name}=====`)
  console.log(shot.toString('base64'))
  console.log(`=====END ${name}=====`)
  const box = await robot.boundingBox()
  console.log(`${name} box ${JSON.stringify(box)}`)
  await page.close()
}
await browser.close()
