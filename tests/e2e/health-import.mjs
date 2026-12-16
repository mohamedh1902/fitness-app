// Apple Health import in a real browser, including a large (113 MB XML, 528k records) synthetic export.
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results } = await open()
await onboard(page)
await step('large export streams, previews and imports', async () => {
  await page.goto(URL + '#/profile/data/import/apple-health'); await page.waitForTimeout(400)
  const t0 = Date.now()
  await page.getByTestId('import-file').setInputFiles('/tmp/imp/health-big.zip')
  await page.getByText("What's in the export").waitFor({ timeout: 120000 })
  console.log('parse ms', Date.now() - t0)
  await page.getByRole('button', { name: 'All' }).click()
  await page.getByText(/Steps and activity: 1100 days/).waitFor()
  await page.getByText(/2 sources/).waitFor()
  await page.screenshot({ path: '/tmp/scan/imp-health.png', fullPage: true })
  await page.getByRole('button', { name: /^Import \d+ records/ }).click()
  await page.getByText('Import complete').waitFor()
})
await step('undo', async () => {
  await page.goto(URL + '#/profile/data/import'); await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await page.getByRole('button', { name: 'Undo import' }).click()
  await page.waitForTimeout(800)
  const n = await page.evaluate(async () => { const r = indexedDB.open('fitness-app'); const db = await new Promise(res => { r.onsuccess = () => res(r.result) }); const c = s => new Promise(res => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => res(q.result) }); return [await c('activity'), await c('weights'), await c('imports')] })
  if (n.join() !== '0,1,0') throw new Error('left ' + n) // the 1 weight is the onboarding weigh-in
})
console.log(results.join('\n'), errs)
await browser.close()
