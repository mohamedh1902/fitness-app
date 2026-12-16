// iPhone-sized checks for scrolling and the top of the screen. Uses real touch scroll gestures (CDP), a
// simulated Dynamic Island (59 px top inset) and home indicator (34 px), and checks that every screen and
// sheet can be scrolled to its end, that the end isn't hidden behind fixed buttons, and that nothing sits
// under the island. Chromium only: this is a simulated mobile test, not a real-device one.
import { chromium } from '@playwright/test'
import { onboard, URL } from './lib.mjs'
const ST = 59, SB = 34
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: 'Europe/London' })
await ctx.addInitScript(([st, sb]) => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--st', st + 'px'); document.documentElement.style.setProperty('--sb', sb + 'px') }) }, [ST, SB])
const page = await ctx.newPage(); page.setDefaultTimeout(6000)
const errs = []; page.on('pageerror', e => errs.push(e.message))
const cdp = await ctx.newCDPSession(page)
const results = []
const step = async (name, fn) => { try { await fn(); results.push('PASS ' + name) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: '/tmp/shots/scroll-FAIL-' + name.replace(/\W+/g, '_') + '.png' }) } }
// a finger drag upwards starting at (x, y)
async function swipeUp(x, y, dist = 450) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let d = 15; d <= dist; d += 15) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - d }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
await onboard(page)

/** Scroll the page by touch until it stops moving; the end must be reachable and uncovered. */
async function pageReachesEnd(label, startX = 196, startY = 640, endless = false) {
  await page.waitForTimeout(500)
  for (let i = 0; i < 25; i++) {
    const before = await page.evaluate(() => window.scrollY)
    await swipeUp(startX, startY)
    await page.waitForTimeout(80)
    if (await page.evaluate(() => window.scrollY) === before) break
  }
  const st = await page.evaluate(() => ({ y: window.scrollY, h: innerHeight, sh: document.documentElement.scrollHeight }))
  if (endless) { if (st.y < 3000) throw new Error(`${label}: only scrolled ${st.y}px`); return }
  if (st.y + st.h < st.sh - 2) throw new Error(`${label}: stuck at ${st.y + st.h} of ${st.sh}`)
  // the last piece of content must not be under the + button or another fixed control
  const covered = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('.route .page > *')].filter(e => e.getBoundingClientRect().height > 0)
    const last = blocks[blocks.length - 1]
    if (!last) return 'no content'
    const r = last.getBoundingClientRect()
    if (r.bottom > innerHeight + 1) return `last block ends at ${Math.round(r.bottom)} > ${innerHeight}`
    const fixed = [...document.querySelectorAll('.plusbtn, .fab, .livebanner, .restbar')].map(e => e.getBoundingClientRect()).filter(f => f.height)
    const hit = fixed.find(f => f.top < r.bottom - 4 && f.bottom > r.top && f.left < r.right && f.right > r.left)
    return hit ? `last block (bottom ${Math.round(r.bottom)}) under a fixed button (top ${Math.round(hit.top)})` : ''
  })
  if (covered) throw new Error(`${label}: ${covered}`)
}
/** Nothing readable may start under the island at the top of the screen before scrolling. */
async function topClear(label) {
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200)
  const bad = await page.evaluate(st => {
    const els = [...document.querySelectorAll('.route h1, .route h2, .route .pagehead, .route .pagehead button, .menubtn')]
    return els.map(e => ({ t: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30), top: e.getBoundingClientRect().top, h: e.getBoundingClientRect().height }))
      .filter(x => x.h > 0 && x.top < st).map(x => `${x.t}@${Math.round(x.top)}`)
  }, ST)
  if (bad.length) throw new Error(`${label}: under the island: ${bad.join(', ')}`)
  // scrolled content must be hidden behind the status-bar shield
  const shield = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.app'), '::before'); return { h: s.height, bg: s.backgroundColor, pos: s.position } })
  if (shield.pos !== 'fixed' || parseFloat(shield.h) < 59) throw new Error(`${label}: no status-bar shield (${JSON.stringify(shield)})`)
}

