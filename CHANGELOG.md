# Changelog

All notable changes to IGEL Knowledge are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Setup wizard** that walks through choosing products and builds, alerts, and keeping the setup (share link, export and import). It opens on a first visit, or from "Set up my builds".
- **Email and SMS alerts.** People sign up in the wizard, choose security notices only or notices and new builds, and send themselves a test message. A small service in the container handles this, reusing the notifier's SMTP and Twilio settings, with rate limits. See [docs/notifications.md](docs/notifications.md).
- Release and security notice notifications (`scripts/notify.py`): email, SMS, WhatsApp, Slack, Teams, Discord, Telegram, ntfy, Pushover, Gotify and signed webhooks, dry run by default.
- Per-release pages and a build check that shows the security notices still open on the builds you track.

### Changed

- The site is organised into four areas: **My estate**, **Releases**, **Security** and **Issues**. Timeline, Lifecycle, Feature highlights and Upgrade notes sit under Releases.
- There is one release view for both the Releases panel and the release page, with Overview, Fixes, Known issues, Security and Upgrade notes tabs. On narrow screens it opens as a drawer.
- There is one Security table, with a status column for each tracked build.
- One vocabulary everywhere: four statuses (Open, Fixed, No fix yet, Not affected) and one name per product.
- Plainer look: Manrope throughout, sentence-case headings, higher contrast and no emojis.
- Script and stylesheet links carry a content hash, so browsers fetch new files after each deploy.

- Added per-build documented fix counts to the release timeline and All features. Each badge opens the matching IGEL OS or UMS fixes in issue search.

- Split Highlights, Upgrades, Support and Timeline into focused views with consistent navigation. Highlights separates latest releases from featured slideshows; the release timeline and CVE heatmap share product and year filters.
- Added derived update urgency for OS and UMS releases and a comparison of documented changes from an installed build to the latest on its track.
- Added a release timeline heatmap of documented CVE fixes, with links to the underlying notes and a coverage explanation when no CVE IDs are indexed.
- Displayed the blog URL in the footer, and made external source links open in a new tab.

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
