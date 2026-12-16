// The expanded food database on an iPhone-sized touch screen: generic + UK branded results, loading in the
// background, "Show more" appending without jumping, the last result reachable, offline barcodes, logging.
import { chromium } from '@playwright/test'
import { onboard, URL } from './lib.mjs'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London' })
const page = await ctx.newPage()
page.setDefaultTimeout(8000)
const errs = [], results = []
page.on('pageerror', e => errs.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error' && !/openfoodfacts|ERR_|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()) })
let n = 0
const shot = async name => { await page.waitForTimeout(250); await page.screenshot({ path: `/tmp/shots/fooddb-${String(++n).padStart(2, '0')}-${name}.png` }) }
const step = async (name, fn) => { try { await fn(); results.push(`PASS ${name}`) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await shot('FAIL') } }
// Open Food Facts online search returns nothing and barcode lookups fail (as if offline): only the bundled data answers
let offline = false
await page.route(/openfoodfacts\.org/, route => (offline ? route.abort('internetdisconnected') : route.fulfill({ contentType: 'application/json', body: JSON.stringify({ products: [], status: 0 }) })))
await onboard(page)
const sheet = () => page.getByRole('dialog').last()
const search = q => sheet().getByLabel('Search foods, brands or barcodes').fill(q)
const rows = () => sheet().getByTestId('db-results').locator('.food-row')
const timings = {}

await step('chicken breast: generic forms and UK supermarket products, many results', async () => {
  await page.goto(URL + '#/food'); await page.waitForTimeout(400)
  await page.getByRole('button', { name: /Add food to Lunch/ }).click()
  let t = Date.now()
  await search('chicken breast')
  await rows().first().waitFor()
  timings.firstResults = Date.now() - t
  t = Date.now()
  await sheet().getByText('Adding UK branded products…').waitFor({ state: 'detached', timeout: 30000 })
  timings.brandedReady = Date.now() - t
  const count = await sheet().locator('.section-title', { hasText: /^Foods/ }).locator('.num').innerText()
  if (+count.replace(/\D/g, '') < 1000) throw new Error('count ' + count)
  if (await rows().count() !== 25) throw new Error('first page ' + await rows().count())
  const text = (await rows().allInnerTexts()).join('\n')
  for (const re of [/raw/i, /roast|baked/i, /grill|broil/i, /Tesco|Sainsbury|Aldi|Asda|Co-op|Morrisons|Lidl|Waitrose/]) if (!re.test(text)) throw new Error('missing ' + re)
  await shot('chicken-breast')
})
await step('Show more appends 25 at a time without jumping back to the top', async () => {
  const body = sheet().locator('.sheetbody')
  for (let i = 1; i <= 3; i++) {
    const more = sheet().getByRole('button', { name: /Show more results/ })
    await more.scrollIntoViewIfNeeded()
    const before = await body.evaluate(e => e.scrollTop)
    const firstName = await rows().first().locator('.title').innerText()
    await more.tap()
    await page.waitForFunction(k => document.querySelectorAll('[data-testid=db-results] .food-row').length >= k, 25 + 25 * i)
    const after = await body.evaluate(e => e.scrollTop)
    if (before < 50 || Math.abs(after - before) > 40) throw new Error(`scroll ${before} -> ${after}`)
    if (await rows().first().locator('.title').innerText() !== firstName) throw new Error('list order changed')
  }
  if (await rows().count() !== 100) throw new Error('rows ' + await rows().count())
  await shot('after-show-more')
})
await step('the last result can be scrolled into view and tapped (not cut off)', async () => {
  const body = sheet().locator('.sheetbody')
  await body.evaluate(e => { e.scrollTop = e.scrollHeight })
  await page.waitForTimeout(300)
  const last = rows().last()
  const box = await last.boundingBox()
  const vh = page.viewportSize().height
  if (!box || box.y + box.height > vh || box.y < 0) throw new Error('last row box ' + JSON.stringify(box))
  await shot('scrolled-to-end')
  await last.click()
  await sheet().getByRole('button', { name: /^Add/ }).last().waitFor()
  await sheet().getByRole('button', { name: /back|close/i }).first().click()
  await rows().first().waitFor()
})
await step('a branded product opens with its source and serving, and logs', async () => {
  await page.goto(URL + '#/food'); await page.reload(); await page.waitForTimeout(600)
  await page.getByRole('button', { name: /Add food to Lunch/ }).click()
  await search('heinz baked beans')
  await rows().first().waitFor()
  const first = rows().filter({ hasText: /Heinz/i }).first()
  await first.waitFor()
  const meta = await first.locator('.meta').innerText()
  if (!/Open Food Facts/.test(meta)) throw new Error('meta ' + meta)
  await first.click()
  await shot('beans-detail')
  await sheet().getByRole('button', { name: /^Add/ }).last().click()
  await page.getByText(/Added .*bean/i).first().waitFor()
})
await step('generic US foods say so; CoFID foods are UK', async () => {
  await sheet().getByRole('button', { name: /close/i }).first().click()
  await page.getByRole('button', { name: /Add food to Dinner/ }).click()
  await sheet().getByText('Adding UK branded products…').waitFor({ state: 'detached', timeout: 30000 })
  await search('chicken breast grilled')
  await rows().first().waitFor()
  const metas = (await rows().locator('.meta').allInnerTexts()).join('\n')
  if (!/USDA (FNDDS|SR Legacy|Foundation) \(US\)/.test(metas)) throw new Error('no US source label: ' + metas.slice(0, 200))
})
await step('typing stays responsive on a broad prefix', async () => {
  const t = Date.now()
  for (const q of ['c', 'ch', 'chi', 'chic', 'chick', 'chicke', 'chicken']) await search(q)
  await rows().first().waitFor()
  timings.typing7 = Date.now() - t
})
await step('barcode of a bundled UK product works with no internet', async () => {
  offline = true
  await search('5000157024671')
  await sheet().getByRole('button', { name: /Search products for/ }).click().catch(() => {})
  await sheet().getByTestId('remote-results').locator('.food-row').first().waitFor({ timeout: 30000 })
  const name = await sheet().getByTestId('remote-results').locator('.title').first().innerText()
  if (!/bean/i.test(name)) throw new Error('barcode → ' + name)
  await shot('offline-barcode')
})
console.log(results.join('\n')); console.log('timings ms', timings); console.log('errors:', errs)
await browser.close()