const screens = [
  ['Home', '#/'], ['Food diary', '#/food'], ['Recipes', '#/food/recipes'], ['Meal plan', '#/food/plan'],
  ['Workouts', '#/workout'], ['Exercise library', '#/workout/library'], ['Exercise detail', '#/workout/exercise/bench-press'],
  ['Programmes', '#/workout/programmes'], ['History', '#/workout/history'], ['Muscles', '#/workout/muscles'],
  ['Progress', '#/progress'], ['Settings', '#/profile'], ['Targets', '#/profile/targets'], ['Units and profile', '#/profile/settings'],
  ['Data', '#/profile/data'], ['Appearance', '#/profile/personalise/appearance'], ['Dashboard editor', '#/profile/personalise/dashboard'],
  ['Navigation settings', '#/profile/personalise/navigation'], ['Account', '#/profile/account'], ['Notifications', '#/profile/notifications'],
  ['Integrations', '#/profile/integrations'], ['Imports', '#/profile/data/import'], ['About the maths', '#/profile/about'],
]
for (const [name, hash] of screens) {
  await step(`${name}: top clear and scrolls to the end by touch`, async () => {
    await page.goto(URL + hash); await page.waitForTimeout(400)
    await topClear(name)
    await pageReachesEnd(name, 196, 640, name === 'Exercise library')
  })
}

/** Sheets: the body scrolls by touch to its end, and closing the sheet leaves the page scrollable. */
async function sheetScrolls(label, endless = false) {
  const body = page.locator('[role=dialog] .sheetbody').last()
  await body.waitFor()
  const top = await page.evaluate(st => document.querySelector('[role=dialog]').getBoundingClientRect().top >= st, ST)
  if (!top) throw new Error(`${label}: sheet runs under the island`)
  const box = await body.boundingBox()
  for (let i = 0; i < 20; i++) {
    const before = await body.evaluate(e => e.scrollTop)
    await swipeUp(box.x + box.width / 2, Math.min(box.y + box.height - 40, 780), Math.min(400, box.height - 60))
    await page.waitForTimeout(80)
    if (await body.evaluate(e => e.scrollTop) === before) break
  }
  const s = await body.evaluate(e => ({ t: e.scrollTop, c: e.clientHeight, h: e.scrollHeight }))
  if (endless) { if (s.t < 3000) throw new Error(`${label}: only scrolled ${s.t}px`); return }
  if (s.t + s.c < s.h - 2) throw new Error(`${label}: sheet stuck at ${s.t + s.c} of ${s.h}`)
}
await step('Quick add sheet scrolls; page scrolls after closing it', async () => {
  await page.goto(URL + '#/food'); await page.waitForTimeout(300)
  await page.locator('.plusbtn').click()
  await sheetScrolls('Quick add')
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  await pageReachesEnd('Food after quick add')
})
await step('Add food sheet with search results scrolls', async () => {
  await page.goto(URL + '#/food'); await page.waitForTimeout(300)
  await page.getByRole('button', { name: /Add food/i }).first().click()
  await sheetScrolls('Add food')
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  if (await page.evaluate(() => getComputedStyle(document.body).overflow === 'hidden' || document.documentElement.classList.contains('scroll-locked'))) throw new Error('page left locked')
})
await step('Exercise picker sheet scrolls through the library', async () => {
  await page.goto(URL + '#/workout'); await page.waitForTimeout(300)
  await page.getByRole('button', { name: /Start empty workout/ }).click()
  await page.getByRole('button', { name: /Add exercises/ }).click()
  await sheetScrolls('Exercise picker', true)
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  await pageReachesEnd('Live workout')
})
await step('Side menu scrolls to its last item', async () => {
  await page.goto(URL + '#/'); await page.waitForTimeout(300)
  await page.locator('.menubtn').click(); await page.waitForTimeout(400)
  const b = page.locator('.drawer-body'); const box = await b.boundingBox()
  for (let i = 0; i < 10; i++) { await swipeUp(box.x + box.width / 2, box.y + box.height - 60, 300); await page.waitForTimeout(80) }
  const s = await b.evaluate(e => ({ t: e.scrollTop, c: e.clientHeight, h: e.scrollHeight }))
  if (s.t + s.c < s.h - 2) throw new Error(`menu stuck at ${s.t + s.c} of ${s.h}`)
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
