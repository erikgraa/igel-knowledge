# IGEL Knowledge

[IGEL Knowledge](https://igel.graa.dev/) helps admins see what changed in an IGEL release, which security notices still affect the builds they run, and what to check before upgrading. It draws on IGEL's official release notes and security notices for IGEL OS 12, UMS 12, Cloud Gateway, Managed Hypervisor, Managed Containers and OS Dual Boot.

| [My estate](https://igel.graa.dev/) | [Issue search](https://igel.graa.dev/issues.html) |
| --- | --- |
| [![My estate tracking an IGEL OS and a UMS build, with the security notices still open on each and the build to upgrade to](docs/highlights.webp)](https://igel.graa.dev/) | [![Issue search filtered to Citrix, with documented builds and matching fixes](docs/issue-search.webp)](https://igel.graa.dev/issues.html?query=Citrix) |

## What is in it

The site has four areas:

- **[My estate](https://igel.graa.dev/):** the builds you run, the security notices still open on each one, which build to upgrade to and how many notices that closes, and what changed since your last visit.
- **[Releases](https://igel.graa.dev/releases.html):** every build in one table, filtered by product, type, year or version. Select a build to see its overview, fixes, known issues, security status and upgrade notes, beside the table or on [its own page](https://igel.graa.dev/release.html?id=os-12.11.0). Releases also holds the [timeline](https://igel.graa.dev/timeline.html), [lifecycle](https://igel.graa.dev/support.html), [feature highlights](https://igel.graa.dev/features.html) and [upgrade notes](https://igel.graa.dev/upgrades.html).
- **[Security](https://igel.graa.dev/advisories.html):** every IGEL Security Notice in one table, with the fix build IGEL names and a status column for each build you track.
- **[Issues](https://igel.graa.dev/issues.html):** known issues, limitations and documented fixes, searchable by symptom, component, error or CVE.

Press <kbd>/</kbd> on any page to search builds, issues and notices at once.

### Setup wizard

On a first visit, a short wizard asks which products and builds you run. You can open it again from **Set up my builds** in the header. The wizard also covers:

- **Alerts:** sign up for email or SMS alerts, and send yourself a test message.
- **Keep it:** copy a share link that opens the wizard with your builds, or export and import your setup as a file.

Your builds are stored in your browser only.

### Statuses

Every page uses the same four words for a notice against a build:

| Status | Meaning |
| --- | --- |
| **Open** | IGEL names a fix in a newer build than this one. |
| **Fixed** | This build, or an earlier one on its line, contains the fix IGEL names. |
| **No fix yet** | The notice is newer than this build and names no fix build for its product yet. |
| **Not affected** | The notice does not cover this product, or predates the build. |

These statuses are based on the fix builds IGEL names in its notices and on the indexed release notes. They are not a device assessment. [Update urgency](https://igel.graa.dev/api.html#update-urgency) is this site's own assessment, not an IGEL recommendation.

### Alerts

When the alerts service is configured, people can sign up in the wizard for:

- **email** or **text message (SMS)** alerts
- **security notices only**, or **security notices and new builds**

Alerts cover only the products they track. The alerts service is a small Python service in the container. It reuses the notifier's SMTP and Twilio settings and has rate limits.

[`scripts/notify.py`](scripts/notify.py) also sends team alerts through email, SMS, WhatsApp, Slack, Teams, Discord, Telegram, ntfy, Pushover, Gotify and signed webhooks. See [docs/notifications.md](docs/notifications.md).

### Data for other tools

The [API reference](https://igel.graa.dev/api.html) includes curl and PowerShell examples. You can subscribe to OS and UMS releases via [RSS](https://igel.graa.dev/feed.xml) or [JSON Feed](https://igel.graa.dev/feed.json).

Coverage is not exhaustive. A build listed in a result is one where IGEL **documented** the entry. Its disappearance from later notes does not mean it was fixed, and an unlisted platform is not necessarily unsupported.

## Run locally

Serve the checked-in snapshot with Python 3.10+ (no dependencies), then open <http://localhost:8000>:

```sh
python -m http.server 8000 --directory site
```

For Docker, run `docker run --rm -p 8080:8080 ghcr.io/erikgraa/igel-knowledge:stable` and open <http://localhost:8080>. `stable` tracks tagged releases; `latest` tracks `main`.

To send email and SMS alerts from the container, give it SMTP and Twilio settings and a `/data` volume. See [docs/notifications.md](docs/notifications.md).

## Data and maintenance

The [refresh workflow](.github/workflows/pages.yml) checks OS and UMS releases and [IGEL lifecycle policy](https://kb.igel.com/en/igel-product-information/current/igel-product-lifecycle) daily. Release-line support statuses are derived from that policy, not vendor-published 12.x end dates.

Daily refresh also selects up to five lesser highlights per OS/UMS build from its own App Portal changelog or version-specific KB notes. If IGEL lists no change bullets, a **Bundled component** entry can report a package version changed since IGEL's named baseline; it does not imply a fix. The release API exposes these as `lesserHighlights: [{text, area, source}]`, separate from curated slideshow titles in `highlights`.

On Mondays at 05:17 UTC, the workflow revisits version-specific [OS](https://app.igel.com/), [UMS](https://kb.igel.com/en/universal-management-suite/current/ums-release-notes) and [Gateway](https://kb.igel.com/en/igel-cloud-gateway/current/icg-release-notes) notes. It reuses unchanged enrichment, retains earlier observations and refreshes CVE ratings and UMS compatibility. **First seen** means first observed by the index, not when a bug began. The separate [slide workflow](.github/workflows/draft-slides.yml) requests drafts for review at 06:00 UTC on Mondays.

<details>
<summary>Maintainer setup and releases</summary>

Use **GitHub Actions** as the Pages source and allow workflows to write contents and issues. Point the custom domain at `erikgraa.github.io` and enable HTTPS. For another host, set `SITE_URL` when building. Make the GHCR package public after its first push.

To enable automated slide assignments, enable Copilot coding agent and configure `COPILOT_ASSIGN_TOKEN`; without it, draft requests remain available for human contributors. To publish a release, update [`VERSION`](VERSION) and the [changelog](CHANGELOG.md), then push the matching `vX.Y.Z` tag.

</details>

[MIT license](LICENSE). Unofficial community project; not affiliated with IGEL Technology.
