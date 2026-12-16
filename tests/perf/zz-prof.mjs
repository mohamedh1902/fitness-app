import { open, onboard, URL } from '../e2e/lib.mjs'
const { browser, page } = await open({ dir: '/tmp/perf' })
await onboard(page)
await page.goto(URL + '#/'); await page.reload(); await page.waitForTimeout(2500)
const cdp = await page.context().newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 })
const prof = async (label, act, test) => {
  await cdp.send('Profiler.start')
  await page.evaluate(([a, t]) => new Promise(res => { const t0 = performance.now(); new Function(a)(); const tick = () => { let ok = false; try { ok = !!new Function('return ' + t)() } catch {} if (ok || performance.now() - t0 > 10000) requestAnimationFrame(() => setTimeout(res, 50)); else requestAnimationFrame(tick) }; tick() }), [act, test])
  const { profile } = await cdp.send('Profiler.stop')
  const self = {}, byId = new Map(profile.nodes.map(n => [n.id, n]))
  profile.samples.forEach((id, i) => { const f = byId.get(id).callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; self[k] = (self[k] || 0) + (profile.timeDeltas[i] || 0) })
  // inclusive time per app component-ish function
  const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const incl = {}; profile.samples.forEach((id, i) => { const seen = new Set(); for (let x = id; x != null; x = parent.get(x)) { const f = byId.get(x).callFrame; if (!/assets\//.test(f.url) || !/^[A-Z]/.test(f.functionName)) continue; const k = `${f.functionName} ${f.url.split('/').pop()}`; if (seen.has(k)) continue; seen.add(k); incl[k] = (incl[k] || 0) + (profile.timeDeltas[i] || 0) } })
  console.log(`--- ${label}`)
  console.log(Object.entries(self).filter(([k]) => !/\(idle|\(program|\(garbage/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `  self ${(v / 1000).toFixed(0).padStart(4)} ms ${k}`).join('\n'))
  console.log(Object.entries(incl).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `  incl ${(v / 1000).toFixed(0).padStart(4)} ms ${k}`).join('\n'))
}
const q = s => `document.querySelector(${JSON.stringify(s)})`
const byText = (sel, re) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => ${re}.test(e.textContent))`
await prof('quick add', `${q('[aria-label="Quick add"]')}.click()`, `${q('.qa')}`)
await page.keyboard.press('Escape'); await page.waitForTimeout(600)
await prof('library', `location.hash='#/workout/library'`, `document.querySelectorAll('.excard-main').length > 10`)
await prof('workouts', `location.hash='#/workout'`, `${byText('button', '/Start empty workout/')}`)
await page.waitForTimeout(500)
await prof('start workout', `${byText('button', '/Start empty workout/')}.click()`, `${byText('button', '/Add exercises/')}`)
await page.waitForTimeout(500)
await prof('picker', `${byText('button', '/Add exercises/')}.click()`, `document.querySelectorAll('[role=dialog] .excard-main').length > 10`)
await browser.close()
