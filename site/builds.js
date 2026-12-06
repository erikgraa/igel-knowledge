(() => {
  const {releases, cloudReleases = [], announcedFixes = [], latest} = window.IGEL;
  const NAME = {os:'IGEL OS 12',lts:'IGEL OS 12 LTS',ums:'UMS 12',icg:'Cloud Gateway',imh:'Managed Hypervisor',imc:'Managed Containers',dualboot:'OS Dual Boot',bcdr:'BC&DR'};
  const ICON = {};
  const KIND = {major:'Feature release',patch:'Maintenance release',hotfix:'Hotfix build'};
  const TRACKS = ['os','lts','ums','icg','imh','imc','dualboot'];
  const SEVERITY = {Critical:4,High:3,Medium:2,Low:1};

  // os-12.10.1-pr2 → [12,10,1,2]; ums-12.06.120 → [12,6,120]
  const parts = id => id.replace(/^[a-z]+-/,'').split(/[.-]/).map(s => parseInt(s.replace(/^pr/,''),10) || 0);
  function cmp(a,b) {
    const x = parts(a.id || a.build || a), y = parts(b.id || b.build || b);
    for (let i = 0; i < Math.max(x.length,y.length); i++) if ((x[i]||0) !== (y[i]||0)) return (x[i]||0) - (y[i]||0);
    return 0;
  }
  const all = [...releases, ...cloudReleases].sort((a,b) => (b.date || '').localeCompare(a.date || '') || cmp(b,a));
  const byId = new Map(all.map(r => [r.id, r]));
  const line = id => parts(id).slice(0,2).join('.');
  const trackOf = r => r.product==='os' && r.lts ? 'lts' : r.product;
  const label = r => r.label || r.version;
  const onTrack = track => all.filter(r => trackOf(r)===track);
  function latestOn(track) {
    const id = {os:latest.os, lts:latest.osLts, ums:latest.ums}[track];
    return id ? byId.get(id) : onTrack(track)[0];
  }

  // Where a notice stands for one build: fixed, open (a newer build is named), or unnamed (no build fix for this track).
  function noticeStatus(build, notice) {
    const track = trackOf(build);
    const product = build.product;
    if (!(notice.products || notice.tracks).includes(product)) return null;
    const named = notice.targets.filter(t => t.track===track);
    if (!named.length) {
      if ((notice.published || notice.updated || '') < (build.date || '')) return null;
      return {status:'unnamed', notice, note: notice.components.length ? `App update: ${notice.components.join(', ')}` :
        track==='lts' && notice.targets.some(t => t.track==='os') ? 'No LTS fix named' : 'No fix build named'};
    }
    if (named.some(t => t.build===build.id)) return {status:'fixed', here:true, notice};
    const sameLine = named.filter(t => line(t.build)===line(build.id)).sort(cmp);
    if (sameLine.length) {
      return cmp(build,sameLine[0]) >= 0 ? {status:'fixed', notice} : {status:'open', notice, fix:sameLine[0]};
    }
    const newer = named.filter(t => cmp(t,build) > 0).sort(cmp);
    return newer.length ? {status:'open', notice, fix:newer[0]} : {status:'fixed', notice};
  }
  const statusFor = (build, notices) => notices.map(n => noticeStatus(build,n)).filter(Boolean)
    .sort((a,b) => (SEVERITY[b.notice.severity]||0) - (SEVERITY[a.notice.severity]||0) || b.notice.id.localeCompare(a.notice.id,'en',{numeric:true}));

  const cache = {};
  function load(name) {
    cache[name] ??= fetch(`api/${name}.json`).then(r => {
      if (!r.ok) throw Error(`HTTP ${r.status}`);
      return r.json();
    }).catch(e => { delete cache[name]; throw e; });
    return cache[name];
  }

  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text != null && text !== '') n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function buildChip(target, product) {
    const known = byId.get(target.build || target.id);
    const text = target.label || label(target);
    const chip = el(known ? 'a' : 'span', text, `bchip product-${product}${known ? '' : ' announced'}`);
    if (known) chip.href = `release.html?id=${encodeURIComponent(known.id)}`;
    else chip.title = 'Announced by IGEL, not yet in the release catalog';
    return chip;
  }
  function severity(notice) {
    const s = el('span', notice.severity ? `${notice.severity} ${notice.score.toFixed(1)}` : 'Not rated', `sev sev-${(notice.severity || 'none').toLowerCase()}`);
    return s;
  }

  // Tracked builds ("my estate"): a list of release ids in localStorage. The single-build key of
  // earlier versions is migrated on first read.
  const LIST = 'igel-knowledge.myBuilds', ONE = 'igel-knowledge.myBuild';
  function tracked() {
    let ids = null;
    try {
      ids = JSON.parse(localStorage.getItem(LIST) || 'null');
      if (!Array.isArray(ids)) { const one = localStorage.getItem(ONE); ids = one ? [one] : []; }
    } catch { ids = []; }
    return [...new Set(ids)].map(id => byId.get(id)).filter(Boolean);
  }
  function setTracked(list) {
    try { localStorage.setItem(LIST, JSON.stringify([...new Set(list.map(b => b.id))])); localStorage.removeItem(ONE); } catch {}
    dispatchEvent(new Event('igel-tracked'));
  }
  const track = build => { if (!tracked().includes(build)) setTracked([...tracked(), build]); };
  const untrack = build => setTracked(tracked().filter(b => b !== build));

  // Everything the estate needs about one build: where it stands and what upgrading to the latest build on its track closes.
  function summary(build, notices) {
    const t = trackOf(build);
    let target = latestOn(t);
    if (!target || cmp(target, build) < 0) target = build;
    const statuses = statusFor(build, notices);
    const open = statuses.filter(s => s.status === 'open'), unnamed = statuses.filter(s => s.status === 'unnamed');
    const upToDate = target === build;
    const closed = upToDate ? [] : open.filter(s => noticeStatus(target, s.notice)?.status === 'fixed');
    const behind = onTrack(t).filter(x => cmp(x, build) > 0).length;
    return {build, track:t, target, upToDate, statuses, open, unnamed, closed, behind};
  }
  const SHORT = {os:'OS', lts:'LTS', ums:'UMS', icg:'ICG', imh:'IMH', imc:'IMC', dualboot:'DB'};
  function tileIcon(t) {
    const s = el('span', SHORT[t] || t, `tile-ico product-${t}`); s.setAttribute('aria-hidden', 'true'); return s;
  }

  // One vocabulary for where a notice stands on a build, used on every page.
  const STATUS = {
    open:     {word:'Open',         cls:'st-open',    help:'IGEL names a fix in a newer build than this one.'},
    fixed:    {word:'Fixed',        cls:'st-fixed',   help:'This build, or an earlier one on its line, contains the fix IGEL names.'},
    unnamed:  {word:'No fix yet',   cls:'st-unnamed', help:'The notice is newer than this build and names no fix build for its product or track yet.'},
    none:     {word:'Not affected', cls:'st-none',    help:'The notice does not cover this product, or predates the build.'},
  };
  function statusTag(s) {
    const k = s ? s.status : 'none', d = STATUS[k];
    const t = el('span', d.word, `st ${d.cls}`);
    t.title = s?.note ? `${d.help} ${s.note}.` : s?.status === 'open' && s.fix ? `${d.help} Fixed in ${s.fix.label}.` : d.help;
    return t;
  }
  const LINE_STATUS = {current:'Current line', lts:'LTS line', maintained:'Maintained', superseded:'Superseded'};
  // Name a build unambiguously: UMS and Cloud Gateway share version numbers.
  const fullLabel = b => `${['os', 'lts'].includes(trackOf(b)) ? 'OS ' : SHORT[trackOf(b)] + ' '}${label(b)}`;

  window.IGELBuilds = {all, byId, NAME, ICON, KIND, TRACKS, SHORT, cmp, trackOf, label, onTrack, latestOn, noticeStatus, statusFor, load, el, buildChip, severity, announcedFixes,
    tracked, setTracked, track, untrack, summary, tileIcon, STATUS, statusTag, LINE_STATUS, fullLabel};
})();
