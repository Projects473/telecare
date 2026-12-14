"use strict";
/*! Telecare © 2026 Savvy Tech (Greg Hosten), Grenada. All rights reserved. Confidential and proprietary; closed beta.
    Copying, redistribution, reverse engineering or reuse of any part of this code is prohibited. */
/* Telecare Grenada v2 - patient portal (MyChart-style) + clinician workspace (athenahealth-style) + front-desk admin console. */

/* ======================= utilities ======================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = html => { const t = document.createElement('template'); t.innerHTML = String(html).trim(); return t.content.firstElementChild; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const IC = {
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  phoneoff: '<path d="M3 15.5c5-4.6 13-4.6 18 0l-2.2 2.6-3.3-1.6v-2.6a13 13 0 0 0-7 0v2.6l-3.3 1.6Z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  msg: '<path d="M4 5h16v11H9l-5 4z"/>',
  flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/><path d="M7.5 15h9"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.6 5"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  bars: '<path d="M4 20V11M10 20V5M16 20v-7M2 20h20"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>',
  pill: '<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(45 12 12)"/><path d="M8.5 8.5 15 15"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.8 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  badge: '<circle cx="12" cy="9" r="5"/><path d="m9 13.5-1.5 7.5 4.5-2.5 4.5 2.5-1.5-7.5"/>'
};
const ic = (n, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ''}</svg>`;
const LOGO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/><path d="M8.5 12h2l1-2 1.5 3 1-1.5h1.5"/></svg>';
const INSURERS = ['Self-pay', 'Sagicor', 'Pan-American Life', 'Guardian Life', 'Massy United Insurance'];
const ACTIVE = ['scheduled', 'checked_in', 'in_progress'];

async function api(path, opts = {}) {
  const headers = {};
  if (opts.body) headers['Content-Type'] = 'application/json';
  const bg = opts.bg || (typeof S !== 'undefined' && S.bg);
  if (bg) headers['X-Background'] = '1';   // live refreshes do not count as activity, so automatic logoff still works
  const res = await fetch('/api' + path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers, credentials: 'same-origin', cache: 'no-store',
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!bg && res.ok) S.lastServerTouch = Date.now();
  if (res.ok && path === '/availability' && data.schedules) S.sched = data.schedules;
  if (res.ok && (typeof ICDUI !== 'undefined')) { if (data.icd) ICDUI.remember(data.icd); const dxs = o => o && typeof o === 'object' && (o.dxInfo && ICDUI.remember(o.dxInfo)); dxs(data.appointment); (data.appointments || []).forEach(dxs); (data.visits || []).forEach(dxs); }   // doctors' hours and time off, so only bookable times are shown
  if (!res.ok) {
    if (res.status === 401 && S.user && !opts.quiet) signedOut(data.code === 'session_expired' ? data.error : 'Your session ended. Please sign in again.');
    if (res.status === 403 && S.user && /^gate_/.test(data.code || '')) showGate(data.code.slice(5));
    const e = new Error(data.error || ('Request failed (' + res.status + ')')); e.status = res.status; e.code = data.code; e.data = data; throw e;
  }
  return data;
}
function toast(msg, bad) {
  const t = h(`<div class="toast${bad ? ' bad' : ''}">${esc(msg)}</div>`);
  $('#toasts').append(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 2800);
}
function btn(label, cls, onClick, icon) {
  const b = h(`<button class="btn ${cls || 'btn-ghost'}">${icon ? ic(icon, 16) : ''}<span>${esc(label)}</span></button>`);
  if (onClick) b.addEventListener('click', async e => {
    e.stopPropagation();
    if (b.disabled) return;
    b.disabled = true;
    try { await onClick(e); } catch (err) { toast(err.message, true); } finally { if (b.isConnected) b.disabled = false; }
  });
  return b;
}

/* formatting */
const D = 864e5;
const fmtDate = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const fmtDT = t => fmtDate(t) + ', ' + fmtTime(t);
const longDate = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const isoDate = d => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
function dayLabel(t) {
  const n = Date.now();
  if (sameDay(t, n)) return 'Today';
  if (sameDay(t, n + D)) return 'Tomorrow';
  if (sameDay(t, n - D)) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
function rel(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago'; if (s < 86400 * 7) return Math.floor(s / 86400) + 'd ago';
  return fmtDate(t);
}
const money = n => 'EC$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function age(dob) { if (!dob) return ''; const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a; }
const initials = n => (n || '?').replace(/^Dr\.?\s+/, '').split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const firstName = u => u.role === 'clinician' ? 'Dr. ' + u.name.split(' ').slice(-1)[0] : u.name.split(' ')[0];
const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'; };
const ST = { scheduled: ['Scheduled', 'neutral'], checked_in: ['Checked in', 'info'], in_progress: ['In progress', 'accent'], done: ['Completed', 'good'], cancelled: ['Cancelled', 'neutral'] };
const statusPill = s => `<span class="pill ${(ST[s] || ['', 'neutral'])[1]}">${(ST[s] || [s])[0]}</span>`;
const CL = { submitted: ['Submitted', 'warn'], paid: ['Insurer paid', 'good'], denied: ['Denied', 'crit'], 'n/a': ['Self-pay', 'neutral'] };
const claimPill = c => `<span class="pill ${(CL[c] || ['', 'neutral'])[1]}">${(CL[c] || [c])[0]}</span>`;
const flagCount = l => (l.results || []).filter(r => r.flag !== 'N').length;
const flagPill = l => { const n = flagCount(l); return n ? `<span class="pill crit">${n} outside range</span>` : `<span class="pill good">Normal</span>`; };
const dxName = code => (typeof ICDUI !== 'undefined') ? (ICDUI.ensure([code], () => S.user && render()), ICDUI.shown(code, '10').name) : code;   // patients always read the plain name
const ageSex = p => [age(p.dob) !== '' ? age(p.dob) + ' y' : '', p.sex].filter(Boolean).join(' · ');

/* ======================= charts ======================= */
function niceTicks(min, max, count) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / Math.max(1, count - 1), mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw) || raw;
  const out = []; for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}
function lineChart({ series, height = 170, band }) {
  const W = 600, H = height, L = 38, R = 12, T = 12, B = 24;
  const pts = series.flatMap(s => s.points);
  if (pts.length < 1) return h('<div class="empty small">No readings yet.</div>');
  let vmin = Math.min(...pts.map(p => p.v)), vmax = Math.max(...pts.map(p => p.v));
  if (band) { vmin = Math.min(vmin, band.lo); vmax = Math.max(vmax, band.hi); }
  const ticks = niceTicks(vmin, vmax, 4); vmin = ticks[0]; vmax = ticks[ticks.length - 1];
  let tmin = Math.min(...pts.map(p => p.t)), tmax = Math.max(...pts.map(p => p.t)); if (tmin === tmax) { tmin -= D; tmax += D; }
  const x = t => L + (t - tmin) / (tmax - tmin) * (W - L - R), y = v => T + (1 - (v - vmin) / (vmax - vmin)) * (H - T - B);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  if (band) s += `<rect x="${L}" y="${y(band.hi)}" width="${W - L - R}" height="${Math.max(0, y(band.lo) - y(band.hi))}" style="fill:var(--good);opacity:.08"/>`;
  ticks.forEach(v => { s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--border)" stroke-width="1"/><text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`; });
  s += `<text x="${L}" y="${H - 6}">${fmtDate(tmin)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtDate(tmax)}</text>`;
  series.forEach(se => {
    const ps = se.points.slice().sort((a, b) => a.t - b.t); if (!ps.length) return;
    s += `<path d="${ps.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ')}" fill="none" style="stroke:${se.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
    ps.forEach((p, i) => { const last = i === ps.length - 1; s += `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${last ? 4.5 : 3}" style="fill:${last ? se.color : 'var(--surface)'};stroke:${se.color}" stroke-width="2"><title>${esc(se.name)}: ${p.v} (${fmtDate(p.t)})</title></circle>`; });
  });
  s += '</svg>';
  const wrap = h('<div></div>'); wrap.append(h(s));
  if (series.length > 1 || band) wrap.append(h(`<div class="legend">${series.map(se => `<span><i style="background:${se.color}"></i>${esc(se.name)}</span>`).join('')}${band ? `<span><i style="background:var(--good);opacity:.35"></i>${esc(band.label || 'Target range')}</span>` : ''}</div>`));
  return wrap;
}
function bpChart(vitals, height) {
  const v = (vitals || []).filter(x => x.sys && x.dia);
  return lineChart({ height, band: { lo: 60, hi: 130, label: 'Target under 130/80' }, series: [
    { name: 'Systolic', color: 'var(--accent)', points: v.map(x => ({ t: x.at, v: x.sys })) },
    { name: 'Diastolic', color: 'var(--info)', points: v.map(x => ({ t: x.at, v: x.dia })) }] });
}
function glucoseChart(vitals, height) {
  const v = (vitals || []).filter(x => x.glucose);
  if (!v.length) return null;
  return lineChart({ height, band: { lo: 4, hi: 7, label: 'Target 4–7 mmol/L' }, series: [{ name: 'Glucose (mmol/L)', color: 'var(--warn)', points: v.map(x => ({ t: x.at, v: x.glucose })) }] });
}
function columnChart(data, label) {
  const W = 600, H = 150, L = 26, B = 22, T = 10, max = Math.max(1, ...data.map(d => d.v));
  const ticks = niceTicks(0, max, 3), top = ticks[ticks.length - 1];
  const bw = (W - L - 8) / data.length;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">`;
  ticks.forEach(v => { const y = T + (1 - v / top) * (H - T - B); s += `<line x1="${L}" x2="${W}" y1="${y}" y2="${y}" style="stroke:var(--border)"/><text x="${L - 6}" y="${y + 3.5}" text-anchor="end">${v}</text>`; });
  data.forEach((d, i) => {
    const hgt = d.v / top * (H - T - B), x = L + 4 + i * bw, y = H - B - hgt;
    s += `<rect x="${(x + bw * 0.18).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${Math.max(0, hgt).toFixed(1)}" rx="3" style="fill:${d.hi ? 'var(--accent)' : 'color-mix(in srgb,var(--accent) 55%,transparent)'}"><title>${esc(d.label)}: ${d.v}</title></rect>`;
    if (i % 2 === 0 || i === data.length - 1) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(d.short)}</text>`;
  });
  return h(s + '</svg>');
}
function rangeBar(r) {
  if (r.lo == null && r.hi == null) return '';
  const bLo = r.lo == null ? 0 : r.lo, bHi = r.hi == null ? (r.lo || 1) * 2 : r.hi, v = Number(r.value);
  const pad = (bHi - bLo) * 0.4 || 1;
  const dmin = Math.max(0, Math.min(bLo, v) - pad), dmax = Math.max(bHi, v) + pad;
  const pct = x => ((x - dmin) / (dmax - dmin) * 100).toFixed(1);
  return `<div class="rbar" title="Normal range ${esc(r.range)}"><div class="band" style="left:${pct(bLo)}%;width:${(pct(bHi) - pct(bLo)).toFixed(1)}%"></div><div class="mark ${r.flag}" style="left:${pct(v)}%"></div></div>`;
}
function resultTable(l) {
  const flagTxt = { H: 'High', L: 'Low', A: 'Abnormal', N: 'Normal' };
  return h(`<div class="table-wrap"><table class="t"><thead><tr><th>Component</th><th>Value</th><th>Standard range</th><th style="min-width:140px"></th><th>Flag</th></tr></thead><tbody>${
    l.results.map(r => `<tr><td>${esc(r.name)}</td><td class="tnum flag-${r.flag}"><b>${esc(r.value)}</b> ${esc(r.unit)}</td><td class="muted tnum">${esc(r.range)} ${esc(r.unit)}</td><td>${rangeBar(r)}</td><td><span class="pill ${r.flag === 'N' ? 'good' : 'crit'}">${flagTxt[r.flag]}</span></td></tr>`).join('')
  }</tbody></table></div>`);
}

/* ======================= modal ======================= */
const S = { user: null, meta: null, sum: {}, ws: null, call: null, modal: null, booking: null, lastRoute: '', chartSeen: null };
function modal({ title, body, actions = [], wide }) {
  closeModal();
  const m = h(`<div class="dlg-scrim"><div class="dlg${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dlg-head"><h3>${esc(title)}</h3><button class="icon-btn" data-x aria-label="Close">${ic('x', 16)}</button></div><div class="dlg-body"></div><div class="dlg-foot"></div></div></div>`);
  const bodyEl = m.querySelector('.dlg-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.append(body);
  const foot = m.querySelector('.dlg-foot');
  actions.forEach(a => foot.append(btn(a.label, a.kind || 'btn-ghost', async () => {
    if (!a.onClick) return closeModal();
    const r = await a.onClick(bodyEl);
    if (r !== false) closeModal();
  }, a.icon)));
  if (!actions.length) foot.remove();
  m.addEventListener('mousedown', e => { if (e.target === m) closeModal(); });
  m.querySelector('[data-x]').onclick = closeModal;
  labelTables(m);
  document.body.append(m); S.modal = m;
  const f = m.querySelector('.dlg-body input:not([type=checkbox]),.dlg-body textarea,.dlg-body select'); if (f) setTimeout(() => f.focus(), 60);
  return bodyEl;
}
/* Copy column headers onto cells so tables can collapse into cards on phones. */
function labelTables(root) {
  $$('table.t', root).forEach(t => {
    const heads = $$('thead th', t).map(th => th.textContent.trim());
    if (!heads.length) return;
    t.classList.add('rt');
    $$('tbody tr', t).forEach(tr => [...tr.children].forEach((td, i) => { if (heads[i]) td.setAttribute('data-label', heads[i]); else td.classList.add('nolabel'); }));
  });
}
function closeModal() { if (S.modal) { S.modal.remove(); S.modal = null; } }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.modal) closeModal(); });
function confirmDialog(title, text, okLabel, kind) {
  return new Promise(res => {
    modal({ title, body: `<p>${esc(text)}</p>`, actions: [{ label: 'Go back', onClick: () => { res(false); } }, { label: okLabel, kind: kind || 'btn-primary', onClick: () => { res(true); } }] });
    S.modal.addEventListener('remove', () => res(false));
  });
}
const val = (root, sel) => { const e = root.querySelector(sel); return e ? e.value.trim() : ''; };

/* ======================= theme ======================= */
function applyTheme() { try { const t = localStorage.getItem('tc_theme'); if (t) document.documentElement.setAttribute('data-theme', t); } catch {} }
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('tc_theme', next); } catch {}
}

/* ======================= boot & auth ======================= */
applyTheme();
document.addEventListener('DOMContentLoaded', boot);
if ('serviceWorker' in navigator && location.protocol !== 'file:') window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
async function boot() {
  const q = new URLSearchParams(location.search);
  if (q.get('invite') || q.get('reset')) { renderAuth(); return; }
  let me;
  try { me = await api('/me', { quiet: true }); } catch { renderAuth(); return; }
  S.user = me.user; S.greeting = me.greeting || null;
  if (me.gate) { showGate(me.gate); return; }
  await startApp();
}
function signedOut(msg) {
  if (!S.user) return;
  cleanupCall(); stopIdle(); closeModal();
  try { if (S.ws) { const w = S.ws; S.ws = null; w.close(); } } catch {}
  S.user = null; S.authNotice = msg; S.lastRoute = ''; removeWatermark();
  history.replaceState(null, '', location.pathname);
  renderAuth();
}

async function mfaSetupInto(box, onDone) {
  const st = await api('/mfa/setup', { method: 'POST' });
  box.innerHTML = '';
  box.append(h(`<div class="mfa-setup"><ol class="small muted" style="padding-left:18px;margin:0 0 12px"><li>Install an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or Authy).</li><li>Scan this code, or type the key.</li><li>Enter the 6-digit code it shows.</li></ol>
    <div class="row" style="gap:16px;flex-wrap:wrap;align-items:flex-start"><img src="${st.qr}" alt="QR code for your authenticator app" width="170" height="170" style="border-radius:14px;background:#fff;padding:6px">
    <div style="min-width:0;flex:1"><div class="lbl">Setup key</div><code class="keybox">${esc(st.secret)}</code>
    <form class="field" novalidate><label for="mfa_c">Code from the app</label><input id="mfa_c" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456"><div id="mfa_e"></div>
    <button class="btn btn-primary" type="submit" style="margin-top:10px">Turn on</button></form></div></div></div>`));
  const f = box.querySelector('form');
  f.onsubmit = async e => { e.preventDefault(); const err = f.querySelector('#mfa_e'); err.innerHTML = '';
    try { const r = await api('/mfa/enable', { body: { code: val(f, '#mfa_c').replace(/\s/g, '') } }); S.user = r.user; toast('Two-step verification is on'); onDone && onDone(); }
    catch (x) { err.append(h(`<div class="err">${esc(x.message)}</div>`)); } };
}

/* ======================= shell & routing ======================= */
const NAV = {
  patient: [
    { r: 'home', l: 'Home', i: 'home' }, { r: 'visits', l: 'Visits', i: 'cal' }, { r: 'messages', l: 'Messages', i: 'msg', b: 'unreadMessages' },
    { r: 'results', l: 'Test results', i: 'flask', b: 'newResults' }, { r: 'health', l: 'My health', i: 'heart' }, { r: 'billing', l: 'Billing', i: 'card', b: 'balanceDue' },
    { r: 'profile', l: 'Profile', i: 'user' }, { r: 'security', l: 'Privacy & security', i: 'shield' }],
  clinician: [
    { g: 'Clinical' }, { r: 'dashboard', l: 'Dashboard', i: 'grid' }, { r: 'schedule', l: 'Schedule', i: 'cal', b: 'checkedIn' }, { r: 'inbox', l: 'Inbox', i: 'inbox', b: 'inbox' },
    { r: 'patients', l: 'Patients', i: 'users' }, { g: 'Practice' }, { r: 'practice', l: 'My practice', i: 'grid' }, { r: 'billing', l: 'Billing & claims', i: 'bars' }, { r: 'activity', l: 'Activity log', i: 'clock' }, { r: 'security', l: 'Security', i: 'shield' }],
  admin: [
    { g: 'Front desk' }, { r: 'dashboard', l: 'Dashboard', i: 'grid' }, { r: 'schedule', l: 'Scheduling', i: 'cal', b: 'toCheckIn' }, { r: 'patients', l: 'Patients', i: 'users' },
    { g: 'Practice' }, { r: 'billing', l: 'Billing & claims', i: 'bars', b: 'claimsDenied' }, { r: 'practice', l: 'Practice', i: 'grid' }, { r: 'activity', l: 'Activity log', i: 'clock' }, { r: 'security', l: 'Security', i: 'shield' }],
  pharmacist: [
    { g: 'Pharmacy network' }, { r: 'dashboard', l: 'Prescriptions', i: 'pill', b: 'openItems' }, { r: 'activity', l: 'Dispensing log', i: 'clock' }, { r: 'security', l: 'Security', i: 'shield' }]
};
/* a role can have a variant (e.g. admissions staff at a hospital): its own menu and pages */
const roleKey = u => (u && window.ROLE_KEY && window.ROLE_KEY(u)) || (u && u.role);
const NAV_ALIAS = { book: 'visits', call: null, chart: 'patients', patient: 'patients', encounter: 'schedule', messages: null };
function route() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const [name, ...rest] = raw.split('/');
  return { name: name || defaultRoute(), param: rest.length ? rest.join('/') : null };
}
const defaultRoute = () => S.user && S.user.role !== 'patient' ? 'dashboard' : 'home';
function go(path) { if (location.hash === '#/' + path) render(); else location.hash = '#/' + path; }

async function startApp() {
  S.meta = await api('/meta');
  const u = S.user;
  const root = $('#root'); root.innerHTML = '';
  root.append(h(`<header class="bar"><div class="bar-in">
    <a class="brand" href="#/${defaultRoute()}"><span class="logo">${LOGO}</span><span class="t">Telecare Grenada<span class="sub">${{ clinician: 'Clinician workspace', admin: 'Front desk', patient: 'Patient portal', pharmacist: 'Pharmacy network', owner: 'Owner console', ...(window.ROLE_LABEL || {}) }[roleKey(u)]}</span></span></a>
    <span class="spacer"></span>
    <button class="icon-btn" id="refreshBtn" title="Refresh" aria-label="Refresh this page">${ic('refresh', 18)}</button>
    <button class="icon-btn bell" id="bellBtn" title="Notifications" aria-label="Notifications">${ic('bell', 18)}<i class="bdot" id="bellDot" hidden></i></button>
    <a class="who" href="#/profile" title="Your profile"><span class="avatar" id="meAvatar"></span><span class="nm">${esc(u.name)}</span></a>
    <button class="icon-btn" id="themeBtn" title="Light or dark mode" aria-label="Toggle light or dark mode">${ic('sun', 17)}</button>
    <button class="icon-btn" id="logoutBtn" title="Sign out" aria-label="Sign out">${ic('logout', 17)}</button></div></header>`));
  root.append(h(`<div class="shell"><aside class="side"><nav class="nav" id="nav" aria-label="Main"></nav><div class="side-foot" id="sideFoot"></div></aside><main id="main"></main></div>`));
  root.append(h(`<nav class="tabbar" id="tabbar" aria-label="Main"></nav>`));
  $('#themeBtn').onclick = toggleTheme;
  $('#refreshBtn').onclick = refreshApp;
  $('#bellBtn').onclick = openNotifications;
  $('#meAvatar').replaceWith(Object.assign(avatarEl(u), { id: 'meAvatar' }));
  $('#logoutBtn').onclick = async () => { try { await api('/logout', { method: 'POST', quiet: true }); } catch {} cleanupCall(); stopIdle(); removeWatermark(); S.user = null; location.hash = ''; location.reload(); };
  applyWatermark();
  $('#sideFoot').innerHTML = window.ROLE_FOOT && window.ROLE_FOOT[roleKey(u)] ? window.ROLE_FOOT[roleKey(u)](u) : u.role === 'clinician' ? `<b>${esc(u.name)}</b><br>${esc(u.specialty || 'Clinician')} · ${esc(u.practiceName || '')}`
    : u.role === 'admin' ? `<b>${esc(u.name)}</b><br>${esc(u.title || 'Front desk')} · ${esc(u.practiceName || '')}<br><span class="faint">Scheduling and billing only. Clinical records are restricted.</span>`
    : u.role === 'pharmacist' ? `<b>${esc(u.name)}, ${esc(u.credentials || 'RPh')}</b><br>${esc(u.pharmacy)}${u.isOrgOwner ? ' · Manager' : ''}<br><span class="faint">You see prescriptions and allergies only.</span>`
    : u.role === 'owner' ? `<b>${esc(u.name)}</b><br>Platform owner<br><span class="faint">You approve and revoke doctors and pharmacies. Patient records stay with their care team.</span>`
    : `<b>Urgent symptoms?</b><br>For chest pain, trouble breathing or severe bleeding, call <b>911</b> or go to the nearest A&amp;E.`;
  connectWS();
  startIdle();
  await refreshSummary();
  window.onhashchange = () => render();
  if (!location.hash || location.hash === '#' || location.hash === '#/') location.replace('#/' + defaultRoute());
  $('#sideFoot').append(h(`<div class="copy-note">${esc(S.meta.copyright || '© Savvy Tech. All rights reserved.')}</div>`));
  Promise.resolve(render()).catch(() => {}).finally(showGreeting);   // after the first page is drawn, so the welcome is not closed by it
}
/* ---------- welcome messages ---------- */
function showGreeting() {
  const g = S.greeting; S.greeting = null;
  if (!g) return;
  const name = esc(g.name);
  if (g.kind === 'welcome_back') {
    const b = h(`<div class="welcome-back" role="status">${ic('heart', 18)}<span>Welcome back, <b>${name}</b></span></div>`);
    document.body.append(b); setTimeout(() => b.classList.add('out'), 4500); setTimeout(() => b.remove(), 5200);
    return;
  }
  const what = { patient: ['Book a video visit with a Telecare doctor', 'Message your care team and see your test results', 'Have prescriptions sent straight to the pharmacy network'],
    clinician: ['Set your fees and working hours', 'Invite your front-desk staff', 'See your patients and run video visits'],
    pharmacist: ['Receive e-prescriptions from Telecare doctors', 'Invite the pharmacists who work with you'],
    admin: ['Book and check in patients', 'Handle billing and claims for your practice'] }[g.role] || ['Explore your Telecare workspace'];
  modal({ title: 'Welcome to Telecare', body: `<div class="welcome-first"><div class="wf-ic">${LOGO}</div><h2>Welcome, ${name}!</h2><p class="muted">Your account is verified and ready. Thank you for helping us test Telecare.</p>
    <ul>${what.map(x => `<li>${ic('check', 15)} ${esc(x)}</li>`).join('')}</ul>
    <div class="callout warn small" style="margin-top:14px">${ic('shield', 16)}<div><b>Please keep Telecare confidential.</b> It is a closed beta and protected by copyright. Do not share screenshots, recordings or your sign-in. Each screen is watermarked with your account.</div></div></div>`,
    actions: [{ label: 'Get started', kind: 'btn-primary' }] });
}
/* ---------- account watermark: faint, tiled, on every signed-in screen (and when printed) ---------- */
function applyWatermark() {
  removeWatermark();
  if (!S.user || !S.meta || !S.meta.watermark) return;
  const label = (S.user.email + ' · ' + String(S.user.id).slice(-8).toUpperCase() + ' · ' + new Date().toLocaleDateString('en-GB')).replace(/[&<>"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220"><text x="210" y="110" text-anchor="middle" transform="rotate(-24 210 110)" font-family="Inter,Arial,sans-serif" font-size="13" fill="#808080" fill-opacity="0.16">${label}</text><text x="210" y="128" text-anchor="middle" transform="rotate(-24 210 110)" font-family="Inter,Arial,sans-serif" font-size="10" fill="#808080" fill-opacity="0.14">Telecare confidential beta © Savvy Tech</text></svg>`;
  const wm = document.createElement('div'); wm.id = 'tcWatermark'; wm.setAttribute('aria-hidden', 'true');
  wm.style.backgroundImage = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';
  document.body.append(wm);
  /* put it back if someone removes it in the browser's developer tools */
  if (!S.wmWatch) { S.wmWatch = new MutationObserver(() => { if (S.user && S.meta && S.meta.watermark && !document.getElementById('tcWatermark')) applyWatermark(); }); S.wmWatch.observe(document.body, { childList: true }); }
}
function removeWatermark() { const w = document.getElementById('tcWatermark'); if (w) { if (S.wmWatch) { S.wmWatch.disconnect(); S.wmWatch = null; } w.remove(); } }
function drawNav() {
  const nav = $('#nav'); if (!nav || !S.user) return;
  const cur = route().name, active = NAV_ALIAS[cur] === undefined ? cur : (NAV_ALIAS[cur] || (S.user.role === 'clinician' ? 'inbox' : cur === 'messages' ? 'messages' : 'visits'));
  nav.innerHTML = '';
  NAV[roleKey(S.user)].forEach(n => {
    if (n.g) { nav.append(h(`<div class="grp">${esc(n.g)}</div>`)); return; }
    let b = n.b ? S.sum[n.b] : 0;
    if (n.b === 'balanceDue') b = b > 0 ? '!' : 0;
    nav.append(h(`<a href="#/${n.r}" class="${n.r === active ? 'on' : ''}" ${n.r === active ? 'aria-current="page"' : ''}>${ic(n.i, 19)}<span class="lbl">${esc(n.l)}</span>${b ? `<span class="badge">${b}</span>` : ''}</a>`));
  });
}
/* ---------- mobile tab bar + "More" sheet ---------- */
const TABS = { patient: ['home', 'visits', 'messages', 'results'], clinician: ['dashboard', 'schedule', 'inbox', 'patients'], admin: ['dashboard', 'schedule', 'patients', 'billing'], pharmacist: ['dashboard', 'activity', 'security'] };
function navBadge(n) { let b = n.b ? S.sum[n.b] : 0; if (n.b === 'balanceDue') b = b > 0 ? '!' : 0; return b; }
function activeNav() { const cur = route().name; return NAV_ALIAS[cur] === undefined ? cur : (NAV_ALIAS[cur] || (S.user.role === 'clinician' ? 'inbox' : cur === 'messages' ? 'messages' : 'visits')); }
function drawTabbar() {
  const bar = $('#tabbar'); if (!bar || !S.user) return;
  const items = NAV[roleKey(S.user)].filter(n => n.r), main = TABS[roleKey(S.user)], act = activeNav();
  const more = items.filter(n => !main.includes(n.r)), moreBadge = more.some(n => navBadge(n));
  bar.innerHTML = '';
  main.map(r => items.find(n => n.r === r)).forEach(n => { const b = navBadge(n); bar.append(h(`<a href="#/${n.r}" class="${n.r === act ? 'on' : ''}">${ic(n.i, 22)}<span>${esc(n.l.replace(' & claims', '').replace('Test results', 'Results').replace('Doctors & pharmacies', 'Providers').replace('All users', 'Users').replace('My practice & staff', 'Practice'))}</span>${b ? `<i class="badge">${b}</i>` : ''}</a>`)); });
  const m = h(`<button class="${more.some(n => n.r === act) ? 'on' : ''}" aria-label="More">${ic('grid', 22)}<span>More</span>${moreBadge ? '<i class="badge dotb"></i>' : ''}</button>`);
  m.onclick = () => openMoreSheet(more);
  bar.append(m);
}
function openMoreSheet(items) {
  closeModal();
  const u = S.user;
  const body = h(`<div><div class="row" style="margin-bottom:12px"><span class="avatar lg" id="sheetAv"></span><div><b>${esc(u.name)}</b><div class="small muted">${esc(u.role === 'patient' ? u.email : u.role === 'admin' ? (u.title || 'Front desk') : u.role === 'pharmacist' ? u.pharmacy : u.role === 'clinician' ? (u.specialty || 'Clinician') : (u.title || ''))}</div></div></div><div class="list sheetlist"></div></div>`);
  body.querySelector('#sheetAv').replaceWith(avatarEl(u, 'lg'));
  const l = body.querySelector('.list');
  items.forEach(n => { const b = navBadge(n); l.append(h(`<a class="li" href="#/${n.r}"><span class="ico">${ic(n.i)}</span><div class="main"><div class="t">${esc(n.l)}</div></div>${b ? `<span class="badge">${b}</span>` : ''}${ic('chev', 16)}</a>`)); });
  const th = h(`<button class="li"><span class="ico">${ic('sun')}</span><div class="main"><div class="t">Light or dark mode</div></div></button>`); th.onclick = () => { toggleTheme(); };
  const lo = h(`<button class="li"><span class="ico" style="background:var(--crit-soft);color:var(--crit)">${ic('logout')}</span><div class="main"><div class="t" style="color:var(--crit)">Sign out</div></div></button>`); lo.onclick = () => $('#logoutBtn').click();
  l.append(th, lo);
  if (u.role === 'patient') body.append(h(`<div class="callout crit small" style="margin-top:14px">${ic('alert', 16)}<div>For chest pain, trouble breathing or severe bleeding, call <b>911</b>.</div></div>`));
  l.querySelectorAll('a').forEach(a => a.addEventListener('click', () => closeModal()));
  modal({ title: 'More', body });
}

async function refreshSummary() { try { S.sum = await api('/summary'); } catch {} drawNav(); drawTabbar(); const d = $('#bellDot'); if (d) d.hidden = !(S.sum && S.sum.unreadNotifications); }

let renderTok = 0;
const LIVE = new Set(['notifications', 'applications', 'providers', 'files', 'team', 'documents', 'home', 'dashboard', 'schedule', 'inbox', 'messages', 'results', 'billing', 'visits', 'activity', 'patients', 'practice', 'health']);
async function render() {
  if (!S.user) return;
  const { name, param } = route();
  const views = { clinician: CV, admin: AV, patient: PV, pharmacist: RV, owner: OV, ...(window.ROLE_VIEWS || {}) }[roleKey(S.user)];
  const fn = views[name];
  if (!fn) { location.replace('#/' + defaultRoute()); return; }
  if (S.call) { if (name !== 'call') dockCall(); else if (param !== S.call.id) cleanupCall(); }   // a live call follows you around the app until End visit
  closeModal();
  const key = name + '/' + (param || ''), changed = key !== S.lastRoute; S.lastRoute = key;
  drawNav(); drawTabbar();
  const tok = ++renderTok, main = $('#main');
  if (changed) main.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const node = await fn(param);
    if (tok !== renderTok || !node) return;
    labelTables(node);
    if (name === 'call' && S.call && S.call.id === param && !S.call.stageEl) S.call.stageEl = $('.stage', main);   // keep the live video when the call page is redrawn
    main.replaceChildren(node);
    if (changed) window.scrollTo(0, 0);
    const mount = S.onMount; S.onMount = null; if (mount) mount();
  } catch (e) {
    if (tok !== renderTok) return;
    if (e.status === 401 || e.code) return;
    main.replaceChildren(h(`<div class="wrap"><div class="card empty"><b>That didn't load</b>${esc(e.message)}<div style="margin-top:12px"><a class="btn btn-ghost" href="#/${defaultRoute()}">Go to start</a></div></div></div>`));
  }
}
async function softRefresh() {
  if (!S.user) return;
  S.bg = true;
  try {
    await refreshSummary();
    if ((S.call && route().name === 'call') || S.modal) return;
    const { name } = route();
    const a = document.activeElement;
    if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.value) return;
    if (LIVE.has(name)) await render();
  } finally { S.bg = false; }
}

