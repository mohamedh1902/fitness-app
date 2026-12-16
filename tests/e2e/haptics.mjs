// iPhone tap haptics (direct-tap native switches). Chrome can't feel a haptic, so this forces the
// iPhone mode and checks that the switches are placed, that taps on them still run the buttons, and
// that they're removed when haptics are off. The haptic itself needs a real iPhone.
import { open, onboard, URL } from './lib.mjs'
const { browser, page, errs, step, results } = await open()
await onboard(page)
await page.evaluate(() => localStorage.setItem('haptics-test-ios', '1'))
await page.reload(); await page.waitForTimeout(800)
const count = () => page.evaluate(() => document.querySelectorAll('input.hapsw').length)
await step('switches sit inside the important buttons only', async () => {
  if (!(await page.locator('button.plusbtn > input.hapsw').count())) throw new Error('no switch in +')
  if (!(await page.locator('button.menubtn > input.hapsw').count())) throw new Error('no switch in menu button')
  const stray = await page.evaluate(() => [...document.querySelectorAll('input.hapsw')].filter(i => !i.parentElement.matches('button')).length)
  if (stray) throw new Error('switch outside a button')
})
await step('a tap on the + switch still opens quick add', async () => {
  const b = await page.locator('button.plusbtn').boundingBox()
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [b.x + b.width / 2, b.y + b.height / 2])
  if (hit !== 'hapsw') throw new Error('tap lands on ' + hit)
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await page.locator('.qa').first().waitFor()
  // large rows and tiles have no switch: on iPhone a native switch over a big target can catch scroll gestures
  if (await page.locator('button.qa > input.hapsw').count()) throw new Error('quick action tiles should not carry a switch')
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
})
await step('completing a set works through the switch', async () => {
  await page.goto(URL + '#/workout'); await page.waitForTimeout(400)
  await page.getByRole('button', { name: /Start empty workout/ }).click()
  await page.getByRole('button', { name: /Add exercises/ }).click()
  const sheet = page.locator('[role=dialog]').last()
  await sheet.getByLabel('Search exercises').fill('bench press')
  await sheet.locator('.excard-main', { hasText: /^Bench press \(barbell\)/ }).first().click()
  await sheet.getByRole('button', { name: /^Add 1 exercise/ }).click()
  await page.getByLabel('Set 1 weight').fill('60'); await page.getByLabel('Set 1 reps').fill('8')
  const c = page.getByRole('button', { name: 'Complete set 1' })
  if (!(await c.locator('input.hapsw').count())) throw new Error('no switch on the set tick')
  await c.click()
  await page.getByRole('button', { name: 'Undo set 1' }).waitFor()
})
await step('form submit buttons are left alone', async () => {
  const inForms = await page.evaluate(() => [...document.querySelectorAll('form input.hapsw')].length)
  if (inForms) throw new Error('switch inside a form')
})
await step('turning haptics off removes the switches', async () => {
  await page.goto(URL + '#/profile/personalise/appearance'); await page.waitForTimeout(500)
  await page.getByRole('group', { name: 'Haptic strength' }).getByRole('button', { name: 'Off' }).click()
  await page.waitForTimeout(400)
  if (await count()) throw new Error('switches left: ' + await count())
  await page.getByRole('group', { name: 'Haptic strength' }).getByRole('button', { name: 'Normal' }).click()
  await page.waitForTimeout(400)
  if (!(await count())) throw new Error('switches not restored')
})
console.log(results.join('\n'), errs)
await browser.close()
