import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { preferencesApi, type Preferences } from '@/api/preferences'
import { ApiError } from '@/api/transport'
import { appApi } from '@/api/torrents'
import { publicFolder, switchPrompt, WEBUI_PATH, webUIFolderProblem, webUISwitch, webUITarget } from '@/domain/webui'
import { diffPrefs, fromDisplay, idleMinutes, idleSeconds, IDLE_DEFAULT_SECONDS, isActive, SECTIONS, toDisplay, validateField, visibleFields, type Field } from '@/domain/settingsSchema'
import { run } from '../actions/run'
import { openDialog } from '../dialogs/dialogStore'
import { notifyError } from '../feedback/toast'
import { AppearancePicker } from '../components/AppearancePicker'
import { LibrarySection } from './LibrarySection'
import { CURRENT_VERSION, availableUpdate, checkForUpdates, setUpdateChecks, useUpdates } from '../updates'
import { setNotifyMode, systemNotificationsAvailable, useNotifyMode, type NotifyMode } from '../notifications'
import { Page } from '../components/Page'

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; prefs: Preferences }

/** Why a Web UI folder can't be used (see domain/webui.ts), or null when it holds one. Other failures throw: nothing is saved then. */
async function webUIFolderCheck(path: string): Promise<string | null> {
  try {
    return webUIFolderProblem(await appApi.directoryContent(publicFolder(path), 'files'))
  } catch (e) {
    if (e instanceof ApiError && (e.status === 400 || e.status === 404)) return webUIFolderProblem(e.status)
    throw e
  }
}

/** Load the root page again (dropping the hash route): qBittorrent now serves it from the newly chosen Web UI. */
const reloadIntoNewWebUI = () => window.location.replace(window.location.pathname + window.location.search)

function FieldRow({ field, value, disabled, error, onChange }: { field: Field; value: string | number | boolean | undefined; disabled: boolean; error: string | null; onChange: (v: string | number | boolean) => void }) {
  const id = useId()
  const hint = `${id}-hint`
  const describedBy = error ? `${hint} ${id}-err` : field.help ? hint : undefined
  let control: React.ReactNode
  if (field.type === 'timeout') {
    const seconds = typeof value === 'number' ? value : Number.NaN
    const never = Number.isFinite(seconds) && seconds <= 0
    const minutes = Number.isFinite(seconds) ? idleMinutes(seconds) : null
    control = (
      <span className="setting__idle">
        <span className="setting__num">
          <input id={id} type="number" inputMode="decimal" min={1} step={1} value={never || minutes === null ? '' : minutes} placeholder={never ? 'Never' : undefined} disabled={disabled || never}
            aria-invalid={error ? true : undefined} aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.value === '' ? Number.NaN : idleSeconds(e.target.valueAsNumber))} />
          <span className="muted">minutes</span>
        </span>
        <label className="setting__never">
          <input type="checkbox" role="switch" className="switch" aria-label="Never sign out" checked={never} disabled={disabled}
            onChange={(e) => onChange(e.target.checked ? 0 : IDLE_DEFAULT_SECONDS)} />
          Never sign out
        </label>
      </span>
    )
  } else if (field.type === 'bool') {
    control = <input id={id} type="checkbox" className="switch" role="switch" checked={value === true} disabled={disabled} aria-describedby={describedBy} onChange={(e) => onChange(e.target.checked)} />
  } else if (field.type === 'select') {
    control = (
      <select id={id} value={String(value ?? '')} disabled={disabled} aria-describedby={describedBy} onChange={(e) => onChange(typeof field.options?.[0]?.value === 'number' ? Number(e.target.value) : e.target.value)}>
        {field.options?.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
      </select>
    )
  } else if (field.type === 'text') {
    control = <input id={id} type="text" value={String(value ?? '')} disabled={disabled} aria-invalid={error ? true : undefined} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
  } else {
    const shown = typeof value === 'number' && Number.isFinite(value) ? toDisplay(field, value) : ''
    control = (
      <span className="setting__num">
        <input
          id={id} type="number" inputMode="decimal" value={shown} disabled={disabled} step={field.type === 'float' ? 0.1 : 1}
          aria-invalid={error ? true : undefined} aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value === '' ? Number.NaN : fromDisplay(field, e.target.valueAsNumber))}
        />
        {field.unit && <span className="muted">{field.unit}</span>}
      </span>
    )
  }
  return (
    <div className="setting" data-disabled={disabled || undefined}>
      <label className="setting__label" htmlFor={id}>
        {field.label}
        {field.help && <span id={hint} className="setting__help">{field.help}</span>}
      </label>
      <div className="setting__control">
        {control}
        {error && <span id={`${id}-err`} className="setting__error" role="alert">{error}</span>}
      </div>
    </div>
  )
}

