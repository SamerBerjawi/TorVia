import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { preferencesApi, type Preferences } from '@/api/preferences'
import { rssApi, type RssRule } from '@/api/rss'
import { torrentsApi } from '@/api/torrents'
import { ApiError } from '@/api/transport'
import {
  applyRuleForm, articlesOf, downloadLink, feedNameFromUrl, flattenFeeds, flattenTree, joinPath, parentPath, parseMatches, parseRssTree,
  ruleDefinition, ruleForm, sameRuleForm, validateFeedName, type RssNode, type RuleForm,
} from '@/domain/rss'
import { newLabels, parseTagNames, validateCategoryName, validateRuleName, validateTagName } from '@/domain/labels'
import { run } from '../actions/run'
import { Icon } from '../components/Icon'
import { CategoryPicker, TagPicker } from '../components/LabelPicker'
import { openDialog } from '../dialogs/dialogStore'
import { DeleteIcon, RefreshIcon, RssIcon } from '../icons'
import { useEngine } from '../store'
import { Page } from '../components/Page'

type Tab = 'feeds' | 'rules'

/** Polls `load` every `ms`; `reload()` forces an immediate fetch (used after every mutation). */
function usePolled<T>(load: (s: AbortSignal) => Promise<T>, ms: number) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; data: T }>({ status: 'loading' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const go = async () => {
      try {
        const data = await load(ctl.signal)
        if (!ctl.signal.aborted) setState({ status: 'ok', data })
      } catch (e) {
        if (!ctl.signal.aborted) setState({ status: 'error', message: e instanceof ApiError ? e.message : 'Could not load RSS data' })
      }
      if (!ctl.signal.aborted) timer = setTimeout(() => void go(), document.hidden ? ms * 4 : ms)
    }
    void go()
    return () => { ctl.abort(); if (timer) clearTimeout(timer) }
  }, [load, ms, tick])
  return { state, reload: useCallback(() => setTick((n) => n + 1), []) }
}

export default function RssView() {
  const [tab, setTab] = useState<Tab>('feeds')
  return (
    <Page
      title="RSS" fill className="rss"
      actions={(
        <div className="tabs tabs--inline" role="tablist" aria-label="RSS sections">
          {(['feeds', 'rules'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} aria-controls={`rss-${t}`} onClick={() => setTab(t)}>{t === 'feeds' ? 'Feeds & articles' : 'Download rules'}</button>
          ))}
        </div>
      )}
    >
      <RssSwitches />
      <div role="tabpanel" id={`rss-${tab}`} className="rss__body">
        {tab === 'feeds' ? <FeedsTab /> : <RulesTab />}
      </div>
    </Page>
  )
}

/** qBittorrent's two RSS master switches (also in Settings → RSS). Rules do nothing while auto-downloading is off. */
function RssSwitches() {
  const [prefs, setPrefs] = useState<{ status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; data: Preferences }>({ status: 'loading' })
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    try {
      setPrefs({ status: 'ok', data: await preferencesApi.get() })
    } catch (e) {
      setPrefs({ status: 'error', message: e instanceof ApiError ? e.message : 'Could not load RSS settings' })
    }
  }, [])
  useEffect(() => { void load() }, [load])
  if (prefs.status === 'loading') return null
  if (prefs.status === 'error') return <p className="rss__prefs muted" role="alert">{prefs.message}</p>
  const fetching = prefs.data['rss_processing_enabled']
  const auto = prefs.data['rss_auto_downloading_enabled']
  const every = prefs.data['rss_refresh_interval']
  if (typeof fetching !== 'boolean' || typeof auto !== 'boolean') return null
  const set = async (patch: Preferences, success: string) => {
    setBusy(true)
    if (await run(() => preferencesApi.set(patch), { success, failure: 'Could not change the RSS setting' })) await load()
    setBusy(false)
  }
  return (
    <div className="rss__prefs" role="group" aria-label="RSS automation">
      <label>
        <input type="checkbox" role="switch" className="switch" checked={fetching} disabled={busy}
          onChange={(e) => void set({ rss_processing_enabled: e.target.checked }, e.target.checked ? 'Feeds are now fetched automatically' : 'Feeds are no longer fetched automatically')} />
        Fetch feeds automatically
      </label>
      {fetching && typeof every === 'number' && <span className="muted">every {every} min</span>}
      <label>
        <input type="checkbox" role="switch" className="switch" checked={auto} disabled={busy}
          onChange={(e) => {
            if (!e.target.checked) { void set({ rss_auto_downloading_enabled: false }, 'Automatic RSS downloading is off'); return }
            // qBittorrent queues every unread article on enabling (rss_autodownloader.cpp resetProcessingQueue): say so first.
            openDialog({
              kind: 'confirm', title: 'Download matching articles automatically?', confirmLabel: 'Turn on',
              body: 'qBittorrent starts right away with every unread article your enabled rules match, then checks each new article. Each rule’s “Matching articles” list shows what that includes.',
              onConfirm: () => set({ rss_auto_downloading_enabled: true }, 'Matching articles are now downloaded automatically'),
            })
          }} />
        Download matching articles automatically
      </label>
      {auto && !fetching && <span className="rss__warn" role="status">Feeds aren’t fetched automatically, so rules won’t see new articles: turn on fetching too.</span>}
      <span className="rss__spacer" />
      <a href="#/settings" className="muted">More in Settings</a>
    </div>
  )
}

