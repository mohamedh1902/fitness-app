// Swipe actions on list rows, with real touch events (CDP) on an iPhone-sized screen: a left swipe reveals
// actions without doing anything, tapping Delete removes with undo, completed workouts ask first, a
// vertical drag over rows scrolls instead of swiping, long press and right click open the same actions.
// Simulated mobile, not a real device.
import { chromium } from '@playwright/test'
import { onboard, URL } from './lib.mjs'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London' })
const page = await ctx.newPage(); page.setDefaultTimeout(6000)
const errs = []; page.on('pageerror', e => errs.push(e.message))
const cdp = await ctx.newCDPSession(page)
const results = []
const step = async (name, fn) => { try { await fn(); results.push('PASS ' + name) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: '/tmp/shots/swipe-FAIL-' + name.replace(/\W+/g, '_') + '.png' }) } }
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
async function drag(x, y, dx, dy, steps = 14) {
  await touch('touchStart', x, y)
  for (let i = 1; i <= steps; i++) { await touch('touchMove', x + (dx * i) / steps, y + (dy * i) / steps); await page.waitForTimeout(8) }
  await touch('touchEnd')
  await page.waitForTimeout(350)
}
const centre = async loc => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
await onboard(page)

// three quick adds to swipe
await page.goto(URL + '#/food'); await page.waitForTimeout(600)
for (const [name, kcal] of [['Toast', '200'], ['Coffee', '50'], ['Banana', '105']]) {
  await page.getByRole('button', { name: 'Add food to Breakfast' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Quick/ }).click()
  await page.getByRole('dialog').getByLabel(/Label/).fill(name)
  await page.getByRole('dialog').getByLabel('Calories').fill(kcal)
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  await page.waitForTimeout(400)
  while (await page.getByRole('dialog').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(250) }
}
const row = name => page.locator('.swipe').filter({ has: page.locator('.title', { hasText: new RegExp('^' + name + '$') }) })

