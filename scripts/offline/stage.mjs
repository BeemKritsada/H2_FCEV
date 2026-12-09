// npm run stage:offline [-- --browser] — copy the selected release to dist/downloads/ after building the site.
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { browserMetadataName, browserZipName, metadataName, pkg, releaseDir, root, zipName } from './shared.mjs'

const distDir = path.join(root, 'dist')
const browser = process.argv.includes('--browser')
const selectedZip = browser ? browserZipName : zipName
const zipPath = path.join(releaseDir, selectedZip)
const metadataPath = path.join(releaseDir, browser ? browserMetadataName : metadataName)
const releaseCommand = browser ? 'release:offline-browser' : 'release:offline'

if (!existsSync(path.join(distDir, 'index.html'))) throw new Error('dist/ has no website build. Run npm run build first.')
if (!existsSync(zipPath) || !existsSync(metadataPath)) throw new Error(`No offline release found. Run npm run ${releaseCommand} first.`)

const metadata = JSON.parse(await readFile(metadataPath, 'utf8'))
if (metadata.version !== pkg.version || metadata.fileName !== selectedZip || (await stat(zipPath)).size !== metadata.sizeBytes) {
  throw new Error(`Offline release metadata does not match ${selectedZip} or version ${pkg.version}. Run npm run ${releaseCommand} again.`)
}

const downloadsDir = path.join(distDir, 'downloads')
await mkdir(downloadsDir, { recursive: true })
await copyFile(zipPath, path.join(downloadsDir, selectedZip))
await copyFile(metadataPath, path.join(downloadsDir, metadataName))
console.log(`Staged offline v${metadata.version} into dist/downloads/ (${(metadata.sizeBytes / 1048576).toFixed(1)} MB). Upload dist/ to the web root.`)
