// Side menu by swipe on an iPhone-sized touch screen (simulated with CDP touch, not a real device): swipe
// right from anywhere opens it and it follows the finger, short swipes spring back, vertical scrolling and
// swipe rows are left alone, nothing happens over a sheet, and a left swipe or a tap outside closes it.
import { chromium } from '@playwright/test'
import { onboard, URL } from './lib.mjs'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London' })
const page = await ctx.newPage(); page.setDefaultTimeout(6000)
const errs = []; page.on('pageerror', e => errs.push(e.message))
const cdp = await ctx.newCDPSession(page)
const results = []
const step = async (name, fn) => { try { await fn(); results.push('PASS ' + name) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: '/tmp/shots/menuswipe-FAIL-' + name.replace(/\W+/g, '_') + '.png' }) } }
const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
/** finger from (x,y) by (dx,dy) in steps; hold=true leaves it down */
async function drag(x, y, dx, dy, { steps = 12, hold = false, ms = 12 } = {}) {
  await T('touchStart', x, y)
  for (let i = 1; i <= steps; i++) { await T('touchMove', x + (dx * i) / steps, y + (dy * i) / steps); await page.waitForTimeout(ms) }
  if (!hold) await T('touchEnd')
}
const isOpen = () => page.locator('nav.drawer.open').count().then(n => n > 0)
const closeMenu = async () => { if (await isOpen()) { await page.locator('.drawer-scrim.on').click({ position: { x: 380, y: 400 } }); await page.waitForTimeout(400) } }
await onboard(page)
await page.goto(URL + '#/'); await page.waitForTimeout(700)

await step('swipe right from the middle of Home opens the menu', async () => {
  await drag(150, 500, 200, 8)
  await page.waitForTimeout(450)
  if (!(await isOpen())) throw new Error('menu not open')
  await closeMenu()
})
await step('the menu follows the finger during the swipe', async () => {
  await drag(120, 450, 120, 0, { hold: true })
  const x = await page.locator('nav.drawer').evaluate(e => e.getBoundingClientRect().right)
  await T('touchEnd'); await page.waitForTimeout(450)
  if (x < 80 || x > 160) throw new Error('drawer right edge at ' + x + ' during drag')
  await closeMenu()
})
await step('starting on a chart scrubs the chart and leaves the menu shut', async () => {
  await page.goto(URL + '#/progress'); await page.waitForTimeout(600)
  const c = await page.locator('.chart').first().boundingBox()
  await drag(c.x + 30, c.y + c.height / 2, 200, 0)
  await page.waitForTimeout(450)
  if (await isOpen()) throw new Error('menu opened from a chart')
  await page.goto(URL + '#/'); await page.waitForTimeout(500)
})
await step('a short swipe springs back', async () => {
  await drag(150, 500, 40, 0, { ms: 40 })
  await page.waitForTimeout(450)
  if (await isOpen()) throw new Error('opened on a short swipe')
  const x = await page.locator('nav.drawer').evaluate(e => e.getBoundingClientRect().right)
  if (x > 2) throw new Error('drawer left peeking at ' + x)
})
await step('a vertical scroll with some sideways drift scrolls and does not open it', async () => {
  const y0 = await page.evaluate(() => scrollY)
  await drag(150, 650, 40, -350)
  await page.waitForTimeout(450)
  if (await isOpen()) throw new Error('menu opened while scrolling')
  if (await page.evaluate(() => scrollY) <= y0) throw new Error('page did not scroll')
})
await step('works on other screens (Food, Workouts, Progress)', async () => {
  for (const r of ['food', 'workout', 'progress']) {
    await page.goto(URL + '#/' + r); await page.waitForTimeout(600)
    // starting on a chart would scrub the chart instead: start on the page heading
    await drag(100, 150, 220, 5)
    await page.waitForTimeout(450)
    if (!(await isOpen())) throw new Error('not on ' + r)
    await closeMenu()
  }
})
await step('a left swipe on the open menu closes it', async () => {
  await page.goto(URL + '#/'); await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Open menu' }).tap(); await page.waitForTimeout(400)
  await drag(250, 600, -180, 0)
  await page.waitForTimeout(450)
  if (await isOpen()) throw new Error('still open')
})
await step('nothing happens over an open sheet', async () => {
  await page.getByRole('button', { name: 'Quick add' }).tap(); await page.waitForTimeout(400)
  await drag(100, 600, 220, 0)
  await page.waitForTimeout(450)
  if (await isOpen()) throw new Error('menu opened over a sheet')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap(); await page.waitForTimeout(400)
})
await step('a swipe row keeps its own swipe (food diary entry)', async () => {
  await page.goto(URL + '#/food'); await page.waitForTimeout(500)
  await page.getByRole('button', { name: /Add food to Lunch/ }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Quick' }).tap()
  await page.getByRole('dialog').getByLabel(/Calories/).first().fill('250')
  await page.getByRole('dialog').getByRole('button', { name: /^Add|Log/ }).last().tap()
  await page.waitForTimeout(600)
  if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().tap()
  await page.waitForTimeout(400)
  const row = page.locator('.swipe').first()
  const b = await row.boundingBox()
  await drag(b.x + 40, b.y + b.height / 2, 200, 0)
  await page.waitForTimeout(450)
  if (await isOpen()) throw new Error('menu opened from a swipe row')
})
await step('the menu button still opens it', async () => {
  await page.getByRole('button', { name: 'Open menu' }).tap(); await page.waitForTimeout(400)
  if (!(await isOpen())) throw new Error('button broken')
  await closeMenu()
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
