// Meal diary widget Log buttons: off by default, switched on and chosen per meal from Home's edit mode, open
// food search with that meal already chosen, log there, and the choice survives a reload. Simulated iPhone.
import { chromium } from '@playwright/test'
import { onboard, URL } from './lib.mjs'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London' })
const page = await ctx.newPage(); page.setDefaultTimeout(6000)
const errs = []; page.on('pageerror', e => errs.push(e.message))
await page.route(/openfoodfacts/, r => r.fulfill({ contentType: 'application/json', body: '{"products":[]}' }))
const cdp = await ctx.newCDPSession(page)
const results = []
const step = async (name, fn) => { try { await fn(); results.push('PASS ' + name) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: '/tmp/shots/meallog-FAIL-' + name.replace(/\W+/g, '_') + '.png' }) } }
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
await onboard(page)
await page.goto(URL + '#/'); await page.waitForTimeout(700)
const widget = () => page.locator('.dash [data-widget=mealdiary]').or(page.locator('[data-testid=mealdiary-log]')).first()

const editHome = async () => {
  const b = await page.locator('[data-widget=macros]').boundingBox()
  await touch('touchStart', b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(800); await touch('touchEnd'); await page.waitForTimeout(400)
}
await step('no Log buttons unless asked for', async () => {
  await editHome()
  await page.getByRole('button', { name: 'Add widget' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: /Meal diary/ }).first().tap()
  await page.waitForTimeout(300)
  if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap()
  await page.getByRole('button', { name: 'Done' }).tap()
  await page.getByText('Meal diary').first().waitFor()
  if (await page.getByRole('button', { name: /^Log food to/ }).count()) throw new Error('buttons shown by default')
})
await step('turn them on from Home edit mode and leave Snacks out', async () => {
  await editHome()
  await page.getByRole('button', { name: 'Log buttons on Meal diary' }).tap()
  await page.getByRole('dialog').getByText('Show Log buttons').tap()
  await page.getByRole('dialog').getByText('Snacks', { exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).tap()
  await page.getByRole('button', { name: 'Done' }).tap()
  await page.getByRole('button', { name: 'Log food to Breakfast' }).waitFor()
  if (await page.getByRole('button', { name: 'Log food to Snacks' }).count()) throw new Error('Snacks has a button')
  await page.waitForTimeout(600); await page.getByTestId('mealdiary-log').scrollIntoViewIfNeeded(); await page.getByTestId('mealdiary-log').screenshot({ path: '/tmp/shots/meallog-widget.png' })
})
await step('Log opens food search for that meal and logs to it', async () => {
  await page.getByRole('button', { name: 'Log food to Dinner' }).tap()
  await page.getByRole('dialog').getByRole('heading', { name: 'Add to Dinner' }).waitFor()
  await page.getByLabel('Search foods, brands or barcodes').fill('banana')
  await page.getByTestId('db-results').locator('.food-row').first().tap()
  await page.getByRole('dialog').getByRole('button', { name: /^Add/ }).last().tap()
  await page.getByText(/Added .*banana/i).first().waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap()
  await page.waitForTimeout(500)
  const dinner = await page.locator('.meal-row', { hasText: 'Dinner' }).innerText()
  if (!/1 item/.test(dinner)) throw new Error('dinner row: ' + dinner)
})
await step('the meal names still open the diary', async () => {
  await page.locator('.meal-open', { hasText: 'Lunch' }).tap()
  await page.waitForURL(/#\/food/)
  await page.goBack(); await page.waitForTimeout(500)
})
await step('the choice is kept after a reload', async () => {
  await page.reload(); await page.waitForTimeout(900)
  await page.getByRole('button', { name: 'Log food to Breakfast' }).waitFor()
  if (await page.getByRole('button', { name: 'Log food to Snacks' }).count()) throw new Error('Snacks came back')
})
await step('turning them off returns the plain widget', async () => {
  await editHome()
  await page.getByRole('button', { name: 'Log buttons on Meal diary' }).tap()
  await page.getByRole('dialog').getByText('Show Log buttons').tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).tap()
  await page.getByRole('button', { name: 'Done' }).tap()
  await page.waitForTimeout(400)
  if (await page.getByRole('button', { name: /^Log food to/ }).count()) throw new Error('buttons still shown')
  void widget
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