/* ---------- automatic logoff (HIPAA 164.312(a)(2)(iii)) ---------- */
const ACT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];
function markActive() {
  S.lastActive = Date.now();
  if (S.idleWarn) { S.idleWarn = false; closeModal(); }
  if (S.user && Date.now() - (S.lastServerTouch || 0) > 3 * 6e4) api('/session/ping', { method: 'POST', quiet: true }).catch(() => {});
}
function startIdle() {
  stopIdle();
  S.lastActive = Date.now(); S.lastServerTouch = Date.now();
  ACT_EVENTS.forEach(ev => window.addEventListener(ev, markActive, { passive: true, capture: true }));
  S.idleTimer = setInterval(() => {
    if (!S.user) return;
    const idleMs = (S.meta && S.meta.idleMs) || 15 * 6e4;
    if (S.call) { S.lastActive = Date.now(); return; }      // an active video visit counts as activity
    const idle = Date.now() - S.lastActive, left = Math.ceil((idleMs - idle) / 1000);
    if (idle >= idleMs) { api('/logout', { method: 'POST', quiet: true }).catch(() => {}); signedOut('You were signed out after ' + Math.round(idleMs / 6e4) + (Math.round(idleMs / 6e4) === 1 ? ' minute' : ' minutes') + ' of inactivity to protect health information.'); return; }
    if (left <= 60 && !S.idleWarn) {
      S.idleWarn = true;
      modal({ title: 'Are you still there?', body: `<p>For privacy, you will be signed out in <b id="idleLeft">${left}</b> seconds.</p>`,
        actions: [{ label: 'Sign out', onClick: () => { S.idleWarn = false; $('#logoutBtn') && $('#logoutBtn').click(); } }, { label: 'Stay signed in', kind: 'btn-primary', onClick: () => { S.idleWarn = false; S.lastActive = Date.now(); api('/session/ping', { method: 'POST' }).catch(() => {}); } }] });
    }
    const el = $('#idleLeft'); if (el) el.textContent = Math.max(0, left);
  }, 1000);
}
function stopIdle() { if (S.idleTimer) clearInterval(S.idleTimer); S.idleTimer = null; S.idleWarn = false; ACT_EVENTS.forEach(ev => window.removeEventListener(ev, markActive, { capture: true })); }

/* websocket */
function connectWS() {
  try { if (S.ws) S.ws.close(); } catch {}
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/ws');
  S.ws = ws;
  ws.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'presence') { if (S.call) showPresence(m); return; }
    if (['peer_joined', 'offer', 'answer', 'ice', 'chat', 'hangup', 'peer_left', 'joined', 'join_denied', 'replaced'].includes(m.type)) { if (S.call && S.call.onSignal) S.call.onSignal(m); if (m.type === 'hangup' && S.call && S.call.dock) { S.call.dock.querySelector('.cd-t').textContent = 'The other person ended the visit'; S.call.dock.classList.add('ended'); } return; }
    if (m.type === 'refresh') { if (m.toast) toast(m.toast); softRefresh(); }
    if (m.type === 'hello' && m.build) newVersionCheck(m.build);
  };
  ws.onopen = () => { if (S.call && S.ws === ws) wsSend({ type: 'join', appointmentId: S.call.id }); };   // rejoin a call after a dropped connection
  ws.onclose = () => { if (S.user && S.ws === ws) setTimeout(() => { if (S.user) connectWS(); }, 2500); };
}
/* reload onto a new version as soon as it is live (never in the middle of a call) */
/* the refresh button (phones and the home-screen app): fresh data for this page, and the newest version of
   Telecare when one is out. It never reloads during a video visit, so the call keeps going. */
async function refreshApp() {
  const b = $('#refreshBtn'); if (!b || b.classList.contains('spin')) return;
  b.classList.add('spin');
  try {
    const hl = await fetch('/api/health', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
    if (hl && hl.build && S.build && hl.build !== S.build && !S.call) { toast('Updating Telecare to the latest version…'); setTimeout(() => location.reload(), 600); return; }
    if (!S.ws || S.ws.readyState > 1) connectWS();
    S.meta = await api('/meta');
    await refreshSummary();
    S.lastRoute = null;
    await render();
    toast(hl ? 'Up to date' : 'You seem to be offline. Showing what was loaded.', !hl);
  } catch (e) { toast(e.message || 'Could not refresh', true); }
  finally { setTimeout(() => b.classList.remove('spin'), 300); }
}
function newVersionCheck(build) {
  if (!S.build) { S.build = build; return; }
  if (build === S.build) return;
  S.newBuild = build;
  const go2 = () => { if (S.call) { setTimeout(go2, 5000); return; } toast('Updating Telecare to the latest version…'); setTimeout(() => location.reload(), 1200); };
  go2();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user) fetch('/api/health', { cache: 'no-store' }).then(r => r.json()).then(h => h.build && newVersionCheck(h.build)).catch(() => {}); });
const wsSend = m => { try { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(m)); } catch {} };

/* ======================= shared pieces ======================= */
const PV = {}, CV = {}, AV = {};
const pageHead = (eyebrow, title, sub, actions) => {
  const e = h(`<div class="pagehead"><div>${eyebrow ? `<span class="eyebrow">${esc(eyebrow)}</span>` : ''}<h1>${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="actions"></div></div>`);
  (actions || []).forEach(a => e.querySelector('.actions').append(a));
  return e;
};
const wrap = (...kids) => { const w = h('<div class="wrap"></div>'); kids.flat().filter(Boolean).forEach(k => w.append(k)); return w; };
const card = (title, body, action) => {
  const c = h(`<div class="card">${title ? `<div class="card-head"><h3>${esc(title)}</h3></div>` : ''}</div>`);
  if (action) c.querySelector('.card-head').append(action);
  if (body) { if (typeof body === 'string') c.append(h(`<div class="card-body">${body}</div>`)); else c.append(body); }
  return c;
};
const linkAct = (label, href) => h(`<a class="act" href="${href}">${esc(label)}</a>`);
const emptyState = (title, text, actionEl) => { const e = h(`<div class="empty"><b>${esc(title)}</b>${esc(text || '')}</div>`); if (actionEl) { const d = h('<div style="margin-top:12px"></div>'); d.append(actionEl); e.append(d); } return e; };

async function composeMessage(opts = {}) {
  let patients = [];
  if (S.user.role === 'clinician' && !opts.patientId) patients = (await api('/patients')).patients;
  const body = h(`<div>
    ${S.user.role === 'patient' ? `<div class="field"><label for="m_to">To</label><select id="m_to">${S.meta.clinicians.filter(c => (S.meta.careTeamIds || []).includes(c.id)).map(c => `<option value="${c.id}" ${c.id === opts.clinicianId ? 'selected' : ''}>${esc(c.name)} (${esc(c.specialty || 'Clinician')})</option>`).join('')}</select><p class="small faint" style="margin-top:6px">You can message doctors you have booked with. To see someone new, book a visit first.</p></div>`
      : opts.patientId ? `<div class="field"><label>To</label><div><b>${esc(opts.patientName || 'Patient')}</b></div></div>`
        : `<div class="field"><label for="m_pt">Patient</label><select id="m_pt">${patients.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.mrn || '')})</option>`).join('')}</select></div>`}
    <div class="field"><label for="m_subj">Subject</label><input id="m_subj" type="text" maxlength="140" placeholder="${S.user.role === 'patient' ? 'e.g. Question about my medication' : 'e.g. Your recent results'}" value="${esc(opts.subject || '')}"></div>
    <div class="field"><label for="m_body">Message</label><textarea id="m_body" rows="6" placeholder="Write your message…"></textarea></div>
    ${S.user.role === 'patient' ? '<p class="small muted" style="margin-top:10px">Messages are answered within 1 business day. For emergencies, call 911.</p>' : ''}</div>`);
  modal({ title: 'New message', body, actions: [{ label: 'Cancel' }, { label: 'Send message', kind: 'btn-primary', icon: 'send', onClick: async b => {
    const payload = { subject: val(b, '#m_subj'), body: val(b, '#m_body'), clinicianId: val(b, '#m_to'), patientId: opts.patientId || val(b, '#m_pt') };
    const { thread } = await api('/threads', { body: payload });
    toast('Message sent'); go('messages/' + thread.id);
  } }] });
}

/* ======================= PATIENT PORTAL ======================= */
PV.home = async () => {
  const [A, L, T, I, R, me] = await Promise.all([api('/appointments'), api('/labs'), api('/threads'), api('/invoices'), api('/refills'), api('/me/profile')]);
  const p = me.patient;
  const next = A.appointments.filter(a => ACTIVE.includes(a.status)).sort((a, b) => a.start - b.start)[0];
  const unread = T.threads.filter(t => t.unreadForMe);
  const newRes = L.labs.filter(l => !l.viewedByPatient);
  const due = I.invoices.filter(i => i.status === 'open').reduce((s, i) => s + i.balance, 0);
  const pending = R.refills.filter(r => r.status === 'pending');

  const quick = h(`<div class="quick">
    <a class="qa" href="#/book"><span class="ico">${ic('cal')}</span>Schedule a visit</a>
    <button class="qa" id="qaMsg"><span class="ico">${ic('msg')}</span>Message my doctor</button>
    <a class="qa" href="#/health/meds"><span class="ico">${ic('pill')}</span>Request a refill</a>
    <a class="qa" href="#/results"><span class="ico">${ic('flask')}</span>View test results</a></div>`);
  quick.querySelector('#qaMsg').onclick = () => composeMessage();

  const todo = card('To do', h('<div class="list"></div>'));
  const tl = todo.querySelector('.list');
  const addTodo = (icon, t, sub, href, tone) => tl.append(h(`<a class="li" href="${href}"><span class="ico" style="${tone ? `background:var(--${tone}-soft);color:var(--${tone})` : ''}">${ic(icon)}</span><div class="main"><div class="t">${esc(t)}</div><div class="sub">${esc(sub)}</div></div>${ic('chev', 16)}</a>`));
  if (next && next.status === 'scheduled') addTodo('check', 'Check in for your visit', dayLabel(next.start) + ' at ' + fmtTime(next.start) + ' with ' + next.clinician.name, '#/visits', 'accent');
  if (unread.length) addTodo('msg', unread.length + ' unread message' + (unread.length > 1 ? 's' : ''), unread[0].subject, '#/messages/' + unread[0].id, 'info');
  if (newRes.length) addTodo('flask', newRes.length + ' new test result' + (newRes.length > 1 ? 's' : ''), newRes.map(l => l.name).join(', '), '#/results/' + newRes[0].id, 'warn');
  if (due > 0) addTodo('card', 'Balance due: ' + money(due), 'Pay your statement online', '#/billing', 'crit');
  pending.forEach(r => addTodo('pill', 'Refill requested: ' + r.medication, 'Waiting for your doctor, sent ' + rel(r.createdAt), '#/health/meds'));
  if (!tl.children.length) tl.append(emptyState("You're all caught up", 'Nothing needs your attention right now.'));

  const recent = card('Recent test results', null, linkAct('All results', '#/results'));
  const rl = h('<div class="list"></div>'); recent.append(rl);
  L.labs.slice(0, 3).forEach(l => rl.append(h(`<a class="li" href="#/results/${l.id}"><span class="ico">${ic('flask')}</span><div class="main"><div class="t">${esc(l.name)} ${l.viewedByPatient ? '' : '<span class="pill new">New</span>'}</div><div class="sub">${fmtDate(l.releasedAt)}</div></div><div class="end">${flagPill(l)}</div></a>`)));
  if (!L.labs.length) rl.append(emptyState('No results yet', 'Results appear here after your doctor reviews them.'));

  return wrap(
    pageHead(longDate(Date.now()), greeting() + ', ' + firstName(S.user), "Here's what's happening with your health."),
    quick,
    (() => { const g = h('<div class="grid g-main"><div class="stack"></div><div class="stack"></div></div>');
      g.children[0].append(nextVisitCard(next), todo, recent);
      g.children[1].append(snapshotCard(p), careTeamCard());
      return g; })()
  );
};
function nextVisitCard(a) {
  if (!a) return card('Upcoming visit', emptyState('No visits scheduled', 'Book a video visit with a Telecare physician.', h('<a class="btn btn-primary" href="#/book">Schedule a visit</a>')));
  const d = new Date(a.start);
  const c = h(`<div class="card"><div class="card-head"><h3>Your next visit</h3>${statusPill(a.status)}</div><div class="next">
    <div class="datebox"><div class="m">${d.toLocaleDateString('en-GB', { month: 'short' })}</div><div class="d">${d.getDate()}</div></div>
    <div class="info"><div style="font-weight:700;font-size:16px">${esc(dayLabel(a.start))} at ${fmtTime(a.start)}</div>
    <div class="muted">${esc(a.visitType)} with ${esc(a.clinician.name)}</div><div class="muted small">${esc(a.reason)}</div><div class="acts"></div></div></div></div>`);
  patientApptActions(a, c.querySelector('.acts'));
  return c;
}
function patientApptActions(a, box) {
  if (a.status === 'scheduled') box.append(btn('Check in', 'btn-primary btn-sm', () => eCheckIn(a), 'check'));
  if (a.visitType === 'Home visit') { if (ACTIVE.includes(a.status)) box.append(h(`<span class="small muted" style="align-self:center">${ic('home', 14)} At ${esc(a.homeAddress || 'your address')}</span>`)); }
  else if (['checked_in', 'in_progress'].includes(a.status)) box.append(btn('Join video visit', 'btn-primary btn-sm', () => go('call/' + a.id), 'video'));
  if (ACTIVE.includes(a.status)) box.append(btn('Cancel', 'btn-ghost btn-sm', () => cancelAppt(a)));
}
function snapshotCard(p) {
  const c = card('My health at a glance', null, linkAct('View all', '#/health'));
  const b = h('<div class="card-body"></div>'); c.append(b);
  const conds = (p.conditions || []).map(x => `<span class="chip">${esc(x.name)}</span>`).join('') || '<span class="muted small">None recorded</span>';
  const alls = (p.allergies || []).length ? p.allergies.map(x => `<span class="chip allergy">${esc(x.name)}</span>`).join('') : '<span class="muted small">No known allergies</span>';
  const meds = (p.meds || []).filter(m => m.status !== 'stopped');
  b.append(h(`<div><div class="sec"><h4>Conditions</h4><div class="wrapflex">${conds}</div></div>
    <div class="sec"><h4>Allergies</h4><div class="wrapflex">${alls}</div></div>
    <div class="sec"><h4>Medications</h4>${meds.length ? meds.map(m => `<div class="kv"><span style="color:var(--fg)">${esc(m.name)} ${esc(m.dose)}</span><span>${esc(m.freq)}</span></div>`).join('') : '<span class="muted small">None</span>'}</div></div>`));
  if ((p.vitals || []).some(v => v.sys)) { const s = h('<div class="sec"><h4>Blood pressure</h4></div>'); s.append(bpChart(p.vitals, 150)); b.firstElementChild.append(s); }
  return c;
}
function careTeamCard() {
  const c = card('Your care team');
  const l = h('<div class="list"></div>'); c.append(l);
  S.meta.clinicians.filter(cl => (S.meta.careTeamIds || []).includes(cl.id)).forEach(cl => {
    const r = h(`<div class="li"><span class="avatar">${esc(initials(cl.name))}</span><div class="main"><div class="t">${esc(cl.name)}${cl.id === S.meta.primaryClinicianId ? ' <span class="pill accent">Preferred</span>' : ''}</div><div class="sub">${esc(cl.specialty || 'Clinician')}${cl.consultFee != null ? ' · consultation ' + money(cl.consultFee) : ''}</div></div></div>`);
    r.querySelector('.avatar').replaceWith(avatarEl(cl));
    r.append(btn('Message', 'btn-ghost btn-sm', () => composeMessage({ clinicianId: cl.id }), 'msg'));
    l.append(r);
  });
  c.querySelector('.card-head').append(linkAct('Book any doctor', '#/book'));
  return c;
}
async function eCheckIn(a) {
  const { patient: p } = await api('/me/profile');
  const body = h(`<div>
    <p class="muted" style="margin-bottom:14px">Confirm a few details so ${esc(a.clinician.name)} is ready when your visit starts.</p>
    <div class="frow"><div class="field" style="margin:0"><label for="ci_phone">Mobile number</label><input id="ci_phone" type="tel" value="${esc(p.phone || '')}"></div>
    <div class="field" style="margin:0"><label for="ci_ins">Insurance</label><select id="ci_ins">${INSURERS.map(i => `<option ${i === p.insurer ? 'selected' : ''}>${i}</option>`).join('')}</select></div></div>
    <div class="sec" style="margin-top:16px"><h4>Medications on file</h4>${(p.meds || []).length ? p.meds.map(m => `<div class="kv"><span style="color:var(--fg)">${esc(m.name)} ${esc(m.dose)}</span><span>${esc(m.freq)}</span></div>`).join('') : '<p class="muted small">None on file.</p>'}</div>
    <div class="sec"><h4>Allergies on file</h4><div class="wrapflex">${(p.allergies || []).length ? p.allergies.map(x => `<span class="chip allergy">${esc(x.name)}</span>`).join('') : '<span class="muted small">No known allergies</span>'}</div></div>
    <label class="check" style="margin-top:14px"><input type="checkbox" id="ci_rev"> My medications and allergies above are correct.</label>
    <label class="check"><input type="checkbox" id="ci_con"> I consent to receive care by secure video (telehealth). I understand that some conditions need an in-person exam and that I should call 911 in an emergency.</label>
    <div id="ci_err"></div></div>`);
  modal({ title: 'Check in for your visit', body, actions: [{ label: 'Not now' }, { label: 'Complete check-in', kind: 'btn-primary', icon: 'check', onClick: async b => {
    const err = b.querySelector('#ci_err'); err.innerHTML = '';
    if (!b.querySelector('#ci_rev').checked || !b.querySelector('#ci_con').checked) { err.append(h('<div class="err">Please confirm both boxes to check in.</div>')); return false; }
    await api('/appointments/' + a.id + '/checkin', { body: { consent: true, phone: val(b, '#ci_phone'), insurer: val(b, '#ci_ins') } });
    toast("You're checked in. Your doctor will start the video visit."); await refreshSummary(); render();
  } }] });
}
async function cancelAppt(a) {
  if (!await confirmDialog('Cancel this visit?', `${dayLabel(a.start)} at ${fmtTime(a.start)} with ${a.clinician.name}. You can book a new time afterwards.`, 'Cancel visit', 'btn-danger')) return;
  await api('/appointments/' + a.id + '/cancel', { method: 'POST' });
  toast('Visit cancelled'); render();
}
function showAVS(a) {
  const v = a.avs || {};
  const body = h(`<div>
    <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:14px"><div><b>${esc(fmtDT(a.completedAt || a.start))}</b><div class="muted small">${esc(a.visitType)} with ${esc(v.clinician || a.clinician.name)}</div></div><span class="pill good">Signed</span></div>
    <div class="sec"><h4>Reason for visit</h4><p>${esc(a.reason)}</p></div>
    <div class="sec"><h4>Diagnoses</h4>${(v.diagnoses || []).map(d => `<div class="kv"><span style="color:var(--fg)">${esc(d.name)}</span><span>${esc(d.code)}</span></div>`).join('') || '<p class="muted">None recorded</p>'}</div>
    <div class="sec"><h4>What to do next</h4><div class="note-box">${esc(v.instructions || 'No special instructions.')}</div></div>
    <div class="sec"><h4>Medications prescribed</h4>${(v.medications || []).length ? v.medications.map(m => `<div class="kv"><span style="color:var(--fg)">${esc(m)}</span></div>`).join('') : '<p class="muted">No new prescriptions</p>'}</div>
    ${(v.labs || []).length ? `<div class="sec"><h4>Tests ordered</h4><p>${v.labs.map(esc).join(', ')}</p></div>` : ''}
    <div class="sec"><h4>Follow-up</h4><p>${esc(v.followUp || 'As needed')}</p></div>
    <details class="sec"><summary style="cursor:pointer;font-weight:600">Clinical note</summary><div class="note-box" style="margin-top:10px">${esc(a.note)}</div></details></div>`);
  modal({ title: 'After visit summary', body, wide: true, actions: [{ label: 'Close' }] });
}

PV.visits = async () => {
  const { appointments } = await api('/appointments');
  const up = appointments.filter(a => ACTIVE.includes(a.status)).sort((a, b) => a.start - b.start);
  const past = appointments.filter(a => a.status === 'done').sort((a, b) => b.completedAt - a.completedAt);
  const upCard = card('Upcoming', h('<div class="list"></div>'));
  up.forEach(a => {
    const r = h(`<div class="li"><div class="datebox" style="width:52px;padding:6px 0"><div class="m">${new Date(a.start).toLocaleDateString('en-GB', { month: 'short' })}</div><div class="d" style="font-size:20px">${new Date(a.start).getDate()}</div></div>
      <div class="main"><div class="t">${esc(dayLabel(a.start))} at ${fmtTime(a.start)} ${statusPill(a.status)}</div><div class="sub">${esc(a.visitType)} with ${esc(a.clinician.name)} · ${esc(a.reason)}</div></div><div class="wrapflex acts"></div></div>`);
    patientApptActions(a, r.querySelector('.acts'));
    upCard.querySelector('.list').append(r);
  });
  if (!up.length) upCard.querySelector('.list').append(emptyState('No upcoming visits', 'Book a video visit when you need one.', h('<a class="btn btn-primary" href="#/book">Schedule a visit</a>')));
  const pastCard = card('Past visits', h('<div class="list"></div>'));
  past.forEach(a => {
    const r = h(`<button class="li"><span class="ico">${ic('doc')}</span><div class="main"><div class="t">${esc(a.reason)}</div><div class="sub">${fmtDate(a.completedAt)} · ${esc(a.clinician.name)} · ${(a.dx || []).map(dxName).map(esc).join(', ')}</div></div><span class="linkbtn">After visit summary</span></button>`);
    r.onclick = () => showAVS(a);
    pastCard.querySelector('.list').append(r);
  });
  if (!past.length) pastCard.querySelector('.list').append(emptyState('No past visits', 'Summaries of completed visits appear here.'));
  return wrap(pageHead('Appointments', 'Visits', 'Check in, join video visits, and read your after visit summaries.', [h('<a class="btn btn-primary" href="#/book">' + ic('plus', 16) + 'Schedule a visit</a>')]), h('<div class="stack"></div>').appendChild(upCard).parentNode, h('<div style="height:16px"></div>'), pastCard);
};

/* ---------- booking ---------- */
const INTAKE_Q = {
  'Stomach / digestion': [['How long has this been going on?', ['Under a day', '1–3 days', 'Over 3 days']], ['Any blood in your stool, severe pain, or vomiting everything you drink?', ['None of these', 'Yes, one or more']]],
  'Cough / cold / breathing': [['Do you have chest pain or trouble breathing right now?', ['No', 'Yes']], ['How long have you had symptoms?', ['1–2 days', '3–5 days', 'Over a week']], ['Do you have a fever?', ['No', 'Yes, under 39°C', 'Yes, 39°C or higher']]],
  'Skin / rash': [['Is the area spreading quickly, or do you have a fever?', ['No', 'Yes']], ['Have you been able to take a photo to share?', ['Yes', 'Not yet']]],
  'Pain / headache / fever': [['Where is the pain mainly?', ['Head', 'Back / joints', 'Chest', 'Stomach']], ['Do you have a high fever (39°C or more) or a stiff neck?', ['No', 'Yes']]],
  'Chronic condition / refill': [['Is this to continue a medicine you already take?', ['Yes', 'No']], ['Any new symptoms since your last visit?', ['No, stable', 'Yes, some']]],
  'Something else': [['How long has this been going on?', ['Under a day', 'Under a week', 'Longer']], ['How much is it affecting your daily life?', ['A little', 'Moderately', 'A lot']]]
};
const CATS = [['Stomach / digestion', 'Nausea, diarrhoea, stomach pain'], ['Cough / cold / breathing', 'Sore throat, cough, congestion'], ['Skin / rash', 'Rash, itching, infection'],
  ['Pain / headache / fever', 'Aches, headache, fever'], ['Chronic condition / refill', 'Diabetes, blood pressure, repeat prescriptions'], ['Something else', 'Any other concern']];
const RED = /(chest pain|can'?t breathe|cannot breathe|short(ness)? of breath|difficulty breathing|numb|slurred|passing out|faint|suicid|severe bleeding|unconscious|stroke|seizure)/i;
const RED_ANS = q => /(chest pain or trouble breathing|blood in your stool|stiff neck)/i.test(q);

PV.book = async () => {
  if (!S.booking || S.booking.done) S.booking = { step: 1, cat: '', reason: '', answers: {}, urgent: false, summary: '', clinicianId: (S.meta.clinicians[0] || {}).id, start: null, day: null };
  const [{ booked }, { patient }] = await Promise.all([api('/availability'), api('/me/profile')]);
  S.booking.booked = booked; S.booking.me = patient;
  const box = h('<div class="card card-pad"></div>');
  const w = wrap(pageHead('New video visit', 'Schedule a visit', 'Answer a few questions, then pick a time that suits you.', [h('<a class="btn btn-ghost" href="#/visits">Cancel</a>')]), box);
  drawBook(box);
  return w;
};
function drawBook(box) {
  const B = S.booking; box.innerHTML = '';
  const labels = ['Reason', 'Questions', 'Time', 'Review'];
  const steps = h('<div class="steps"></div>');
  labels.forEach((l, i) => { const n = i + 1; steps.append(h(`<div class="step ${n === B.step ? 'on' : n < B.step ? 'done' : ''}"><span class="n">${n < B.step ? ic('check', 13) : n}</span>${l}</div>`)); if (i < labels.length - 1) steps.append(h('<span class="ln"></span>')); });
  if (B.step <= 4) box.append(steps);
  const nav = (backFn, nextLabel, nextFn, disabled) => {
    const r = h('<div class="navrow"></div>');
    r.append(backFn ? btn('Back', 'btn-ghost', backFn) : h('<span></span>'));
    if (nextFn) { const n = btn(nextLabel, 'btn-primary', nextFn); n.disabled = !!disabled; n.id = 'bkNext'; r.append(n); }
    return r;
  };
  const step = n => { B.step = n; drawBook(box); box.scrollIntoView({ block: 'start', behavior: 'smooth' }); };

  if (B.step === 1) {
    box.append(h('<h2>What would you like help with?</h2>'));
    const opts = h('<div class="opts" style="margin-top:14px"></div>');
    CATS.forEach(([c, d]) => { const o = h(`<button class="opt ${B.cat === c ? 'on' : ''}"><b>${esc(c)}</b><span>${esc(d)}</span></button>`); o.onclick = () => { B.cat = c; $$('.opt', opts).forEach(x => x.classList.remove('on')); o.classList.add('on'); $('#bkNext').disabled = false; }; opts.append(o); });
    box.append(opts);
    const f = h(`<div class="field" style="margin-top:16px"><label for="bk_reason">Describe it in your own words</label><textarea id="bk_reason" rows="3" placeholder="e.g. Sore throat and cough since Monday, worse at night">${esc(B.reason)}</textarea></div>`);
    f.querySelector('textarea').oninput = e => B.reason = e.target.value;
    box.append(f);
    box.append(nav(null, 'Continue', () => { B.answers = {}; B.urgent = false; step(2); }, !B.cat));
  }
  if (B.step === 2) {
    box.append(h(`<div><h2>${ic('spark', 18)} A few quick questions</h2><p class="muted small" style="margin-top:4px">Your answers go to your doctor before the visit. This check-in is automated and is not a diagnosis.</p></div>`));
    const chat = h('<div class="chat"></div>'); box.append(chat);
    const alertBox = h('<div></div>'); box.append(alertBox);
    const navBox = h('<div></div>'); box.append(navBox);
    const qs = INTAKE_Q[B.cat] || [];
    const bot = (t, cb) => { if (!chat.isConnected) return; chat.append(h(`<div class="cmsg bot"><div class="w">Check-in assistant</div>${t}</div>`)); setTimeout(() => cb && chat.isConnected && cb(), 380); };
    const me = t => chat.append(h(`<div class="cmsg me">${esc(t)}</div>`));
    const urgent = () => {
      B.urgent = true;
      bot('Based on your answers, this may need urgent, in-person care rather than a video visit.', () => {
        alertBox.append(h(`<div class="callout crit" style="margin-top:12px">${ic('alert', 20)}<div><b>Please get emergency care now.</b> Call <b>911</b> or go to the nearest Accident &amp; Emergency department. Do not wait for a video appointment.</div></div>`));
        navBox.append(nav(() => step(1), 'I understand', () => { S.booking = null; go('home'); }));
      });
    };
    const finish = () => {
      B.summary = B.cat + (B.reason.trim() ? ': ' + B.reason.trim() : '') + '. ' + Object.entries(B.answers).map(([q, a]) => q.replace(/\?$/, '') + ': ' + a + '.').join(' ');
      bot('Thank you. That is everything I need. Next, pick a time for your video visit.', () => navBox.append(nav(() => step(1), 'Choose a time', () => step(3))));
    };
    let i = 0;
    const ask = () => {
      if (i >= qs.length) return finish();
      const [q, answers] = qs[i];
      bot(esc(q), () => {
        const rep = h('<div class="replies"></div>');
        answers.forEach(a => { const b = h(`<button class="reply">${esc(a)}</button>`); b.onclick = () => { rep.remove(); me(a); B.answers[q] = a; if (RED_ANS(q) && /^yes/i.test(a)) return urgent(); i++; ask(); }; rep.append(b); });
        chat.append(rep);
      });
    };
    bot(`Thanks. You chose <b>${esc(B.cat.toLowerCase())}</b>.`, () => {
      if (B.reason.trim()) me(B.reason.trim());
      if (RED.test(B.reason)) return urgent();
      ask();
    });
  }
  if (B.step === 3) {
    box.append(h('<div><h2>Pick a time</h2><p class="muted small" style="margin-top:4px">Only times when your doctor is working are shown. Times are Grenada time (AST).</p></div>'));
    if (S.meta.clinicians.length > 1) {
      const pref = S.meta.primaryClinicianId, team = S.meta.careTeamIds || [];
      const opt = c => `<option value="${c.id}" ${c.id === B.clinicianId ? 'selected' : ''}>${esc(c.name)}${c.id === pref ? ' (your preferred doctor)' : ''} · ${esc(c.specialty || 'Doctor')}${c.consultFee != null ? ' · ' + money(c.consultFee) : ''}</option>`;
      const mine = S.meta.clinicians.filter(c => team.includes(c.id)), others = S.meta.clinicians.filter(c => !team.includes(c.id));
      const sel = h(`<div class="field" style="max-width:520px;margin-top:12px"><label for="bk_cl">Doctor</label><select id="bk_cl">${mine.length ? `<optgroup label="Your doctors">${mine.map(opt).join('')}</optgroup>` : ''}${others.length ? `<optgroup label="Other Telecare doctors">${others.map(opt).join('')}</optgroup>` : ''}</select>
        ${!team.includes(B.clinicianId) ? '<p class="small muted" style="margin-top:6px">This doctor will be able to see your health record so they can treat you. You can remove them later in Privacy &amp; security.</p>' : ''}</div>`);
      sel.querySelector('select').onchange = e => { B.clinicianId = e.target.value; B.start = null; drawBook(box); };
      box.append(sel);
    }
    const days = h('<div class="days" style="margin-top:14px"></div>');
    const today = startOfDay(new Date());
    const dayList = []; for (let d = 0; d < 10 && dayList.length < 7; d++) { const dt = new Date(today); dt.setDate(today.getDate() + d); const sl = freeSlots(dt, B.booked, B.clinicianId); if (sl.length) dayList.push({ dt, sl }); }
    if (!B.day || !dayList.some(x => sameDay(x.dt, B.day))) B.day = dayList[0] ? dayList[0].dt.getTime() : null;
    dayList.forEach(x => { const b = h(`<button class="day ${sameDay(x.dt, B.day) ? 'on' : ''}"><small>${x.dt.toLocaleDateString('en-GB', { weekday: 'short' })}</small>${x.dt.getDate()} ${x.dt.toLocaleDateString('en-GB', { month: 'short' })}<small>${x.sl.length} open</small></button>`); b.onclick = () => { B.day = x.dt.getTime(); B.start = null; drawBook(box); }; days.append(b); });
    box.append(days);
    const slotsEl = h('<div class="slots"></div>');
    const cur = dayList.find(x => sameDay(x.dt, B.day));
    (cur ? cur.sl : []).forEach(t => { const b = h(`<button class="slot ${B.start === t ? 'on' : ''}">${fmtTime(t)}</button>`); b.onclick = () => { B.start = t; $$('.slot', slotsEl).forEach(x => x.classList.remove('on')); b.classList.add('on'); $('#bkNext').disabled = false; }; slotsEl.append(b); });
    if (!dayList.length) box.append(emptyState('No times available', 'Please try again later.'));
    box.append(slotsEl);
    box.append(nav(() => step(2), 'Review', () => step(4), !B.start));
  }
  if (B.step === 4) {
    const cl = S.meta.clinicians.find(c => c.id === B.clinicianId) || {};
    const fee = cl.consultFee != null ? cl.consultFee : S.meta.em['99213'].fee, self = /self/i.test(B.me.insurer || 'Self-pay');
    const est = self ? fee : fee * (100 - S.meta.coveragePct) / 100;
    box.append(h(`<div><h2>Review and confirm</h2>
      <div class="grid g2" style="margin-top:14px">
        <div class="card-pad" style="background:var(--surface-2);border-radius:12px">
          <div class="kv"><span>Clinician</span><b>${esc(cl.name)}</b></div><div class="kv"><span>When</span><b>${esc(dayLabel(B.start))}, ${fmtTime(B.start)}</b></div>
          <div class="kv"><span>Visit type</span><b>Secure video visit</b></div><div class="kv"><span>Reason</span><b>${esc(B.cat)}</b></div></div>
        <div class="card-pad" style="background:var(--surface-2);border-radius:12px">
          <div class="kv"><span>Insurance</span><b>${esc(B.me.insurer || 'Self-pay')}</b></div>
          <div class="kv"><span>Standard visit fee</span><b>${money(fee)}</b></div>
          <div class="kv"><span>Your estimated cost</span><b style="color:var(--accent-d)">${money(est)}</b></div>
          <p class="small muted" style="margin-top:6px">${self ? 'You will be billed after the visit.' : 'Your insurer usually covers ' + S.meta.coveragePct + '%. '}The final amount depends on the visit's complexity.</p></div></div></div>`));
    box.append(nav(() => step(3), 'Confirm booking', async () => {
      try {
        const { appointment } = await api('/appointments', { body: { start: B.start, reason: B.reason.trim() || B.cat, category: B.cat, intake: B.answers, summary: B.summary, urgent: B.urgent, clinicianId: B.clinicianId } });
        B.created = appointment; B.done = true; B.step = 5; drawBook(box); refreshSummary();
      } catch (e) {
        if (e.status === 409) { toast(e.message, true); const { booked } = await api('/availability'); B.booked = booked; B.start = null; step(3); } else throw e;
      }
    }));
  }
  if (B.step === 5) {
    const a = B.created;
    box.append(h(`<div style="text-align:center;padding:12px 0"><div style="width:62px;height:62px;border-radius:50%;background:var(--good-soft);color:var(--good);display:grid;place-items:center;margin:0 auto 14px">${ic('check', 30)}</div>
      <h2>You're booked</h2><p class="muted" style="margin-top:6px">${esc(dayLabel(a.start))} at ${fmtTime(a.start)} with ${esc(a.clinician.name)}. It's in your visits, and your doctor can see your check-in answers.</p></div>`));
    const r = h('<div class="row" style="justify-content:center;flex-wrap:wrap;margin-top:8px"></div>');
    r.append(btn('Check in now', 'btn-primary', () => eCheckIn(a), 'check'), h('<a class="btn btn-ghost" href="#/visits">Go to my visits</a>'));
    box.append(r);
  }
}
/* ---------- doctors' working hours and time off (Grenada time, UTC-4 all year) ---------- */
const SLOT_FIRST = 6 * 60, SLOT_LAST = 22 * 60;
const gdParts = t => { const d = new Date(t - 4 * 36e5); return { dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), key: d.toISOString().slice(0, 10) }; };
/* null when the doctor can see someone at [t, t + minutes); otherwise 'away' | 'off' | 'break' | 'hours' */
function docAway(id, t, minutes = 30) {
  const sc = (S.sched || {})[id]; if (!sc) return null;
  const end = t + minutes * 6e4;
  if ((sc.off || []).some(o => t < o.end && o.start < end)) return 'away';
  const p = gdParts(t), q = gdParts(end - 1), day = (sc.hours || [])[p.dow];
  if (p.key !== q.key) return 'hours';
  if (!day || !day.on) return 'off';
  if (p.min < day.from || p.min + minutes > day.to) return 'hours';
  if (day.breakFrom != null && day.breakTo != null && p.min < day.breakTo && day.breakFrom < p.min + minutes) return 'break';
  return null;
}
/* a doctor's hours on a day, in words */
const hm = m => { const d = new Date(2000, 0, 1, 0, m); return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', ''); };
function myDayLine(day) {
  const sc = (S.sched || {})[S.user.id]; if (!sc) return 'your working hours';
  const d = (sc.hours || [])[new Date(day).getDay()];
  return d && d.on ? 'working ' + hm(d.from) + ' to ' + hm(d.to) + (d.breakFrom != null ? ', break ' + hm(d.breakFrom) + ' to ' + hm(d.breakTo) : '') : 'not a working day';
}
/* time off touching a day (allDay when it covers the whole day) */
function offOnDay(id, day) {
  const s0 = startOfDay(new Date(day)).getTime(), s1 = s0 + 864e5;
  const o = (((S.sched || {})[id] || {}).off || []).find(x => x.start < s1 && s0 < x.end);
  return o ? { ...o, allDay: o.start <= s0 && o.end >= s1 } : null;
}
const AWAY_LABEL = { away: 'Away', off: 'Day off', break: 'Break', hours: 'Off hours' };
const offAt = (id, t) => (((S.sched || {})[id] || {}).off || []).find(o => t >= o.start && t < o.end);

/* open times on a day: inside the doctor's working hours, outside their time off, and not already booked */
function freeSlots(day, booked, clinicianId, minutes = 30) {
  const out = [], ids = clinicianId ? [clinicianId] : Object.keys(S.sched || {});
  for (let m = SLOT_FIRST; m <= SLOT_LAST; m += 30) {
    const d = new Date(day); d.setHours(0, 0, 0, 0); d.setMinutes(m); const t = d.getTime();
    if (t < Date.now() + 20 * 6e4) continue;
    const ok = (ids.length ? ids : [null]).some(id => (!id || !docAway(id, t, minutes)) && !(booked || []).some(b => (!id || b.clinicianId === id) && t < b.start + Math.max(30, b.duration || 20) * 6e4 && b.start < t + minutes * 6e4));
    if (ok) out.push(t);
  }
  return out;
}

/* ---------- messages (shared) ---------- */
PV.messages = async id => id ? threadPage(id) : messageListPage();
CV.messages = async id => { if (!id) { location.replace('#/inbox'); return null; } return threadPage(id); };
async function messageListPage() {
  const { threads } = await api('/threads');
  const c = card(null, h('<div class="list"></div>'));
  threads.forEach(t => {
    const other = S.user.role === 'patient' ? t.clinicianName : t.patientName;
    c.querySelector('.list').append(h(`<a class="li ${t.unreadForMe ? 'unread' : ''}" href="#/messages/${t.id}"><span class="avatar">${esc(initials(other))}</span>
      <div class="main"><div class="t">${esc(t.subject)}</div><div class="sub">${esc(t.last ? (t.last.fromId === S.user.id ? 'You: ' : '') + t.last.body : '')}</div></div>
      <div class="end"><span>${rel(t.updatedAt)}</span>${t.unreadForMe ? '<span class="dot"></span>' : ''}</div></a>`));
  });
  if (!threads.length) c.querySelector('.list').append(emptyState('No messages yet', 'Send your care team a question. They usually reply within one business day.'));
  return wrap(pageHead('Secure messaging', 'Messages', 'Questions for your care team. For emergencies, call 911.', [btn('New message', 'btn-primary', () => composeMessage(), 'plus')]), c);
}
async function threadPage(id) {
  const { thread: t } = await api('/threads/' + id);
  refreshSummary();
  const isPt = S.user.role === 'patient';
  const back = h(`<a class="linkbtn" href="#/${isPt ? 'messages' : 'inbox'}" style="display:inline-flex;align-items:center;gap:4px;margin-bottom:12px">${ic('back', 15)} ${isPt ? 'All messages' : 'Inbox'}</a>`);
  const c = h('<div class="card"></div>');
  const head = h(`<div class="card-head" style="padding-bottom:14px;border-bottom:1px solid var(--border)"><div><h3>${esc(t.subject)}</h3><div class="muted small">${isPt ? 'With ' + esc(t.clinicianName) : 'Patient: ' + esc(t.patientName)} · started ${fmtDate(t.createdAt)}</div></div></div>`);
  if (!isPt) head.append(h(`<a class="btn btn-ghost btn-sm" href="#/chart/${t.patientId}">${ic('user', 15)}Open chart</a>`));
  c.append(head);
  const th = h('<div class="thread"></div>');
  t.messages.forEach(m => { const mine = m.fromId === S.user.id; th.append(h(`<div class="bubble ${mine ? 'me' : 'them'}">${esc(m.body)}</div>`)); th.append(h(`<div class="bmeta ${mine ? 'me' : ''}">${esc(mine ? 'You' : m.fromName)} · ${fmtDT(m.at)}</div>`)); });
  c.append(th);
  const comp = h(`<form class="composer"><textarea id="replyTa" rows="2" placeholder="Write a reply…" aria-label="Reply"></textarea><button class="btn btn-primary" type="submit">${ic('send', 16)}Send</button></form>`);
  const ta = comp.querySelector('textarea');
  comp.onsubmit = async e => {
    e.preventDefault(); const body = ta.value.trim(); if (!body) return;
    comp.querySelector('button').disabled = true;
    try { await api('/threads/' + id + '/messages', { body: { body } }); ta.value = ''; render(); } catch (err) { toast(err.message, true); comp.querySelector('button').disabled = false; }
  };
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) comp.requestSubmit(); };
  if (!isPt) {
    const ai = btn('Suggest reply', 'btn-soft btn-sm', () => { ta.value = suggestReply(t); ta.focus(); }, 'spark');
    const bar = h('<div style="padding:0 18px 14px;display:flex;gap:8px;align-items:center" class="small muted"></div>'); bar.append(ai, h('<span>Draft only. Review before sending.</span>'));
    c.append(comp, bar);
  } else c.append(comp);
  return wrap(back, c);
}
function suggestReply(t) {
  const last = [...t.messages].reverse().find(m => m.fromRole === 'patient');
  const name = t.patientName.split(' ')[0], txt = last ? last.body.toLowerCase() : '';
  if (/metformin|stomach|nause/.test(txt)) return `Hi ${name}, thanks for letting me know. Stomach upset is a common side effect when the metformin dose goes up, and it usually settles within 2 to 3 weeks. Keep taking it with food, ideally in the middle of your meal. If it isn't improving in two weeks, or you have vomiting or severe pain, message me and we can switch you to the extended-release form.\n\nDr. ${S.user.name.split(' ').slice(-1)[0]}`;
  if (/blood pressure|bp|reading/.test(txt)) return `Hi ${name}, thank you for sending your readings. They're moving in the right direction. Please continue your current dose and keep logging once a day. If you see readings above 160/100, or have chest pain or a severe headache, contact us right away.\n\nDr. ${S.user.name.split(' ').slice(-1)[0]}`;
  return `Hi ${name}, thanks for your message. I've reviewed it and would like to talk this through properly. Please book a video visit at a time that suits you, and contact us sooner if anything gets worse.\n\nDr. ${S.user.name.split(' ').slice(-1)[0]}`;
}

