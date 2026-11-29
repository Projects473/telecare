/*
 * Telecare Grenada — telemedicine platform server (v2).
 * Patient portal (MyChart-style) + clinician workspace (athenahealth-style) + front-desk admin console.
 * Express REST API, JWT cookie auth, WebSocket for live updates, chat and WebRTC signaling.
 */
const path = require('path');
const http = require('http');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { WebSocketServer } = require('ws');
const db = require('./db');
const REF = require('./reference');

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'telecare-dev-secret-change-me';
const STAFF_CODE = process.env.STAFF_CODE || 'TELECARE-STAFF';
const ADMIN_CODE = process.env.ADMIN_CODE || 'TELECARE-ADMIN';
const DAY = 864e5;

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

/* ---------------- helpers ---------------- */
const str = (v, max = 2000) => String(v == null ? '' : v).trim().slice(0, max);
const sign = u => jwt.sign({ uid: u.id, role: u.role }, JWT_SECRET, { expiresIn: '7d' });
function setAuthCookie(res, token, req) {
  res.cookie('tc_token', token, { httpOnly: true, sameSite: 'lax', secure: !!(req && req.secure), maxAge: 7 * DAY });
}
function publicUser(u) { if (!u) return null; const { passHash, ...rest } = u; return rest; }
const brief = u => u ? { id: u.id, name: u.name, role: u.role, mrn: u.mrn, dob: u.dob, sex: u.sex, insurer: u.insurer, specialty: u.specialty } : null;
const nameOf = id => { const u = db.get('users', id); return u ? u.name : 'Unknown'; };

function auth(req, res, next) {
  const token = req.cookies.tc_token;
  if (!token) return res.status(401).json({ error: 'Please sign in' });
  try {
    const p = jwt.verify(token, JWT_SECRET);
    req.user = db.get('users', p.uid);
    if (!req.user) return res.status(401).json({ error: 'Account not found' });
    next();
  } catch { return res.status(401).json({ error: 'Your session expired. Please sign in again.' }); }
}
const clinicianOnly = (req, res, next) => req.user.role === 'clinician' ? next() : res.status(403).json({ error: 'Clinician access only' });
const patientOnly = (req, res, next) => req.user.role === 'patient' ? next() : res.status(403).json({ error: 'Patient access only' });
const adminOnly = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Administrator access only' });
const noAdmin = (req, res, next) => req.user.role !== 'admin' ? next() : res.status(403).json({ error: 'Clinical records are not available to front-desk accounts' });
const staffOnly = (req, res, next) => req.user.role !== 'patient' ? next() : res.status(403).json({ error: 'Staff access only' });
const canSeePatient = (u, pid) => u.role !== 'patient' || u.id === pid;
/* Front-desk staff see demographics and scheduling only (minimum necessary), never clinical content. */
const CLINICAL = ['conditions', 'allergies', 'meds', 'immunizations', 'vitals'];
const adminPatient = p => { const o = publicUser(p); CLINICAL.forEach(k => delete o[k]); return o; };
const isSelfPay = p => /self|out of pocket/i.test((p && p.insurer) || 'Self-pay');

/* ---------------- views ---------------- */
function apptView(a, viewer) {
  const p = db.get('users', a.patientId);
  const v = { ...a, patient: { ...brief(p), phone: p && p.phone, email: p && p.email }, clinician: brief(db.get('users', a.clinicianId)), bookedByName: a.bookedBy ? nameOf(a.bookedBy) : null,
    prescriptions: db.filter('prescriptions', r => r.appointmentId === a.id),
    labs: db.filter('labs', l => l.appointmentId === a.id) };
  if (viewer && viewer.role === 'admin') ['note', 'intake', 'summary', 'prescriptions', 'labs', 'dx', 'avs', 'instructions'].forEach(k => delete v[k]);
  return v;
}
const labView = l => ({ ...l, patientName: nameOf(l.patientId), orderedByName: nameOf(l.orderedBy) });
function threadView(t, me) {
  const last = t.messages[t.messages.length - 1];
  return { ...t, patientName: nameOf(t.patientId), clinicianName: nameOf(t.clinicianId), last: last || null, unreadForMe: !!(t.unread && t.unread[me]) };
}
const refillView = r => ({ ...r, patientName: nameOf(r.patientId) });
function invoiceView(i) {
  const a = i.appointmentId ? db.get('appointments', i.appointmentId) : null;
  return { ...i, patientName: nameOf(i.patientId), visitReason: a ? a.reason : '', visitDate: a ? (a.completedAt || a.start) : i.createdAt, balance: +(i.patientPortion - i.patientPaid).toFixed(2) };
}

/* ---------------- realtime ---------------- */
const sockets = new Map();
function notify(uid, payload) {
  const set = sockets.get(uid); if (!set) return;
  const msg = JSON.stringify(payload || { type: 'refresh' });
  for (const ws of set) { try { if (ws.readyState === 1) ws.send(msg); } catch {} }
}
const notifyClinicians = p => db.filter('users', u => u.role !== 'patient').forEach(c => notify(c.id, p)); // all staff: clinicians + admins
const ping = (...uids) => uids.forEach(u => u && notify(u, { type: 'refresh' }));

