// Package the same presentation for direct file:// use in Chrome or Edge.
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { browserMetadataName, browserZipName, pkg, productTitle, releaseDir, root, run } from './shared.mjs'

const output = path.join(root, 'build', 'browser-offline')
const entry = path.join(output, 'index.html')
const openPage = 'OPEN-H2-FCEV.html'
const zipPath = path.join(releaseDir, browserZipName)

run('tsc', ['-b'])
run('vite', ['build', '--mode', 'offline-browser'])

const html = await readFile(entry, 'utf8')
const modules = [...html.matchAll(/<script type="module"[^>]* src="\.\/(assets\/[\w.-]+\.js)"[^>]*><\/script>/g)]
if (modules.length !== 1 || html.includes('rel="modulepreload"')) {
  throw new Error('The browser edition requires a single JavaScript bundle.')
}
const [[moduleTag, scriptFile]] = modules
const scriptPath = path.join(output, scriptFile)
const script = (await readFile(scriptPath, 'utf8')).replace(/<\/script/gi, (endTag) => `<\\/${endTag.slice(2)}`)

// Chrome and Edge restrict local font loads from file://. Embed the fonts in the packaged CSS.
const styles = [...html.matchAll(/<link rel="stylesheet"[^>]* href="\.\/(assets\/[\w.-]+\.css)"[^>]*>/g)]
if (!styles.length) throw new Error('The browser edition has no stylesheets.')
let page = html.replace(moduleTag, () => `<script type="module">\n${script}\n</script>`)
for (const [styleTag, stylesheet] of styles) {
  const cssPath = path.join(output, stylesheet)
  let css = await readFile(cssPath, 'utf8')
  const fonts = [...css.matchAll(/url\((['"]?)([^'"\s)]+\.woff2)\1\)/g)]
  for (const [reference, , url] of fonts) {
    const font = path.resolve(path.dirname(cssPath), url)
    if (path.dirname(font) !== path.join(output, 'assets', 'fonts')) throw new Error(`Unexpected font URL: ${url}`)
    const data = await readFile(font)
    css = css.replaceAll(reference, `url(data:font/woff2;base64,${data.toString('base64')})`)
  }
  await writeFile(cssPath, css)
  page = page.replace(styleTag, styleTag.replace(/\s+crossorigin(?:="[^"]*")?/, ''))
}

await writeFile(path.join(output, openPage), page)
await Promise.all([unlink(entry), unlink(scriptPath)])
const instructions = [
  `H2 FCEV — งานนำเสนอออฟไลน์สำหรับ Chrome / Edge (v${pkg.version})`,
  '',
  '1. คลิกขวาที่ไฟล์ ZIP แล้วเลือก Extract All (แตกไฟล์ทั้งหมด)',
  `2. เปิด ${openPage} จากโฟลเดอร์ที่แตกไฟล์แล้วด้วย Chrome หรือ Edge`,
  '3. ใช้ปุ่มลูกศรเพื่อเปลี่ยนฉาก และ TH / EN เพื่อเปลี่ยนภาษา',
  '',
  'เก็บโฟลเดอร์ assets ไว้ข้างไฟล์ HTML เมื่อนำไปเครื่องอื่นให้คัดลอกไฟล์ ZIP หรือทั้งโฟลเดอร์',
  'งานนำเสนอเปิดได้โดยไม่ต้องต่ออินเทอร์เน็ต ลิงก์แหล่งอ้างอิงต้องใช้อินเทอร์เน็ตเมื่อคลิก',
]
await writeFile(path.join(output, 'README-TH.txt'), '\uFEFF' + instructions.join('\r\n') + '\r\n')

await mkdir(releaseDir, { recursive: true })
const pendingZip = path.join(releaseDir, `.${randomUUID()}.zip`)
async function compressBrowserPackage(destination) {
  if (process.platform !== 'win32') {
    return spawnSync('zip', ['-qr', destination, '.'], { cwd: output, stdio: 'inherit' })
  }
  const quote = (value) => `'${value.replaceAll("'", "''")}'`
  const inputs = (await readdir(output)).map((entryName) => quote(path.join(output, entryName)))
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `$ErrorActionPreference = 'Stop'; Compress-Archive -LiteralPath ${inputs.join(', ')} -DestinationPath ${quote(destination)} -CompressionLevel Optimal`,
  ], { stdio: 'inherit' })
}
try {
  const zip = await compressBrowserPackage(pendingZip)
  if (zip.status !== 0) throw new Error('Could not create the browser ZIP.', { cause: zip.error })
  await rename(pendingZip, zipPath)
} finally {
  await unlink(pendingZip).catch((error) => { if (error.code !== 'ENOENT') throw error })
}
const archive = await readFile(zipPath)
const metadata = {
  name: productTitle,
  version: pkg.version,
  buildDate: new Date().toISOString(),
  platform: 'Chrome / Edge',
  fileName: browserZipName,
  sizeBytes: archive.length,
  sha256: createHash('sha256').update(archive).digest('hex'),
}
await writeFile(path.join(releaseDir, browserMetadataName), JSON.stringify(metadata, null, 2) + '\n')
console.log(`Browser ZIP ready: ${path.relative(root, zipPath)}`)
