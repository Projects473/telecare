"use strict";
/* Telecare Grenada — single-page app (auth, patient portal, clinician console, WebRTC video). */

/* ---------- tiny helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const initials = n => (n || '?').split(' ').map(x => x[0]).slice(0, 2).join('');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    credentials: 'same-origin',
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
  return data;
}
function toast(msg, kind) {
  const t = el('div', 'toast', esc(msg));
  if (kind === 'bad') { t.style.background = 'var(--crit)'; t.style.color = '#fff'; }
  $('#toasts').append(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 2800);
}
const ICONS = {
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
};

const S = { user: null, ws: null, appts: [], booking: null, call: null };

/* ---------- theme ---------- */
let theme = (() => { try { return localStorage.getItem('tc_theme'); } catch { return null; } })();
if (theme) document.documentElement.setAttribute('data-theme', theme);
function wireTheme() {
  $('#themeBtn').onclick = () => {
    const sysDark = matchMedia('(prefers-color-scheme:dark)').matches;
    theme = theme ? (theme === 'dark' ? 'light' : 'dark') : (sysDark ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('tc_theme', theme); } catch {}
  };
}

/* ================= BOOT ================= */
boot();
async function boot() {
  try { const { user } = await api('/me'); S.user = user; showApp(); }
  catch { showAuth(); }
}

/* ================= AUTH ================= */
function showAuth() {
  $('#topbar').hidden = true;
  if (S.ws) { try { S.ws.close(); } catch {} S.ws = null; }
  const app = $('#app'); app.innerHTML = '';
  let mode = 'login', role = 'patient';
  const wrap = el('div', 'auth-wrap');
  const card = el('div', 'card auth-card');
  wrap.append(card); app.append(wrap);

  function render() {
    card.innerHTML = '';
    const logo = el('div', '', '<div class="logo" style="width:40px;height:40px;border-radius:12px"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:24px;height:24px"><path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/><path d="M8.5 12h2l1-2 1.5 3 1-1.5h1.5"/></svg></div>');
    logo.style.marginBottom = '14px';
    card.append(logo);
    card.append(el('h1', '', mode === 'login' ? 'Welcome back' : 'Create your account'));
    card.append(el('p', 'muted', 'Telecare Grenada — secure telemedicine.'));

    const tabs = el('div', 'tabs');
    const tl = el('button', '', 'Sign in'); tl.setAttribute('aria-pressed', mode === 'login');
    const tr = el('button', '', 'Register'); tr.setAttribute('aria-pressed', mode === 'register');
    tl.onclick = () => { mode = 'login'; render(); };
    tr.onclick = () => { mode = 'register'; render(); };
    tabs.append(tl, tr); card.append(tabs);

    const form = el('form');
    if (mode === 'register') {
      const rseg = el('div', 'seg2');
      const rp = el('button', '', "I'm a patient"); rp.type = 'button'; rp.setAttribute('aria-pressed', role === 'patient');
      const rc = el('button', '', "I'm a clinician"); rc.type = 'button'; rc.setAttribute('aria-pressed', role === 'clinician');
      rp.onclick = () => { role = 'patient'; rp.setAttribute('aria-pressed', 'true'); rc.setAttribute('aria-pressed', 'false'); };
      rc.onclick = () => { role = 'clinician'; rc.setAttribute('aria-pressed', 'true'); rp.setAttribute('aria-pressed', 'false'); };
      rseg.append(rp, rc);
      const f0 = el('div', 'field', '<label for="f_name">Full name</label>'); f0.append(rseg);
      const nameWrap = el('div', 'field', '<label for="f_name">Full name</label>');
      const nameI = el('input'); nameI.type = 'text'; nameI.id = 'f_name'; nameI.placeholder = 'e.g. Jamila Charles'; nameI.required = true;
      nameWrap.append(nameI);
      card.append(form);
      form.append(rseg, nameWrap);
    } else { card.append(form); }

    const emailWrap = el('div', 'field', '<label for="f_email">Email</label>');
    const emailI = el('input'); emailI.type = 'email'; emailI.id = 'f_email'; emailI.placeholder = 'you@example.com'; emailI.required = true; emailI.autocomplete = 'email';
    emailWrap.append(emailI);
    const passWrap = el('div', 'field', '<label for="f_pass">Password</label>');
    const passI = el('input'); passI.type = 'password'; passI.id = 'f_pass'; passI.placeholder = mode === 'login' ? 'Your password' : 'At least 6 characters'; passI.required = true;
    passWrap.append(passI);
    form.append(emailWrap, passWrap);

    const errBox = el('div'); form.append(errBox);
    const submit = el('button', 'btn btn-primary full', mode === 'login' ? 'Sign in' : 'Create account');
    submit.type = 'submit'; submit.style.marginTop = '16px'; form.append(submit);

    form.onsubmit = async (e) => {
      e.preventDefault(); errBox.innerHTML = ''; submit.disabled = true;
      submit.textContent = 'Please wait…';
      try {
        if (mode === 'login') {
          const { user } = await api('/login', { method: 'POST', body: { email: emailI.value, password: passI.value } });
          S.user = user;
        } else {
          const name = $('#f_name') ? $('#f_name').value : '';
          const { user } = await api('/register', { method: 'POST', body: { email: emailI.value, password: passI.value, name, role } });
          S.user = user;
        }
        showApp();
      } catch (err) {
        errBox.append(el('div', 'err', esc(err.message)));
        submit.disabled = false; submit.textContent = mode === 'login' ? 'Sign in' : 'Create account';
      }
    };

    if (mode === 'login') {
      card.append(el('div', 'demo-hint',
        'Demo logins (password <code>demo1234</code>):<br>Clinician <code>dr.shah@telecare.gd</code><br>Patient <code>marcus@demo.gd</code> or <code>jamila@demo.gd</code>'));
    }
  }
  render();
  wireTheme();
}

