import { expect, test } from '@playwright/test'
import { fakeMagnet, fakeTorrentFile, serveFeed, setAppearance, signIn, trackErrors } from './helpers'

test.describe.configure({ mode: 'serial' })

test('logs: shows qBittorrent’s log, filters by level and text', async ({ page }) => {
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await signIn(page)
  await page.getByRole('link', { name: 'Logs' }).click()
  const list = page.getByRole('list', { name: /Log entries/ })
  await expect(list.getByRole('listitem').first()).toBeVisible({ timeout: 15_000 })
  const total = await list.getByRole('listitem').count()
  await page.getByLabel('Search log').fill('zzz-no-such-text-zzz')
  await expect(page.getByText('No entries match.')).toBeVisible()
  await page.getByLabel('Search log').fill('')
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Normal').uncheck()
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Info').uncheck()
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Warning').uncheck()
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Critical').uncheck()
  await expect(list.getByRole('listitem')).toHaveCount(0)
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Normal').check()
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Info').check()
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Warning').check()
  await page.getByRole('group', { name: 'Show levels' }).getByLabel('Critical').check()
  expect(await list.getByRole('listitem').count()).toBeGreaterThanOrEqual(total)
  expect(errors).toEqual([])
})

test('rss: name, fetch and rename a feed; rule with a new category and tags, save path and a preview; auto-download switch', async ({ page }) => {
  const errors = trackErrors(page)
  const id = Date.now()
  const feed = await serveFeed([`Torvia E2E Show S01E01 1080p ${id}`, `Torvia E2E Show S01E02 1080p ${id}`, `Torvia E2E Show S01E03 720p ${id}`])
  const category = `E2E RSS ${id}`, tagA = `rss-a-${id}`, tagB = `rss-b-${id}`
  const api = async <T,>(path: string) => (await (await page.request.get(`/api/v2/${path}`)).json()) as T
  const pref = async (key: string) => (await api<Record<string, unknown>>('app/preferences'))[key]
  await setAppearance(page, 'graphite')
  await signIn(page)
  try {
    await page.getByRole('link', { name: 'RSS' }).click()

    // Master switch: turning it on asks first (qBittorrent grabs every unread match at once), turning it off doesn't.
    const auto = page.getByRole('switch', { name: 'Download matching articles automatically' })
    await expect(auto).not.toBeChecked()
    await auto.click()
    await page.getByRole('alertdialog', { name: 'Download matching articles automatically?' }).getByRole('button', { name: 'Turn on' }).click()
    await expect(auto).toBeChecked()
    expect(await pref('rss_auto_downloading_enabled')).toBe(true)
    await expect(page.getByText(/Feeds aren’t fetched automatically/)).toBeVisible()
    await auto.click()
    await expect(auto).not.toBeChecked()
    expect(await pref('rss_auto_downloading_enabled')).toBe(false)

    // A named feed is fetched right away, even with automatic fetching off.
    const name = `E2E Shows ${id}`
    await page.getByLabel('Feed URL').fill(feed.url)
    await page.getByLabel('Feed name (optional)').fill(name)
    await page.getByRole('button', { name: 'Add feed' }).click()
    const feeds = page.getByRole('list', { name: 'Feeds' })
    await expect(feeds.getByRole('button', { name: new RegExp(name) })).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(`Torvia E2E Show S01E01 1080p ${id}`)).toBeVisible({ timeout: 15_000 })

    // Rename it; a taken name is refused before anything is sent.
    await page.getByRole('button', { name: 'Rename', exact: true }).click()
    const newName = page.getByLabel(`New name for ${name}`)
    await newName.fill('a\\b')
    await expect(page.getByText('Names can’t contain “\\”')).toBeVisible()
    const renamed = `E2E Renamed ${id}`
    await newName.fill(renamed); await page.getByRole('button', { name: 'Save name' }).click()
    await expect(feeds.getByRole('button', { name: new RegExp(renamed) })).toBeVisible({ timeout: 10_000 })
    expect(Object.keys(await api<Record<string, unknown>>('rss/items'))).toContain(renamed)

    // Rule: filter, feed, tags and save path reach qBittorrent where it reads them (torrentParams); the preview shows the matches.
    await page.getByRole('tab', { name: 'Download rules' }).click()
    const rule = `e2e-rule-${id}`
    await page.getByLabel('New rule name').fill(rule)
    await page.getByRole('button', { name: 'Add rule' }).click()
    await expect(page.getByText('Choose at least one feed and save to see what matches.')).toBeVisible()
    await page.getByLabel(`${rule}: must contain`).fill('1080p')
    await page.getByRole('group', { name: 'Apply to feeds' }).getByLabel(renamed).check()
    // Category and tags are dropdowns that can create a name; the new names reach qBittorrent when the rule is saved.
    await page.getByRole('combobox', { name: `${rule}: category` }).click()
    await page.getByLabel('Find or create a category').fill(category)
    await page.getByRole('option', { name: `Create “${category}”` }).click()
    await expect(page.getByRole('combobox', { name: `${rule}: category` })).toContainText(`${category}new`)
    await page.getByRole('combobox', { name: `${rule}: tags` }).click()
    const tagSearch = page.getByLabel('Find or create a tag')
    await tagSearch.fill(tagA); await page.keyboard.press('Enter')
    await tagSearch.fill(tagB); await page.getByRole('option', { name: `Create “${tagB}”` }).click()
    await tagSearch.fill('a,b')
    await expect(page.getByText('Can’t create it: Tags can’t contain commas')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('combobox', { name: `${rule}: tags` })).toContainText(`${tagA}new${tagB}new`)
    await expect(page.getByText(`Saving also creates category “${category}” and tags “${tagA}”, “${tagB}” in qBittorrent.`)).toBeVisible()
    await page.getByLabel(`${rule}: save path`).fill('/downloads/rss')
    await page.getByRole('button', { name: 'Save rule' }).click()
    await expect(page.getByText(`Saved ${rule}`)).toBeVisible()
    const matches = page.getByRole('list', { name: `Matches in ${renamed}` })
    await expect(matches.getByRole('listitem')).toHaveCount(2, { timeout: 10_000 })
    await expect(matches).toContainText(`S01E01 1080p ${id}`)
    await expect(matches).toContainText(`S01E02 1080p ${id}`)
    await expect(matches).not.toContainText('720p')
    type Rule = { mustContain: string; affectedFeeds: string[]; torrentParams: { category: string; tags: string[]; save_path: string; use_auto_tmm?: boolean } }
    const saved = (await api<Record<string, Rule>>('rss/rules'))[rule]
    expect(saved?.mustContain).toBe('1080p')
    expect(saved?.affectedFeeds).toEqual([feed.url])
    expect(saved?.torrentParams).toMatchObject({ category, tags: [tagA, tagB], save_path: '/downloads/rss', use_auto_tmm: false })
    expect(Object.keys(await api<Record<string, unknown>>('torrents/categories'))).toContain(category)
    expect(await api<string[]>('torrents/tags')).toEqual(expect.arrayContaining([tagA, tagB]))
    await expect(page.getByText(`matches “1080p” · category ${category} · tags ${tagA}, ${tagB}`)).toBeVisible()
    // Once they exist they are ordinary choices: no "new" mark, nothing more to create.
    await expect(page.getByRole('combobox', { name: `${rule}: category` })).toHaveText(category)
    await expect(page.getByText(/Saving also creates/)).toHaveCount(0)

    // Rename the rule from its editor.
    const ruleRenamed = `${rule}-renamed`
    await page.getByLabel(`${rule}: name`).fill(ruleRenamed)
    await page.getByRole('button', { name: 'Save rule' }).click()
    await expect(page.getByText(`Saved ${ruleRenamed}`)).toBeVisible()
    await expect(page.getByLabel(`Enable rule ${ruleRenamed}`)).toBeVisible({ timeout: 10_000 })
    expect(Object.keys(await api<Record<string, unknown>>('rss/rules'))).toEqual(expect.arrayContaining([ruleRenamed]))

    await page.getByRole('button', { name: `Delete rule ${ruleRenamed}` }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete rule' }).click()
    await expect(page.getByLabel(`Enable rule ${ruleRenamed}`)).toHaveCount(0, { timeout: 10_000 })
    await page.getByRole('tab', { name: 'Feeds & articles' }).click()
    await feeds.getByRole('button', { name: new RegExp(renamed) }).click()
    await page.getByRole('button', { name: /^Remove$/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove feed' }).click()
    await expect(feeds.getByRole('button', { name: new RegExp(renamed) })).toHaveCount(0, { timeout: 10_000 })
  } finally {
    await page.request.post('/api/v2/app/setPreferences', { form: { json: JSON.stringify({ rss_auto_downloading_enabled: false }) } })
    await page.request.post('/api/v2/torrents/removeCategories', { form: { categories: category } })
    await page.request.post('/api/v2/torrents/deleteTags', { form: { tags: `${tagA},${tagB}` } })
    await feed.close()
  }
  expect(errors).toEqual([])
})

test('search: explains missing plugins instead of failing', async ({ page }) => {
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await signIn(page)
  await page.getByRole('link', { name: 'Search' }).click()
  // The test container has no Python/plugins: either the explanation or a usable form is correct, never a blank page.
  await expect(page.getByText(/No search plugin is enabled yet|Search for torrents|Could not load/).first()).toBeVisible({ timeout: 10_000 })
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
})

test('create torrent: builds a task for a server-side path, or says it is unsupported', async ({ page }) => {
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await signIn(page)
  await page.getByRole('link', { name: 'Create' }).click()
  await expect(page.getByRole('heading', { name: 'Create torrent', level: 1 })).toBeVisible()
  const unsupported = page.getByText(/no torrent creator|not found/i)
  const path = page.getByLabel('Source path on the server')
  await expect(path.or(unsupported)).toBeVisible({ timeout: 10_000 })
  if (await path.isVisible()) {
    await path.fill('relative/path')
    await expect(page.getByText(/absolute path/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Create torrent' })).toBeDisabled()
    await path.fill('/config/qBittorrent/config/qBittorrent.conf')
    await page.getByLabel(/Trackers/).fill('udp://tracker.invalid:6969/announce')
    await page.getByRole('button', { name: 'Create torrent' }).click()
    await expect(page.getByText('Torrent creation started')).toBeVisible()
    const task = page.locator('.create__tasks li').filter({ hasText: 'qBittorrent.conf' }).first()
    await expect(task).toContainText(/Finished|Failed|Running|Queued/, { timeout: 15_000 })
    await task.getByRole('button', { name: /Remove task/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove task' }).click()
  }
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
})

test('app is installable: manifest and icons are served to signed-out clients', async ({ request }) => {
  const m = await request.get('/manifest.webmanifest')
  expect(m.ok()).toBe(true)
  const json = await m.json()
  expect(json.name).toBe('Torvia')
  for (const icon of json.icons as { src: string }[]) expect((await request.get(`/${icon.src}`)).ok(), icon.src).toBe(true)
})

test('notification preference persists', async ({ page }) => {
  await setAppearance(page, 'graphite')
  await signIn(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  const select = page.getByLabel(/When a download finishes/)
  await expect(select).toHaveValue('off')
  await select.selectOption('toast')
  await page.reload()
  await expect(page.getByLabel(/When a download finishes/)).toHaveValue('toast')
  await page.getByLabel(/When a download finishes/).selectOption('off')
})

test('style and mode can be chosen from the sign-in page, Settings and the Appearance menu', async ({ page }) => {
  const html = page.locator('html')
  // No setAppearance() here: its init script would reset the choice on every page load, including the reload after sign-in.
  await page.goto('/')
  await page.getByLabel('Style').selectOption('paper')
  await expect(html).toHaveAttribute('data-skin', 'paper')
  await page.getByLabel('Mode').selectOption('light')
  await expect(html).toHaveAttribute('data-mode', 'light')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('torvia-e2e-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('grid', { name: 'Torrents' })).toBeVisible()
  await expect(html).toHaveAttribute('data-skin', 'paper') // remembered after sign-in
  await page.getByRole('link', { name: 'Settings' }).click()
  const picker = page.locator('[data-section="appearance"]')
  await picker.getByLabel(/^Signal/).check()
  await expect(html).toHaveAttribute('data-skin', 'signal')
  await picker.getByLabel('Dark').check()
  await expect(html).toHaveAttribute('data-mode', 'dark')
  await page.getByRole('button', { name: 'Appearance' }).click()
  await page.getByRole('dialog', { name: 'Appearance' }).getByLabel(/^Graphite/).click()
  await expect(html).toHaveAttribute('data-skin', 'graphite')
})

const LONG = `برنامج توب شيف جميع المواسم ${'Top.Chef.Season.One.Episode.Name.With.A.Very.Long.Release.Group.Tag.'.repeat(2)}[WEB-DL][720p-1080p-2160p]`

test('files tab: very long names truncate instead of wrapping one character per line', async ({ page }) => {
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page)
  const root = `torvia-long-${Date.now()}`
  await page.keyboard.press('n')
  const add = page.getByRole('dialog', { name: 'Add torrents' })
  await add.locator('input[type=file]').setInputFiles(fakeTorrentFile(root, { [`${LONG}.mkv`]: 3000, 'short.txt': 100 }))
  await add.getByLabel('Start torrent').uncheck()
  await add.getByRole('button', { name: /add stopped/i }).click()
  const row = page.getByRole('grid', { name: 'Torrents' }).getByRole('row').filter({ hasText: root })
  await expect(row).toBeVisible({ timeout: 15_000 })
  await row.click()
  await page.getByRole('button', { name: 'Show details' }).click()
  const details = page.getByRole('complementary', { name: 'Torrent details' })
  await details.getByRole('tab', { name: 'Files' }).click()
  const label = details.locator('.ftree__label', { hasText: 'Top.Chef.Season' })
  await expect(label).toBeVisible()
  const box = await label.evaluate((el) => ({ h: el.getBoundingClientRect().height, truncated: el.scrollWidth > el.clientWidth }))
  expect(box.h, 'one line, not a tall column of characters').toBeLessThan(30)
  expect(box.truncated).toBe(true)
  await expect(label).toHaveAttribute('title', new RegExp(root))
  await row.click(); await page.keyboard.press('Delete')
  await page.getByRole('alertdialog').getByRole('button', { name: /^remove/i }).click()
  expect(errors).toEqual([])
})

test('paper: the details panel can be resized by dragging or keyboard, and remembers its size', async ({ page }) => {
  const errors = trackErrors(page)
  await setAppearance(page, 'paper', 'light')
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page)
  const name = `a-resize-${Date.now()}.iso`
  await page.keyboard.press('n')
  const add = page.getByRole('dialog', { name: 'Add torrents' })
  await add.getByLabel(/magnet links or urls/i).fill(fakeMagnet(name))
  await add.getByLabel('Start torrent').uncheck()
  await add.getByRole('button', { name: /add stopped/i }).click()
  const row = page.getByRole('grid', { name: 'Torrents' }).getByRole('row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 15_000 })
  await row.click(); await page.keyboard.press('Enter')
  const details = page.getByRole('complementary', { name: 'Torrent details' })
  const sep = page.getByRole('separator', { name: 'Resize details panel' })
  await expect(details).toBeVisible()
  const heightOf = async () => Math.round((await details.boundingBox())!.height)
  const start = await heightOf()
  // Keyboard: Up grows the panel by 24px.
  await sep.focus(); await page.keyboard.press('ArrowUp')
  await expect.poll(heightOf).toBe(start + 24)
  // Pointer drag upwards grows it further.
  const b = (await sep.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y - 120, { steps: 6 }); await page.mouse.up()
  await expect.poll(heightOf).toBeGreaterThan(start + 100)
  const resized = await heightOf()
  // Remembered across reloads; double-click resets.
  await page.reload()
  await page.getByRole('grid', { name: 'Torrents' }).getByRole('row').filter({ hasText: name }).click(); await page.keyboard.press('Enter')
  await expect.poll(heightOf).toBe(resized)
  await page.getByRole('separator', { name: 'Resize details panel' }).dblclick()
  await expect.poll(heightOf).toBe(300)
  await page.getByRole('grid', { name: 'Torrents' }).getByRole('row').filter({ hasText: name }).click(); await page.keyboard.press('Delete')
  await page.getByRole('alertdialog').getByRole('button', { name: /^remove/i }).click()
  expect(errors).toEqual([])
})

const release = (tag: string) => ({ tag_name: tag, html_url: `https://github.com/SamerBerjawi/torvia/releases/tag/${tag}`, draft: false, prerelease: false })
const stubGitHub = async (page: import('@playwright/test').Page, body: unknown, counter: { n: number }) =>
  page.route('https://api.github.com/**', (route) => { counter.n++; return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }) })

test('update notice: appears for a newer release, can be dismissed, and checks can be switched off', async ({ page }) => {
  const errors = trackErrors(page)
  const calls = { n: 0 }
  await stubGitHub(page, release('v99.0.0'), calls) // GitHub is the only thing stubbed; qBittorrent stays real
  await setAppearance(page, 'graphite')
  await signIn(page)
  const banner = page.getByRole('status').filter({ hasText: 'Torvia 99.0.0 is available' })
  await expect(banner).toBeVisible({ timeout: 10_000 })
  await expect(banner.getByRole('link')).toHaveAttribute('href', /github\.com\/SamerBerjawi\/torvia\/releases\/tag\/v99\.0\.0/)
  await expect(page.getByRole('grid', { name: 'Torrents' })).toBeVisible() // banner doesn't push the layout off-screen
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true)
  await banner.getByRole('button', { name: 'Dismiss update notice' }).click()
  await expect(banner).toHaveCount(0)
  await page.reload()
  await page.getByRole('grid', { name: 'Torrents' }).waitFor()
  await expect(page.getByText('Torvia 99.0.0 is available')).toHaveCount(0) // dismissed for that version
  // Checked once, then cached for a day.
  expect(calls.n).toBe(1)
  // Settings: manual check, then turning checks off stops requests and hides notices.
  await page.getByRole('link', { name: 'Settings' }).click()
  const about = page.locator('[data-section="about"]')
  await expect(about).toContainText('Version 0.')
  await about.getByRole('button', { name: 'Check now' }).click()
  await expect(about).toContainText('Torvia 99.0.0 is available')
  expect(calls.n).toBe(2)
  await about.getByRole('switch', { name: /Tell me when a new version/ }).uncheck()
  await expect(about).toContainText('Update checks are off')
  await expect(about.getByRole('button', { name: 'Check now' })).toBeDisabled()
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
})

test('update notice: stays quiet when up to date and when GitHub is unreachable', async ({ page }) => {
  const calls = { n: 0 }
  await stubGitHub(page, release('v0.0.1'), calls)
  await setAppearance(page, 'graphite')
  await signIn(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  const about = page.locator('[data-section="about"]')
  await about.getByRole('button', { name: 'Check now' }).click()
  await expect(about).toContainText('Up to date')
  await expect(page.getByText(/is available/)).toHaveCount(0)
  await page.unroute('https://api.github.com/**')
  await page.route('https://api.github.com/**', (r) => r.abort('failed'))
  await about.getByRole('button', { name: 'Check now' }).click()
  await expect(about).toContainText('Couldn’t check')
  await expect(page.getByText(/is available/)).toHaveCount(0)
})

test('peers tab: country flags (rendering uses a stubbed peer list; the flag files come from the real server)', async ({ page }) => {
  // A test qBittorrent cannot have peers with public IPs, so the one request that carries peer data is stubbed
  // (same JSON shape as qBittorrent's sync/torrentPeers). Everything else, including serving the flags, is real.
  const peer = (ip: string, country: string, country_code: string, dl = 0) => ({ ip, port: 6881, client: 'qBittorrent/5.0.0', connection: 'BT', country, country_code, dl_speed: dl, up_speed: 0, downloaded: 0, uploaded: 0, progress: 0.5, flags: 'D' })
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await signIn(page)
  // The flags are static files in the app folder.
  const flag = await page.request.get('/flags/be.svg')
  expect(flag.ok()).toBe(true)
  expect(flag.headers()['content-type']).toMatch(/svg/)
  expect((await page.request.get('/flags/zz-not-a-flag.svg')).ok()).toBe(false)

  const name = `a-flags-${Date.now()}.iso`
  await page.keyboard.press('n')
  const add = page.getByRole('dialog', { name: 'Add torrents' })
  await add.getByLabel(/magnet links or urls/i).fill(fakeMagnet(name))
  await add.getByLabel('Start torrent').uncheck()
  await add.getByRole('button', { name: /add stopped/i }).click()
  const row = page.getByRole('grid', { name: 'Torrents' }).getByRole('row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 15_000 })
  await row.click()
  await page.getByRole('button', { name: 'Show details' }).click()
  const peers = page.getByRole('complementary', { name: 'Torrent details' })

  await page.route('**/api/v2/sync/torrentPeers**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ full_update: true, rid: 1, show_flags: true, peers: {
    '81.164.0.1:6881': peer('81.164.0.1', 'Belgium', 'be', 500),
    '8.8.8.8:6881': peer('8.8.8.8', 'United States', 'us', 100),
    '192.168.1.20:6881': peer('192.168.1.20', '', ''), // private address: no country
    '1.2.3.4:6881': peer('1.2.3.4', 'Nowhere', 'zz'), // no such flag file: must not show a broken image
  } }) }))
  await peers.getByRole('tab', { name: 'Peers' }).click()
  const be = peers.getByRole('row').filter({ hasText: '81.164.0.1' })
  await expect(be).toBeVisible()
  await expect(be.getByText('Belgium')).toBeAttached() // accessible name
  await expect(be.locator('.peerflag')).toHaveAttribute('title', 'Belgium')
  await expect(be.locator('.peerflag img')).toHaveJSProperty('complete', true)
  expect(await be.locator('.peerflag img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
  await expect(peers.getByRole('row').filter({ hasText: '8.8.8.8' }).getByText('United States')).toBeAttached()
  await expect(peers.getByRole('row').filter({ hasText: '192.168.1.20' }).getByLabel('Unknown country')).toBeVisible()
  await expect(peers.getByRole('row').filter({ hasText: '1.2.3.4' }).locator('.peerflag img')).toHaveCount(0, { timeout: 5000 }) // 404 flag is dropped
  await expect(peers.getByText('No countries reported')).toHaveCount(0)

  // Peers without any country (GeoIP off) get an explanation instead of a column of dashes.
  await page.unroute('**/api/v2/sync/torrentPeers**')
  await page.route('**/api/v2/sync/torrentPeers**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ full_update: true, rid: 1, peers: { '10.0.0.5:6881': peer('10.0.0.5', '', '') } }) }))
  await expect(peers.getByText('No countries reported')).toBeVisible({ timeout: 10_000 })
  await page.unroute('**/api/v2/sync/torrentPeers**')
  await row.click(); await page.keyboard.press('Delete')
  await page.getByRole('alertdialog').getByRole('button', { name: /^remove/i }).click()
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
})

for (const skin of ['graphite', 'signal'] as const) {
  test(`${skin}: the details panel beside the table can be resized by dragging or keyboard, and remembers its width`, async ({ page }) => {
    const errors = trackErrors(page)
    await setAppearance(page, skin, 'dark')
    await page.setViewportSize({ width: 1440, height: 900 })
    await signIn(page)
    const name = `a-side-${skin}-${Date.now()}.iso`
    await page.keyboard.press('n')
    const add = page.getByRole('dialog', { name: 'Add torrents' })
    await add.getByLabel(/magnet links or urls/i).fill(fakeMagnet(name))
    await add.getByLabel('Start torrent').uncheck()
    await add.getByRole('button', { name: /add stopped/i }).click()
    const rowOf = () => page.getByRole('grid', { name: 'Torrents' }).getByRole('row').filter({ hasText: name })
    await expect(rowOf()).toBeVisible({ timeout: 15_000 })
    await rowOf().click()
    const toggle = page.getByRole('button', { name: 'Show details' })
    if (await toggle.count()) await toggle.click(); else await page.keyboard.press('Enter')
    const details = page.getByRole('complementary', { name: 'Torrent details' })
    const sep = page.getByRole('separator', { name: 'Resize details panel' })
    await expect(sep).toHaveAttribute('aria-orientation', 'vertical')
    const widthOf = async () => Math.round((await details.boundingBox())!.width)
    await expect.poll(widthOf).toBe(360)
    // Keyboard: Left (towards the table) grows the panel by 24px; Right shrinks it.
    await sep.focus(); await page.keyboard.press('ArrowLeft')
    await expect.poll(widthOf).toBe(384)
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight')
    await expect.poll(widthOf).toBe(360 - 24)
    // Pointer drag to the left grows it a lot, but it stops where the table still has room.
    const b = (await sep.boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + 200); await page.mouse.down()
    await page.mouse.move(b.x - 180, b.y + 200, { steps: 6 }); await page.mouse.up()
    await expect.poll(widthOf).toBeGreaterThan(480)
    const widened = await widthOf()
    await sep.focus(); await page.keyboard.press('Home')
    expect(await widthOf()).toBeLessThanOrEqual(1440 - 420) // never swallows the table
    // Remembered across reloads; double-click resets.
    await sep.focus(); await page.keyboard.press('End'); await page.keyboard.press('ArrowLeft')
    await expect.poll(widthOf).toBe(280 + 24)
    await page.reload()
    await rowOf().click()
    if (await page.getByRole('button', { name: 'Show details' }).count()) await page.getByRole('button', { name: 'Show details' }).click(); else await page.keyboard.press('Enter')
    await expect.poll(widthOf).toBe(280 + 24)
    await page.getByRole('separator', { name: 'Resize details panel' }).dblclick()
    await expect.poll(widthOf).toBe(360)
    expect(widened).toBeGreaterThan(360)
    await rowOf().click(); await page.keyboard.press('Delete')
    await page.getByRole('alertdialog').getByRole('button', { name: /^remove/i }).click()
    expect(errors).toEqual([])
  })
}

for (const skin of ['graphite', 'paper', 'signal'] as const) {
  test(`${skin}: the Torvia version is shown next to the qBittorrent version`, async ({ page }) => {
    await setAppearance(page, skin, 'dark')
    await page.setViewportSize({ width: 1440, height: 900 })
    await signIn(page)
    const { version } = JSON.parse((await import('node:fs')).readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
    const bar = page.locator('.statusbar')
    await expect(bar).toContainText(new RegExp(`torvia ${version.replace(/\./g, '\\.')}`, 'i'))
    await expect(bar).toContainText(/qbittorrent \d|qbt \d/i)
    if (skin === 'graphite') await expect(page.locator('.sidebar__version')).toContainText(`Torvia ${version}`)
    if (skin !== 'signal') await bar.getByRole('link', { name: `Torvia ${version}` }).click().then(() => expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible())
  })
}

const SIM_ROOT = 'Sample.Show.2020.1080p.WEB-DL.x264-GRP'
const addSimTorrent = async (page: import('@playwright/test').Page) => {
  await page.keyboard.press('n')
  const add = page.getByRole('dialog', { name: 'Add torrents' })
  await add.locator('input[type=file]').setInputFiles(fakeTorrentFile(SIM_ROOT, { 'Sample.Show.S01E01.1080p.WEB-DL.x264-GRP.mkv': 3000, [`extras/notes-${Date.now()}.txt`]: 100 }))
  await add.getByLabel('Start torrent').uncheck()
  await add.getByRole('button', { name: /add stopped/i }).click()
  const row = page.getByRole('grid', { name: 'Torrents' }).getByRole('row').filter({ hasText: SIM_ROOT })
  await expect(row).toBeVisible({ timeout: 15_000 })
  return row
}
const removeRow = async (page: import('@playwright/test').Page, row: import('@playwright/test').Locator) => {
  await page.goto('/#/'); await row.click(); await page.keyboard.press('Delete')
  await page.getByRole('alertdialog').getByRole('button', { name: /^remove/i }).click()
}

test('find similar: without search plugins the actions are still there and lead to plugin setup', async ({ page }) => {
  const errors = trackErrors(page)
  const posts: string[] = []
  page.on('request', (r) => { if (r.method() === 'POST' && /\/search\//.test(r.url())) posts.push(r.url()) })
  await setAppearance(page, 'graphite')
  await signIn(page) // real qBittorrent test container: no search plugins
  const row = await addSimTorrent(page)
  await row.click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Search for similar torrents' })).toBeVisible()
  await page.keyboard.press('Escape')
  await row.click(); await page.getByRole('button', { name: 'Show details' }).click()
  const details = page.getByRole('complementary', { name: 'Torrent details' })
  await expect(details.getByRole('link', { name: 'Search for similar torrents' })).toBeVisible() // header button
  await details.getByRole('tab', { name: 'Files' }).click()
  await details.getByRole('link', { name: /^Search for Sample\.Show\.S01E01/ }).click() // per-file button
  // The page explains what is missing and offers the fix; the query is kept for when a plugin exists.
  await expect(page.getByText(/No search plugin is enabled yet/)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText(/exactly 2\.9 KiB \(3,000 bytes\)/)).toBeVisible()
  const mgr = page.locator('.plugins')
  await expect(mgr).toContainText('Python 3')
  await expect(mgr.getByRole('checkbox', { name: /The Pirate Bay/ })).toBeVisible()
  await expect(mgr.getByRole('button', { name: 'Install selected…' })).toBeDisabled()
  // Installing asks first, and cancelling sends nothing.
  await mgr.getByRole('checkbox', { name: /EZTV/ }).check()
  await mgr.getByRole('button', { name: 'Install selected…' }).click()
  const dlg = page.getByRole('alertdialog')
  await expect(dlg).toContainText('run it on the machine where qBittorrent runs')
  await dlg.getByRole('button', { name: 'Cancel' }).click()
  // Custom addresses are validated (https .py only).
  await mgr.getByLabel('Plugin address').fill('http://example.org/x.py')
  await expect(mgr.getByText('Only https:// addresses are accepted')).toBeVisible()
  await expect(mgr.getByRole('button', { name: 'Install…' })).toBeDisabled()
  expect(posts.filter((u) => /install|enable|uninstall/i.test(u))).toEqual([])
  await removeRow(page, row)
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
})

test('search plugins: enable, update, uninstall and install behave and always ask before installing (endpoints stubbed)', async ({ page }) => {
  // No Python/plugins in the test container, so only the search endpoints are stubbed (and their POST bodies recorded).
  const sent: Record<string, string> = {}
  let installed = [{ name: 'eztv', fullName: 'EZTV', version: '1.2', enabled: false, supportedCategories: [{ id: 'all', name: 'All' }] }]
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/api/v2/search/plugins', (r) => r.fulfill(json(installed)))
  for (const ep of ['installPlugin', 'uninstallPlugin', 'enablePlugin', 'updatePlugins']) {
    await page.route(`**/api/v2/search/${ep}`, async (r) => {
      sent[ep] = r.request().postData() ?? ''
      if (ep === 'enablePlugin') installed = installed.map((p) => ({ ...p, enabled: /enable=true/.test(sent[ep] ?? '') }))
      if (ep === 'installPlugin') installed = [...installed, { name: 'piratebay', fullName: 'The Pirate Bay', version: '3.3', enabled: true, supportedCategories: [{ id: 'all', name: 'All' }] }]
      if (ep === 'uninstallPlugin') installed = []
      await r.fulfill({ status: 200, body: '' })
    })
  }
  await setAppearance(page, 'graphite')
  await signIn(page)
  await page.goto('/#/search')
  const mgr = page.locator('.plugins')
  await expect(mgr.getByRole('row').filter({ hasText: 'EZTV' })).toBeVisible({ timeout: 10_000 })
  await expect(mgr.getByRole('switch', { name: 'Enable EZTV' })).toHaveCount(1)
  await expect(mgr.getByRole('checkbox', { name: /EZTV/ })).toHaveCount(0) // installed, so no longer offered as "official, not installed"
  await expect(mgr.getByRole('checkbox', { name: /Pirate Bay/ })).toBeVisible()
  // enable
  await mgr.getByRole('switch', { name: 'Enable EZTV' }).click() // state changes after the server confirms, so click rather than check()
  await expect.poll(() => sent['enablePlugin']).toContain('names=eztv')
  expect(sent['enablePlugin']).toContain('enable=true')
  await expect(page.getByLabel('Search for torrents')).toBeVisible() // now there is an enabled plugin: the search form appears
  // update
  await mgr.getByRole('button', { name: 'Update plugins' }).click()
  await expect.poll(() => 'updatePlugins' in sent).toBe(true)
  // install an official plugin: only after confirming, from the official repository
  await mgr.getByRole('checkbox', { name: /Pirate Bay/ }).check()
  await mgr.getByRole('button', { name: 'Install selected…' }).click()
  expect(sent['installPlugin']).toBeUndefined()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Install' }).click()
  await expect.poll(() => sent['installPlugin']).toContain('raw.githubusercontent.com')
  expect(decodeURIComponent(sent['installPlugin'] ?? '')).toContain('qbittorrent/search-plugins/master/nova3/engines/piratebay.py')
  await expect(mgr.getByRole('row').filter({ hasText: 'The Pirate Bay' })).toBeVisible({ timeout: 10_000 })
  // custom address: a stronger warning
  await mgr.getByLabel('Plugin address').fill('https://example.org/mine.py')
  await mgr.getByRole('button', { name: 'Install…' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Only continue if you trust whoever wrote it')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
  // uninstall asks too
  await mgr.getByRole('button', { name: 'Uninstall EZTV' }).click()
  expect(sent['uninstallPlugin']).toBeUndefined()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Uninstall' }).click()
  await expect.poll(() => sent['uninstallPlugin']).toContain('names=eztv')
})

test('find similar: search for a torrent or an incomplete file, with exact-size matches marked (search endpoints stubbed)', async ({ page }) => {
  // A test qBittorrent has no Python or search plugins, so only the search endpoints are stubbed; everything else is real.
  const calls: string[] = []
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/api/v2/search/plugins', (r) => r.fulfill(json([{ name: 'sample', fullName: 'Sample plugin', enabled: true, supportedCategories: [{ id: 'all', name: 'All categories' }] }])))
  await page.route('**/api/v2/search/start', async (r) => { calls.push(r.request().postData() ?? ''); await r.fulfill(json({ id: 7 })) })
  await page.route('**/api/v2/search/results**', (r) => r.fulfill(json({ status: 'Stopped', total: 3, results: [
    { fileName: 'Sample.Show.2020.1080p.WEB-DL.x264-GRP', fileUrl: 'magnet:?xt=urn:btih:aaa', fileSize: 3100, nbSeeders: 12, nbLeechers: 1 }, // same size as the torrent (3000 + 100)
    { fileName: 'Sample.Show.2020.720p.HDTV', fileUrl: 'magnet:?xt=urn:btih:bbb', fileSize: 999999, nbSeeders: 3, nbLeechers: 0 },
    { fileName: 'Sample.Show.S01E01.1080p.WEB-DL.x264-OTHER.mkv', fileUrl: 'magnet:?xt=urn:btih:ccc', fileSize: 3000, nbSeeders: 5, nbLeechers: 2 }, // same size as the first file
  ] })))
  await page.route('**/api/v2/search/stop', (r) => r.fulfill({ status: 200, body: '' }))
  await page.route('**/api/v2/search/delete', (r) => r.fulfill({ status: 200, body: '' }))
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await signIn(page)
  const row = await addSimTorrent(page)

  // 1. Torrent level, from the context menu.
  await row.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Search for similar torrents' }).click()
  await expect(page.getByRole('heading', { name: 'Search', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Search for torrents')).toHaveValue('Sample Show 2020')
  await expect(page.getByText(/exactly 3\.0 KiB \(3,100 bytes\)/)).toBeVisible()
  const hit = page.getByRole('row').filter({ hasText: 'Sample.Show.2020.1080p.WEB-DL.x264-GRP' })
  await expect(hit).toBeVisible({ timeout: 10_000 })
  await expect(hit.getByText('Same size')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: '720p.HDTV' }).getByText('Same size')).toHaveCount(0)
  expect(calls.some((c) => c.includes('pattern=Sample+Show+2020') || c.includes('pattern=Sample%20Show%202020'))).toBe(true)
  expect(page.url()).toMatch(/#\/search$/) // the request was consumed; a reload won't repeat it

  // 2. File level, from the Files tab (the file is not downloaded, so it is "incomplete").
  await page.goto('/#/')
  await row.click(); await page.getByRole('button', { name: 'Show details' }).click()
  await page.getByRole('complementary', { name: 'Torrent details' }).getByRole('tab', { name: 'Files' }).click()
  await page.getByRole('link', { name: 'Search for Sample.Show.S01E01.1080p.WEB-DL.x264-GRP.mkv' }).click()
  await expect(page.getByLabel('Search for torrents')).toHaveValue('Sample Show S01E01')
  await expect(page.getByText(/exactly 2\.9 KiB \(3,000 bytes\)/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'x264-OTHER' }).getByText('Same size')).toBeVisible({ timeout: 10_000 })

  await removeRow(page, row)
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
})

test('settings: choose how many idle minutes before sign-out, or turn it off (real qBittorrent preference)', async ({ page }) => {
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await signIn(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  const section = page.locator('[data-section="signin"]')
  const minutes = section.getByLabel(/Sign out after being idle/)
  const never = section.getByRole('switch', { name: 'Never sign out' })
  const serverValue = async () => ((await (await page.request.get('/api/v2/app/preferences')).json()) as { web_ui_session_timeout: number }).web_ui_session_timeout
  const save = async () => { await page.getByRole('region', { name: 'Unsaved changes' }).getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByText('Saved 1 setting')).toBeVisible() }
  await expect(minutes).toHaveValue('60') // qBittorrent's default is 3600 seconds
  await expect(never).not.toBeChecked()

  // A custom number of minutes becomes seconds on the server.
  await minutes.fill('15'); await save()
  expect(await serverValue()).toBe(900)
  await page.reload()
  await expect(section.getByLabel(/Sign out after being idle/)).toHaveValue('15')

  // Too short is refused before it reaches the server.
  await minutes.fill('0.5')
  await expect(section.getByText('At least 1 minute')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Unsaved changes' }).getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await page.getByRole('region', { name: 'Unsaved changes' }).getByRole('button', { name: 'Discard' }).click()

  // "Never sign out" is stored as 0 and disables the number box.
  await never.check(); await expect(minutes).toBeDisabled(); await save()
  expect(await serverValue()).toBe(0)
  await page.reload()
  await expect(section.getByRole('switch', { name: 'Never sign out' })).toBeChecked()
  await expect(section.getByLabel(/Sign out after being idle/)).toBeDisabled()

  // Turning it back on restores the default hour; put the server back as we found it.
  await section.getByRole('switch', { name: 'Never sign out' }).uncheck()
  await expect(section.getByLabel(/Sign out after being idle/)).toHaveValue('60'); await save()
  expect(await serverValue()).toBe(3600)
  expect(errors).toEqual([])
})

for (const skin of ['graphite', 'paper', 'signal'] as const) {
  test(`${skin}: a page's header stays in view however far the page scrolls`, async ({ page }) => {
    const errors = trackErrors(page)
    await setAppearance(page, skin, 'light')
    await signIn(page)
    await page.goto('/#/settings')
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeInViewport()
    // The last section is several screens down; jumping there must not take the title and search box with it.
    await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'About' }).click()
    await expect(page.getByRole('heading', { name: 'About Torvia', level: 2 })).toBeInViewport()
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeInViewport()
    await expect(page.getByRole('searchbox', { name: 'Search settings' })).toBeInViewport()
    expect(errors).toEqual([])
  })
}

test('settings: switch to another Web UI or the built-in one; a folder without a Web UI is refused (real qBittorrent)', async ({ page }) => {
  const errors = trackErrors(page)
  await setAppearance(page, 'graphite')
  await signIn(page)
  const server = async () => {
    const p = (await (await page.request.get('/api/v2/app/preferences')).json()) as { alternative_webui_enabled: boolean; alternative_webui_path: string }
    return { enabled: p.alternative_webui_enabled, path: p.alternative_webui_path }
  }
  const home = await server()
  const section = page.locator('[data-section="webui"]')
  const toggle = section.getByRole('switch', { name: /Use an alternative Web UI/ })
  const folder = section.getByLabel(/Alternative Web UI folder/)
  const save = page.getByRole('region', { name: 'Unsaved changes' }).getByRole('button', { name: 'Save', exact: true })
  try {
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(toggle).toBeChecked()
    await expect(folder).toHaveValue(home.path)

    // A folder without a Web UI would make every page fail (HTTP 500): it is refused before anything is saved.
    await folder.fill('/config'); await save.click()
    await expect(section.getByText(/No Web UI here/)).toBeVisible()
    await expect(save).toBeDisabled()
    await folder.fill('relative/folder'); await save.click()
    await expect(section.getByText(/Enter the full path/)).toBeVisible()
    expect(await server()).toEqual(home)

    // Another Web UI (run-qbt.sh mounts a second copy at /torvia-alt): confirm with the way back, save, reload from there.
    await folder.fill('/torvia-alt'); await save.click()
    const toFolder = page.getByRole('alertdialog', { name: 'Switch to another Web UI?' })
    await expect(toFolder).toContainText(`to ${home.path}.`)
    await toFolder.getByRole('button', { name: 'Save and switch' }).click()
    await expect(page).toHaveURL(/\/$/) // hash route dropped: a fresh load of the root page
    await expect(page.getByRole('grid', { name: 'Torrents' })).toBeVisible()
    expect(await server()).toEqual({ enabled: true, path: '/torvia-alt' })

    // Back to qBittorrent's built-in Web UI.
    await page.getByRole('link', { name: 'Settings' }).click()
    await toggle.uncheck(); await save.click()
    const toBuiltin = page.getByRole('alertdialog', { name: 'Switch to qBittorrent’s built-in Web UI?' })
    await expect(toBuiltin).toContainText('“Files location” to /torvia-alt.')
    const torviaErrors = [...errors] // the built-in UI's own console output is not ours to judge
    await toBuiltin.getByRole('button', { name: 'Save and switch' }).click()
    await expect(page).toHaveTitle(/qBittorrent/)
    expect((await server()).enabled).toBe(false)
    // The refused folders answer 404/400 on purpose; nothing else may fail.
    expect(torviaErrors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
  } finally {
    await page.request.post('/api/v2/app/setPreferences', { form: { json: JSON.stringify({ alternative_webui_enabled: true, alternative_webui_path: home.path }) } })
  }
})