function FeedsTab() {
  const load = useCallback((s: AbortSignal) => rssApi.items(s), [])
  const { state, reload } = usePolled(load, 20_000)
  const tree = useMemo(() => (state.status === 'ok' ? parseRssTree(state.data) : []), [state])
  const nodes = useMemo(() => flattenTree(tree), [tree])
  const [selected, setSelected] = useState<string | null>(null)
  const node = nodes.find((n) => n.path === selected)
  const articles = useMemo(() => articlesOf(node, tree), [node, tree])
  // While qBittorrent is fetching a feed (just added or refreshed), look again soon instead of at the next 20 s poll.
  const fetching = tree.some((n) => n.loading)
  useEffect(() => {
    if (!fetching) return
    const t = setTimeout(reload, 1500)
    return () => clearTimeout(t)
  }, [fetching, tree, reload])
  const [url, setUrl] = useState('')
  const [feedName, setFeedName] = useState('')
  const [folder, setFolder] = useState('')
  const [folderName, setFolderName] = useState('')
  /** Inline rename of the selected feed or folder. */
  const [rename, setRename] = useState<{ path: string; name: string } | null>(null)

  const act = (fn: () => Promise<unknown>, success: string, failure: string) => run(fn, { success, failure }).then((ok) => { if (ok) reload(); return ok })
  const namesIn = (parent: string, except?: string) => nodes.filter((n) => parentPath(n.path) === parent && n.path !== except).map((n) => n.name)

  const u = url.trim()
  const urlBad = u !== '' && !/^https?:\/\/\S+$/i.test(u)
  const name = feedName.trim() || (urlBad || u === '' ? '' : feedNameFromUrl(u))
  const nameError = feedName.trim() === '' && name === '' ? null : validateFeedName(name, namesIn(folder.trim()))
  const addFeed = (e: React.FormEvent) => {
    e.preventDefault()
    if (u === '' || urlBad || nameError) return
    const path = joinPath(folder.trim(), name)
    // qBittorrent doesn't fetch a new feed while automatic fetching is off (verified on 5.3): fetch it once so it isn't empty.
    void act(async () => { await rssApi.addFeed(u, path); await rssApi.refreshItem(path) }, `Added feed ${name}`, 'Could not add feed').then((ok) => { if (ok) { setUrl(''); setFeedName(''); setSelected(path) } })
  }
  const renaming = rename && node && rename.path === node.path ? rename : null
  const renameError = renaming && node ? validateFeedName(renaming.name, namesIn(parentPath(node.path), node.path)) : null
  const submitRename = (e: React.FormEvent) => {
    e.preventDefault()
    if (!renaming || !node || renameError) return
    const next = renaming.name.trim()
    if (next === node.name) { setRename(null); return }
    const dest = joinPath(parentPath(node.path), next)
    void act(() => rssApi.moveItem(node.path, dest), `Renamed to ${next}`, 'Could not rename').then((ok) => { if (ok) { setRename(null); setSelected(dest) } })
  }

  if (state.status === 'loading') return <p className="panel__empty" role="status">Loading feeds…</p>
  if (state.status === 'error') return <p className="panel__empty" role="alert">{state.message}</p>

  return (
    <div className="rss__split">
      <div className="rss__tree">
        <form className="rss__add" onSubmit={addFeed}>
          <input aria-label="Feed URL" placeholder="https://example.org/feed.xml" value={url} aria-invalid={urlBad || undefined} onChange={(e) => setUrl(e.target.value)} />
          <input aria-label="Feed name (optional)" placeholder={u && !urlBad ? feedNameFromUrl(u) : 'Name (optional)'} value={feedName} aria-invalid={nameError ? true : undefined} onChange={(e) => setFeedName(e.target.value)} />
          <input aria-label="Folder (optional)" placeholder="Folder (optional)" value={folder} onChange={(e) => setFolder(e.target.value)} />
          <button type="submit" className="btn btn--accent" disabled={u === '' || urlBad || nameError !== null}>Add feed</button>
          {nameError && <span className="setting__error" role="alert">{nameError}</span>}
        </form>
        <form className="rss__add" onSubmit={(e) => { e.preventDefault(); const n = folderName.trim(); if (n && !validateFeedName(n, namesIn(''))) void act(() => rssApi.addFolder(n), `Created folder ${n}`, 'Could not create folder').then((ok) => ok && setFolderName('')) }}>
          <input aria-label="New folder name" placeholder="New folder" value={folderName} onChange={(e) => setFolderName(e.target.value)} />
          <button type="submit" className="btn" disabled={folderName.trim() === '' || validateFeedName(folderName, namesIn('')) !== null}>Add folder</button>
        </form>
        <ul className="rss__list" aria-label="Feeds">
          <li><button type="button" className="navitem" aria-current={selected === null || undefined} onClick={() => setSelected(null)}><Icon icon={RssIcon} size={16} /><span className="navitem__label">All articles</span><span className="navitem__count">{tree.reduce((n, t) => n + t.unread, 0)}</span></button></li>
          {nodes.map((n) => (
            <li key={n.path} style={{ paddingLeft: n.depth * 14 }}>
              <button type="button" className="navitem" aria-current={selected === n.path || undefined} onClick={() => setSelected(n.path)}>
                <Icon icon={RssIcon} size={16} /><span className="navitem__label">{n.name}</span><span className="navitem__count">{n.unread}</span>
              </button>
            </li>
          ))}
        </ul>
        {tree.length === 0 && <p className="muted">No feeds yet. Add an RSS or Atom URL above.</p>}
      </div>
      <section className="rss__articles" aria-label="Articles">
        <div className="rss__actions">
          {renaming && node ? (
            <form className="rss__rename" onSubmit={submitRename}>
              <input aria-label={`New name for ${node.name}`} value={renaming.name} autoFocus aria-invalid={renameError ? true : undefined} onChange={(e) => setRename({ path: node.path, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setRename(null) }} />
              <button type="submit" className="btn btn--accent" disabled={renameError !== null}>Save name</button>
              <button type="button" className="btn" onClick={() => setRename(null)}>Cancel</button>
              {renameError && <span className="setting__error" role="alert">{renameError}</span>}
            </form>
          ) : (
            <>
              <strong>{node?.name ?? 'All articles'}</strong>
              <span className="muted">{articles.length} articles</span>
            </>
          )}
          <span className="rss__spacer" />
          <button type="button" className="btn" disabled={!node && flattenFeeds(tree).length === 0} onClick={() => {
            const targets = node ? [node.path] : flattenFeeds(tree).map((f) => f.path)
            void act(() => Promise.all(targets.map((p) => rssApi.refreshItem(p))), 'Refreshing…', 'Could not refresh')
          }}><Icon icon={RefreshIcon} size={14} />Refresh</button>
          <button type="button" className="btn" disabled={!node || node.unread === 0} onClick={() => node && void act(() => rssApi.markAsRead(node.path), 'Marked as read', 'Could not mark as read')}>Mark all read</button>
          <button type="button" className="btn" disabled={!node || renaming !== null} onClick={() => node && setRename({ path: node.path, name: node.name })}>Rename</button>
          <button
            type="button" className="btn" disabled={!node}
            onClick={() => node && openDialog({
              kind: 'confirm', destructive: true, title: `Remove “${node.name}”?`, confirmLabel: node.kind === 'folder' ? 'Remove folder and feeds' : 'Remove feed',
              body: node.kind === 'folder' ? 'The folder and every feed inside it are removed. Torrents already added are not affected.' : 'Its articles are forgotten. Torrents already added are not affected.',
              onConfirm: async () => { if (await act(() => rssApi.removeItem(node.path), `Removed ${node.name}`, 'Could not remove')) setSelected(null) },
            })}
          ><Icon icon={DeleteIcon} size={14} />Remove</button>
        </div>
        {articles.length === 0 ? <p className="panel__empty">No articles yet.</p> : (
          <ul className="rss__articlelist">
            {articles.slice(0, 300).map((a) => {
              const link = downloadLink(a)
              return (
                <li key={`${a.feed.path}:${a.id}`} data-read={a.isRead || undefined}>
                  <div className="rss__title">{a.title}</div>
                  <div className="rss__meta muted">{a.feed.name}{a.date ? ` · ${new Date(a.date).toLocaleString()}` : ''}</div>
                  <div className="rss__row-actions">
                    <button type="button" className="btn" disabled={!link} title={link ? undefined : 'This article has no torrent or magnet link'} aria-label={`Download ${a.title}`} onClick={() => link && openDialog({ kind: 'add', links: link })}>Download</button>
                    {!a.isRead && <button type="button" className="btn btn--ghost" aria-label={`Mark ${a.title} as read`} onClick={() => void act(() => rssApi.markAsRead(a.feed.path, a.id), 'Marked as read', 'Could not mark as read')}>Mark read</button>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function ruleSummary(r: RssRule): string {
  const f = ruleForm(r)
  return [
    plural(f.affectedFeeds.length, 'feed'),
    f.mustContain && `matches “${f.mustContain}”`,
    f.category && `category ${f.category}`,
    f.tags && `tags ${f.tags}`,
  ].filter(Boolean).join(' · ')
}

function RulesTab() {
  const load = useCallback((s: AbortSignal) => Promise.all([rssApi.rules(s), rssApi.items(s)]), [])
  const { state, reload } = usePolled(load, 30_000)
  const { data } = useEngine()
  const [open, setOpen] = useState<string | null>(null)
  const [name, setName] = useState('')
  if (state.status === 'loading') return <p className="panel__empty" role="status">Loading rules…</p>
  if (state.status === 'error') return <p className="panel__empty" role="alert">{state.message}</p>
  const [rules, items] = state.data
  const feeds = flattenFeeds(parseRssTree(items))
  const ruleNames = Object.keys(rules)
  const nameError = name === '' ? null : validateRuleName(name, ruleNames)
  const empty: RssRule = { enabled: true, mustContain: '', mustNotContain: '', useRegex: false, episodeFilter: '', affectedFeeds: [] }
  const save = (n: string, def: RssRule, msg: string) => run(() => rssApi.setRule(n, def), { success: msg, failure: 'Could not save rule' }).then((ok) => { if (ok) reload(); return ok })

  return (
    <div className="rss__rules">
      <form className="rss__add" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n || nameError) return; void save(n, applyRuleForm(empty, ruleForm(empty)), `Created rule ${n}`).then((ok) => { if (ok) { setName(''); setOpen(n) } }) }}>
        <input aria-label="New rule name" placeholder="New rule name" value={name} aria-invalid={nameError ? true : undefined} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn btn--accent" disabled={name.trim() === '' || nameError !== null}>Add rule</button>
        {nameError && <span className="setting__error" role="alert">{nameError}</span>}
      </form>
      {ruleNames.length === 0 && <p className="muted">No rules. A rule downloads new articles that match its filter automatically.</p>}
      <ul className="rss__rulelist">
        {Object.entries(rules).sort(([a], [b]) => a.localeCompare(b)).map(([n, r]) => (
          <li key={n}>
            <div className="rss__rulehead">
              <label><input type="checkbox" checked={r.enabled} aria-label={`Enable rule ${n}`} onChange={(e) => void save(n, ruleDefinition(r, { enabled: e.target.checked }), e.target.checked ? `Enabled ${n}` : `Disabled ${n}`)} /> <strong>{n}</strong></label>
              <span className="muted">{ruleSummary(r)}</span>
              <span className="rss__spacer" />
              <button type="button" className="btn" aria-expanded={open === n} onClick={() => setOpen(open === n ? null : n)}>{open === n ? 'Close' : 'Edit'}</button>
              <button type="button" className="iconbtn" aria-label={`Delete rule ${n}`} onClick={() => openDialog({ kind: 'confirm', destructive: true, title: `Delete rule “${n}”?`, confirmLabel: 'Delete rule', body: 'It stops downloading matching articles. Torrents already added stay.', onConfirm: async () => { if (await run(() => rssApi.removeRule(n), { success: `Deleted ${n}`, failure: 'Could not delete rule' })) reload() } })}><Icon icon={DeleteIcon} size={16} /></button>
            </div>
            {open === n && (
              <RuleEditor
                key={n} name={n} rule={r} ruleNames={ruleNames} feeds={feeds} categories={[...data.categories.keys()].sort((a, b) => a.localeCompare(b))} tags={data.tags}
                onSaved={(saved) => { setOpen(saved); reload() }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function RuleEditor({ name, rule, ruleNames, feeds, categories, tags, onSaved }: {
  name: string; rule: RssRule; ruleNames: readonly string[]; feeds: RssNode[]; categories: string[]; tags: readonly string[]; onSaved: (name: string) => void
}) {
  const saved = useMemo(() => ruleForm(rule), [rule])
  const [d, setD] = useState<RuleForm>(saved)
  const [newName, setNewName] = useState(name)
  const [busy, setBusy] = useState(false)
  const [previewTick, setPreviewTick] = useState(0)
  const set = (patch: Partial<RuleForm>) => setD((c) => ({ ...c, ...patch }))
  const target = newName.trim()
  const nameError = target === name ? null : validateRuleName(target, ruleNames.filter((n) => n !== name))
  const regexError = d.useRegex ? [d.mustContain, d.mustNotContain].map((p) => { try { new RegExp(p); return null } catch { return 'Not a valid regular expression' } }).find(Boolean) ?? null : null
  const dirty = target !== name || !sameRuleForm(d, saved)
  const toggleFeed = (url: string) => set({ affectedFeeds: d.affectedFeeds.includes(url) ? d.affectedFeeds.filter((u) => u !== url) : [...d.affectedFeeds, url] })
  const pickedTags = parseTagNames(d.tags)
  // Picked names qBittorrent doesn't have yet are created on save, before the rule that uses them.
  const newCategory = newLabels([d.category], categories)
  const newTags = newLabels(pickedTags, tags)
  const creating = [...newCategory.map((c) => `category “${c}”`), ...(newTags.length ? [`${newTags.length === 1 ? 'tag' : 'tags'} ${newTags.map((t) => `“${t}”`).join(', ')}`] : [])]

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (regexError || nameError) return
    setBusy(true)
    // Content first, then the name: a failed rename never loses the edits.
    const ok = await run(async () => {
      for (const c of newCategory) await torrentsApi.createCategory(c, '')
      if (newTags.length > 0) await torrentsApi.createTags(newTags)
      await rssApi.setRule(name, applyRuleForm(rule, d))
      if (target !== name) await rssApi.renameRule(name, target)
    }, { success: `Saved ${target}`, failure: 'Could not save rule' })
    setBusy(false)
    if (ok) { setPreviewTick((t) => t + 1); onSaved(target) }
  }

  return (
    <div className="rss__editor">
      <form className="rss__form" onSubmit={(e) => void submit(e)}>
        <label className="field"><span>Name</span><input value={newName} onChange={(e) => setNewName(e.target.value)} aria-label={`${name}: name`} aria-invalid={nameError ? true : undefined} /></label>
        {nameError && <small className="field__error" role="alert">{nameError}</small>}
        <label className="field"><span>Must contain</span><input value={d.mustContain} onChange={(e) => set({ mustContain: e.target.value })} aria-label={`${name}: must contain`} /></label>
        <label className="field"><span>Must not contain</span><input value={d.mustNotContain} onChange={(e) => set({ mustNotContain: e.target.value })} aria-label={`${name}: must not contain`} /></label>
        <label className="logs__follow"><input type="checkbox" checked={d.useRegex} onChange={(e) => set({ useRegex: e.target.checked })} />Use regular expressions</label>
        {regexError && <small className="field__error" role="alert">{regexError}</small>}
        <label className="field"><span>Episode filter</span><input value={d.episodeFilter} placeholder="e.g. 1x01-;2x05-9;3x01,5,8-15" onChange={(e) => set({ episodeFilter: e.target.value })} aria-label={`${name}: episode filter`} /></label>
        <fieldset className="rss__feedpick"><legend>Apply to feeds</legend>
          {feeds.length === 0 && <span className="muted">Add a feed first.</span>}
          {feeds.map((f) => <label key={f.path}><input type="checkbox" checked={d.affectedFeeds.includes(f.url ?? '')} onChange={() => toggleFeed(f.url ?? '')} />{f.name}</label>)}
        </fieldset>
        <h3 className="section-title">Add matching torrents with</h3>
        <div className="fieldrow">
          <div className="field"><span>Category</span>
            <CategoryPicker label={`${name}: category`} known={categories} value={d.category} onChange={(category) => set({ category })} validateNew={(n) => validateCategoryName(n, categories)} />
          </div>
          <div className="field"><span>Tags</span>
            <TagPicker label={`${name}: tags`} known={tags} value={pickedTags} onChange={(picked) => set({ tags: picked.join(', ') })} validateNew={validateTagName} />
          </div>
        </div>
        {creating.length > 0 && <small className="muted">Saving also creates {creating.join(' and ')} in qBittorrent.</small>}
        <label className="field"><span>Save to</span><input value={d.savePath} placeholder="Default: the category’s folder, or qBittorrent’s save path" onChange={(e) => set({ savePath: e.target.value })} aria-label={`${name}: save path`} /></label>
        <div className="rss__formfoot">
          <button type="submit" className="btn btn--accent" disabled={busy || !dirty || regexError !== null || nameError !== null}>Save rule</button>
          {dirty && <span className="muted">Unsaved changes</span>}
        </div>
      </form>
      <RulePreview name={name} tick={previewTick} dirty={dirty} hasFeeds={saved.affectedFeeds.length > 0} />
    </div>
  )
}

/** What qBittorrent's saved rule matches among the articles its feeds hold now (`rss/matchingArticles`). */
function RulePreview({ name, tick, dirty, hasFeeds }: { name: string; tick: number; dirty: boolean; hasFeeds: boolean }) {
  const id = useId()
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; matches: ReturnType<typeof parseMatches> }>({ status: 'loading' })
  useEffect(() => {
    const ctl = new AbortController()
    setState({ status: 'loading' })
    rssApi.matchingArticles(name, ctl.signal).then(
      (raw) => { if (!ctl.signal.aborted) setState({ status: 'ok', matches: parseMatches(raw) }) },
      (e: unknown) => { if (!ctl.signal.aborted) setState({ status: 'error', message: e instanceof ApiError ? e.message : 'Could not load the matching articles' }) },
    )
    return () => ctl.abort()
  }, [name, tick])
  const total = state.status === 'ok' ? state.matches.reduce((n, m) => n + m.titles.length, 0) : 0
  return (
    <section className="rss__preview sidepanel" aria-labelledby={id}>
      <h3 id={id} className="section-title">Matching articles{state.status === 'ok' && total > 0 ? ` · ${total}` : ''}</h3>
      <p className="muted">{dirty ? 'Shows the saved rule. Save to update.' : 'Articles in the chosen feeds that this rule matches now. While automatic downloading is on, qBittorrent adds the unread ones as soon as the rule is saved.'}</p>
      {state.status === 'loading' ? <p className="muted" role="status">Loading…</p>
        : state.status === 'error' ? <p className="setting__error" role="alert">{state.message}</p>
        : state.matches.length === 0 ? <p className="muted">{hasFeeds ? 'No article matches yet.' : 'Choose at least one feed and save to see what matches.'}</p>
        : state.matches.map((m) => (
          <div key={m.feed} className="rss__matches">
            <h4>{m.feed} <span className="muted">{m.titles.length}</span></h4>
            <ul aria-label={`Matches in ${m.feed}`}>{m.titles.map((t, i) => <li key={`${i}:${t}`}>{t}</li>)}</ul>
          </div>
        ))}
    </section>
  )
}
