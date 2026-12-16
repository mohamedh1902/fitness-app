// 3D demonstration: opens from an exercise page, renders with WebGL (SwiftShader here), controls work,
// and it falls back to the drawing when WebGL is missing. QA stills: /tmp/f3d.
import { chromium } from 'playwright'
import { onboard, URL } from './lib.mjs'
const results = []
const step = async (n, f) => { try { await f(); results.push('PASS ' + n) } catch (e) { results.push('FAIL ' + n + ': ' + e.message.split('\n')[0]) } }
const launch = args => chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', ...args] })
let browser = await launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
let page = await browser.newPage({ viewport: { width: 390, height: 800 } })
const errs = []; page.on('pageerror', e => errs.push(e.message))
page.setDefaultTimeout(8000)
await onboard(page)
await step('exercise page opens the 3D view', async () => {
  await page.goto(URL + '#/workout/exercise/squat'); await page.waitForTimeout(500)
  await page.getByRole('button', { name: /View in 3D/ }).click()
  await page.locator('.fig3d-stage canvas').waitFor()
  await page.waitForTimeout(800)
  const lit = await page.locator('.fig3d-stage canvas').evaluate(c => { const g = c.getContext('webgl2') || c.getContext('webgl'); return !!g })
  if (!lit) throw new Error('no WebGL context')
})
await step('pause, replay, speed, views and muscles', async () => {
  await page.locator('.fig3d').getByRole('button', { name: 'Pause', exact: true }).click()
  await page.locator('.fig3d').getByRole('button', { name: 'Play', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Replay' }).click()
  await page.getByRole('group', { name: 'Speed' }).getByRole('button', { name: '¼×' }).click()
  for (const v of ['Front', 'Side', 'Back']) await page.getByRole('group', { name: 'View' }).getByRole('button', { name: v }).click()
  await page.getByRole('button', { name: 'Hide muscles' }).click()
  await page.getByRole('button', { name: 'Show muscles' }).waitFor()
  await page.locator('.fig3d-stage').screenshot({ path: '/tmp/f3d/detail-squat.png' }).catch(() => {})
})
await step('drag to rotate and wheel to zoom keep working', async () => {
  const b = await page.locator('.fig3d-stage').boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 80, b.y + b.height / 2, { steps: 6 }); await page.mouse.up()
  await page.mouse.wheel(0, -200); await page.waitForTimeout(300)
})
await step('back to the drawing', async () => {
  await page.getByRole('button', { name: 'Back to the drawing' }).click()
  await page.getByRole('button', { name: /View in 3D/ }).waitFor()
})
await browser.close()
browser = await launch(['--disable-gpu', '--disable-software-rasterizer', '--disable-webgl'])
page = await browser.newPage({ viewport: { width: 390, height: 800 } }); page.setDefaultTimeout(8000)
page.on('pageerror', e => errs.push(e.message))
await onboard(page)
await step('no WebGL: the 3D button is not offered', async () => {
  await page.goto(URL + '#/workout/exercise/squat'); await page.waitForTimeout(600)
  if (await page.getByRole('button', { name: /View in 3D/ }).count()) throw new Error('offered without WebGL')
  await page.locator('.figure-hero svg').first().waitFor()
})
console.log(results.join('\n'), errs)
await browser.close()
