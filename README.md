# Torvia

A next-generation alternative WebUI for [qBittorrent](https://github.com/qbittorrent/qBittorrent).
Static assets only — no backend, database or extra container. qBittorrent serves it and handles authentication.

## Screenshots

Real qBittorrent 5.3 with a handful of locally created sample torrents (no traffic, so speeds are empty). Regenerate with `bash scripts/screenshots/run.sh`.

![Graphite (dark): torrent list with the details panel](docs/screenshots/graphite-dark.png)
*Graphite, dark: sidebar with live counts, selection bar, details panel.*

![Paper (light): torrent list with the Files tab](docs/screenshots/paper-light.png)
*Paper, light: desktop-style toolbar and status segments; the Files tab shows the folder tree with per-file priority.*

![Signal (dark): query bar and grouped rows](docs/screenshots/signal-dark.png)
*Signal, dark: query-first console. Typed queries become chips, rows are grouped by category.*

<table>
<tr>
<td width="50%"><img src="docs/screenshots/statistics-graphite-light.png" alt="Statistics page in Graphite light"><br><em>Statistics: live speed, totals, torrents by status, library by category.</em></td>
<td width="50%"><img src="docs/screenshots/settings-paper-dark.png" alt="Settings page with the style picker in Paper dark"><br><em>Settings: pick a style and mode, then the searchable qBittorrent preferences.</em></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/palette-signal-light.png" alt="Command palette in Signal light"><br><em>Command palette (Ctrl/⌘ K): every action, plus switching style and mode.</em></td>
<td></td>
</tr>
</table>

## Install

Torvia is just a folder of files. Download it, put it in your qBittorrent folder, point qBittorrent's WebUI at it. Nothing to build, run or configure beyond that. Requires **qBittorrent 5.0 or newer**.

### Existing qBittorrent installation (Windows, macOS, Linux, NAS)

1. Download **`torvia.zip`** from the [latest release](https://github.com/SamerBerjawi/torvia/releases/latest) and extract it. You get one folder, `torvia`, containing `public` and `private`.
2. Put that `torvia` folder anywhere qBittorrent can read (for example next to its configuration folder).
3. In qBittorrent open **Tools → Options → Web UI** and tick **Use alternative WebUI**.
4. Set **Files location** to the `torvia` folder, the one that *contains* `public`.
5. Click **Apply** and reload the WebUI page (Ctrl+F5).

### Docker, Portainer, UGREEN / Synology / QNAP

The same three steps, with the folder inside the container's `/config` volume:

1. Extract `torvia.zip` into the folder you mount as `/config` (so it is `/config/torvia` inside the container).
2. WebUI → **Tools → Options → Web UI → Use alternative WebUI**, **Files location** = `/config/torvia` (the path *inside the container*).
3. Apply and reload.

**Prefer not to touch files?** [`docker/compose.yml`](docker/compose.yml) is a ready-made stack (qBittorrent + a one-shot job that downloads Torvia into `/config/torvia` before qBittorrent starts). In Portainer: *Stacks → Add stack → Web editor*, paste it, deploy. Re-deploying updates Torvia; set `TORVIA_VERSION=0.1.0` to pin one.

Can't open the WebUI to change the setting? Stop qBittorrent and add this under `[Preferences]` in `qBittorrent.conf`:

```
WebUI\AlternativeUIEnabled=true
WebUI\RootFolder=/config/torvia
```

### Updating and going back

- **Update:** extract the new `torvia.zip` *next to* the old folder, then swap the two folder names (don't delete files one by one inside the live folder: qBittorrent switches the alternative WebUI off if `index.html` vanishes for a moment). Hard-refresh the browser afterwards.
- **Back to the stock WebUI, or another one:** in Torvia, **Settings → Web UI**: turn off **Use an alternative Web UI** for qBittorrent's own WebUI, or enter another WebUI folder (VueTorrent, say). Torvia first checks that the folder really holds a WebUI, then reloads the page into it. Without Torvia: untick **Use alternative WebUI** in qBittorrent's Options (or remove `WebUI\AlternativeUIEnabled` from `qBittorrent.conf`).
- **Verify a download:** compare with `SHA256SUMS.txt` from the release page.

Torvia tells you when a new version is out: a banner appears once per release (Settings → About has a switch to turn it off). This check is the only request Torvia makes outside qBittorrent: an anonymous call to GitHub's public releases page, at most once a day.

Every release archive is installed into a fresh qBittorrent and checked by CI before it is published (`e2e/smoke-release.sh`).

## Features
- **Three skins, each light & dark** (or follow the system): *Graphite* (sidebar + side details), *Paper* (desktop toolbar + bottom details), *Signal* (query-first console with grouped rows and live speed sparklines). Choose under **Settings → Appearance**, from the **Appearance** button (sidebar footer in Graphite, top bar in Paper and Signal), from the command palette (Ctrl/⌘ K → "Style: …"), or on the sign-in page.
- Virtualised table for large libraries, sortable columns, multi-select (click, ⌘/Ctrl-click, Shift-click), keyboard navigation (↑↓ / j k, Space, Enter, Esc, ⌘/Ctrl-A, `/` or ⌘/Ctrl-K to search).
- Status views, categories and tags with live counts.
- Query language in every search box: `ubuntu state:downloading cat:linux tag:4k size:>1GB ratio:<1 progress:>=50 -cat:films`. Signal adds chips, autocomplete and saved views.
- IDE-style file-type icons (Material Icon Theme) from the extension; release-name hints pick video/audio/image folder icons for multi-file torrents.
- **Statistics** page (`#/statistics`): live download/upload charts, all-time and session totals, global ratio, peers, torrents by status, library by category, share-ratio distribution, top uploaders.
- Per-torrent **Statistics** tab: progress / ratio / availability rings, live speed, swarm (connected vs. available), time active and totals.
- Connection-loss banner with automatic recovery.
- **Torrent actions** from the right-click menu, the selection bar, single-key shortcuts and the **⌘K command palette**: start, stop, force start, recheck, reannounce, remove (optionally with files), set category/tags/location, rename, queue order, speed limits, sequential download, first/last piece priority, super seeding, automatic management, copy name/hash/magnet.
- **Add torrents** from magnet links, URLs or .torrent files — via the dialog (N), drag & drop anywhere, or pasting a magnet link.
- Toast notifications for every action, with qBittorrent's error reason on failure.
- **Find similar torrents for stuck downloads:** when every peer is missing the same pieces, only a different swarm can finish the job. *Search for similar torrents* (right-click menu or Ctrl/⌘ K) searches with the release name cleaned of encode tags and release group, and a *Search for this file* button sits next to every incomplete file in the Files tab. Results with exactly the same size are marked **Same size**. The actions are always there (right-click menu, a magnifier in the details header, and next to incomplete files). If search isn't set up yet, they take you to the Search page, which explains what's missing and lets you install qBittorrent's official search plugins in one click, with a confirmation first. Search needs **Python 3** on the machine running qBittorrent (the LinuxServer image has it) and at least one enabled plugin. See [Unsticking a stalled download](#unsticking-a-stalled-download).
- Tested end to end against real qBittorrent 5.0, 5.1, 5.2 and 5.3.

### Unsticking a stalled download
If a torrent sits at the same percentage and its few peers all have exactly what you have, the missing pieces are in nobody's copy. Another torrent that contains the same file can supply them, even with a different infohash:

1. **Find what's missing.** In the **Files** tab, look for files below 100%. Often it's one file in a pack.
2. **Search for it.** Use the magnifier next to that file (*Search for this file*), or *Search for similar torrents* for the whole release (right-click the torrent, or the magnifier at the top of the details panel). The first time, the Search page helps you add a search plugin. A result marked **Same size** is very likely identical.
3. **Download only that file.** Add the other torrent, set everything to *Skip*, then give just the matching file *Normal* priority (the Files tab sets priorities for files and folders).
4. **Move it over.** Put the finished file in the stuck torrent's folder under exactly the same path and name (the Files tab can rename).
5. **Recheck** the stuck torrent. qBittorrent keeps every piece that verifies, so pieces fully covered by that file complete. A few pieces at the file's edges may still need the original swarm.

Torvia finds the candidates; moving the file and rechecking is still manual, and the match has to be byte-identical (a different encode of the same episode won't verify).

## Third-party code
- Charts: [Bklit UI](https://github.com/bklit/bklit-ui) (MIT), vendored in `src/vendor/bklit` by `scripts/vendor-bklit.mjs`.
- File icons: [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) (MIT), generated by `scripts/gen-file-icons.mjs`.
- UI icons: [Hugeicons Free](https://hugeicons.com) (MIT).
- Country flags: [flag-icons](https://github.com/lipis/flag-icons) (MIT), copied into the build by `scripts/copy-flags.mjs` (licence included next to the files).

## Develop

```bash
pnpm install
TORVIA_QBT_URL=http://localhost:8080 pnpm dev:login   # sign in at http://localhost:5174
TORVIA_QBT_URL=http://localhost:8080 pnpm dev         # app at http://localhost:5173
pnpm check                                            # typecheck + tests + build + package guards
pnpm build && pnpm e2e:qbt [tag]                      # start real qbittorrent-nox in Docker with dist/torvia as alt WebUI
pnpm e2e                                              # Playwright end-to-end tests against it
bash scripts/screenshots/run.sh                       # regenerate docs/screenshots against a throwaway qBittorrent
pnpm build && pnpm package                            # dist/torvia.zip (+ versioned copy)
bash e2e/smoke-release.sh dist/torvia.zip             # install the archive into a fresh qBittorrent and verify it
```

## Also included
Search (qBittorrent search plugins, also reachable from any torrent or file via *Search for similar*), RSS feeds and auto-download rules, torrent creator, execution log, statistics charts, settings, category/tag management, column chooser with density and saved layouts, global speed limits, opt-in download notifications, and an installable web-app manifest. Design decisions: `docs/adr/`. Accessibility: `docs/accessibility.md`.

## How packaging works
qBittorrent serves `public/` to signed-out clients and `private/` to signed-in ones (falling back to `public/`). So the build
produces two independent bundles: a tiny sign-in page and the app. See `CLAUDE.md` for the constraints this imposes.

## Changelog
See [CHANGELOG.md](CHANGELOG.md) and the [Releases](https://github.com/SamerBerjawi/torvia/releases) page.

## License
MIT — see `LICENSE`. Bundled third-party code (Bklit UI charts, Material Icon Theme, fonts) keeps its own MIT/OFL licences; see "Third-party code" above.

## Releasing (maintainers)
Bump `version` in `package.json`, add a `## [x.y.z]` section to [`CHANGELOG.md`](CHANGELOG.md) (the release notes are taken from it, and the release fails without it), commit, then either `git tag vX.Y.Z && git push origin vX.Y.Z`, or run the **Release** workflow manually with **publish** ticked (Actions tab, or `gh workflow run release.yml --ref <branch> -f publish=true`), which tags `vX.Y.Z` on that commit for you. A manual run without *publish* is a dry run. The Release workflow checks the tag matches, runs all checks, smoke-tests the archive in a fresh qBittorrent, and publishes `torvia.zip`, `torvia-X.Y.Z.zip` and `SHA256SUMS.txt`. Versions containing a hyphen (`0.2.0-rc.1`) are marked pre-release; plain versions become *Latest*, which makes `…/releases/latest/download/torvia.zip` work.
