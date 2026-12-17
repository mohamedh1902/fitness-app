// Automatic Apple Health sync against the simulated Supabase server: turn it on, the "Shortcut" posts data
// with only the sync key, the app picks it up on sync, newer data wins, manual entries win, the inbox is
// cleared, and turning it off stops the key. The real iPhone automation can't be run here.
import { chromium } from '@playwright/test'
import { mockSupabase, MOCK_URL } from './mock-supabase.mjs'
const URL = process.env.APP_URL ?? 'http://localhost:4174/'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London' })
const page = await ctx.newPage(); page.setDefaultTimeout(6000)
const errs = []; page.on('pageerror', e => errs.push(e.message))
const server = mockSupabase(page, { confirmEmail: false })
const results = []
const step = async (name, fn) => { try { await fn(); results.push('PASS ' + name) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: '/tmp/shots-auth/auto-FAIL-' + name.replace(/\W+/g, '_') + '.png' }) } }
const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }).catch(() => null)
let key = ''
const shortcutPost = (k, lines, at) => page.evaluate(async ([u, k, lines, at]) => {
  const r = await fetch(u + '/rest/v1/rpc/ingest_health', { method: 'POST', headers: { apikey: 'sb_publishable_test_key_for_e2e_only', 'Content-Type': 'application/json' }, body: JSON.stringify({ key: k, lines, at_override: at }) })
  return r.status
}, [MOCK_URL, k, lines, at])
const stepsToday = () => page.evaluate(async () => {
  const db = await new Promise(r => { const o = indexedDB.open('fitness-app'); o.onsuccess = () => r(o.result) })
  return new Promise(r => { const g = db.transaction('activity').objectStore('activity').getAll(); g.onsuccess = () => r(g.result) })
})
const checkNow = async () => { await page.getByRole('button', { name: 'Check now' }).click(); await page.waitForTimeout(1200) }

await page.goto(URL)
await page.getByRole('tab', { name: 'Create account' }).click()
await page.getByLabel('Email').fill('auto@example.com')
await page.getByLabel('Password', { exact: true }).fill('Squats4ever'); await page.getByLabel('Confirm password').fill('Squats4ever')
await page.getByRole('button', { name: 'Create account', exact: true }).click()
await page.getByLabel('What should we call you? (optional)').waitFor()
const next = () => page.locator('button.btn.primary.block').first().click()
await next(); await next()
await page.getByRole('button', { name: 'Male', exact: true }).click()
await page.locator('input[type=date]').fill('1995-06-01')
await page.getByLabel(/Height/).first().fill('178')
await next(); await page.getByLabel('Current weight').fill('84.5')
await next(); await next(); await page.getByRole('button', { name: /lose/i }).first().click(); await next(); await next()
await page.getByRole('button', { name: 'Start' }).click()
await page.getByText(/Good (morning|afternoon|evening)/).waitFor()
const d = await page.evaluate(() => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` })

await step('turn on automatic sync shows a key and the setup', async () => {
  await page.goto(URL + '#/profile/data/import/shortcut')
  await page.getByRole('button', { name: 'Turn on automatic sync' }).click()
  key = (await page.getByTestId('auto-health').locator('code').first().innerText()).trim()
  if (!/^[0-9a-f]{48}$/.test(key)) throw new Error('key ' + key)
  if (!server.state.keys.size) throw new Error('no key on server')
  if ([...server.state.keys.values()][0].hash === key) throw new Error('key stored in plain text')
  await page.reload(); await page.getByText('Set it up on your iPhone').waitFor()
})
await step('a wrong key is refused', async () => {
  if (await shortcutPost('0'.repeat(48), `steps|${d}|100`) !== 400) throw new Error('accepted')
})
await step('data sent by the Shortcut arrives on sync, with its source', async () => {
  if (await shortcutPost(key, `steps|${d}T08:00:00Z|6543\nsteps|2026-12-14T00:00:00Z|9000`, Date.now() - 60_000) !== 200) throw new Error('post failed')
  await checkNow()
  const rows = await stepsToday()
  const t = rows.find(r => r.date === d)
  if (t?.steps !== 6543 || t.source !== 'apple-health') throw new Error(JSON.stringify(rows))
  if (server.records.some(r => r.tbl === 'healthInbox')) throw new Error('inbox not cleared')
  await page.goto(URL + '#/'); await page.waitForTimeout(500)
  await page.getByRole('button', { name: "Edit today's activity" }).click()
  await page.getByTestId('steps-source').waitFor()
  await page.keyboard.press('Escape')
})
await step('an older reading never replaces a newer one; a newer one does', async () => {
  await shortcutPost(key, `steps|${d}T08:00:00Z|3000`, Date.now() - 3600_000)
  await shortcutPost(key, `steps|${d}T08:00:00Z|7100`, Date.now())
  await page.goto(URL + '#/profile/data/import/shortcut'); await checkNow()
  const t = (await stepsToday()).find(r => r.date === d)
  if (t?.steps !== 7100) throw new Error('steps ' + t?.steps + ' ' + t?.updatedAt)
})
await step('your own entry wins over automatic sync', async () => {
  await page.goto(URL + '#/'); await page.waitForTimeout(400)
  await page.getByRole('button', { name: "Edit today's activity" }).click()
  await page.getByTestId('steps-source').waitFor(); await page.waitForTimeout(300) // let the sheet load today's row before typing
  await page.getByLabel('Steps', { exact: true }).fill('9999'); await page.getByRole('button', { name: 'Save', exact: true }).click()
  await shortcutPost(key, `steps|${d}T08:00:00Z|8000`, Date.now() + 1000)
  await page.goto(URL + '#/profile/data/import/shortcut'); await checkNow()
  const t = (await stepsToday()).find(r => r.date === d)
  if (t?.steps !== 9999 || t.source !== 'manual') throw new Error(JSON.stringify(t))
})
await step('turning it off stops the key', async () => {
  await page.getByRole('button', { name: 'Turn off' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click()
  await page.waitForTimeout(500)
  if (await shortcutPost(key, `steps|${d}|1`) !== 400) throw new Error('old key still works')
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
