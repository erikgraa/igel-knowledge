# Changelog

All notable changes to IGEL Knowledge are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.8.1] - 2026-12-06

### Changed

- Advisories: a track with no named fix (such as OS LTS) now gets the same bold "Track · No fix named:" row as tracks with a fix, and app updates get a bold label too.

## [0.8.0] - 2026-12-06

### Changed

- Redesigned the site around a slim sticky top bar with five sections: Releases, Issues, Advisories, Upgrades and Timeline. Each page opens with a short title, a one-line lede and sub-tabs. Support now sits under Upgrades and All features under Releases; Trivia and feeds moved to the footer. Every existing URL, `?view=` and legacy `#anchor` still works.
- One orange accent for the brand, current tab and calls to action; selected filters use the text colour; one status-label style everywhere. Warm neutral light and dark themes (light by default unless the system prefers dark), self-hosted Inter Display headings (OFL, Latin subset), page transitions and more space between cards.
- Issue, advisory, feature, upgrade and release details open in a side panel (a bottom sheet on phones); ↑/↓ steps through results.
- Timeline: a full-width chart that labels feature releases, one line of stats, and calm release rows. Each release line keeps one colour with its number in bold, rows can be grouped by line, and hotfix (PR) builds show under their release by default. Selecting a release opens its panel, which links straight to a newer build when one supersedes it.
- CVE fixes per release: totals for CVE IDs, Critical, High and CISA known-exploited CVEs, stacked severity bars per build, the builds with the most Critical fixes, and every build that fixes a known-exploited CVE.
- UMS environments: a matrix per area (server OS, console OS, database, Web App browser) with version chips, entries first listed in the past year or dropped in the past two, and an added/removed/changed-range diff between two builds, with shortcuts for the previous line and a year earlier.
- My build → latest: pick what you run and which build, and get one verdict with its reason, the builds on the way, documented fixes, CVE IDs and days behind. The choice is remembered in the browser.
- Upgrade notes: one checklist of every note, tagged (rollback, back up first, check compatibility, after updating). "Upgrading from" highlights the notes on your path; ticks are remembered and "Copy checklist" produces plain text for a change ticket.
- Featured releases: a security band with Critical/High counts, a known-exploited callout and the top CVSS scores; "Also in this release" as area/change rows with registry keys as code; numbered `[n]` sources; "Under the hood" folded into a "Built on" line.
- Feature slides say which app to use (UMS profile or IGEL Setup, UMS Web App, UMS Console), show menu paths as crumbs with the setting highlighted, and name tabs for what they hold instead of "Info". The smartcard removal slide lists its options and registry key.
- Search groups results by kind, shows recent searches and previews the selected result in full.
- Phones get a bottom tab bar and filters folded behind one button.

### Added

- A home page with a search box and "Find an answer" shortcuts to the six main questions.
- Derived update urgency for OS and UMS releases (`urgency: {level, reasons}` in the API).
- Per-build documented fix counts on the timeline and All features, linking to the matching fixes in issue search.
- Loading placeholders, and hedgehog empty states and 404 page.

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

[Unreleased]: https://github.com/erikgraa/igel-knowledge/compare/v0.8.1...HEAD
[0.8.1]: https://github.com/erikgraa/igel-knowledge/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/erikgraa/igel-knowledge/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/erikgraa/igel-knowledge/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/erikgraa/igel-knowledge/releases/tag/v0.6.0
