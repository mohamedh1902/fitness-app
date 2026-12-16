// Customising Home in place on an iPhone-sized touch screen: press and hold to start, drag a widget by its
// grip to a new place, hide and restore from the tray, resize, change a display, save and apply a named
// layout, reset, and everything survives a reload. Simulated touch (CDP), not a real device.
import { chromium } from '@playwright/test'
import { onboard, URL } from './lib.mjs'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London' })
const page = await ctx.newPage(); page.setDefaultTimeout(6000)
const errs = []; page.on('pageerror', e => errs.push(e.message))
const cdp = await ctx.newCDPSession(page)
const results = []
const step = async (name, fn) => { try { await fn(); results.push('PASS ' + name) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: '/tmp/shots/home-FAIL-' + name.replace(/\W+/g, '_') + '.png' }) } }
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
const ids = () => page.locator('.dash .dcell[data-widget]').evaluateAll(xs => xs.map(x => x.dataset.widget))
const centre = async loc => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
await onboard(page)
await page.goto(URL + '#/'); await page.waitForTimeout(700)

await step('press and hold a widget starts editing, without opening it', async () => {
  const [x, y] = await centre(page.locator('[data-widget=macros]'))
  await touch('touchStart', x, y); await page.waitForTimeout(800); await touch('touchEnd'); await page.waitForTimeout(400)
  await page.getByRole('toolbar', { name: 'Dashboard editing' }).waitFor()
  if (await page.getByRole('dialog').count()) throw new Error('a sheet opened')
  if (!(await page.locator('.dash.editing [data-widget=water] .wgrip').isVisible())) throw new Error('no grip')
})
await step('drag a widget by its grip to a new place', async () => {
  const before = await ids()
  await page.evaluate(() => scrollTo(0, 250)); await page.waitForTimeout(300)
  const [x0, y0] = await centre(page.locator('[data-widget=water] .wgrip'))
  const [tx, ty] = await centre(page.locator('[data-widget=nutrition]'))
  await touch('touchStart', x0, y0)
  const steps = 24
  for (let i = 1; i <= steps; i++) { await touch('touchMove', x0 + ((tx - x0) * i) / steps, y0 + ((ty - y0) * i) / steps); await page.waitForTimeout(16) }
  await page.waitForTimeout(150); await touch('touchEnd'); await page.waitForTimeout(500)
  const after = await ids()
  if (after.indexOf('water') >= before.indexOf('water') || after.indexOf('water') > after.indexOf('nutrition')) throw new Error(`not moved: ${after.join()}`)
})
await step('a vertical scroll elsewhere on a widget still scrolls the page', async () => {
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200)
  const [x, y] = await centre(page.locator('[data-widget=nutrition] .wbody'))
  await touch('touchStart', x + 120, y + 30)
  for (let d = 15; d <= 300; d += 15) await touch('touchMove', x + 120, y + 30 - d)
  await touch('touchEnd'); await page.waitForTimeout(300)
  if ((await page.evaluate(() => scrollY)) < 100) throw new Error('page did not scroll')
})
await step('hide to the tray and restore', async () => {
  await page.getByRole('button', { name: 'Hide Water' }).tap()
  await page.getByRole('region', { name: 'Hidden widgets' }).getByRole('button', { name: 'Show Water' }).waitFor()
  if ((await ids()).includes('water')) throw new Error('still on grid')
  await page.getByRole('button', { name: 'Show Water' }).tap()
  await page.locator('.dash [data-widget=water]').waitFor()
})
await step('resize and change display', async () => {
  const was = await page.locator('[data-widget=weight]').getAttribute('data-size')
  await page.getByRole('button', { name: /^Size of Weight/ }).tap()
  await page.waitForTimeout(200)
  const now = await page.locator('[data-widget=weight]').getAttribute('data-size')
  if (now === was) throw new Error('size unchanged: ' + now)
  await page.getByRole('button', { name: 'Add another widget' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Add Protein', exact: true }).tap()
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  const sel = page.getByLabel('Display of Protein')
  const opts = await sel.locator('option').allTextContents()
  await sel.selectOption({ label: opts[1] })
  await page.waitForTimeout(300)
})
await step('save a named layout, change things, apply it back', async () => {
  const saved = await ids()
  await page.getByRole('button', { name: 'Layouts' }).tap()
  await page.getByRole('button', { name: 'Save current layout' }).tap()
  await page.getByLabel('Layout name').fill('Training day')
  await page.getByRole('button', { name: 'Save', exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: /Workout/ }).first().tap() // a ready-made layout
  await page.waitForTimeout(500)
  if ((await ids()).join() === saved.join()) throw new Error('preset did not change layout')
  await page.getByRole('button', { name: 'Layouts' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: /^Training day/ }).tap()
  await page.waitForTimeout(500)
  if ((await ids()).join() !== saved.join()) throw new Error(`not restored: ${(await ids()).join()}`)
})
await step('changes survive a reload', async () => {
  const before = await ids()
  await page.reload(); await page.waitForTimeout(800)
  const after = await page.locator('.dash .dcell[data-widget]').evaluateAll(xs => xs.map(x => x.dataset.widget))
  if (after.join() !== before.join()) throw new Error(`${before.join()} vs ${after.join()}`)
})
await step('reset to default', async () => {
  await page.getByRole('button', { name: 'Edit dashboard' }).tap()
  await page.getByRole('button', { name: 'Layouts' }).tap()
  await page.getByRole('button', { name: 'Reset to default layout' }).tap()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Done' }).tap()
  const xs = await page.locator('.dash .dcell[data-widget]').evaluateAll(xs => xs.map(x => x.dataset.widget))
  if (xs.join() !== 'summary,nutrition,macros,water,weight,workout,activity,wellness') throw new Error(xs.join())
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