/* ================= AUTH ================= */
app.post('/api/register', (req, res) => {
  const b = req.body || {};
  const email = str(b.email, 200), name = str(b.name, 120), password = String(b.password || '');
  if (!email || !password || !name) return res.status(400).json({ error: 'Name, email and password are required' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });
  const role = ['clinician', 'admin'].includes(b.role) ? b.role : 'patient';
  if (role === 'clinician' && str(b.staffCode) !== STAFF_CODE) return res.status(403).json({ error: 'Clinician accounts need the practice staff code' });
  if (role === 'admin' && str(b.staffCode) !== ADMIN_CODE) return res.status(403).json({ error: 'Administrator accounts need the practice admin code' });
  const user = { id: db.id('u'), role, email, name, passHash: bcrypt.hashSync(password, 10), createdAt: Date.now() };
  if (role === 'patient') Object.assign(user, {
    mrn: 'TG-' + (10600 + db.filter('users', u => u.role === 'patient').length + 1), dob: str(b.dob, 10), sex: str(b.sex, 20), phone: str(b.phone, 40),
    insurer: REF.INSURERS.includes(b.insurer) ? b.insurer : 'Self-pay', address: '', conditions: [], allergies: [], meds: [], immunizations: [], vitals: []
  });
  else if (role === 'clinician') Object.assign(user, { specialty: str(b.specialty, 80) || 'General Practice', credentials: str(b.credentials, 20) });
  else Object.assign(user, { title: str(b.title, 80) || 'Practice Administrator' });
  db.insert('users', user);
  db.log(user.id, 'Created account', role);
  setAuthCookie(res, sign(user), req);
  res.json({ user: publicUser(user) });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.userByEmail(email);
  if (!user || !bcrypt.compareSync(String(password || ''), user.passHash)) return res.status(401).json({ error: 'Incorrect email or password' });
  db.log(user.id, 'Signed in');
  setAuthCookie(res, sign(user), req);
  res.json({ user: publicUser(user) });
});
app.post('/api/logout', (req, res) => { res.clearCookie('tc_token'); res.json({ ok: true }); });
app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

/* ================= META & SUMMARY ================= */
app.get('/api/meta', auth, (req, res) => {
  res.json({
    em: REF.EM_CODES, icd: REF.ICD10, pharmacies: REF.PHARMACIES, insurers: REF.INSURERS, coveragePct: REF.COVERAGE_PCT,
    labs: Object.entries(REF.LAB_TESTS).map(([key, t]) => ({ key, name: t.name })),
    clinicians: db.filter('users', u => u.role === 'clinician').map(brief)
  });
});

app.get('/api/summary', auth, (req, res) => {
  const me = req.user;
  if (me.role === 'patient') {
    const inv = db.filter('invoices', i => i.patientId === me.id && i.status === 'open');
    return res.json({
      unreadMessages: db.filter('threads', t => t.patientId === me.id && t.unread && t.unread[me.id]).length,
      newResults: db.filter('labs', l => l.patientId === me.id && l.status === 'released' && !l.viewedByPatient).length,
      balanceDue: +inv.reduce((s, i) => s + (i.patientPortion - i.patientPaid), 0).toFixed(2),
      upcoming: db.filter('appointments', a => a.patientId === me.id && ['scheduled', 'checked_in', 'in_progress'].includes(a.status)).length
    });
  }
  if (me.role === 'admin') {
    const today = new Date(); today.setHours(0, 0, 0, 0); const t0 = today.getTime(), t1 = t0 + DAY;
    const todays = db.filter('appointments', a => a.start >= t0 && a.start < t1 && a.status !== 'cancelled');
    const inv = db.all('invoices');
    return res.json({
      today: todays.length, toCheckIn: todays.filter(a => a.status === 'scheduled').length, checkedIn: todays.filter(a => a.status === 'checked_in').length,
      claimsDenied: inv.filter(i => i.claim.status === 'denied').length, claimsPending: inv.filter(i => i.claim.status === 'submitted').length,
      openStatements: inv.filter(i => i.status === 'open').length
    });
  }
  const unread = db.filter('threads', t => t.unread && t.unread[me.id]).length;
  const refills = db.filter('refills', r => r.status === 'pending').length;
  const results = db.filter('labs', l => l.status === 'resulted').length;
  res.json({ unreadMessages: unread, pendingRefills: refills, resultsToReview: results, inbox: unread + refills + results,
    checkedIn: db.filter('appointments', a => a.status === 'checked_in' && a.clinicianId === me.id).length });
});

