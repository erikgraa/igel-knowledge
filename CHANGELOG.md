# Changelog

All notable changes to IGEL Knowledge are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

- Timeline shows hotfix (PR) builds under their release by default (hide them under Options). When a newer build on the same line exists, the release panel links straight to it.
- Timeline: a full-width chart that labels feature releases, a one-line summary instead of six stat tiles, and calm release rows. Each release line keeps one colour, its line number is set in bold, and an option groups rows by line. Selecting a release or dot opens a side panel with its verdict, fixes, CVEs, support line, highlights, hotfix builds and numbered sources.
- CVE fixes per release: totals for CVE IDs, Critical, High and CISA known-exploited, stacked severity bars per build, the builds with the most Critical fixes, and every build that fixes a known-exploited CVE.
- UMS environments: a matrix per area (server OS, console OS, database, Web App browser) with version chips, entries first listed in the past year and dropped in the past two, and a clear added/removed/changed-range diff between two builds, with shortcuts for the previous line and a year earlier. Entries are normalised across IGEL's varying formats.
- Feature slides: "how to enable it" entries say which app to use (UMS profile or IGEL Setup, UMS Web App, UMS Console), show the menu path as crumbs with the setting highlighted, and show registry keys with their defaults. Tabs are named for what they hold (Where to set it, Registry key, Commands, Notes) instead of "Info". The smartcard removal slide now lists its options and the registry key.
- Upgrade notes: one checklist of every note, tagged (rollback, back up first, check compatibility, after updating). "Upgrading from" highlights the notes on your path, pre-filled from My build → latest; ticks are remembered in this browser and "Copy checklist" produces plain text for a change ticket.
- My build → latest: two steps (what you run, which build) and one verdict with the reason, newer builds on the way, documented fixes, CVE IDs and days behind. The choice is remembered in this browser.
- Featured releases: a security band with Critical/High counts, known-exploited callout and top CVSS scores; "Also in this release" as area/change rows with registry keys as code; numbered [n] sources; "Under the hood" folded into a "Built on" line.
- Issue, advisory, feature and release details open in a side panel (bottom sheet on phones) with ↑/↓ to step through results.
- Search groups results by kind, shows recent searches and a full-text preview of the selected result.
- Polish: one status-label style, self-hosted Inter Display for headings (OFL, Latin subset), page transitions, loading placeholders, hedgehog empty states and 404, more space between cards, and a bottom tab bar plus folded filters on phones.

- Redesigned the site shell: a slim sticky top bar with five sections (Releases, Issues, Advisories, Upgrades, Timeline), a page hero with eyebrow, title, one-line lede and sub-tabs, and a single-row footer. Support now sits under Upgrades and All features under Releases; Trivia and feeds moved to the footer. Every existing URL, `?view=` and legacy `#anchor` still works.
- Added a home page with a search box and "Find an answer" shortcuts to the six main questions.
- Reduced visual noise: one orange accent for brand, current tab and calls to action; selected filters use the text colour; filter rows use inline labels; issue results lead with the title and one meta line; emoji removed from navigation and filter chips. Warm neutral light and dark themes, light by default unless the system prefers dark.

- Added per-build documented fix counts to the release timeline and All features. Each badge opens the matching IGEL OS or UMS fixes in issue search.

- Split Highlights, Upgrades, Support and Timeline into focused views with consistent navigation. Highlights separates latest releases from featured slideshows; the release timeline and CVE heatmap share product and year filters.
- Added derived update urgency for OS and UMS releases and a comparison of documented changes from an installed build to the latest on its track.
- Added a release timeline heatmap of documented CVE fixes, with links to the underlying notes and a coverage explanation when no CVE IDs are indexed.
- Replaced header resource labels with accessible icons, displayed the blog URL in the footer, and made external source links open in a new tab.

## [0.7.0] - 2026-12-05

### Changed

- Renamed the repository and site to **IGEL Knowledge**. Existing release and feed URLs on `igel.graa.dev` are unchanged.

### Added

- Search known issues, documented fixes and limitations across OS, UMS and Cloud Gateway, with multi-build filters, documented workarounds and weekly enrichment.
- Browse release-specific security fixes and High/Critical CVE highlights with published CVSS ratings.
- Compare features across versions, browse release highlights and upgrade precautions, or draw a sourced trivia question.
- Compare exact UMS supported environments, explore platform compatibility changes and distinguish current, maintained and LTS lines from older releases.

