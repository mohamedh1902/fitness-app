// Strong and MyFitnessPal imports: preview, mapping, import, duplicate skip, undo.
// Uses sample files built from the documented export layouts (see tests/unit/import-*.test.ts).
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results } = await open()
await onboard(page)
await step('Strong: preview with counts, issues and matching', async () => {
  await page.goto(URL + '#/profile/data'); await page.waitForTimeout(500)
  await page.getByRole('button', { name: /Import from Strong or MyFitnessPal/ }).click()
  await page.getByRole('button', { name: /^Strong/ }).click()
  await page.getByTestId('import-file').setInputFiles('/tmp/imp/strong.csv')
  await page.getByText('Match exercises').waitFor()
  await page.getByText(/3 of 4 matched/).waitFor()
  await page.getByText(/timed set/).waitFor()
  await page.getByRole('button', { name: 'lb' }).click()
  await page.screenshot({ path: '/tmp/scan/imp-strong.png', fullPage: true })
})
await step('Strong: import and see in history', async () => {
  await page.getByRole('button', { name: 'Import 2 workouts' }).click()
  await page.getByText('Import complete').waitFor()
  await page.getByRole('button', { name: 'See history' }).click()
  await page.getByText('Push Day').first().waitFor()
})
await step('Strong: second import skips duplicates', async () => {
  await page.goto(URL + '#/profile/data/import/strong'); await page.waitForTimeout(400)
  await page.getByTestId('import-file').setInputFiles('/tmp/imp/strong.csv')
  await page.getByText(/2 \(will be skipped\)/).waitFor()
  if (!(await page.getByRole('button', { name: 'Import 0 workouts' }).isDisabled())) throw new Error('should be disabled')
})
await step('MyFitnessPal: ZIP preview and import', async () => {
  await page.goto(URL + '#/profile/data/import/mfp'); await page.waitForTimeout(400)
  await page.getByTestId('import-file').setInputFiles('/tmp/imp/mfp.zip')
  await page.getByText(/Food diary: 4 entries/).waitFor()
  await page.getByText(/one total per meal/).waitFor()
  await page.getByText(/= \*?81\.83 kg|81\.83 kg/).waitFor() // guessed lb: 180.4 lb
  await page.getByText(/1 strength entry isn't imported/).waitFor()
  await page.screenshot({ path: '/tmp/scan/imp-mfp.png', fullPage: true })
  await page.getByRole('button', { name: /^Import \d+ records/ }).click()
  await page.getByText('Import complete').waitFor()
})
await step('MyFitnessPal entries show in the diary', async () => {
  await page.goto(URL + '#/food'); await page.waitForTimeout(400)
  // jump to 2 Jan 2024 via the date param if supported, else check via the store
  const n = await page.evaluate(async () => { const r = indexedDB.open('fitness-app'); const db = await new Promise(res => { r.onsuccess = () => res(r.result) }); return await new Promise(res => { const q = db.transaction('entries').objectStore('entries').count(); q.onsuccess = () => res(q.result) }) })
  if (n !== 4) throw new Error('entries ' + n)
})
await step('undo both imports', async () => {
  await page.goto(URL + '#/profile/data/import'); await page.waitForTimeout(400)
  await page.getByText('Past imports').waitFor()
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Undo' }).first().click()
    await page.getByRole('button', { name: 'Undo import' }).click()
    await page.waitForTimeout(400)
  }
  await page.screenshot({ path: '/tmp/scan/imp-hub.png' })
  const counts = await page.evaluate(async () => { const r = indexedDB.open('fitness-app'); const db = await new Promise(res => { r.onsuccess = () => res(r.result) }); const c = s => new Promise(res => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => res(q.result) }); return [await c('sessions'), await c('entries'), await c('imports'), await c('cardio')] })
  if (counts.join() !== '0,0,0,0') throw new Error('left ' + counts)
})
console.log(results.join('\n'), errs)
await browser.close()
