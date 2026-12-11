# Changelog

All notable changes to Torvia are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/). Release notes on GitHub are taken from the matching section below.

## [Unreleased]

### Added
- **Switch Web UIs from Torvia:** *Settings → Web UI* can turn the alternative Web UI off (back to qBittorrent's built-in Web UI) or point qBittorrent at another Web UI folder, such as VueTorrent. Before saving a folder, Torvia asks qBittorrent whether it really holds a Web UI (`public/index.html`): a wrong folder would make every page fail to load. It then shows how to come back, saves and reloads the page into the new Web UI. Until now the only way out of Torvia was qBittorrent's desktop app or its config file.
- **RSS automation switches:** the RSS page has *Fetch feeds automatically* and *Download matching articles automatically* (also in *Settings → RSS*, with the refresh interval). Turning on automatic downloading asks first: qBittorrent then immediately downloads every unread article that an enabled rule matches.
- **Name and rename feeds:** a feed can get its own name when you add it (it used to be named after the website's host), and feeds and folders can be renamed. Rules can be renamed in their editor.
- **Category and tags for download rules** are dropdowns: pick from qBittorrent's categories and tags, or type a new name to create one. New names are created in qBittorrent when you save the rule, so cancelling leaves nothing behind.
- **Rule preview:** each rule's editor lists the articles it matches now (qBittorrent's own matching), updated on every save.

### Changed
- **One page layout:** Search, RSS, Create, Statistics, Logs and Settings now share the same width, margins and header (title on the left, the page's own controls on the right, staying in view as you scroll), in every style. They used to be anywhere from 380 to 1400 pixels wide. Statistics gets a title, Settings lists its sections in a column beside them, Create shows its tasks beside the form, and inputs have one height everywhere. On narrow screens each page stacks into a single column.

### Fixed
- Download rules: the category and save path you chose were silently ignored. qBittorrent 5 reads them from a newer part of the rule, which Torvia didn't write; it does now.
- A feed added while automatic fetching is off stayed empty until you pressed *Refresh*: Torvia now fetches it once when it's added, and shows new articles within seconds instead of at the next 20-second check.
- The *Download rules* editor was squeezed into a narrow column with oversized fields; it now uses the page width, with the preview beside the form.

## [0.1.3] - 2026-11-15

Fixes finding the similar-torrent search (it was hidden when search wasn't set up), adds a search plugin manager, and lets you choose how long an idle sign-in lasts.

### Added
- **Sign out after being idle:** *Settings → Sign-in* lets you choose how many minutes of inactivity end your sign-in (1 minute to 1 year), or switch it off with **Never sign out**. It changes qBittorrent's own session timeout (default 60 minutes), so it also applies when the browser is closed. Torvia keeps polling while it is open, so the timer mostly matters after a tab is closed or a device sleeps.
- **Search plugin manager** on the Search page: see installed plugins, enable or disable them, update them, uninstall, install qBittorrent's official plugins in one click, or install one from an https address. Every install asks first, because a plugin is a Python program qBittorrent downloads and runs on the server (a custom address gets a stronger warning). The panel also explains that search needs Python 3 on the qBittorrent machine and at least one enabled plugin.
- **A magnifier in the details header** that runs *Search for similar torrents* for the selected torrent.

### Changed
- *Search for similar torrents* and the per-file search button are now always shown. In 0.1.2 they were hidden whenever qBittorrent's search wasn't set up, with no hint why. They now lead to the Search page, which explains what is missing and helps fix it; the query and size are kept for when a plugin is enabled.

### Fixed
- The plugin panel no longer collapses on its own when a plugin gets enabled.

## [0.1.2] - 2026-11-15

Help for stuck downloads (find similar torrents and files), peer country flags, a resizable details panel in Graphite and Signal, and the Torvia version in the status bar.

### Added
- **Find similar torrents for stuck downloads:** *Search for similar torrents* (right-click menu and command palette) opens Search pre-filled with the torrent's name cleaned of encode tags and release group, and a *Search for this file* button appears next to every incomplete file in the Files tab. Results with exactly the same size are marked *Same size*. The buttons only appear when qBittorrent's search is usable (Python and an enabled plugin). Matching and moving files is still manual: put the matching file in the torrent's folder under the same name and run *Recheck*.
- **Graphite and Signal:** the details panel beside the table can now be resized by dragging the handle on its left edge (or with the left and right arrow keys; Home and End jump to the widest and narrowest; double-click resets). The width is remembered. It always leaves room for the table.
- **Torvia version everywhere:** shown next to the qBittorrent version in the status bar of all three styles (Graphite also in the sidebar header). In Graphite and Paper it links to *Settings → About*.
- **Peers tab:** a Country column with the flag and two-letter code for each peer (hover for the country name). Peers on private addresses show a dash; if none of the peers has a country, a note explains how to turn on *Resolve peer countries* in qBittorrent. The 257 flags ship inside the app (flag-icons, MIT), so nothing is fetched from the internet; this adds about 0.9 MB to the download.

### Fixed
- **`docker/compose.yml`:** the Torvia installer step no longer stops qBittorrent from starting when GitHub can't be reached (for example a NAS booting before its network is up). It retries, then keeps the installed version and exits cleanly. Files are now owned by the same user as qBittorrent.

## [0.1.1] - 2026-11-15

Update notice, a resizable details panel in Paper, and layout fixes for the installed app and long file names.

### Added
- **Update notice:** a dismissible banner when a newer Torvia release exists, plus *Settings → About* with the version, a "Check now" button and an on/off switch. It asks GitHub's public releases page once a day, anonymously; this is Torvia's only request outside qBittorrent. On by default, see `docs/adr/0014-update-check.md`.
- **Paper:** the details panel can be resized by dragging the handle above it (or with the arrow keys; double-click resets). The height is remembered.

### Fixed
- **Installed app / notched phones:** content no longer runs under the status bar, notch or home indicator (safe-area insets).
- **Files tab:** very long file and folder names are cut off with an ellipsis (full name in the tooltip) instead of wrapping one character per line; on narrow screens the table scrolls sideways. Right-to-left names display correctly.

## [0.1.0] - 2026-11-15

First public preview. A complete alternative WebUI for qBittorrent 5.0 or newer: static files only, served by qBittorrent itself, installed by extracting a folder and pointing qBittorrent at it.

### Added

**Install and packaging**
- One archive, `torvia.zip`, containing a single `torvia` folder (`public` for the sign-in page, `private` for the app). Extract it into the qBittorrent folder, tick *Use alternative WebUI*, set *Files location* to that folder. `INSTALL.txt` inside the archive covers Windows, macOS, Linux, Docker, Portainer and NAS setups, updating, and going back to the stock WebUI.
- A stable download link (`/releases/latest/download/torvia.zip`), `SHA256SUMS.txt`, and a ready-made `docker/compose.yml` that installs Torvia next to qBittorrent.
- Every archive is installed into a fresh qBittorrent and verified by CI before it is published.

**Looks**
- Three styles, each in light and dark (or following the system): **Graphite** (sidebar and side details), **Paper** (desktop toolbar, bottom details) and **Signal** (query-first console with grouped rows). Choose them in *Settings → Appearance*, from the Appearance button, from the command palette, or on the sign-in page.
- File-type icons by extension (Material Icon Theme), UI icons from Hugeicons.

**Torrent list**
- Virtualised table that stays fast with large libraries; sorting, multi-select (click, Ctrl/⌘-click, Shift-click) and full keyboard navigation.
- Status views, categories and tags with live counts; a query language (`state:seeding cat:movies size:>1GB -tag:archive`) in every search box, with chips, autocomplete and saved views in Signal.
- Column chooser (show, hide and reorder, 8 extra optional columns), row density (compact, comfortable, spacious) and saved table layouts.
- Live connection status with automatic recovery when qBittorrent becomes unreachable.

**Torrent actions**
- Start, stop, force start, recheck, reannounce, remove (deleting files is opt-in and clearly marked), category, tags, location, rename, queue order, per-torrent speed limits, sequential download, first/last piece priority, super seeding, automatic torrent management, copy name, hash or magnet link.
- Available from the right-click menu, the selection bar, single-key shortcuts and the command palette (Ctrl/⌘ K). Every action reports success, or qBittorrent's own reason for failing.
- Add torrents from magnet links, URLs or `.torrent` files with the dialog (`N`), drag and drop, or by pasting a magnet link.

**Details**
- Overview, **Files** (folder tree, per-file and per-folder priority, rename), **Trackers**, **Peers** and **Statistics** (progress, ratio, availability, live speed, swarm) tabs.

**Pages**
- **Statistics** with live speed charts, totals, global ratio, torrents by status, library by category and share-ratio distribution.
- **Search** (qBittorrent search plugins), **RSS** (feeds, articles, auto-download rules), **Create torrent**, and **Logs** (filter by level, search, download).
- **Settings**: about 40 qBittorrent preferences in searchable sections (hidden when your version doesn't report them), category and tag management, global and alternative speed limits, and opt-in download-completion notifications.

**Quality**
- Tested end to end against real qBittorrent 5.0.5, 5.1.4, 5.2.0 and 5.3.0 in CI.
- Automated WCAG 2.2 AA audit across every screen, dialog and menu in all six style and mode combinations, plus a contrast test on every colour pairing. A manual checklist is in `docs/accessibility.md`.
- Strict Content-Security-Policy, no external requests, no analytics. The web app manifest makes Torvia installable from supporting browsers.
- 13 architecture decision records in `docs/adr/`.

### Known limitations
- English only; translations are planned (see `docs/adr/0011-i18n-deferred.md`).
- No offline mode and no service worker, by design (`docs/adr/0012-pwa-without-service-worker.md`).
- Search needs Python and at least one search plugin installed in qBittorrent; Create torrent needs a qBittorrent version that exposes the torrent creator API. Both were only exercised against test servers without real plugins or large sources.
- The phone layout is usable but basic (the section bar and status bar scroll or wrap on narrow screens).
- Opening or downloading a torrent's files from the browser is not supported.
- Speed history charts start when the page opens; qBittorrent does not provide history.
- System notifications need HTTPS or localhost; over plain HTTP only in-page messages are available.

[Unreleased]: https://github.com/SamerBerjawi/torvia/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/SamerBerjawi/torvia/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/SamerBerjawi/torvia/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/SamerBerjawi/torvia/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/SamerBerjawi/torvia/releases/tag/v0.1.0
