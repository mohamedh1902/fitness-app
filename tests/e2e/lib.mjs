import { chromium } from '@playwright/test'
export const URL = process.env.APP_URL ?? 'http://localhost:4173/'
export async function open({ dir = '/tmp/shots', width = 390, height = 844 } = {}) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'en-GB', timezoneId: 'Europe/London' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(5000)
  const errs = []
  page.on('pageerror', e => errs.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/openfoodfacts|ERR_|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()) })
  let n = 0
  const shot = async name => { await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${String(++n).padStart(2, '0')}-${name}.png` }) }
  const results = []
  const step = async (name, fn) => {
    if (process.env.E2E_VERBOSE) console.log("step:", name)
    try { await fn(); results.push(`PASS ${name}`) }
    catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); await shot('FAIL-' + name.replace(/\W+/g, '_')) }
  }
  return { browser, ctx, page, errs, shot, step, results }
}
export async function onboard(page) {
  await page.goto(URL)
  const next = () => page.locator('button.btn.primary.block').first().click()
  await page.getByLabel('What should we call you? (optional)').fill('Jose')
  await next(); await next()
  await page.getByRole('button', { name: 'Male', exact: true }).click()
  await page.locator('input[type=date]').fill('1995-06-01')
  await page.getByLabel(/Height/).first().fill('178')
  await next()
  await page.getByLabel('Current weight').fill('84.5')
  await page.getByLabel('Goal weight (optional)').fill('78')
  await next(); await next()
  await page.getByRole('button', { name: /lose/i }).first().click()
  await next(); await next()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText(/Good (morning|afternoon|evening)/).waitFor()
  // HAPTICS_IOS=1 runs any journey with the iPhone tap-haptic switches in place
  if (process.env.HAPTICS_IOS) { await page.evaluate(() => localStorage.setItem('haptics-test-ios', '1')); await page.reload(); await page.waitForTimeout(600) }
}
export const expectText = async (loc, re, what, timeout = 4000) => {
  await loc.first().waitFor({ timeout }).catch(() => {})
  const end = Date.now() + timeout
  let t = ''
  for (;;) {
    t = await loc.first().innerText().catch(() => '')
    if (re.test(t) || Date.now() > end) break
    await new Promise(r => setTimeout(r, 100))
  }
  if (!re.test(t)) throw new Error(`${what}: expected ${re}, got "${t.slice(0, 160)}"`)
}
/** Navigate through the side menu (works from any page). */
export async function menu(page, label) {
  await page.evaluate(() => window.dispatchEvent(new Event('open-menu')))
  const nav = page.getByRole('navigation', { name: 'Main menu' })
  await nav.getByRole('button', { name: label, exact: true }).click()
  await page.waitForTimeout(150)
}
