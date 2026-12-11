import type { RssArticle, RssItemsResponse } from '@/api/rss'
import { parseTagNames } from './labels'

export interface RssNode {
  kind: 'feed' | 'folder'
  name: string
  /** Slash-joined path as qBittorrent addresses it. */
  path: string
  depth: number
  url?: string
  articles: RssArticle[]
  unread: number
  /** qBittorrent is fetching it (or, for a folder, one of its feeds) right now. */
  loading: boolean
  children: RssNode[]
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function toArticle(a: unknown): RssArticle | null {
  if (!isObject(a)) return null
  const id = typeof a['id'] === 'string' ? a['id'] : undefined
  const title = typeof a['title'] === 'string' ? a['title'] : undefined
  if (id === undefined || title === undefined) return null
  const str = (k: string) => (typeof a[k] === 'string' && a[k] !== '' ? (a[k] as string) : undefined)
  const out: RssArticle = { id, title, isRead: a['isRead'] === true }
  for (const k of ['description', 'date', 'link', 'torrentURL'] as const) { const v = str(k); if (v !== undefined) out[k] = v }
  return out
}

/** Turns `rss/items?withData=true` into a sorted tree. Anything unexpected is skipped, never thrown. */
export function parseRssTree(raw: RssItemsResponse, parent = '', depth = 0): RssNode[] {
  const nodes: RssNode[] = []
  for (const [name, value] of Object.entries(raw)) {
    if (!isObject(value)) continue
    const path = parent ? `${parent}\\${name}` : name
    if (typeof value['url'] === 'string') {
      const articles = (Array.isArray(value['articles']) ? value['articles'] : []).map(toArticle).filter((a): a is RssArticle => a !== null)
      articles.sort((a, b) => (Date.parse(b.date ?? '') || 0) - (Date.parse(a.date ?? '') || 0))
      nodes.push({ kind: 'feed', name, path, depth, url: value['url'], articles, unread: articles.filter((a) => !a.isRead).length, loading: value['isLoading'] === true, children: [] })
    } else {
      const children = parseRssTree(value as RssItemsResponse, path, depth + 1)
      nodes.push({ kind: 'folder', name, path, depth, articles: [], unread: children.reduce((n, c) => n + c.unread, 0), loading: children.some((c) => c.loading), children })
    }
  }
  return nodes.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.kind === 'folder' ? -1 : 1))
}

export const flattenFeeds = (nodes: readonly RssNode[]): RssNode[] => nodes.flatMap((n) => (n.kind === 'feed' ? [n] : flattenFeeds(n.children)))
export const flattenTree = (nodes: readonly RssNode[]): RssNode[] => nodes.flatMap((n) => [n, ...flattenTree(n.children)])

/** Articles under a node (a feed's own, or every feed below a folder), newest first. */
export function articlesOf(node: RssNode | undefined, all: readonly RssNode[]): (RssArticle & { feed: RssNode })[] {
  const feeds = node ? (node.kind === 'feed' ? [node] : flattenFeeds(node.children)) : flattenFeeds(all)
  return feeds.flatMap((f) => f.articles.map((a) => ({ ...a, feed: f }))).sort((a, b) => (Date.parse(b.date ?? '') || 0) - (Date.parse(a.date ?? '') || 0))
}

/** What to hand torrents/add for an article, or null when it has no usable link. */
export const downloadLink = (a: Pick<RssArticle, 'torrentURL' | 'link'>): string | null => a.torrentURL || (a.link && /^(magnet:|https?:)/i.test(a.link) ? a.link : null) || null

/** Rule edits: trims text, keeps unknown keys from the server's definition. */
export function ruleDefinition<T extends Record<string, unknown>>(base: T, patch: Partial<Record<string, unknown>>): T {
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch)) clean[k] = typeof v === 'string' ? v.trim() : v
  return { ...base, ...clean }
}