/* ---------- results ---------- */
PV.results = async id => id ? resultDetailPage(id) : resultListPage();
async function resultListPage() {
  const { labs } = await api('/labs');
  const c = card(null, h('<div class="list"></div>'));
  labs.forEach(l => c.querySelector('.list').append(h(`<a class="li ${l.viewedByPatient ? '' : 'unread'}" href="#/results/${l.id}"><span class="ico">${ic('flask')}</span>
    <div class="main"><div class="t">${esc(l.name)} ${l.viewedByPatient ? '' : '<span class="pill new">New</span>'}</div><div class="sub">Released ${fmtDate(l.releasedAt)} · ordered by ${esc(l.orderedByName)}</div></div><div class="end">${flagPill(l)}</div></a>`)));
  if (!labs.length) c.querySelector('.list').append(emptyState('No results yet', 'Your results appear here once your doctor has reviewed them.'));
  return wrap(pageHead('Lab results', 'Test results', 'Results are released after your doctor reviews them, usually with a note explaining what they mean.'), c);
}
async function resultDetailPage(id) {
  const { lab: l } = await api('/labs/' + id);
  if (!l.viewedByPatient) { api('/labs/' + id + '/viewed', { method: 'POST' }).then(refreshSummary).catch(() => {}); }
  const back = h(`<a class="linkbtn" href="#/results" style="display:inline-flex;align-items:center;gap:4px;margin-bottom:12px">${ic('back', 15)} All results</a>`);
  const c = h(`<div class="card"><div class="card-head"><div><h3 style="font-size:18px">${esc(l.name)}</h3><div class="muted small">Collected ${fmtDate(l.orderedAt)} · Resulted ${fmtDate(l.resultedAt)} · Ordered by ${esc(l.orderedByName)}</div></div>${flagPill(l)}</div><div class="card-body"></div></div>`);
  const b = c.querySelector('.card-body');
  if (l.comment) b.append(h(`<div class="ai" style="margin-bottom:14px;background:var(--surface-2);border-color:var(--border)"><div class="who" style="color:var(--fg-muted)">${ic('msg', 13)} Note from ${esc(l.orderedByName)}</div>${esc(l.comment)}</div>`));
  b.append(resultTable(l));
  b.append(h('<p class="small muted" style="margin-top:12px">The green band shows the standard range. A value outside it is not always a problem. Your doctor\'s note explains what it means for you.</p>'));
  const ask = h('<div style="margin-top:14px"></div>'); ask.append(btn('Ask a question about this result', 'btn-ghost', () => composeMessage({ subject: 'Question about my ' + l.name + ' result' }), 'msg'));
  b.append(ask);
  return wrap(back, c);
}

/* ---------- my health ---------- */
PV.health = async tab => {
  tab = tab || 'overview';
  const [{ patient: p }, { refills }, { prescriptions }] = await Promise.all([api('/me/profile'), api('/refills'), api('/prescriptions')]);
  const tabs = h(`<div class="tabs">${[['overview', 'Overview'], ['meds', 'Medications'], ['vitals', 'Track my health']].map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('health/' + b.dataset.t));
  let body;
  if (tab === 'overview') {
    body = h('<div class="grid g2"></div>');
    body.append(card('Conditions', (p.conditions || []).length ? p.conditions.map(c => `<div class="kv"><span style="color:var(--fg)">${esc(c.name)}</span><span>${c.since ? 'since ' + esc(c.since) : ''}</span></div>`).join('') : '<p class="muted">None recorded.</p>'));
    body.append(card('Allergies', (p.allergies || []).length ? p.allergies.map(a => `<div class="kv"><span style="color:var(--crit);font-weight:600">${esc(a.name)}</span><span>${esc([a.reaction, a.severity].filter(Boolean).join(' · '))}</span></div>`).join('') : '<p class="muted">No known allergies.</p>'));
    body.append(card('Immunizations', (p.immunizations || []).length ? p.immunizations.slice().sort((a, b) => b.date.localeCompare(a.date)).map(i => `<div class="kv"><span style="color:var(--fg)">${esc(i.name)}</span><span>${fmtDate(i.date)}</span></div>`).join('') : '<p class="muted">None on file.</p>'));
    body.append(card('Personal details', `<div class="kv"><span>Date of birth</span><span style="color:var(--fg)">${p.dob ? fmtDate(p.dob) : '-'}</span></div><div class="kv"><span>Medical record number</span><span style="color:var(--fg)">${esc(p.mrn || '-')}</span></div><div class="kv"><span>Insurance</span><span style="color:var(--fg)">${esc(p.insurer || '-')}</span></div>`));
  }
  if (tab === 'meds') {
    const active = (p.meds || []).filter(m => m.status !== 'stopped');
    const medCard = card('Current medications', h('<div class="list"></div>'));
    active.forEach(m => {
      const full = (m.name + ' ' + (m.dose || '')).trim();
      const pend = refills.find(r => r.status === 'pending' && r.medication.toLowerCase().startsWith(m.name.toLowerCase()));
      const r = h(`<div class="li"><span class="ico">${ic('pill')}</span><div class="main"><div class="t">${esc(full)}</div><div class="sub">${esc(m.freq || '')}</div></div><div class="end"></div></div>`);
      if (pend) r.querySelector('.end').append(h('<span class="pill warn">Refill requested</span>'));
      else r.querySelector('.end').append(btn('Request refill', 'btn-ghost btn-sm', () => refillDialog(full)));
      medCard.querySelector('.list').append(r);
    });
    if (!active.length) medCard.querySelector('.list').append(emptyState('No medications on file'));
    const hist = card('Refill requests', h('<div class="list"></div>'));
    refills.forEach(r => hist.querySelector('.list').append(h(`<div class="li"><div class="main"><div class="t">${esc(r.medication)}</div><div class="sub">${esc(r.pharmacy)} · requested ${fmtDate(r.createdAt)}${r.decisionNote ? ' · ' + esc(r.decisionNote) : ''}</div></div><span class="pill ${r.status === 'approved' ? 'good' : r.status === 'denied' ? 'crit' : 'warn'}">${r.status[0].toUpperCase() + r.status.slice(1)}</span></div>`)));
    if (!refills.length) hist.querySelector('.list').append(emptyState('No refill requests'));
    const rx = card('Prescriptions', h('<div class="list"></div>'));
    rx.querySelector('.card-head').append(h('<span class="small muted">Sent to every pharmacy in the network</span>'));
    prescriptions.filter(r => r.status !== 'cancelled').slice(0, 10).forEach(r => rx.querySelector('.list').append(h(`<div class="li"><span class="ico">${ic('pill')}</span><div class="main"><div class="t">${esc(r.name)}</div><div class="sub">${esc(r.directions)}${r.quantity ? ' · ' + esc(r.quantity) : ''} · ${esc(r.prescriberName || '')}</div></div><div class="end">${rxStatusPill(r)}<span>${fmtDate(r.createdAt)}</span></div></div>`)));
    if (!prescriptions.length) rx.querySelector('.list').append(emptyState('No prescriptions yet'));
    body = h('<div class="stack"></div>'); body.append(medCard, hist, rx);
  }
  if (tab === 'vitals') {
    body = h('<div class="stack"></div>');
    const log = card('Log a reading', h(`<form class="card-body"><div class="frow">
      <div class="field" style="margin:0"><label for="v_sys">Blood pressure, top</label><input id="v_sys" type="number" inputmode="numeric" placeholder="e.g. 128"></div>
      <div class="field" style="margin:0"><label for="v_dia">Blood pressure, bottom</label><input id="v_dia" type="number" inputmode="numeric" placeholder="e.g. 82"></div>
      <div class="field" style="margin:0"><label for="v_hr">Pulse (bpm)</label><input id="v_hr" type="number" inputmode="numeric"></div>
      <div class="field" style="margin:0"><label for="v_glu">Blood sugar (mmol/L)</label><input id="v_glu" type="number" step="0.1" inputmode="decimal"></div>
      <div class="field" style="margin:0"><label for="v_wt">Weight (kg)</label><input id="v_wt" type="number" step="0.1" inputmode="decimal"></div></div>
      <div style="margin-top:14px"><button class="btn btn-primary" type="submit">${ic('plus', 16)}Save reading</button> <span class="small muted" style="margin-left:8px">Your care team sees these readings.</span></div></form>`));
    log.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try { await api('/patients/' + S.user.id + '/vitals', { body: { sys: val(f, '#v_sys'), dia: val(f, '#v_dia'), hr: val(f, '#v_hr'), glucose: val(f, '#v_glu'), weight: val(f, '#v_wt') } }); toast('Reading saved'); render(); }
      catch (err) { toast(err.message, true); }
    };
    const bp = card('Blood pressure'); const bpb = h('<div class="card-body"></div>'); bpb.append(bpChart(p.vitals, 200)); bp.append(bpb);
    body.append(log, bp);
    const g = glucoseChart(p.vitals, 180); if (g) { const gc = card('Blood sugar'); const gb = h('<div class="card-body"></div>'); gb.append(g); gc.append(gb); body.append(gc); }
    const tbl = card('All readings', h(`<div class="table-wrap"><table class="t"><thead><tr><th>Date</th><th>Blood pressure</th><th>Pulse</th><th>Sugar</th><th>Weight</th><th>Source</th></tr></thead><tbody>${
      (p.vitals || []).slice().sort((a, b) => b.at - a.at).map(v => `<tr><td>${fmtDate(v.at)}</td><td class="tnum">${v.sys ? v.sys + '/' + v.dia : '-'}</td><td class="tnum">${v.hr || '-'}</td><td class="tnum">${v.glucose || '-'}</td><td class="tnum">${v.weight || '-'}</td><td><span class="pill ${v.source === 'patient' ? 'info' : 'neutral'}">${v.source === 'patient' ? 'You' : 'Clinic'}</span></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No readings yet</td></tr>'
    }</tbody></table></div>`));
    body.append(tbl);
  }
  return wrap(pageHead('Health record', 'My health', 'Your conditions, medications, allergies, immunizations and readings.'), tabs, body);
};
function refillDialog(med) {
  const body = h(`<div><div class="field"><label>Medication</label><div><b>${esc(med)}</b></div></div>
    <div class="field"><label for="rf_ph">Send to pharmacy</label><select id="rf_ph">${S.meta.pharmacies.map(p => `<option>${esc(p)}</option>`).join('')}</select></div>
    <div class="field"><label for="rf_note">Note for your doctor (optional)</label><textarea id="rf_note" rows="3" placeholder="e.g. I have 5 tablets left"></textarea></div>
    <p class="small muted" style="margin-top:10px">Requests are usually handled within 1 business day. You'll get a notification here when it's approved.</p></div>`);
  modal({ title: 'Request a refill', body, actions: [{ label: 'Cancel' }, { label: 'Send request', kind: 'btn-primary', onClick: async b => {
    await api('/refills', { body: { medication: med, pharmacy: val(b, '#rf_ph'), note: val(b, '#rf_note') } });
    toast('Refill request sent'); render();
  } }] });
}

/* ---------- billing (patient) ---------- */
PV.billing = async () => {
  const { invoices } = await api('/invoices');
  const due = invoices.filter(i => i.status === 'open').reduce((s, i) => s + i.balance, 0);
  const top = h(`<div class="card card-pad"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:14px"><div><div class="lbl">Amount due</div><div style="font-size:32px;font-weight:700;letter-spacing:-.03em" class="tnum">${money(due)}</div>
    <div class="small muted">${due > 0 ? 'Across ' + invoices.filter(i => i.status === 'open').length + ' statement(s)' : 'You have no balance due. Thank you.'}</div></div><div class="pay"></div></div></div>`);
  if (due > 0) top.querySelector('.pay').append(btn('Pay ' + money(due), 'btn-primary btn-lg', () => payDialog(invoices.filter(i => i.status === 'open')), 'card'));
  const list = h('<div class="stack" style="margin-top:16px"></div>');
  invoices.forEach(i => {
    const c = h(`<div class="card"><div class="card-head"><div><h3>${esc(i.number)} · ${esc(i.visitReason || 'Visit')}</h3><div class="muted small">Visit on ${fmtDate(i.visitDate)}</div></div><span class="pill ${i.status === 'paid' ? 'good' : 'crit'}">${i.status === 'paid' ? 'Paid' : 'Due ' + money(i.balance)}</span></div>
      <div class="card-body"><div class="table-wrap"><table class="t"><tbody>
      ${i.lines.map(l => `<tr><td>${esc(l.desc)} <span class="faint small">(${esc(l.code)})</span></td><td class="num">${money(l.amount)}</td></tr>`).join('')}
      <tr><td>Insurance: ${esc(i.payer)} ${i.coveragePct ? '(' + i.coveragePct + '%)' : ''} ${claimPill(i.claim.status)}</td><td class="num">${i.insurerPortion ? '−' + money(i.insurerPortion) : money(0)}</td></tr>
      <tr><td><b>Your responsibility</b></td><td class="num"><b>${money(i.patientPortion)}</b></td></tr>
      ${i.patientPaid ? `<tr><td>Paid</td><td class="num">−${money(i.patientPaid)}</td></tr>` : ''}</tbody></table></div><div class="pay" style="margin-top:12px"></div></div></div>`);
    if (i.status === 'open') c.querySelector('.pay').append(btn('Pay ' + money(i.balance), 'btn-primary btn-sm', () => payDialog([i])));
    list.append(c);
  });
  if (!invoices.length) list.append(card(null, emptyState('No statements', 'Statements appear here after a visit.')));
  return wrap(pageHead('Billing', 'Billing', 'Statements for your visits, what insurance covered, and what you owe.'), top, list);
};
function payDialog(items) {
  const total = items.reduce((s, i) => s + i.balance, 0);
  modal({ title: 'Pay ' + money(total), body: h(`<div><div class="callout warn">${ic('alert', 18)}<div><b>Demo payment.</b> This environment does not take card details or charge anything. Confirming marks the statement as paid.</div></div>
    <div style="margin-top:14px">${items.map(i => `<div class="kv"><span>${esc(i.number)} · ${esc(i.visitReason)}</span><b class="tnum">${money(i.balance)}</b></div>`).join('')}</div></div>`),
  actions: [{ label: 'Cancel' }, { label: 'Confirm payment', kind: 'btn-primary', onClick: async () => {
    for (const i of items) await api('/invoices/' + i.id + '/pay', { method: 'POST' });
    toast('Payment recorded. Thank you.'); await refreshSummary(); render();
  } }] });
}

