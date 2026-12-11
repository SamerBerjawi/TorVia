import type { Preferences } from '@/api/preferences'

/**
 * Switching Web UIs from Settings (verified live on qBittorrent 5.0.5).
 * qBittorrent applies `alternative_webui_enabled` / `alternative_webui_path` at once: the next page load comes from the
 * new place. A folder without a Web UI makes every page fail (HTTP 500 "Unacceptable file type"), which locks the user
 * out of the browser UI, so a new folder is checked with `app/getDirectoryContent` (qBittorrent ≥ 5.0) before saving.
 * The built-in Web UI is always there, so switching to it needs no check.
 */
export const WEBUI_ENABLED = 'alternative_webui_enabled'
export const WEBUI_PATH = 'alternative_webui_path'

export type WebUITarget = { kind: 'builtin' } | { kind: 'folder'; path: string }

/** The Web UI these preferences serve, or null when the server doesn't report the keys. */
export function webUITarget(prefs: Preferences): WebUITarget | null {
  const enabled = prefs[WEBUI_ENABLED]
  const path = prefs[WEBUI_PATH]
  if (typeof enabled !== 'boolean' || typeof path !== 'string') return null
  return enabled ? { kind: 'folder', path: path.trim() } : { kind: 'builtin' }
}

const trimEnd = (path: string) => path.replace(/[\\/]+$/, '')
const samePath = (a: string, b: string) => trimEnd(a) === trimEnd(b)

/** Where the next page load comes from once `draft` is saved, or null when it stays the same Web UI. */
export function webUISwitch(original: Preferences, draft: Preferences): WebUITarget | null {
  const was = webUITarget(original)
  const next = webUITarget(draft)
  if (!was || !next) return null
  if (next.kind === 'builtin') return was.kind === 'builtin' ? null : next
  return was.kind === 'folder' && samePath(was.path, next.path) ? null : next
}

/** The folder whose `index.html` qBittorrent serves on the sign-in page (and falls back to when signed in). */
export const publicFolder = (path: string): string => `${trimEnd(path.trim())}/public`

/**
 * Judges `app/getDirectoryContent` on `publicFolder(path)`: the files it listed, or the refusal status
 * (404 = no such folder, 400 = not an absolute path). Returns why the folder can't be used, or null when it can.
 */
export function webUIFolderProblem(listing: readonly string[] | 400 | 404): string | null {
  if (listing === 400) return 'Enter the full path of the folder, as qBittorrent sees it (for example /config/vuetorrent)'
  if (listing === 404) return 'No Web UI here: this folder, or the “public” folder inside it, doesn’t exist on the qBittorrent machine'
  return listing.some((f) => f.split(/[\\/]/).pop() === 'index.html') ? null : 'No Web UI here: “public/index.html” is missing in this folder'
}

/** Wording of the confirmation before switching; `current` is where this page came from, so the way back can be shown. */
export function switchPrompt(target: WebUITarget, current: WebUITarget | null): { title: string; body: string } {
  const home = current?.kind === 'folder' && current.path !== '' ? current.path : null
  if (target.kind === 'builtin') {
    return {
      title: 'Switch to qBittorrent’s built-in Web UI?',
      body: `Your changes are saved and this page reloads into qBittorrent’s own Web UI.${home ? ` To come back, open Tools → Options → Web UI there, tick “Use alternative WebUI” and set “Files location” to ${home}.` : ''}`,
    }
  }
  return {
    title: 'Switch to another Web UI?',
    body: `Torvia found a Web UI in ${target.path}. Your changes are saved and this page reloads into it.${home ? ` To come back, set its alternative Web UI folder (“Files location” in qBittorrent’s options) to ${home}.` : ''}`,
  }
}
