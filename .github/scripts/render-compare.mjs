// TEMPORARY (render comparison for #248): screenshots Otto and prints the PNGs as base64 for the job log. Not merged.
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 3 })
await page.goto('http://localhost:5303/lab.html')
const robot = page.locator('.otto-robot').first()
await robot.waitFor({ state: 'visible', timeout: 30000 })
await page.waitForTimeout(6000)
const shot = async (name, zoom = false) => {
  // Hide the lab's own text for the picture only, so Otto stands on a clean page (visibility keeps the layout still).
  const style = await page.addStyleTag({ content: 'body * { visibility: hidden !important } .otto-robot, .otto-robot * { visibility: visible !important }' })
  await page.waitForTimeout(150)
  // A page clip, not robot.screenshot(): that waits for the element to stand still, so walking frames came out
  // only after he had arrived.
  const bb = await robot.boundingBox(), pad = 160
  const x = Math.max(0, bb.x - pad), y = Math.max(0, bb.y - pad)
  // A close-up of the body: the shoulders, arms, hands and feet.
  const clip = zoom
    ? { x: Math.max(0, bb.x - 30), y: bb.y + bb.height * 0.42, width: Math.min(900 - Math.max(0, bb.x - 30), bb.width + 60), height: bb.height * 0.62 }
    : { x, y, width: Math.min(900 - x, bb.width + 2 * pad), height: Math.min(700 - y, bb.height + 2 * pad) }
  const png = await page.screenshot({ clip, timeout: 120000 })
  await style.evaluate(el => el.remove())
  console.log(`=====BEGIN ${name}=====`)
  console.log(png.toString('base64'))
  console.log(`=====END ${name}=====`)
}
const face = name => page.getByRole('group', { name: 'Face' }).getByRole('button', { name, exact: true }).click()
const gesture = name => page.getByRole('group', { name: 'Gesture' }).getByRole('button', { name, exact: true }).click()
await page.getByLabel(/Short timeouts/).uncheck(); await page.getByRole('button', { name: 'Wake', exact: true }).click()
await face('happy'); await page.waitForTimeout(2500)
const turn = async deg => { await page.getByLabel('Turn him round').fill(String(deg)); await page.waitForTimeout(1200) }
for (const [deg, name] of [[0, 'v0_front'], [-45, 'v1_three_quarter'], [-90, 'v2_side'], [180, 'v3_back'], [90, 'v4_other_side']]) { await turn(deg); await shot(name); await shot('z' + name.slice(1), true) }
await turn(0); await shot('m0_stand')
await gesture('welcomeWave'); await page.waitForTimeout(800); await shot('m1_wave_a')
await page.waitForTimeout(250); await shot('m1_wave_b'); await shot('z_wave', true)
await page.waitForTimeout(2500)
await gesture('celebrate'); await page.waitForTimeout(700); await shot('m2_cheer_a')
await page.waitForTimeout(250); await shot('m2_cheer_b'); await shot('z_cheer', true)
await page.waitForTimeout(2500)
await robot.click(); await page.waitForTimeout(150); await shot('m3_hop')
await page.waitForTimeout(1500)
await page.locator('label:has-text("Speed") input[type=range]').first().fill('60')
await page.getByRole('button', { name: 'Left', exact: true }).click()
await page.waitForTimeout(600)
await page.waitForTimeout(900); await shot('m4_walk_a')
await page.waitForTimeout(100); await shot('m4_walk_b'); await shot('z_walk', true)
await page.waitForTimeout(100); await shot('m4_walk_c')
await page.waitForTimeout(100); await shot('m4_walk_d')
await page.waitForTimeout(5000)
await page.getByRole('button', { name: 'Home', exact: true }).click()
await page.waitForTimeout(6000)
await page.getByLabel('Sit', { exact: true }).check()
await page.waitForTimeout(3000); await shot('m5_sit'); await shot('z_sit', true)
await face('lowBattery'); await page.waitForTimeout(2500); await shot('m6_sit_battery')
await face('happy'); await gesture('welcomeWave'); await page.waitForTimeout(900); await shot('m7_sit_wave')
await browser.close()
// rerun 19
