// Food search: natural queries ("chicken raw macros", "100g cooked basmati rice"), generic reference foods,
// branded results re-ranked with irrelevant ones dropped, amount preset from the query, logging and favourites.
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results, shot } = await open({ width: 393, height: 852 })
const offQueries = []
const product = (code, name, brand, kcal, p, c, f) => ({ code, product_name: name, brands: brand, nutriments: { 'energy-kcal_100g': kcal, proteins_100g: p, carbohydrates_100g: c, fat_100g: f }, serving_size: '', countries_tags: ['en:united-kingdom'] })
await page.route(/openfoodfacts\.org\/cgi\/search\.pl/, route => {
  const q = new globalThis.URL(route.request().url()).searchParams.get('search_terms')
  offQueries.push(q)
  const products = /chicken/.test(q) ? [product('5000000000001', 'Chicken Stock Cubes', 'Oxo', 250, 10, 30, 10), product('5000000000002', 'British Chicken Breast Fillets', 'Tesco', 106, 24, 0, 1.1), product('5000000000003', 'Chicken & Mushroom Pie', 'Pukka', 250, 8, 22, 15)] : []
  route.fulfill({ contentType: 'application/json', body: JSON.stringify({ products }) })
})
await onboard(page)
const sheet = () => page.getByRole('dialog').last()
const search = async q => { await sheet().getByLabel('Search foods, brands or barcodes').fill(q) }
await step('generic foods appear instantly for "chicken raw macros"', async () => {
  await page.goto(URL + '#/food'); await page.waitForTimeout(500)
  await page.getByRole('button', { name: /Add food to Lunch/ }).click()
  await search('chicken raw macros')
  const gen = sheet().locator('.section-title', { hasText: /^Foods/ }).locator('xpath=following-sibling::div[1]')
  await gen.waitFor({ timeout: 3000 })
  const names = await gen.locator('.title').allInnerTexts()
  if (!names.length || !names.slice(0, 4).every(n => /chicken/i.test(n) && /raw/i.test(n))) throw new Error('top generic: ' + names.slice(0, 4).join(' | '))
  if (!(await gen.locator('.macros').first().innerText()).match(/P \d/)) throw new Error('no macros on row')
  await shot('generic-chicken')
})
await step('branded search drops filler and irrelevant products', async () => {
  await sheet().locator('.food-row').first().waitFor()
  await page.waitForTimeout(1600)
  if (!offQueries.some(q => q === 'chicken raw')) throw new Error('OFF queries: ' + JSON.stringify(offQueries))
  const branded = await sheet().locator('.list.fadein .title').allInnerTexts()
  if (branded[0] !== 'British Chicken Breast Fillets') throw new Error('branded: ' + branded.join(' | '))
  if (branded.some(n => /Stock|Pie/.test(n))) throw new Error('irrelevant kept: ' + branded.join(' | '))
})
await step('"100g cooked basmati rice" presets 100 g and logs it', async () => {
  await search('150g cooked basmati rice')
  const gen = sheet().locator('.section-title', { hasText: /^Foods/ }).locator('xpath=following-sibling::div[1]')
  await gen.waitFor()
  const first = gen.locator('.food-row').first()
  // results follow the typing a moment later (deferred while busy): wait for them to catch up
  await first.locator('.title', { hasText: /rice/i }).waitFor().catch(() => {})
  const name = await first.locator('.title').innerText()
  if (!/rice/i.test(name) || !/basmati/i.test(name)) throw new Error('top: ' + name)
  await first.click()
  const amount = await sheet().locator('input[inputmode=decimal], input[type=number]').first().inputValue()
  if (amount !== '150') throw new Error('amount ' + amount)
  await shot('rice-detail')
  await sheet().getByRole('button', { name: /^Add/ }).last().click()
  await page.getByText(/Added .*rice/i).first().waitFor()
})
await step('word order and typos: "yoghurt greek low fat", "brocoli"', async () => {
  for (const [q, re] of [['yoghurt greek low fat', /yog.*greek|greek.*yog/i], ['brocoli', /broccoli/i], ['semi skimmed milk', /milk.*semi/i]]) {
    await search(q)
    const gen = sheet().locator('.section-title', { hasText: /^Foods|Your foods/ }).first().locator('xpath=following-sibling::div[1]')
    await gen.waitFor()
    await gen.locator('.title').first().filter({ hasText: re }).waitFor().catch(() => {})
    const top = await gen.locator('.title').first().innerText()
    if (!re.test(top)) throw new Error(`${q} → ${top}`)
  }
})
await step('logged generic food is in Your foods next time, favourite kept', async () => {
  await search('basmati')
  const yours = sheet().locator('.section-title', { hasText: 'Your foods' })
  await yours.waitFor()
  await yours.locator('xpath=following-sibling::div[1]').locator('.food-row').first().click()
  await sheet().getByRole('button', { name: /favourite/i }).first().click()
  await sheet().getByRole('button', { name: /^Add/ }).last().click()
  await page.getByText(/Added .*rice/i).first().waitFor()
  await page.getByRole('radio', { name: 'Favourites' }).or(page.getByRole('button', { name: 'Favourites', exact: true })).first().click()
  await sheet().locator('.food-row .title', { hasText: /basmati/i }).first().waitFor()
})
await shot('end')
console.log(results.join('\n')); console.log('errors:', errs, 'off:', offQueries)
await browser.close()
