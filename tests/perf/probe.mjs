// Performance probe: a year of synthetic history (/tmp/imp/strong-big.csv), 4x CPU throttle (a mid-range
// phone), then times interactions inside the page (click → first frame showing the result), so the test
// driver's own overhead isn't counted. Run with the preview on 4173: node tests/perf/probe.mjs
import { open, onboard, URL } from '../e2e/lib.mjs'
const { browser, page } = await open({ dir: '/tmp/perf' })
await onboard(page)
await page.goto(URL + '#/profile/data/import/strong'); await page.waitForTimeout(400)
await page.getByTestId('import-file').setInputFiles('/tmp/imp/strong-big.csv')
await page.getByRole('button', { name: 'Workout history' }).click()
await page.getByRole('button', { name: /^Import \d+ workouts/ }).click()
await page.getByText('Import complete').waitFor({ timeout: 60000 }); console.log('history imported')
await page.goto(URL + '#/'); await page.reload(); await page.waitForTimeout(2500)
const cdp = await page.context().newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE ?? 4) })
await page.evaluate(() => {
  window.__lt = []
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration) }).observe({ type: 'longtask' })
  // run `act` (a JS string), then wait for `sel` to match and for the next frame to paint
  window.__time = (act, test) => new Promise(res => {
    window.__lt = []
    const t0 = performance.now(); new Function(act)()
    const tick = () => {
      let ok = false; try { ok = !!new Function('return ' + test)() } catch { /* not there yet */ }
      if (ok) requestAnimationFrame(() => setTimeout(() => res(performance.now() - t0)))
      else if (performance.now() - t0 > 15000) res(-1)
      else requestAnimationFrame(tick)
    }
    tick()
  })
})
const out = []
const measure = async (label, act, test) => {
  const ms = await page.evaluate(([a, t]) => window.__time(a, t), [act, test])
  await page.waitForTimeout(500)
  const lt = await page.evaluate(() => window.__lt)
  const line = `${label.padEnd(30)} ${String(Math.round(ms)).padStart(5)} ms   long tasks ${lt.length}, longest ${Math.round(Math.max(0, ...lt))} ms`
  out.push(line); console.log(line)
}
const q = s => `document.querySelector(${JSON.stringify(s)})`
const byText = (sel, re) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => ${re}.test(e.textContent))`
const go = (label, hash, test) => measure(label, `location.hash = ${JSON.stringify(hash)}`, test)
await go('Home → Food', '#/food', `${byText('h3,h2,.title', '/Breakfast/')}`)
await go('Food → Workouts', '#/workout', `${byText('button', '/Start empty workout/')}`)
await go('Workouts → History', '#/workout/history', `document.querySelectorAll('.card, .li').length > 5 && location.hash.includes('history')`)
await go('History → Progress', '#/progress', `location.hash === '#/progress' && document.querySelector('.route svg')`)
await go('Progress → Exercise library', '#/workout/library', `document.querySelectorAll('.excard-main').length > 10`)
await go('Library → Home', '#/', `location.hash === '#/' && document.querySelector('.route .card')`)
await go('Home → Workouts', '#/workout', `${byText('button', '/Start empty workout/')}`)
await measure('Open menu', `${q('[aria-label="Open menu"]')}.click()`, `${q('nav.drawer.open')}`)
await page.keyboard.press('Escape'); await page.waitForTimeout(500)
await measure('Open quick add', `${q('[aria-label="Quick add"]')}.click()`, `${q('.qa')}`)
await page.keyboard.press('Escape'); await page.waitForTimeout(800)
await measure('Open quick add (again)', `${q('[aria-label="Quick add"]')}.click()`, `${q('.qa')}`)
await page.keyboard.press('Escape'); await page.waitForTimeout(600)
await measure('Start empty workout', `${byText('button', '/Start empty workout/')}.click()`, `${byText('button', '/Add exercises/')}`)
await page.waitForTimeout(600)
await measure('Open exercise picker', `${byText('button', '/Add exercises/')}.click()`, `document.querySelectorAll('[role=dialog] .excard-main').length > 10`)
const sheet = () => page.locator('[role=dialog]').last()
for (const n of ['bench press', 'squat', 'lat pulldown', 'lateral raise', 'bicep curl']) {
  await sheet().getByLabel('Search exercises').fill(n); await page.waitForTimeout(400)
  await sheet().locator('.excard-main').first().click()
}
await measure('Add 5 exercises', `${byText('[role=dialog] button', '/^Add 5 exercises/')}.click()`, `document.querySelectorAll('[aria-label="Set 1 weight"]').length === 5`)
await page.waitForTimeout(600)
for (const i of [1, 2, 3]) {
  await page.getByLabel(`Set ${i} weight`).first().fill('60'); await page.getByLabel(`Set ${i} reps`).first().fill('10'); await page.waitForTimeout(300)
  await measure(`Complete set ${i}`, `${q(`[aria-label="Complete set ${i}"]`)}.click()`, `${q(`[aria-label="Undo set ${i}"]`)}`)
}
await browser.close()
