// Header chip: how many builds are tracked and how many notices are open on them.
(() => {
  const chip = document.getElementById('myBuild');
  const B = window.IGELBuilds;
  if (!chip || !B) return;
  async function refresh() {
    const list = B.tracked();
    chip.replaceChildren();
    chip.href = 'index.html';
    if (!list.length) {
      chip.textContent = 'Set up my builds';
      chip.href = 'index.html#setup';
      chip.classList.remove('set');
      chip.title = 'Choose the IGEL builds you run';
      return;
    }
    chip.classList.add('set');
    chip.append(list.length === 1 ? B.fullLabel(list[0]) : `${list.length} builds`);
    try {
      const notices = await B.load('advisories');
      let open = 0, unnamed = 0;
      for (const b of list) { const s = B.summary(b, notices); open += s.open.length; unnamed += s.unnamed.length; }
      chip.append(B.el('span', open ? `${open} open` : unnamed ? `${unnamed} no fix yet` : 'none open', open ? 'count bad' : unnamed ? 'count warn' : 'count ok'));
      chip.title = open ? `${open} security notice${open === 1 ? '' : 's'} not fixed on your tracked builds (counted per build)` :
        unnamed ? `${unnamed} newer notice${unnamed === 1 ? '' : 's'} name no fix build for your tracks` : 'No security notice names a newer fix';
    } catch {}
  }
  window.IGELMyBuild = {refresh};
  addEventListener('igel-tracked', refresh);
  refresh();
})();