function AppearanceSection() {
  const notify = useNotifyMode()
  return (
    <section className="settings__section" aria-labelledby="sec-appearance" data-section="appearance">
      <h2 id="sec-appearance">Appearance</h2>
      <p className="settings__note">Pick a style and a mode. Saved in this browser only; also available from the Appearance button and the command palette (Ctrl/⌘ K).</p>
      <div className="appearance-pick"><AppearancePicker describe /></div>
      <div className="setting">
        <label className="setting__label" htmlFor="set-notify">
          When a download finishes
          <span className="setting__help">{systemNotificationsAvailable() ? 'System notifications need your browser’s permission.' : 'System notifications need HTTPS or localhost, so only in-page messages are available here.'}</span>
        </label>
        <div className="setting__control">
          <select id="set-notify" value={notify} onChange={(e) => void setNotifyMode(e.target.value as NotifyMode)}>
            <option value="off">Do nothing</option>
            <option value="toast">Show a message in Torvia</option>
            {systemNotificationsAvailable() && <option value="system">Send a system notification</option>}
          </select>
        </div>
      </div>
    </section>
  )
}

function AboutSection() {
  const u = useUpdates()
  const update = availableUpdate(u)
  const status = !u.enabled ? 'Update checks are off.'
    : u.checking ? 'Checking…'
    : u.error ? `Couldn’t check: ${u.error}. Will retry next time Torvia opens.`
    : update ? `Torvia ${update.version} is available.`
    : u.checkedAt ? `Up to date. Last checked ${new Date(u.checkedAt).toLocaleString()}.`
    : 'Not checked yet.'
  return (
    <section className="settings__section" aria-labelledby="sec-about" data-section="about">
      <h2 id="sec-about">About Torvia</h2>
      <div className="setting">
        <div className="setting__label">Version {CURRENT_VERSION}<span className="setting__help" role="status">{status}{update && <> <a href={update.url} target="_blank" rel="noopener noreferrer">What’s new and how to update</a></>}</span></div>
        <div className="setting__control"><button type="button" className="btn" disabled={!u.enabled || u.checking} onClick={() => void checkForUpdates(true)}>Check now</button></div>
      </div>
      <div className="setting">
        <label className="setting__label" htmlFor="set-updates">
          Tell me when a new version is released
          <span className="setting__help">Torvia asks GitHub’s public releases page once a day. Nothing else leaves your network: no account, cookies, referrer or tracking. Your IP address is visible to GitHub as for any request.</span>
        </label>
        <div className="setting__control"><input id="set-updates" type="checkbox" role="switch" className="switch" checked={u.enabled} onChange={(e) => setUpdateChecks(e.target.checked)} /></div>
      </div>
    </section>
  )
}

