import { getJson, postOrThrow } from './transport'

export interface RssArticle {
  id: string
  title: string
  description?: string
  date?: string
  link?: string
  torrentURL?: string
  isRead?: boolean
}
/** Feeds carry `url`; folders are plain objects of children. Unknown keys are preserved. */
export type RssItemsResponse = Record<string, unknown>

export interface RssRule {
  enabled: boolean
  mustContain: string
  mustNotContain: string
  useRegex: boolean
  episodeFilter: string
  affectedFeeds: string[]
  /** Ignored by qBittorrent ≥ 4.6 when `torrentParams` is present: edit through domain/rss.ts `applyRuleForm`. */
  assignedCategory?: string
  savePath?: string
  /** How matches are added (category, tags, save_path, …). */
  torrentParams?: Record<string, unknown>
  [key: string]: unknown
}

export const rssApi = {
  items: (signal?: AbortSignal) => getJson<RssItemsResponse>('rss/items?withData=true', signal),
  addFeed: (url: string, path: string) => postOrThrow('rss/addFeed', { url, path }),
  addFolder: (path: string) => postOrThrow('rss/addFolder', { path }),
  removeItem: (path: string) => postOrThrow('rss/removeItem', { path }),
  /** Moves or renames a feed or folder. 409 if `destPath` is taken. */
  moveItem: (itemPath: string, destPath: string) => postOrThrow('rss/moveItem', { itemPath, destPath }),
  refreshItem: (itemPath: string) => postOrThrow('rss/refreshItem', { itemPath }),
  markAsRead: (itemPath: string, articleId?: string) => postOrThrow('rss/markAsRead', articleId === undefined ? { itemPath } : { itemPath, articleId }),
  rules: (signal?: AbortSignal) => getJson<Record<string, RssRule>>('rss/rules', signal),
  setRule: (ruleName: string, def: RssRule) => postOrThrow('rss/setRule', { ruleName, ruleDef: JSON.stringify(def) }),
  removeRule: (ruleName: string) => postOrThrow('rss/removeRule', { ruleName }),
  /** qBittorrent answers 200 and does nothing when `newRuleName` is taken: validate first. */
  renameRule: (ruleName: string, newRuleName: string) => postOrThrow('rss/renameRule', { ruleName, newRuleName }),
  /** Titles of the articles the saved rule matches now, by feed name. */
  matchingArticles: (ruleName: string, signal?: AbortSignal) => getJson<Record<string, unknown>>(`rss/matchingArticles?${new URLSearchParams({ ruleName })}`, signal),
}
