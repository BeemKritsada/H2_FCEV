// Offline-readiness audit of the built desktop renderer (build/desktop-app/renderer).
// Blocks the build when the package would load anything remotely or would ship secrets/debug files.
// Run standalone with `npm run audit:offline` (after build:offline) to print the full report.
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { releaseDir, rendererDir, root } from './shared.mjs'

const forbiddenFile = [/(^|[\\/])\.env(\.|$)/i, /\.map$/i, /\.zip$/i, /\.(pem|key|pfx|p12)$/i, /(^|[\\/])\.git([\\/]|$)/]
// Patterns that would make the page fetch something from the internet at runtime.
const remoteLoads = [
  { kind: 'CSS url()', pattern: /url\(\s*['"]?(https?:)?\/\/[^)'"]+/gi },
  { kind: 'CSS @import', pattern: /@import\s+(url\()?['"]?(https?:)?\/\//gi },
  { kind: 'HTML src/href', pattern: /<(script|link|img|source|video|audio|iframe)[^>]+(src|href)=["'](https?:)?\/\/[^"']+/gi },
  { kind: 'fetch()', pattern: /fetch\(\s*[`'"]https?:\/\/[^`'"]+/gi },
  { kind: 'dynamic import()', pattern: /import\(\s*[`'"]https?:\/\/[^`'"]+/gi },
  { kind: 'WebSocket', pattern: /new WebSocket\(\s*[`'"]wss?:\/\/[^`'"]+/gi },
]
// Library-internal URLs that are never requested (XML namespaces, docs links in error messages).
const inertHosts = /^(www\.w3\.org|reactjs\.org|react\.dev|github\.com|threejs\.org|gsap\.com|greensock\.com|i18next\.com|www\.i18next\.com|fb\.me|developer\.mozilla\.org|tc39\.es|goo\.gl|bit\.ly|svelte\.dev|vitejs\.dev|vite\.dev)$/i

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await walk(full))
    else out.push(full)
  }
  return out
}

export async function auditRenderer() {
  const files = await walk(rendererDir)
  const blockers = []
  const externalLinks = new Map()
  let bytes = 0
  for (const file of files) {
    const rel = path.relative(rendererDir, file).replaceAll('\\', '/')
    bytes += (await stat(file)).size
    if (forbiddenFile.some((pattern) => pattern.test(rel))) blockers.push(`forbidden file in package: ${rel}`)
    if (!/\.(html|css|js|mjs|json|svg)$/i.test(rel)) continue
    const text = await readFile(file, 'utf8')
    for (const { kind, pattern } of remoteLoads) {
      for (const match of text.matchAll(pattern)) blockers.push(`${kind} loads a remote resource in ${rel}: ${match[0].slice(0, 120)}`)
    }
    for (const match of text.matchAll(/https?:\/\/([a-z0-9.-]+)[^\s"'`<>)\\]*/gi)) {
      const host = match[1].toLowerCase()
      if (inertHosts.test(host)) continue
      const list = externalLinks.get(match[0]) ?? new Set()
      list.add(rel)
      externalLinks.set(match[0], list)
    }
  }
  const index = await readFile(path.join(rendererDir, 'index.html'), 'utf8').catch(() => '')
  if (!index.includes('/assets/')) blockers.push('index.html does not reference the bundled /assets/ entry')
  return {
    files: files.length,
    bytes,
    blockers,
    // Remaining absolute URLs are citation links (opened in the system browser on click), not runtime loads.
    externalLinks: [...externalLinks].map(([url, where]) => ({ url, usedIn: [...where] })).sort((a, b) => a.url.localeCompare(b.url)),
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await auditRenderer()
  const out = path.join(releaseDir, 'offline-audit.json')
  await mkdir(releaseDir, { recursive: true })
  await writeFile(out, JSON.stringify({ generatedAt: new Date().toISOString(), ...report }, null, 2) + '\n')
  console.log(`Files: ${report.files} (${(report.bytes / 1048576).toFixed(1)} MB)`)
  console.log(`External citation links (not loaded at runtime): ${report.externalLinks.length}`)
  for (const link of report.externalLinks) console.log(`  ${link.url}`)
  console.log(report.blockers.length ? `BLOCKERS:\n- ${report.blockers.join('\n- ')}` : 'No blocking network dependencies.')
  console.log(`Report: ${path.relative(root, out)}`)
  if (report.blockers.length) process.exit(1)
}
