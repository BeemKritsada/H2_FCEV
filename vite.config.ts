import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const configuredBase = process.env.APP_BASE_PATH ?? '/'
const pathSegment = configuredBase.replace(/^\/+|\/+$/g, '')
const base = configuredBase === './' ? './' : pathSegment.length > 0 ? '/' + pathSegment + '/' : '/'
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop'
  const offlineBrowser = mode === 'offline-browser'
  return {
    base: desktop ? '/' : offlineBrowser ? './' : base,
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_BUILD_DATE__: JSON.stringify(new Date().toISOString()),
      __OFFLINE_EDITION__: JSON.stringify(desktop || offlineBrowser),
    },
    build: {
      outDir: desktop ? 'build/desktop-app/renderer' : offlineBrowser ? 'build/browser-offline' : 'dist',
      emptyOutDir: true,
      sourcemap: false,
      // A file:// page can run an inline module. Its lazy imports must be in the same bundle.
      ...(offlineBrowser && { modulePreload: false, rolldownOptions: { output: { codeSplitting: false } } }),
    },
  }
})