## [0.6.0] - 2026-12-03

### Added

- Feature slideshows for every feature release of the last ~12 months: IGEL OS 12.10.0, 12.9.0 and 12.8.0, and UMS 12.15.100, 12.14.100, 12.13.100, 12.12.100, 12.11.100 and 12.10.100. Settings paths the release notes don't spell out are marked ⚠.
  - Each deck opens with a headlines slide, and each slide covers what changed, why it matters, enablement snippets (UMS paths, IMI REST API, PowerShell, IGEL OS shell), tidbits and source links.
  - Slides can be deep-linked with `#release/slide`.
- Two-lane OS/UMS timeline with stats, filters and a year-by-year list covering every IGEL OS 12 and UMS 12 release.
  - Year tabs (default: the newest year) zoom the chart to one year with month ticks; `#os`, `#2025` and `#os/2025` deep links.
  - Hotfix (PR) builds fold under their release in a "+N hotfix builds" group, opened automatically when it holds the latest build; clicking a dot in "All years" jumps to that row.
- Search on every page. <kbd>/</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> opens it, <kbd>↑</kbd>/<kbd>↓</kbd> moves, <kbd>Enter</kbd> opens a result and <kbd>Esc</kbd> closes it. It covers releases, slide titles, areas and registry keys.
- API page with curl and PowerShell examples and copy buttons for `releases`, `os`, `ums`, `latest` and `featured`, `feed.xml` and `feed.json`.
- RSS 2.0 and JSON Feed 1.1 feeds, plus static JSON API under `/api/`.
- Daily GitHub Actions refresh of OS and UMS release dates.
  - It commits only when something changed and then redeploys Pages.
  - It uses only `GITHUB_TOKEN`.
- Weekly slide drafts (`draft-slides.yml`): opens a "Curate slides for …" issue per feature release without a slideshow, with IGEL's release notes embedded, and assigns it to Copilot coding agent (via the `COPILOT_ASSIGN_TOKEN` secret), which opens a PR with the deck.
- Deck schema validation in the build (`scripts/deck.py`).
- Docker image built on unprivileged nginx-alpine. It is tagged `latest` from `main`, and `X.Y.Z`, `X.Y` and `stable` from release tags.
- Custom domain `igel.graa.dev`, and a configurable base URL (`--base-url` / `SITE_URL`).
- Version shown in the footer, dark/light theme, a themed 404 page, and a logo that links home.
- Explicit "latest" releases.
  - A "Latest releases" strip on the home page shows IGEL OS, IGEL OS LTS and UMS cards.
  - The timeline adds LATEST / LATEST LTS badges and a ringed dot, and search results show the same badges.
  - The API adds `latest` / `latestLts` fields on every release, and `data.js` gains a `latest` map.
- New release-notes-reader hedgehog icon.
- Link previews: a 1200×630 `og.png` card (source `scripts/og-card.html`) and Open Graph / Twitter card tags on every page, generated by the build from each page's title and description.
- Support and end-of-support data.
  - A new Support page shows generation cards (OS 12, UMS 12, OS 11, UMS 6), release-line statuses (current, LTS, maintained, superseded), activity bars, the estimated LTS end and the lifecycle policy with its source.
  - The home page shows end-of-maintenance alerts, status pills on featured releases and a Support panel per deck.
  - The timeline gains a support-status toggle, and search covers support lines and generations.
  - New `/api/support.json`, and every release gains a `support` field.
  - The daily workflow re-reads IGEL's lifecycle page, redeploys daily so date-based statuses stay current, and opens a deduplicated "IGEL lifecycle page changed" issue when the page changes or can't be parsed.

### Changed

- Updated the original IGEL Notes branding (titles, feeds, API metadata, icon label, image labels). The domain and image name are unchanged.
- `latest.os` is now the newest non-LTS IGEL OS build. The LTS build stays in `osLts`.
- The footer version is a single link that opens the changelog.

[Unreleased]: https://github.com/erikgraa/igel-knowledge/compare/v0.7.0...HEAD
[0.7.0]: https://github.com/erikgraa/igel-knowledge/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/erikgraa/igel-knowledge/releases/tag/v0.6.0
