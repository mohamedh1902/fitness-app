// profile one interaction and print top self-time functions
export async function profile(page, act, ready) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
  await cdp.send('Profiler.start'); await act(); await ready(); await page.waitForTimeout(300)
  const { profile } = await cdp.send('Profiler.stop')
  const dt = {}; const byId = new Map(profile.nodes.map(n => [n.id, n]))
  const deltas = profile.timeDeltas; profile.samples.forEach((id, i) => { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`; dt[k] = (dt[k] || 0) + (deltas[i] || 0) })
  return Object.entries(dt).filter(([k]) => !/\(idle\)|\(program\)|\(garbage/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(5)} ms ${k}`).join('\n')
}