/** Default name for a new feed: the host of its URL. */
export const feedNameFromUrl = (url: string): string => url.trim().replace(/^https?:\/\//i, '').split(/[/?#]/)[0] || url.trim()

/** qBittorrent addresses feeds and folders by "\"-joined paths. */
export const parentPath = (path: string): string => path.split('\\').slice(0, -1).join('\\')
export const joinPath = (parent: string, name: string): string => (parent ? `${parent}\\${name}` : name)

/** Error for a feed or folder name, or null. "\" would silently create a folder level; names are unique within a folder. */
export function validateFeedName(name: string, siblings: Iterable<string>): string | null {
  const n = name.trim()
  if (n === '') return 'Enter a name'
  if (n.includes('\\')) return 'Names can’t contain “\\”'
  for (const s of siblings) if (s === n) return 'This folder already has an item with that name'
  return null
}

/**
 * The editable part of a download rule. Since qBittorrent 4.6 the rule's `torrentParams` decide how matches are added;
 * the older top-level `assignedCategory` / `savePath` are ignored whenever `torrentParams` exists (verified on 5.0–5.3),
 * so they are read only as a fallback and always written to `torrentParams`.
 */
export interface RuleForm {
  mustContain: string
  mustNotContain: string
  useRegex: boolean
  episodeFilter: string
  affectedFeeds: string[]
  category: string
  /** Comma-separated, as typed. */
  tags: string
  savePath: string
}

const obj = (v: unknown): Record<string, unknown> => (isObject(v) ? v : {})
const text = (v: unknown): string => (typeof v === 'string' ? v : '')

export function ruleForm(rule: Record<string, unknown>): RuleForm {
  const tp = isObject(rule['torrentParams']) ? rule['torrentParams'] : null
  const tags = tp && Array.isArray(tp['tags']) ? tp['tags'].filter((t): t is string => typeof t === 'string' && t !== '') : []
  return {
    mustContain: text(rule['mustContain']),
    mustNotContain: text(rule['mustNotContain']),
    useRegex: rule['useRegex'] === true,
    episodeFilter: text(rule['episodeFilter']),
    affectedFeeds: Array.isArray(rule['affectedFeeds']) ? rule['affectedFeeds'].filter((u): u is string => typeof u === 'string') : [],
    category: tp ? text(tp['category']) : text(rule['assignedCategory']),
    tags: tags.join(', '),
    savePath: tp ? text(tp['save_path']) : text(rule['savePath']),
  }
}

/**
 * The rule definition to send: the server's definition with the form applied, unknown keys kept.
 * A save path turns automatic torrent management off for matches (otherwise the category's path wins and the save path
 * is ignored); clearing it goes back to qBittorrent's default. Mirrors qBittorrent's own Web UI.
 */
export function applyRuleForm<T extends Record<string, unknown>>(rule: T, form: RuleForm): T & { torrentParams: Record<string, unknown> } {
  const { use_auto_tmm: _auto, ...params } = obj(rule['torrentParams'])
  const savePath = form.savePath.trim()
  const category = form.category.trim()
  return {
    ...rule,
    mustContain: form.mustContain.trim(),
    mustNotContain: form.mustNotContain.trim(),
    useRegex: form.useRegex,
    episodeFilter: form.episodeFilter.trim(),
    affectedFeeds: form.affectedFeeds,
    assignedCategory: category,
    savePath,
    torrentParams: { ...params, category, tags: parseTagNames(form.tags), save_path: savePath, ...(savePath ? { use_auto_tmm: false } : {}) },
  }
}

export const sameRuleForm = (a: RuleForm, b: RuleForm): boolean =>
  (Object.keys(a) as (keyof RuleForm)[]).every((k) => (k === 'affectedFeeds' ? [...a[k]].sort().join('\n') === [...b[k]].sort().join('\n') : a[k] === b[k]))

/** `rss/matchingArticles`: `{ feed name: [article titles] }`. Anything unexpected is skipped. */
export function parseMatches(raw: unknown): { feed: string; titles: string[] }[] {
  return Object.entries(obj(raw))
    .map(([feed, titles]) => ({ feed, titles: Array.isArray(titles) ? titles.filter((t): t is string => typeof t === 'string') : [] }))
    .filter((m) => m.titles.length > 0)
    .sort((a, b) => a.feed.localeCompare(b.feed))
}