/* ================= PATIENTS ================= */
app.get('/api/patients', auth, staffOnly, (req, res) => {
  const now = Date.now();
  const list = db.filter('users', u => u.role === 'patient').map(p => {
    const appts = db.filter('appointments', a => a.patientId === p.id);
    const next = appts.filter(a => ['scheduled', 'checked_in'].includes(a.status) && a.start >= now - 2 * 36e5).sort((a, b) => a.start - b.start)[0];
    const last = appts.filter(a => a.status === 'done').sort((a, b) => b.completedAt - a.completedAt)[0];
    const balance = db.filter('invoices', i => i.patientId === p.id && i.status === 'open').reduce((s, i) => s + i.patientPortion - i.patientPaid, 0);
    return { ...brief(p), phone: p.phone, conditions: (p.conditions || []).map(c => c.name), allergies: (p.allergies || []).map(a => a.name),
      nextVisit: next ? next.start : null, lastVisit: last ? last.completedAt : null, balance: +balance.toFixed(2) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  res.json({ patients: list });
});

app.get('/api/patients/:id', auth, (req, res) => {
  const p = db.get('users', req.params.id);
  if (!p || p.role !== 'patient' || !canSeePatient(req.user, p.id)) return res.status(404).json({ error: 'Patient not found' });
  res.json({ patient: req.user.role === 'admin' ? adminPatient(p) : publicUser(p) });
});

/* Front desk registers a new patient. A temporary password is returned so staff can hand it over. */
app.post('/api/patients', auth, staffOnly, (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 120), email = str(b.email, 200);
  if (!name) return res.status(400).json({ error: 'Enter the patient\'s full name' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address for the patient portal' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'A patient with that email is already registered' });
  const temp = 'tc-' + Math.random().toString(36).slice(2, 8);
  const mrnNext = 10600 + db.filter('users', u => u.role === 'patient').length + 1;
  const user = db.insert('users', { id: db.id('u'), role: 'patient', email, name, passHash: bcrypt.hashSync(temp, 10), createdAt: Date.now(), registeredBy: req.user.id,
    mrn: 'TG-' + mrnNext, dob: str(b.dob, 10), sex: str(b.sex, 20), phone: str(b.phone, 40), address: str(b.address, 160),
    insurer: REF.INSURERS.includes(b.insurer) ? b.insurer : 'Self-pay', policyNo: str(b.policyNo, 40),
    conditions: [], allergies: [], meds: [], immunizations: [], vitals: [] });
  db.log(req.user.id, 'Registered patient', name + ' (' + user.mrn + ')');
  notifyClinicians({ type: 'refresh' });
  res.json({ patient: adminPatient(user), tempPassword: temp });
});

app.get('/api/patients/:id/chart', auth, clinicianOnly, (req, res) => {
  const p = db.get('users', req.params.id);
  if (!p || p.role !== 'patient') return res.status(404).json({ error: 'Patient not found' });
  if (req.query.log !== '0') db.log(req.user.id, 'Opened chart', p.name);
  res.json({
    patient: publicUser(p),
    appointments: db.filter('appointments', a => a.patientId === p.id).sort((a, b) => b.start - a.start).map(apptView),
    labs: db.filter('labs', l => l.patientId === p.id).sort((a, b) => b.orderedAt - a.orderedAt).map(labView),
    refills: db.filter('refills', r => r.patientId === p.id).sort((a, b) => b.createdAt - a.createdAt).map(refillView),
    invoices: db.filter('invoices', i => i.patientId === p.id).sort((a, b) => b.createdAt - a.createdAt).map(invoiceView),
    prescriptions: db.filter('prescriptions', r => r.patientId === p.id).sort((a, b) => b.createdAt - a.createdAt),
    threads: db.filter('threads', t => t.patientId === p.id).sort((a, b) => b.updatedAt - a.updatedAt).map(t => threadView(t, req.user.id))
  });
});

function cleanList(arr, fields) {
  if (!Array.isArray(arr)) return null;
  return arr.slice(0, 100).map(x => { const o = { id: x.id || db.id('c') }; fields.forEach(f => o[f] = str(x[f], 200)); return o; });
}
app.patch('/api/patients/:id', auth, (req, res) => {
  const p = db.get('users', req.params.id);
  if (!p || p.role !== 'patient' || !canSeePatient(req.user, p.id)) return res.status(404).json({ error: 'Patient not found' });
  const b = req.body || {}, patch = {};
  if (req.user.role === 'clinician') {
    const c = cleanList(b.conditions, ['name', 'code', 'since']); if (c) patch.conditions = c;
    const a = cleanList(b.allergies, ['name', 'reaction', 'severity']); if (a) patch.allergies = a;
    const m = cleanList(b.meds, ['name', 'dose', 'freq', 'status']); if (m) patch.meds = m;
    const im = cleanList(b.immunizations, ['name', 'date']); if (im) patch.immunizations = im;
  }
  ['phone', 'address', 'dob', 'sex'].forEach(f => { if (b[f] != null) patch[f] = str(b[f], 160); });
  if (b.insurer != null && REF.INSURERS.includes(b.insurer)) patch.insurer = b.insurer;
  if (b.policyNo != null) patch.policyNo = str(b.policyNo, 40);
  if (req.user.role === 'admin' && b.name) patch.name = str(b.name, 120);
  db.update('users', p.id, patch);
  db.log(req.user.id, { clinician: 'Updated chart', admin: 'Updated registration', patient: 'Updated profile' }[req.user.role], p.name);
  ping(p.id); notifyClinicians({ type: 'refresh' });
  const out = db.get('users', p.id);
  res.json({ patient: req.user.role === 'admin' ? adminPatient(out) : publicUser(out) });
});

app.post('/api/patients/:id/vitals', auth, (req, res) => {
  if (req.user.role === 'admin') return res.status(403).json({ error: 'Clinical staff only' });
  const p = db.get('users', req.params.id);
  if (!p || p.role !== 'patient' || !canSeePatient(req.user, p.id)) return res.status(404).json({ error: 'Patient not found' });
  const n = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const b = req.body || {};
  const v = { id: db.id('c'), at: Date.now(), sys: n(b.sys, 60, 260), dia: n(b.dia, 30, 160), hr: n(b.hr, 25, 220), weight: n(b.weight, 2, 400),
    glucose: n(b.glucose, 1, 40), spo2: n(b.spo2, 50, 100), source: req.user.role === 'patient' ? 'patient' : 'clinic' };
  if ([v.sys, v.dia, v.hr, v.weight, v.glucose, v.spo2].every(x => x == null)) return res.status(400).json({ error: 'Enter at least one reading' });
  if ((v.sys == null) !== (v.dia == null)) return res.status(400).json({ error: 'Enter both top and bottom blood pressure numbers' });
  p.vitals = (p.vitals || []).concat(v);
  db.save();
  db.log(req.user.id, 'Recorded vitals', p.name);
  ping(p.id); notifyClinicians({ type: 'refresh' });
  res.json({ vital: v });
});

/* ================= APPOINTMENTS ================= */
const ACTIVE = ['scheduled', 'checked_in', 'in_progress'];
app.get('/api/availability', auth, (req, res) => {
  const cid = req.query.clinicianId;
  const booked = db.filter('appointments', a => (!cid || a.clinicianId === cid) && a.status !== 'cancelled' && a.start > Date.now() - DAY).map(a => ({ start: a.start, clinicianId: a.clinicianId }));
  res.json({ booked });
});

app.get('/api/appointments', auth, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient' ? db.filter('appointments', a => a.patientId === me.id) : db.all('appointments');
  res.json({ appointments: list.slice().sort((a, b) => a.start - b.start).map(a => apptView(a, me)) });
});
app.get('/api/appointments/:id', auth, (req, res) => {
  const a = db.get('appointments', req.params.id);
  if (!a || (req.user.role === 'patient' && a.patientId !== req.user.id)) return res.status(404).json({ error: 'Appointment not found' });
  res.json({ appointment: apptView(a, req.user) });
});

app.post('/api/appointments', auth, (req, res) => {
  const b = req.body || {}, me = req.user;
  const patientId = me.role === 'patient' ? me.id : b.patientId;
  const patient = db.get('users', patientId);
  if (!patient || patient.role !== 'patient') return res.status(400).json({ error: 'Choose a patient' });
  const clin = db.get('users', b.clinicianId) || (me.role === 'clinician' ? me : db.find('users', u => u.role === 'clinician'));
  if (!clin || clin.role !== 'clinician') return res.status(400).json({ error: 'No clinician available' });
  const start = Number(b.start);
  if (!Number.isFinite(start) || start < Date.now() - 5 * 6e4) return res.status(400).json({ error: 'Choose a time in the future' });
  if (db.find('appointments', a => a.clinicianId === clin.id && a.status !== 'cancelled' && Math.abs(a.start - start) < 30 * 6e4))
    return res.status(409).json({ error: 'That time was just taken. Please choose another.' });
  const a = db.insert('appointments', {
    id: db.id('a'), patientId, clinicianId: clin.id, start, duration: [15, 20, 30, 40].includes(Number(b.duration)) ? Number(b.duration) : 20,
    visitType: ['Video visit', 'In-person visit', 'Phone visit'].includes(b.visitType) ? b.visitType : 'Video visit', bookedBy: me.id, bookedByRole: me.role, adminNote: str(b.adminNote, 500),
    reason: str(b.reason, 300) || 'Consultation', category: str(b.category, 60) || 'General',
    intake: (b.intake && typeof b.intake === 'object') ? b.intake : {}, summary: str(b.summary, 3000), urgent: !!b.urgent,
    status: 'scheduled', note: '', instructions: '', emCode: null, dx: [], followUp: '', avs: null, invoiceId: null, createdAt: Date.now(), completedAt: null
  });
  db.log(me.id, 'Booked appointment', patient.name + ' with ' + clin.name + ', ' + new Date(start).toISOString());
  ping(patient.id); notifyClinicians({ type: 'refresh' });
  if (me.id !== clin.id) notify(clin.id, { type: 'refresh', toast: 'New appointment: ' + patient.name + ', booked by ' + me.name, at: start });
  res.json({ appointment: apptView(a, me) });
});

/* Staff move an appointment to a new time and/or clinician. */
app.post('/api/appointments/:id/reschedule', auth, staffOnly, (req, res) => {
  const a = db.get('appointments', req.params.id); if (!a) return res.status(404).json({ error: 'Appointment not found' });
  if (!['scheduled', 'checked_in'].includes(a.status)) return res.status(400).json({ error: 'Only upcoming visits can be rescheduled' });
  const b = req.body || {};
  const clin = b.clinicianId ? db.get('users', b.clinicianId) : db.get('users', a.clinicianId);
  if (!clin || clin.role !== 'clinician') return res.status(400).json({ error: 'Choose a clinician' });
  const start = Number(b.start);
  if (!Number.isFinite(start) || start < Date.now() - 5 * 6e4) return res.status(400).json({ error: 'Choose a time in the future' });
  if (db.find('appointments', x => x.id !== a.id && x.clinicianId === clin.id && x.status !== 'cancelled' && Math.abs(x.start - start) < 30 * 6e4))
    return res.status(409).json({ error: 'That time is already booked for ' + clin.name });
  const prevClin = a.clinicianId, prevStart = a.start;
  db.update('appointments', a.id, { start, clinicianId: clin.id, status: 'scheduled', rescheduledAt: Date.now(), rescheduledBy: req.user.id });
  const pn = nameOf(a.patientId);
  db.log(req.user.id, 'Rescheduled appointment', pn + ' to ' + new Date(start).toISOString() + ' with ' + clin.name);
  ping(a.patientId); notifyClinicians({ type: 'refresh' });
  notify(clin.id, { type: 'refresh', toast: 'Appointment moved: ' + pn + ', by ' + req.user.name });
  if (prevClin !== clin.id) notify(prevClin, { type: 'refresh', toast: pn + ' was moved to ' + clin.name });
  res.json({ appointment: apptView(a, req.user), prevStart });
});

function ownAppt(req, res) {
  const a = db.get('appointments', req.params.id);
  if (!a) { res.status(404).json({ error: 'Appointment not found' }); return null; }
  if (req.user.role === 'patient' && a.patientId !== req.user.id) { res.status(404).json({ error: 'Appointment not found' }); return null; }
  return a;
}
app.post('/api/appointments/:id/checkin', auth, (req, res) => {
  const a = ownAppt(req, res); if (!a) return;
  if (a.status !== 'scheduled') return res.status(400).json({ error: 'This visit is not waiting for check-in' });
  if (req.user.role === 'patient' && !req.body.consent) return res.status(400).json({ error: 'Please agree to the telehealth consent to check in' });
  const p = db.get('users', a.patientId);
  if (req.body.phone) p.phone = str(req.body.phone, 40);
  if (req.body.insurer && REF.INSURERS.includes(req.body.insurer)) p.insurer = req.body.insurer;
  db.update('appointments', a.id, { status: 'checked_in', checkedInAt: Date.now(), consentAt: Date.now() });
  db.log(req.user.id, 'Checked in', p.name);
  ping(a.patientId); notifyClinicians({ type: 'refresh' });
  if (req.user.id !== a.clinicianId) notify(a.clinicianId, { type: 'refresh', toast: p.name + ' is checked in and ready' });
  res.json({ appointment: apptView(a, req.user) });
});
app.post('/api/appointments/:id/cancel', auth, (req, res) => {
  const a = ownAppt(req, res); if (!a) return;
  if (!ACTIVE.includes(a.status)) return res.status(400).json({ error: 'This visit can no longer be cancelled' });
  db.update('appointments', a.id, { status: 'cancelled', cancelledAt: Date.now() });
  db.log(req.user.id, 'Cancelled appointment', nameOf(a.patientId));
  ping(a.patientId); notifyClinicians({ type: 'refresh' });
  if (req.user.id !== a.clinicianId) notify(a.clinicianId, { type: 'refresh', toast: 'Cancelled: ' + nameOf(a.patientId) + ', ' + new Date(a.start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: process.env.TZ || 'America/Grenada' }) });
  res.json({ appointment: apptView(a, req.user) });
});
app.patch('/api/appointments/:id', auth, clinicianOnly, (req, res) => {
  const a = ownAppt(req, res); if (!a) return;
  const b = req.body || {}, patch = {};
  if (b.note != null) patch.note = str(b.note, 20000);
  if (b.instructions != null) patch.instructions = str(b.instructions, 8000);
  if (b.emCode !== undefined) patch.emCode = REF.EM_CODES[b.emCode] ? b.emCode : null;
  if (Array.isArray(b.dx)) patch.dx = b.dx.filter(c => REF.ICD10.some(x => x.code === c)).slice(0, 12);
  if (b.followUp != null) patch.followUp = str(b.followUp, 40);
  if (b.status && ['scheduled', 'checked_in', 'in_progress'].includes(b.status) && a.status !== 'done') patch.status = b.status;
  db.update('appointments', a.id, patch);
  ping(a.patientId); notifyClinicians({ type: 'refresh' });
  res.json({ appointment: apptView(a) });
});

app.post('/api/appointments/:id/complete', auth, clinicianOnly, (req, res) => {
  const a = ownAppt(req, res); if (!a) return;
  if (a.status === 'done') return res.status(400).json({ error: 'This visit is already signed' });
  if (a.status === 'cancelled') return res.status(400).json({ error: 'This visit was cancelled' });
  const b = req.body || {};
  const code = b.emCode || a.emCode;
  if (!REF.EM_CODES[code]) return res.status(400).json({ error: 'Choose a visit level (E/M code) before signing' });
  const dx = (Array.isArray(b.dx) ? b.dx : a.dx).filter(c => REF.ICD10.some(x => x.code === c));
  if (!dx.length) return res.status(400).json({ error: 'Add at least one diagnosis before signing' });
  const note = b.note != null ? str(b.note, 20000) : a.note;
  if (!note) return res.status(400).json({ error: 'Write the visit note before signing' });
  const instructions = b.instructions != null ? str(b.instructions, 8000) : a.instructions;
  const followUp = b.followUp != null ? str(b.followUp, 40) : a.followUp;
  const p = db.get('users', a.patientId);
  const done = Date.now();
  const rx = db.filter('prescriptions', r => r.appointmentId === a.id);
  const avs = { date: done, clinician: req.user.name, diagnoses: dx.map(c => REF.ICD10.find(x => x.code === c)),
    instructions, medications: rx.map(r => r.name + ', ' + r.directions), followUp, labs: db.filter('labs', l => l.appointmentId === a.id).map(l => l.name) };

  // charge + claim
  const fee = REF.EM_CODES[code].fee, self = isSelfPay(p), pct = self ? 0 : REF.COVERAGE_PCT;
  const ins = +(fee * pct / 100).toFixed(2), pat = +(fee - ins).toFixed(2);
  const number = 'INV-' + (1040 + db.all('invoices').length + 1);
  const inv = db.insert('invoices', {
    id: db.id('inv'), number, patientId: p.id, appointmentId: a.id, createdAt: done,
    lines: [{ code: code + '-95', desc: REF.EM_CODES[code].desc, amount: fee }], total: fee, payer: self ? 'Self-pay' : p.insurer,
    coveragePct: pct, insurerPortion: ins, patientPortion: pat, patientPaid: 0, status: pat > 0 ? 'open' : 'paid',
    claim: self ? { status: 'n/a' } : { status: 'submitted', submittedAt: done, paidAt: null, paidAmount: 0 }
  });
  db.update('appointments', a.id, { status: 'done', completedAt: done, emCode: code, dx, note, instructions, followUp, avs, invoiceId: inv.id, signedBy: req.user.id });
  db.log(req.user.id, 'Signed visit', p.name + ', ' + code);
  ping(p.id); notifyClinicians({ type: 'refresh' });
  res.json({ appointment: apptView(a), invoice: invoiceView(inv) });
});

/* ================= PRESCRIPTIONS ================= */
app.post('/api/appointments/:id/prescriptions', auth, clinicianOnly, (req, res) => {
  const a = ownAppt(req, res); if (!a) return;
  const b = req.body || {}; const name = str(b.name, 200);
  if (!name) return res.status(400).json({ error: 'Enter the medication name and strength' });
  const rx = db.insert('prescriptions', { id: db.id('rx'), appointmentId: a.id, patientId: a.patientId, prescriberId: req.user.id, name,
    directions: str(b.directions, 300) || 'As directed', pharmacy: REF.PHARMACIES.includes(b.pharmacy) ? b.pharmacy : REF.PHARMACIES[0], source: 'visit', createdAt: Date.now() });
  const p = db.get('users', a.patientId);
  if (b.addToList !== false && !(p.meds || []).some(m => (m.name + ' ' + m.dose).toLowerCase().includes(name.toLowerCase().split(' ')[0]))) {
    p.meds = (p.meds || []).concat({ id: db.id('c'), name, dose: '', freq: rx.directions, status: 'active' }); db.save();
  }
  db.log(req.user.id, 'Prescribed', name + ' for ' + p.name);
  ping(a.patientId);
  res.json({ prescription: rx });
});
app.delete('/api/prescriptions/:id', auth, clinicianOnly, (req, res) => {
  const r = db.get('prescriptions', req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  db.remove('prescriptions', r.id); ping(r.patientId); res.json({ ok: true });
});
app.get('/api/prescriptions', auth, noAdmin, (req, res) => {
  const pid = req.user.role === 'patient' ? req.user.id : req.query.patientId;
  res.json({ prescriptions: db.filter('prescriptions', r => !pid || r.patientId === pid).sort((a, b) => b.createdAt - a.createdAt) });
});

/* ================= LABS ================= */
app.get('/api/labs', auth, noAdmin, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient'
    ? db.filter('labs', l => l.patientId === me.id && l.status === 'released')
    : db.filter('labs', l => !req.query.patientId || l.patientId === req.query.patientId);
  res.json({ labs: list.sort((a, b) => (b.releasedAt || b.resultedAt || b.orderedAt) - (a.releasedAt || a.resultedAt || a.orderedAt)).map(labView) });
});
app.get('/api/labs/:id', auth, noAdmin, (req, res) => {
  const l = db.get('labs', req.params.id);
  if (!l || (req.user.role === 'patient' && (l.patientId !== req.user.id || l.status !== 'released'))) return res.status(404).json({ error: 'Result not found' });
  res.json({ lab: labView(l) });
});
app.post('/api/labs', auth, clinicianOnly, (req, res) => {
  const b = req.body || {};
  const p = db.get('users', b.patientId); const t = REF.LAB_TESTS[b.test];
  if (!p || p.role !== 'patient') return res.status(400).json({ error: 'Choose a patient' });
  if (!t) return res.status(400).json({ error: 'Choose a test' });
  const l = db.insert('labs', { id: db.id('lab'), patientId: p.id, appointmentId: b.appointmentId || null, orderedBy: req.user.id, test: b.test, name: t.name,
    status: 'ordered', orderedAt: Date.now(), resultedAt: null, releasedAt: null, results: [], comment: '', viewedByPatient: false });
  db.log(req.user.id, 'Ordered lab', t.name + ' for ' + p.name);
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/result', auth, clinicianOnly, (req, res) => {
  const l = db.get('labs', req.params.id); if (!l) return res.status(404).json({ error: 'Not found' });
  if (l.status !== 'ordered') return res.status(400).json({ error: 'Results already received' });
  db.update('labs', l.id, { status: 'resulted', resultedAt: Date.now(), results: REF.simulateLab(l.test, db.get('users', l.patientId)) });
  notifyClinicians({ type: 'refresh' });
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/release', auth, clinicianOnly, (req, res) => {
  const l = db.get('labs', req.params.id); if (!l) return res.status(404).json({ error: 'Not found' });
  if (l.status !== 'resulted') return res.status(400).json({ error: 'Only received results can be released' });
  db.update('labs', l.id, { status: 'released', releasedAt: Date.now(), comment: str((req.body || {}).comment, 4000), reviewedBy: req.user.id, viewedByPatient: false });
  db.log(req.user.id, 'Released results', l.name + ' to ' + nameOf(l.patientId));
  ping(l.patientId); notifyClinicians({ type: 'refresh' });
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/viewed', auth, patientOnly, (req, res) => {
  const l = db.get('labs', req.params.id);
  if (!l || l.patientId !== req.user.id) return res.status(404).json({ error: 'Not found' });
  db.update('labs', l.id, { viewedByPatient: true }); res.json({ ok: true });
});

/* ================= MESSAGES ================= */
app.get('/api/threads', auth, noAdmin, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient' ? db.filter('threads', t => t.patientId === me.id)
    : db.filter('threads', t => !req.query.patientId || t.patientId === req.query.patientId);
  res.json({ threads: list.sort((a, b) => b.updatedAt - a.updatedAt).map(t => threadView(t, me.id)) });
});
function ownThread(req, res) {
  const t = db.get('threads', req.params.id);
  if (!t || (req.user.role === 'patient' && t.patientId !== req.user.id)) { res.status(404).json({ error: 'Conversation not found' }); return null; }
  return t;
}
app.get('/api/threads/:id', auth, noAdmin, (req, res) => {
  const t = ownThread(req, res); if (!t) return;
  if (t.unread && t.unread[req.user.id]) { delete t.unread[req.user.id]; db.save(); }
  res.json({ thread: threadView(t, req.user.id) });
});
app.post('/api/threads', auth, noAdmin, (req, res) => {
  const b = req.body || {}, me = req.user;
  const subject = str(b.subject, 140), body = str(b.body, 5000);
  if (!subject || !body) return res.status(400).json({ error: 'Add a subject and a message' });
  const patientId = me.role === 'patient' ? me.id : b.patientId;
  const p = db.get('users', patientId); if (!p || p.role !== 'patient') return res.status(400).json({ error: 'Choose a patient' });
  const clinicianId = me.role === 'clinician' ? me.id : ((db.get('users', b.clinicianId) || {}).role === 'clinician' ? b.clinicianId : db.find('users', u => u.role === 'clinician').id);
  const other = me.role === 'patient' ? clinicianId : patientId;
  const now = Date.now();
  const t = db.insert('threads', { id: db.id('thr'), patientId, clinicianId, subject, createdAt: now, updatedAt: now,
    messages: [{ id: db.id('m'), fromId: me.id, fromName: me.name, fromRole: me.role, body, at: now }], unread: { [other]: true } });
  db.log(me.id, 'Sent message', subject);
  if (me.role === 'patient') notifyClinicians({ type: 'refresh' }); else ping(patientId);
  res.json({ thread: threadView(t, me.id) });
});
app.post('/api/threads/:id/messages', auth, noAdmin, (req, res) => {
  const t = ownThread(req, res); if (!t) return;
  const body = str((req.body || {}).body, 5000); if (!body) return res.status(400).json({ error: 'Type a message' });
  const now = Date.now();
  t.messages.push({ id: db.id('m'), fromId: req.user.id, fromName: req.user.name, fromRole: req.user.role, body, at: now });
  t.updatedAt = now;
  t.unread = t.unread || {};
  if (req.user.role === 'patient') { t.unread[t.clinicianId] = true; notifyClinicians({ type: 'refresh' }); }
  else { t.unread[t.patientId] = true; ping(t.patientId); }
  db.save();
  if (req.user.role === 'clinician') db.log(req.user.id, 'Replied to message', nameOf(t.patientId));
  res.json({ thread: threadView(t, req.user.id) });
});

/* ================= REFILLS ================= */
app.get('/api/refills', auth, noAdmin, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient' ? db.filter('refills', r => r.patientId === me.id) : db.all('refills');
  res.json({ refills: list.slice().sort((a, b) => b.createdAt - a.createdAt).map(refillView) });
});
app.post('/api/refills', auth, patientOnly, (req, res) => {
  const b = req.body || {}; const medication = str(b.medication, 200);
  if (!medication) return res.status(400).json({ error: 'Choose a medication' });
  if (db.find('refills', r => r.patientId === req.user.id && r.status === 'pending' && r.medication.toLowerCase() === medication.toLowerCase()))
    return res.status(409).json({ error: 'You already have a refill request pending for this medication' });
  const clin = db.find('users', u => u.role === 'clinician');
  const r = db.insert('refills', { id: db.id('rf'), patientId: req.user.id, clinicianId: clin.id, medication,
    pharmacy: REF.PHARMACIES.includes(b.pharmacy) ? b.pharmacy : REF.PHARMACIES[0], note: str(b.note, 500), status: 'pending', createdAt: Date.now(), decidedAt: null, decisionNote: '' });
  db.log(req.user.id, 'Requested refill', medication);
  notifyClinicians({ type: 'refresh' });
  res.json({ refill: refillView(r) });
});
app.post('/api/refills/:id/decide', auth, clinicianOnly, (req, res) => {
  const r = db.get('refills', req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (r.status !== 'pending') return res.status(400).json({ error: 'This request was already handled' });
  const decision = (req.body || {}).decision;
  if (!['approved', 'denied'].includes(decision)) return res.status(400).json({ error: 'Approve or deny the request' });
  db.update('refills', r.id, { status: decision, decidedAt: Date.now(), decisionNote: str(req.body.note, 500), decidedBy: req.user.id });
  if (decision === 'approved') db.insert('prescriptions', { id: db.id('rx'), appointmentId: null, patientId: r.patientId, prescriberId: req.user.id,
    name: r.medication, directions: 'Continue as previously prescribed', pharmacy: r.pharmacy, source: 'refill', createdAt: Date.now() });
  db.log(req.user.id, decision === 'approved' ? 'Approved refill' : 'Denied refill', r.medication + ' for ' + nameOf(r.patientId));
  ping(r.patientId); notifyClinicians({ type: 'refresh' });
  res.json({ refill: refillView(r) });
});

/* ================= BILLING ================= */
app.get('/api/invoices', auth, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient' ? db.filter('invoices', i => i.patientId === me.id) : db.all('invoices');
  res.json({ invoices: list.slice().sort((a, b) => b.createdAt - a.createdAt).map(invoiceView) });
});
app.post('/api/invoices/:id/pay', auth, (req, res) => {
  const i = db.get('invoices', req.params.id);
  if (!i || (req.user.role === 'patient' ? i.patientId !== req.user.id : req.user.role !== 'admin')) return res.status(404).json({ error: 'Statement not found' });
  if (i.status === 'paid') return res.status(400).json({ error: 'This statement is already paid' });
  db.update('invoices', i.id, { patientPaid: i.patientPortion, status: 'paid', paidAt: Date.now() });
  db.log(req.user.id, req.user.role === 'admin' ? 'Recorded front-desk payment (' + (str((req.body || {}).method, 20) || 'cash') + ')' : 'Paid statement (demo)', i.number);
  ping(i.patientId); notifyClinicians({ type: 'refresh' });
  res.json({ invoice: invoiceView(i) });
});
app.post('/api/invoices/:id/claim', auth, staffOnly, (req, res) => {
  const i = db.get('invoices', req.params.id); if (!i) return res.status(404).json({ error: 'Not found' });
  const action = (req.body || {}).action;
  if (i.claim.status === 'n/a') return res.status(400).json({ error: 'Self-pay visits have no insurance claim' });
  if (action === 'pay' && i.claim.status === 'submitted') i.claim = { ...i.claim, status: 'paid', paidAt: Date.now(), paidAmount: i.insurerPortion };
  else if (action === 'deny' && i.claim.status === 'submitted') i.claim = { ...i.claim, status: 'denied', deniedAt: Date.now() };
  else if (action === 'resubmit' && i.claim.status === 'denied') i.claim = { ...i.claim, status: 'submitted', submittedAt: Date.now() };
  else return res.status(400).json({ error: 'That action does not apply to this claim' });
  db.save();
  db.log(req.user.id, { pay: 'Posted insurer payment', deny: 'Recorded claim denial', resubmit: 'Resubmitted claim' }[action], i.number);
  notifyClinicians({ type: 'refresh' });
  res.json({ invoice: invoiceView(i) });
});

