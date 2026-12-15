// TEMPORARY (render comparison for #248): screenshots Otto and prints the PNGs as base64 for the job log. Not merged.
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 3 })
await page.goto('http://localhost:5303/lab.html')
const robot = page.locator('.otto-robot').first()
await robot.waitFor({ state: 'visible', timeout: 30000 })
await page.waitForTimeout(6000)
const shot = async name => {
  // Hide the lab's own text for the picture only, so Otto stands on a clean page (visibility keeps the layout still).
  const style = await page.addStyleTag({ content: 'body * { visibility: hidden !important } .otto-robot, .otto-robot * { visibility: visible !important }' })
  await page.waitForTimeout(150)
  const png = await robot.screenshot()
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
for (const [deg, name] of [[0, 'v0_front'], [-45, 'v1_three_quarter'], [-90, 'v2_side'], [180, 'v3_back'], [90, 'v4_other_side']]) { await turn(deg); await shot(name) }
await turn(0); await shot('m0_stand')
await gesture('welcomeWave'); await page.waitForTimeout(800); await shot('m1_wave_a')
await page.waitForTimeout(250); await shot('m1_wave_b')
await page.waitForTimeout(2500)
await gesture('celebrate'); await page.waitForTimeout(700); await shot('m2_cheer_a')
await page.waitForTimeout(250); await shot('m2_cheer_b')
await page.waitForTimeout(2500)
await robot.click(); await page.waitForTimeout(150); await shot('m3_hop')
await page.waitForTimeout(1500)
await page.getByRole('button', { name: 'Left', exact: true }).click()
for (let i = 0; i < 12; i++) { const bb = await robot.boundingBox(); console.log(`WALKDBG t=${i * 150} x=${bb && Math.round(bb.x)}`); await page.waitForTimeout(150) }
console.log('WALKDBG reduced=' + await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))
console.log('WALKDBG log=' + (await page.locator('body').innerText()).split('\n').filter(l => /walk|depart|arriv|Otto:/i.test(l)).slice(0, 12).join(' | '))
await page.getByRole('button', { name: 'Home', exact: true }).click()
await page.waitForTimeout(500); await shot('m4_walk_a')
await page.waitForTimeout(60); await shot('m4_walk_b')
await page.waitForTimeout(60); await shot('m4_walk_c')
await page.waitForTimeout(5000)
await page.getByRole('button', { name: 'Home', exact: true }).click()
await page.waitForTimeout(6000)
await page.getByLabel('Sit', { exact: true }).check()
await page.waitForTimeout(3000); await shot('m5_sit')
await face('lowBattery'); await page.waitForTimeout(2500); await shot('m6_sit_battery')
await face('happy'); await gesture('welcomeWave'); await page.waitForTimeout(900); await shot('m7_sit_wave')
await browser.close()
// rerun 12
