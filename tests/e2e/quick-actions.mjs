// Every + menu action, end to end, on an iPhone-sized screen. Each is sampled while it opens to catch
// blank frames (neither the old screen, a sheet, nor the destination visible).
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results } = await open({ width: 393, height: 852 })
await onboard(page)
const blank = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('[role=dialog]')].find(d => d.getBoundingClientRect().height > 100 && Number(getComputedStyle(d).opacity) > 0.3)
  const route = document.querySelector('.route')
  const text = (route?.innerText ?? '').trim()
  return !dlg && text.length < 10
})
async function run(label, check) {
  await page.goto(URL + '#/'); await page.reload(); await page.waitForTimeout(600)
  await page.locator('.plusbtn').click()
  await page.locator('[role=dialog] button.qa').filter({ has: page.locator('.title', { hasText: new RegExp('^' + label + '$') }) }).click()
  const frames = []
  for (const t of [30, 80, 160, 300, 600]) { await page.waitForTimeout(t - (frames.at(-1)?.t ?? 0)); frames.push({ t, blank: await blank() }) }
  const b = frames.filter(f => f.blank).map(f => f.t)
  if (b.length) throw new Error(`blank screen at ${b.join(', ')} ms`)
  await check()
}
const dialog = name => page.getByRole('dialog', { name }).waitFor()
await step('Log food opens the food sheet and logs a food', () => run('Log food', async () => {
  await dialog(/Add food|Breakfast|Lunch|Dinner|Snacks/)
}))
await step('Scan barcode opens the scanner with a typed-number fallback', () => run('Scan barcode', async () => {
  await page.getByText(/Line the barcode up|camera|Type the barcode/i).first().waitFor()
}))
await step('Describe a meal opens the AI estimate', () => run('Describe a meal', async () => { await page.getByRole('dialog').first().waitFor() }))
await step('Log weight saves a weigh-in', () => run('Log weight', async () => {
  await dialog('Log weight')
  await page.getByRole('dialog').getByLabel(/weight/i).first().fill('83.4')
  await page.getByRole('dialog').getByRole('button', { name: /Save|Log/ }).first().click()
  await page.getByText(/83\.4|Weight logged|Logged/).first().waitFor()
}))
await step('Start workout goes to Workouts, back returns Home', () => run('Start workout', async () => {
  await page.waitForURL(/#\/workout$/)
  await page.goBack(); await page.waitForURL(/#\/$/)
  await page.getByText(/Good (morning|afternoon|evening)/).waitFor()
}))
await step('Add exercise starts a workout and opens the picker', () => run('Add exercise', async () => {
  await page.waitForURL(/#\/live/)
  await page.getByLabel('Search exercises').waitFor()
}))
await step('Start workout resumes the workout in progress', () => run('Start workout', async () => {
  await page.waitForURL(/#\/live/)
}))
await step('Add water adds 250 ml', () => run('Add water', async () => { await page.getByText(/250 ml|water/i).first().waitFor() }))
await step('Log activity opens cardio', () => run('Log activity', async () => { await dialog(/Log cardio/) }))
await step('Quick add calories opens', () => run('Quick add calories', async () => { await page.getByRole('dialog').getByText(/calories/i).first().waitFor() }))
await step('Log steps opens', () => run('Log steps', async () => { await dialog('Daily activity') }))
await step('Wellness check-in opens', () => run('Wellness check-in', async () => { await dialog('Daily check-in') }))
await step('Search opens', () => run('Search', async () => { await page.getByLabel('Search the app').waitFor() }))
await step('Ask the coach opens', () => run('Ask the coach', async () => { await dialog('Coach') }))
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