app.get('/api/reports', auth, staffOnly, (req, res) => {
  const now = Date.now(), since = now - 30 * DAY;
  const inv = db.all('invoices');
  const recent = inv.filter(i => i.createdAt >= since);
  const sum = (arr, f) => +arr.reduce((s, x) => s + f(x), 0).toFixed(2);
  const byCode = {};
  inv.forEach(i => { const c = i.lines[0].code.split('-')[0]; byCode[c] = byCode[c] || { code: c, count: 0, amount: 0 }; byCode[c].count++; byCode[c].amount += i.total; });
  const byDay = [];
  for (let d = 13; d >= 0; d--) {
    const s = new Date(now - d * DAY); s.setHours(0, 0, 0, 0); const e = s.getTime() + DAY;
    byDay.push({ day: s.getTime(), visits: db.filter('appointments', a => a.status === 'done' && a.completedAt >= s.getTime() && a.completedAt < e).length });
  }
  res.json({
    charges30: sum(recent, i => i.total),
    collected: sum(inv, i => (i.claim.paidAmount || 0) + i.patientPaid),
    arInsurance: sum(inv.filter(i => i.claim.status === 'submitted'), i => i.insurerPortion),
    arPatient: sum(inv.filter(i => i.status === 'open'), i => i.patientPortion - i.patientPaid),
    denied: inv.filter(i => i.claim.status === 'denied').length,
    visits30: db.filter('appointments', a => a.status === 'done' && a.completedAt >= since).length,
    byCode: Object.values(byCode).sort((a, b) => a.code.localeCompare(b.code)),
    byDay
  });
});

