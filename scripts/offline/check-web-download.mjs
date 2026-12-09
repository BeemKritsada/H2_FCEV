// npm run check:web-download — after `npm run build`, serves dist/ with `vite preview` and checks the header's
// Download Offline action: disabled while dist/downloads has no release, then (after stage:offline) a real link
// whose file answers 200. Also checks the header does not overflow at presentation sizes, in TH and EN.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { browserZipName, metadataName, releaseDir, root, zipName } from './shared.mjs'

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'C:/Users/Krits/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')) }
const executablePath = process.env.CHROMIUM_PATH || 'C:/Users/Krits/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'
const browserPackage = process.argv.includes('--browser')
const selectedZip = browserPackage ? browserZipName : zipName

assert.ok(existsSync(path.join(root, 'dist', 'index.html')), 'run npm run build first')
const port = 5191
const base = `http://127.0.0.1:${port}/`
const server = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' })
const browser = await chromium.launch({ headless: true, ...(existsSync(executablePath) ? { executablePath } : {}) })
const results = []
try {
  for (let i = 0; i < 60; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)) }
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))

  // 1. No release published: the action is visibly unavailable and is not a link.
  await rm(path.join(root, 'dist', 'downloads'), { recursive: true, force: true })
  await page.goto(base)
  const unavailable = page.locator('.offline-download')
  await unavailable.waitFor()
  await page.waitForFunction(() => document.querySelector('.offline-download')?.title.length > 0 && !/Checking|กำลัง/.test(document.querySelector('.offline-download').title))
  assert.equal(await unavailable.evaluate((el) => el.tagName), 'SPAN', 'unpublished release must not render a link')
  assert.equal(await unavailable.getAttribute('aria-disabled'), 'true')
  results.push(`unpublished → disabled ("${await unavailable.getAttribute('title')}")`)
  await page.screenshot({ path: path.join(root, 'tmp', 'offline-qa', 'web-header-unavailable.png'), clip: { x: 0, y: 0, width: 1920, height: 80 } })

  // 2. Release staged into dist/downloads: an active download link with version and size.
  const releaseCommand = browserPackage ? 'release:offline-browser' : 'release:offline'
  assert.ok(existsSync(path.join(releaseDir, selectedZip)), `run npm run ${releaseCommand} first`)
  const stageArgs = [path.join(root, 'scripts', 'offline', 'stage.mjs'), ...(browserPackage ? ['--browser'] : [])]
  const staged = spawnSync(process.execPath, stageArgs, { cwd: root, encoding: 'utf8' })
  assert.equal(staged.status, 0, staged.stderr)
  for (const language of ['EN', 'TH']) {
    for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768]]) {
      await page.setViewportSize({ width, height })
      await page.goto(base)
      if (language === 'TH') await page.locator('.language-toggle__option').filter({ hasText: 'TH' }).click()
      const link = page.locator('a.offline-download')
      await link.waitFor()
      const href = await link.getAttribute('href')
      assert.match(href, new RegExp(`downloads/${selectedZip.replaceAll('.', '\\.')}\\?v=`))
      assert.equal(await link.getAttribute('download'), selectedZip)
      const header = await page.evaluate(() => {
        const nav = document.querySelector('.top-navigation')
        const actions = document.querySelector('.top-navigation__actions').getBoundingClientRect()
        return { overflow: nav.scrollWidth > nav.clientWidth + 1, actionsRight: actions.right, width: innerWidth, label: document.querySelector('.offline-download__label').textContent }
      })
      assert.equal(header.overflow, false, `${language} ${width}x${height}: header overflows`)
      assert.ok(header.actionsRight <= header.width, `${language} ${width}x${height}: header actions clipped`)
      assert.equal(header.label, language === 'TH' ? 'ดาวน์โหลดออฟไลน์' : 'Download Offline')
      if (width === 1920) {
        results.push(`${language}: "${header.label}" → ${href} (${await link.getAttribute('title')})`)
        await page.screenshot({ path: path.join(root, 'tmp', 'offline-qa', `web-header-${language.toLowerCase()}.png`), clip: { x: 0, y: 0, width: 1920, height: 80 } })
      }
    }
  }
  const head = await fetch(new URL(await page.locator('a.offline-download').getAttribute('href'), base), { method: 'HEAD' })
  assert.equal(head.status, 200, 'ZIP URL does not answer 200')
  const metadata = await fetch(new URL(`downloads/${metadataName}`, base)).then((r) => r.json())
  assert.equal(Number(head.headers.get('content-length')), metadata.sizeBytes, 'served ZIP size differs from metadata')
  results.push(`HEAD ${selectedZip} → 200, ${metadata.sizeBytes} bytes = metadata`)
  assert.deepEqual(errors, [], 'page errors')
  console.log('Web download QA passed:\n  ' + results.join('\n  '))
} finally {
  await browser.close()
  server.kill()
}