/* ================= APP SHELL ================= */
function showApp() {
  $('#topbar').hidden = false;
  $('#roleSub').textContent = S.user.role === 'clinician' ? 'Clinician console' : 'Patient portal';
  $('#whoChip').innerHTML = '<span class="av">' + initials(S.user.name) + '</span><span>' + esc(S.user.name) + '</span>';
  wireTheme();
  $('#logoutBtn').onclick = async () => { try { await api('/logout', { method: 'POST' }); } catch {} S.user = null; location.reload(); };
  connectWS();
  S.user.role === 'clinician' ? renderClinician() : renderPatient();
}

/* ---------- WebSocket (live updates + signaling) ---------- */
function connectWS() {
  if (S.ws) { try { S.ws.close(); } catch {} }
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(proto + '://' + location.host + '/ws');
  S.ws = ws;
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'queue_update' && S.user.role === 'clinician' && !S.call) renderClinician();
    if (m.type === 'appt_update' && S.user.role === 'patient' && !S.call) refreshPatient();
    if (S.call && S.call.onSignal) S.call.onSignal(m);
  };
  ws.onclose = () => { if (S.user) setTimeout(connectWS, 2500); };
}

/* ================= PATIENT PORTAL ================= */
async function refreshPatient() { try { const { appointments } = await api('/appointments'); S.appts = appointments; if (!S.booking && !S.call) renderPatient(); } catch {} }

async function renderPatient() {
  const app = $('#app');
  if (S.booking) return renderBooking();
  app.innerHTML = '';
  const v = el('div', 'view'); app.append(v);
  v.append(wrapPad(patientHeader()));
}
function wrapPad(node) { const w = el('div', 'wrap'); w.append(node); return w; }

function patientHeader() {
  const w = el('div');
  const head = el('div', 'pagehead');
  head.innerHTML = '<div><span class="eyebrow">Patient portal</span><h1>Hello, ' + esc(S.user.name.split(' ')[0]) + '</h1><p class="muted" style="font-size:14px">Book a visit or join an upcoming appointment.</p></div>';
  const bookBtn = el('button', 'btn btn-primary', 'Book a visit');
  bookBtn.onclick = startBooking;
  head.append(bookBtn);
  w.append(head);

  const listcard = el('div', 'card listcard');
  listcard.append(el('div', 'sec-head', '<h3>Your appointments</h3>'));
  loadPatientAppts(listcard);
  w.append(listcard);
  return w;
}
async function loadPatientAppts(card) {
  try {
    const { appointments } = await api('/appointments');
    S.appts = appointments;
    const active = appointments.filter(a => a.status !== 'cancelled');
    if (!active.length) { card.append(el('div', 'empty', 'No appointments yet. Tap “Book a visit” to get started.')); return; }
    active.forEach(a => card.append(patientApptItem(a)));
  } catch (e) { card.append(el('div', 'empty', esc(e.message))); }
}
function patientApptItem(a) {
  const it = el('button', 'q-item');
  it.append(el('div', 'q-av', initials(a.clinician ? a.clinician.name : 'Dr')));
  const m = el('div', 'q-main');
  m.innerHTML = '<b>' + esc(a.clinician ? a.clinician.name : 'Clinician') + '</b><div class="r">' + esc(a.reason) + '</div>';
  it.append(m);
  const right = el('div', 'q-right');
  right.innerHTML = '<div class="q-time tnum">' + esc(a.slot) + '</div><span class="pill ' + a.status + '">' + statusLabel(a.status) + '</span>';
  it.append(right);
  it.onclick = () => openCall(a, 'patient');
  return it;
}
function statusLabel(s) { return { waiting: 'Waiting', in_progress: 'In progress', done: 'Completed', cancelled: 'Cancelled' }[s] || s; }