/* ================= STAFF (admin) ================= */
app.get('/api/staff', auth, staffOnly, (req, res) => {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  res.json({ staff: db.filter('users', u => u.role !== 'patient').map(u => ({ id: u.id, name: u.name, email: u.email, role: u.role, specialty: u.specialty, title: u.title, createdAt: u.createdAt,
    today: u.role === 'clinician' ? db.filter('appointments', a => a.clinicianId === u.id && a.status !== 'cancelled' && a.start >= t0.getTime() && a.start < t0.getTime() + DAY).length : null })) });
});
app.post('/api/staff', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 120), email = str(b.email, 200), role = b.role === 'admin' ? 'admin' : 'clinician';
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a name and a valid email' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already in use' });
  const temp = 'tc-' + Math.random().toString(36).slice(2, 8);
  const u = db.insert('users', { id: db.id('u'), role, name, email, passHash: bcrypt.hashSync(temp, 10), createdAt: Date.now(),
    ...(role === 'clinician' ? { specialty: str(b.specialty, 80) || 'General Practice', credentials: str(b.credentials, 20) } : { title: str(b.title, 80) || 'Practice Administrator' }) });
  db.log(req.user.id, 'Added staff account', name + ' (' + role + ')');
  notifyClinicians({ type: 'refresh' });
  res.json({ user: publicUser(u), tempPassword: temp });
});