/* ---------- profile ---------- */
PV.profile = async () => {
  const { patient: p } = await api('/me/profile');
  const f = h(`<form class="card card-pad"><div class="row" style="margin-bottom:16px"><span class="avatar lg">${esc(initials(p.name))}</span><div><h2>${esc(p.name)}</h2><div class="muted small">${esc(p.email)} · MRN ${esc(p.mrn || '-')}</div></div></div>
    <div class="frow"><div class="field" style="margin:0"><label for="pf_dob">Date of birth</label><input id="pf_dob" type="date" value="${esc(p.dob || '')}"></div>
    <div class="field" style="margin:0"><label for="pf_sex">Sex</label><select id="pf_sex">${['', 'Female', 'Male', 'Other', 'Prefer not to say'].map(s => `<option ${s === (p.sex || '') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="pf_phone">Mobile number</label><input id="pf_phone" type="tel" value="${esc(p.phone || '')}"></div></div>
    <div class="field"><label for="pf_addr">Address</label><input id="pf_addr" type="text" value="${esc(p.address || '')}"></div>
    <div class="field"><label for="pf_ins">Insurance</label><select id="pf_ins">${INSURERS.map(i => `<option ${i === p.insurer ? 'selected' : ''}>${i}</option>`).join('')}</select></div>
    <div style="margin-top:18px"><button class="btn btn-primary" type="submit">Save changes</button></div></form>`);
  f.onsubmit = async e => {
    e.preventDefault();
    try { await api('/patients/' + p.id, { method: 'PATCH', body: { dob: val(f, '#pf_dob'), sex: val(f, '#pf_sex'), phone: val(f, '#pf_phone'), address: val(f, '#pf_addr'), insurer: val(f, '#pf_ins') } }); toast('Profile saved'); }
    catch (err) { toast(err.message, true); }
  };
  const sec = card('Privacy and security', `<p class="muted">Your records are visible only to you and your Telecare care team. Every time a clinician opens your chart, it is recorded in an access log. Your data is handled under Grenada's Data Protection Act, 2023.</p>`);
  return wrap(pageHead('Account', 'Profile', 'Keep your contact and insurance details up to date.'), f, h('<div style="height:16px"></div>'), sec);
};

/* ======================= PRACTICE WORKSPACE ======================= */
function inboxItems(T, Rf, L) {
  const items = [];
  T.threads.filter(t => t.unreadForMe || (t.last && t.last.fromRole === 'patient')).forEach(t => items.push({ type: 'message', at: t.updatedAt, t: t.subject, sub: t.patientName + ': ' + (t.last ? t.last.body : ''), unread: t.unreadForMe, ref: t }));
  Rf.refills.filter(r => r.status === 'pending').forEach(r => items.push({ type: 'refill', at: r.createdAt, t: 'Refill request: ' + r.medication, sub: r.patientName + ' · ' + r.pharmacy, unread: true, ref: r }));
  L.labs.filter(l => l.status === 'resulted').forEach(l => items.push({ type: 'result', at: l.resultedAt, t: 'Results to review: ' + l.name, sub: l.patientName + (flagCount(l) ? ' · ' + flagCount(l) + ' outside range' : ' · all normal'), unread: true, ref: l }));
  return items.sort((a, b) => b.at - a.at);
}
const INBOX_IC = { message: ['msg', 'info'], refill: ['pill', 'warn'], result: ['flask', 'crit'] };
function inboxRow(it) {
  const [i, tone] = INBOX_IC[it.type];
  const r = h(`<button class="li ${it.unread ? 'unread' : ''}"><span class="ico" style="background:var(--${tone}-soft);color:var(--${tone})">${ic(i)}</span><div class="main"><div class="t">${esc(it.t)}</div><div class="sub">${esc(it.sub)}</div></div><div class="end">${rel(it.at)}${it.unread ? '<span class="dot"></span>' : ''}</div></button>`);
  r.onclick = () => openInboxItem(it);
  return r;
}
function openInboxItem(it) {
  if (it.type === 'message') return go('messages/' + it.ref.id);
  if (it.type === 'refill') return refillDecision(it.ref);
  if (it.type === 'result') return reviewResult(it.ref);
}

CV.dashboard = async () => {
  const [A, R, Act, T, Rf, L] = await Promise.all([api('/appointments'), api('/reports'), api('/activity'), api('/threads'), api('/refills'), api('/labs')]);
  const today = A.appointments.filter(a => a.clinicianId === S.user.id && sameDay(a.start, Date.now()) && a.status !== 'cancelled').sort((a, b) => a.start - b.start);
  const doneToday = today.filter(a => a.status === 'done').length;
  const items = inboxItems(T, Rf, L);
  const kpi = (l, n, s, icon) => h(`<div class="card kpi"><div class="l">${ic(icon, 15)}${esc(l)}</div><div class="n tnum">${n}</div><div class="s">${esc(s)}</div></div>`);
  const kpis = h('<div class="kpis"></div>');
  kpis.append(kpi("Today's visits", today.length, doneToday + ' completed', 'cal'), kpi('Checked in now', today.filter(a => a.status === 'checked_in').length, 'Ready to be seen', 'check'),
    kpi('Inbox', items.length, `${S.sum.unreadMessages || 0} messages · ${S.sum.pendingRefills || 0} refills · ${S.sum.resultsToReview || 0} results`, 'inbox'), kpi('Charges, last 30 days', money(R.charges30), R.visits30 + ' signed visits', 'bars'));

  const sched = card("Today's schedule", null, linkAct('Full schedule', '#/schedule'));
  const sl = h('<div class="list"></div>'); sched.append(sl);
  today.forEach(a => sl.append(scheduleRow(a)));
  if (!today.length) sl.append(emptyState('No visits today', 'Your schedule is clear.'));

  const inbox = card('Inbox', null, linkAct('Open inbox', '#/inbox'));
  const il = h('<div class="list"></div>'); inbox.append(il);
  items.slice(0, 6).forEach(it => il.append(inboxRow(it)));
  if (!items.length) il.append(emptyState('Inbox zero', 'Nothing waiting for you.'));

  const vol = card('Signed visits, last 14 days');
  const vb = h('<div class="card-body"></div>'); vol.append(vb);
  vb.append(columnChart(R.byDay.map((d, i) => ({ v: d.visits, label: fmtDate(d.day), short: new Date(d.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), hi: i === R.byDay.length - 1 })), 'Signed visits per day'));

  const act = card('Recent activity', null, linkAct('Activity log', '#/activity'));
  const al = h('<div class="list"></div>'); act.append(al);
  Act.activity.slice(0, 7).forEach(e => al.append(h(`<div class="li"><div class="main"><div class="t" style="font-weight:600">${esc(e.action)}</div><div class="sub">${esc(e.who)}${e.detail ? ' · ' + esc(e.detail) : ''}</div></div><div class="end">${rel(e.at)}</div></div>`)));

  const g = h('<div class="grid g-main"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(sched, vol); g.children[1].append(inbox, act);
  return wrap(pageHead(longDate(Date.now()), greeting() + ', ' + firstName(S.user), "Your day at Telecare Grenada."), kpis, g);
};

function scheduleRow(a) {
  const p = a.patient || {};
  const r = h(`<div class="slotrow ${a.status}"><div class="tm">${fmtTime(a.start)}<span>${a.duration} min</span></div>
    <div style="min-width:0"><div class="row" style="gap:8px;flex-wrap:wrap"><a href="#/chart/${p.id}" style="font-weight:650;color:var(--fg);text-decoration:none">${esc(p.name)}</a>${statusPill(a.status)}${a.urgent ? '<span class="pill crit">Urgent</span>' : ''}</div>
    <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(ageSex(p))} · ${esc(p.insurer || '')} · ${esc(a.visitType || '')} · ${esc(a.reason)}</div>${a.forWhom && a.forWhom.self === false ? `<div class="small" style="color:var(--accent-d)">For ${esc(a.forWhom.name)} (${esc((a.forWhom.relation || '').toLowerCase())}, ${esc(a.forWhom.age != null ? a.forWhom.age + ' ' + (a.forWhom.ageUnit === 'months' ? 'mo' : 'y') : 'age not given')})</div>` : ''}${a.visitType === 'Home visit' ? `<div class="small" style="color:var(--accent-d)">${ic('home', 12)} ${esc(a.homeAddress || '')}</div>` : ''}${a.bookedByRole === 'admin' ? `<div class="small" style="color:var(--info)">${ic('cal', 12)} Booked by ${esc(a.bookedByName)} (front desk)${a.adminNote ? ': ' + esc(a.adminNote) : ''}</div>` : ''}</div><div class="acts"></div></div>`);
  const acts = r.querySelector('.acts');
  if (a.status === 'scheduled') acts.append(btn('Check in', 'btn-ghost btn-sm', async () => { await api('/appointments/' + a.id + '/checkin', { body: { consent: true } }); toast(p.name + ' checked in'); render(); }));
  if (ACTIVE.includes(a.status)) {
    if (a.visitType !== 'Home visit') acts.append(btn('Video', 'btn-ghost btn-sm', () => go('call/' + a.id), 'video'));
    acts.append(btn(a.status === 'in_progress' ? 'Continue visit' : 'Start visit', 'btn-primary btn-sm', () => go('encounter/' + a.id)));
  }
  if (a.status === 'done') acts.append(btn('View note', 'btn-ghost btn-sm', () => go('encounter/' + a.id), 'doc'));
  return r;
}

CV.schedule = async dayParam => {
  const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? new Date(dayParam + 'T00:00:00') : startOfDay(new Date());
  const [{ appointments }] = await Promise.all([api('/appointments'), api('/availability').catch(() => ({}))]);
  const list = appointments.filter(a => a.clinicianId === S.user.id && sameDay(a.start, day) && a.status !== 'cancelled').sort((a, b) => a.start - b.start);
  const counts = {}; list.forEach(a => counts[a.status] = (counts[a.status] || 0) + 1);
  const nav = h('<div class="sched-nav"></div>');
  const shift = n => { const d = new Date(day); d.setDate(d.getDate() + n); go('schedule/' + isoDate(d)); };
  nav.append(btn('', 'btn-ghost btn-sm', () => shift(-1), 'back'), btn('Today', 'btn-ghost btn-sm', () => go('schedule/' + isoDate(new Date()))), h(`<button class="btn btn-ghost btn-sm" aria-label="Next day">${ic('chev', 16)}</button>`));
  nav.lastChild.onclick = () => shift(1);
  const sum = h(`<div class="wrapflex" style="margin-bottom:14px">${Object.entries(ST).map(([k, [l, tone]]) => counts[k] ? `<span class="pill ${tone}">${counts[k]} ${l.toLowerCase()}</span>` : '').join('') || '<span class="pill neutral">No appointments</span>'}</div>`);
  const c = card(null, h('<div class="list"></div>'));
  const away = offOnDay(S.user.id, day);
  if (away) c.prepend(h(`<div class="callout warn" style="margin:12px">${ic('cal', 18)}<div><b>You blocked off ${away.allDay ? 'this day' : fmtTime(away.start) + ' to ' + fmtTime(away.end)}${away.reason ? ': ' + esc(away.reason) : ''}.</b> Patients cannot book you then. <a href="#/hours">Hours and time off</a></div></div>`));
  list.forEach(a => c.querySelector('.list').append(scheduleRow(a)));
  if (!list.length) c.querySelector('.list').append(emptyState('No appointments', sameDay(day, Date.now()) ? 'Nothing booked for today.' : 'Nothing booked on this day.'));
  return wrap(pageHead(sameDay(day, Date.now()) ? 'Today' : 'Schedule', longDate(day), list.length + ' appointment' + (list.length === 1 ? '' : 's') + ' · ' + myDayLine(day), [nav, btn('New appointment', 'btn-primary', () => newApptDialog({ day }), 'plus')]), sum, c);
};
async function newApptDialog({ patientId, day } = {}) {
  const [{ patients }, { booked }] = await Promise.all([api('/patients'), api('/availability')]);
  const d0 = day ? new Date(day) : new Date();
  const body = h(`<div>
    <div class="field"><label for="na_pt">Patient</label><select id="na_pt">${patients.map(p => `<option value="${p.id}" ${p.id === patientId ? 'selected' : ''}>${esc(p.name)} (${esc(p.mrn || '')})</option>`).join('')}</select></div>
    <div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="na_day">Date</label><input id="na_day" type="date" value="${isoDate(d0)}" min="${isoDate(new Date())}"></div>
    <div class="field" style="margin:0"><label for="na_time">Time</label><select id="na_time"></select></div></div>
    <div class="field"><label for="na_reason">Reason</label><input id="na_reason" type="text" placeholder="e.g. Follow-up on blood pressure"></div></div>`);
  const fill = () => {
    const sel = body.querySelector('#na_time'); const dv = body.querySelector('#na_day').value;
    const slots = dv ? freeSlots(new Date(dv + 'T00:00:00'), booked, S.user.id) : [];
    sel.innerHTML = slots.length ? slots.map(t => `<option value="${t}">${fmtTime(t)}</option>`).join('') : '<option value="">No open times</option>';
  };
  body.querySelector('#na_day').onchange = fill; fill();
  modal({ title: 'New appointment', body, actions: [{ label: 'Cancel' }, { label: 'Book appointment', kind: 'btn-primary', onClick: async b => {
    const start = Number(val(b, '#na_time')); if (!start) { toast('Choose a time', true); return false; }
    await api('/appointments', { body: { patientId: val(b, '#na_pt'), start, reason: val(b, '#na_reason') || 'Follow-up', category: 'General', clinicianId: S.user.id } });
    toast('Appointment booked'); render();
  } }] });
}

CV.inbox = async filter => {
  filter = filter || 'all';
  const [T, Rf, L] = await Promise.all([api('/threads'), api('/refills'), api('/labs')]);
  const items = inboxItems(T, Rf, L);
  const n = t => items.filter(i => i.type === t).length;
  const f = h(`<div class="filters">${[['all', 'All', items.length], ['message', 'Messages', n('message')], ['refill', 'Refills', n('refill')], ['result', 'Results', n('result')]].map(([k, l, c]) => `<button class="${k === filter ? 'on' : ''}" data-f="${k}">${l} · ${c}</button>`).join('')}</div>`);
  f.querySelectorAll('button').forEach(b => b.onclick = () => go('inbox/' + b.dataset.f));
  const c = card(null, h('<div class="list"></div>'));
  items.filter(i => filter === 'all' || i.type === filter).forEach(it => c.querySelector('.list').append(inboxRow(it)));
  if (!c.querySelector('.li')) c.querySelector('.list').append(emptyState('Nothing here', 'Everything in this view has been handled.'));
  const recent = card('Recently handled', h('<div class="list"></div>'));
  Rf.refills.filter(r => r.status !== 'pending').slice(0, 4).forEach(r => recent.querySelector('.list').append(h(`<div class="li"><div class="main"><div class="t" style="font-weight:600">${esc(r.medication)} for ${esc(r.patientName)}</div><div class="sub">${esc(r.decisionNote || '')}</div></div><div class="end"><span class="pill ${r.status === 'approved' ? 'good' : 'crit'}">${r.status}</span>${rel(r.decidedAt)}</div></div>`)));
  L.labs.filter(l => l.status === 'released').slice(0, 4).forEach(l => recent.querySelector('.list').append(h(`<div class="li"><div class="main"><div class="t" style="font-weight:600">${esc(l.name)} for ${esc(l.patientName)}</div><div class="sub">Released to patient</div></div><div class="end">${rel(l.releasedAt)}</div></div>`)));
  return wrap(pageHead('Clinical inbox', 'Inbox', 'Patient messages, refill requests and results that need your review.', [btn('New message', 'btn-ghost', () => composeMessage(), 'plus')]), f, c, h('<div style="height:16px"></div>'), recent);
};
async function refillDecision(r) {
  const { patient: p } = await api('/patients/' + r.patientId);
  const body = h(`<div>
    <div class="row" style="margin-bottom:14px"><span class="avatar">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><div class="muted small">${esc(ageSex(p))} · ${esc(p.mrn || '')}</div></div><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#/chart/${p.id}">Open chart</a></div>
    <div class="kv"><span>Medication</span><b>${esc(r.medication)}</b></div><div class="kv"><span>Pharmacy</span><b>${esc(r.pharmacy)}</b></div><div class="kv"><span>Requested</span><b>${fmtDT(r.createdAt)}</b></div>
    ${r.note ? `<div class="note-box" style="margin-top:10px">“${esc(r.note)}”</div>` : ''}
    <div class="sec" style="margin-top:14px"><h4>Allergies</h4><div class="wrapflex">${(p.allergies || []).length ? p.allergies.map(a => `<span class="chip allergy">${esc(a.name)}</span>`).join('') : '<span class="muted small">No known allergies</span>'}</div></div>
    <div class="sec"><h4>Current medications</h4>${(p.meds || []).map(m => `<div class="kv"><span style="color:var(--fg)">${esc(m.name)} ${esc(m.dose)}</span><span>${esc(m.freq)}</span></div>`).join('') || '<p class="muted small">None</p>'}</div>
    <div class="field"><label for="rd_note">Note to patient</label><textarea id="rd_note" rows="2">Approved for 90 days. Sent to ${esc(r.pharmacy)}.</textarea></div></div>`);
  modal({ title: 'Refill request', body, wide: true, actions: [
    { label: 'Deny', kind: 'btn-danger-ghost', onClick: async b => { const note = val(b, '#rd_note'); await api('/refills/' + r.id + '/decide', { body: { decision: 'denied', note: /^Approved/.test(note) ? 'Please book a visit so we can review this medication.' : note } }); toast('Refill denied'); render(); } },
    { label: 'Approve and send', kind: 'btn-primary', icon: 'check', onClick: async b => { await api('/refills/' + r.id + '/decide', { body: { decision: 'approved', note: val(b, '#rd_note') } }); toast('Refill approved and sent to pharmacy'); render(); } }] });
}
function suggestComment(l) {
  const out = l.results.filter(r => r.flag !== 'N');
  const first = l.patientName.split(' ')[0];
  if (!out.length) return `Hi ${first}, your ${l.name.toLowerCase()} results are all within the normal range. No changes are needed.`;
  const desc = out.map(r => r.name.toLowerCase() + ' (' + r.value + ' ' + r.unit + ', ' + ({ H: 'above', L: 'below', A: 'outside' }[r.flag]) + ' range)').join(', ');
  let plan = 'I would like to go over this with you at your next visit.';
  if (l.test === 'LIPID') plan = 'We will talk about diet, activity and whether a cholesterol medicine is right for you at your next visit.';
  if (l.test === 'HBA1C') plan = 'This tells us your sugar control over the past 3 months. We will review your diabetes medicines together.';
  return `Hi ${first}, your results show ${desc}. ${plan} Please book a follow-up visit if you don't already have one.`;
}
function reviewResult(l) {
  const body = h(`<div><div class="row" style="margin-bottom:12px"><div><b>${esc(l.patientName)}</b><div class="muted small">${esc(l.name)} · resulted ${fmtDT(l.resultedAt)}</div></div><span class="spacer"></span>${flagPill(l)}</div></div>`);
  body.append(resultTable(l));
  body.append(h(`<div class="field" style="margin-top:16px"><label for="rr_c">Comment to patient <span class="pill accent" style="margin-left:6px">${ic('spark', 12)} AI draft, edit before releasing</span></label><textarea id="rr_c" rows="4">${esc(suggestComment(l))}</textarea></div>`));
  modal({ title: 'Review results', body, wide: true, actions: [{ label: 'Later' }, { label: 'Release to patient', kind: 'btn-primary', icon: 'send', onClick: async b => {
    await api('/labs/' + l.id + '/release', { body: { comment: val(b, '#rr_c') } }); toast('Results released to ' + l.patientName); render();
  } }] });
}

CV.patients = async () => {
  const { patients } = await api('/patients');
  const search = h(`<input type="search" placeholder="Search by name or MRN" aria-label="Search patients" style="max-width:320px">`);
  const tb = h(`<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Patient</th><th>Access</th><th>Age · sex</th><th>Conditions</th><th>Next visit</th><th>Last visit</th><th class="num">Balance</th></tr></thead><tbody></tbody></table></div></div>`);
  const body = tb.querySelector('tbody');
  const draw = q => {
    body.innerHTML = '';
    patients.filter(p => !q || (p.name + ' ' + (p.mrn || '')).toLowerCase().includes(q.toLowerCase())).forEach(p => {
      const r = h(`<tr class="click"><td><div class="row"><span class="avatar">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><div class="small faint">${esc(p.mrn || '')}</div></div></div></td><td>${accessPill(p.access, p.primaryClinicianName)}</td><td>${esc(ageSex(p))}</td>
        <td class="small">${(p.conditions || []).map(esc).join(', ') || '<span class="faint">None</span>'}</td><td class="small">${p.nextVisit ? esc(dayLabel(p.nextVisit)) + ', ' + fmtTime(p.nextVisit) : '<span class="faint">-</span>'}</td>
        <td class="small">${p.lastVisit ? fmtDate(p.lastVisit) : '<span class="faint">-</span>'}</td><td class="num">${p.balance ? money(p.balance) : '<span class="faint">-</span>'}</td></tr>`);
      r.onclick = () => go('chart/' + p.id);
      body.append(r);
    });
    if (!body.children.length) body.append(h('<tr><td colspan="7" class="muted">No patients match that search.</td></tr>'));
  };
  search.oninput = () => draw(search.value.trim());
  draw('');
  return wrap(pageHead('Patient panel', 'Patients', patients.length + ' patients on your care team. Only you, and doctors you refer to, can open these charts.', [search, btn('Emergency access', 'btn-danger-ghost', emergencyDialog, 'alert'), btn('New patient', 'btn-primary', () => registerPatientDialog(), 'plus')]), tb);
};

/* ---------- chart ---------- */
CV.chart = async param => {
  const [pid, tab = 'summary'] = (param || '').split('/');
  const C = await api('/patients/' + pid + '/chart' + (S.chartSeen === pid ? '?log=0' : ''));
  S.chartSeen = pid;
  const p = C.patient;
  const accessBadge = C.access === 'emergency' ? `<span class="pill crit">${ic('alert', 12)} Emergency access, logged</span>` : C.access === 'referral' ? `<span class="pill info">Referred to you</span>` : '';
  const banner = h(`<div class="card banner"><span class="avatar lg">${esc(initials(p.name))}</span><div style="flex:1;min-width:220px"><h2>${esc(p.name)} ${accessBadge}</h2>
    <div class="facts"><span><b>${esc(p.mrn || '-')}</b> MRN</span><span><b>${p.dob ? fmtDate(p.dob) : '-'}</b> (${esc(ageSex(p))})</span><span><b>${esc(p.insurer || '-')}</b></span><span><b>${esc(p.phone || '-')}</b></span></div></div>
    <div class="wrapflex" style="align-items:center">${(p.allergies || []).length ? p.allergies.map(a => `<span class="chip allergy">${ic('alert', 13)}${esc(a.name)}</span>`).join('') : '<span class="pill good">No known allergies</span>'}</div><div class="actions row"></div></div>`);
  if (C.readOnly) banner.querySelector('.actions').append(h(`<span class="pill info">Read-only file share</span>`), btn('Open patient file', 'btn-primary btn-sm', () => go('files/' + p.id), 'doc'));
  else banner.querySelector('.actions').append(btn('Patient file', 'btn-ghost btn-sm', () => go('files/' + p.id), 'doc'), btn('Message', 'btn-ghost btn-sm', () => composeMessage({ patientId: p.id, patientName: p.name }), 'msg'), btn('Schedule', 'btn-primary btn-sm', () => newApptDialog({ patientId: p.id }), 'cal'));
  if (!C.readOnly && typeof openFhirImport === 'function') banner.querySelector('.actions').append(btn('Import records', 'btn-ghost btn-sm', () => openFhirImport(p), 'upload'), btn('Export FHIR', 'btn-ghost btn-sm', () => downloadFile('/api/patients/' + p.id + '/fhir', 'record-fhir.json'), 'download'));
  banner.querySelector('.avatar').replaceWith(avatarEl(p, 'lg'));
  const tabs = h(`<div class="tabs" style="margin-top:16px">${[['summary', 'Summary'], ['visits', 'Visits'], ['results', 'Results'], ['messages', 'Messages'], ['files', 'Documents'], ['careteam', 'Care team'], ['billing', 'Billing']].map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('chart/' + pid + '/' + b.dataset.t));
  const save = async patch => { await api('/patients/' + pid, { method: 'PATCH', body: patch }); toast('Chart updated'); render(); };
  let body;
  if (tab === 'summary') body = chartSummary(p, C, save);
  if (tab === 'visits') {
    body = card(null, h(`<div class="table-wrap"><table class="t"><thead><tr><th>Date</th><th>Reason</th><th>Status</th><th>Level</th><th>Diagnoses</th></tr></thead><tbody>${
      C.appointments.map(a => `<tr class="click" data-a="${a.id}"><td class="tnum">${fmtDT(a.start)}</td><td>${esc(a.reason)}</td><td>${statusPill(a.status)}</td><td>${a.emCode ? esc(a.emCode) : '<span class="faint">-</span>'}</td><td class="small">${(a.dx || []).map(c => esc(c)).join(', ') || '<span class="faint">-</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No visits yet</td></tr>'}</tbody></table></div>`));
    body.querySelectorAll('tr[data-a]').forEach(r => r.onclick = () => go('encounter/' + r.dataset.a));
  }
  if (tab === 'results') {
    body = card('Labs', null, btn('Order lab', 'btn-primary btn-sm', () => orderLabDialog(p.id), 'plus'));
    const tw = h(`<div class="table-wrap"><table class="t"><thead><tr><th>Test</th><th>Ordered</th><th>Status</th><th>Result</th><th></th></tr></thead><tbody></tbody></table></div>`);
    C.labs.forEach(l => {
      const st = { ordered: ['Awaiting results', 'warn'], resulted: ['To review', 'crit'], released: ['Released', 'good'] }[l.status];
      const r = h(`<tr><td><b>${esc(l.name)}</b></td><td class="tnum">${fmtDate(l.orderedAt)}</td><td><span class="pill ${st[1]}">${st[0]}</span></td><td>${l.results.length ? flagPill(l) : '<span class="faint">-</span>'}</td><td class="num"></td></tr>`);
      const cell = r.lastElementChild;
      if (l.status === 'ordered') cell.append(btn('Receive results (demo)', 'btn-ghost btn-sm', async () => { await api('/labs/' + l.id + '/result', { method: 'POST' }); toast('Results received from Spice Isle Imaging'); render(); }));
      if (l.status === 'resulted') cell.append(btn('Review and release', 'btn-primary btn-sm', () => reviewResult(l)));
      if (l.status === 'released') cell.append(btn('View', 'btn-ghost btn-sm', () => { const b = h('<div></div>'); if (l.comment) b.append(h(`<div class="note-box" style="margin-bottom:12px">${esc(l.comment)}</div>`)); b.append(resultTable(l)); modal({ title: l.name + ' · ' + fmtDate(l.resultedAt), body: b, wide: true, actions: [{ label: 'Close' }] }); }));
      tw.querySelector('tbody').append(r);
    });
    if (!C.labs.length) tw.querySelector('tbody').append(h('<tr><td colspan="5" class="muted">No labs ordered</td></tr>'));
    body.append(tw);
  }
  if (tab === 'messages') {
    body = card('Conversations', h('<div class="list"></div>'), btn('New message', 'btn-primary btn-sm', () => composeMessage({ patientId: p.id, patientName: p.name }), 'plus'));
    C.threads.forEach(t => body.querySelector('.list').append(h(`<a class="li ${t.unreadForMe ? 'unread' : ''}" href="#/messages/${t.id}"><span class="ico">${ic('msg')}</span><div class="main"><div class="t">${esc(t.subject)}</div><div class="sub">${esc(t.last ? t.last.fromName + ': ' + t.last.body : '')}</div></div><div class="end">${rel(t.updatedAt)}</div></a>`)));
    if (!C.threads.length) body.querySelector('.list').append(emptyState('No messages with this patient'));
  }
  if (tab === 'billing') body = card(null, invoiceTable(C.invoices, false));
  if (tab === 'files') body = docsCard('Documents from the patient', C.documents, { empty: 'The patient has not uploaded insurance, ID or other documents yet.' });
  if (tab === 'careteam') body = careTeamPanel(p, C);
  return wrap(h(`<a class="linkbtn" href="#/patients" style="display:inline-flex;align-items:center;gap:4px;margin-bottom:12px">${ic('back', 15)} Patients</a>`), banner, tabs, body);
};
function chartSummary(p, C, save) {
  const g = h('<div class="grid g2"></div>');
  const listEditor = (title, items, renderItem, formHtml, onAdd, onRemove) => {
    const c = card(title); const b = h('<div class="card-body"></div>'); c.append(b);
    const l = h('<div></div>'); b.append(l);
    items.forEach((it, i) => { const row = h(`<div class="kv" style="align-items:center"><span style="color:var(--fg)">${renderItem(it)}</span></div>`); const x = h(`<button class="icon-btn" style="width:28px;height:28px" aria-label="Remove">${ic('x', 14)}</button>`); x.onclick = () => onRemove(i); row.append(x); l.append(row); });
    if (!items.length) l.append(h('<p class="muted small">None recorded.</p>'));
    const f = h(`<form class="frow" style="margin-top:12px;align-items:end">${formHtml}<button class="btn btn-ghost btn-sm" type="submit">${ic('plus', 15)}Add</button></form>`);
    f.onsubmit = async e => { e.preventDefault(); try { await onAdd(f); } catch (err) { toast(err.message, true); } };
    b.append(f);
    return c;
  };
  const conds = p.conditions || [], alls = p.allergies || [], meds = (p.meds || []), imms = p.immunizations || [];
  const srcTag = x => x.source ? ` <span class="pill neutral srctag" title="Imported from ${esc(x.source)}">${ic('link', 11)}${esc(x.source)}</span>` : '';
  let probPick = null;
  ICDUI.ensure(conds.map(c => c.code).filter(Boolean), () => render());
  const condCode = c => { if (!c.code) return ''; const s = ICDUI.shown(c.code); return `<span title="${esc(ICDUI.all(c.code))}">${esc(ICDUI.NAMES[s.system] + ' ' + s.code)}</span>`; };
  const probCard = listEditor('Problem list', conds, c => `${esc(c.name)} <span class="faint small">${condCode(c)}${c.since ? ' · since ' + esc(c.since) : ''}</span>${srcTag(c)}`,
    `<div class="icdslot" style="flex:1 1 100%"></div><input name="since" type="text" placeholder="Since (year)" aria-label="Since">`,
    f => { if (!probPick) throw new Error('Search for and choose a diagnosis first'); const x = probPick; if (conds.some(c => c.code === x.code)) throw new Error('Already on the problem list'); return save({ conditions: conds.concat({ code: x.code, name: x.name, since: f.since.value }) }); },
    i => save({ conditions: conds.filter((_, j) => j !== i) }));
  probCard.querySelector('.icdslot').append(ICDUI.picker({ single: true, onPick: d => { probPick = d; }, placeholder: 'Search for a condition or code' }));
  g.append(probCard);
  g.append(listEditor('Medications', meds, m => `${esc(m.name)} ${esc(m.dose || '')} <span class="faint small">${esc(m.freq || '')}</span>${srcTag(m)}`,
    `<input name="name" type="text" placeholder="Medication" aria-label="Medication" required><input name="dose" type="text" placeholder="Dose" aria-label="Dose"><input name="freq" type="text" placeholder="How often" aria-label="Frequency">`,
    f => { if (!f.name.value.trim()) throw new Error('Enter a medication'); return save({ meds: meds.concat({ name: f.name.value, dose: f.dose.value, freq: f.freq.value, status: 'active' }) }); },
    i => save({ meds: meds.filter((_, j) => j !== i) })));
  g.append(listEditor('Allergies', alls, a => `<span style="color:var(--crit);font-weight:600">${esc(a.name)}</span> <span class="faint small">${esc([a.reaction, a.severity].filter(Boolean).join(' · '))}</span>${srcTag(a)}`,
    `<input name="name" type="text" placeholder="Allergen" aria-label="Allergen"><input name="reaction" type="text" placeholder="Reaction" aria-label="Reaction"><select name="severity" aria-label="Severity"><option>Mild</option><option>Moderate</option><option>Severe</option></select>`,
    f => { if (!f.name.value.trim()) throw new Error('Enter an allergen'); return save({ allergies: alls.concat({ name: f.name.value, reaction: f.reaction.value, severity: f.severity.value }) }); },
    i => save({ allergies: alls.filter((_, j) => j !== i) })));
  g.append(listEditor('Immunizations', imms, i => `${esc(i.name)} <span class="faint small">${i.date ? fmtDate(i.date) : ''}</span>${srcTag(i)}`,
    `<input name="name" type="text" placeholder="Vaccine" aria-label="Vaccine"><input name="date" type="date" aria-label="Date given" value="${isoDate(new Date())}">`,
    f => { if (!f.name.value.trim()) throw new Error('Enter a vaccine'); return save({ immunizations: imms.concat({ name: f.name.value, date: f.date.value }) }); },
    i => save({ immunizations: imms.filter((_, j) => j !== i) })));
  if (typeof historySummaryHtml === 'function') g.append(card('Medical history', h(`<div class="card-body">${historySummaryHtml(p, { forDoctor: true })}</div>`)));
  const vit = card('Vitals and readings', null, btn('Record vitals', 'btn-ghost btn-sm', () => vitalsDialog(p.id), 'plus'));
  const vb = h('<div class="card-body"></div>'); vit.append(vb);
  vb.append(bpChart(p.vitals, 190));
  const gl = glucoseChart(p.vitals, 160); if (gl) { vb.append(h('<h4 class="lbl" style="margin:14px 0 6px">Blood sugar (mmol/L)</h4>')); vb.append(gl); }
  vit.style.gridColumn = '1 / -1';
  g.append(vit);
  if ((C.nursingNotes || []).length) {   // notes from hospital nurses
    const nn = card('Nursing notes', h(`<div class="list">${C.nursingNotes.slice(0, 6).map(n => `<div class="li"><span class="ico"${n.kind === 'Concern for doctor' ? ' style="background:var(--crit-soft);color:var(--crit)"' : ''}>${ic(n.kind === 'Concern for doctor' ? 'alert' : 'doc')}</span><div class="main"><div class="t">${esc(n.kind)} <span class="faint small">· ${esc(n.byName)}${n.facility ? ', ' + esc(n.facility) : ''} · ${rel(n.at)}</span></div><div class="sub" style="white-space:pre-wrap">${esc(n.text)}</div></div></div>`).join('')}</div>`));
    nn.style.gridColumn = '1 / -1'; g.append(nn);
  }
  const rx = card('Prescriptions and pharmacy status', h(`<div class="list">${C.prescriptions.slice(0, 8).map(r => `<div class="li"><span class="ico">${ic('pill')}</span><div class="main"><div class="t">${esc(r.name)}</div><div class="sub">${esc(r.directions)} · ${esc(r.prescriberName)} · ${esc(r.source)}</div></div><div class="end">${rxStatusPill(r)}<span>${fmtDate(r.createdAt)}</span></div></div>`).join('') || '<div class="empty">None</div>'}</div>`));
  rx.style.gridColumn = '1 / -1';
  g.append(rx);
  return g;
}
function vitalsDialog(pid) {
  const body = h(`<div class="frow">
    <div class="field" style="margin:0"><label for="vd_sys">Systolic</label><input id="vd_sys" type="number"></div><div class="field" style="margin:0"><label for="vd_dia">Diastolic</label><input id="vd_dia" type="number"></div>
    <div class="field" style="margin:0"><label for="vd_hr">Pulse</label><input id="vd_hr" type="number"></div><div class="field" style="margin:0"><label for="vd_spo2">SpO₂ %</label><input id="vd_spo2" type="number"></div>
    <div class="field" style="margin:0"><label for="vd_glu">Glucose</label><input id="vd_glu" type="number" step="0.1"></div><div class="field" style="margin:0"><label for="vd_wt">Weight kg</label><input id="vd_wt" type="number" step="0.1"></div></div>`);
  modal({ title: 'Record vitals', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => {
    await api('/patients/' + pid + '/vitals', { body: { sys: val(b, '#vd_sys'), dia: val(b, '#vd_dia'), hr: val(b, '#vd_hr'), spo2: val(b, '#vd_spo2'), glucose: val(b, '#vd_glu'), weight: val(b, '#vd_wt') } });
    toast('Vitals recorded'); render();
  } }] });
}
function orderLabDialog(pid, appointmentId) {
  const body = h(`<div><div class="field"><label for="ol_t">Test</label><select id="ol_t">${S.meta.labs.map(l => `<option value="${l.key}">${esc(l.name)}</option>`).join('')}</select></div><p class="small muted" style="margin-top:10px">Sent to Spice Isle Imaging. Results come back to this inbox for your review before the patient sees them.</p></div>`);
  modal({ title: 'Order lab', body, actions: [{ label: 'Cancel' }, { label: 'Place order', kind: 'btn-primary', onClick: async b => {
    await api('/labs', { body: { patientId: pid, test: val(b, '#ol_t'), appointmentId } }); toast('Lab ordered'); render();
  } }] });
}
function invoiceTable(invoices, withPatient) {
  const w = h(`<div class="table-wrap"><table class="t"><thead><tr><th>Invoice</th><th>Date</th>${withPatient ? '<th>Patient</th>' : ''}<th>Code</th><th class="num">Charge</th><th>Payer</th><th>Claim</th><th class="num">Insurer</th><th class="num">Patient owes</th><th></th></tr></thead><tbody></tbody></table></div>`);
  const tb = w.querySelector('tbody');
  invoices.forEach(i => {
    const r = h(`<tr><td><b>${esc(i.number)}</b></td><td class="tnum">${fmtDate(i.createdAt)}</td>${withPatient ? `<td><a href="#/${S.user.role === 'admin' ? 'patient' : 'chart'}/${i.patientId}">${esc(i.patientName)}</a></td>` : ''}<td>${esc(i.lines[0].code)}</td><td class="num">${money(i.total)}</td><td>${esc(i.payer)}</td><td>${claimPill(i.claim.status)}</td><td class="num">${money(i.insurerPortion)}</td><td class="num">${i.balance ? money(i.balance) : '<span class="pill good">Paid</span>'}</td><td class="num"></td></tr>`);
    const cell = r.lastElementChild;
    const act = (label, action, cls) => cell.append(btn(label, cls || 'btn-ghost btn-sm', async () => { await api('/invoices/' + i.id + '/claim', { body: { action } }); toast('Claim updated'); render(); }));
    if (i.claim.status === 'submitted') { act('Post payment', 'pay', 'btn-primary btn-sm'); act('Deny', 'deny'); }
    if (i.claim.status === 'denied') act('Resubmit', 'resubmit');
    if (S.user.role === 'admin' && i.status === 'open') cell.append(btn('Record payment', 'btn-ghost btn-sm', () => recordPayment(i)));
    tb.append(r);
  });
  if (!invoices.length) tb.append(h(`<tr><td colspan="${withPatient ? 10 : 9}" class="muted">No invoices</td></tr>`));
  return w;
}

/* ---------- encounter ---------- */
function suggestCoding(a, p) {
  const hay = (a.reason + ' ' + a.category + ' ' + (p.conditions || []).map(c => c.name).join(' ')).toLowerCase();
  const dx = [];
  if (/diabet|glucose|sugar|a1c/.test(hay)) dx.push('E11.9');
  if (/hypertens|blood pressure|\bbp\b/.test(hay)) dx.push('I10');
  if (/cholesterol|lipid/.test(hay)) dx.push('E78.5');
  if (/rash|eczema|dermat|itch|skin/.test(hay)) dx.push('L20.9');
  if (/cough|cold|throat|congest|respir/.test(hay)) dx.push('J06.9');
  if (/headache/.test(hay)) dx.push('R51');
  if (/stomach|diarr|vomit|digest|nause/.test(hay)) dx.push('K52.9');
  if (/urin/.test(hay)) dx.push('N39.0');
  if (/back pain/.test(hay)) dx.push('M54.5');
  if (/fever/.test(hay) && !dx.length) dx.push('R50.9');
  if (/refill|repeat prescription/.test(hay) && !dx.length) dx.push('Z76.0');
  const code = dx.length >= 2 ? '99214' : dx[0] === 'Z76.0' ? '99212' : '99213';
  return { dx: [...new Set(dx)], code };
}
function draftNote(a, p) {
  const v = (p.vitals || []).slice().sort((x, y) => y.at - x.at)[0] || {};
  const intake = Object.entries(a.intake || {}).map(([q, ans]) => q.replace(/\?$/, '') + ': ' + ans).join('; ');
  const hay = (a.reason + ' ' + a.summary + ' ' + (p.conditions || []).map(c => c.name).join(' ')).toLowerCase();
  let A = 'A: Presentation consistent with a self-limiting illness.', P = 'P: Supportive care. Return or seek urgent care if symptoms worsen.';
  if (/diabet|glucose|sugar/.test(hay)) { A = 'A: Type 2 diabetes, sub-optimal control. Hypertension, stable.'; P = 'P: Reinforce diet and adherence. Take metformin mid-meal for GI upset; consider extended-release if persistent. Home glucose log. HbA1c and lipid review. Follow up in 4 weeks.'; }
  else if (/hypertens|blood pressure/.test(hay)) { A = 'A: Essential hypertension, improving on current therapy.'; P = 'P: Continue current antihypertensive. Home BP diary daily. Reduce salt. Refill issued. Follow up in 4 weeks.'; }
  else if (/rash|eczema|itch|skin/.test(hay)) { A = 'A: Atopic dermatitis flare, no signs of secondary infection.'; P = 'P: Emollients twice daily, short course of topical steroid, avoid known triggers. Return if spreading, weeping or fever.'; }
  else if (/cough|throat|cold/.test(hay)) { A = 'A: Acute viral upper respiratory infection.'; P = 'P: Fluids, rest, paracetamol as needed. Seek care for breathing difficulty or fever beyond 3 more days.'; }
  return ['S: ' + p.name.split(' ')[0] + ' presents with ' + a.reason.toLowerCase() + '. ' + (a.summary || '') + (intake ? ' Check-in: ' + intake + '.' : ''),
    'O: Seen by secure video. Appears well, speaking in full sentences.' + (v.sys ? ' Most recent BP ' + v.sys + '/' + v.dia + (v.hr ? ', HR ' + v.hr : '') + '.' : '') + (v.glucose ? ' Glucose ' + v.glucose + ' mmol/L.' : ''),
    A, P].join('\n');
}
function draftInstructions(a, p) {
  const hay = (a.reason + ' ' + a.summary + ' ' + (p.conditions || []).map(c => c.name).join(' ')).toLowerCase();
  if (/diabet|glucose|sugar/.test(hay)) return 'Take your metformin in the middle of your meals to ease stomach upset. Check your sugar each morning and log it in the portal. Book a follow-up visit in 4 weeks. Call us if you feel very thirsty, confused or unwell.';
  if (/hypertens|blood pressure/.test(hay)) return 'Keep taking your blood pressure medicine every morning. Check your blood pressure once a day and log it in the portal. Cut back on salt. Call 911 for chest pain or a sudden severe headache.';
  if (/rash|eczema|itch|skin/.test(hay)) return 'Use a fragrance-free moisturiser twice a day. Apply the steroid cream thinly to the rash twice a day for up to 7 days. Avoid hot showers and harsh soaps. Message us if it spreads or you get a fever.';
  return 'Rest, drink plenty of fluids and take paracetamol if needed. Contact us or go to A&E if you have trouble breathing or your symptoms get worse.';
}

CV.encounter = async aid => {
  const { appointment: a } = await api('/appointments/' + aid);
  const C = await api('/patients/' + a.patientId + '/chart' + (S.chartSeen === a.patientId ? '?log=0' : ''));
  S.chartSeen = a.patientId;
  const p = C.patient;
  const done = a.status === 'done';
  const sug = suggestCoding(a, p);
  const v = (p.vitals || []).slice().sort((x, y) => y.at - x.at)[0];

  const left = h(`<div class="card card-pad left">
    <div class="row" style="margin-bottom:14px"><span class="avatar lg">${esc(initials(p.name))}</span><div style="min-width:0"><h3><a href="#/chart/${p.id}" style="color:var(--fg);text-decoration:none">${esc(p.name)}</a></h3><div class="muted small">${esc(ageSex(p))} · ${esc(p.mrn || '')}</div><div class="muted small">${esc(p.insurer || '')}</div></div></div>
    <div class="sec"><h4>Allergies</h4><div class="wrapflex">${(p.allergies || []).length ? p.allergies.map(x => `<span class="chip allergy">${esc(x.name)}</span>`).join('') : '<span class="pill good">No known allergies</span>'}</div></div>
    <div class="sec"><h4>Problems</h4>${(p.conditions || []).map(c => `<div class="kv"><span style="color:var(--fg)">${esc(c.name)}</span><span>${esc(c.code || '')}</span></div>`).join('') || '<p class="muted small">None</p>'}</div>
    <div class="sec"><h4>Medications</h4>${(p.meds || []).map(m => `<div class="kv"><span style="color:var(--fg)">${esc(m.name)} ${esc(m.dose || '')}</span><span>${esc(m.freq || '')}</span></div>`).join('') || '<p class="muted small">None</p>'}</div>
    <div class="sec"><h4>Latest vitals ${v ? '<span class="faint" style="text-transform:none;letter-spacing:0">· ' + fmtDate(v.at) + '</span>' : ''}</h4>${v ? `<div class="kv"><span>Blood pressure</span><b>${v.sys ? v.sys + '/' + v.dia : '-'}</b></div><div class="kv"><span>Pulse</span><b>${v.hr || '-'}</b></div>${v.glucose ? `<div class="kv"><span>Glucose</span><b>${v.glucose} mmol/L</b></div>` : ''}${v.weight ? `<div class="kv"><span>Weight</span><b>${v.weight} kg</b></div>` : ''}` : '<p class="muted small">No readings</p>'}</div>
    ${a.bookedByRole === 'admin' ? `<div class="sec"><div class="note-box small"><b>Front desk:</b> booked by ${esc(a.bookedByName)}${a.adminNote ? '. ' + esc(a.adminNote) : ''}</div></div>` : ''}
    ${typeof visitExtrasHtml === 'function' ? visitExtrasHtml(a) : ''}
    <div class="sec"><div class="ai"><div class="who">${ic('spark', 13)} Pre-visit summary</div>${esc(a.summary || 'No check-in submitted.')}${Object.keys(a.intake || {}).length ? '<div style="margin-top:8px" class="small">' + Object.entries(a.intake).map(([q, x]) => `<div><span class="muted">${esc(q)}</span> <b>${esc(x)}</b></div>`).join('') + '</div>' : ''}</div></div></div>`);

  const headActs = [];
  if (!done && a.status !== 'cancelled') {
    if (a.visitType !== 'Home visit') headActs.push(btn(S.call && S.call.id === a.id ? 'Back to video' : 'Start video', 'btn-ghost', async () => { const n = $('#enc_note'), i = $('#enc_inst'); if (n) { try { await api('/appointments/' + a.id, { method: 'PATCH', body: { note: n.value, instructions: i.value } }); } catch {} } go('call/' + a.id); }, 'video'));
    if (a.status !== 'in_progress') headActs.push(btn('Mark in progress', 'btn-ghost', async () => { await api('/appointments/' + a.id, { method: 'PATCH', body: { status: 'in_progress' } }); toast('Visit in progress'); render(); }));
  }
  const head = pageHead(fmtDT(a.start) + ' · ' + a.visitType, a.reason, `${statusPill(a.status)} ${a.urgent ? '<span class="pill crit">Flagged urgent at check-in</span>' : ''}`, headActs);
  const back = h(`<a class="linkbtn" href="#/schedule/${isoDate(a.start)}" style="display:inline-flex;align-items:center;gap:4px;margin-bottom:12px">${ic('back', 15)} Schedule</a>`);
  const right = h('<div class="stack"></div>');

  if (done) {
    const inv = C.invoices.find(i => i.id === a.invoiceId);
    right.append(card('Signed note', `<div class="note-box">${esc(a.note)}</div><p class="small muted" style="margin-top:8px">Signed ${fmtDT(a.completedAt)}</p>`));
    right.append(card('After visit summary sent to patient', `<div class="sec"><h4>Diagnoses</h4>${(a.dx || []).map(c => { const sh = ICDUI.shown(c); return `<div class="kv"><span style="color:var(--fg)">${esc(sh.name)}</span><span title="${esc(ICDUI.all(c))}">${esc(ICDUI.NAMES[sh.system] + ' ' + sh.code)}</span></div>`; }).join('')}</div><div class="sec"><h4>Instructions</h4><div class="note-box">${esc(a.instructions || '-')}</div></div><div class="sec"><h4>Prescriptions</h4>${a.prescriptions.map(r => `<div class="kv"><span style="color:var(--fg)">${esc(r.name)}</span><span>${esc(r.directions)}</span></div>`).join('') || '<p class="muted small">None</p>'}</div><div class="sec"><h4>Follow-up</h4><p>${esc(a.followUp || 'As needed')}</p></div>`));
    if (inv) right.append(card('Charge and claim', invoiceTable([inv], false)));
    return wrap(back, head, (() => { const g = h('<div class="enc"></div>'); g.append(left, right); return g; })());
  }

  // ----- editable visit -----
  const noteC = card('Visit note', null);
  noteC.querySelector('.card-head').append((() => { const d = h('<div class="row"></div>'); d.append(btn('AI draft', 'btn-soft btn-sm', () => { noteTa.value = draftNote(a, p); if (!instTa.value) instTa.value = draftInstructions(a, p); autosave(); toast('Draft written. Review and edit before signing.'); }, 'spark')); return d; })());
  const nb = h(`<div class="card-body"><textarea id="enc_note" rows="10" placeholder="S:\nO:\nA:\nP:">${esc(a.note || '')}</textarea>
    <div class="field"><label for="enc_inst">Patient instructions (shown on the after visit summary)</label><textarea id="enc_inst" rows="3" placeholder="Plain-language instructions for the patient">${esc(a.instructions || '')}</textarea></div>
    <div class="small muted" style="margin-top:8px" id="enc_saved">Drafts save automatically.</div></div>`);
  noteC.append(nb);
  const noteTa = nb.querySelector('#enc_note'), instTa = nb.querySelector('#enc_inst');
  const autosave = async () => { try { await api('/appointments/' + a.id, { method: 'PATCH', body: { note: noteTa.value, instructions: instTa.value } }); const s = $('#enc_saved'); if (s) s.textContent = 'Draft saved ' + fmtTime(Date.now()) + '.'; } catch {} };
  let saveT = null; const queueSave = () => { clearTimeout(saveT); saveT = setTimeout(autosave, 800); };
  noteTa.oninput = queueSave; instTa.oninput = queueSave; noteTa.onblur = autosave; instTa.onblur = autosave;

  const orders = card('Lab orders', null, btn('Order lab', 'btn-ghost btn-sm', () => orderLabDialog(p.id, a.id), 'plus'));
  orders.append(h(`<div class="list">${a.labs.map(l => `<div class="li"><span class="ico">${ic('flask')}</span><div class="main"><div class="t">${esc(l.name)}</div><div class="sub">Ordered ${fmtDT(l.orderedAt)} · Spice Isle Imaging</div></div><span class="pill ${l.status === 'ordered' ? 'warn' : 'good'}">${l.status === 'ordered' ? 'Awaiting results' : l.status}</span></div>`).join('') || '<div class="empty small">No labs ordered for this visit.</div>'}</div>`));

  const rxC = card('Prescriptions');
  const rxBody = h(`<div class="card-body"><div class="list" id="rxList"></div>
    <form class="frow" style="margin-top:12px;align-items:end"><div class="field" style="margin:0"><label for="rx_n">Medication and strength</label><input id="rx_n" type="text" placeholder="e.g. Amlodipine 5 mg tablets"></div>
    <div class="field" style="margin:0"><label for="rx_d">Directions</label><input id="rx_d" type="text" placeholder="e.g. Once daily"></div>
    <div class="field" style="margin:0"><label for="rx_q">Quantity</label><input id="rx_q" type="text" placeholder="e.g. 30 tablets"></div>
    <div class="field" style="margin:0"><label for="rx_p">Preferred pharmacy</label><select id="rx_p"><option value="">Any pharmacy</option>${S.meta.pharmacies.map(x => `<option ${x === p.preferredPharmacy ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    <button class="btn btn-primary" type="submit">${ic('send', 15)}Send to pharmacies</button></form>
    <p class="small muted" style="margin-top:8px">${ic('shield', 12)} Each prescription goes straight to the whole pharmacy network. Whichever pharmacy has it in stock can fill it.</p></div>`);
  rxC.append(rxBody);
  const drawRx = () => {
    const l = rxBody.querySelector('#rxList'); l.innerHTML = '';
    a.prescriptions.forEach(r => { const row = h(`<div class="li" style="padding:10px 0"><span class="ico">${ic('pill')}</span><div class="main"><div class="t">${esc(r.name)}</div><div class="sub">${esc(r.directions)}${r.quantity ? ' · ' + esc(r.quantity) : ''}${r.preferredPharmacy ? ' · prefers ' + esc(r.preferredPharmacy) : ''}</div></div><div class="end">${rxStatusPill(r)}</div></div>`);
      if (r.status === 'sent') row.append(btn('Cancel', 'btn-ghost btn-sm', async () => { await api('/prescriptions/' + r.id, { method: 'DELETE' }); a.prescriptions = a.prescriptions.filter(z => z.id !== r.id); drawRx(); toast('Prescription cancelled. Pharmacies were notified.'); }));
      l.append(row); });
    if (!a.prescriptions.length) l.append(h('<p class="muted small">No prescriptions for this visit.</p>'));
    const allergyWarn = (p.allergies || []).map(x => x.name.toLowerCase());
    rxBody.querySelectorAll('.allergy-warn').forEach(e => e.remove());
    a.prescriptions.forEach(r => { const hit = allergyWarn.find(al => r.name.toLowerCase().includes(al.split(' ')[0]) || (al.includes('penicillin') && /amoxi|ampi|penicil/.test(r.name.toLowerCase())) || (al.includes('sulfa') && /sulfa|sulfameth|bactrim/.test(r.name.toLowerCase()))); if (hit) l.prepend(h(`<div class="callout crit allergy-warn" style="margin-bottom:8px">${ic('alert', 18)}<div><b>Allergy alert:</b> ${esc(r.name)} may conflict with the documented allergy to ${esc(hit)}.</div></div>`)); });
  };
  drawRx();
  rxBody.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try { const { prescription } = await api('/appointments/' + a.id + '/prescriptions', { body: { name: val(f, '#rx_n'), directions: val(f, '#rx_d'), quantity: val(f, '#rx_q'), pharmacy: val(f, '#rx_p') } }); a.prescriptions.push(prescription); f.reset(); drawRx(); toast('Sent to the pharmacy network'); }
    catch (err) { toast(err.message, true); }
  };

  const dxSel = new Set((a.dx && a.dx.length) ? a.dx : sug.dx);
  const coding = card('Coding and sign', null, h(`<span class="pill accent">${ic('spark', 12)} Suggested from the chart</span>`));
  const cb = h(`<div class="card-body">
    <div class="frow"><div class="field" style="margin:0"><label for="enc_em">Visit level (E/M, telehealth)</label><select id="enc_em">${myFees().visits.map(x => `<option value="${x.code}" ${x.code === (a.emCode || sug.code) ? 'selected' : ''}>${x.code}-95 · ${esc(x.label)} · ${money(x.amount)}</option>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="enc_fu">Follow-up</label><select id="enc_fu">${['As needed', '1 week', '2 weeks', '4 weeks', '6 weeks', '3 months'].map(x => `<option ${x === (a.followUp || '4 weeks') ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
    <div class="field"><label>Diagnoses</label><div id="dxpick"></div></div>
    ${myFees().extras.length ? `<div class="field"><label>Extra items (your fees, paid by the patient)</label><div class="wrapflex" id="enc_extras">${myFees().extras.map(x => `<label class="check" style="margin:0 12px 0 0"><input type="checkbox" value="${esc(x.id)}"> ${esc(x.label)} · ${money(x.amount)}</label>`).join('')}</div></div>` : ''}
    <p class="small faint" style="margin-top:8px">Fees come from your fee schedule. <a href="#/fees">Edit fees</a></p></div>`);
  coding.append(cb);
  const dxp = cb.querySelector('#dxpick');
  if (a.dxInfo) ICDUI.remember(a.dxInfo);
  dxp.append(ICDUI.picker({ selected: dxSel, onChange: () => updEst() }));
  const sign = h(`<div class="signbar"><div class="small" id="enc_est"></div></div>`);
  const updEst = () => {
    const code = cb.querySelector('#enc_em').value, visit = myVisitFee(code), self = /self/i.test(p.insurer || 'Self-pay');
    const extra = encExtras().reduce((s, id) => s + ((myFees().extras.find(x => x.id === id) || {}).amount || 0), 0), fee = visit + extra;
    const ins = self ? 0 : visit * S.meta.coveragePct / 100;
    sign.querySelector('#enc_est').innerHTML = `Charge <b>${money(fee)}</b> · ${self ? 'Self-pay' : esc(p.insurer) + ' ' + money(ins)} · patient ${money(fee - ins)} · ${dxSel.size} ${dxSel.size === 1 ? 'diagnosis' : 'diagnoses'}`;
  };
  const encExtras = () => [...cb.querySelectorAll('#enc_extras input:checked')].map(x => x.value);
  cb.querySelector('#enc_em').onchange = updEst; cb.querySelectorAll('#enc_extras input').forEach(x => x.onchange = updEst); updEst();
  sign.append(btn('Sign and complete visit', 'btn-primary', async () => {
    const body = { note: noteTa.value, instructions: instTa.value, emCode: cb.querySelector('#enc_em').value, dx: [...dxSel], followUp: cb.querySelector('#enc_fu').value, extras: encExtras() };
    if (!body.note.trim()) throw new Error('Write the visit note before signing');
    if (!body.dx.length) throw new Error('Choose at least one diagnosis');
    const ok = await confirmDialog('Sign this visit?', 'The note will be locked, the after visit summary sent to ' + p.name + ', and a statement created from your fee schedule.', 'Sign and complete');
    if (!ok) return;
    const r = await api('/appointments/' + a.id + '/complete', { body });
    toast('Visit signed. ' + r.invoice.number + ' created.');
    render();
  }, 'check'));
  coding.append(sign);

  right.append(noteC, orders, rxC, coding);
  const g = h('<div class="enc"></div>'); g.append(left, right);
  return wrap(back, head, g);
};

/* ---------- billing (practice) ---------- */
CV.billing = async filter => {
  filter = filter || 'all';
  const [R, { invoices }] = await Promise.all([api('/reports'), api('/invoices')]);
  const kpi = (l, n, s) => h(`<div class="card kpi"><div class="l">${esc(l)}</div><div class="n tnum">${n}</div><div class="s">${esc(s)}</div></div>`);
  const kp = h('<div class="kpis"></div>');
  kp.append(kpi('Charges, last 30 days', money(R.charges30), R.visits30 + ' signed visits'), kpi('Collected to date', money(R.collected), 'Insurer and patient payments'),
    kpi('Insurance A/R', money(R.arInsurance), invoices.filter(i => i.claim.status === 'submitted').length + ' claims pending'), kpi('Patient A/R', money(R.arPatient), invoices.filter(i => i.status === 'open').length + ' open statements'));
  const max = Math.max(1, ...R.byCode.map(c => c.amount));
  const byCode = card('Charges by visit level', `<div class="hbars">${R.byCode.map(c => `<div class="hbar"><span><b>${esc(c.code)}</b>-95</span><div class="track"><div class="fill" style="width:${(c.amount / max * 100).toFixed(1)}%"></div></div><span class="num tnum">${money(c.amount)} · ${c.count}</span></div>`).join('') || '<p class="muted">No charges yet.</p>'}</div>`);
  const cnt = s => invoices.filter(i => i.claim.status === s).length;
  const status = card('Claims by status', `<div class="hbars">${[['submitted', 'Submitted'], ['paid', 'Paid'], ['denied', 'Denied'], ['n/a', 'Self-pay']].map(([k, l]) => `<div class="hbar"><span>${l}</span><div class="track"><div class="fill" style="width:${(cnt(k) / Math.max(1, invoices.length) * 100).toFixed(1)}%;background:var(--${{ submitted: 'warn', paid: 'good', denied: 'crit', 'n/a': 'fg-faint' }[k]})"></div></div><span class="num tnum">${cnt(k)}</span></div>`).join('')}</div>`);
  const g = h('<div class="grid g2" style="margin-bottom:16px"></div>'); g.append(byCode, status);
  const f = h(`<div class="filters">${[['all', 'All'], ['submitted', 'Submitted'], ['paid', 'Paid'], ['denied', 'Denied'], ['open', 'Patient balance']].map(([k, l]) => `<button class="${k === filter ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>`);
  f.querySelectorAll('button').forEach(b => b.onclick = () => go('billing/' + b.dataset.f));
  const shown = invoices.filter(i => filter === 'all' || (filter === 'open' ? i.status === 'open' : i.claim.status === filter));
  return wrap(pageHead('Revenue cycle', 'Billing and claims', 'Charges are created when a visit is signed. Insured visits are claimed at ' + S.meta.coveragePct + '% coverage.'), kp, g, f, card(null, invoiceTable(shown, true)));
};

CV.activity = async () => {
  const { activity, integrity } = await api('/activity');
  const flagPill = f => f ? `<span class="pill ${f === 'emergency' || f === 'denied' ? 'crit' : f === 'security' ? 'warn' : 'info'}">${esc(f)}</span>` : '';
  const badge = integrity.ok ? h(`<div class="callout good" style="margin-bottom:16px">${ic('shield', 18)}<div><b>Audit trail intact.</b> All ${integrity.checked} entries are hash-chained and verified; none have been edited or removed.</div></div>`)
    : h(`<div class="callout crit" style="margin-bottom:16px">${ic('alert', 18)}<div><b>Audit trail integrity check failed</b> at entry ${integrity.brokenAt + 1} (${fmtDT(integrity.at)}). Report this to your security officer.</div></div>`);
  const t = h(`<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>User</th><th>Action</th><th>Detail</th></tr></thead><tbody>${
    activity.map(e => `<tr><td class="tnum small">${fmtDT(e.at)}</td><td>${esc(e.who)}</td><td><b>${esc(e.action)}</b> ${flagPill(e.flag)}</td><td class="small muted">${esc(e.detail)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No activity yet</td></tr>'
  }</tbody></table></div></div>`);
  const own = S.user.role === 'owner', scope = own ? 'every practice and pharmacy on the platform' : S.user.role === 'pharmacist' ? S.user.pharmacy : (S.user.practiceName || 'your practice');
  return wrap(pageHead('Compliance', S.user.role === 'pharmacist' ? 'Dispensing log' : 'Activity log', 'Sign-ins, record access, approvals and clinical actions for ' + esc(scope) + '. Latest ' + (own ? 150 : 60) + ' events.'), badge, t);
};

/* ======================= FRONT DESK / ADMIN ======================= */
const VISIT_TYPES = ['Video visit', 'In-person visit', 'Phone visit'];
const clinName = id => (S.meta.clinicians.find(c => c.id === id) || {}).name || 'Clinician';
/* board rows: from the earliest start to the latest finish of the doctors working that day (noon to 8 pm if nobody works) */
function daySlots(day, ids) {
  const dow = new Date(day).getDay(), hrs = (ids || Object.keys(S.sched || {})).map(id => ((S.sched || {})[id] || {}).hours).filter(Boolean).map(x => x[dow]).filter(x => x && x.on);
  const from = hrs.length ? Math.min(...hrs.map(x => x.from)) : 12 * 60, to = hrs.length ? Math.max(...hrs.map(x => x.to)) : 20 * 60;
  const out = []; for (let m = from; m + 30 <= to; m += 30) { const d = new Date(day); d.setHours(0, 0, 0, 0); d.setMinutes(m); out.push(d.getTime()); } return out;
}
async function bookDialog(pre = {}) {
  const [{ patients }, { booked }] = await Promise.all([api('/patients'), api('/availability')]);
  if (!patients.length) { toast('Register a patient first', true); return; }
  const d0 = pre.start ? new Date(pre.start) : (pre.day ? new Date(pre.day) : new Date());
  const body = h(`<div>
    <div class="field"><label for="bd_pt">Patient</label><div class="row" style="gap:8px"><select id="bd_pt" style="flex:1">${patients.map(p => `<option value="${p.id}" ${p.id === pre.patientId ? 'selected' : ''}>${esc(p.name)} · ${esc(p.mrn || '')} · ${esc(p.insurer || '')}</option>`).join('')}</select></div>
      <button type="button" class="linkbtn small" id="bd_new" style="margin-top:6px">New patient? Register them first</button></div>
    <div class="frow" style="margin-top:12px">
      <div class="field" style="margin:0"><label for="bd_cl">Clinician</label><select id="bd_cl">${S.meta.clinicians.map(c => `<option value="${c.id}" ${c.id === pre.clinicianId ? 'selected' : ''}>${esc(c.name)} · ${esc(c.specialty || '')}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label for="bd_type">Visit type</label><select id="bd_type">${VISIT_TYPES.map(t => `<option>${t}</option>`).join('')}</select></div></div>
    <div class="frow" style="margin-top:12px">
      <div class="field" style="margin:0"><label for="bd_day">Date</label><input id="bd_day" type="date" value="${isoDate(d0)}" min="${isoDate(new Date())}"></div>
      <div class="field" style="margin:0"><label for="bd_dur">Length</label><select id="bd_dur">${[15, 20, 30, 40].map(m => `<option value="${m}" ${m === 20 ? 'selected' : ''}>${m} min</option>`).join('')}</select></div></div>
    <div class="field"><label>Time</label><div class="slots" id="bd_slots" style="margin-top:4px"></div></div>
    <div class="field"><label for="bd_reason">Reason for visit</label><input id="bd_reason" type="text" placeholder="e.g. Follow-up on blood pressure" value="${esc(pre.reason || '')}"></div>
    <div class="field"><label for="bd_note">Note to clinician (optional)</label><input id="bd_note" type="text" placeholder="e.g. Prefers afternoons; called from work"></div>
    <div id="bd_err"></div></div>`);
  let chosen = pre.start || null;
  const drawSlots = () => {
    const box = body.querySelector('#bd_slots'); box.innerHTML = '';
    const cid = body.querySelector('#bd_cl').value, dv = body.querySelector('#bd_day').value;
    const slots = dv ? freeSlots(new Date(dv + 'T00:00:00'), booked, cid) : [];
    if (pre.start && sameDay(pre.start, dv + 'T00:00:00') && !slots.includes(pre.start) && cid === pre.clinicianId) slots.unshift(pre.start);
    if (!slots.includes(chosen)) chosen = null;
    slots.forEach(t => { const b = h(`<button type="button" class="slot ${t === chosen ? 'on' : ''}">${fmtTime(t)}</button>`); b.onclick = () => { chosen = t; $$('.slot', box).forEach(x => x.classList.remove('on')); b.classList.add('on'); }; box.append(b); });
    if (!slots.length) box.append(h(`<p class="muted small">No open times for ${esc(clinName(cid))} on this day.</p>`));
  };
  body.querySelector('#bd_cl').onchange = drawSlots; body.querySelector('#bd_day').onchange = drawSlots;
  body.querySelector('#bd_new').onclick = () => registerPatientDialog(p => bookDialog({ ...pre, patientId: p.id }));
  drawSlots();
  modal({ title: 'Book appointment', body, wide: true, actions: [{ label: 'Cancel' }, { label: 'Book and notify clinician', kind: 'btn-primary', icon: 'cal', onClick: async b => {
    const err = b.querySelector('#bd_err'); err.innerHTML = '';
    if (!chosen) { err.append(h('<div class="err">Choose a time.</div>')); return false; }
    try {
      const { appointment: a } = await api('/appointments', { body: { patientId: val(b, '#bd_pt'), clinicianId: val(b, '#bd_cl'), start: chosen, visitType: val(b, '#bd_type'), duration: val(b, '#bd_dur'), reason: val(b, '#bd_reason') || 'Consultation', category: 'Front desk', adminNote: val(b, '#bd_note') } });
      toast(`Booked ${a.patient.name} with ${a.clinician.name}, ${dayLabel(a.start)} ${fmtTime(a.start)}. Clinician notified.`);
      render();
    } catch (e) { err.append(h(`<div class="err">${esc(e.message)}</div>`)); return false; }
  } }] });
}

async function rescheduleDialog(a) {
  const { booked } = await api('/availability');
  const others = booked.filter(b => !(b.clinicianId === a.clinicianId && b.start === a.start));
  const body = h(`<div><p class="muted" style="margin-bottom:12px"><b style="color:var(--fg)">${esc(a.patient.name)}</b>, currently ${esc(dayLabel(a.start))} at ${fmtTime(a.start)} with ${esc(a.clinician.name)}.</p>
    <div class="frow"><div class="field" style="margin:0"><label for="rs_cl">Clinician</label><select id="rs_cl">${S.meta.clinicians.map(c => `<option value="${c.id}" ${c.id === a.clinicianId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="rs_day">Date</label><input id="rs_day" type="date" value="${isoDate(Math.max(a.start, Date.now()))}" min="${isoDate(new Date())}"></div></div>
    <div class="field"><label>New time</label><div class="slots" id="rs_slots"></div></div><div id="rs_err"></div></div>`);
  let chosen = null;
  const draw = () => {
    const box = body.querySelector('#rs_slots'); box.innerHTML = ''; chosen = null;
    const slots = freeSlots(new Date(val(body, '#rs_day') + 'T00:00:00'), others, val(body, '#rs_cl'));
    slots.forEach(t => { const b = h(`<button type="button" class="slot">${fmtTime(t)}</button>`); b.onclick = () => { chosen = t; $$('.slot', box).forEach(x => x.classList.remove('on')); b.classList.add('on'); }; box.append(b); });
    if (!slots.length) box.append(h('<p class="muted small">No open times on this day.</p>'));
  };
  body.querySelector('#rs_cl').onchange = draw; body.querySelector('#rs_day').onchange = draw; draw();
  modal({ title: 'Reschedule', body, wide: true, actions: [{ label: 'Keep current time' }, { label: 'Move appointment', kind: 'btn-primary', onClick: async b => {
    if (!chosen) { b.querySelector('#rs_err').innerHTML = '<div class="err">Choose a new time.</div>'; return false; }
    await api('/appointments/' + a.id + '/reschedule', { body: { start: chosen, clinicianId: val(b, '#rs_cl') } });
    toast('Appointment moved. Patient and clinician notified.'); render();
  } }] });
}

function registerPatientDialog(after) {
  const body = h(`<div>
    <div class="frow"><div class="field" style="margin:0"><label for="rp_name">Full name</label><input id="rp_name" type="text" autocomplete="off"></div>
    <div class="field" style="margin:0"><label for="rp_email">Email (portal sign-in)</label><input id="rp_email" type="email" autocomplete="off"></div></div>
    <div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="rp_dob">Date of birth</label><input id="rp_dob" type="date"></div>
    <div class="field" style="margin:0"><label for="rp_sex">Sex</label><select id="rp_sex"><option></option><option>Female</option><option>Male</option><option>Other</option></select></div>
    <div class="field" style="margin:0"><label for="rp_phone">Mobile</label><input id="rp_phone" type="tel" placeholder="(473) 000-0000"></div></div>
    <div class="field"><label for="rp_addr">Address</label><input id="rp_addr" type="text" placeholder="e.g. Grand Anse, St. George"></div>
    <div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="rp_ins">Insurance</label><select id="rp_ins">${S.meta.insurers.map(i => `<option>${esc(i)}</option>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="rp_pol">Policy number</label><input id="rp_pol" type="text"></div></div>
    ${S.user.role === 'admin' ? `<div class="field"><label for="rp_doc">Assigned doctor</label><select id="rp_doc">${S.meta.clinicians.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>` : ''}
    <p class="small muted" style="margin-top:10px">${ic('shield', 12)} The patient gets an email invitation with a one-time link to set their own password.</p><div id="rp_out"></div></div>`);
  let created = null;
  modal({ title: 'Register new patient', body, wide: true, actions: [{ label: 'Close', onClick: () => { if (created && after) setTimeout(() => after(created), 0); else render(); } }, { label: 'Register patient', kind: 'btn-primary', icon: 'plus', onClick: async b => {
    const out = b.querySelector('#rp_out'); out.innerHTML = '';
    if (created) return false;
    try {
      const r = await api('/patients', { body: { name: val(b, '#rp_name'), email: val(b, '#rp_email'), dob: val(b, '#rp_dob'), sex: val(b, '#rp_sex'), phone: val(b, '#rp_phone'), address: val(b, '#rp_addr'), insurer: val(b, '#rp_ins'), policyNo: val(b, '#rp_pol'), clinicianId: val(b, '#rp_doc') } });
      created = r.patient;
      out.append(inviteBox(r.patient.name + ' registered as ' + r.patient.mrn, r.patient.email, r.inviteLink, r.emailed));
      b.querySelectorAll('input,select').forEach(x => x.disabled = true);
      const foot = S.modal.querySelector('.dlg-foot'); foot.lastElementChild.remove();
      foot.firstElementChild.querySelector('span').textContent = after ? 'Continue to booking' : 'Done';
      foot.firstElementChild.className = 'btn btn-primary';
    } catch (e) { out.append(h(`<div class="err">${esc(e.message)}</div>`)); }
    return false;
  } }] });
}

function recordPayment(i) {
  const body = h(`<div><div class="kv"><span>${esc(i.number)} · ${esc(i.patientName)}</span><b class="tnum">${money(i.balance)}</b></div>
    <div class="field"><label for="rpm">Payment method</label><select id="rpm"><option>Cash</option><option>Card at desk</option><option>Bank transfer</option><option>Cheque</option></select></div></div>`);
  modal({ title: 'Record payment', body, actions: [{ label: 'Cancel' }, { label: 'Record ' + money(i.balance), kind: 'btn-primary', onClick: async b => {
    await api('/invoices/' + i.id + '/pay', { body: { method: val(b, '#rpm') } }); toast('Payment recorded'); render();
  } }] });
}

function adminApptActions(a, box, compact) {
  const sm = 'btn-ghost btn-sm';
  if (a.status === 'scheduled') box.append(btn('Check in', compact ? 'btn-primary btn-sm' : sm, async () => { await api('/appointments/' + a.id + '/checkin', { body: { consent: true } }); toast(a.patient.name + ' checked in. ' + a.clinician.name + ' notified.'); render(); }, 'check'));
  if (['scheduled', 'checked_in'].includes(a.status)) box.append(btn('Reschedule', sm, () => rescheduleDialog(a)));
  if (ACTIVE.includes(a.status) && a.status !== 'in_progress') box.append(btn('Cancel', sm, async () => {
    if (!await confirmDialog('Cancel this appointment?', `${a.patient.name}, ${dayLabel(a.start)} at ${fmtTime(a.start)} with ${a.clinician.name}.`, 'Cancel appointment', 'btn-danger')) return;
    await api('/appointments/' + a.id + '/cancel', { method: 'POST' }); toast('Appointment cancelled'); render();
  }));
}

AV.dashboard = async () => {
  const [A, R, Act, Av] = await Promise.all([api('/appointments'), api('/reports'), api('/activity'), api('/availability').catch(() => ({ booked: [] }))]);
  const today = A.appointments.filter(a => sameDay(a.start, Date.now()) && a.status !== 'cancelled').sort((a, b) => a.start - b.start);
  const upcoming = A.appointments.filter(a => a.start > Date.now() && ACTIVE.includes(a.status));
  const kpi = (l, n, s, icon, href) => h(`<a class="card kpi" href="${href}" style="text-decoration:none;color:inherit"><div class="l">${ic(icon, 15)}${esc(l)}</div><div class="n tnum">${n}</div><div class="s">${esc(s)}</div></a>`);
  const kp = h('<div class="kpis"></div>');
  kp.append(kpi("Today's appointments", today.length, S.meta.clinicians.length + ' clinicians on today', 'cal', '#/schedule'), kpi('Waiting to check in', today.filter(a => a.status === 'scheduled').length, today.filter(a => a.status === 'checked_in').length + ' checked in', 'check', '#/schedule'),
    kpi('Booked ahead', upcoming.length, 'Upcoming visits', 'clock', '#/schedule'), kpi('Patient balances', money(R.arPatient), (S.sum.openStatements || 0) + ' open · ' + (S.sum.claimsDenied || 0) + ' denied claims', 'card', '#/billing'));
  const quick = h('<div class="quick" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))"></div>');
  const qa = (label, icon, fn) => { const b = h(`<button class="qa"><span class="ico">${ic(icon)}</span>${esc(label)}</button>`); b.onclick = fn; return b; };
  quick.append(qa('Book appointment', 'cal', () => bookDialog()), qa('Register patient', 'user', () => registerPatientDialog()), qa('Open scheduling board', 'grid', () => go('schedule')), qa('Billing and claims', 'bars', () => go('billing')));
  const board = card("Today's patients", null, linkAct('Scheduling board', '#/schedule'));
  const l = h('<div class="list"></div>'); board.append(l);
  today.forEach(a => {
    const r = h(`<div class="li"><div class="tm tnum" style="width:70px;font-weight:650">${fmtTime(a.start)}</div><div class="main"><div class="t">${esc(a.patient.name)} ${statusPill(a.status)}</div><div class="sub">${esc(a.clinician.name)} · ${esc(a.visitType)} · ${esc(a.reason)}</div></div><div class="wrapflex acts"></div></div>`);
    adminApptActions(a, r.querySelector('.acts'), true);
    l.append(r);
  });
  if (!today.length) l.append(emptyState('No appointments today', 'Book one from the scheduling board.'));
  const prov = card('Clinicians today');
  const pl = h('<div class="list"></div>'); prov.append(pl);
  S.meta.clinicians.forEach(c => {
    const mine = today.filter(a => a.clinicianId === c.id), openN = freeSlots(new Date(), Av.booked, c.id).filter(t => sameDay(t, Date.now())).length, away = offOnDay(c.id, Date.now());
    const r = h(`<div class="li"><span class="avatar">${esc(initials(c.name))}</span><div class="main"><div class="t">${esc(c.name)}</div><div class="sub">${esc(c.specialty || '')} · ${mine.length} booked · ${away && away.allDay ? 'away today' + (away.reason ? ' (' + esc(away.reason) + ')' : '') : openN + ' open slots left'}</div></div></div>`);
    r.append(btn('Book', 'btn-ghost btn-sm', () => bookDialog({ clinicianId: c.id }), 'plus'));
    pl.append(r);
  });
  const act = card('Recent front-desk activity', null, linkAct('Activity log', '#/activity'));
  const al = h('<div class="list"></div>'); act.append(al);
  Act.activity.filter(e => /Booked|Rescheduled|Cancelled|Checked in|Registered|payment|claim/i.test(e.action)).slice(0, 6).forEach(e => al.append(h(`<div class="li"><div class="main"><div class="t" style="font-weight:600">${esc(e.action)}</div><div class="sub">${esc(e.who)}${e.detail ? ' · ' + esc(e.detail) : ''}</div></div><div class="end">${rel(e.at)}</div></div>`)));
  if (!al.children.length) al.append(emptyState('Nothing yet today'));
  const g = h('<div class="grid g-main"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(board); g.children[1].append(prov, act);
  return wrap(pageHead(longDate(Date.now()), greeting() + ', ' + firstName(S.user), 'Front desk overview for Telecare Grenada.', [btn('Book appointment', 'btn-primary', () => bookDialog(), 'plus')]), kp, quick, g);
};

AV.schedule = async param => {
  const day = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? new Date(param + 'T00:00:00') : startOfDay(new Date());
  const [{ appointments }] = await Promise.all([api('/appointments'), api('/availability').catch(() => ({}))]);
  const todays = appointments.filter(a => sameDay(a.start, day) && a.status !== 'cancelled');
  const shift = n => { const d = new Date(day); d.setDate(d.getDate() + n); go('schedule/' + isoDate(d)); };
  const nav = h('<div class="sched-nav"></div>');
  const prev = btn('', 'btn-ghost btn-sm', () => shift(-1), 'back'); prev.setAttribute('aria-label', 'Previous day');
  const next = btn('', 'btn-ghost btn-sm', () => shift(1), 'chev'); next.setAttribute('aria-label', 'Next day');
  const pick = h(`<input type="date" value="${isoDate(day)}" aria-label="Go to date" style="width:auto">`); pick.onchange = () => pick.value && go('schedule/' + pick.value);
  nav.append(prev, btn('Today', 'btn-ghost btn-sm', () => go('schedule/' + isoDate(new Date()))), next, pick);

  const cl = S.meta.clinicians;
  const grid = h(`<div class="board" style="--cols:${cl.length}"></div>`);
  grid.append(h('<div class="bh corner"></div>'));
  cl.forEach(c => { const away = offOnDay(c.id, day); grid.append(h(`<div class="bh"><span class="avatar">${esc(initials(c.name))}</span><div><b>${esc(c.name)}</b><div class="small muted">${todays.filter(a => a.clinicianId === c.id).length} booked${away && away.allDay ? ' · away' + (away.reason ? ': ' + esc(away.reason) : '') : ''}</div></div></div>`)); });
  const rows = daySlots(day, cl.map(c => c.id));
  todays.forEach(a => { if (!rows.some(t => Math.abs(t - a.start) < 30 * 6e4)) rows.push(a.start); });   // visits booked before hours changed still show
  rows.sort((x, y) => x - y).forEach(t => {
    grid.append(h(`<div class="bt tnum">${fmtTime(t)}</div>`));
    cl.forEach(c => {
      const a = todays.find(x => x.clinicianId === c.id && Math.abs(x.start - t) < 30 * 6e4);
      if (a) {
        const cell = h(`<div class="bc appt ${a.status}"><div class="bn">${esc(a.patient.name)}</div><div class="bs">${fmtTime(a.start)} · ${esc(a.visitType.replace(' visit', ''))} · ${esc(a.reason)}</div><div class="row" style="gap:6px;margin-top:4px">${statusPill(a.status)}</div><div class="wrapflex acts" style="margin-top:6px"></div></div>`);
        adminApptActions(a, cell.querySelector('.acts'));
        grid.append(cell);
      } else if (docAway(c.id, t)) {
        const why = docAway(c.id, t), o = why === 'away' && offAt(c.id, t);
        grid.append(h(`<div class="bc away" title="${esc(c.name)}: ${AWAY_LABEL[why]}${o && o.reason ? ' (' + esc(o.reason) + ')' : ''}">${AWAY_LABEL[why]}</div>`));
      } else if (t > Date.now() + 10 * 6e4) {
        const b = h(`<button class="bc open" aria-label="Book ${fmtTime(t)} with ${esc(c.name)}">${ic('plus', 14)} Book</button>`);
        b.onclick = () => bookDialog({ clinicianId: c.id, start: t });
        grid.append(b);
      } else grid.append(h('<div class="bc past"></div>'));
    });
  });
  const legend = h(`<div class="wrapflex small muted" style="margin:0 0 12px">${['scheduled', 'checked_in', 'in_progress', 'done'].map(s => `<span class="row" style="gap:6px"><i class="sw ${s}"></i>${ST[s][0]}</span>`).join('')}<span class="row" style="gap:6px"><i class="sw away"></i>Not working</span><span>· Click an open slot to book. Doctors set their own hours and time off.</span></div>`);
  return wrap(pageHead('Scheduling board', longDate(day), todays.length + ' appointment' + (todays.length === 1 ? '' : 's') + ' across ' + cl.length + ' clinicians', [nav, btn('Book appointment', 'btn-primary', () => bookDialog({ day }), 'plus')]),
    legend, (() => { const w = h('<div class="card board-wrap"></div>'); w.append(grid); return w; })());
};

AV.patients = async () => {
  const { patients } = await api('/patients');
  const search = h(`<input type="search" placeholder="Search name, MRN or phone" aria-label="Search patients" style="max-width:300px">`);
  const tb = h(`<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Patient</th><th>Date of birth</th><th>Phone</th><th>Insurance</th><th>Next visit</th><th class="num">Balance</th><th></th></tr></thead><tbody></tbody></table></div></div>`);
  const body = tb.querySelector('tbody');
  const draw = q => {
    body.innerHTML = '';
    patients.filter(p => !q || (p.name + ' ' + (p.mrn || '') + ' ' + (p.phone || '')).toLowerCase().includes(q.toLowerCase())).forEach(p => {
      const r = h(`<tr class="click"><td><div class="row"><span class="avatar">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><div class="small faint">${esc(p.mrn || '')}</div></div></div></td><td class="tnum">${p.dob ? fmtDate(p.dob) : '-'}</td><td class="tnum">${esc(p.phone || '-')}</td><td>${esc(p.insurer || '')}</td>
        <td class="small">${p.nextVisit ? esc(dayLabel(p.nextVisit)) + ', ' + fmtTime(p.nextVisit) : '<span class="faint">None booked</span>'}</td><td class="num">${p.balance ? money(p.balance) : '<span class="faint">-</span>'}</td><td class="num"></td></tr>`);
      r.lastElementChild.append(btn('Book', 'btn-ghost btn-sm', () => bookDialog({ patientId: p.id }), 'cal'));
      r.onclick = () => go('patient/' + p.id);
      body.append(r);
    });
    if (!body.children.length) body.append(h('<tr><td colspan="7" class="muted">No patients match that search.</td></tr>'));
  };
  search.oninput = () => draw(search.value.trim()); draw('');
  return wrap(pageHead('Registration', 'Patients', patients.length + ' registered patients.', [search, btn('Register patient', 'btn-primary', () => registerPatientDialog(), 'plus')]), tb);
};

AV.patient = async pid => {
  const [{ patient: p }, { appointments }, { invoices }, { documents }] = await Promise.all([api('/patients/' + pid), api('/appointments'), api('/invoices'), api('/patients/' + pid + '/documents')]);
  const appts = appointments.filter(a => a.patientId === pid).sort((a, b) => b.start - a.start);
  const inv = invoices.filter(i => i.patientId === pid);
  const banner = h(`<div class="card banner"><span class="avatar lg">${esc(initials(p.name))}</span><div style="flex:1;min-width:220px"><h2>${esc(p.name)}</h2>
    <div class="facts"><span><b>${esc(p.mrn || '-')}</b> MRN</span><span><b>${p.dob ? fmtDate(p.dob) : '-'}</b> ${p.dob ? '(' + esc(ageSex(p)) + ')' : ''}</span><span><b>${esc(p.insurer || '-')}</b></span><span><b>${esc(p.phone || '-')}</b></span></div></div><div class="actions row"></div></div>`);
  banner.querySelector('.actions').append(btn('Book appointment', 'btn-primary btn-sm', () => bookDialog({ patientId: p.id }), 'cal'));
  const f = h(`<form class="card card-pad"><h3 style="margin-bottom:12px">Registration details</h3>
    <div class="frow"><div class="field" style="margin:0"><label for="ap_name">Full name</label><input id="ap_name" value="${esc(p.name)}"></div><div class="field" style="margin:0"><label for="ap_dob">Date of birth</label><input id="ap_dob" type="date" value="${esc(p.dob || '')}"></div>
    <div class="field" style="margin:0"><label for="ap_phone">Mobile</label><input id="ap_phone" type="tel" value="${esc(p.phone || '')}"></div></div>
    <div class="field"><label for="ap_addr">Address</label><input id="ap_addr" value="${esc(p.address || '')}"></div>
    <div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="ap_ins">Insurance</label><select id="ap_ins">${S.meta.insurers.map(i => `<option ${i === p.insurer ? 'selected' : ''}>${esc(i)}</option>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="ap_pol">Policy number</label><input id="ap_pol" value="${esc(p.policyNo || '')}"></div><div class="field" style="margin:0"><label>Portal email</label><input value="${esc(p.email)}" disabled></div></div>
    <div style="margin-top:14px"><button class="btn btn-primary" type="submit">Save details</button> <span class="small muted" style="margin-left:8px">Clinical records are only visible to clinicians.</span></div></form>`);
  f.onsubmit = async e => { e.preventDefault(); try { await api('/patients/' + pid, { method: 'PATCH', body: { name: val(f, '#ap_name'), dob: val(f, '#ap_dob'), phone: val(f, '#ap_phone'), address: val(f, '#ap_addr'), insurer: val(f, '#ap_ins'), policyNo: val(f, '#ap_pol') } }); toast('Details saved'); render(); } catch (err) { toast(err.message, true); } };
  const ap = card('Appointments');
  const al = h('<div class="list"></div>'); ap.append(al);
  appts.forEach(a => { const r = h(`<div class="li"><div class="main"><div class="t">${esc(fmtDT(a.start))} ${statusPill(a.status)}</div><div class="sub">${esc(a.clinician.name)} · ${esc(a.visitType)} · ${esc(a.reason)}${a.bookedByName ? ' · booked by ' + esc(a.bookedByName) : ''}</div></div><div class="wrapflex acts"></div></div>`); adminApptActions(a, r.querySelector('.acts')); al.append(r); });
  if (!appts.length) al.append(emptyState('No appointments yet'));
  return wrap(h(`<a class="linkbtn" href="#/patients" style="display:inline-flex;align-items:center;gap:4px;margin-bottom:12px">${ic('back', 15)} Patients</a>`), banner, h('<div style="height:16px"></div>'),
    (() => { const g = h('<div class="grid g2"></div>'); g.append(f, ap); return g; })(), h('<div style="height:16px"></div>'), docsCard('Insurance and ID documents', documents, { empty: 'No insurance card or ID uploaded yet. The patient can upload them from their portal.' }), h('<div style="height:16px"></div>'), card('Statements', invoiceTable(inv, false)));
};

AV.billing = p => CV.billing(p);
AV.activity = () => CV.activity();
/* ======================= SHARED: prescription + access badges ======================= */
function rxStatusPill(r) {
  if (r.status === 'dispensed') return `<span class="pill good" title="Dispensed ${r.dispensedAt ? fmtDT(r.dispensedAt) : ''}">${ic('check', 12)} Dispensed · ${esc(r.dispensedPharmacy || '')}</span>`;
  if (r.status === 'cancelled') return `<span class="pill neutral">Cancelled</span>`;
  const out = (r.unavailableAt || []).length;
  return `<span class="pill warn">${ic('send', 12)} At pharmacies${out ? ' · out of stock at ' + out : ''}</span>`;
}
function accessPill(access, primaryName) {
  if (access === 'primary') return '<span class="pill accent">Primary</span>';
  if (access === 'referral') return `<span class="pill info" title="Primary: ${esc(primaryName || '')}">Referred</span>`;
  if (access === 'emergency') return '<span class="pill crit">Emergency</span>';
  if (access === 'share') return '<span class="pill neutral">Shared (read-only)</span>';
  if (access === 'patient') return '<span class="pill info">Chosen by patient</span>';
  return '<span class="pill neutral">-</span>';
}

/* ======================= CARE TEAM, REFERRALS, EMERGENCY ACCESS ======================= */
function careTeamPanel(p, C) {
  const wrapEl = h('<div class="grid g2"></div>');
  const team = card('Care team', h('<div class="list"></div>'));
  team.querySelector('.card-head').append(h('<span class="small muted">Only these doctors can open this chart</span>'));
  C.careTeam.forEach(c => team.querySelector('.list').append(h(`<div class="li"><span class="avatar">${esc(initials(c.name))}</span><div class="main"><div class="t">${esc(c.name)} ${c.id === p.primaryClinicianId ? '<span class="pill accent">Primary</span>' : ''}</div><div class="sub">${esc(c.specialty || '')} · ${esc(c.practiceName || '')}</div></div></div>`)));
  const ref = card(C.readOnly ? 'Read-only access' : 'Refer or share this file');
  const choices = (S.meta.directory || []).filter(d => !C.careTeam.some(c => c.id === d.id));
  const f = h(`<form class="card-body"><div class="seg" style="margin:0 0 12px"><button type="button" data-m="referral" class="on">Refer (shared care)</button><button type="button" data-m="share">Share file (read-only)</button></div>
    <p class="small muted" id="rf_help" style="margin-bottom:10px">The doctor you refer to can open this chart, message the patient and prescribe. Their front desk can schedule. You can end the referral at any time.</p>
    <div class="field" id="rf_daysF" hidden><label for="rf_days">Access lasts</label><select id="rf_days"><option value="7">7 days</option><option value="14">14 days</option><option value="30" selected>30 days</option><option value="90">90 days</option></select></div>
    <div class="field"><label for="rf_to">Doctor</label><select id="rf_to">${choices.map(d => `<option value="${d.id}">${esc(d.name)} · ${esc(d.specialty || '')} · ${esc(d.practiceName || '')}</option>`).join('') || '<option value="">No other doctors available</option>'}</select></div>
    <div class="field"><label for="rf_why">Reason</label><textarea id="rf_why" rows="3" placeholder="e.g. Review of diabetes control and cholesterol"></textarea></div>
    <button class="btn btn-primary" type="submit" style="margin-top:12px" ${choices.length ? '' : 'disabled'}>${ic('send', 15)}<span id="rf_go">Send referral</span></button></form>`);
  let mode = 'referral';
  f.querySelectorAll('.seg button').forEach(b => b.onclick = () => { mode = b.dataset.m; f.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b));
    f.querySelector('#rf_help').textContent = mode === 'share' ? 'The doctor can read this patient file (history, visits, results, medicines and documents) to advise you, but cannot change it or prescribe. Access ends automatically.' : 'The doctor you refer to can open this chart, message the patient and prescribe. Their front desk can schedule. You can end the referral at any time.';
    f.querySelector('#rf_daysF').hidden = mode !== 'share'; f.querySelector('#rf_go').textContent = mode === 'share' ? 'Share patient file' : 'Send referral'; });
  f.onsubmit = async e => { e.preventDefault(); try { await api('/patients/' + p.id + '/referrals', { body: { toId: val(f, '#rf_to'), reason: val(f, '#rf_why'), mode, days: val(f, '#rf_days') } }); toast(mode === 'share' ? 'Patient file shared (read-only). The doctor and the patient were notified.' : 'Referral sent. The doctor now has access.'); render(); } catch (x) { toast(x.message, true); } };
  if (C.readOnly) ref.append(h(`<div class="card-body"><p class="muted">This file was shared with you for a limited time so you can advise on care. You can read it, but you cannot change it, prescribe or message the patient.</p></div>`)); else ref.append(f);
  const hist = card('Access history for this chart', h('<div class="list"></div>'));
  hist.style.gridColumn = '1 / -1';
  (C.grants || []).forEach(g => {
    const live = g.active && (!g.expiresAt || g.expiresAt > Date.now());
    const r = h(`<div class="li"><span class="ico" style="${g.type === 'emergency' ? 'background:var(--crit-soft);color:var(--crit)' : ''}">${ic(g.type === 'emergency' ? 'alert' : 'send')}</span><div class="main"><div class="t">${g.type === 'emergency' ? 'Emergency access: ' : g.type === 'share' ? 'Read-only file share: ' : g.type === 'patient' ? 'Chosen by the patient: ' : 'Referral: '}${esc(g.clinicianName)} ${live ? '<span class="pill good">Active</span>' : '<span class="pill neutral">Ended</span>'}</div>
      <div class="sub">${g.fromName ? 'From ' + esc(g.fromName) + ' · ' : ''}${esc(g.reason)} · ${fmtDT(g.createdAt)}${g.expiresAt ? ' · expires ' + fmtDT(g.expiresAt) : ''}</div></div></div>`);
    if (live && [g.fromId, g.clinicianId, p.primaryClinicianId].includes(S.user.id)) r.append(btn('End', 'btn-ghost btn-sm', async () => {
      if (!await confirmDialog('End this access?', g.clinicianName + ' will no longer be able to open this chart.', 'End access', 'btn-danger')) return;
      await api('/referrals/' + g.id + '/end', { method: 'POST' }); toast('Access ended'); g.clinicianId === S.user.id ? go('patients') : render();
    }));
    hist.querySelector('.list').append(r);
  });
  if (!(C.grants || []).length) hist.querySelector('.list').append(emptyState('No referrals', 'This chart is visible to the primary doctor only.'));
  wrapEl.append(team, ref, hist);
  return wrapEl;
}
function emergencyDialog() {
  const body = h(`<div><div class="callout crit" style="margin-bottom:14px">${ic('alert', 18)}<div><b>Break-glass access.</b> Use only when you must treat a patient who is not on your care team. Access lasts 24 hours, is flagged in the audit log, the patient's own doctor is alerted, and the patient can see it.</div></div>
    <div class="frow"><div class="field" style="margin:0"><label for="eg_mrn">Patient MRN</label><input id="eg_mrn" placeholder="TG-10000" autocomplete="off"></div><div class="field" style="margin:0"><label for="eg_dob">Date of birth</label><input id="eg_dob" type="date"></div></div>
    <div class="field"><label for="eg_why">Clinical reason</label><textarea id="eg_why" rows="3" placeholder="Describe the emergency"></textarea></div><div id="eg_err"></div></div>`);
  modal({ title: 'Emergency access', body, actions: [{ label: 'Cancel' }, { label: 'Open chart', kind: 'btn-danger', icon: 'alert', onClick: async b => {
    try { const r = await api('/emergency-access', { body: { mrn: val(b, '#eg_mrn'), dob: val(b, '#eg_dob'), reason: val(b, '#eg_why') } }); toast(r.already ? 'This patient is already on your care team' : 'Emergency access granted for 24 hours. This has been logged.'); go('chart/' + r.patientId); }
    catch (x) { b.querySelector('#eg_err').innerHTML = `<div class="err">${esc(x.message)}</div>`; return false; }
  } }] });
}

/* ======================= SECURITY & PRIVACY (every role) ======================= */
async function securityPage() {
  const me = await api('/me');
  const u = me.user; S.user = Object.assign(S.user, u);
  const pw = card('Password');
  const pf = h(`<form class="card-body"><p class="small muted" style="margin-bottom:8px">${u.passwordChangedAt ? 'Last changed ' + fmtDate(u.passwordChangedAt) + '. ' : ''}Changing it signs you out on every other device.</p>
    <div class="field"><label for="sp_cur">Current password</label><input id="sp_cur" type="password" autocomplete="current-password"></div>
    <div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="sp_new">New password</label><input id="sp_new" type="password" autocomplete="new-password" placeholder="12+ characters, a letter and a number"></div><div class="field" style="margin:0"><label for="sp_new2">Repeat</label><input id="sp_new2" type="password" autocomplete="new-password"></div></div>
    <button class="btn btn-primary" type="submit" style="margin-top:14px">Change password</button></form>`);
  pf.onsubmit = async e => { e.preventDefault(); if (val(pf, '#sp_new') !== val(pf, '#sp_new2')) return toast('The new passwords do not match', true);
    try { await api('/password', { body: { current: $('#sp_cur', pf).value, next: $('#sp_new', pf).value } }); toast('Password changed. Other devices were signed out.'); pf.reset(); } catch (x) { toast(x.message, true); } };
  pw.append(pf);
  const mfa = card('Two-step verification');
  const mb = h('<div class="card-body"></div>'); mfa.append(mb);
  if (u.mfaEnabled) {
    mb.append(h(`<div class="callout good">${ic('shield', 18)}<div><b>On.</b> You enter a code from your authenticator app each time you sign in.</div></div>`));
    const off = h(`<form style="margin-top:12px" novalidate><div class="frow"><div class="field" style="margin:0"><label for="mo_pw">Password</label><input id="mo_pw" type="password"></div><div class="field" style="margin:0"><label for="mo_c">Current code</label><input id="mo_c" inputmode="numeric" maxlength="7"></div></div><button class="btn btn-danger-ghost btn-sm" type="submit" style="margin-top:10px">Turn off</button></form>`);
    off.onsubmit = async e => { e.preventDefault(); try { await api('/mfa/disable', { body: { password: $('#mo_pw', off).value, code: val(off, '#mo_c') } }); toast('Two-step verification turned off'); render(); } catch (x) { toast(x.message, true); } };
    mb.append(off);
  } else {
    mb.append(h(`<p class="muted">Add a second step to sign-in using an authenticator app on your phone. ${u.role === 'patient' ? 'Recommended.' : 'Strongly recommended for anyone who handles patient records.'}</p>`));
    mb.append(btn('Set up two-step verification', 'btn-primary', () => { mb.innerHTML = ''; mfaSetupInto(mb, () => render()); }, 'shield'));
  }
  const sess = card('This session', `<div class="kv"><span>Signed in</span><b>${fmtDT(me.session.startedAt)}</b></div><div class="kv"><span>Automatic sign-out</span><b>After ${Math.round(me.session.idleMs / 6e4)} minutes without activity</b></div><div class="kv"><span>Session ends at the latest</span><b>${fmtDT(me.session.expiresAt)}</b></div>
    <p class="small muted" style="margin-top:8px">Your sign-in is kept in a secure cookie that is cleared when you close the browser.</p>`);
  const kids = [pw, mfa, sess];
  if (u.role === 'patient') {
    const { entries } = await api('/me/access-log');
    const log = card('Who has accessed your record');
    log.querySelector('.card-head').append(btn('Download my record', 'btn-ghost btn-sm', async () => {
      const r = await fetch('/api/me/export', { credentials: 'same-origin', cache: 'no-store' }); if (!r.ok) return toast('Could not download', true);
      const blob = await r.blob(), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'telecare-health-record.json'; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }, 'doc'));
    log.append(h(`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Who</th><th>Where</th><th>What</th></tr></thead><tbody>${entries.map(e => `<tr><td class="small tnum">${fmtDT(e.at)}</td><td><b>${esc(e.who)}</b></td><td class="small">${esc(e.where)}</td><td>${esc(e.action)} ${e.flag === 'emergency' ? '<span class="pill crit">Emergency</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nobody else has accessed your record yet.</td></tr>'}</tbody></table></div>`));
    log.style.gridColumn = '1 / -1';
    if (typeof connectedSystemsCard === 'function') { const cs = await connectedSystemsCard(); cs.style.gridColumn = '1 / -1'; kids.push(cs); }
    kids.push(log);
  }
  const g = h('<div class="grid g2"></div>'); kids.forEach(k => g.append(k));
  return wrap(pageHead('Account', u.role === 'patient' ? 'Privacy & security' : 'Security', u.role === 'patient' ? 'Control your sign-in and see everyone who has opened your health record.' : 'Your sign-in protections. Every access to patient data is logged.'), g);
}
PV.security = securityPage; CV.security = securityPage; AV.security = securityPage;

/* ======================= PHARMACY NETWORK ======================= */
const RV = {};
RV.security = securityPage;
RV.activity = () => CV.activity();
RV.dashboard = async filter => {
  filter = filter || 'open';
  const { orders, pharmacy } = await api('/pharmacy/orders');
  const t0 = startOfDay(new Date()).getTime();
  const openItems = orders.flatMap(o => o.items).filter(i => i.status === 'sent').length;
  const mineToday = orders.flatMap(o => o.items).filter(i => i.status === 'dispensed' && i.dispensedPharmacy === pharmacy && i.dispensedAt >= t0).length;
  const kpi = (l, n, s, icon) => h(`<div class="card kpi"><div class="l">${ic(icon, 15)}${esc(l)}</div><div class="n tnum">${n}</div><div class="s">${esc(s)}</div></div>`);
  const kp = h('<div class="kpis"></div>');
  kp.append(kpi('Waiting to be filled', openItems, 'items across the network', 'pill'), kpi('New orders', orders.filter(o => o.status === 'open').length, 'nothing filled yet', 'send'),
    kpi('Partly filled', orders.filter(o => o.status === 'partial').length, 'another pharmacy filled some', 'grid'), kpi('Dispensed here today', mineToday, pharmacy, 'check'));
  const counts = { open: orders.filter(o => o.status === 'open' || o.status === 'partial').length, partial: orders.filter(o => o.status === 'partial').length, completed: orders.filter(o => o.status === 'completed').length, all: orders.length };
  const f = h(`<div class="filters">${[['open', 'To fill'], ['partial', 'Partly filled'], ['completed', 'Completed'], ['all', 'All']].map(([k, l]) => `<button class="${k === filter ? 'on' : ''}" data-f="${k}">${l} · ${counts[k]}</button>`).join('')}</div>`);
  f.querySelectorAll('button').forEach(b => b.onclick = () => go('dashboard/' + b.dataset.f));
  const search = h(`<input type="search" placeholder="Search patient, MRN or medicine" aria-label="Search prescriptions" style="max-width:320px">`);
  const list = h('<div class="stack"></div>');
  const shown = orders.filter(o => filter === 'all' || (filter === 'open' ? (o.status === 'open' || o.status === 'partial') : o.status === filter));
  const draw = q => {
    list.innerHTML = '';
    shown.filter(o => !q || (o.patient.name + ' ' + o.patient.mrn + ' ' + o.items.map(i => i.name).join(' ')).toLowerCase().includes(q.toLowerCase())).forEach(o => list.append(orderCard(o, pharmacy)));
    if (!list.children.length) list.append(card(null, emptyState(filter === 'open' ? 'All caught up' : 'Nothing here', filter === 'open' ? 'Every prescription in the network has been filled.' : 'No prescriptions match.')));
  };
  search.oninput = () => draw(search.value.trim()); draw('');
  return wrap(pageHead(pharmacy, 'Prescription queue', 'Every e-prescription from every doctor arrives here. Items another pharmacy has filled are checked off for everyone.', [search]), kp, f, list);
};
function orderCard(o, myPharmacy) {
  const c = h(`<div class="card rx-order ${o.status}"></div>`);
  const allergies = o.patient.allergies.length ? o.patient.allergies.map(a => `<span class="chip allergy">${ic('alert', 12)}${esc(a.name)}${a.reaction ? ' · ' + esc(a.reaction) : ''}</span>`).join('') : '<span class="pill good">No known allergies</span>';
  const statusTag = { open: '<span class="pill warn">New</span>', partial: `<span class="pill info">Partly filled · ${o.filled} of ${o.total}</span>`, completed: '<span class="pill good">Completed</span>' }[o.status];
  c.append(h(`<div class="card-head" style="align-items:flex-start;flex-wrap:wrap"><div style="min-width:0"><div class="row" style="gap:8px;flex-wrap:wrap"><h3 style="font-size:16.5px">${esc(o.patient.name)}</h3>${statusTag}</div>
    <div class="small muted">DOB ${o.patient.dob ? fmtDate(o.patient.dob) : '-'} · ${esc(o.patient.sex || '')} · MRN ${esc(o.patient.mrn || '')} · ${esc(o.patient.phone || '')}</div>
    <div class="small muted">${esc(o.prescriber.name)}${o.prescriber.credentials ? ', ' + esc(o.prescriber.credentials) : ''} · ${esc(o.prescriber.practiceName)} · ${rel(o.createdAt)}${o.preferredPharmacy ? ' · patient prefers <b>' + esc(o.preferredPharmacy) + '</b>' : ''}</div></div>
    <div class="wrapflex">${allergies}</div></div>`));
  const l = h('<div class="list" style="margin-top:8px"></div>'); c.append(l);
  o.items.forEach(i => {
    const row = h(`<div class="li rx-item ${i.status}"><span class="tick">${i.status === 'dispensed' ? ic('check', 15) : ''}</span><div class="main"><div class="t">${esc(i.name)}</div><div class="sub">${esc(i.directions)}${i.quantity ? ' · ' + esc(i.quantity) : ''}</div>
      ${i.status === 'dispensed' ? `<div class="small" style="color:var(--good);font-weight:600">Dispensed at ${esc(i.dispensedPharmacy)}${i.dispensedByName ? ' by ' + esc(i.dispensedByName) : ''} · ${fmtDT(i.dispensedAt)}</div>` : ''}
      ${i.status === 'cancelled' ? '<div class="small faint">Cancelled by the prescriber</div>' : ''}
      ${i.status === 'sent' && i.unavailableAt.length ? `<div class="small" style="color:var(--warn)">Out of stock at ${i.unavailableAt.map(esc).join(', ')}</div>` : ''}</div><div class="wrapflex acts"></div></div>`);
    const acts = row.querySelector('.acts');
    if (i.status === 'sent') {
      const outHere = i.unavailableAt.includes(myPharmacy);
      acts.append(btn(outHere ? 'Back in stock' : 'Out of stock here', 'btn-ghost btn-sm', async () => { await api('/pharmacy/items/' + i.id + '/unavailable', { method: 'POST' }); toast(outHere ? 'Marked in stock' : 'Other pharmacies can see you are out of stock'); render(); }));
      acts.append(btn('Dispense', 'btn-primary btn-sm', () => dispenseDialog(o, i), 'check'));
    }
    if (i.status === 'dispensed' && i.dispensedPharmacy === myPharmacy && Date.now() - i.dispensedAt < 30 * 6e4) acts.append(btn('Undo', 'btn-ghost btn-sm', () => undoDispense(i)));
    l.append(row);
  });
  return c;
}
function dispenseDialog(o, i) {
  const body = h(`<div>
    <div class="card-pad" style="background:var(--surface-2);border-radius:14px"><div class="t" style="font-weight:700;font-size:16px">${esc(i.name)}</div><div class="small muted">${esc(i.directions)}${i.quantity ? ' · ' + esc(i.quantity) : ''}</div>
    <div class="small muted" style="margin-top:6px">For <b style="color:var(--fg)">${esc(o.patient.name)}</b> · DOB ${o.patient.dob ? fmtDate(o.patient.dob) : '-'} · ${esc(o.prescriber.name)}</div></div>
    ${o.patient.allergies.length ? `<div class="callout crit" style="margin-top:12px">${ic('alert', 18)}<div><b>Allergies:</b> ${o.patient.allergies.map(a => esc(a.name) + (a.reaction ? ' (' + esc(a.reaction) + ')' : '')).join(', ')}. Check for interactions before dispensing.</div></div>` : ''}
    <div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="dp_q">Quantity dispensed</label><input id="dp_q" value="${esc(i.quantity || '')}"></div><div class="field" style="margin:0"><label for="dp_n">Note (optional)</label><input id="dp_n" placeholder="e.g. Generic substituted, counselled"></div></div>
    <label class="check" style="margin-top:14px"><input type="checkbox" id="dp_id"> I confirmed the patient's full name and date of birth.</label>
    <p class="small muted" style="margin-top:8px">Once dispensed, this item is checked off for every pharmacy so it cannot be filled twice.</p><div id="dp_err"></div></div>`);
  modal({ title: 'Dispense', body, wide: true, actions: [{ label: 'Cancel' }, { label: 'Confirm dispensed', kind: 'btn-primary', icon: 'check', onClick: async b => {
    if (!b.querySelector('#dp_id').checked) { b.querySelector('#dp_err').innerHTML = '<div class="err">Confirm the patient\'s identity first.</div>'; return false; }
    try { await api('/pharmacy/items/' + i.id + '/dispense', { body: { verifiedIdentity: true, quantity: val(b, '#dp_q'), note: val(b, '#dp_n') } }); toast(i.name + ' dispensed. Checked off for all pharmacies.'); render(); }
    catch (x) { b.querySelector('#dp_err').innerHTML = `<div class="err">${esc(x.message)}</div>`; if (x.status === 409) setTimeout(() => { closeModal(); render(); }, 1600); return false; }
  } }] });
}
function undoDispense(i) {
  const body = h(`<div><p class="muted">Only use this to correct a mistake. The item goes back to the network queue, and the correction is logged.</p><div class="field"><label for="ud_r">Reason</label><input id="ud_r" placeholder="e.g. Recorded on the wrong item"></div></div>`);
  modal({ title: 'Undo dispensing', body, actions: [{ label: 'Keep' }, { label: 'Undo', kind: 'btn-danger', onClick: async b => { await api('/pharmacy/items/' + i.id + '/undo', { body: { reason: val(b, '#ud_r') } }); toast('Correction recorded'); render(); } }] });
}

/* ======================= VIDEO VISIT (WebRTC) ======================= */
PV.call = aid => callPage(aid);
CV.call = aid => callPage(aid);
async function callPage(aid) {
  const { appointment: a } = await api('/appointments/' + aid);
  const isClin = S.user.role === 'clinician';
  if (isClin && ['scheduled', 'checked_in'].includes(a.status)) { api('/appointments/' + a.id, { method: 'PATCH', body: { status: 'in_progress' } }).catch(() => {}); }
  const other = isClin ? a.patient.name : a.clinician.name;
  const backTo = isClin ? 'encounter/' + a.id : 'visits';
  const head = pageHead('Secure video visit', other, esc(a.reason), [btn(isClin ? 'Back to visit note' : 'Back to my visits', 'btn-ghost', () => go(backTo), 'back')]);
  const grid = h(`<div class="callgrid"><div><div class="stage">
    <div class="status" id="cStatus"><i></i><span id="cStatusT">Starting camera…</span></div>
    <div class="ph" id="cPh"><div><div class="avatar">${esc(initials(other))}</div>Waiting for ${esc(other.split(' ')[0] === 'Dr.' ? other : other.split(' ')[0])} to join…</div></div>
    <video id="remoteVid" autoplay playsinline hidden></video><video id="selfVid" class="selfvid" autoplay playsinline muted></video></div>
    <div class="callctrl" id="cCtrl"></div></div>
    <div class="card callchat"><div class="card-head" style="padding-bottom:10px;border-bottom:1px solid var(--border)"><h3>Chat</h3></div><div class="log" id="cLog"></div>
    <form class="composer" id="cForm"><input type="text" id="cIn" placeholder="Type a message…" autocomplete="off" aria-label="Chat message"><button class="btn btn-primary btn-sm" type="submit">Send</button></form></div></div>`);
  const ctrl = grid.querySelector('#cCtrl');
  const live = S.call && S.call.id === a.id ? S.call : null, la = live && live.local && live.local.getAudioTracks()[0], lv = live && live.local && live.local.getVideoTracks()[0];
  const mic = btn(la && !la.enabled ? 'Unmute' : 'Mute', 'btn-ghost', () => { const t = S.call && S.call.local && S.call.local.getAudioTracks()[0]; if (t) { t.enabled = !t.enabled; mic.querySelector('span').textContent = t.enabled ? 'Mute' : 'Unmute'; } });
  const cam = btn(lv && !lv.enabled ? 'Camera on' : 'Camera off', 'btn-ghost', () => { const t = S.call && S.call.local && S.call.local.getVideoTracks()[0]; if (t) { t.enabled = !t.enabled; cam.querySelector('span').textContent = t.enabled ? 'Camera off' : 'Camera on'; const sv = $('#selfVid'); if (sv) sv.classList.toggle('off', !t.enabled); } else toast('No camera is connected to this visit', true); }, 'video');
  const end = btn('End visit', 'btn-danger', () => { wsSend({ type: 'hangup' }); cleanupCall(); go(backTo); });
  const help = btn('Video help', 'btn-ghost', () => openCallReport(), 'shield');
  const pip = pipSupported() ? btn('Float', 'btn-ghost', () => togglePip(), 'pip') : null;
  if (S.meta && S.meta.videoProvider === 'daily') ctrl.append(end, help); else ctrl.append(...[mic, cam, pip, end, help].filter(Boolean));
  grid.querySelector('#cForm').onsubmit = e => { e.preventDefault(); const i = grid.querySelector('#cIn'); const t = i.value.trim(); if (!t) return; addChat('You', t, true); wsSend({ type: 'chat', body: t }); i.value = ''; };
  const page = wrap(head, grid);
  const vp = S.meta && S.meta.videoProvider;
  S.onMount = () => {
    if (S.call && S.call.id === a.id && S.call.stageEl) return undockCall();   // coming back to a call that kept running
    const r = vp === 'daily' ? startDaily(a) : vp === 'livekit' ? startLiveKit(a) : startCall(a);
    if (S.call) { S.call.otherName = other; S.call.backTo = backTo; }
    return r;
  };
  S.lastActive = Date.now();
  try { const { messages } = await api('/appointments/' + aid + '/callmessages'); setTimeout(() => messages.forEach(m => addChat(m.fromName, m.body, m.fromId === S.user.id)), 0); } catch {}
  return page;
}
function addChat(name, body, mine) {
  const log = $('#cLog');
  if (!log) { if (!mine && S.call && S.call.dock) { const b = S.call.dock.querySelector('.cd-badge'); b.hidden = false; b.textContent = (Number(b.textContent) || 0) + 1; toast('New visit chat from ' + name); } return; }
  log.append(h(`<div class="bubble ${mine ? 'me' : 'them'}" style="max-width:88%;padding:8px 12px;font-size:13.5px">${mine ? '' : `<div class="small" style="font-weight:700;opacity:.75">${esc(name)}</div>`}${esc(body)}</div>`));
  log.scrollTop = log.scrollHeight;
}
function setCallStatus(t, live) { const e = $('#cStatusT'); if (e) e.textContent = t; const s = $('#cStatus'); if (s) s.classList.toggle('live', !!live); }
/* Attach a camera stream to a <video> element: waits until the page is on screen, then starts playback explicitly
   (some browsers ignore autoplay for streams attached before the element is in the document). */
async function attachStream(sel, stream, call) {
  for (let i = 0; i < 60; i++) {
    if (call && S.call !== call) return;
    const v = $(sel);
    if (v && v.isConnected) {
      v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.playsInline = true; v.autoplay = true;
      if (v.srcObject !== stream) v.srcObject = stream;
      if (!v._kick) { v._kick = true; ['loadedmetadata', 'canplay', 'resize'].forEach(ev => v.addEventListener(ev, () => { if (v.paused) v.play().catch(() => {}); })); }
      const self = sel === '#selfVid';
      v.muted = true;   // the picture is always muted, so it can always restart; sound plays from its own element below
      try { await v.play(); } catch {}
      paintToCanvas(v);
      if (!self) preparePip();
      if (!self && stream.getAudioTracks().length) {
        let au = document.getElementById('remoteAudW');
        if (!au) { au = document.createElement('audio'); au.id = 'remoteAudW'; au.autoplay = true; au.setAttribute('playsinline', ''); au.hidden = true; document.body.append(au); }
        if (au.srcObject !== stream) au.srcObject = stream;
        try { await au.play(); hideSoundBtn(); } catch { showSoundBtn(au); }
        preparePip();
      }
      return;
    }
    await new Promise(r => setTimeout(r, 100));
  }
}
/* Safari on some Macs plays a camera video but never draws it on screen (Firefox and Chrome do).
   On Safari, each video is copied frame by frame onto a canvas that sits in its place; the video itself stays invisible underneath. */
const IS_SAFARI = /^((?!chrome|chromium|crios|fxios|edg|android).)*safari/i.test(navigator.userAgent);
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);   // every iPhone browser uses Safari's engine
let PAINT_MODE = IS_SAFARI || IS_IOS;
try { const q = localStorage.getItem('tc_paint'); if (q === 'on') PAINT_MODE = true; if (q === 'off') PAINT_MODE = false; } catch {}
function paintToCanvas(v) {
  if (!PAINT_MODE || !v || v._paint) return;
  const c = document.createElement('canvas');
  c.className = v.className + ' vpaint'; c.dataset.for = v.id || ''; c.setAttribute('aria-hidden', 'true');
  v.after(c); v.classList.add('vsrc'); v._paint = c;
  const ctx = c.getContext('2d');
  const step = () => {
    if (!v.isConnected) { c.remove(); return; }
    c.hidden = v.hidden; c.classList.toggle('off', v.classList.contains('off'));
    if (!v.hidden && v.videoWidth) {
      if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
      try { ctx.drawImage(v, 0, 0, c.width, c.height); } catch {}
      if (v.paused) v.play().catch(() => {});
    }
    if (v.requestVideoFrameCallback && !v.paused) v.requestVideoFrameCallback(step); else requestAnimationFrame(step);
  };
  step();
}
function showSoundBtn(v) {
  const st = $('.stage'); if (!st || $('#soundBtn')) return;
  const b = h(`<button class="btn btn-primary btn-sm" id="soundBtn" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5">${ic('video', 15)}<span>Tap to turn on sound</span></button>`);
  b.onclick = e => { e.stopPropagation(); v.muted = false; v.play().catch(() => {}); b.remove(); };
  st.append(b);
}
function hideSoundBtn() { const b = $('#soundBtn'); if (b) b.remove(); }
function mediaError(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Camera and microphone are blocked. Tap the camera icon in the address bar (or your phone Settings for this browser), allow access, then reload.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera or microphone was found on this device.';
  if (n === 'NotReadableError' || n === 'AbortError') return 'Your camera is being used by another app (for example WhatsApp, Zoom or FaceTime). Close it and reload.';
  return 'Could not start your camera. Reload the page and try again.';
}
async function getMedia() {
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) throw Object.assign(new Error('unsupported'), { name: 'NotSupported' });
  try { return await md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) {
    if (e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError' || e.name === 'NotReadableError')) {
      try { return await md.getUserMedia({ video: true, audio: true }); } catch {}
      try { const a = await md.getUserMedia({ audio: true }); toast('No camera available, joining with sound only', true); return a; } catch {}
    }
    throw e;
  }
}
async function startCall(a) {
  cleanupCall();
  const call = S.call = { id: a.id, pc: null, local: null, timer: null, onSignal: null, remote: null };
  try { S.meta = await api('/meta', { bg: true }); } catch {}   // fresh relay credentials for this call
  try {
    call.local = await getMedia();
    if (S.call !== call) { call.local.getTracks().forEach(t => t.stop()); return; }
    await attachStream('#selfVid', call.local, call);
    setCallStatus('Waiting for the other person to join…');
    const vt = call.local.getVideoTracks()[0];
    if (vt) {   // Safari pauses a tab's camera when another tab or app takes it
      vt.onmute = () => { if (S.call === call) toast('Your camera was paused, probably because another tab or app started using it. Close the other one, then tap Video help and Restart my camera.', true); };
      vt.onended = () => { if (S.call === call) { setCallStatus('Your camera stopped'); toast('Your camera stopped. Tap Video help, then Restart my camera.', true); } };
    }
  } catch (e) {
    const msg = e && e.name === 'NotSupported' ? 'This browser cannot make video calls. Use Chrome, Safari or Edge.' : mediaError(e);
    setCallStatus('Camera not available'); toast(msg + ' Chat still works.', true);
    const ph = $('#cPh'); if (ph) { const p = ph.querySelector('p, .small'); if (p) p.textContent = msg; }
  }
  /* a fresh connection for every (re)negotiation, so a reload or rejoin on either side always reconnects */
  const newPc = () => {
    try { if (call.pc) call.pc.close(); } catch {}
    const pc = call.pc = new RTCPeerConnection({ iceServers: (S.meta && S.meta.iceServers) || [{ urls: 'stun:stun.l.google.com:19302' }] });
    call.remote = new MediaStream();
    if (call.local) call.local.getTracks().forEach(t => pc.addTrack(t, call.local));
    else { pc.addTransceiver('video', { direction: 'recvonly' }); pc.addTransceiver('audio', { direction: 'recvonly' }); }
    pc.onicecandidate = e => { if (e.candidate && call.pc === pc) wsSend({ type: 'ice', candidate: e.candidate }); };
    pc.onconnectionstatechange = () => {
      if (call.pc !== pc) return;
      if (pc.connectionState === 'connecting') setCallStatus('Connecting video…');
      if (pc.connectionState === 'failed') setCallStatus('Video could not connect on this network. Try Wi-Fi, or keep using the chat.');
    };
    pc.ontrack = e => {
      if (call.pc !== pc) return;
      const st = e.streams && e.streams[0];
      (st ? st.getTracks() : [e.track]).forEach(t => { if (!call.remote.getTracks().includes(t)) call.remote.addTrack(t); });
      const rv = $('#remoteVid'); if (!rv) return;
      rv.hidden = false; const ph = $('#cPh'); if (ph) ph.hidden = true;
      attachStream('#remoteVid', call.remote, call);
      setCallStatus('Live', true);
      if (!call.timer) { let s = 0; call.timer = setInterval(() => { s++; setCallStatus('Live · ' + String((s / 60) | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'), true); }, 1000); }
    };
    return pc;
  };
  newPc();
  let pending = [];
  call.onSignal = async m => {
    try {
      if (m.type === 'peer_joined') { call.others = (call.others || 0) + 1; const pc = newPc(); pending = []; const o = await pc.createOffer(); await pc.setLocalDescription(o); wsSend({ type: 'offer', sdp: o }); setCallStatus('Connecting to ' + m.name + '…'); }
      else if (m.type === 'offer') { const pc = newPc(); pending = []; await pc.setRemoteDescription(m.sdp); const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); wsSend({ type: 'answer', sdp: ans });
        for (const c of pending.splice(0)) { try { await pc.addIceCandidate(c); } catch {} } }
      else if (m.type === 'answer') { const pc = call.pc; if (pc.signalingState === 'have-local-offer') { await pc.setRemoteDescription(m.sdp); for (const c of pending.splice(0)) { try { await pc.addIceCandidate(c); } catch {} } } }
      else if (m.type === 'ice') { const pc = call.pc; if (!pc.remoteDescription) pending.push(m.candidate); else { try { await pc.addIceCandidate(m.candidate); } catch {} } }
      else if (m.type === 'joined') { call.joined = true; call.others = m.others; if (!m.others) setCallStatus('Waiting for the other person to join…'); }
      else if (m.type === 'join_denied') { call.joined = false; call.denied = m.reason; setCallStatus('Cannot join this call'); toast(m.reason, true); }
      else if (m.type === 'replaced') { call.joined = false; setCallStatus('This call is open in another window'); toast('You opened this call in another window or device, so this one was disconnected.', true); try { call.pc.close(); } catch {} }
      else if (m.type === 'chat') addChat(m.fromName, m.body, false);
      else if (m.type === 'peer_left' || m.type === 'hangup') { call.others = Math.max(0, (call.others || 1) - 1); setCallStatus(m.type === 'hangup' ? 'The other person ended the visit' : 'The other person left. Waiting for them to rejoin…'); const rv = $('#remoteVid'); if (rv) rv.hidden = true; const ph = $('#cPh'); if (ph) ph.hidden = false; hideSoundBtn(); if (call.timer) { clearInterval(call.timer); call.timer = null; } newPc(); }
    } catch (e) { console.warn('call signalling', e && e.message); }
  };
  if (S.ws && S.ws.readyState === 1) wsSend({ type: 'join', appointmentId: a.id });   // otherwise ws.onopen joins
}
/* LiveKit video: Telecare's own call screen; LiveKit's servers carry the audio and video (and relay it on strict networks) */
let lkLoading = null;
function loadLiveKit() {
  if (window.LivekitClient) return Promise.resolve(window.LivekitClient);
  return lkLoading || (lkLoading = new Promise((ok, fail) => {
    const sc = document.createElement('script'); sc.src = '/vendor/livekit-client.umd.js';
    sc.onload = () => ok(window.LivekitClient); sc.onerror = () => { lkLoading = null; fail(new Error('Could not load the video library. Check your connection and reload.')); };
    document.head.append(sc);
  }));
}
async function startLiveKit(a) {
  cleanupCall();
  const call = S.call = { id: a.id, lk: true, room: null, local: null, remote: null, state: 'starting', others: 0, onSignal: null };
  call.onSignal = m => {
    if (m.type === 'chat') addChat(m.fromName, m.body, false);
    else if (m.type === 'hangup') toast('The other person ended the visit');
    else if (m.type === 'join_denied') { call.denied = m.reason; toast(m.reason, true); }
    else if (m.type === 'replaced') toast('You opened this visit in another window, so this one was disconnected.', true);
  };
  if (S.ws && S.ws.readyState === 1) wsSend({ type: 'join', appointmentId: a.id });   // chat
  try {
    call.local = await getMedia();
    if (S.call !== call) { call.local.getTracks().forEach(t => t.stop()); return; }
    await attachStream('#selfVid', call.local, call);
    const vt = call.local.getVideoTracks()[0];
    if (vt) vt.onended = () => { if (S.call === call) { setCallStatus('Your camera stopped'); toast('Your camera stopped. Tap Video help, then Restart my camera.', true); } };
  } catch (e) {
    const msg = e && e.name === 'NotSupported' ? 'This browser cannot make video calls. Use Chrome, Safari or Edge.' : mediaError(e);
    toast(msg + ' You can still see and hear the other person, and chat works.', true); call.mediaError = msg;
  }
  setCallStatus('Connecting video…');
  let LK, info;
  try { [LK, info] = await Promise.all([loadLiveKit(), api('/appointments/' + a.id + '/video', { method: 'POST' })]); }
  catch (e) { call.state = 'error: ' + e.message; setCallStatus('Video could not start'); toast(e.message, true); return; }
  if (S.call !== call) return;
  const room = call.room = new LK.Room({ adaptiveStream: true, dynacast: true });
  const others = () => room.remoteParticipants.size;
  const showRemote = on => {
    const rv = $('#remoteVid'), ph = $('#cPh');
    if (rv) rv.hidden = !on; if (ph) ph.hidden = on;
    setCallStatus(on ? 'Connected' : 'Waiting for the other person to join…', on);
  };
  const addTrack = track => {
    if (S.call !== call || !track || !track.mediaStreamTrack) return;
    if (!call.remote) call.remote = new MediaStream();
    call.remote.getTracks().filter(t => t.kind === track.mediaStreamTrack.kind).forEach(t => call.remote.removeTrack(t));
    call.remote.addTrack(track.mediaStreamTrack);
    showRemote(true);
    /* LiveKit's own attach() handles Safari and iPhone playback rules; sound plays through its own hidden element */
    if (track.kind === 'video') { const rv = $('#remoteVid'); if (rv) { rv.muted = true; rv.setAttribute('playsinline', ''); track.attach(rv); rv.play().catch(() => {}); paintToCanvas(rv); preparePip(); } }
    else {
      const old = document.getElementById('remoteAud'); if (old) old.remove();
      const el = track.attach(); el.id = 'remoteAud'; el.hidden = true; document.body.append(el);
      el.play().then(hideSoundBtn).catch(() => showSoundBtn(el));
      preparePip();
    }
  };
  room.on(LK.RoomEvent.TrackSubscribed, track => addTrack(track));
  room.on(LK.RoomEvent.TrackUnsubscribed, track => { try { track.detach().forEach(el => { if (el.id === 'remoteAud') el.remove(); }); } catch {} if (call.remote && track.mediaStreamTrack) call.remote.removeTrack(track.mediaStreamTrack); });
  room.on(LK.RoomEvent.AudioPlaybackStatusChanged, () => { if (!room.canPlaybackAudio) { const el = $('#remoteAud'); if (el) showSoundBtn(el); } });
  room.on(LK.RoomEvent.ParticipantConnected, () => { call.others = others(); });
  room.on(LK.RoomEvent.ParticipantDisconnected, () => { call.others = others(); if (!call.others) { call.remote = null; showRemote(false); } });
  room.on(LK.RoomEvent.Reconnecting, () => { call.state = 'reconnecting'; setCallStatus('Reconnecting…'); });
  room.on(LK.RoomEvent.Reconnected, () => { call.state = 'connected'; showRemote(others() > 0); });
  room.on(LK.RoomEvent.Disconnected, () => { if (S.call === call) { call.state = 'disconnected'; setCallStatus('Video disconnected. Tap Video help, then Restart my camera.'); } });
  try {
    await room.connect(info.url, info.token);
    if (S.call !== call) { room.disconnect(); return; }
    call.state = 'connected'; call.others = others();
    if (call.local) for (const t of call.local.getTracks()) await room.localParticipant.publishTrack(t, { source: t.kind === 'video' ? LK.Track.Source.Camera : LK.Track.Source.Microphone });
    room.remoteParticipants.forEach(p => p.trackPublications.forEach(pub => { if (pub.track) addTrack(pub.track); }));
    if (!others()) showRemote(false);
  } catch (e) {
    call.state = 'error: ' + (e && e.message); setCallStatus('Video could not connect. Try Wi-Fi, or keep using the chat.');
  }
}
/* Daily video: its call window sits in the stage; Telecare keeps the chat, notes and controls around it */
async function startDaily(a) {
  cleanupCall();
  const call = S.call = { id: a.id, daily: true, frame: null };
  call.onSignal = m => {
    if (m.type === 'chat') addChat(m.fromName, m.body, false);
    else if (m.type === 'joined') { call.joined = true; call.others = m.others; }
    else if (m.type === 'peer_joined') { call.others = (call.others || 0) + 1; }
    else if (m.type === 'peer_left' || m.type === 'hangup') { call.others = Math.max(0, (call.others || 1) - 1); if (m.type === 'hangup') toast('The other person ended the visit'); }
    else if (m.type === 'join_denied') { call.denied = m.reason; toast(m.reason, true); }
    else if (m.type === 'replaced') toast('You opened this visit in another window, so chat moved there.', true);
  };
  if (S.ws && S.ws.readyState === 1) wsSend({ type: 'join', appointmentId: a.id });   // for the chat; ws.onopen rejoins after a drop
  setCallStatus('Opening secure video…');
  try {
    const { url, token } = await api('/appointments/' + a.id + '/video', { method: 'POST' });
    if (S.call !== call) return;
    const st = $('.stage'); if (!st) return;
    const f = document.createElement('iframe');
    f.src = url + '?t=' + encodeURIComponent(token);
    f.allow = 'camera; microphone; autoplay; fullscreen; display-capture';
    f.title = 'Video visit'; f.className = 'dailyframe';
    st.classList.add('daily'); st.replaceChildren(f);
    call.frame = f; call.joined = true;
  } catch (e) { setCallStatus('Video could not start'); const ph = $('#cPh'); if (ph) ph.lastElementChild.textContent = e.message; }
}
/* ---------- the floating call window: the live video keeps running while you use the rest of the app ---------- */
/* ---------- switching to another app on a phone ----------
   Phones pause a web page's camera and sound when another app is opened. Three things soften that:
   picture-in-picture keeps the other person's video and voice going over other apps; the other person is told
   you switched apps instead of seeing a frozen picture; and your camera and microphone restart by themselves when you come back. */
const pipVideo = () => document.getElementById('remoteVid');
function pipSupported() { const v = document.createElement('video'); return !!(document.pictureInPictureEnabled || v.webkitSupportsPresentationMode); }
/* Picture-in-picture has its own player: it carries the other person's picture AND voice (iPhone Safari only floats a
   video that plays with sound), it sits on the page body so it never moves, and it is already playing before you tap Float,
   because Safari only allows picture-in-picture straight from the tap. While it floats, the separate sound player is muted. */
const remoteSoundEls = () => [...document.querySelectorAll('#remoteAud, #remoteAudW')];
function remoteStream() {
  const rv = pipVideo(), vs = rv && rv.srcObject, tracks = [];
  if (vs) vs.getVideoTracks().forEach(t => tracks.push(t));
  remoteSoundEls().forEach(a => a.srcObject && a.srcObject.getAudioTracks().forEach(t => { if (!tracks.includes(t)) tracks.push(t); }));
  if (vs) vs.getAudioTracks().forEach(t => { if (!tracks.includes(t)) tracks.push(t); });
  return tracks.length ? tracks : null;
}
const pipActive = () => { const v = document.getElementById('pipVid'); return !!v && (document.pictureInPictureElement === v || v.webkitPresentationMode === 'picture-in-picture'); };
function pipSound(on) { const v = document.getElementById('pipVid'); if (!v) return; v.muted = !on; remoteSoundEls().forEach(a => { a.muted = on; if (!on && a.paused) a.play().catch(() => {}); }); }
function preparePip() {
  const tracks = remoteStream(); if (!tracks) return;
  let v = document.getElementById('pipVid');
  if (!v) {
    v = document.createElement('video'); v.id = 'pipVid'; v.className = 'pipvid'; v.muted = true; v.autoplay = true; v.playsInline = true;
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.setAttribute('autopictureinpicture', ''); v.setAttribute('aria-hidden', 'true');
    try { v.autoPictureInPicture = true; } catch {}
    const back = () => { if (!pipActive()) pipSound(false); }, fwd = () => { if (pipActive()) pipSound(true); };
    v.addEventListener('enterpictureinpicture', fwd); v.addEventListener('leavepictureinpicture', back); v.addEventListener('webkitpresentationmodechanged', () => (pipActive() ? fwd() : back()));
    document.body.append(v);
  }
  const cur = v.srcObject ? v.srcObject.getTracks() : [];
  if (cur.length !== tracks.length || tracks.some(t => !cur.includes(t))) v.srcObject = new MediaStream(tracks);
  if (v.paused) v.play().catch(() => {});
  try { navigator.mediaSession && navigator.mediaSession.setActionHandler('enterpictureinpicture', () => togglePip()); } catch {}   // Chrome's automatic picture-in-picture for calls
}
function togglePip() {   // not async: Safari only opens picture-in-picture directly inside the tap
  preparePip();
  const v = document.getElementById('pipVid');
  if (!v || !v.srcObject || !v.srcObject.getVideoTracks().length) return toast('Picture-in-picture starts once the other person\'s video is showing', true);
  const fail = e => { pipSound(false); toast('Picture-in-picture did not start (' + ((e && (e.name + ': ' + e.message)) || 'not supported') + '). Please send this message to support.', true); };
  try {
    if (pipActive()) { if (document.exitPictureInPicture && document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); else v.webkitSetPresentationMode('inline'); return; }
    pipSound(true); v.play().catch(() => {});
    if (v.webkitSupportsPresentationMode && v.webkitSupportsPresentationMode('picture-in-picture')) v.webkitSetPresentationMode('picture-in-picture');   // Safari, iPhone and iPad
    else if (v.requestPictureInPicture) v.requestPictureInPicture().catch(fail);
    else return fail();
    toast('You can switch apps now. The other person keeps playing in the small window.');
  } catch (e) { fail(e); }
}
function showPresence(m) {
  const away = m.state === 'away', name = (m.fromName || 'The other person').split(' ')[0] === 'Dr.' ? m.fromName : (m.fromName || 'The other person').split(' ')[0];
  const st = (S.call && S.call.stageEl) || $('.stage'); if (!st) return;
  let b = st.querySelector('.awaynote');
  if (away) { if (!b) { b = h('<div class="awaynote"></div>'); st.append(b); } b.textContent = name + ' switched to another app. Their video will continue when they come back.'; }
  else if (b) b.remove();
  if (S.call && S.call.dock) S.call.dock.querySelector('.cd-t').textContent = away ? name + ' is in another app' : (S.call.otherName ? 'Visit with ' + S.call.otherName : 'Video visit');
}
async function recoverLocalMedia() {
  const c = S.call; if (!c || !c.local || c.recovering) return;
  const vt = c.local.getVideoTracks()[0], at = c.local.getAudioTracks()[0];
  const bad = t => t && (t.readyState === 'ended' || t.muted);
  if (!bad(vt) && !bad(at)) return;
  c.recovering = true;
  try {
    const fresh = await getMedia(); if (S.call !== c) { fresh.getTracks().forEach(t => t.stop()); return; }
    for (const nt of fresh.getTracks()) {
      const old = c.local.getTracks().find(t => t.kind === nt.kind);
      nt.enabled = old ? old.enabled : true;
      if (c.room && window.LivekitClient) {   // LiveKit: swap the published track
        const pub = [...c.room.localParticipant.trackPublications.values()].find(p => p.kind === nt.kind);
        if (pub && pub.track && pub.track.replaceTrack) await pub.track.replaceTrack(nt);
        else await c.room.localParticipant.publishTrack(nt, { source: nt.kind === 'video' ? LivekitClient.Track.Source.Camera : LivekitClient.Track.Source.Microphone });
      } else if (c.pc) { const snd = c.pc.getSenders().find(x => x.track && x.track.kind === nt.kind); if (snd) await snd.replaceTrack(nt); }
      if (old) { c.local.removeTrack(old); old.stop(); }
      c.local.addTrack(nt);
    }
    const sv = $('#selfVid'); if (sv) { sv.srcObject = c.local; sv.play().catch(() => {}); }
  } catch (e) { toast('Your camera could not restart. Tap Video help, then Restart my camera.', true); }
  finally { c.recovering = false; }
}
document.addEventListener('visibilitychange', () => {
  if (!S.call) return;
  if (document.visibilityState === 'hidden') { wsSend({ type: 'presence', state: 'away' }); S.call.hiddenAt = Date.now(); return; }
  wsSend({ type: 'presence', state: 'back' });
  replayMedia(S.call.stageEl || $('.stage'));
  setTimeout(recoverLocalMedia, 1500);   // the phone usually hands the camera back by itself; if not, start it again
});
function replayMedia(el) {
  const list = [...(el ? el.querySelectorAll('video') : []), ...document.querySelectorAll('#remoteAud, #remoteAudW')];
  const pv = document.getElementById('pipVid'); if (pv) list.push(pv);
  list.forEach(v => { if (v.paused && (v.srcObject || v.src)) { if (v.tagName === 'VIDEO' && v.id !== 'pipVid') v.muted = true; v.play().catch(() => { if (v.tagName === 'AUDIO') showSoundBtn(v); }); } });
}
/* keep a live call moving: restart anything the browser paused (page changes, app switching, Safari power saving) */
function callWatchdog() {
  const c = S.call; if (!c || c.watch) return;
  c.watch = setInterval(() => { if (S.call !== c) return clearInterval(c.watch); if (document.visibilityState === 'visible') replayMedia(c.stageEl || $('.stage')); }, 1500);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.call) replayMedia(S.call.stageEl || $('.stage')); });
function dockCall() {
  const c = S.call; if (!c || c.dock) return;
  const st = c.stageEl && !c.stageEl.isConnected ? c.stageEl : $('.stage');
  if (!st) return;
  c.stageEl = st;
  const d = h(`<div class="calldock" role="region" aria-label="Video visit in progress">
    <div class="cd-head"><span class="cd-dot"></span><span class="cd-t">${esc(c.otherName ? 'Visit with ' + c.otherName : 'Video visit')}</span><span class="cd-badge" hidden></span></div>
    <div class="cd-stage" role="button" tabindex="0" aria-label="Return to the full video visit"></div><div class="cd-ctrl"></div></div>`);
  d.querySelector('.cd-stage').append(st);
  const cs = d.querySelector('.cd-stage'); cs.onclick = e => { if (!e.target.closest('#soundBtn')) go('call/' + c.id); };
  cs.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('call/' + c.id); } };
  const ctrl = d.querySelector('.cd-ctrl');
  const tr = k => S.call && S.call.local && S.call.local['get' + k + 'Tracks']()[0];
  const iconBtn = (icon, label, fn, cls = '') => { const b = h(`<button type="button" class="cd-btn ${cls}" aria-label="${label}" title="${label}">${ic(icon, 17)}</button>`); b.onclick = e => { e.stopPropagation(); fn(b); }; return b; };
  const a0 = tr('Audio'), v0 = tr('Video');
  const mic = iconBtn('mic', 'Mute', b => { const t = tr('Audio'); if (!t) return; t.enabled = !t.enabled; b.classList.toggle('off', !t.enabled); b.title = b.ariaLabel = t.enabled ? 'Mute' : 'Unmute'; });
  const cam = iconBtn('video', 'Camera off', b => { const t = tr('Video'); if (!t) return toast('No camera is connected to this visit', true); t.enabled = !t.enabled; b.classList.toggle('off', !t.enabled); b.title = b.ariaLabel = t.enabled ? 'Camera off' : 'Camera on'; const sv = $('#selfVid'); if (sv) sv.classList.toggle('off', !t.enabled); });
  if (a0 && !a0.enabled) mic.classList.add('off'); if (v0 && !v0.enabled) cam.classList.add('off');
  ctrl.append(iconBtn('expand', 'Back to the full visit', () => go('call/' + c.id)), ...(c.daily ? [] : [mic, cam]), ...(!c.daily && pipSupported() ? [iconBtn('pip', 'Float over other apps', () => togglePip())] : []),
    iconBtn('phoneoff', 'End visit', async () => { if (!await confirmDialog('End the video visit?', 'This hangs up for both of you.', 'End visit', 'btn-danger')) return; wsSend({ type: 'hangup' }); cleanupCall(); toast('Video visit ended'); }, 'end'));
  document.body.append(d); c.dock = d;
  makeDraggable(d);
  replayMedia(st); requestAnimationFrame(() => replayMedia(st)); callWatchdog();
}
/* drag the floating call window anywhere on screen (mouse, finger or arrow keys); it remembers where you left it */
function makeDraggable(d) {
  const KEY = 'tc_dock_pos';
  const place = (x, y) => {
    const w = d.offsetWidth, hgt = d.offsetHeight, m = 8;
    x = Math.min(Math.max(m, x), window.innerWidth - w - m); y = Math.min(Math.max(m, y), window.innerHeight - hgt - m);
    Object.assign(d.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' }); return { x, y };
  };
  try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p) requestAnimationFrame(() => place(p.x * window.innerWidth, p.y * window.innerHeight)); } catch {}
  const save = () => { const r = d.getBoundingClientRect(); try { localStorage.setItem(KEY, JSON.stringify({ x: r.left / window.innerWidth, y: r.top / window.innerHeight })); } catch {} };
  let start = null, moved = false;
  d.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.cd-btn')) return;
    const r = d.getBoundingClientRect(); start = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, id: e.pointerId }; moved = false;
  });
  window.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.px, dy = e.clientY - start.py;
    if (!moved && Math.hypot(dx, dy) < 6) return;          // small movements still count as a tap
    if (!moved) { moved = true; d.classList.add('dragging'); try { d.setPointerCapture(start.id); } catch {} }
    e.preventDefault(); place(start.x + dx, start.y + dy);
  }, { passive: false });
  const end = () => { if (!start) return; if (moved) { save(); setTimeout(() => d.classList.remove('dragging'), 0); } start = null; };
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  d.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);   // a drag is not a tap
  const head = d.querySelector('.cd-head'); head.tabIndex = 0; head.setAttribute('aria-label', 'Move the video window with the arrow keys');
  head.addEventListener('keydown', e => { const k = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key]; if (!k) return; e.preventDefault(); const r = d.getBoundingClientRect(); place(r.left + k[0], r.top + k[1]); save(); });
  const onResize = () => { if (!d.isConnected) return window.removeEventListener('resize', onResize); if (d.style.left) { const r = d.getBoundingClientRect(); place(r.left, r.top); } };
  window.addEventListener('resize', onResize);
}
function undockCall() {
  const c = S.call; if (!c) return;
  const ns = $('.stage');
  if (c.stageEl && ns && ns !== c.stageEl) ns.replaceWith(c.stageEl);
  if (c.dock) { c.dock.remove(); c.dock = null; }
  replayMedia(c.stageEl); requestAnimationFrame(() => replayMedia(c.stageEl)); callWatchdog();
  setCallStatus($('#remoteVid') && !$('#remoteVid').hidden ? 'Connected' : 'Waiting for the other person to join…', $('#remoteVid') && !$('#remoteVid').hidden);
}
function cleanupCall() {
  const c = S.call; if (!c) return;
  S.call = null;
  if (c.dock) { c.dock.remove(); c.dock = null; }
  if (c.watch) clearInterval(c.watch);
  try { if (document.pictureInPictureElement) document.exitPictureInPicture(); } catch {}
  const pv = document.getElementById('pipVid'); if (pv) { try { if (pv.webkitPresentationMode === 'picture-in-picture') pv.webkitSetPresentationMode('inline'); pv.srcObject = null; } catch {} pv.remove(); }
  document.querySelectorAll('#remoteAud, #remoteAudW').forEach(x => { try { x.srcObject = null; } catch {} x.remove(); });
  hideSoundBtn();
  c.stageEl = null;
  if (c.frame) { try { c.frame.src = 'about:blank'; c.frame.remove(); } catch {} }
  if (c.room) { try { c.room.disconnect(); } catch {} }
  wsSend({ type: 'leave' });
  if (c.timer) clearInterval(c.timer);
  try { if (c.pc) c.pc.close(); } catch {}
  if (c.local) c.local.getTracks().forEach(t => t.stop());
}
