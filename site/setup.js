// Setup wizard: what you run, which builds, how to hear about changes, and keeping your setup.
// Everything stays in this browser; nothing is sent anywhere.
(() => {
  const B = window.IGELBuilds, {el} = B;
  const DONE = 'igel-knowledge.setupDone';
  const BLURB = {
    os: 'Stable releases for endpoints.',
    lts: 'Long-term support line with fewer, slower changes.',
    ums: 'Universal Management Suite, the management server.',
    icg: 'Connects endpoints outside the network to UMS.',
    imh: 'App for running IGEL OS on a hypervisor.',
    imc: 'App for running containers on IGEL OS.',
    dualboot: 'IGEL OS next to Windows on one device.',
  };
  let dlg, step = 0, chosen = new Set(), picks = {};
  const ALERTS = 'igel-knowledge.alerts';
  const getAlerts = () => { try { return JSON.parse(localStorage.getItem(ALERTS)) || {}; } catch { return {}; } };
  const STEPS = ['Welcome', 'Products', 'Builds', 'Alerts', 'Keep it', 'Done'];

  function initial(prefill) {
    const list = prefill || B.tracked();
    chosen = new Set(list.map(B.trackOf));
    picks = {};
    for (const b of list) (picks[B.trackOf(b)] ||= []).push(b.id);
  }

  function open(at = 0, prefill) {
    if (!dlg) build();
    initial(prefill);
    step = at;
    draw();
    if (!dlg.open) dlg.showModal();
  }

  function build() {
    dlg = el('dialog', '', 'wizard'); dlg.setAttribute('aria-labelledby', 'wzTitle');
    dlg.addEventListener('cancel', finish);
    document.body.append(dlg);
  }

  function finish() {
    try { localStorage.setItem(DONE, '1'); } catch {}
    dlg.close();
    if (location.hash === '#setup') history.replaceState(null, '', location.pathname + location.search);
  }

  function save() {
    const ids = [...chosen].flatMap(t => (picks[t] || []).filter(Boolean));
    B.setTracked(ids.map(id => B.byId.get(id)).filter(Boolean));
  }

  function nav(back, nextText, onNext, skip) {
    const bar = el('div', '', 'wz-nav');
    if (back) { const b = el('button', 'Back', 'btn'); b.type = 'button'; b.onclick = () => { step--; draw(); }; bar.append(b); }
    if (skip) { const s = el('button', skip, 'btn ghost'); s.type = 'button'; s.onclick = () => { step++; draw(); }; bar.append(s); }
    const n = el('button', nextText, 'btn primary'); n.type = 'button'; n.onclick = onNext || (() => { step++; draw(); });
    bar.append(n);
    return bar;
  }

  function draw() {
    dlg.replaceChildren();
    const top = el('div', '', 'wz-top');
    const steps = el('ol', '', 'wz-steps');
    STEPS.forEach((s, i) => steps.append(el('li', s, i === step ? 'on' : i < step ? 'done' : '')));
    const close = el('button', 'Close', 'btn sm'); close.type = 'button'; close.onclick = finish;
    top.append(steps, close);
    const body = el('div', '', 'wz-body');
    dlg.append(top, body);
    [welcome, products, builds, alerts, keep, done][step](body);
    body.querySelector('input, select, button.primary')?.focus();
  }

  function welcome(body) {
    body.append(el('h2', 'Set up your IGEL estate', '', ), el('p', 'Tell the site which IGEL products and builds you run. It then shows, for each build, which security notices are still open, what an upgrade fixes, and what changed since your last visit.'));
    const ul = el('ul', '', 'wz-areas');
    for (const [h, t] of [['My estate', 'Your builds, what is open on them, and what to upgrade to.'], ['Releases', 'Every build with its fixes, known issues and upgrade notes.'],
      ['Security', 'IGEL Security Notices checked against your builds.'], ['Issues', 'Search known issues and fixes across all release notes.']]) {
      const li = el('li'); li.append(el('b', h), el('span', t)); ul.append(li);
    }
    body.append(ul, el('p', 'Your choices are stored in this browser only. Nothing is sent to a server. It takes about a minute.', 'muted'));
    body.append(nav(false, 'Start', null));
    const later = el('button', 'Not now', 'btn ghost'); later.type = 'button'; later.onclick = finish;
    body.lastChild.prepend(later);
  }

  function products(body) {
    body.append(el('h2', 'Which IGEL products do you run?', '', ), el('p', 'Choose all that apply. You pick the exact builds next.', 'muted'));
    const grid = el('div', '', 'wz-choices');
    for (const t of B.TRACKS) {
      if (!B.onTrack(t).length) continue;
      const lab = el('label', '', 'wz-choice');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = chosen.has(t);
      cb.onchange = () => { cb.checked ? chosen.add(t) : chosen.delete(t); };
      const txt = el('span'); txt.append(el('b', B.NAME[t]), el('span', BLURB[t], 'muted'));
      lab.append(cb, B.tileIcon(t), txt);
      grid.append(lab);
    }
    body.append(grid, nav(true, 'Next', () => {
      if (!chosen.size) { body.querySelector('.wz-err')?.remove(); body.insertBefore(el('p', 'Choose at least one product, or close the setup.', 'wz-err'), body.lastChild); return; }
      step++; draw();
    }));
  }

  function builds(body) {
    body.append(el('h2', 'Which builds are installed?', '', ), el('p', 'Pick the build most of your devices run. If you run several builds of a product, add each one.', 'muted'));
    for (const t of B.TRACKS.filter(x => chosen.has(x))) {
      const sec = el('section', '', 'wz-track');
      const h = el('h3'); h.append(B.tileIcon(t), B.NAME[t]); sec.append(h);
      const list = picks[t] ||= [''];
      if (!list.length) list.push('');
      list.forEach((id, i) => {
        const row = el('div', '', 'wz-row');
        const sel = el('select'); sel.setAttribute('aria-label', `${B.NAME[t]} build ${i + 1}`);
        sel.append(new Option('Choose a build…', ''));
        for (const x of B.onTrack(t).slice().sort((a, b) => B.cmp(b, a))) {
          const latest = B.latestOn(t) === x;
          sel.append(new Option(`${B.label(x)}${x.date ? ', ' + x.date : ''}${latest ? ' (latest)' : ''}`, x.id, false, x.id === id));
        }
        sel.onchange = () => { list[i] = sel.value; };
        row.append(sel);
        if (list.length > 1) { const rm = el('button', 'Remove', 'btn sm ghost'); rm.type = 'button'; rm.onclick = () => { list.splice(i, 1); draw(); }; row.append(rm); }
        sec.append(row);
      });
      const add = el('button', `Add another ${B.NAME[t]} build`, 'btn sm ghost'); add.type = 'button';
      add.onclick = () => { list.push(''); draw(); };
      sec.append(add);
      body.append(sec);
    }
    body.append(nav(true, 'Save and continue', () => {
      if (![...chosen].some(t => (picks[t] || []).some(Boolean))) { body.querySelector('.wz-err')?.remove(); body.insertBefore(el('p', 'Choose at least one build.', 'wz-err'), body.lastChild); return; }
      save(); step++; draw();
    }));
  }

  function copyBtn(text) {
    const b = el('button', 'Copy', 'btn sm'); b.type = 'button';
    b.onclick = async () => { try { await navigator.clipboard.writeText(typeof text === 'function' ? text() : text); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1500); } catch { b.textContent = 'Copy failed'; } };
    return b;
  }
  function download(name, type, text) {
    const a = el('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // Alerts: email and SMS, sent by the site's alerts service (scripts/alerts_api.py).
  // Without that service (e.g. a static copy of the site) the step says so and only remembers the choice.
  const api = (path, body) => fetch(`api/alerts/${path}`, body ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {})
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw Error(j.error || `HTTP ${r.status}`); return j; });
  let status = null;
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, PHONE = /^\+[1-9]\d{6,14}$/;
  const cleanPhone = v => v.replace(/[\s().-]/g, '');

  function alerts(body) {
    const prefs = getAlerts();
    body.append(el('h2', 'Get alerts'),
      el('p', 'A short message when IGEL releases a new build or publishes a security notice for the products you track.', 'muted'));
    const note = el('p', '', 'muted small'); note.hidden = true;
    const channel = (key, label, type, placeholder, autocomplete, check, hint) => {
      const wrap = el('div', '', 'wz-alert'), lab = el('label'), cb = el('input'), inp = el('input');
      cb.type = 'checkbox'; cb.checked = !!prefs[key];
      inp.type = type; inp.placeholder = placeholder; inp.autocomplete = autocomplete; inp.value = prefs[key] || '';
      inp.setAttribute('aria-label', `${label} address`);
      const test = el('button', 'Send a test', 'btn sm'); test.type = 'button';
      const msg = el('p', '', 'wz-msg'); msg.setAttribute('aria-live', 'polite');
      const sync = () => { inp.disabled = !cb.checked; test.disabled = !cb.checked || !status?.[key]; };
      cb.onchange = () => { sync(); if (cb.checked) inp.focus(); };
      test.onclick = async () => {
        const to = key === 'sms' ? cleanPhone(inp.value) : inp.value.trim();
        if (!check(to)) { msg.className = 'wz-msg bad'; msg.textContent = hint; return; }
        test.disabled = true; msg.className = 'wz-msg'; msg.textContent = 'Sending…';
        try { const r = await api('test', {channel:key, to}); msg.className = 'wz-msg ok'; msg.textContent = `${r.message} It can take a minute to arrive.`; }
        catch (e) { msg.className = 'wz-msg bad'; msg.textContent = e.message; }
        finally { sync(); }
      };
      lab.append(cb, el('b', label)); wrap.append(lab, inp, test, msg);
      sync();
      return {wrap, cb, inp, sync};
    };
    const email = channel('email', 'Email', 'email', 'name@company.com', 'email', v => EMAIL.test(v), 'Enter a valid email address.');
    const sms = channel('sms', 'Text message (SMS)', 'tel', '+44 7700 900123', 'tel', v => PHONE.test(v), 'Enter a mobile number with its country code, e.g. +44 7700 900123.');
    const what = el('fieldset', '', 'wz-what'); what.append(el('legend', 'What to send'));
    for (const [v, t] of [['all', 'Security notices and new builds'], ['security', 'Security notices only']]) {
      const l = el('label'), r = el('input'); r.type = 'radio'; r.name = 'wzWhat'; r.value = v; r.checked = (prefs.what || 'all') === v;
      l.append(r, t); what.append(l);
    }
    body.append(email.wrap, sms.wrap, what, note);
    const err = el('p', '', 'wz-err'); err.hidden = true; body.append(err);

    (status ? Promise.resolve(status) : api('status')).then(s => { status = s; }).catch(() => { status = {email:false, sms:false}; }).then(() => {
      email.sync(); sms.sync();
      const off = ['email', 'sms'].filter(k => !status[k]).map(k => k === 'email' ? 'Email' : 'SMS');
      if (off.length) { note.hidden = false; note.textContent = `${off.join(' and ')} alerts are not switched on for this site yet. Your choice is kept in this browser and can be sent once they are.`; }
    });

    body.append(nav(true, 'Save and continue', async () => {
      const e = email.cb.checked ? email.inp.value.trim() : '', p = sms.cb.checked ? cleanPhone(sms.inp.value) : '';
      const bad = email.cb.checked && !EMAIL.test(e) ? 'Enter a valid email address.' :
        sms.cb.checked && !PHONE.test(p) ? 'Enter a mobile number with its country code, e.g. +44 7700 900123.' : '';
      if (bad) { err.textContent = bad; err.hidden = false; return; }
      const w = body.querySelector('input[name=wzWhat]:checked').value;
      const products = [...new Set(B.tracked().map(B.trackOf))];
      try {
        if (e || p) {
          if (status?.email || status?.sms) await api('subscribe', {email:status.email ? e : '', sms:status.sms ? p : '', what:w, products});
        } else if ((prefs.email || prefs.sms) && (status?.email || status?.sms)) {
          await api('unsubscribe', {email:prefs.email || '', sms:prefs.sms || ''});
        }
      } catch (x) { err.textContent = `Could not save your alerts: ${x.message}`; err.hidden = false; return; }
      try {
        if (e || p) localStorage.setItem(ALERTS, JSON.stringify({email:e, sms:p, what:w, products, saved:new Date().toISOString(),
          active:!!((e && status?.email) || (p && status?.sms))}));
        else localStorage.removeItem(ALERTS);
      } catch {}
      step++; draw();
    }, 'Skip'));
  }

  function keep(body) {
    body.append(el('h2', 'Keep your setup', '', ), el('p', 'Your setup lives in this browser. Save it, or move it to another browser or a colleague.', 'muted'));
    const ids = B.tracked().map(b => b.id);
    const share = new URL('index.html', location.href); share.search = `builds=${ids.map(encodeURIComponent).join(',')}`; share.hash = 'setup';

    const s1 = el('section', '', 'wz-opt');
    s1.append(el('h3', 'Share a link'), el('p', 'Opening this link starts the setup with your builds already chosen.', 'muted'));
    const r1 = el('div', '', 'wz-row'); r1.append(el('code', share.href), copyBtn(share.href)); s1.append(r1);

    const s2 = el('section', '', 'wz-opt');
    s2.append(el('h3', 'Save to a file'), el('p', 'A small JSON file you can import later.', 'muted'));
    const ex = el('button', 'Download setup file', 'btn'); ex.type = 'button';
    ex.onclick = () => download('igel-estate.json', 'application/json', JSON.stringify({builds:ids, exported:new Date().toISOString()}, null, 2) + '\n');
    const imp = el('label', '', 'btn'); const file = el('input'); file.type = 'file'; file.accept = 'application/json,.json'; file.hidden = true;
    imp.append('Import a setup file', file);
    const msg = el('p', '', 'muted');
    file.onchange = async () => {
      try {
        const data = JSON.parse(await file.files[0].text());
        const list = (data.builds || []).map(id => B.byId.get(id)).filter(Boolean);
        if (!list.length) throw Error('no known builds in the file');
        B.setTracked(list); initial(list); msg.textContent = `Imported ${list.length} build${list.length === 1 ? '' : 's'}.`;
      } catch (e) { msg.textContent = `Could not import: ${e.message}.`; }
    };
    const r2 = el('div', '', 'wz-row'); r2.append(ex, imp); s2.append(r2, msg);
    body.append(s1, s2, nav(true, 'Finish', null));
  }

  async function done(body) {
    const list = B.tracked();
    body.append(el('h2', 'You are set up'));
    const p = el('p', `Tracking ${list.length} build${list.length === 1 ? '' : 's'}: ${list.map(B.fullLabel).join(', ')}.`);
    body.append(p);
    const al = getAlerts(), to = [al.email, al.sms].filter(Boolean);
    if (to.length) body.append(el('p', al.active ? `Alerts (${al.what === 'security' ? 'security notices only' : 'security notices and new builds'}) will go to ${to.join(' and ')}.` : `Your alert choices for ${to.join(' and ')} are saved in this browser. Alerts are not switched on for this site yet.`));
    try {
      const notices = await B.load('advisories');
      const open = list.reduce((n, b) => n + B.summary(b, notices).open.length, 0);
      const them = list.length === 1 ? 'it' : 'them';
      p.append(open ? ` ${open} security notice${open === 1 ? ' is' : 's are'} open on ${them}.` : ` No security notice is open on ${them}.`);
    } catch {}
    const ul = el('ul', '', 'wz-areas');
    for (const [h, t, href] of [['My estate', 'Each build, what is open, what to upgrade to.', 'index.html'], ['Releases', 'Filter to products you track; open any build.', 'releases.html?mine=1'],
      ['Security', 'Every notice, with a column per build.', 'advisories.html'], ['Issues', 'Search symptoms and fixes.', 'issues.html']]) {
      const li = el('li'), a = el('a', h); a.href = href; a.onclick = finish; li.append(a, el('span', t)); ul.append(li);
    }
    body.append(ul, el('p', 'Press / on any page to search builds, issues and notices. Change your setup any time from My estate.', 'muted'));
    const bar = el('div', '', 'wz-nav'); const b = el('button', 'Go to My estate', 'btn primary'); b.type = 'button'; b.onclick = finish; bar.append(b);
    body.append(bar);
  }

  window.IGELSetup = {open};
  // index.html#setup or ?builds=a,b (a shared link) opens the wizard; a first visit offers it once.
  const shared = new URLSearchParams(location.search).get('builds');
  if (shared) {
    const list = shared.split(',').map(id => B.byId.get(id)).filter(Boolean);
    if (list.length) { open(2, [...new Set([...B.tracked(), ...list])]); return; }
  }
  addEventListener('hashchange', () => { if (location.hash === '#setup') open(B.tracked().length ? 1 : 0); });
  let seen = false; try { seen = !!localStorage.getItem(DONE); } catch {}
  if (location.hash === '#setup') open(B.tracked().length ? 1 : 0);
  else if (!seen && !B.tracked().length && document.getElementById('estate')) open(0);
})();
