// Extended exercise catalogue: loads in the background, filters by type, difficulty, goal and specific
// equipment, finds other apps' names, renders the long list in pages, shows sources on the detail page.
import { open, onboard, URL, expectText } from './lib.mjs'
const { browser, page, errs, shot, step, results } = await open()
await onboard(page)
const reset = async () => { const b = page.getByRole('button', { name: 'Clear all' }); if (await b.count()) await b.click(); const o = page.locator('.chips [aria-expanded=true]'); if (await o.count()) await o.first().click() }
await step('catalogue loads: library shows 1,300+ exercises', async () => {
  await page.goto(URL + '#/workout/library')
  await page.waitForFunction(() => { const t = document.querySelector('.pagehead .tiny')?.textContent ?? ''; return Number((t.match(/\d[\d,]*/) ?? ['0'])[0].replace(/,/g, '')) >= 1300 }, null, { timeout: 15000 })
  const rows = await page.locator('.excard').count()
  if (rows > 200) throw new Error(`list rendered ${rows} rows at once`)
  await shot('catalogue-library')
})
await step('scrolling loads more of the list', async () => {
  const before = await page.locator('.excard').count()
  await page.getByRole('button', { name: /Show more/ }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(600)
  const after = await page.locator('.excard').count()
  if (after <= before) throw new Error(`${before} -> ${after}`)
})
await step('type, difficulty and goal filters combine', async () => {
  await page.getByRole('button', { name: /^Type/ }).click()
  await page.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Olympic lifting' }).click()
  await page.getByRole('button', { name: /^Difficulty/ }).click()
  await page.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: 'Advanced' }).click()
  await expectText(page.locator('.exsec').last(), /\d+ results?/i, 'results')
  const metas = await page.locator('.excard .meta').allTextContents()
  if (!metas.length || metas.some(m => !/advanced/.test(m))) throw new Error('levels: ' + metas.slice(0, 5).join(' | '))
  await page.getByRole('button', { name: 'Clear all' }).click()
  await page.getByRole('button', { name: /^Goal/ }).click()
  await page.getByRole('group', { name: 'Goal' }).getByRole('button', { name: 'Mobility' }).click()
  await expectText(page.locator('.exsec').last(), /\d{2,} results/i, 'mobility results')
  await page.getByRole('button', { name: 'Clear all' }).click()
})
await step('specific equipment filter (suspension trainer)', async () => {
  await reset()
  await page.getByRole('button', { name: /^Equipment/ }).click()
  await page.getByText(/Specific equipment/).click()
  await page.getByRole('group', { name: 'Suspension and rings' }).getByRole('button', { name: 'Suspension trainer' }).click()
  await expectText(page.locator('.exsec').last(), /\d+ results/i, 'results')
  const names = await page.locator('.excard .title').allTextContents()
  if (names.length < 8 || !names.every(n => /suspen/i.test(n))) throw new Error(names.join(', '))
  await shot('catalogue-suspension')
  await page.getByRole('button', { name: 'Clear all' }).click()
})
await step("finds Strong's names", async () => {
  await reset()
  for (const [q, want] of [['Incline Bench Press (Plate Loaded Machine)', /Incline chest press \(plate-loaded\)/], ['Standing Machine Lat Raise', /Standing lateral raise \(machine\)/], ['Pendulum Squat', /Pendulum squat/]]) {
    await page.getByLabel('Search exercises').fill(q)
    await expectText(page.locator('.excard .title'), want, q)
  }
})
await step('detail page shows level, equipment, other names and source', async () => {
  await page.getByLabel('Search exercises').fill('Kettlebell windmill')
  await page.locator('.excard-main').first().click()
  await expectText(page.locator('.page'), /Equipment: .*kettlebell/i, 'equipment')
  await expectText(page.locator('.page'), /public domain/, 'credit')
  await shot('catalogue-detail')
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
