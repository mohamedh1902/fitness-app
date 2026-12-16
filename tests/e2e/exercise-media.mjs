// Exercise page: illustration, muscle map, adding licensed media, picker thumbnails.
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results, shot } = await open()
await onboard(page)
await step('exercise page shows illustration and muscle map', async () => {
  await page.goto(URL + '#/workout/exercise/squat'); await page.waitForTimeout(800)
  await page.getByRole('img', { name: /Illustration of Back squat/ }).waitFor()
  await page.getByRole('img', { name: /Works quads/ }).waitFor()
  await page.getByText('Breathing').waitFor()
  await page.screenshot({ path: '/tmp/scan/ex-squat.png', fullPage: false })
})
await step('add a licensed link', async () => {
  await page.getByRole('button', { name: /Add your photo or a video link/ }).click()
  await page.getByRole('button', { name: 'Link (licensed)' }).click()
  await page.getByLabel('Web address (https)').fill('https://commons.wikimedia.org/wiki/File:Example.jpg')
  await page.getByLabel('Licence', { exact: true }).fill('CC BY-SA 4.0')
  await page.getByRole('checkbox', { name: /licence allows/ }).check()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByText(/CC BY-SA 4.0/).waitFor()
})
await step('picker shows thumbnails', async () => {
  await page.goto(URL + '#/workout/library'); await page.waitForTimeout(600)
  const n = await page.locator('.figure-thumb svg').count()
  if (n < 5) throw new Error('thumbs ' + n)
  await page.screenshot({ path: '/tmp/scan/ex-picker.png' })
})
console.log(results.join('\n'), errs)
await browser.close()
