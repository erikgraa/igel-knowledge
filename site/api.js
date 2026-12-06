(function () {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const hl = code => code.split('\n').map(l => /^\s*#/.test(l) ? `<span class="c">${esc(l)}</span>` : esc(l)).join('\n');
// Examples point at wherever the site is served (GitHub Pages, a custom domain or the container)
const B = /^https?:$/.test(location.protocol) ? new URL('.', location.href).href : window.IGEL.base;
$('base').textContent = B;

const EPS = [
  {path: 'api/advisories.json', title: 'IGEL security notices', mime: 'application/json',
   desc: 'Vendor notices from 2026 onward, newest source update first. Named targets are not claims about exact-build exposure.',
   fields: '[ { id, title, url, updated, severity, score, cves, tracks, targets, components, mitigation } ]',
   curl: `curl -s ${B}api/advisories.json | jq '.[0]'`,
   ps: `(Invoke-RestMethod ${B}api/advisories.json) | Select-Object -First 5 id, updated, title`},
  {path: 'api/issues.json', title: 'Known issues and documented fixes', mime: 'application/json',
   desc: 'Source-backed issue entries grouped across releases. Look up sources[releaseId][kind] for the official notes. Omission from later notes is not evidence of resolution.',
   fields: '{ enrichmentVersion, sources, cloudReleases, noteHistory, issues: [ { id, product, kind, area, text, releases, firstSeen, archivedSources?, securityFix?, enrichment?: { headline, symptoms, remedy?, terms, identifiers, hasWorkaround } } ] }',
   curl: `curl -s ${B}api/issues.json | jq '.issues[] | select(.kind=="fixed")'`,
   ps: `(Invoke-RestMethod ${B}api/issues.json).issues | Where-Object kind -eq 'known'`},
  {path: 'api/releases.json', title: 'All releases', mime: 'application/json',
   desc: 'Every IGEL OS 12 and UMS 12 release, newest first, including urgency: {level, reasons[]}. This guide derives the rating; it is not an IGEL recommendation.',
   fields: '{ generated, version, base, count, releases: [ { id, product, name, version, label, date, kind, lts, latest, latestLts, support: { line, status, eos? }, security: { cves: [...], severityCounts: { critical, high, belowHigh, notIndexed } }, urgency: { level, reasons: [...] }, url, featured?, highlights?: [slideTitle], lesserHighlights: [{ text, area, source }] } ] }',
   curl: `# Feature releases of IGEL OS\ncurl -s ${B}api/releases.json \\\n  | jq -r '.releases[] | select(.product=="os" and .kind=="major") | "\\(.date)  \\(.name)"'`,
   ps: `# Feature releases of IGEL OS\n(Invoke-RestMethod ${B}api/releases.json).releases |\n  Where-Object { $_.product -eq 'os' -and $_.kind -eq 'major' } |\n  Select-Object date, name`},
  {path: 'api/security-highlights.json', title: 'High and Critical security fixes', mime: 'application/json',
   desc: 'CVE IDs named in documented fixes, grouped by release and limited to published High or Critical NVD assessments. No listing does not mean a build is unaffected.',
   fields: '{ ratings: { [cve]: { score, source, version } }, releases: { [releaseId]: [cve, ...] } }',
   curl: `curl -s ${B}api/security-highlights.json | jq '.releases | keys'`,
   ps: `(Invoke-RestMethod ${B}api/security-highlights.json).releases.PSObject.Properties.Name`},
  {path: 'api/ums-environments.json', title: 'UMS supported environments', mime: 'application/json',
   desc: 'Version-specific server, client, database and browser listings with links to the IGEL notes.',
   fields: '{ [releaseId]: { url, server, client, database, browser? } }',
   curl: `curl -s ${B}api/ums-environments.json | jq '."ums-12.15.110"'`,
   ps: `(Invoke-RestMethod ${B}api/ums-environments.json).'ums-12.15.110'`},
  {path: 'api/os.json', title: 'IGEL OS releases', mime: 'application/json',
   desc: 'IGEL OS 12 releases and PR builds only, as an array.',
   fields: '[ { id, product: "os", name, version, label, date, kind, lts, latest, latestLts, support, url, lesserHighlights: [{ text, area, source }] } ]',
   curl: `# LTS builds\ncurl -s ${B}api/os.json | jq -r '.[] | select(.lts) | "\\(.date)  \\(.label)"'`,
   ps: `# LTS builds\nInvoke-RestMethod ${B}api/os.json | Where-Object lts | Select-Object date, label`},
  {path: 'api/ums.json', title: 'UMS releases', mime: 'application/json',
   desc: 'IGEL UMS 12 releases only, as an array, each linking its KB release notes.',
   fields: '[ { id, product: "ums", name, version, label, date, kind, lts, latest, latestLts, support, url, lesserHighlights: [{ text, area, source }] } ]',
   curl: `# Five newest UMS releases with release notes\ncurl -s ${B}api/ums.json | jq -r '.[:5][] | "\\(.label)  \\(.date)  \\(.url)"'`,
   ps: `# Five newest UMS releases with release notes\nInvoke-RestMethod ${B}api/ums.json | Select-Object -First 5 label, date, url`},
  {path: 'api/latest.json', title: 'Latest versions', mime: 'application/json',
   desc: 'The newest regular (non-LTS) IGEL OS build, the newest IGEL OS LTS build and the newest UMS release. Handy for update checks. The same releases carry latest: true (newest OS / UMS) or latestLts: true (newest OS LTS) in the other endpoints.',
   fields: '{ generated, version, base, os: {…}, osLts: {…}, ums: {…} }',
   curl: `curl -s ${B}api/latest.json | jq '{os: .os.label, osLts: .osLts.label, ums: .ums.label}'\n\n# Is my UMS current?\nmine=12.14.120\nlatest=$(curl -s ${B}api/latest.json | jq -r .ums.label)\n[ "$(printf '%s\\n' "$mine" "$latest" | sort -V | tail -n1)" != "$mine" ] && echo "UMS $latest is available"`,
   ps: `$latest = Invoke-RestMethod ${B}api/latest.json\n"OS $($latest.os.label) · OS LTS $($latest.osLts.label) · UMS $($latest.ums.label)"\n\n# Is my UMS current?\n$mine = '12.14.120'\nif ([version]$latest.ums.label -gt [version]$mine) { "UMS $($latest.ums.label) is available" }`},
  {path: 'api/featured.json', title: 'Featured slides', mime: 'application/json',
   desc: 'Hand-curated release highlights: what each feature is, why it matters, and how to enable it.',
   fields: '[ { id, product, version, date, source, sourceLabel, stack, tidbits, slides: [ { area, title, what, why, enable: [ { label, code } ], note? } ] } ]',
   curl: `curl -s ${B}api/featured.json \\\n  | jq -r '.[] | .id as $id | .slides[] | "\\($id)  \\(.area): \\(.title)"'`,
   ps: `Invoke-RestMethod ${B}api/featured.json | ForEach-Object {\n  $release = $_.id\n  $_.slides | Select-Object @{ n = 'release'; e = { $release } }, area, title\n}`},
  {path: 'api/support.json', title: 'Support status', mime: 'application/json',
   desc: 'IGEL lifecycle policy parsed daily from the IGEL KB, product generations (OS 12, UMS 12, OS 11, UMS 6) with end-of-maintenance dates, and every 12.x release line with a status. IGEL publishes no per-version end dates for 12.x, so line statuses are derived: current (line of the latest release), lts (line of the latest LTS, eos estimated as first LTS build + ltsYears, eosBasis "derived"), maintained (a build in the last maintainedDays days) or superseded. Every release in the other endpoints carries the same support: { line, status, eos? }.',
   fields: '{ generated, version, base, asOf, maintainedDays, policy: { source, os12MinYears, ltsYears, ltsOverlapMonths, umsMinYears, os12Milestone, os11Eom, ums6Eom, os11Eol, ums6Eol, pageHash, checked, stale }, generations: [ { product, name, status, end, eol?, detail } ], lines: [ { id, product, line, first, last, builds, lts, ltsStart?, latestBuild, latestId, status, eos?, eosBasis?, note } ] }',
   curl: `# Release lines that are still current, LTS or maintained\ncurl -s ${B}api/support.json \\\n  | jq -r '.lines[] | select(.status != "superseded") | "\\(.id)  \\(.status)  \\(.eos // "")"'\n\n# Is my IGEL OS line still current?\ncurl -s ${B}api/support.json | jq -r '.lines[] | select(.id=="os-12.8") | .note'`,
   ps: `# Release lines that are still current, LTS or maintained\n$support = Invoke-RestMethod ${B}api/support.json\n$support.lines | Where-Object status -ne 'superseded' | Select-Object id, status, latestBuild, eos\n\n# Product generations and end of maintenance\n$support.generations | Select-Object name, status, end`},
  {path: 'feed.xml', title: 'RSS feed', mime: 'application/rss+xml',
   desc: 'RSS 2.0 with one item per release. Featured releases list their highlights.',
   fields: '<rss><channel><item> title, link, guid, category, pubDate, description </item></channel></rss>',
   curl: `curl -s ${B}feed.xml | grep -o '<title>[^<]*</title>' | head -n 6`,
   ps: `# Invoke-RestMethod returns the RSS items directly\nInvoke-RestMethod ${B}feed.xml | Select-Object -First 5 title, pubDate, link`},
  {path: 'feed.json', title: 'JSON Feed', mime: 'application/feed+json',
   desc: 'JSON Feed 1.1 with the same items as the RSS feed, tagged by product and kind.',
   fields: '{ version, title, home_page_url, feed_url, items: [ { id, title, url, external_url, content_text, date_published, tags } ] }',
   curl: `curl -s ${B}feed.json | jq -r '.items[:5][] | "\\(.date_published[:10])  \\(.title)"'`,
   ps: `(Invoke-RestMethod ${B}feed.json).items | Select-Object -First 5 date_published, title`},
];

const slug = p => p.replace(/^api\//, '').replace(/\W+/g, '-');
$('toc').innerHTML = EPS.map(e => `<a href="#${slug(e.path)}">${esc(e.path)}</a>`).join('');
$('eps').innerHTML = EPS.map((e, i) => `<section class="ep" id="${slug(e.path)}" data-i="${i}">
  <div class="ep-head"><h3>${esc(e.title)}</h3><code><a href="${esc(e.path)}">GET /${esc(e.path)}</a></code><span class="mime">${e.mime}</span></div>
  <p>${esc(e.desc)}</p>
  <p class="fields">${esc(e.fields)}</p>
  <div class="tabs"><button class="tab on" data-k="curl">curl</button><button class="tab" data-k="ps">PowerShell</button></div>
  <div class="code"><button class="copy">Copy</button><div class="snippet"><pre>${hl(e.curl)}</pre></div></div>
</section>`).join('');

$('eps').addEventListener('click', ev => {
  const sec = ev.target.closest('.ep'); if (!sec) return;
  const e = EPS[+sec.dataset.i];
  if (ev.target.classList.contains('tab')) {
    sec.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t === ev.target));
    const key = ev.target.dataset.k, highlighted = hl(e[key]);
    sec.querySelector('.snippet').innerHTML = key === 'ps' ? window.IGELSnippets.terminal(highlighted) : `<pre>${highlighted}</pre>`;
  } else if (ev.target.classList.contains('copy')) {
    window.IGELSnippets.copy(ev.target, e[sec.querySelector('.tab.on').dataset.k]);
  }
});
})();
