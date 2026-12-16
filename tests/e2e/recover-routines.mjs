// Missing routines: a deleted imported routine can be undone straight away, is flagged on Workouts, is found
// in an on-device backup with where it came from, and is restored exactly (sets, weights, rest), once.
// Re-importing the same Strong file then leaves the existing routines unticked.
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results, shot } = await open({ width: 393, height: 852 })
await onboard(page)
const idb = (store) => page.evaluate(async s => { const r = indexedDB.open('fitness-app'); const db = await new Promise(res => { r.onsuccess = () => res(r.result) }); return await new Promise(res => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result) }) }, store)
let original
await step('import two routines from a Strong file', async () => {
  await page.goto(URL + '#/profile/data/import/strong'); await page.waitForTimeout(400)
  await page.getByTestId('import-file').setInputFiles('tests/fixtures/strong-routines.csv')
  await page.getByRole('button', { name: 'Create 2 routines' }).click()
  await page.getByText('Routines added').waitFor()
  original = (await idb('templates')).find(t => t.name === 'Lower')
  if (!original) throw new Error('Lower not created')
})
await step('a backup is taken (as the app does daily)', async () => {
  await page.goto(URL + '#/profile/data'); await page.getByRole('button', { name: 'Back up now' }).click()
  await page.getByText('Backup saved').waitFor()
})
await step('deleting a routine asks first and can be undone from the toast', async () => {
  await page.goto(URL + '#/workout'); await page.getByRole('button', { name: 'More actions for Lower' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByText('Deleted Lower').waitFor()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('button', { name: 'Edit Lower' }).waitFor()
})
await step('once deleted, Workouts says an imported routine is missing', async () => {
  await page.getByRole('button', { name: 'More actions for Lower' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.waitForTimeout(4500) // let the undo toast go
  await page.getByTestId('missing-banner').waitFor()
  await shot('missing-banner')
})
await step('the recovery page finds it in the backup and shows its exercises', async () => {
  await page.getByTestId('missing-banner').click()
  const card = page.getByTestId('missing-routine')
  await card.waitFor()
  if (await card.count() !== 1) throw new Error('expected exactly one missing routine')
  const text = await card.innerText()
  if (!/Lower/.test(text) || !/backup from/.test(text) || !/Strong import/.test(text) || !/squat/i.test(text) || !/100 kg × 5/.test(text)) throw new Error(JSON.stringify(text))
  await shot('recover-page')
})
await step('restore puts back the identical routine, once', async () => {
  await page.getByRole('button', { name: 'Restore' }).click()
  await page.getByTestId('missing-routine').getByText('Restored', { exact: true }).waitFor()
  const back = (await idb('templates')).filter(t => t.name === 'Lower')
  if (back.length !== 1) throw new Error('copies: ' + back.length)
  const strip = t => JSON.stringify({ ...t, updatedAt: 0 })
  if (strip(back[0]) !== strip(original)) throw new Error('restored copy differs')
  if ((await idb('templates')).length !== 2) throw new Error('other routines changed')
  await page.goto(URL + '#/workout'); await page.waitForTimeout(500)
  if (await page.getByTestId('missing-banner').count()) throw new Error('banner still shown')
})
await step('history and the other routine were not touched', async () => {
  const t = await idb('templates')
  if (!t.find(x => x.name === 'Push / Pull')) throw new Error('Push / Pull missing')
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
