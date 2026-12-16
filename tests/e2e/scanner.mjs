// Scanner check with Chrome's fake camera. Usage: node tests/e2e/scanner.mjs <video.y4m>
// Desktop Chrome on Linux has no BarcodeDetector, so this exercises the ZXing path that iPhones use.
import { chromium } from '@playwright/test'
import { URL, onboard } from './lib.mjs'
const file = process.argv[2]
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`] })
const ctx = await browser.newContext({ viewport: process.env.LANDSCAPE ? { width: 844, height: 390 } : { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London', permissions: ['camera'] })
const page = await ctx.newPage()
await onboard(page)
await page.locator('.plusbtn').click()
await page.locator('button.qa', { hasText: 'Scan barcode' }).click()
await page.getByText(/Line the barcode up|Looking up product|The barcode was/).first().waitFor({ timeout: 10000 })
console.log('video', await page.evaluate(() => { const v = document.querySelector('video'); return v.videoWidth + 'x' + v.videoHeight }))
const t0 = Date.now()
const hit = page.getByText(/The barcode was \d+|Looking up product|not found|Create it/i).first()
try { await hit.waitFor({ timeout: 15000 }); console.log(`DECODED in ${Date.now() - t0} ms:`, (await page.locator('.sheet').last().innerText()).match(/\d{8,14}/)?.[0] ?? '(lookup started)') }
catch { console.log('NOT DECODED within 15 s') }
await page.screenshot({ path: '/tmp/scan/result.png' })
await browser.close()
