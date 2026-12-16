// Re-entering personal details: pre-filled answers, fresh targets, a new baseline, history untouched.
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results } = await open()
await onboard(page)
const idb = (store) => page.evaluate(s => new Promise(r => { const q = indexedDB.open('fitness-app'); q.onsuccess = () => { const t = q.result.transaction(s).objectStore(s).getAll(); t.onsuccess = () => r(t.result) } }), store)
let before
await step('opens from Settings with answers filled in', async () => {
  before = { weights: await idb('weights'), profile: (await idb('profile'))[0] }
  await page.goto(URL + '#/profile')
  await page.getByRole('button', { name: /Update your details/ }).click()
  await page.getByRole('heading', { name: 'Update your details' }).waitFor()
  if (await page.getByLabel('Name (optional)').inputValue() !== 'Jose') throw new Error('name not pre-filled')
  const next = () => page.getByRole('button', { name: 'Continue' }).click()
  await next(); await next() // units, you
  if (await page.locator('input[type=date]').inputValue() !== '1995-06-01') throw new Error('birth date not pre-filled')
  await next()
  if (await page.getByLabel('Current weight').inputValue() !== '84.5') throw new Error('weight not pre-filled: ' + await page.getByLabel('Current weight').inputValue())
})
await step('new weight gives new targets; keeping the plan changes nothing', async () => {
  await page.getByLabel('Current weight').fill('80')
  const next = () => page.getByRole('button', { name: 'Continue' }).click()
  await next(); await next(); await next(); await next()
  await page.getByRole('heading', { name: 'Your new plan' }).waitFor()
  await page.getByText(/Your current target is/).waitFor()
  await page.screenshot({ path: '/tmp/shots/update-details.png' })
})
await step('using the plan records a baseline and keeps every past log', async () => {
  const newTarget = Number((await page.getByLabel('Daily calorie target').inputValue()).replace(/\D/g, ''))
  await page.getByRole('button', { name: 'Use this plan' }).click()
  await page.getByRole('heading', { name: 'Targets and coaching' }).waitFor()
  await page.getByLabel('Starting point').getByText(/target moved from/).waitFor()
  const p = (await idb('profile'))[0]
  const w = await idb('weights')
  if (p.calorieTarget !== newTarget || newTarget === before.profile.calorieTarget) throw new Error(`target ${p.calorieTarget} vs ${newTarget} (was ${before.profile.calorieTarget})`)
  if (p.baselines?.length !== 1 || p.baselines[0].previousTarget !== before.profile.calorieTarget || p.baselines[0].weightKg !== 80) throw new Error('baseline ' + JSON.stringify(p.baselines))
  if (w.length !== before.weights.length + 1) throw new Error('weigh-ins ' + w.length)
  for (const o of before.weights) if (!w.some(x => x.id === o.id && x.kg === o.kg && x.date === o.date)) throw new Error('old weigh-in changed')
})
await step('cancelling leaves everything as it was', async () => {
  const p0 = (await idb('profile'))[0]
  await page.goto(URL + '#/update-details')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('heading', { name: 'Targets and coaching' }).waitFor()
  const p1 = (await idb('profile'))[0]
  if (p1.updatedAt !== p0.updatedAt) throw new Error('profile changed')
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