/* ---------- booking flow ---------- */
function startBooking() { S.booking = { step: 1, cat: '', reason: '', answers: {}, queue: [], qi: 0, urgent: false, summary: '', slot: '' }; renderBooking(); }
function cancelBooking() { S.booking = null; renderPatient(); }
function bStep(n) { S.booking.step = n; renderBooking(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

const STEP_LABELS = ['Reason', 'Check-in', 'Time', 'Done'];
const INTAKE_Q = {
  'Gastro': [['How long has this been going on?', ['Under a day', '1-3 days', 'Over 3 days']], ['Any blood in stool, severe pain, or vomiting everything?', ['None of these', 'Yes, one or more']]],
  'Chest / breathing': [['Do you have chest pain or trouble breathing right now?', ['No', 'Yes']], ['How long have you had symptoms?', ['1-2 days', '3-5 days', 'Over a week']]],
  'Skin': [['Is the area spreading quickly or do you have a fever?', ['No', 'Yes']], ['Have you been able to take a photo to share?', ['Yes', 'Not yet']]],
  'Pain / general': [['Where is the pain mainly?', ['Head', 'Back / joints', 'Chest', 'Tummy']], ['High fever (over 39C) or a stiff neck?', ['No', 'Yes']]],
  'Refill / other': [['Is this to continue a medicine you already take?', ['Yes', 'No']], ['Any new symptoms since your last visit?', ['No, stable', 'Yes, some']]]
};
const RED = /(chest pain|can'?t breathe|cannot breathe|short(ness)? of breath|difficulty breathing|numb|slurred|passing out|faint|suicid|severe bleeding|unconscious)/i;

function renderBooking() {
  const app = $('#app'); app.innerHTML = '';
  const v = el('div', 'view'); const w = el('div', 'wrap'); v.append(w); app.append(v);
  const card = el('div', 'card panel'); w.append(card);
  const steps = el('div', 'steps');
  STEP_LABELS.forEach((lb, i) => {
    const active = S.booking.step - 1;
    const st = el('div', 'step' + (i === active ? ' active' : i < active ? ' done' : ''));
    st.append(el('div', 'dot', i < active ? ICONS.check : (i + 1)), el('span', '', lb));
    steps.append(st); if (i < STEP_LABELS.length - 1) steps.append(el('div', 'bar-c'));
  });
  card.append(steps);
  const body = el('div'); card.append(body);
  const st = S.booking.step;
  if (st === 1) body.append(stepReason());
  else if (st === 2) { body.append(stepIntake()); setTimeout(runIntake, 80); }
  else if (st === 3) body.append(stepTime());
  else if (st === 4) body.append(stepDone());
}

function stepReason() {
  const w = el('div');
  w.append(el('h2', '', 'What brings you in today?'));
  w.append(el('p', 'muted', 'Choose the closest option, then add detail.'));
  const cats = [['Gastro', 'Stomach, nausea, diarrhoea'], ['Chest / breathing', 'Cough, cold, breathing'], ['Skin', 'Rash, itching, infection'], ['Pain / general', 'Aches, fever, headache'], ['Refill / other', 'Prescription or follow-up']];
  const grid = el('div', 'grid-opts');
  let next;
  cats.forEach(([c, d]) => {
    const b = el('button', 'opt', '<b>' + c + '</b><span>' + d + '</span>');
    b.setAttribute('aria-pressed', S.booking.cat === c);
    b.onclick = () => { S.booking.cat = c; [...grid.children].forEach(x => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); next.disabled = false; };
    grid.append(b);
  });
  w.append(grid);
  const f = el('div', 'field'); f.style.marginTop = '14px';
  f.innerHTML = '<label for="reasonTxt">Describe it in your own words (optional)</label>';
  const ta = el('textarea'); ta.id = 'reasonTxt'; ta.rows = 3; ta.placeholder = 'e.g. Sharp stomach pain since last night, no fever'; ta.value = S.booking.reason;
  ta.oninput = e => S.booking.reason = e.target.value; f.append(ta); w.append(f);
  const row = el('div', 'row-btns');
  const back = el('button', 'btn btn-ghost', 'Cancel'); back.onclick = cancelBooking;
  next = el('button', 'btn btn-primary', 'Continue'); next.disabled = !S.booking.cat;
  next.onclick = () => { S.booking.answers = {}; S.booking.qi = 0; S.booking.queue = (INTAKE_Q[S.booking.cat] || []).slice(); bStep(2); };
  row.append(back, next); w.append(row);
  return w;
}

function stepIntake() {
  const w = el('div');
  w.innerHTML = '<h2 style="font-size:18px">' + ICONS.spark + ' Guided check-in</h2><p class="muted" style="font-size:13px">Takes about a minute. Your answers go to your doctor.</p>';
  const chat = el('div', 'chat'); chat.id = 'chat'; w.append(chat);
  const alertDiv = el('div'); alertDiv.id = 'intake-alert'; w.append(alertDiv);
  const nav = el('div', 'row-btns'); nav.id = 'intake-nav'; w.append(nav);
  return w;
}
function botMsg(text, cb) {
  const chat = $('#chat'); if (!chat) return;
  const t = el('div', 'msg bot', '<div class="who">' + ICONS.spark + ' AI Check-in</div>' + text);
  chat.append(t); t.scrollIntoView({ block: 'nearest' }); if (cb) setTimeout(cb, 430);
}
function meMsg(text) { const chat = $('#chat'); if (!chat) return; const m = el('div', 'msg me', esc(text)); chat.append(m); m.scrollIntoView({ block: 'nearest' }); }
function runIntake() {
  const chat = $('#chat'); if (!chat) return; chat.innerHTML = '';
  botMsg('A few quick questions about your <b>' + esc(S.booking.cat.toLowerCase()) + '</b> concern.', () => {
    if (S.booking.reason.trim()) meMsg(S.booking.reason.trim());
    if (RED.test(S.booking.reason)) return flagUrgent();
    S.booking.qi = 0; askNext();
  });
}
function askNext() {
  const q = S.booking.queue[S.booking.qi];
  if (!q) return finishIntake();
  botMsg(esc(q[0]), () => {
    const opts = el('div', 'reply-opts');
    q[1].forEach(opt => {
      const c = el('button', 'chip', esc(opt));
      c.onclick = () => {
        opts.remove(); meMsg(opt); S.booking.answers[q[0]] = opt;
        if (q[0].indexOf('chest pain or trouble breathing') > -1 && opt === 'Yes') return flagUrgent();
        S.booking.qi++; askNext();
      };
      opts.append(c);
    });
    $('#chat').append(opts); opts.scrollIntoView({ block: 'nearest' });
  });
}
function flagUrgent() {
  S.booking.urgent = true;
  botMsg('Based on your answers, this may need urgent, in-person care rather than a routine video visit.', () => {
    $('#intake-alert').innerHTML = '<div class="alert crit">' + ICONS.alert + '<div><b>Please seek emergency care now.</b> Call <b>911</b> or go to the nearest Accident &amp; Emergency. Do not wait for a telecare appointment.</div></div>';
    const nav = $('#intake-nav'); nav.innerHTML = '';
    const back = el('button', 'btn btn-ghost', 'Back'); back.onclick = () => bStep(1);
    const ok = el('button', 'btn btn-primary', 'I understand'); ok.onclick = () => { toast('Stay safe. Routine booking paused.'); cancelBooking(); };
    nav.append(back, ok);
  });
}
function finishIntake() {
  const a = S.booking.answers;
  S.booking.summary = S.booking.cat + ' concern' + (S.booking.reason.trim() ? ': ' + S.booking.reason.trim() : '') + '. ' +
    Object.entries(a).map(([q, v]) => q.replace(/\?$/, '') + ': ' + v + '.').join(' ');
  botMsg('Thank you. Here is what I will pass to your doctor:', () => {
    const sum = el('div', 'summary');
    sum.append(kv('Concern', S.booking.cat));
    if (S.booking.reason.trim()) sum.append(kv('In your words', S.booking.reason.trim()));
    Object.entries(a).forEach(([q, v]) => { let l = q.replace(/\?$/, ''); if (l.length > 26) l = l.slice(0, 24) + '…'; sum.append(kv(l, v)); });
    sum.append(kv('Triage', 'Routine video visit'));
    $('#chat').append(sum); sum.scrollIntoView({ block: 'nearest' });
    const nav = $('#intake-nav'); nav.innerHTML = '';
    const back = el('button', 'btn btn-ghost', 'Back'); back.onclick = () => bStep(1);
    const next = el('button', 'btn btn-primary', 'Choose a time'); next.onclick = () => bStep(3);
    nav.append(back, next);
  });
}
function kv(k, v) { const r = el('div', 'kv'); r.append(el('div', 'k', esc(k)), el('div', '', esc(v))); return r; }

function stepTime() {
  const w = el('div');
  w.append(el('h2', '', 'Pick a time that suits you'));
  w.append(el('p', 'muted', 'Atlantic Standard (Grenada). Visits run noon to 8pm.'));
  const days = [['Today', ['2:40 PM', '3:20 PM', '4:00 PM', '5:30 PM', '6:10 PM']], ['Tomorrow', ['12:00 PM', '12:40 PM', '1:20 PM', '3:00 PM', '4:40 PM', '7:00 PM']]];
  let next;
  days.forEach(([d, slots]) => {
    w.append(el('div', 'slot-day', d));
    const g = el('div', 'slots');
    slots.forEach(t => {
      const b = el('button', 'slot', t); b.setAttribute('aria-pressed', S.booking.slot === d + ' ' + t);
      b.onclick = () => { S.booking.slot = d + ' ' + t; w.querySelectorAll('.slot').forEach(x => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); next.disabled = false; };
      g.append(b);
    });
    w.append(g);
  });
  const row = el('div', 'row-btns');
  const back = el('button', 'btn btn-ghost', 'Back'); back.onclick = () => bStep(2);
  next = el('button', 'btn btn-primary', 'Confirm booking'); next.disabled = !S.booking.slot;
  next.onclick = confirmBooking;
  row.append(back, next); w.append(row);
  return w;
}
async function confirmBooking() {
  try {
    const b = S.booking;
    await api('/appointments', { method: 'POST', body: { reason: b.reason.trim() || b.cat + ' concern', category: b.cat, intake: b.answers, summary: b.summary, slot: b.slot, urgent: b.urgent } });
    bStep(4);
  } catch (e) { toast(e.message, 'bad'); }
}
function stepDone() {
  const w = el('div'); w.style.textAlign = 'center';
  w.append(el('div', 'confirm-ico', ICONS.check));
  w.append(el('h2', '', 'You are booked.'));
  w.append(el('p', 'muted', 'Your visit is set for <b style="color:var(--fg)">' + esc(S.booking.slot) + '</b>. It now appears in your appointments and in your doctor’s queue.'));
  const row = el('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:center;margin-top:20px;flex-wrap:wrap';
  const done = el('button', 'btn btn-primary', 'Go to my appointments'); done.onclick = cancelBooking;
  row.append(done); w.append(row);
  return w;
}

/* ================= CLINICIAN CONSOLE ================= */
async function renderClinician() {
  const app = $('#app');
  if (S.call) return;
  app.innerHTML = '';
  const v = el('div', 'view'); const w = el('div', 'wrap'); v.append(w); app.append(v);
  const head = el('div');
  head.innerHTML = '<span class="eyebrow">Clinician console</span><h1 style="font-size:24px">Good day, ' + esc(S.user.name) + '</h1><p class="muted" style="font-size:14px">' + new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · Telecare Grenada</p>';
  w.append(head);
  const kp = el('div', 'kpis'); kp.style.marginTop = '14px'; w.append(kp);
  const listcard = el('div', 'card listcard'); w.append(listcard);
  listcard.append(el('div', 'sec-head', '<h3>Today’s queue</h3><span class="muted" style="font-size:12.5px">Updates live · tap to open</span>'));
  try {
    const { appointments } = await api('/appointments');
    S.appts = appointments;
    const act = appointments.filter(a => a.status !== 'cancelled');
    const waiting = act.filter(a => a.status === 'waiting').length;
    const prog = act.filter(a => a.status === 'in_progress').length;
    const done = act.filter(a => a.status === 'done').length;
    [[act.length, 'Visits', ''], [waiting, 'Waiting', 'accent'], [prog, 'In progress', ''], [done, 'Completed', '']]
      .forEach(([n, l, c]) => { const k = el('div', 'card kpi'); k.append(el('div', 'n ' + c, n), el('div', 'l', l)); kp.append(k); });
    const order = { waiting: 0, in_progress: 1, done: 2 };
    act.sort((a, b) => order[a.status] - order[b.status]);
    if (!act.length) listcard.append(el('div', 'empty', 'No appointments in the queue yet.'));
    else act.forEach(a => listcard.append(clinQueueItem(a)));
  } catch (e) { listcard.append(el('div', 'empty', esc(e.message))); }
}
function clinQueueItem(a) {
  const p = a.patient || {};
  const it = el('button', 'q-item');
  it.append(el('div', 'q-av', initials(p.name)));
  const m = el('div', 'q-main');
  m.innerHTML = '<b>' + esc(p.name) + '</b><div class="r">' + esc(a.reason) + '</div>';
  it.append(m);
  const right = el('div', 'q-right');
  right.innerHTML = '<div class="q-time tnum">' + esc(a.slot) + '</div><span class="pill ' + (a.urgent ? 'urgent' : a.status) + '">' + (a.urgent ? 'Urgent' : statusLabel(a.status)) + '</span>';
  it.append(right);
  it.onclick = () => openRecord(a.id);
  return it;
}

async function openRecord(aid) {
  let a, patient;
  try {
    ({ appointment: a } = await api('/appointments/' + aid));
    ({ patient } = await api('/patients/' + a.patientId));
  } catch (e) { toast(e.message, 'bad'); return; }
  const root = $('#modal-root'); root.innerHTML = '';
  const scrim = el('div', 'scrim'); scrim.onclick = e => { if (e.target === scrim) close(); };
  function close() { root.innerHTML = ''; document.removeEventListener('keydown', onKey); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  document.addEventListener('keydown', onKey);
  const sheet = el('div', 'sheet');
  const head = el('div', 'sheet-head');
  head.innerHTML = '<div class="q-av">' + initials(patient.name) + '</div><div style="flex:1;min-width:0"><h3 style="font-size:16px">' + esc(patient.name) + '</h3><div class="muted" style="font-size:12.5px">' + (patient.age || '–') + ' · ' + (patient.sex || '–') + ' · ' + esc(patient.insurer || '') + '</div></div><span class="pill ' + (a.urgent ? 'urgent' : a.status) + '">' + (a.urgent ? 'Urgent' : statusLabel(a.status)) + '</span>';
  const xb = el('button', 'icon-btn', '✕'); xb.style.marginLeft = '4px'; xb.onclick = close; head.append(xb);
  sheet.append(head);
  const b = el('div', 'sheet-body'); sheet.append(b);

  if (a.urgent) b.append(el('div', 'alert crit', ICONS.alert + '<div><b>Flagged urgent at check-in.</b> Patient advised to seek emergency care.</div>'));

  b.append(recCard('Reason for visit', '<p style="font-size:14.5px;font-weight:600">' + esc(a.reason) + '</p><div style="font-size:12.5px;color:var(--fg-muted);margin-top:4px">' + esc(a.slot) + '</div>'));
  b.append(el('div', 'ai-note', '<div class="who">' + ICONS.spark + ' AI pre-visit summary</div><p style="font-size:14px">' + esc(a.summary || 'No structured check-in was submitted for this visit.') + '</p>'));

  // clinical record
  const cr = el('div', 'rec-card'); cr.innerHTML = '<h4>Conditions &amp; allergies</h4>';
  const tags = el('div', 'tags');
  (patient.conditions && patient.conditions.length ? patient.conditions : ['None recorded']).forEach(c => tags.append(el('span', 'tag-c', esc(c))));
  (patient.allergies || []).forEach(al => tags.append(el('span', 'tag-c allergy', 'Allergy: ' + esc(al))));
  cr.append(tags);
  if (patient.vitals) {
    const vit = el('div', 'vitals'); vit.style.marginTop = '12px';
    [['bp', 'Blood pressure'], ['hr', 'Heart rate'], ['spo2', 'SpO2']].forEach(([k, l]) => { const vv = el('div', 'vital'); vv.append(el('div', 'v', patient.vitals[k] || '–'), el('div', 'vl', l)); vit.append(vv); });
    cr.append(vit);
  }
  b.append(cr);

  const mc = el('div', 'rec-card'); mc.innerHTML = '<h4>Current medications</h4>';
  const meds = patient.meds && patient.meds.length ? patient.meds : [];
  if (!meds.length) mc.append(el('p', 'muted', 'None on record.'));
  else meds.forEach(md => { const r = el('div', 'med-row'); r.innerHTML = '<span>' + esc(md) + '</span><span class="muted">active</span>'; mc.append(r); });
  b.append(mc);

  // note
  const nc = el('div', 'rec-card');
  const nh = el('div'); nh.style.cssText = 'display:flex;justify-content:space-between;align-items:center';
  nh.innerHTML = '<h4 style="margin:0">Visit note (SOAP)</h4>';
  const draftBtn = el('button', 'btn btn-soft btn-sm', ICONS.spark + ' AI draft'); nh.append(draftBtn); nc.append(nh);
  const ta = el('textarea'); ta.rows = 7; ta.style.marginTop = '9px'; ta.placeholder = 'Write or AI-draft the visit note…'; ta.value = a.note || '';
  draftBtn.onclick = () => { ta.value = draftNote(a, patient); };
  nc.append(ta);
  const saveNote = el('button', 'btn btn-ghost btn-sm', 'Save note'); saveNote.style.marginTop = '9px';
  saveNote.onclick = async () => { try { await api('/appointments/' + a.id, { method: 'PATCH', body: { note: ta.value } }); a.note = ta.value; toast('Note saved'); } catch (e) { toast(e.message, 'bad'); } };
  nc.append(saveNote); b.append(nc);

  // prescriptions
  const rx = el('div', 'rec-card'); rx.innerHTML = '<h4>Prescriptions</h4>';
  const list = el('div', 'rx-list'); rx.append(list);
  function drawRx() {
    list.innerHTML = '';
    if (!a.prescriptions.length) { list.append(el('p', 'muted', 'No prescriptions yet.')); return; }
    a.prescriptions.forEach(r => {
      const c = el('div', 'rx-chip');
      c.innerHTML = '<span><b>' + esc(r.name) + '</b> <span class="muted">· ' + esc(r.directions) + '</span></span>';
      const x = el('button', 'x', '✕'); x.onclick = async () => { try { await api('/prescriptions/' + r.id, { method: 'DELETE' }); a.prescriptions = a.prescriptions.filter(z => z.id !== r.id); drawRx(); } catch (e) { toast(e.message, 'bad'); } };
      c.append(x); list.append(c);
    });
  }
  drawRx();
  const add = el('div', 'rx-add');
  const inp = el('input'); inp.type = 'text'; inp.placeholder = 'e.g. Amlodipine 5 mg, daily';
  const addb = el('button', 'btn btn-ghost btn-sm', 'Add');
  async function addRx() {
    const val = inp.value.trim(); if (!val) return;
    try { const { prescription } = await api('/appointments/' + a.id + '/prescriptions', { method: 'POST', body: { name: val } }); a.prescriptions.push(prescription); inp.value = ''; drawRx(); inp.focus(); }
    catch (e) { toast(e.message, 'bad'); }
  }
  addb.onclick = addRx; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addRx(); } };
  add.append(inp, addb); rx.append(add); b.append(rx);

  // actions: join call + status
  const callBtn = el('button', 'btn btn-primary full', '📹  Start video consultation');
  callBtn.style.marginBottom = '2px';
  callBtn.onclick = () => { close(); openCall(a, 'clinician'); };
  b.append(callBtn);

  const foot = el('div'); foot.style.cssText = 'display:flex;gap:10px';
  if (a.status !== 'done') {
    const prog = el('button', 'btn btn-ghost', 'Mark in progress'); prog.style.flex = '1';
    prog.onclick = async () => { await setStatus(a.id, 'in_progress'); close(); renderClinician(); };
    const comp = el('button', 'btn btn-soft', 'Complete visit'); comp.style.flex = '1';
    comp.onclick = async () => { await setStatus(a.id, 'done'); close(); renderClinician(); };
    foot.append(prog, comp);
  } else {
    const re = el('button', 'btn btn-ghost', 'Reopen visit'); re.style.flex = '1';
    re.onclick = async () => { await setStatus(a.id, 'waiting'); close(); renderClinician(); };
    foot.append(re);
  }
  b.append(foot);

  scrim.append(sheet); root.append(scrim);
}
function recCard(title, html) { return el('div', 'rec-card', '<h4>' + title + '</h4>' + html); }
async function setStatus(aid, status) { try { await api('/appointments/' + aid, { method: 'PATCH', body: { status } }); toast('Status updated'); } catch (e) { toast(e.message, 'bad'); } }
function draftNote(a, p) {
  const first = (p.name || 'Patient').split(' ')[0];
  const hay = ((a.summary || '') + ' ' + (a.reason || '') + ' ' + (a.category || '') + ' ' + (p.conditions || []).join(' ')).toLowerCase();
  const O = 'O: Appears well on video. Vitals (self-reported): BP ' + ((p.vitals && p.vitals.bp) || '–') + ', HR ' + ((p.vitals && p.vitals.hr) || '–') + ', SpO2 ' + ((p.vitals && p.vitals.spo2) || '–') + '.';
  let A, P;
  if (/diabet|glucose|sugar/.test(hay)) { A = 'A: Type 2 diabetes, sub-optimal control.'; P = 'P: Reinforce diet and adherence; continue metformin; start home glucose log; order HbA1c and renal panel; review in 4 weeks.'; }
  else if (/hypertension|blood pressure|\bbp\b/.test(hay)) { A = 'A: Hypertension, due for review.'; P = 'P: Continue current therapy; home BP diary; reduce salt; refill issued; review in 4 weeks.'; }
  else if (/rash|skin|eczema|itch/.test(hay)) { A = 'A: Eczema flare, no signs of infection.'; P = 'P: Emollient regimen; short course topical steroid; avoid triggers; return if spreading or fever.'; }
  else { A = 'A: Likely self-limiting viral illness.'; P = 'P: Supportive care, fluids, rest; paracetamol PRN; return if symptoms worsen or any breathing difficulty.'; }
  return ['S: ' + first + ' presents with ' + (a.reason || '').toLowerCase() + '. ' + (a.summary || ''), O, A, P].join('\n');
}

/* ================= VIDEO CALL (WebRTC) ================= */
async function openCall(appt, role) {
  S.call = { appt, role, pc: null, localStream: null, onSignal: null, timer: null };
  const app = $('#app'); app.innerHTML = '';
  const v = el('div', 'view'); const w = el('div', 'wrap'); v.append(w); app.append(v);

  const head = el('div', 'pagehead');
  const other = role === 'clinician' ? (appt.patient ? appt.patient.name : 'Patient') : (appt.clinician ? appt.clinician.name : 'Your doctor');
  head.innerHTML = '<div><span class="eyebrow">Video consultation</span><h1 style="font-size:22px">' + esc(other) + '</h1><p class="muted" style="font-size:13px">' + esc(appt.reason) + '</p></div>';
  const backBtn = el('button', 'btn btn-ghost', 'Leave'); backBtn.onclick = endCall;
  head.append(backBtn); w.append(head);

  const grid = el('div', 'callgrid'); w.append(grid);
  const stage = el('div', 'stage');
  stage.innerHTML = '<div class="status" id="callStatus"><span class="d"></span><span id="callStatusT">Starting camera…</span></div>' +
    '<div class="placeholder" id="callPlaceholder"><div><div class="av">' + initials(other) + '</div>Waiting for ' + esc(other.split(' ')[0]) + ' to join…</div></div>';
  const remoteV = el('video'); remoteV.id = 'remoteVid'; remoteV.autoplay = true; remoteV.playsInline = true; remoteV.hidden = true;
  const selfV = el('video', 'selfvid'); selfV.id = 'selfVid'; selfV.autoplay = true; selfV.playsInline = true; selfV.muted = true;
  stage.append(remoteV, selfV);
  grid.append(stage);

  const side = el('div', 'callside');
  const chatCard = el('div', 'card', '<div style="padding:12px 14px 0"><h4 style="font-size:13px">In-call messages</h4></div>');
  const chatbox = el('div', 'chatbox'); chatbox.style.padding = '10px 14px 14px';
  const log = el('div', 'chatlog'); log.id = 'callChatLog';
  const form = el('form', 'chatform');
  const ci = el('input'); ci.type = 'text'; ci.placeholder = 'Type a message…'; ci.autocomplete = 'off';
  const cs = el('button', 'btn btn-primary btn-sm', 'Send'); cs.type = 'submit';
  form.append(ci, cs);
  form.onsubmit = (e) => { e.preventDefault(); const t = ci.value.trim(); if (!t) return; sendChat(t); ci.value = ''; };
  chatbox.append(log, form); chatCard.append(chatbox); side.append(chatCard);
  grid.append(side);

  const ctrl = el('div', 'callctrl'); ctrl.style.marginTop = '2px';
  const micBtn = el('button', 'btn btn-ghost', 'Mute');
  const camBtn = el('button', 'btn btn-ghost', 'Camera off');
  const endBtn = el('button', 'btn btn-danger', 'End call');
  micBtn.onclick = () => { const tr = S.call.localStream && S.call.localStream.getAudioTracks()[0]; if (tr) { tr.enabled = !tr.enabled; micBtn.textContent = tr.enabled ? 'Mute' : 'Unmute'; } };
  camBtn.onclick = () => { const tr = S.call.localStream && S.call.localStream.getVideoTracks()[0]; if (tr) { tr.enabled = !tr.enabled; camBtn.textContent = tr.enabled ? 'Camera off' : 'Camera on'; } };
  endBtn.onclick = endCall;
  ctrl.append(micBtn, camBtn, endBtn);
  w.insertBefore(ctrl, side.parentNode ? grid.nextSibling : null);
  w.append(ctrl);

  await startMedia();
}

function setCallStatus(text, live) {
  const s = $('#callStatus'), t = $('#callStatusT');
  if (t) t.textContent = text;
  if (s) s.classList.toggle('live', !!live);
}
function addCallChat(name, body, mine) {
  const log = $('#callChatLog'); if (!log) return;
  const m = el('div', 'cmsg ' + (mine ? 'me' : 'them'), (mine ? '' : '<div class="nm">' + esc(name) + '</div>') + esc(body));
  log.append(m); log.scrollTop = log.scrollHeight;
}
function sendChat(body) {
  addCallChat('You', body, true);
  try { S.ws.send(JSON.stringify({ type: 'chat', body })); } catch {}
}

async function startMedia() {
  const call = S.call;
  try {
    call.localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    $('#selfVid').srcObject = call.localStream;
    setCallStatus('Connecting…');
  } catch (e) {
    setCallStatus('Camera/mic unavailable');
    toast('Could not access camera/microphone. Check browser permissions.', 'bad');
  }
  setupPeer();
  // join signaling room
  const joinWhenReady = () => { try { S.ws.send(JSON.stringify({ type: 'join', appointmentId: call.appt.id })); } catch {} };
  if (S.ws && S.ws.readyState === 1) joinWhenReady();
  else if (S.ws) S.ws.addEventListener('open', joinWhenReady, { once: true });

  call.onSignal = async (m) => {
    const pc = call.pc;
    if (m.type === 'peer_joined') { setCallStatus('Peer joining…'); await makeOffer(); }
    else if (m.type === 'offer') { await pc.setRemoteDescription(m.sdp); const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); S.ws.send(JSON.stringify({ type: 'answer', sdp: ans })); }
    else if (m.type === 'answer') { await pc.setRemoteDescription(m.sdp); }
    else if (m.type === 'ice') { try { await pc.addIceCandidate(m.candidate); } catch {} }
    else if (m.type === 'chat') { addCallChat(m.fromName, m.body, false); }
    else if (m.type === 'peer_left') { setCallStatus('Peer left the call'); const rv = $('#remoteVid'); if (rv) { rv.hidden = true; } const ph = $('#callPlaceholder'); if (ph) ph.hidden = false; }
    else if (m.type === 'hangup') { setCallStatus('Call ended by other side'); }
  };
}
function setupPeer() {
  const call = S.call;
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  call.pc = pc;
  if (call.localStream) call.localStream.getTracks().forEach(t => pc.addTrack(t, call.localStream));
  pc.onicecandidate = (e) => { if (e.candidate) try { S.ws.send(JSON.stringify({ type: 'ice', candidate: e.candidate })); } catch {} };
  pc.ontrack = (e) => {
    const rv = $('#remoteVid'); if (!rv) return;
    rv.srcObject = e.streams[0]; rv.hidden = false;
    const ph = $('#callPlaceholder'); if (ph) ph.hidden = true;
    setCallStatus('Live', true); startTimer();
  };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'connected') setCallStatus('Live', true); };
}
async function makeOffer() {
  const pc = S.call.pc;
  try { const offer = await pc.createOffer(); await pc.setLocalDescription(offer); S.ws.send(JSON.stringify({ type: 'offer', sdp: offer })); }
  catch (e) { /* ignore */ }
}
function startTimer() {
  if (S.call.timer) return;
  let s = 0;
  S.call.timer = setInterval(() => { s++; const t = $('#callStatusT'); if (t) t.textContent = 'Live · ' + String((s / 60) | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }, 1000);
}
function endCall() {
  const call = S.call; if (!call) { return backFromCall(); }
  try { S.ws.send(JSON.stringify({ type: 'hangup' })); } catch {}
  if (call.timer) clearInterval(call.timer);
  if (call.pc) try { call.pc.close(); } catch {}
  if (call.localStream) call.localStream.getTracks().forEach(t => t.stop());
  S.call = null;
  backFromCall();
}
function backFromCall() {
  S.call = null;
  S.user.role === 'clinician' ? renderClinician() : renderPatient();
}
