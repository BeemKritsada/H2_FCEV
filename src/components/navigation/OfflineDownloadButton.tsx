import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Shape of downloads/offline-release.json, staged by scripts/offline/stage.mjs. */
interface OfflineRelease {
  version: string
  buildDate: string
  platform: string
  fileName: string
  sizeBytes: number
}

type ReleaseState = { status: 'checking' } | { status: 'unavailable' } | { status: 'available'; release: OfflineRelease; downloadUrl: string }

const resolveUrl = (configured: string | undefined, fallback: string) => {
  const value = configured?.trim() || fallback
  return /^(https?:)?\//.test(value) ? value : `${import.meta.env.BASE_URL}${value}`
}

const releaseUrl = resolveUrl(import.meta.env.VITE_OFFLINE_RELEASE_URL, 'downloads/offline-release.json')

const isRelease = (value: unknown): value is OfflineRelease => {
  const item = value as Partial<OfflineRelease> | null
  return typeof item?.version === 'string' && typeof item.platform === 'string'
    && typeof item.fileName === 'string' && /^[\w.-]+\.zip$/i.test(item.fileName)
    && typeof item.sizeBytes === 'number' && item.sizeBytes > 0
}

// Only offer an active link once both the metadata and the selected file respond.
async function loadRelease(signal: AbortSignal): Promise<ReleaseState> {
  try {
    const metadata = await fetch(releaseUrl, { cache: 'no-cache', signal })
    if (!metadata.ok) return { status: 'unavailable' }
    const release: unknown = await metadata.json()
    if (!isRelease(release)) return { status: 'unavailable' }
    const downloadUrl = new URL(resolveUrl(import.meta.env.VITE_OFFLINE_DOWNLOAD_URL, `downloads/${release.fileName}`), document.baseURI)
    downloadUrl.searchParams.set('v', release.version)
    const file = await fetch(downloadUrl, { method: 'HEAD', cache: 'no-cache', signal })
    const contentLength = file.headers.get('content-length')
    const validSize = contentLength === null || Number(contentLength) === release.sizeBytes
    return file.ok && validSize ? { status: 'available', release, downloadUrl: downloadUrl.href } : { status: 'unavailable' }
  } catch {
    return { status: 'unavailable' }
  }
}

export function OfflineDownloadButton() {
  const { t, i18n } = useTranslation()
  const [state, setState] = useState<ReleaseState>({ status: 'checking' })

  useEffect(() => {
    const controller = new AbortController()
    void loadRelease(controller.signal).then((next) => { if (!controller.signal.aborted) setState(next) })
    return () => controller.abort()
  }, [])

  const label = t('offlineDownload.label')

  if (state.status !== 'available') {
    const reason = t(state.status === 'checking' ? 'offlineDownload.checking' : 'offlineDownload.unavailable')
    return (
      <span className="offline-download is-unavailable" role="link" aria-disabled="true" aria-label={`${label} — ${reason}`} title={reason}>
        <Download aria-hidden="true" size={16} strokeWidth={1.8} />
        <span className="offline-download__label">{label}</span>
      </span>
    )
  }

  const { release, downloadUrl } = state
  const size = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }).format(release.sizeBytes / 1024 / 1024)
  const details = `v${release.version} · ${size} MB · ${release.platform}`
  const description = t('offlineDownload.available', { details })

  return (
    <a className="offline-download" href={downloadUrl} download={release.fileName} aria-label={description} title={description}>
      <Download aria-hidden="true" size={16} strokeWidth={1.8} />
      <span className="offline-download__label">{label}</span>
    </a>
  )
}
