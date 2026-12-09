// Electron wrapper for the H2 FCEV offline presentation.
// It serves the prebuilt renderer (build/desktop-app/renderer) from a private app:// origin,
// blocks every network request, and keeps Node.js out of the renderer.
import { app, BrowserWindow, Menu, protocol, session, shell } from 'electron'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_TITLE = 'H2 FCEV for Logistics in China'
const SCHEME = 'app'
const HOST = 'presentation'
const ORIGIN = `${SCHEME}://${HOST}`
const rendererRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), 'renderer')

const mimeTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.ktx2': 'image/ktx2',
  '.hdr': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

// Only packaged presentation files may run; inline styles are needed by GSAP/React style props.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-src 'none'",
].join('; ')

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
])

const notFound = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } })

/** Maps app://presentation/<path> to a file inside rendererRoot, refusing anything that escapes it. */
async function serveRendererFile(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (url.host !== HOST) return notFound()
  let relative: string
  try {
    relative = decodeURIComponent(url.pathname)
  } catch {
    return notFound()
  }
  if (relative.includes('\0')) return notFound()
  if (relative === '/' || relative === '') relative = '/index.html'
  const filePath = path.resolve(rendererRoot, `.${relative}`)
  const fromRoot = path.relative(rendererRoot, filePath)
  if (!fromRoot || fromRoot.startsWith('..') || path.isAbsolute(fromRoot)) return notFound()
  try {
    if (!(await stat(filePath)).isFile()) return notFound()
    const body = await readFile(filePath)
    const headers: Record<string, string> = {
      'content-type': mimeTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
    }
    if (filePath.endsWith('.html')) headers['content-security-policy'] = contentSecurityPolicy
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers })
  } catch {
    return notFound()
  }
}

const isAppUrl = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === `${SCHEME}:` && url.host === HOST
  } catch {
    return false
  }
}

const isExternalWebLink = (value: string) => /^https?:\/\//i.test(value)

function lockDownSession() {
  const ses = session.defaultSession
  // The presentation must never depend on the network: cancel everything that is not packaged content.
  ses.webRequest.onBeforeRequest((details, callback) => {
    const allowed = /^(app|data|blob|devtools|chrome-extension):/i.test(details.url) && (!details.url.startsWith(`${SCHEME}:`) || isAppUrl(details.url))
    callback({ cancel: !allowed })
  })
  ses.setPermissionRequestHandler((_contents, permission, callback) => callback(permission === 'fullscreen'))
  ses.setPermissionCheckHandler((_contents, permission) => permission === 'fullscreen')
  ses.on('will-download', (event) => event.preventDefault())
}

function createWindow() {
  const win = new BrowserWindow({
    title: APP_TITLE,
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    center: true,
    show: false,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  })

  win.on('page-title-updated', (event) => event.preventDefault())
  win.once('ready-to-show', () => win.show())

  const contents = win.webContents
  contents.on('will-navigate', (event, url) => { if (!isAppUrl(url)) event.preventDefault() })
  contents.on('will-redirect', (event, url) => { if (!isAppUrl(url)) event.preventDefault() })
  contents.on('will-attach-webview', (event) => event.preventDefault())
  // Source citations are optional references: open them in the default browser, never inside the app.
  contents.setWindowOpenHandler(({ url }) => {
    if (isExternalWebLink(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // No menu bar means no default F11 accelerator. Toggle the presentation's own fullscreen (same as its
  // header button), so the auto-hiding header and Esc-to-exit behave exactly as in the browser.
  contents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.alt && !input.control && !input.meta) {
      event.preventDefault()
      void contents.executeJavaScript(
        "document.fullscreenElement ? document.exitFullscreen() : document.querySelector('.presentation-app')?.requestFullscreen()",
        true,
      ).catch(() => undefined)
    }
  })

  void win.loadURL(`${ORIGIN}/index.html`)
  return win
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event, url) => { if (!isAppUrl(url)) event.preventDefault() })
  })

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    protocol.handle(SCHEME, serveRendererFile)
    lockDownSession()
    createWindow()
  })

  app.on('window-all-closed', () => app.quit())
}
