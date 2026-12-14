/*! Telecare © 2026 Savvy Tech (Greg Hosten), Grenada. All rights reserved. Confidential and proprietary; closed beta.
    Copying, redistribution, reverse engineering or reuse of any part of this code is prohibited. */
/* Diagnosis codes in ICD-9-CM, ICD-10 (WHO) and ICD-11 (WHO). Diagnoses are always saved as WHO ICD-10;
   doctors search and read them in the system they choose. Loaded after app.js and portal.js. */
const ICDUI = (() => {
  const cache = new Map();
  const NAMES = { '9': 'ICD-9-CM', '10': 'ICD-10', '11': 'ICD-11' };
  const sys = () => (S.meta && S.meta.icdSystem) || '10';
  const systems = () => ((S.meta && S.meta.icdSystems) || [{ id: '10', label: 'ICD-10 (WHO)', on: true }]).filter(x => x.on);
  const remember = list => (list || []).forEach(d => { if (d && d.code) { cache.set(d.code, d); if (d.asked) cache.set(d.asked, d); } });
  const tried = new Set();
  /* the code and name to show for a stored ICD-10 code, in the chosen system */
  function shown(code, system) {
    system = system || sys();
    const d = cache.get(code);
    if (!d) return { code, name: code, system: '10', missing: true };
    if (system === '9') return d.icd9 ? { code: d.icd9.code, name: d.icd9.name, system: '9', approx: d.icd9.approx } : { code: d.code, name: d.name, system: '10', fallback: true };
    if (system === '11') return d.icd11 ? { code: d.icd11.code, name: d.icd11.name, system: '11' } : { code: d.code, name: d.name, system: '10', fallback: true };
    return { code: d.code, name: d.name, system: '10' };
  }
  const tag = s => `${NAMES[s.system]} ${s.code}${s.approx ? ' (approx.)' : ''}`;
  /* all three codes, for a tooltip or a chart line */
  function all(code) {
    const d = cache.get(code); if (!d) return 'ICD-10 ' + code;
    return ['ICD-10 ' + d.code, d.icd11 ? 'ICD-11 ' + d.icd11.code : '', d.icd9 ? 'ICD-9-CM ' + d.icd9.code + (d.icd9.approx ? ' (approx.)' : '') : 'No ICD-9-CM code'].filter(Boolean).join(' · ');
  }
  /* look up codes the page has not seen yet (e.g. older problem-list items), then redraw */
  let pending = new Set(), timer = null;
  function ensure(codes, then) {
    codes.filter(c => c && !cache.has(c) && !tried.has(c)).forEach(c => { pending.add(c); tried.add(c); });
    if (!pending.size) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const list = [...pending]; pending = new Set();
      try { const r = await api('/icd/describe?codes=' + encodeURIComponent(list.join(',')), { bg: true }); remember(r.codes); if (then) then(); } catch {}
    }, 60);
  }

  /* picker: a system switch, a search box, results, and the chosen diagnoses as chips (or one choice) */
  function picker({ selected, onChange, single, onPick, placeholder }) {
    const box = h(`<div class="icdpick"><div class="icd-top"><div class="seg icd-sys" role="group" aria-label="Coding system"></div>
      <input type="search" class="icd-q" placeholder="${esc(placeholder || 'Search by condition or code')}" aria-label="Search diagnoses" autocomplete="off"></div>
      <div class="icd-res list" role="listbox"></div><div class="dxpick icd-chips"></div></div>`);
    const segEl = box.querySelector('.icd-sys'), q = box.querySelector('.icd-q'), res = box.querySelector('.icd-res'), chips = box.querySelector('.icd-chips');
    let chosen = null, seq = 0;
    const drawSys = () => {
      segEl.innerHTML = '';
      systems().forEach(x => { const b = h(`<button type="button" class="${x.id === sys() ? 'on' : ''}" title="${esc(x.label)}">${NAMES[x.id]}</button>`); b.onclick = () => setSystem(x.id); segEl.append(b); });
      if (systems().length < 2) segEl.hidden = true;
    };
    const drawChips = () => {
      chips.innerHTML = '';
      if (single) {
        if (chosen) { const s = shown(chosen); chips.append(h(`<button type="button" class="on" title="${esc(all(chosen))}">${esc(s.code)} · ${esc(s.name)}</button>`)); }
        return;
      }
      [...selected].forEach(c => {
        const s = shown(c);
        const b = h(`<button type="button" class="on" title="${esc(all(c))}">${esc(s.code)} · ${esc(s.name.length > 40 ? s.name.slice(0, 38) + '…' : s.name)} ${ic('x', 12)}</button>`);
        b.onclick = () => { selected.delete(c); drawChips(); drawCommon(); onChange && onChange(); };
        chips.append(b);
      });
      ensure([...selected], drawChips);
    };
    const choose = d => {
      remember([d]);
      if (single) { chosen = d.code; onPick && onPick(d); }
      else { selected.has(d.code) ? selected.delete(d.code) : selected.add(d.code); onChange && onChange(); }
      q.value = ''; drawChips(); drawCommon();
    };
    const row = (s, d, note) => {
      const on = d && (single ? chosen === d.code : selected.has(d.code));
      const r = h(`<button type="button" class="li icd-row${on ? ' on' : ''}" role="option" aria-selected="${!!on}" ${d ? '' : 'disabled'}><span class="icd-code">${esc(s.code)}</span><div class="main"><div class="t">${esc(s.name)}</div>
        <div class="sub">${d ? esc(note || all(d.code)) : 'No ICD-10 equivalent, so it cannot be saved'}</div></div>${on ? ic('check', 16) : ''}</button>`);
      if (d) r.onclick = () => choose(d);
      return r;
    };
    /* with no search: the common diagnoses, in the chosen system */
    const drawCommon = () => {
      if (q.value.trim()) return;
      res.innerHTML = '<div class="small faint icd-hint">Common diagnoses. Search for anything else.</div>';
      (S.meta.icd || []).forEach(d => res.append(row(shown(d.code), d)));
    };
    const doSearch = async () => {
      const text = q.value.trim(), my = ++seq;
      if (text.length < 2) return drawCommon();
      res.innerHTML = '<div class="small faint icd-hint">Searching…</div>';
      try {
        const r = await api('/icd/search?system=' + sys() + '&q=' + encodeURIComponent(text));
        if (my !== seq) return;
        res.innerHTML = '';
        r.results.forEach(x => { if (x.icd10) remember([x.icd10]); res.append(row({ code: x.code, name: x.name }, x.icd10, x.icd10 ? (x.system === '10' ? all(x.icd10.code) : 'Saved as ICD-10 ' + x.icd10.code + ' · ' + x.icd10.name) : '')); });
        if (!r.results.length) res.append(h(`<div class="small muted icd-hint">No ${NAMES[sys()]} codes match "${esc(text)}".</div>`));
      } catch (e) { if (my === seq) res.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    };
    let t = null; q.oninput = () => { clearTimeout(t); t = setTimeout(doSearch, 200); };
    q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const first = res.querySelector('.icd-row:not([disabled])'); if (first) first.click(); } };
    box.redraw = () => { drawSys(); drawChips(); q.value.trim() ? doSearch() : drawCommon(); };
    box.reset = () => { chosen = null; q.value = ''; drawChips(); drawCommon(); };
    pickers.add(box);
    box.redraw();
    return box;
  }
  const pickers = new Set();
  async function setSystem(id) {
    if (id === sys()) return;
    S.meta.icdSystem = id;
    pickers.forEach(p => { if (p.isConnected) p.redraw(); else pickers.delete(p); });
    try { await api('/me', { method: 'PATCH', body: { icdSystem: id } }); } catch {}
  }
  return { cache, remember, shown, tag, all, ensure, picker, setSystem, sys, NAMES };
})();