/** qBittorrent preferences, driven by domain/settingsSchema.ts. Only keys the server reports are shown. */
export default function SettingsView() {
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [draft, setDraft] = useState<Preferences>({})
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  /** A Web UI folder the server check refused; shown on the folder field until the path changes. */
  const [folderProblem, setFolderProblem] = useState<{ path: string; message: string } | null>(null)

  const fetchPrefs = useCallback(async (signal?: AbortSignal) => {
    try {
      const prefs = await preferencesApi.get(signal)
      if (signal?.aborted) return
      setLoad({ status: 'ready', prefs })
      setDraft(prefs)
    } catch (e) {
      if (signal?.aborted) return
      setLoad({ status: 'error', message: e instanceof ApiError ? e.message : 'Could not load settings' })
    }
  }, [])
  useEffect(() => {
    const ctl = new AbortController()
    void fetchPrefs(ctl.signal)
    return () => ctl.abort()
  }, [fetchPrefs])

  const prefs = load.status === 'ready' ? load.prefs : null
  const fields = useMemo(() => (prefs ? visibleFields(prefs, query) : []), [prefs, query])
  const changes = prefs ? diffPrefs(prefs, draft) : {}
  const changed = Object.keys(changes)
  const errors = new Map<string, string>()
  for (const f of fields) {
    if (!(f.key in changes)) continue
    const e = validateField(f, draft[f.key])
    if (e) errors.set(f.key, e)
  }
  const webUI = prefs ? webUISwitch(prefs, draft) : null
  if (folderProblem && webUI?.kind === 'folder' && webUI.path === folderProblem.path && !errors.has(WEBUI_PATH)) errors.set(WEBUI_PATH, folderProblem.message)

  if (load.status === 'loading') return <Page title="Settings"><p className="panel__empty" role="status">Loading settings…</p></Page>
  if (load.status === 'error') {
    return (
      <Page title="Settings">
        <div className="panel__empty" role="alert">
          <p>{load.message}</p>
          <button type="button" className="btn" onClick={() => { setLoad({ status: 'loading' }); void fetchPrefs() }}>Try again</button>
        </div>
      </Page>
    )
  }

  const send = () => run(() => preferencesApi.set(changes), { success: `Saved ${changed.length} ${changed.length === 1 ? 'setting' : 'settings'}`, failure: 'Could not save settings' })
  const save = async () => {
    if (webUI) return switchWebUI(webUI)
    setSaving(true)
    if (await send()) await fetchPrefs()
    setSaving(false)
  }
  /** Changing the served Web UI: refuse a folder without one (it would lock the user out), confirm with the way back, save, reload. */
  const switchWebUI = async (target: NonNullable<typeof webUI>) => {
    if (target.kind === 'folder') {
      setSaving(true)
      let problem: string | null
      try {
        problem = await webUIFolderCheck(target.path)
      } catch (e) {
        notifyError('Could not check the Web UI folder, so nothing was saved', e)
        setSaving(false)
        return
      }
      setSaving(false)
      if (problem) { setFolderProblem({ path: target.path, message: problem }); return }
    }
    openDialog({
      kind: 'confirm', ...switchPrompt(target, prefs ? webUITarget(prefs) : null), confirmLabel: 'Save and switch',
      onConfirm: async () => {
        setSaving(true)
        if (await send()) reloadIntoNewWebUI()
        else setSaving(false)
      },
    })
  }

  return (
    <Page title="Settings" className="settings" actions={<input type="search" className="page__search" placeholder="Search settings" aria-label="Search settings" value={query} onChange={(e) => setQuery(e.target.value)} />}>
      <div className="settings__layout">
        <nav className="settings__nav" aria-label="Settings sections">
          {[...(query.trim() === '' ? [{ id: 'appearance', label: 'Appearance' }] : []), ...SECTIONS.filter((s) => fields.some((f) => f.section === s.id)), ...(query.trim() === '' ? [{ id: 'library', label: 'Categories & tags' }, { id: 'about', label: 'About' }] : [])].map((s) => <a key={s.id} href={`#/settings/${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`sec-${s.id}`)?.scrollIntoView({ block: 'start' }) }}>{s.label}</a>)}
        </nav>
        <div className="settings__body">
          {query.trim() === '' && <AppearanceSection />}
          {SECTIONS.map((s) => {
            const list = fields.filter((f) => f.section === s.id)
            if (list.length === 0) return null
            return (
              <section key={s.id} className="settings__section" aria-labelledby={`sec-${s.id}`} data-section={s.id}>
                <h2 id={`sec-${s.id}`}>{s.label}</h2>
                {list.map((f) => (
                  <FieldRow key={f.key} field={f} value={draft[f.key]} disabled={saving || !isActive(f, draft)} error={errors.get(f.key) ?? null} onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} />
                ))}
              </section>
            )
          })}
          {query.trim() === '' && <LibrarySection />}
          {query.trim() === '' && <AboutSection />}
          {fields.length === 0 && <p className="panel__empty">No settings match “{query}”.</p>}
          <p className="settings__note">Web UI port, credentials and certificates are not editable here, so a typo can’t lock you out. Change them in qBittorrent itself.</p>
        </div>
      </div>
      {changed.length > 0 && (
        <div className="settings__bar" role="region" aria-label="Unsaved changes">
          <span>{changed.length} unsaved {changed.length === 1 ? 'change' : 'changes'}{errors.size > 0 && ` · ${errors.size} to fix`}</span>
          <button type="button" className="btn" disabled={saving} onClick={() => setDraft(prefs ?? {})}>Discard</button>
          <button type="button" className="btn btn--accent" disabled={saving || errors.size > 0} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      )}
    </Page>
  )
}