app.get('/api/activity', auth, staffOnly, (req, res) => {
  const list = db.all('audit').slice(-40).reverse().map(e => ({ ...e, who: nameOf(e.uid) }));
  res.json({ activity: list });
});

/* ================= in-call chat history ================= */
app.get('/api/appointments/:id/callmessages', auth, noAdmin, (req, res) => {
  const a = ownAppt(req, res); if (!a) return;
  res.json({ messages: db.filter('callmsgs', m => m.appointmentId === a.id) });
});

/* ================= static frontend ================= */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

/* ================= WebSocket ================= */
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const rooms = new Map();
function wsUser(req) {
  const m = (req.headers.cookie || '').match(/tc_token=([^;]+)/);
  if (!m) return null;
  try { return db.get('users', jwt.verify(decodeURIComponent(m[1]), JWT_SECRET).uid); } catch { return null; }
}
wss.on('connection', (ws, req) => {
  const user = wsUser(req);
  if (!user) { ws.close(4001, 'unauthorized'); return; }
  ws.uid = user.id; ws.room = null; ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  if (!sockets.has(user.id)) sockets.set(user.id, new Set());
  sockets.get(user.id).add(ws);
  ws.send(JSON.stringify({ type: 'hello' }));

  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'join') {
      const a = db.get('appointments', m.appointmentId); if (!a || user.role === 'admin') return;
      if (user.role === 'patient' && a.patientId !== user.id) return;
      leaveRoom(ws);
      ws.room = a.id;
      if (!rooms.has(a.id)) rooms.set(a.id, new Set());
      rooms.get(a.id).add(ws);
      for (const peer of rooms.get(a.id)) if (peer !== ws && peer.readyState === 1) peer.send(JSON.stringify({ type: 'peer_joined', role: user.role, name: user.name }));
      return;
    }
    if (m.type === 'leave') { leaveRoom(ws); return; }
    if (['offer', 'answer', 'ice', 'chat', 'hangup'].includes(m.type) && ws.room) {
      if (m.type === 'chat') db.insert('callmsgs', { id: db.id('m'), appointmentId: ws.room, fromId: user.id, fromName: user.name, body: str(m.body, 2000), at: Date.now() });
      const set = rooms.get(ws.room); if (!set) return;
      const out = JSON.stringify({ ...m, fromRole: user.role, fromName: user.name });
      for (const peer of set) if (peer !== ws && peer.readyState === 1) peer.send(out);
    }
  });
  ws.on('close', () => {
    const set = sockets.get(user.id); if (set) { set.delete(ws); if (!set.size) sockets.delete(user.id); }
    leaveRoom(ws);
  });
});
function leaveRoom(ws) {
  if (!ws.room || !rooms.has(ws.room)) { ws.room = null; return; }
  const r = rooms.get(ws.room); r.delete(ws);
  for (const peer of r) if (peer.readyState === 1) peer.send(JSON.stringify({ type: 'peer_left' }));
  if (!r.size) rooms.delete(ws.room);
  ws.room = null;
}
// keep connections alive through proxies (e.g. Render)
setInterval(() => { wss.clients.forEach(ws => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; try { ws.ping(); } catch {} }); }, 30000);

server.listen(PORT, () => {
  console.log(`\n  Telecare Grenada running:  http://localhost:${PORT}\n`);
  console.log('  Demo logins (password: demo1234)');
  console.log('    Clinician : dr.shah@telecare.gd');
  console.log('    Patients  : marcus@demo.gd, jamila@demo.gd, ruth@demo.gd, denzil@demo.gd');
  console.log('    Admin     : admin@telecare.gd');
  console.log('  Staff code for new clinician accounts: ' + STAFF_CODE + ', admin accounts: ' + ADMIN_CODE + '\n');
});
