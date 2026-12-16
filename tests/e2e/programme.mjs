// Workout home: template programme, today's routine with exercise pictures, progress card, pause/resume.
import { open, onboard } from './lib.mjs'
const { browser, page, errs, shot, step, results } = await open({ dir: '/tmp/shots-prog' })
await onboard(page)
await step('install a template programme', async () => {
  await page.getByRole('link', { name: 'Train' }).click()
  await page.getByRole('button', { name: 'Use a template' }).click()
  await page.getByRole('button', { name: /Push \/ Pull \/ Legs/ }).click()
  await page.getByText(/Week 1 of 8/).first().waitFor()
})
await step('programme card shows progress and up next', async () => {
  await page.getByText('Sessions done').waitFor()
  await page.getByText('Adherence').waitFor()
  await shot('train-home')
})
await step('today shows exercise pictures when scheduled', async () => {
  const dow = await page.evaluate(() => new Date().toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/London' }))
  if (['Monday', 'Wednesday', 'Friday'].includes(dow)) {
    const n = await page.locator('.ex-strip .ex-chip').count()
    if (n < 3) throw new Error('exercise strip ' + n)
  }
})
await step('pause and resume', async () => {
  await page.getByRole('button', { name: /Pause/ }).click()
  await page.getByText('Programme paused').first().waitFor()
  await page.getByRole('button', { name: /Resume/ }).first().click()
  await page.getByText(/Week 1 of 8/).first().waitFor()
})
await step('editor shows length, start and pause', async () => {
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
  await page.getByLabel(/Length \(weeks/).waitFor()
  await page.getByLabel('Start date (week 1)').waitFor()
  await page.getByRole('switch', { name: /Paused/ }).waitFor()
})
console.log(results.join('\n')); console.log('errors:', errs)
await browser.close()
