// npm run check:offline [-- <path-to-exe>] — QA of the packaged offline app (default: the win-unpacked build,
// which holds the same app.asar as the portable .exe). Launches the real executable, attaches over CDP and checks
// every scene in TH/EN at 1920×1080, 1440×900 and 1366×768: images, fonts, 3D canvases, count-up rules,
// navigation, fullscreen, network isolation and renderer sandboxing. Screenshots go to tmp/offline-qa/.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { packagerOutDir, productTitle, root } from './shared.mjs'

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'C:/Users/Krits/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')) }

const exe = path.resolve(process.argv[2] || path.join(packagerOutDir, 'win-unpacked', 'H2 FCEV Offline.exe'))
assert.ok(existsSync(exe), `executable not found: ${exe}`)
const out = path.join(root, 'tmp', 'offline-qa')
const port = 9339
await mkdir(out, { recursive: true })

const started = Date.now()
const app = spawn(exe, [`--remote-debugging-port=${port}`], { stdio: 'ignore', windowsHide: false })
const killApp = () => {
  spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' })
  spawnSync('taskkill', ['/IM', 'H2 FCEV Offline.exe', '/F'], { stdio: 'ignore' })
}

const errors = [], remoteRequests = [], badResponses = [], report = { exe: path.relative(root, exe), sizes: [] }
let browser
try {
  // The portable .exe first unpacks itself to %TEMP%, so allow a generous start-up window.
  let endpoint
  for (let i = 0; i < 240 && !endpoint; i++) {
    endpoint = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => undefined)
    if (!endpoint) await new Promise((resolve) => setTimeout(resolve, 250))
  }
  assert.ok(endpoint, 'app did not open a debugging endpoint within 60 s')
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
  let page
  for (let i = 0; i < 120 && !page; i++) {
    page = browser.contexts().flatMap((context) => context.pages()).find((p) => p.url().startsWith('app://'))
    if (!page) await new Promise((resolve) => setTimeout(resolve, 250))
  }
  assert.ok(page, 'presentation page not found')
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('request', (request) => { if (!/^(app|data|blob):/.test(request.url())) remoteRequests.push(request.url()) })
  page.on('response', (response) => { if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`) })
  await page.locator('#scene-title').waitFor({ timeout: 30000 })
  report.startupSeconds = (Date.now() - started) / 1000

  // Window title, origin, and that the renderer has no Node.js and no network.
  const titles = spawnSync('powershell.exe', ['-NoProfile', '-Command', "Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { $_.MainWindowTitle }"], { encoding: 'utf8' }).stdout
  assert.ok(titles.includes(productTitle), `window title "${productTitle}" not found among: ${titles}`)
  const isolation = await page.evaluate(async () => ({
    href: location.href,
    node: typeof globalThis.require !== 'undefined' || typeof globalThis.process !== 'undefined',
    remoteFetch: await fetch('https://example.com/').then(() => 'reachable', () => 'blocked'),
    downloadButton: document.querySelectorAll('.offline-download').length,
    // main.js sits one level above renderer/: none of these may reach it.
    traversal: await Promise.all(['%2e%2e/main.js', '..%2fmain.js', '..%5cmain.js', '%2e%2e%5cpackage.json', 'assets/%2e%2e/%2e%2e/main.js']
      .map((p) => fetch(`app://presentation/${p}`).then((r) => r.status, () => 'error'))),
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  }))
  report.isolation = isolation
  assert.match(isolation.href, /^app:\/\/presentation\//)
  assert.equal(isolation.node, false, 'Node.js globals exposed to the renderer')
  assert.equal(isolation.remoteFetch, 'blocked', 'remote fetch was not blocked')
  assert.equal(isolation.downloadButton, 0, 'desktop edition must not show the download button')
  assert.ok(isolation.traversal.every((status) => status !== 200), `path traversal reached a file: ${isolation.traversal}`)
  // The fetch probe above is expected to be refused (CSP + request filter) and to log that refusal.
  report.probeErrors = errors.splice(0)
  report.traversalProbes = badResponses.splice(0)
  remoteRequests.length = 0

  const sceneNumber = () => page.locator('.scene-picker__count').textContent().then((t) => Number(t.trim()))
  await page.locator('.scene-picker').click()
  const count = await page.locator('.scene-overview__item').count()
  await page.keyboard.press('Escape')
  report.scenes = count

  // Count-up: numbers animate on first visit only; language switches and revisits show final values.
  await page.evaluate(() => {
    window.__starts = []
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.target.dataset?.counting === 'true') window.__starts.push(document.querySelector('.scene-picker__count')?.textContent.trim())
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-counting'] })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.keyboard.press('Home')
  for (let i = 0; i < count; i++) {
    if (i > 0) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(1600)
  }
  assert.equal(await sceneNumber(), count, 'ArrowRight reaches the last scene')
  const firstVisit = await page.evaluate(() => window.__starts.length)
  await page.locator('.language-toggle__option').filter({ hasText: 'TH' }).click()
  await page.waitForTimeout(1500)
  const afterLanguage = await page.evaluate(() => window.__starts.length)
  await page.evaluate(() => document.activeElement?.blur()) // slide keys are ignored while the language toggle has focus
  await page.keyboard.press('Home')
  assert.equal(await sceneNumber(), 1, 'Home returns to the first scene')
  for (let i = 1; i < count; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(700) }
  const afterRevisit = await page.evaluate(() => window.__starts.length)
  report.countUp = { reducedMotion: isolation.reducedMotion, firstVisitStarts: firstVisit, afterLanguageSwitch: afterLanguage, afterRevisit, scenesWithCounts: [...new Set(await page.evaluate(() => window.__starts))] }
  if (!isolation.reducedMotion) assert.ok(firstVisit > 0, 'no count-up started on first visits')
  assert.equal(afterLanguage, firstVisit, 'language switch restarted a count-up')
  assert.equal(afterRevisit, firstVisit, 'revisiting scenes restarted a count-up')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await sceneNumber(), count - 1, 'ArrowLeft goes back one scene')
  await page.keyboard.press('End')
  assert.equal(await sceneNumber(), count, 'End goes to the last scene')

  // Every scene × language × size: images decoded, fonts loaded, 3D canvases sized, no overflow.
  for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768]]) {
    await page.setViewportSize({ width, height })
    const sizeReport = { size: `${width}x${height}`, canvases: [], brokenImages: [] }
    for (const language of ['en', 'th']) {
      await page.locator('.language-toggle__option').filter({ hasText: language.toUpperCase() }).click()
      for (let index = 0; index < count; index++) {
        await page.locator('.scene-picker').click()
        await page.locator('.scene-overview__item').nth(index).click()
        await page.locator('#scene-title').waitFor()
        await page.waitForTimeout(350)
        const state = await page.evaluate(async () => {
          const images = [...document.querySelectorAll('.scene-stage img')]
          await Promise.all(images.map((img) => img.decode().catch(() => undefined)))
          await document.fonts.ready
          return {
            broken: images.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.getAttribute('src')),
            images: images.length,
            canvases: [...document.querySelectorAll('.scene-stage canvas')].filter((c) => c.width > 0 && c.height > 0).length,
            horizontal: document.documentElement.scrollWidth > innerWidth + 1,
          }
        })
        if (state.broken.length) sizeReport.brokenImages.push({ language, scene: index + 1, broken: state.broken })
        if (state.canvases) sizeReport.canvases.push(`${language}:${index + 1}`)
        assert.equal(state.horizontal, false, `${width}x${height} ${language} scene ${index + 1}: horizontal overflow`)
        const shot = width === 1920 ? [0, 1, 3, Math.floor(count / 2), count - 1].includes(index) : index === 0
        if (shot) {
          await page.waitForTimeout(3000) // let entrance animations settle
          await page.screenshot({ path: path.join(out, `${language}-${width}x${height}-scene-${String(index + 1).padStart(2, '0')}.png`) })
        }
      }
    }
    assert.deepEqual(sizeReport.brokenImages, [], `${width}x${height}: images failed to load`)
    report.sizes.push(sizeReport)
  }
  report.fonts = await page.evaluate(() => [...document.fonts].map((font) => `${font.family}:${font.status}`))
  for (const family of ['Inter', 'Noto Sans Thai']) assert.ok(report.fonts.some((f) => f.replace(/"/g, '') === `${family}:loaded`), `${family} font not loaded`)

  // Fullscreen through the header button; F11 is handled by the main process and tested manually.
  await page.locator('.fullscreen-button').click()
  await page.waitForFunction(() => Boolean(document.fullscreenElement), null, { timeout: 5000 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(out, 'fullscreen.png') })
  await page.keyboard.press('ArrowLeft')
  report.fullscreenNavigation = await sceneNumber()
  await page.evaluate(() => document.exitFullscreen())
  await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 })

  assert.deepEqual(remoteRequests, [], 'the presentation attempted network requests')
  assert.deepEqual(badResponses, [], 'missing packaged files')
  assert.deepEqual(errors, [], 'console errors')
  // Last, because a blocked navigation never settles for Playwright: the app must stay on app://.
  await page.evaluate(() => { location.href = 'https://example.com/' }).catch(() => undefined)
  await new Promise((resolve) => setTimeout(resolve, 1000))
  assert.match(await page.evaluate(() => location.href), /^app:\/\/presentation\//, 'navigation away from the app was not blocked')
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(`Offline desktop QA passed (${report.exe}): started in ${report.startupSeconds.toFixed(1)} s, ${count} scenes × TH/EN × 3 sizes, ` +
    `images/fonts OK, 3D canvases on ${report.sizes[0].canvases.length / 2} scenes, count-ups ${report.countUp.firstVisitStarts} on first visit / 0 on language switch and revisit` +
    `${isolation.reducedMotion ? ' (OS reduced motion is on)' : ''}, keyboard + fullscreen OK, network blocked, no Node.js in renderer, no console errors.`)
} finally {
  await browser?.close().catch(() => undefined)
  killApp()
}
