import { describe, expect, it } from 'vitest'
import { applyRuleForm, articlesOf, downloadLink, feedNameFromUrl, flattenFeeds, joinPath, parentPath, parseMatches, parseRssTree, ruleDefinition, ruleForm, sameRuleForm, validateFeedName } from './rss'

const art = (id: string, date: string, isRead = false) => ({ id, title: `t${id}`, date, isRead, torrentURL: `https://x/${id}.torrent` })
const raw = {
  Linux: { url: 'https://a/feed', uid: '1', articles: [art('1', 'Mon, 01 Jan 2024 10:00:00 GMT'), art('2', 'Tue, 02 Jan 2024 10:00:00 GMT', true)] },
  Shows: { HD: { url: 'https://b/feed', uid: '2', isLoading: true, articles: [art('3', 'Wed, 03 Jan 2024 10:00:00 GMT')] } },
  Broken: 'nope',
}

describe('rss tree', () => {
  const tree = parseRssTree(raw)
  it('puts folders first, nests feeds, and skips junk', () => {
    expect(tree.map((n) => [n.kind, n.name])).toEqual([['folder', 'Shows'], ['feed', 'Linux']])
    expect(tree[0]?.children[0]?.path).toBe('Shows\\HD')
  })
  it('counts unread and loading, rolling folders up', () => {
    expect(tree[1]?.unread).toBe(1)
    expect(tree[0]?.unread).toBe(1)
    expect([tree[0]?.loading, tree[0]?.children[0]?.loading, tree[1]?.loading]).toEqual([true, true, false])
  })
  it('lists articles newest first, for a folder or everything', () => {
    expect(articlesOf(tree[1], tree).map((a) => a.id)).toEqual(['2', '1'])
    expect(articlesOf(undefined, tree).map((a) => a.id)).toEqual(['3', '2', '1'])
    expect(flattenFeeds(tree).map((f) => f.name)).toEqual(['HD', 'Linux'])
  })
  it('tolerates malformed articles', () => {
    const t = parseRssTree({ F: { url: 'u', articles: [{ id: 1 }, null, { id: 'a', title: 'ok' }] } })
    expect(t[0]?.articles.map((a) => a.id)).toEqual(['a'])
  })
})

describe('rss helpers', () => {
  it('chooses a download link', () => {
    expect(downloadLink({ torrentURL: 'https://t/x.torrent', link: 'https://page' })).toBe('https://t/x.torrent')
    expect(downloadLink({ link: 'magnet:?xt=urn:btih:abc' })).toBe('magnet:?xt=urn:btih:abc')
    expect(downloadLink({ link: 'javascript:alert(1)' })).toBeNull()
    expect(downloadLink({})).toBeNull()
  })
  it('keeps unknown rule keys and trims text', () => {
    expect(ruleDefinition({ enabled: true, smartFilter: false }, { mustContain: '  1080p ' })).toEqual({ enabled: true, smartFilter: false, mustContain: '1080p' })
  })
})

describe('feed names and paths', () => {
  it('names a new feed after its host', () => {
    expect(feedNameFromUrl(' https://share.example.org/topics/rss.xml?keyword=x ')).toBe('share.example.org')
    expect(feedNameFromUrl('http://a.b')).toBe('a.b')
  })
  it('splits and joins qBittorrent paths', () => {
    expect(parentPath('Shows\\HD')).toBe('Shows')
    expect(parentPath('Linux')).toBe('')
    expect(joinPath('Shows', 'HD')).toBe('Shows\\HD')
    expect(joinPath('', 'HD')).toBe('HD')
  })
  it('validates names: required, no backslash, unique in the folder', () => {
    expect(validateFeedName('  ', [])).toBe('Enter a name')
    expect(validateFeedName('a\\b', [])).toMatch(/can’t contain/)
    expect(validateFeedName(' Anime ', ['Anime'])).toMatch(/already has/)
    expect(validateFeedName('Anime / HD', ['Anime'])).toBeNull() // "/" is fine: only "\\" separates folders
  })
})

describe('rule editing', () => {
  // As qBittorrent 5.x returns it: legacy keys mirrored from torrentParams, which is what counts.
  const server = {
    enabled: true, mustContain: '1080p', mustNotContain: '', useRegex: false, episodeFilter: '', affectedFeeds: ['https://a/feed'],
    assignedCategory: 'old', savePath: '/old', smartFilter: true, ignoreDays: 3,
    torrentParams: { category: 'Anime', tags: ['rss', 'auto'], save_path: '', operating_mode: 'AutoManaged', ratio_limit: -2 },
  }
  it('reads category, tags and save path from torrentParams, falling back to the legacy keys', () => {
    expect(ruleForm(server)).toMatchObject({ category: 'Anime', tags: 'rss, auto', savePath: '', affectedFeeds: ['https://a/feed'] })
    expect(ruleForm({ assignedCategory: 'Old', savePath: '/x' })).toMatchObject({ category: 'Old', tags: '', savePath: '/x', mustContain: '', useRegex: false })
  })
  it('writes torrentParams (what qBittorrent reads), keeping every other key', () => {
    const out = applyRuleForm(server, { ...ruleForm(server), mustContain: ' 4K ', category: 'Shows', tags: 'a, b,, a ,c', savePath: ' /downloads/anime ' })
    expect(out.torrentParams).toEqual({ category: 'Shows', tags: ['a', 'b', 'c'], save_path: '/downloads/anime', use_auto_tmm: false, operating_mode: 'AutoManaged', ratio_limit: -2 })
    expect(out).toMatchObject({ mustContain: '4K', assignedCategory: 'Shows', savePath: '/downloads/anime', smartFilter: true, ignoreDays: 3, enabled: true })
  })
  it('clearing the save path hands the choice back to qBittorrent', () => {
    const custom = applyRuleForm(server, { ...ruleForm(server), savePath: '/x' })
    const cleared = applyRuleForm(custom, { ...ruleForm(custom), savePath: '' })
    expect(cleared.torrentParams).not.toHaveProperty('use_auto_tmm')
    expect(cleared.torrentParams).toMatchObject({ save_path: '' })
  })
  it('creates torrentParams when the server sent none', () => {
    expect(applyRuleForm({ enabled: true }, { ...ruleForm({}), tags: 'x' }).torrentParams).toEqual({ category: '', tags: ['x'], save_path: '' })
  })
  it('compares forms ignoring feed order', () => {
    const f = ruleForm(server)
    expect(sameRuleForm(f, { ...f, affectedFeeds: [...f.affectedFeeds] })).toBe(true)
    expect(sameRuleForm({ ...f, affectedFeeds: ['a', 'b'] }, { ...f, affectedFeeds: ['b', 'a'] })).toBe(true)
    expect(sameRuleForm(f, { ...f, tags: 'other' })).toBe(false)
  })
  it('parses the matching-articles preview', () => {
    expect(parseMatches({ 'Z feed': ['t1', 2, 't2'], 'A feed': ['t3'], Empty: [], Junk: 'x' })).toEqual([{ feed: 'A feed', titles: ['t3'] }, { feed: 'Z feed', titles: ['t1', 't2'] }])
    expect(parseMatches(null)).toEqual([])
  })
})
