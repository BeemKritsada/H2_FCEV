// npm run build:offline — builds the desktop renderer + Electron main and packages the Windows portable .exe.
//   --no-package   only assemble build/desktop-app (for `npm run start:offline`)
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { appDir, electronVersion, exeName, packagerOutDir, pkg, productTitle, resourcesDir, root, run } from './shared.mjs'
import { auditRenderer } from './audit.mjs'

const packageApp = !process.argv.includes('--no-package')

await rm(appDir, { recursive: true, force: true })
run('tsc', ['-b'])
// The renderer is the same React app as the website, built with base "/" for the app:// origin.
run('vite', ['build', '--mode', 'desktop'])
run('tsc', ['-p', 'electron/tsconfig.json'])

// A dependency-free app package: everything the renderer needs is already bundled by Vite.
await writeFile(path.join(appDir, 'package.json'), JSON.stringify({
  name: 'h2-fcev-offline',
  productName: 'H2 FCEV Offline',
  version: pkg.version,
  description: productTitle,
  author: 'H2 FCEV',
  license: 'UNLICENSED',
  private: true,
  type: 'module',
  main: 'main.js',
}, null, 2) + '\n')

const audit = await auditRenderer()
if (audit.blockers.length > 0) {
  console.error('\nOffline audit found blocking problems:\n- ' + audit.blockers.join('\n- '))
  process.exit(1)
}
console.log(`\nOffline audit: ${audit.files} files, no blocking network dependencies.`)

if (!packageApp) process.exit(0)

// Package from the locally installed Electron (electron@44 downloads its binary on demand, not on npm install).
const electronDist = path.join(root, 'node_modules', 'electron', 'dist')
if (!existsSync(path.join(electronDist, 'electron.exe'))) {
  console.log('\n> downloading the Electron runtime')
  const result = spawnSync(process.execPath, [path.join(root, 'node_modules', 'electron', 'install.js')], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) throw new Error('Could not download the Electron runtime')
}

const { build, Platform } = await import('electron-builder')
await rm(packagerOutDir, { recursive: true, force: true })
const icon = path.join(resourcesDir, 'icon.png')
await build({
  targets: Platform.WINDOWS.createTarget(['portable'], 1 /* Arch.x64 */),
  projectDir: root,
  config: {
    appId: 'com.h2fcev.offline-presentation',
    productName: 'H2 FCEV Offline',
    copyright: `© ${new Date().getFullYear()} H2 FCEV`,
    electronVersion,
    electronDist,
    directories: { app: appDir, output: packagerOutDir, buildResources: resourcesDir },
    // Vite already bundled every dependency into renderer/; never ship the project's node_modules.
    files: ['**/*', '!node_modules{,/**/*}'],
    asar: true,
    npmRebuild: false,
    electronLanguages: ['en-US', 'th'],
    // Harden the shipped binary: it can only run this app.asar, never act as a generic Node.js runtime.
    electronFuses: {
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      onlyLoadAppFromAsar: true,
    },
    win: { ...(existsSync(icon) ? { icon } : {}), artifactName: exeName },
    portable: { artifactName: exeName },
    publish: null,
  },
})

const exePath = path.join(packagerOutDir, exeName)
if (!existsSync(exePath)) throw new Error(`electron-builder finished but ${exeName} was not found in ${packagerOutDir}`)
const { listPackage } = await import('@electron/asar')
const packaged = listPackage(path.join(packagerOutDir, 'win-unpacked', 'resources', 'app.asar'), {}).map((file) => file.replaceAll('\\', '/'))
const unexpected = packaged.filter((file) => !/^\/(renderer(\/|$)|main\.js$|package\.json$)/.test(file))
if (unexpected.length > 0) throw new Error(`Unexpected files in app.asar:\n${unexpected.slice(0, 20).join('\n')}`)
console.log(`app.asar: ${packaged.length} entries (renderer, main.js, package.json only)`)
console.log(`\nPortable executable: ${path.relative(root, exePath)}`)
