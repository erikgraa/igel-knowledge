# Notifications

`scripts/notify.py` sends an alert when the catalog gains:

| Event        | When                                                                     |
|--------------|--------------------------------------------------------------------------|
| `release`    | a new IGEL OS (stable or LTS), UMS or Cloud Gateway build                |
| `app`        | a new app build: Managed Hypervisor, Managed Containers, OS Dual Boot    |
| `isn`        | a new IGEL Security Notice                                               |
| `isn-update` | a notice IGEL has updated since it was last seen (new date)              |

It compares the built catalog (`site/api/releases.json`, the `cloudReleases` in
`site/api/issues.json`, `site/api/advisories.json`) with the last snapshot in
`json/notify-state.json`. The notifier runs after `scripts/build.py`, so anything the
scrapers add triggers it. It uses only the Python standard library.

## Channels

| `type`     | Service                                   | Required settings                                    |
|------------|-------------------------------------------|------------------------------------------------------|
| `email`    | any SMTP server (STARTTLS, or SSL on 465) | `host`, `from`, `to[]`; optional `username`, `password`, `port` |
| `sms`      | Twilio Messaging                          | `accountSid`, `authToken`, `from` or `messagingServiceSid`, `to[]` |
| `whatsapp` | Twilio (default) or Meta Cloud API        | Twilio: `accountSid`, `authToken`, `from`, `to[]`. Meta: `provider: "meta"`, `phoneNumberId`, `token`, `to[]`, and a `template` for broadcast |
| `slack`    | Slack incoming webhook                    | `webhook`                                            |
| `teams`    | Teams Workflows webhook (Adaptive Card)   | `webhook`                                            |
| `discord`  | Discord webhook                           | `webhook`                                            |
| `telegram` | Telegram bot                              | `botToken`, `chatIds[]`                              |
| `ntfy`     | ntfy.sh or self-hosted ntfy               | `topic`; optional `server`, `token`, `priority`      |
| `pushover` | Pushover                                  | `appToken`, `userKey`                                |
| `gotify`   | self-hosted Gotify                        | `server`, `token`                                    |
| `webhook`  | any HTTPS endpoint (ITSM, SIEM, n8n, Power Automate) | `url`; optional `secret` (HMAC-SHA256 in `X-IGEL-Signature`), `headers` |

WhatsApp through Meta only delivers free-form text inside a 24-hour customer-service
window. For alerts to people who have not messaged first, create and approve a message
template with one body variable and set `template`.

## Configuration

Copy `notify.example.json` to `notify.json` (git-ignored) or put the whole JSON in the
`NOTIFY_CONFIG_JSON` environment variable or repository secret. Any `"${NAME}"` value is
read from the environment, so secrets stay out of the file.

A subscription sends matching events to one or more channels. Every filter key is optional:

```json
{ "name": "Critical notices to phones",
  "filter": { "events": ["isn"], "products": ["os", "lts"], "minSeverity": "high", "minScore": 7.0, "kinds": ["major"] },
  "channels": ["oncall-sms", "team-whatsapp"] }
```

- `events`: `release`, `app`, `isn`, `isn-update`
- `products`: `os`, `lts`, `ums`, `icg`, `imh`, `imc`, `dualboot`
- `kinds` (releases): `major` (feature), `patch` (maintenance), `hotfix`
- `minSeverity` / `minScore` (notices): `low`, `medium`, `high`, `critical` / CVSS score

A channel used by several subscriptions gets one message containing every matching event.

## Running it

```bash
python3 scripts/notify.py                  # dry run: prints events and writes notify-outbox.json
python3 scripts/notify.py --test slack     # one sample message through a channel
python3 scripts/notify.py --send           # deliver and advance json/notify-state.json
python3 scripts/notify.py --baseline       # mark the current catalog as seen, send nothing
```

Safeguards:

- With no state file, the first run only records a baseline.
- `--send` refuses more than 25 events at once (`--max-events`), which catches a reset or broken data.
- A channel with a missing secret is skipped with a warning; the other channels still send.
- Each delivery is retried twice. After a real send the state advances even if one channel
  failed, so working channels never get duplicates.

## Sign-ups from the site

The setup wizard has an **Alerts** step where people choose **email**, **text message (SMS)**
or both. Each channel has a **Send a test** button, and they pick what to receive:
security notices only, or security notices and new builds. Alerts cover only the products
they track.

These requests go to `scripts/alerts_api.py`, a small standard-library service that runs
next to nginx in the container. nginx forwards `/api/alerts/` to it.

