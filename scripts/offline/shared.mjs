// Paths and helpers shared by the offline (Electron) build, release, stage and audit scripts.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const appDir = path.join(root, 'build', 'desktop-app')
export const rendererDir = path.join(appDir, 'renderer')
export const releaseDir = path.join(root, 'release')
export const packagerOutDir = path.join(releaseDir, 'electron-builder')
export const resourcesDir = path.join(root, 'electron', 'resources')

export const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
export const electronVersion = JSON.parse(readFileSync(path.join(root, 'node_modules', 'electron', 'package.json'), 'utf8')).version

export const productTitle = 'H2 FCEV for Logistics in China'
export const exeName = 'H2-FCEV-Offline.exe'
export const zipName = 'H2-FCEV-Offline-Windows.zip'
export const browserZipName = 'H2-FCEV-Offline-Browser.zip'
export const metadataName = 'offline-release.json'
export const browserMetadataName = 'offline-browser-release.json'
export const platformLabel = 'Windows 10/11 x64'

const binEntries = { tsc: 'typescript/bin/tsc', vite: 'vite/bin/vite.js' }

/** Runs a project CLI (tsc, vite) with the current Node.js and stops the script on failure. */
export function run(bin, args) {
  console.log(`\n> ${bin} ${args.join(' ')}`)
  const result = spawnSync(process.execPath, [path.join(root, 'node_modules', binEntries[bin]), ...args], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) throw new Error(`${bin} exited with ${result.status ?? result.signal}`)
}
