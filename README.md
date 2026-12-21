# 🦔 IGEL Knowledge

[IGEL Knowledge](https://igel.graa.dev/) helps admins find what changed in an IGEL release, which builds document a problem, and what to check before upgrading. It draws on official notes for IGEL OS 12, Universal Management Suite (UMS) 12 and Cloud Gateway.

| [Latest releases](https://igel.graa.dev/) | [Issue search](https://igel.graa.dev/issues.html) |
| --- | --- |
| [![Home page with search, the latest OS, OS LTS and UMS builds, and shortcuts to the main questions](docs/highlights.webp)](https://igel.graa.dev/) | [![Issue search filtered to Citrix, with documented fixes and the builds that list them](docs/issue-search.webp)](https://igel.graa.dev/issues.html?query=Citrix) |
| [**Release timeline**](https://igel.graa.dev/timeline.html) | [**Should I update?**](https://igel.graa.dev/upgrades.html) |
| [![Timeline chart of OS and UMS builds with the release panel for IGEL OS 12.11.0 open, showing its update rating, fixes, CVEs and highlights](docs/timeline.webp)](https://igel.graa.dev/timeline.html) | [![Upgrade check from IGEL OS 12.10.1: an "Update now" verdict with the reason, newer builds, fixes, CVEs and days behind](docs/upgrades.webp)](https://igel.graa.dev/upgrades.html) |

## Find an answer

- **Does IGEL name a fix for my track?** [Search security advisories](https://igel.graa.dev/advisories.html) by ISN, CVE or build. The daily refresh checks new and revised vendor notices from 2026 onward.

- **Which builds mention this problem?** [Search issues](https://igel.graa.dev/issues.html) by symptom, component or CVE. Open a result for exact builds, original wording, sources and any documented workaround. Enable **Include security fixes** to search patches.
- **What changed?** Select any build on the [timeline](https://igel.graa.dev/timeline.html), hotfix builds included, to see its highlights, fixes and CVEs, or [browse featured slides](https://igel.graa.dev/features.html). The [CVE chart](https://igel.graa.dev/timeline.html?view=cves) counts all indexed CVE IDs; security highlights focus on High and Critical NVD ratings.
- **Should I update?** [Compare your build with the latest on its track](https://igel.graa.dev/upgrades.html), [review upgrade notes by release](https://igel.graa.dev/upgrades.html?view=notes), or [compare UMS environments](https://igel.graa.dev/support.html?view=environments). [Update urgency](https://igel.graa.dev/api.html#update-urgency) is the guide’s assessment, not an IGEL recommendation.
- **Can I use the data elsewhere?** The [API reference](https://igel.graa.dev/api.html) includes curl and PowerShell examples. Subscribe to OS and UMS releases via [RSS](https://igel.graa.dev/feed.xml) or [JSON Feed](https://igel.graa.dev/feed.json).

Coverage is not exhaustive. A build listed in a result is one where IGEL **documented** the entry. Its disappearance from later notes does not establish a fix, and an unlisted platform is not necessarily unsupported.

## Run locally

Build from the checked-in sources with Python 3.10+ (no dependencies), then serve and open <http://localhost:8000>:

```sh
python scripts/build.py --offline
python -m http.server 8000 --directory site
```

For Docker, run `docker run --rm -p 8080:8080 ghcr.io/erikgraa/igel-knowledge:stable` and open <http://localhost:8080>. `stable` tracks tagged releases; `latest` tracks `main`.

When building your own image, run `python scripts/build.py --offline` before `docker build -t igel-knowledge .`. The Dockerfile packages the built `site/`; it does not fetch data. Omit `--offline` to refresh the lifecycle policy from IGEL instead of using its committed cache.

## Data and maintenance

The [refresh workflow](.github/workflows/pages.yml) checks OS and UMS releases and [IGEL lifecycle policy](https://kb.igel.com/en/igel-product-information/current/igel-product-lifecycle) daily. Release-line support statuses are derived from that policy, not vendor-published 12.x end dates.

Daily refresh also selects up to five lesser highlights per OS/UMS build from its own App Portal changelog or version-specific KB notes. If IGEL lists no change bullets, a **Bundled component** entry can report a package version changed since IGEL's named baseline; it does not imply a fix. The release API exposes these as `lesserHighlights: [{text, area, source}]`, separate from curated slideshow titles in `highlights`.

Every day at 05:17 UTC, the workflow also revisits version-specific [OS](https://app.igel.com/), [UMS](https://kb.igel.com/en/universal-management-suite/current/ums-release-notes) and [Gateway](https://kb.igel.com/en/igel-cloud-gateway/12.15/icg-release-notes) notes. It reuses unchanged enrichment, retains earlier observations and refreshes NVD CVE ratings, CISA known-exploited CVE matches and UMS compatibility. Manual dispatch runs the same refresh; push and pull-request builds do not fetch this enrichment. **First seen** means first observed by the index, not when a bug began. The separate [slide workflow](.github/workflows/draft-slides.yml) requests drafts for review at 06:00 UTC on Fridays.

<details>
<summary>Maintainer setup and releases</summary>

### Slideshow sources and generated assets

Each `json/featured/<release-id>.json` contains one deck object. Add or edit only that release's file; there is no shared source list. `scripts/deck.py` validates sources, and the build orders them by product (OS, UMS, ICG), newest first. Existing deck fields and the published API format are unchanged.

When a release explicitly changes an earlier highlight, put the update in the **newer release's** top-level `historyUpdates` list, not in the earlier deck:

```json
{
  "deck": "os-12.9.0",
  "slide": "Bluetooth Access Control",
  "change": "Enhanced",
  "detail": "Rules gained Manufacturer ID and Service UUID filters in addition to device class."
}
```

Here `deck` identifies the earlier release, `slide` matches its exact title, and `change` is `Enhanced`, `Removed` or `Replaced`. The build attaches each update to the public slide's `history`, using the owning release's id. Renaming a referenced slide requires updating its references. Never infer changes from silence in release notes.

Before committing, run `python scripts/build.py --offline` and `python -m unittest discover -s scripts`. Slideshow PRs commit only their release-owned source file, including history updates. CI validates sources and generated output, including a regression test that builds and merges two independent slideshow branches.

`site/data.js`, `site/feed.json`, `site/feed.xml`, and `site/api/{featured,releases,os,ums,latest,support}.json` are ignored build outputs, not committed snapshots. Consumers of the old repository-only `json/featured.json` should use `deck.load_featured()` or build and read `site/api/featured.json`; deployed API URLs and shapes remain unchanged. Local serving and automation must build first.

The four `site/api/` files `issues.json`, `advisories.json`, `security-highlights.json` and `ums-environments.json` remain tracked: they are durable enrichment inputs, not derived slideshow assets. Refresh jobs commit these and `json/` inputs directly to `main` and deploy automatically, without daily PRs or review steps. Weekly curated slideshow PRs remain separate. Pages and the `latest` container receive the same complete built-site artifact; tagged images rebuild from committed sources with the cached lifecycle policy.

Use **GitHub Actions** as the Pages source and allow workflows to write contents and issues. Point the custom domain at `erikgraa.github.io` and enable HTTPS. For another host, set `SITE_URL` when building. Make the GHCR package public after its first push.

To enable automated slide assignments, enable Copilot coding agent and configure `COPILOT_ASSIGN_TOKEN`; without it, draft requests remain available for human contributors. To publish a release, update [`VERSION`](VERSION) and the [changelog](CHANGELOG.md), then push the matching `vX.Y.Z` tag.

</details>

[MIT license](LICENSE). Unofficial community project; not affiliated with IGEL Technology.