| Endpoint                         | Body                                                     | Does                                          |
|----------------------------------|----------------------------------------------------------|-----------------------------------------------|
| `GET /api/alerts/status`         |                                                          | `{"email": bool, "sms": bool}`: which channels can send |
| `POST /api/alerts/test`          | `{"channel": "email"\|"sms", "to": "..."}`               | sends one fixed test message to that address  |
| `POST /api/alerts/subscribe`     | `{"email", "sms", "what": "all"\|"security", "products": []}` | saves or replaces the sign-up            |
| `POST /api/alerts/unsubscribe`   | `{"email", "sms"}`                                       | removes any sign-up with these addresses      |

### Where the email and SMS settings come from

The service sends nothing of its own. It reuses the **SMTP server** and the **Twilio SMS
account** of the channels in the notifier config, and replaces only `to` with the
person's address. By default it uses the first `email` channel and the first `sms` channel.
To use specific channels, name them:

```json
{
  "alerts": { "email": "ops-email", "sms": "oncall-sms" },
  "channels": {
    "ops-email":  { "type": "email", "host": "smtp.example.com", "port": 587,
                    "username": "${SMTP_USER}", "password": "${SMTP_PASSWORD}",
                    "from": "IGEL Knowledge <igel-alerts@example.com>", "to": ["euc-team@example.com"] },
    "oncall-sms": { "type": "sms", "accountSid": "${TWILIO_ACCOUNT_SID}", "authToken": "${TWILIO_AUTH_TOKEN}",
                    "from": "+15005550006", "to": ["+15005550001"] }
  },
  "subscriptions": []
}
```

If a channel is not set up, or its secrets are empty, `status` reports it as off. The
wizard then says that alerts of that kind are not switched on for this site yet. It keeps
the person's choice in their browser and disables the test button. On a static copy of
the site, such as GitHub Pages, there is no service, so both channels show as off.

### Sign-ups and the notifier

Sign-ups are written to `ALERTS_SUBSCRIBERS` (in the container, `/data/subscribers.json`).
This file is git-ignored because it holds personal contact details. On every run,
`notify.py` merges it into its config: each sign-up becomes a channel cloned from the
template, with the person's address, plus a subscription filtered by:

- what they chose: `isn` and `isn-update` for security notices only, otherwise every event
- the products they track

### Abuse limits

The message text is fixed; only the address comes from the request. Requests must be JSON
of at most 2 KB, from the same origin (a different `Origin` is refused). Phone numbers must
include their country code.

| Limit                         | Default              |
|-------------------------------|----------------------|
| test messages per client      | 3 per 10 minutes     |
| test messages per address     | 2 per hour           |
| test messages across the site | 50 per day           |
| sign-up changes per client    | 10 per hour          |

Addresses are not written to the service log.

## Where it runs

**GitHub Actions.** The `Send notifications` step in `.github/workflows/pages.yml` runs
after the build on `main`. It does nothing until the `NOTIFY_CONFIG_JSON` secret exists.
The updated `json/notify-state.json` is committed with the rest of the data. Sign-ups made
on a self-hosted copy are not visible there.

**The container.** The image runs nginx and `alerts_api.py`. With
`ALERTS_INTERVAL` set (default `3600` seconds, minimum 300), the service runs the notifier
on that schedule, against the catalog baked into the image. A rebuilt image with new
releases or notices is picked up on the next run. Everything it writes lives in `/data`:

| Path                        | Holds                                       |
|-----------------------------|---------------------------------------------|
| `/data/notify.json`         | the config, unless `NOTIFY_CONFIG_JSON` is set |
| `/data/subscribers.json`    | sign-ups from the site                      |
| `/data/notify-state.json`   | what has already been announced             |
| `/data/notify-outbox.json`  | the last run's deliveries, for checking     |

Mount a volume on `/data` so sign-ups survive a rebuild, and pass the secrets as
environment variables:

```bash
docker run -d --name igel-knowledge --restart unless-stopped -p 8080:8080 \
  -v /path/to/igel-knowledge-data:/data \
  -e SMTP_USER=... -e SMTP_PASSWORD=... \
  -e TWILIO_ACCOUNT_SID=... -e TWILIO_AUTH_TOKEN=... \
  ghcr.io/erikgraa/igel-knowledge:stable
```

The host folder must be writable by the container user (uid 101):
`chown 101:101 /path/to/igel-knowledge-data`. The first run records a baseline
and sends nothing.

## Not built yet

- Confirming an address before alerts start (double opt-in), an unsubscribe link in each
  message, and consent records for SMS. Today anyone who can reach the site can sign up any
  address. That is fine on a private network, but not on a public site.
- Per-build alerts ("a notice affects the build I track"). Today alerts filter by product.
  The event already carries the notice's products and fix builds; matching them to a
  tracked build would mean porting `noticeStatus` from `site/builds.js` to Python.
- Digest mode (daily or weekly summary) and quiet hours.
