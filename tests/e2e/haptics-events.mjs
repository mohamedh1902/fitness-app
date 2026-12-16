// Which interactions ask for a haptic, and how strong (Android-style Vibration API, recorded in the page:
// Chrome can't actually vibrate here). Long-press + : one firm pulse when the hold is recognised, none
// repeated, and a short tap is a light tick that opens quick add. Workout: start, set complete, last set of an
// exercise, finish. iPhone haptics are a different mechanism (tap on a native switch) covered by haptics.mjs;
// none of this proves what a real phone feels.
import { chromium } from '@playwright/test'
import { onboard, URL } from './lib.mjs'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale: 'en-GB' })
await ctx.addInitScript(() => { window.__vib = []; navigator.vibrate = p => { window.__vib.push(Array.isArray(p) ? p.join(',') : String(p)); return true } })
const page = await ctx.newPage(); page.setDefaultTimeout(6000)
const errs = []; page.on('pageerror', e => errs.push(e.message))
const cdp = await ctx.newCDPSession(page)
const results = []
const step = async (name, fn) => { try { await fn(); results.push('PASS ' + name) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: '/tmp/shots/hapev-FAIL-' + name.replace(/\W+/g, '_') + '.png' }) } }
const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
const vib = () => page.evaluate(() => window.__vib.splice(0))
await onboard(page)
await page.goto(URL + '#/food'); await page.waitForTimeout(600)
const plus = async () => { const b = await page.locator('button.plusbtn').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
await step('holding + gives one firm pulse when recognised and goes Home', async () => {
  await vib()
  const [x, y] = await plus()
  await T('touchStart', x, y); await page.waitForTimeout(1500)
  const during = await vib()
  await T('touchEnd'); await page.waitForTimeout(400)
  if (during.length !== 1 || during[0] !== '30') throw new Error('during hold: ' + JSON.stringify(during))
  if (!/#\/$/.test(page.url())) throw new Error('not home: ' + page.url())
  if (await page.getByRole('dialog').count()) throw new Error('quick add opened')
  const after = await vib()
  if (after.length) throw new Error('extra pulses after release: ' + JSON.stringify(after))
})
await step('a short tap on + is a light tick and opens quick add', async () => {
  await vib()
  const [x, y] = await plus()
  await T('touchStart', x, y); await page.waitForTimeout(80); await T('touchEnd'); await page.waitForTimeout(400)
  const v = await vib()
  if (v.length !== 1 || v[0] !== '10') throw new Error('tap: ' + JSON.stringify(v))
  await page.getByRole('dialog').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap(); await page.waitForTimeout(400)
})
await step('workout: start, set, last set and finish each give feedback', async () => {
  await page.goto(URL + '#/workout'); await page.waitForTimeout(500)
  await vib()
  await page.getByRole('button', { name: /Start empty workout/ }).tap()
  await page.waitForURL(/#\/live/)
  const start = await vib()
  if (!start.includes('18')) throw new Error('start: ' + JSON.stringify(start))
  await page.getByRole('button', { name: /Add exercises/ }).tap()
  const sheet = page.locator('[role=dialog]').last()
  await sheet.getByLabel('Search exercises').fill('bench press')
  await sheet.locator('.excard-main', { hasText: /^Bench press \(barbell\)/ }).first().tap()
  await sheet.getByRole('button', { name: /^Add 1 exercise/ }).tap()
  await page.waitForTimeout(400)
  const n = await page.getByLabel(/^Set \d+ reps$/).count()
  for (let i = 1; i <= n; i++) { await page.getByLabel(`Set ${i} weight`).fill('60'); await page.getByLabel(`Set ${i} reps`).fill('8') }
  await vib()
  await page.getByRole('button', { name: 'Complete set 1' }).first().tap(); await page.waitForTimeout(150)
  const set1 = await vib()
  if (set1[0] !== '18') throw new Error('set 1: ' + JSON.stringify(set1))
  for (let i = 2; i <= n; i++) { await page.getByRole('button', { name: `Complete set ${i}` }).first().tap(); await page.waitForTimeout(150) }
  const last = await vib()
  if (last[last.length - 1] !== '14,60,22') throw new Error('last set of exercise: ' + JSON.stringify(last))
  await page.getByRole('button', { name: 'Finish' }).first().tap(); await page.waitForTimeout(900)
  const fin = await vib()
  if (!fin.length) throw new Error('finish gave none')
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
