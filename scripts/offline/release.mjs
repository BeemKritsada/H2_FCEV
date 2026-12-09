// npm run release:offline — builds the portable app and writes the distributable ZIP + metadata to release/.
//   --skip-build   reuse release/electron-builder/H2-FCEV-Offline.exe from the last build:offline
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { exeName, metadataName, packagerOutDir, pkg, platformLabel, productTitle, releaseDir, resourcesDir, root, zipName } from './shared.mjs'

if (process.platform !== 'win32') throw new Error('release:offline packages a Windows executable; run it on Windows 10/11.')

if (!process.argv.includes('--skip-build')) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'offline', 'build.mjs')], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const exePath = path.join(packagerOutDir, exeName)
if (!existsSync(exePath)) throw new Error(`${exeName} not found. Run npm run build:offline first.`)

const buildDate = new Date()
const buildDateText = buildDate.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
const stageDir = path.join(releaseDir, 'H2-FCEV-Offline-Windows')
const zipPath = path.join(releaseDir, zipName)
await rm(stageDir, { recursive: true, force: true })
await rm(zipPath, { force: true })
await mkdir(stageDir, { recursive: true })

const fill = (text) => text.replaceAll('{{VERSION}}', pkg.version).replaceAll('{{BUILD_DATE}}', buildDateText).replaceAll('{{PLATFORM}}', platformLabel)
// UTF-8 with BOM + CRLF so Windows Notepad always shows the Thai text correctly.
const windowsText = (text) => '﻿' + text.replace(/\r?\n/g, '\r\n')
await copyFile(exePath, path.join(stageDir, exeName))
await writeFile(path.join(stageDir, 'README-TH.txt'), windowsText(fill(await readFile(path.join(resourcesDir, 'README-TH.txt'), 'utf8'))))
await writeFile(path.join(stageDir, 'VERSION.txt'), windowsText(`${productTitle}\nPresentation Version: ${pkg.version}\nBuild date: ${buildDateText}\nPlatform: ${platformLabel}\n`))

// Windows' built-in archiver keeps this script dependency-free; files sit at the ZIP root.
const zip = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Compress-Archive -Path '${path.join(stageDir, '*')}' -DestinationPath '${zipPath}' -CompressionLevel Optimal`], { stdio: 'inherit' })
if (zip.status !== 0 || !existsSync(zipPath)) throw new Error('Compress-Archive failed to create the ZIP')

const sha256 = await new Promise((resolve, reject) => {
  const hash = createHash('sha256')
  createReadStream(zipPath).on('data', (chunk) => hash.update(chunk)).on('end', () => resolve(hash.digest('hex'))).on('error', reject)
})
const metadata = {
  name: productTitle,
  version: pkg.version,
  buildDate: buildDate.toISOString(),
  platform: platformLabel,
  fileName: zipName,
  executable: exeName,
  sizeBytes: (await stat(zipPath)).size,
  sha256,
}
await writeFile(path.join(releaseDir, metadataName), JSON.stringify(metadata, null, 2) + '\n')

console.log(`\nRelease ready:
  ${path.relative(root, zipPath)}  (${(metadata.sizeBytes / 1048576).toFixed(1)} MB)
  ${path.relative(root, path.join(releaseDir, metadataName))}
  sha256 ${sha256}
Next: npm run build && npm run stage:offline, then upload dist/ (see docs/offline-edition.md).`)
