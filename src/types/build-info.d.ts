declare const __APP_VERSION__: string
declare const __APP_BUILD_DATE__: string
declare const __OFFLINE_EDITION__: boolean

interface ImportMetaEnv {
  /** Optional override for the offline ZIP URL (absolute, or relative to the site base). */
  readonly VITE_OFFLINE_DOWNLOAD_URL?: string
  /** Optional override for the release metadata JSON URL. */
  readonly VITE_OFFLINE_RELEASE_URL?: string
}