await step('left swipe reveals actions and changes nothing', async () => {
  const [x, y] = await centre(row('Coffee'))
  await drag(x + 120, y, -200, 4)
  if (!(await row('Coffee').getAttribute('data-open'))) throw new Error('not open')
  if (!(await row('Coffee').getByRole('button', { name: 'Delete' }).isVisible())) throw new Error('Delete not visible')
  if (await page.getByRole('dialog').count()) throw new Error('a sheet opened')
  if (await row('Coffee').count() !== 1) throw new Error('row gone')
})
await step('tapping the row while open closes it instead of opening the entry', async () => {
  const [x, y] = await centre(row('Coffee'))
  await page.touchscreen.tap(x - 120, y); await page.waitForTimeout(350)
  if (await row('Coffee').getAttribute('data-open')) throw new Error('still open')
  if (await page.getByRole('dialog').count()) throw new Error('entry opened')
})
await step('Delete from the swipe removes with undo', async () => {
  const [x, y] = await centre(row('Coffee'))
  await drag(x + 120, y, -200, 0)
  await row('Coffee').getByRole('button', { name: 'Delete' }).tap()
  await page.waitForTimeout(400)
  if (await row('Coffee').count()) throw new Error('not deleted')
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await row('Coffee').waitFor()
})
await step('a mostly vertical drag over a row does not swipe it', async () => {
  const [x, y] = await centre(row('Toast'))
  await drag(x, y, -30, -160)
  if (await page.locator('.swipe[data-open]').count()) throw new Error('a row opened on a vertical drag')
})
await step('short swipe springs back closed', async () => {
  const [x, y] = await centre(row('Banana'))
  await drag(x + 100, y, -40, 0, 5)
  if (await row('Banana').getAttribute('data-open')) throw new Error('opened on a short swipe')
})
await step('long press opens the same actions', async () => {
  const [x, y] = await centre(row('Banana'))
  await touch('touchStart', x, y); await page.waitForTimeout(800); await touch('touchEnd')
  await page.getByRole('dialog', { name: 'Banana' }).waitFor()
  if (!(await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).isVisible())) throw new Error('no Edit')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  if (await page.getByRole('dialog').count()) throw new Error('entry editor opened after long press')
})
await step('set rows swipe to delete during a workout', async () => {
  await page.goto(URL + '#/workout'); await page.waitForTimeout(500)
  await page.getByRole('button', { name: /Start empty workout/ }).click()
  await page.getByRole('button', { name: /Add exercises/ }).click()
  await page.getByRole('dialog').last().getByLabel('Search exercises').fill('bench press')
  await page.getByRole('dialog').last().locator('.excard-main', { hasText: /^Bench press \(barbell\)/ }).first().click()
  await page.getByRole('dialog').last().getByRole('button', { name: /^Add 1 exercise/ }).click()
  await page.waitForTimeout(400)
  const before = await page.locator('.swipe-set').count()
  const r = page.locator('.swipe-set').last()
  await r.scrollIntoViewIfNeeded()
  const [x, y] = await centre(r)
  await drag(x + 100, y, -200, 0)
  await r.getByRole('button', { name: 'Delete' }).tap()
  await page.waitForTimeout(300)
  if (await page.locator('.swipe-set').count() !== before - 1) throw new Error('set not deleted')
  for (const i of [1, 2]) { await page.getByLabel(`Set ${i} weight`).fill('60'); await page.getByLabel(`Set ${i} reps`).fill('10'); await page.getByRole('button', { name: `Complete set ${i}` }).tap() }
  await page.getByRole('button', { name: 'Finish' }).click()
  await page.getByText('Workout saved').waitFor()
  await page.getByRole('button', { name: 'Done' }).click()
})
await step('completed workout delete asks first, and Cancel keeps it', async () => {
  await page.goto(URL + '#/workout/history'); await page.waitForTimeout(600)
  const rows = page.locator('.swipe')
  const n = await rows.count()
  if (!n) throw new Error('no history rows')
  const [x, y] = await centre(rows.first())
  await drag(x + 120, y, -260, 0)
  const del = rows.first().getByRole('button', { name: 'Delete' })
  await page.waitForTimeout(300)
  await del.tap()
  await page.getByRole('dialog', { name: /Delete .* on / }).waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await page.waitForTimeout(400)
  if (await rows.count() !== n) throw new Error('deleted without confirming')
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()

// desktop: right click and the visible more button
const b2 = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p2 = await (await b2.newContext({ viewport: { width: 1280, height: 860 }, locale: 'en-GB' })).newPage()
p2.setDefaultTimeout(6000)
const r2 = []
await onboard(p2)
await p2.goto(URL + '#/food'); await p2.waitForTimeout(600)
await p2.getByRole('button', { name: 'Add food to Lunch' }).click()
await p2.getByRole('dialog').getByRole('button', { name: /Quick/ }).click()
await p2.getByRole('dialog').getByLabel(/Label/).fill('Soup')
await p2.getByRole('dialog').getByLabel('Calories').fill('180')
await p2.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
await p2.waitForTimeout(400)
while (await p2.getByRole('dialog').count()) { await p2.keyboard.press('Escape'); await p2.waitForTimeout(250) }
try {
  await p2.locator('.swipe', { hasText: 'Soup' }).click({ button: 'right' })
  await p2.getByRole('dialog', { name: 'Soup' }).waitFor()
  await p2.keyboard.press('Escape'); await p2.waitForTimeout(300)
  await p2.locator('.swipe', { hasText: 'Soup' }).hover()
  await p2.locator('.swipe', { hasText: 'Soup' }).getByRole('button', { name: 'More actions' }).click()
  await p2.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await p2.waitForTimeout(400)
  if (await p2.locator('.swipe', { hasText: 'Soup' }).count()) throw new Error('not deleted')
  r2.push('PASS desktop right click and more button')
} catch (e) { r2.push('FAIL desktop: ' + e.message.split('\n')[0]); await p2.screenshot({ path: '/tmp/shots/swipe-desktop-FAIL.png' }) }
console.log(r2.join('\n'))
await b2.close()
