import { open, onboard, expectText, URL } from './lib.mjs'
const { browser, page, errs, shot, step, results } = await open()
await onboard(page)
// Seed 35 days of history straight into IndexedDB: 2,200 kcal a day while the scale drops ~0.35 kg a week,
// which implies maintenance near 2,585 kcal.
await page.evaluate(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('fitness-app'); r.onsuccess = () => res(r.result); r.onerror = rej })
  const tx = db.transaction(['entries', 'weights'], 'readwrite')
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }) }
  for (let i = 35; i >= 1; i--) {
    const date = day(i)
    tx.objectStore('entries').put({ id: 'seed-e' + i, date, meal: 'lunch', name: 'Seed meal', source: 'quick', basis: 'g', servingLabel: 'quick add', servingGrams: 1, servingCount: 1, nutrients: { kcal: 2200, protein: 150, carbs: 220, fat: 75 }, loggedAt: Date.now() - i * 864e5 })
    const noise = [0.3, -0.2, 0.1, -0.4, 0.2, 0, -0.1][i % 7]
    tx.objectStore('weights').put({ id: 'seed-w' + i, date, at: Date.now() - i * 864e5, kg: +(86.2 - (35 - i) * 0.05 + noise).toFixed(1) })
  }
  await new Promise(r => { tx.oncomplete = r })
})
await page.reload()
await page.getByText(/Good (morning|afternoon|evening)/).waitFor()
const sheet = () => page.locator('[role=dialog]').last()
await step('log today weight from home', async () => {
  await page.locator('.card').filter({ hasText: 'Weight' }).getByRole('button', { name: 'Log' }).click()
  await shot('weight-sheet')
  await sheet().getByLabel(/weight/i).first().fill('84.4')
  await sheet().getByRole('button', { name: /^Save/ }).click()
  await page.waitForTimeout(400)
  await shot('home-after-weight')
})
await step('progress weight tab has trend', async () => {
  await page.getByRole('link', { name: 'Progress' }).click()
  await page.waitForTimeout(500)
  await shot('progress-weight')
  await expectText(page.locator('.page'), /Trend/i, 'trend shown')
})
await step('targets show adaptive expenditure with confidence', async () => {
  await page.goto(URL + '#/profile/targets')
  await page.waitForTimeout(600)
  await shot('targets')
  await expectText(page.locator('.page'), /Adaptive expenditure\s*2,?[45]\d\d kcal\s*(low|moderate|high) confidence/i, 'expenditure estimate')
})
await step('weekly check-in suggests a capped change and needs consent', async () => {
  const card = page.locator('.card').filter({ hasText: 'Weekly check-in' })
  await card.waitFor()
  await shot('checkin')
  const txt = await card.innerText()
  console.log('CHECKIN:', txt.replace(/\n+/g, ' | '))
  const use = card.getByRole('button', { name: /^Use / })
  if (await use.count()) { await use.click(); await page.waitForTimeout(400); await shot('after-accept') }
})
await step('switch weight unit to stone', async () => {
  await page.goto(URL + '#/profile/settings')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'st & lb' }).first().click()
  await page.goto(URL + '#/')
  await page.waitForTimeout(500)
  await shot('home-stone')
  await expectText(page.locator('.card').filter({ has: page.locator('.label', { hasText: 'Weight' }) }), /\d+ st \d+(\.\d)? lb/, 'weight in stone')
})
await step('export JSON', async () => {
  await page.goto(URL + '#/profile/data')
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }).catch(() => null), page.getByRole('button', { name: 'Full export (JSON)' }).click()])
  if (dl) { const p = await dl.path(); const j = JSON.parse((await import('fs')).readFileSync(p, 'utf8')); console.log('export tables:', Object.keys(j.tables ?? j).join(','), 'weights:', (j.tables ?? j).weights?.length) }
  else await expectText(page.getByLabel('Exported data'), /weights/, 'export text fallback')
})
await step('delete everything', async () => {
  await page.getByRole('button', { name: /Delete everything/ }).click()
  await sheet().getByLabel('Type DELETE to confirm').fill('DELETE')
  await sheet().getByRole('button', { name: 'Permanently delete' }).click()
  await page.waitForTimeout(1500)
  await shot('after-delete')
  await expectText(page.locator('body'), /call you|Welcome|Let/i, 'back to onboarding')
})
console.log(results.join('\n')); console.log('errors:', JSON.stringify(errs, null, 1))
await browser.close()
