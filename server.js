/*
 * Telecare Grenada: telemedicine platform server (v4).
 * Patient portal (MyChart-style), clinician workspace (athenahealth-style), front-desk console,
 * and a shared pharmacy network for e-prescriptions.
 *
 * Access model (minimum necessary):
 *   - Every doctor runs a practice. Front-desk staff belong to one practice and are created by its doctor.
 *   - A patient's CARE TEAM is their primary doctor plus any doctor they were referred to (or, for 24 hours,
 *     a doctor using logged emergency access). Only care-team doctors can open the chart.
 *   - Front desk sees demographics, scheduling and billing for patients of their own practice. No clinical data.
 *   - Pharmacists see every e-prescription in the network with only what dispensing needs
 *     (patient name, DOB, MRN, phone, allergies). No notes, results or messages.
 * Security controls are summarised in SECURITY.md.
 */
const path = require('path');
const http = require('http');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const { WebSocketServer } = require('ws');
const db = require('./db');
const REF = require('./reference');
const SEC = require('./security');

const PORT = process.env.PORT || 4000;
const PROD = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || (PROD ? null : 'telecare-dev-secret-change-me');
if (!JWT_SECRET) { console.error('JWT_SECRET must be set in production.'); process.exit(1); }
const STAFF_CODE = process.env.STAFF_CODE || 'TELECARE-STAFF';        // stands in for licence verification of new doctors
const PHARMACY_CODE = process.env.PHARMACY_CODE || 'TELECARE-PHARMACY'; // stands in for pharmacy licence verification
const REQUIRE_MFA = process.env.REQUIRE_MFA || 'off';                    // 'off' | 'staff' | 'all'
const IDLE_MS = (Number(process.env.SESSION_IDLE_MINUTES) || 15) * 6e4;   // automatic logoff after 15 minutes of inactivity
const ABSOLUTE_MS = 12 * 36e5;      // and after 12 hours regardless
const LOCK_AFTER = 5, LOCK_MS = 15 * 6e4;
const BCRYPT_COST = 12;
const DAY = 864e5;
const COOKIE = 'tc_sid';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

/* ---------------- transport + headers ---------------- */
app.use((req, res, next) => {   // force HTTPS behind Render/other proxies
  if (PROD && req.headers['x-forwarded-proto'] === 'http') return res.redirect(301, 'https://' + req.headers.host + req.originalUrl);
  next();
});
app.use(SEC.headers);
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());

/* CSRF defence: session cookie is SameSite=Strict, and state-changing API calls must come from our own origin. */
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ error: 'Cross-site request blocked' }); } catch { return res.status(403).json({ error: 'Cross-site request blocked' }); } }
  else if (site && site !== 'same-origin' && site !== 'none') return res.status(403).json({ error: 'Cross-site request blocked' });
  next();
});
const apiLimit = SEC.limiter(600, 60e3);
app.use('/api', (req, res, next) => { const w = apiLimit(req.ip); if (w) { res.setHeader('Retry-After', w); return res.status(429).json({ error: 'Too many requests. Please slow down.' }); } next(); });

/* ---------------- helpers ---------------- */
const str = (v, max = 2000) => String(v == null ? '' : v).trim().slice(0, max);
const SECRET_FIELDS = ['passHash', 'mfa', 'mfaPending', 'failedLogins', 'lockedUntil', 'lastTotpStep'];
function publicUser(u) {
  if (!u) return null;
  const o = { ...u }; SECRET_FIELDS.forEach(k => delete o[k]);
  o.mfaEnabled = !!(u.mfa && u.mfa.enabled);
  if (u.practiceId) { const p = db.get('practices', u.practiceId); o.practiceName = p ? p.name : ''; o.isPracticeOwner = !!(p && p.ownerId === u.id); }
  return o;
}
const practiceName = pid => { const p = db.get('practices', pid); return p ? p.name : ''; };
const brief = u => u ? { id: u.id, name: u.name, role: u.role, mrn: u.mrn, dob: u.dob, sex: u.sex, insurer: u.insurer, specialty: u.specialty, credentials: u.credentials, practiceId: u.practiceId, practiceName: practiceName(u.practiceId) } : null;
const nameOf = id => { const u = db.get('users', id); return u ? u.name : 'Unknown'; };
const isSelfPay = p => /self|out of pocket/i.test((p && p.insurer) || 'Self-pay');
const validEmail = e => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e);
const clinicianIdsOf = practiceId => db.filter('users', u => u.role === 'clinician' && u.practiceId === practiceId && !u.disabled).map(u => u.id);

/* Audit: who did what, to whose record, from which practice or pharmacy. Hash-chained in db.js. */
function audit(user, action, detail, meta = {}) {
  const m = { ...meta };
  if (user && (user.role === 'clinician' || user.role === 'admin')) m.practiceId = m.practiceId || user.practiceId;
  if (user && user.role === 'pharmacist') m.pharmacy = m.pharmacy || user.pharmacy;
  return db.log(user ? user.id : null, action, detail, m);
}

/* ---------------- care team & access control ---------------- */
const activeGrants = pid => db.filter('referrals', g => g.patientId === pid && g.active && (!g.expiresAt || g.expiresAt > Date.now()));
function careTeam(p) {
  const s = new Set(); if (!p) return s;
  if (p.primaryClinicianId) s.add(p.primaryClinicianId);
  activeGrants(p.id).forEach(g => s.add(g.clinicianId));
  return s;
}
function accessType(u, p) {
  if (!u || !p) return null;
  if (p.primaryClinicianId === u.id) return 'primary';
  const g = activeGrants(p.id).find(x => x.clinicianId === u.id);
  return g ? g.type : null;
}
function canAccess(u, p) {
  if (!u || !p || p.role !== 'patient') return false;
  if (u.role === 'patient') return u.id === p.id;
  const team = careTeam(p);
  if (u.role === 'clinician') return team.has(u.id);
  if (u.role === 'admin') return clinicianIdsOf(u.practiceId).some(id => team.has(id));
  return false;
}
function denied(req, what) { audit(req.user, 'Access denied', what + ' ' + (req.params.id || ''), { flag: 'denied' }); }
function patientFor(req, res, id) {
  const p = db.get('users', id || req.params.id);
  if (!p || p.role !== 'patient' || !canAccess(req.user, p)) { if (p) denied(req, 'patient record'); res.status(404).json({ error: 'Patient not found' }); return null; }
  return p;
}
function canSeeAppt(u, a) {
  if (!a) return false;
  if (u.role === 'patient') return a.patientId === u.id;
  if (u.role === 'clinician') return a.clinicianId === u.id || canAccess(u, db.get('users', a.patientId));
  if (u.role === 'admin') return clinicianIdsOf(u.practiceId).includes(a.clinicianId);
  return false;
}
function apptFor(req, res, { mustOwn } = {}) {
  const a = db.get('appointments', req.params.id);
  if (!a || !canSeeAppt(req.user, a) || (mustOwn && req.user.role === 'clinician' && a.clinicianId !== req.user.id)) {
    if (a) denied(req, 'appointment'); res.status(404).json({ error: 'Appointment not found' }); return null;
  }
  return a;
}
/* Doctors a given user may book with or message. */
function bookableClinicians(u, patient) {
  if (u.role === 'patient') return [...careTeam(u)].map(id => db.get('users', id)).filter(c => c && !c.disabled);
  if (u.role === 'admin') { const team = patient ? careTeam(patient) : null; return clinicianIdsOf(u.practiceId).filter(id => !team || team.has(id)).map(id => db.get('users', id)); }
  if (u.role === 'clinician') return [u];
  return [];
}

/* ---------------- roles ---------------- */
const only = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : (denied(req, 'role-restricted endpoint ' + req.path), res.status(403).json({ error: 'You do not have access to this' }));
const CLIN = only('clinician'), PAT = only('patient'), STAFF = only('clinician', 'admin'), PHARM = only('pharmacist');
const CLINICAL_PEOPLE = only('clinician', 'patient');

/* ---------------- sessions (unique user, automatic logoff, revocation) ---------------- */
function sessionCookie(res, token, req) {
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: !!req.secure, path: '/' }); // no Max-Age: cleared when the browser closes
}
function createSession(req, res, user) {
  const token = SEC.newToken(), now = Date.now();
  db.insert('sessions', { id: SEC.hashToken(token), uid: user.id, createdAt: now, lastSeen: now, ua: str(req.headers['user-agent'], 160) });
  // tidy expired sessions
  db.all('sessions').filter(s => now - s.lastSeen > IDLE_MS || now - s.createdAt > ABSOLUTE_MS).forEach(s => db.remove('sessions', s.id));
  sessionCookie(res, token, req);
}
const revokeSessions = uid => db.all('sessions').filter(s => s.uid === uid).forEach(s => db.remove('sessions', s.id));
function readSession(cookieVal) {
  if (!cookieVal) return null;
  const s = db.get('sessions', SEC.hashToken(cookieVal)); if (!s) return null;
  const now = Date.now();
  if (now - s.lastSeen > IDLE_MS || now - s.createdAt > ABSOLUTE_MS) { db.remove('sessions', s.id); return { expired: true }; }
  const u = db.get('users', s.uid);
  if (!u || u.disabled) { db.remove('sessions', s.id); return null; }
  return { s, u };
}
function auth(req, res, next) {
  const r = readSession(req.cookies[COOKIE]);
  if (!r || r.expired) { res.clearCookie(COOKIE, { path: '/' }); return res.status(401).json({ error: r && r.expired ? 'You were signed out after ' + Math.round(IDLE_MS / 6e4) + ' minutes of inactivity.' : 'Please sign in', code: r && r.expired ? 'session_expired' : 'signed_out' }); }
  req.user = r.u; req.session = r.s;
  // background refreshes (live updates) do not count as activity, so idle logoff still works
  if (req.headers['x-background'] !== '1') r.s.lastSeen = Date.now();
  // gate: forced password change / required two-step enrolment
  const gate = gateFor(r.u);
  if (gate && !['/api/me', '/api/password', '/api/logout', '/api/mfa/setup', '/api/mfa/enable', '/api/session/ping'].includes(req.originalUrl.split('?')[0]))
    return res.status(403).json({ error: gate === 'password' ? 'Please set a new password first.' : 'Please turn on two-step verification first.', code: gate === 'password' ? 'password_change_required' : 'mfa_enrolment_required' });
  next();
}
function gateFor(u) {
  if (u.mustChangePassword) return 'password';
  const needMfa = REQUIRE_MFA === 'all' || (REQUIRE_MFA === 'staff' && u.role !== 'patient');
  if (needMfa && !(u.mfa && u.mfa.enabled)) return 'mfa';
  return null;
}

/* ---------------- realtime ---------------- */
const sockets = new Map();
function notify(uid, payload) {
  const set = sockets.get(uid); if (!set) return;
  const msg = JSON.stringify(payload || { type: 'refresh' });
  for (const ws of set) { try { if (ws.readyState === 1) ws.send(msg); } catch {} }
}
const ping = (...uids) => uids.flat().forEach(u => u && notify(u, { type: 'refresh' }));
/* Everyone allowed to see this patient (care-team doctors and their front desks). Nobody else is told anything. */
function staffFor(p) {
  const team = [...careTeam(p)], out = new Set(team);
  const practices = new Set(team.map(id => (db.get('users', id) || {}).practiceId).filter(Boolean));
  db.filter('users', u => u.role === 'admin' && practices.has(u.practiceId)).forEach(u => out.add(u.id));
  return [...out];
}
const practiceStaff = practiceId => db.filter('users', u => (u.role === 'admin' || u.role === 'clinician') && u.practiceId === practiceId).map(u => u.id);
const pharmacists = () => db.filter('users', u => u.role === 'pharmacist' && !u.disabled).map(u => u.id);
const refreshCare = p => ping(staffFor(p), p.id);

/* ---------------- views (each strips what the viewer must not see) ---------------- */
function rxView(r) { return { ...r, prescriberName: nameOf(r.prescriberId), practiceName: practiceName((db.get('users', r.prescriberId) || {}).practiceId) }; }
function apptView(a, viewer) {
  const p = db.get('users', a.patientId);
  const v = { ...a, patient: { ...brief(p), phone: p && p.phone, email: p && p.email }, clinician: brief(db.get('users', a.clinicianId)), bookedByName: a.bookedBy ? nameOf(a.bookedBy) : null,
    prescriptions: db.filter('prescriptions', r => r.appointmentId === a.id && r.status !== 'cancelled').map(rxView),
    labs: db.filter('labs', l => l.appointmentId === a.id) };
  if (viewer && viewer.role === 'admin') ['note', 'intake', 'summary', 'prescriptions', 'labs', 'dx', 'avs', 'instructions', 'emCode'].forEach(k => delete v[k]);
  if (viewer && viewer.role === 'patient') delete v.adminNote;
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
  return { ...i, patientName: nameOf(i.patientId), visitReason: a ? a.reason : '', visitDate: a ? (a.completedAt || a.start) : i.createdAt, balance: +(i.patientPortion - i.patientPaid).toFixed(2), practiceName: practiceName(i.practiceId) };
}
const adminPatient = p => { const o = publicUser(p); ['conditions', 'allergies', 'meds', 'immunizations', 'vitals'].forEach(k => delete o[k]); return o; };
function grantView(g) { return { ...g, clinicianName: nameOf(g.clinicianId), fromName: g.fromId ? nameOf(g.fromId) : null, clinician: brief(db.get('users', g.clinicianId)) }; }

/* ======================================================================
   AUTHENTICATION
   ====================================================================== */
app.get('/api/health', (req, res) => res.json({ ok: true, storage: db.mode, encryptedAtRest: db.encrypted }));

/* Public directory so patients can choose their doctor when registering (names and specialties only). */
app.get('/api/directory', (req, res) => {
  res.json({ clinicians: db.filter('users', u => u.role === 'clinician' && !u.disabled).map(u => ({ id: u.id, name: u.name, specialty: u.specialty, practiceName: practiceName(u.practiceId) })),
    pharmacies: REF.PHARMACIES, insurers: REF.INSURERS, policy: 'At least 12 characters, with a letter and a number' });
});

const loginLimit = SEC.limiter(30, 15 * 6e4);   // per network; clinics often share one IP, the per-account lockout is the main control
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-' + Date.now(), BCRYPT_COST);

app.post('/api/register', async (req, res) => {
  const w = loginLimit('reg:' + req.ip); if (w) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const b = req.body || {};
  const email = str(b.email, 200).toLowerCase(), name = str(b.name, 120), password = String(b.password || '');
  if (!email || !password || !name) return res.status(400).json({ error: 'Name, email and password are required' });
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  const role = ['clinician', 'pharmacist'].includes(b.role) ? b.role : 'patient';  // front-desk accounts are created by a doctor, never self-registered
  const problem = SEC.passwordProblem(password, { email, name }); if (problem) return res.status(400).json({ error: problem });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });
  if (role === 'clinician' && str(b.staffCode) !== STAFF_CODE) return res.status(403).json({ error: 'Doctor accounts need the verification code issued after licence checks' });
  if (role === 'pharmacist' && str(b.staffCode) !== PHARMACY_CODE) return res.status(403).json({ error: 'Pharmacy accounts need the verification code issued after licence checks' });
  const user = { id: db.id('u'), role, email, name, passHash: await bcrypt.hash(password, BCRYPT_COST), createdAt: Date.now(), passwordChangedAt: Date.now() };
  if (role === 'patient') {
    const doc = db.get('users', b.clinicianId);
    if (!doc || doc.role !== 'clinician' || doc.disabled) return res.status(400).json({ error: 'Choose your doctor' });
    Object.assign(user, { mrn: 'TG-' + (10600 + db.filter('users', u => u.role === 'patient').length + 1), dob: str(b.dob, 10), sex: str(b.sex, 20), phone: str(b.phone, 40),
      insurer: REF.INSURERS.includes(b.insurer) ? b.insurer : 'Self-pay', address: '', primaryClinicianId: doc.id, conditions: [], allergies: [], meds: [], immunizations: [], vitals: [] });
  } else if (role === 'clinician') {
    const pr = db.insert('practices', { id: db.id('pr'), name: str(b.practiceName, 120) || (name.replace(/^Dr\.?\s*/i, '') + ' Practice'), ownerId: user.id, createdAt: Date.now() });
    Object.assign(user, { specialty: str(b.specialty, 80) || 'General Practice', credentials: str(b.credentials, 20) || 'MD', practiceId: pr.id });
  } else {
    if (!REF.PHARMACIES.includes(b.pharmacy)) return res.status(400).json({ error: 'Choose your pharmacy' });
    Object.assign(user, { pharmacy: b.pharmacy, credentials: 'RPh' });
  }
  db.insert('users', user);
  audit(user, 'Created account', role, role === 'patient' ? { patientId: user.id } : {});
  if (role === 'patient') ping(user.primaryClinicianId, staffFor(user));
  createSession(req, res, user);
  res.json({ user: publicUser(user) });
});

app.post('/api/login', async (req, res) => {
  const w = loginLimit('ip:' + req.ip); if (w) return res.status(429).json({ error: 'Too many sign-in attempts from this network. Try again in ' + Math.ceil(w / 60) + ' minutes.' });
  const email = str((req.body || {}).email, 200), password = String((req.body || {}).password || '');
  const user = db.userByEmail(email);
  if (user && user.lockedUntil && user.lockedUntil > Date.now()) {
    audit(user, 'Sign-in blocked (account locked)', '', { flag: 'security' });
    return res.status(423).json({ error: 'This account is locked after too many failed attempts. Try again in ' + Math.ceil((user.lockedUntil - Date.now()) / 6e4) + ' minutes.' });
  }
  const ok = await bcrypt.compare(password, user ? user.passHash : DUMMY_HASH); // compare even when no user, so timing does not reveal accounts
  if (!user || !ok || user.disabled) {
    if (user) {
      user.failedLogins = (user.failedLogins || 0) + 1;
      if (user.failedLogins >= LOCK_AFTER) { user.lockedUntil = Date.now() + LOCK_MS; user.failedLogins = 0; audit(user, 'Account locked', LOCK_AFTER + ' failed sign-ins', { flag: 'security' }); notify(user.id, { type: 'refresh' }); }
      else audit(user, 'Failed sign-in', '', { flag: 'security' });
      db.save();
    }
    return res.status(401).json({ error: user && user.disabled ? 'This account has been disabled. Contact your practice.' : 'Incorrect email or password' });
  }
  user.failedLogins = 0; user.lockedUntil = null;
  if (user.mfa && user.mfa.enabled) {
    const ticket = jwt.sign({ uid: user.id, kind: 'mfa' }, JWT_SECRET, { expiresIn: '5m' });
    db.save();
    return res.json({ mfaRequired: true, ticket });
  }
  audit(user, 'Signed in', '');
  createSession(req, res, user);
  res.json({ user: publicUser(user) });
});

app.post('/api/login/mfa', (req, res) => {
  const w = loginLimit('mfa:' + req.ip); if (w) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
  let t; try { t = jwt.verify(String((req.body || {}).ticket || ''), JWT_SECRET); } catch { return res.status(401).json({ error: 'That sign-in took too long. Please start again.' }); }
  const user = db.get('users', t.uid);
  if (!user || t.kind !== 'mfa' || !user.mfa || !user.mfa.enabled) return res.status(401).json({ error: 'Please start again.' });
  const step = SEC.totpVerify(user.mfa.secret, req.body.code, user.lastTotpStep || 0);
  if (!step) {
    user.failedLogins = (user.failedLogins || 0) + 1;
    if (user.failedLogins >= LOCK_AFTER) { user.lockedUntil = Date.now() + LOCK_MS; user.failedLogins = 0; }
    audit(user, 'Failed two-step code', '', { flag: 'security' }); db.save();
    return res.status(401).json({ error: 'That code is not right. Check the time on your phone and try again.' });
  }
  user.lastTotpStep = step; user.failedLogins = 0;
  audit(user, 'Signed in', 'with two-step verification');
  createSession(req, res, user);
  res.json({ user: publicUser(user) });
});

app.post('/api/logout', (req, res) => {
  const r = readSession(req.cookies[COOKIE]);
  if (r && r.s) { db.remove('sessions', r.s.id); audit(r.u, 'Signed out', ''); }
  res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true });
});
app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user), gate: gateFor(req.user), session: { idleMs: IDLE_MS, startedAt: req.session.createdAt, expiresAt: req.session.createdAt + ABSOLUTE_MS } }));
app.post('/api/session/ping', auth, (req, res) => res.json({ ok: true, idleMs: IDLE_MS }));

app.post('/api/password', auth, async (req, res) => {
  const b = req.body || {}, u = req.user;
  if (!(await bcrypt.compare(String(b.current || ''), u.passHash))) { audit(u, 'Failed password change', '', { flag: 'security' }); return res.status(400).json({ error: 'Your current password is not right' }); }
  const problem = SEC.passwordProblem(b.next, u); if (problem) return res.status(400).json({ error: problem });
  if (await bcrypt.compare(String(b.next), u.passHash)) return res.status(400).json({ error: 'Choose a password you have not used here before' });
  u.passHash = await bcrypt.hash(String(b.next), BCRYPT_COST); u.mustChangePassword = false; u.passwordChangedAt = Date.now();
  // sign out every other session
  db.all('sessions').filter(s => s.uid === u.id && s.id !== req.session.id).forEach(s => db.remove('sessions', s.id));
  audit(u, 'Changed password', '', { flag: 'security' }); db.save();
  res.json({ user: publicUser(u) });
});

/* Two-step verification (TOTP: Google Authenticator, Microsoft Authenticator, 1Password, Authy...) */
app.post('/api/mfa/setup', auth, async (req, res) => {
  const u = req.user; const secret = SEC.newTotpSecret();
  u.mfaPending = { secret, at: Date.now() }; db.save();
  const label = encodeURIComponent('Telecare Grenada:' + u.email);
  const otpauth = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Telecare Grenada')}&algorithm=SHA1&digits=6&period=30`;
  res.json({ secret: secret.match(/.{1,4}/g).join(' '), otpauth, qr: await QRCode.toDataURL(otpauth, { margin: 1, width: 220 }) });
});
app.post('/api/mfa/enable', auth, (req, res) => {
  const u = req.user;
  if (!u.mfaPending || Date.now() - u.mfaPending.at > 15 * 6e4) return res.status(400).json({ error: 'Setup timed out. Please start again.' });
  const step = SEC.totpVerify(u.mfaPending.secret, (req.body || {}).code);
  if (!step) return res.status(400).json({ error: 'That code is not right. Enter the 6-digit code shown in your app.' });
  u.mfa = { enabled: true, secret: u.mfaPending.secret, enabledAt: Date.now() }; u.lastTotpStep = step; delete u.mfaPending;
  audit(u, 'Turned on two-step verification', '', { flag: 'security' }); db.save();
  res.json({ user: publicUser(u) });
});
app.post('/api/mfa/disable', auth, async (req, res) => {
  const u = req.user, b = req.body || {};
  if (REQUIRE_MFA === 'all' || (REQUIRE_MFA === 'staff' && u.role !== 'patient')) return res.status(400).json({ error: 'Two-step verification is required for your account' });
  if (!u.mfa || !u.mfa.enabled) return res.status(400).json({ error: 'Two-step verification is not on' });
  if (!(await bcrypt.compare(String(b.password || ''), u.passHash)) || !SEC.totpVerify(u.mfa.secret, b.code, u.lastTotpStep || 0)) return res.status(400).json({ error: 'Password or code is not right' });
  u.mfa = null; audit(u, 'Turned off two-step verification', '', { flag: 'security' }); db.save();
  res.json({ user: publicUser(u) });
});

/* Patient rights (HIPAA Privacy Rule: right of access; accounting of who viewed the record) */
app.get('/api/me/access-log', auth, PAT, (req, res) => {
  const list = db.all('audit').filter(e => e.patientId === req.user.id && e.uid !== req.user.id).slice(-200).reverse()
    .map(e => { const u = db.get('users', e.uid) || {}; return { at: e.at, action: e.action, who: u.name || 'System', role: u.role || '', where: u.pharmacy || practiceName(u.practiceId) || '', flag: e.flag || null }; });
  res.json({ entries: list });
});
app.get('/api/me/export', auth, PAT, (req, res) => {
  const me = req.user;
  const record = { exportedAt: new Date().toISOString(), patient: publicUser(me),
    careTeam: [...careTeam(me)].map(id => brief(db.get('users', id))),
    visits: db.filter('appointments', a => a.patientId === me.id).map(a => { const v = apptView(a, me); delete v.intake; return v; }),
    results: db.filter('labs', l => l.patientId === me.id && l.status === 'released').map(labView),
    prescriptions: db.filter('prescriptions', r => r.patientId === me.id).map(rxView),
    messages: db.filter('threads', t => t.patientId === me.id), statements: db.filter('invoices', i => i.patientId === me.id).map(invoiceView) };
  audit(me, 'Downloaded own health record', '', { patientId: me.id });
  res.setHeader('Content-Disposition', 'attachment; filename="telecare-health-record.json"');
  res.json(record);
});

/* ======================================================================
   META & SUMMARY
   ====================================================================== */
app.get('/api/meta', auth, (req, res) => {
  const u = req.user;
  const out = { em: REF.EM_CODES, icd: REF.ICD10, pharmacies: REF.PHARMACIES, insurers: REF.INSURERS, coveragePct: REF.COVERAGE_PCT,
    labs: Object.entries(REF.LAB_TESTS).map(([key, t]) => ({ key, name: t.name })), idleMs: IDLE_MS,
    clinicians: (u.role === 'patient' ? bookableClinicians(u) : u.role === 'pharmacist' ? [] : clinicianIdsOf(u.practiceId).map(id => db.get('users', id))).map(brief) };
  if (u.role === 'clinician') out.directory = db.filter('users', x => x.role === 'clinician' && x.id !== u.id && !x.disabled).map(brief);
  if (u.role === 'patient') out.primaryClinicianId = u.primaryClinicianId;
  res.json(out);
});

app.get('/api/summary', auth, (req, res) => {
  const me = req.user;
  if (me.role === 'patient') {
    const inv = db.filter('invoices', i => i.patientId === me.id && i.status === 'open');
    return res.json({
      unreadMessages: db.filter('threads', t => t.patientId === me.id && t.unread && t.unread[me.id]).length,
      newResults: db.filter('labs', l => l.patientId === me.id && l.status === 'released' && !l.viewedByPatient).length,
      balanceDue: +inv.reduce((s, i) => s + (i.patientPortion - i.patientPaid), 0).toFixed(2),
      readyRx: db.filter('prescriptions', r => r.patientId === me.id && r.status === 'sent').length
    });
  }
  if (me.role === 'pharmacist') {
    const open = db.filter('prescriptions', r => r.status === 'sent');
    const orders = new Set(open.map(r => r.orderId));
    return res.json({ openItems: open.length, openOrders: orders.size,
      partial: [...orders].filter(o => db.find('prescriptions', r => r.orderId === o && r.status === 'dispensed')).length });
  }
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const s0 = t0.getTime(), s1 = s0 + DAY;
  const clinIds = clinicianIdsOf(me.practiceId);
  const inv = db.filter('invoices', i => i.practiceId === me.practiceId);
  if (me.role === 'admin') {
    const todays = db.filter('appointments', a => clinIds.includes(a.clinicianId) && a.start >= s0 && a.start < s1 && a.status !== 'cancelled');
    return res.json({ today: todays.length, toCheckIn: todays.filter(a => a.status === 'scheduled').length, checkedIn: todays.filter(a => a.status === 'checked_in').length,
      claimsDenied: inv.filter(i => i.claim.status === 'denied').length, claimsPending: inv.filter(i => i.claim.status === 'submitted').length, openStatements: inv.filter(i => i.status === 'open').length });
  }
  const unread = db.filter('threads', t => t.clinicianId === me.id && t.unread && t.unread[me.id]).length;
  const refills = db.filter('refills', r => r.clinicianId === me.id && r.status === 'pending').length;
  const results = db.filter('labs', l => l.orderedBy === me.id && l.status === 'resulted').length;
  res.json({ unreadMessages: unread, pendingRefills: refills, resultsToReview: results, inbox: unread + refills + results,
    checkedIn: db.filter('appointments', a => a.status === 'checked_in' && a.clinicianId === me.id).length });
});

/* ======================================================================
   PRACTICE (doctor manages their own front desk; nobody sees another practice's staff)
   ====================================================================== */
app.get('/api/practice', auth, STAFF, (req, res) => {
  const pr = db.get('practices', req.user.practiceId);
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const staff = db.filter('users', u => (u.role === 'admin' || u.role === 'clinician') && u.practiceId === req.user.practiceId).map(u => ({
    id: u.id, name: u.name, email: u.email, role: u.role, title: u.title, specialty: u.specialty, disabled: !!u.disabled, mfaEnabled: !!(u.mfa && u.mfa.enabled),
    mustChangePassword: !!u.mustChangePassword, createdAt: u.createdAt, isOwner: pr && pr.ownerId === u.id,
    today: u.role === 'clinician' ? db.filter('appointments', a => a.clinicianId === u.id && a.status !== 'cancelled' && a.start >= t0.getTime() && a.start < t0.getTime() + DAY).length : null }));
  res.json({ practice: pr, staff, isOwner: !!(pr && pr.ownerId === req.user.id) });
});
function ownerOnly(req, res, next) {
  const pr = db.get('practices', req.user.practiceId);
  if (req.user.role !== 'clinician' || !pr || pr.ownerId !== req.user.id) { denied(req, 'practice management'); return res.status(403).json({ error: 'Only the practice doctor can manage staff' }); }
  next();
}
function ownStaff(req, res) {
  const u = db.get('users', req.params.id);
  if (!u || u.role !== 'admin' || u.practiceId !== req.user.practiceId) { denied(req, 'staff account'); res.status(404).json({ error: 'Staff member not found' }); return null; }
  return u;
}
app.post('/api/practice/admins', auth, CLIN, ownerOnly, async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 120), email = str(b.email, 200).toLowerCase();
  if (!name || !validEmail(email)) return res.status(400).json({ error: 'Enter a name and a valid email' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already in use' });
  const temp = SEC.tempPassword();
  const u = db.insert('users', { id: db.id('u'), role: 'admin', name, email, title: str(b.title, 80) || 'Front Desk', practiceId: req.user.practiceId, createdBy: req.user.id,
    passHash: await bcrypt.hash(temp, BCRYPT_COST), mustChangePassword: true, createdAt: Date.now() });
  audit(req.user, 'Created front-desk account', name, { flag: 'security' });
  ping(practiceStaff(req.user.practiceId));
  res.json({ user: publicUser(u), tempPassword: temp });
});
app.post('/api/practice/admins/:id/status', auth, CLIN, ownerOnly, (req, res) => {
  const u = ownStaff(req, res); if (!u) return;
  u.disabled = !!(req.body || {}).disabled; if (u.disabled) revokeSessions(u.id);
  audit(req.user, u.disabled ? 'Disabled front-desk account' : 'Re-enabled front-desk account', u.name, { flag: 'security' }); db.save();
  res.json({ ok: true });
});
app.post('/api/practice/admins/:id/reset', auth, CLIN, ownerOnly, async (req, res) => {
  const u = ownStaff(req, res); if (!u) return;
  const temp = SEC.tempPassword();
  u.passHash = await bcrypt.hash(temp, BCRYPT_COST); u.mustChangePassword = true; u.mfa = null; u.lockedUntil = null; u.failedLogins = 0;
  revokeSessions(u.id);
  audit(req.user, 'Reset front-desk sign-in', u.name, { flag: 'security' }); db.save();
  res.json({ tempPassword: temp });
});

/* ======================================================================
   PATIENTS
   ====================================================================== */
app.get('/api/patients', auth, STAFF, (req, res) => {
  const now = Date.now(), me = req.user, clinIds = clinicianIdsOf(me.practiceId);
  const list = db.filter('users', u => u.role === 'patient' && canAccess(me, u)).map(p => {
    const appts = db.filter('appointments', a => a.patientId === p.id && clinIds.includes(a.clinicianId));
    const next = appts.filter(a => ['scheduled', 'checked_in'].includes(a.status) && a.start >= now - 2 * 36e5).sort((a, b) => a.start - b.start)[0];
    const last = appts.filter(a => a.status === 'done').sort((a, b) => b.completedAt - a.completedAt)[0];
    const balance = db.filter('invoices', i => i.patientId === p.id && i.practiceId === me.practiceId && i.status === 'open').reduce((s, i) => s + i.patientPortion - i.patientPaid, 0);
    const o = { ...brief(p), phone: p.phone, nextVisit: next ? next.start : null, lastVisit: last ? last.completedAt : null, balance: +balance.toFixed(2),
      primaryClinicianName: nameOf(p.primaryClinicianId), access: me.role === 'clinician' ? accessType(me, p) : (clinIds.includes(p.primaryClinicianId) ? 'primary' : 'referral') };
    if (me.role === 'clinician') { o.conditions = (p.conditions || []).map(c => c.name); o.allergies = (p.allergies || []).map(a => a.name); }
    return o;
  }).sort((a, b) => a.name.localeCompare(b.name));
  res.json({ patients: list });
});

app.get('/api/patients/:id', auth, (req, res) => {
  if (req.user.role === 'pharmacist') return res.status(403).json({ error: 'You do not have access to this' });
  const p = patientFor(req, res); if (!p) return;
  if (req.user.role === 'admin') audit(req.user, 'Viewed registration', p.name, { patientId: p.id });
  res.json({ patient: req.user.role === 'admin' ? adminPatient(p) : publicUser(p), careTeam: [...careTeam(p)].map(id => brief(db.get('users', id))) });
});

/* Front desk or doctor registers a patient; the patient is assigned to a doctor in THAT practice. */
app.post('/api/patients', auth, STAFF, async (req, res) => {
  const b = req.body || {}, me = req.user;
  const name = str(b.name, 120), email = str(b.email, 200).toLowerCase();
  if (!name) return res.status(400).json({ error: 'Enter the patient\'s full name' });
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address for the patient portal' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already registered' });
  const clinIds = clinicianIdsOf(me.practiceId);
  const primary = me.role === 'clinician' ? me.id : (clinIds.includes(b.clinicianId) ? b.clinicianId : clinIds[0]);
  if (!primary) return res.status(400).json({ error: 'Your practice has no active doctor' });
  const temp = SEC.tempPassword();
  const user = db.insert('users', { id: db.id('u'), role: 'patient', email, name, passHash: await bcrypt.hash(temp, BCRYPT_COST), mustChangePassword: true, createdAt: Date.now(), registeredBy: me.id,
    mrn: 'TG-' + (10600 + db.filter('users', u => u.role === 'patient').length + 1), dob: str(b.dob, 10), sex: str(b.sex, 20), phone: str(b.phone, 40), address: str(b.address, 160),
    insurer: REF.INSURERS.includes(b.insurer) ? b.insurer : 'Self-pay', policyNo: str(b.policyNo, 40), primaryClinicianId: primary,
    conditions: [], allergies: [], meds: [], immunizations: [], vitals: [] });
  audit(me, 'Registered patient', name + ' (' + user.mrn + ')', { patientId: user.id });
  ping(staffFor(user));
  res.json({ patient: adminPatient(user), tempPassword: temp });
});

app.get('/api/patients/:id/chart', auth, CLIN, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  const how = accessType(req.user, p);
  if (req.query.log !== '0') audit(req.user, 'Opened chart', p.name + (how && how !== 'primary' ? ' (' + how + ')' : ''), { patientId: p.id, flag: how === 'emergency' ? 'emergency' : null });
  res.json({
    patient: publicUser(p), access: how,
    careTeam: [...careTeam(p)].map(id => brief(db.get('users', id))),
    grants: db.filter('referrals', g => g.patientId === p.id).sort((a, b) => b.createdAt - a.createdAt).map(grantView),
    appointments: db.filter('appointments', a => a.patientId === p.id && a.status !== 'cancelled').sort((a, b) => b.start - a.start).map(a => apptView(a, req.user)),
    labs: db.filter('labs', l => l.patientId === p.id).sort((a, b) => b.orderedAt - a.orderedAt).map(labView),
    refills: db.filter('refills', r => r.patientId === p.id).sort((a, b) => b.createdAt - a.createdAt).map(refillView),
    invoices: db.filter('invoices', i => i.patientId === p.id && i.practiceId === req.user.practiceId).sort((a, b) => b.createdAt - a.createdAt).map(invoiceView),
    prescriptions: db.filter('prescriptions', r => r.patientId === p.id && r.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt).map(rxView),
    threads: db.filter('threads', t => t.patientId === p.id && t.clinicianId === req.user.id).sort((a, b) => b.updatedAt - a.updatedAt).map(t => threadView(t, req.user.id))
  });
});

function cleanList(arr, fields) {
  if (!Array.isArray(arr)) return null;
  return arr.slice(0, 100).map(x => { const o = { id: str(x.id, 40) || db.id('c') }; fields.forEach(f => o[f] = str(x[f], 200)); return o; });
}
app.patch('/api/patients/:id', auth, (req, res) => {
  if (req.user.role === 'pharmacist') return res.status(403).json({ error: 'You do not have access to this' });
  const p = patientFor(req, res); if (!p) return;
  const b = req.body || {}, patch = {}, me = req.user;
  if (me.role === 'clinician') {
    const c = cleanList(b.conditions, ['name', 'code', 'since']); if (c) patch.conditions = c;
    const a = cleanList(b.allergies, ['name', 'reaction', 'severity']); if (a) patch.allergies = a;
    const m = cleanList(b.meds, ['name', 'dose', 'freq', 'status']); if (m) patch.meds = m;
    const im = cleanList(b.immunizations, ['name', 'date']); if (im) patch.immunizations = im;
  }
  ['phone', 'address', 'dob', 'sex'].forEach(f => { if (b[f] != null) patch[f] = str(b[f], 160); });
  if (b.insurer != null && REF.INSURERS.includes(b.insurer)) patch.insurer = b.insurer;
  if (b.policyNo != null) patch.policyNo = str(b.policyNo, 40);
  if (b.preferredPharmacy != null && (b.preferredPharmacy === '' || REF.PHARMACIES.includes(b.preferredPharmacy))) patch.preferredPharmacy = b.preferredPharmacy;
  if (me.role === 'admin' && b.name) patch.name = str(b.name, 120);
  db.update('users', p.id, patch);
  audit(me, { clinician: 'Updated chart', admin: 'Updated registration', patient: 'Updated profile' }[me.role], p.name + ': ' + Object.keys(patch).join(', '), { patientId: p.id });
  refreshCare(p);
  const out = db.get('users', p.id);
  res.json({ patient: me.role === 'admin' ? adminPatient(out) : publicUser(out) });
});

app.post('/api/patients/:id/vitals', auth, CLINICAL_PEOPLE, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  const n = (v, lo, hi) => { const x = Number(v); return v !== '' && v != null && Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const b = req.body || {};
  const v = { id: db.id('c'), at: Date.now(), sys: n(b.sys, 60, 260), dia: n(b.dia, 30, 160), hr: n(b.hr, 25, 220), weight: n(b.weight, 2, 400),
    glucose: n(b.glucose, 1, 40), spo2: n(b.spo2, 50, 100), source: req.user.role === 'patient' ? 'patient' : 'clinic' };
  if ([v.sys, v.dia, v.hr, v.weight, v.glucose, v.spo2].every(x => x == null)) return res.status(400).json({ error: 'Enter at least one reading' });
  if ((v.sys == null) !== (v.dia == null)) return res.status(400).json({ error: 'Enter both top and bottom blood pressure numbers' });
  p.vitals = (p.vitals || []).concat(v); db.save();
  audit(req.user, 'Recorded vitals', p.name, { patientId: p.id });
  refreshCare(p);
  res.json({ vital: v });
});

/* ---------------- referrals & emergency access ---------------- */
app.post('/api/patients/:id/referrals', auth, CLIN, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  const to = db.get('users', (req.body || {}).toId), reason = str((req.body || {}).reason, 500);
  if (!to || to.role !== 'clinician' || to.disabled) return res.status(400).json({ error: 'Choose the doctor you are referring to' });
  if (careTeam(p).has(to.id)) return res.status(400).json({ error: to.name + ' is already on this patient\'s care team' });
  if (reason.length < 5) return res.status(400).json({ error: 'Add a reason for the referral' });
  const g = db.insert('referrals', { id: db.id('ref'), type: 'referral', patientId: p.id, clinicianId: to.id, fromId: req.user.id, reason, active: true, createdAt: Date.now(), expiresAt: null });
  audit(req.user, 'Referred patient', p.name + ' to ' + to.name, { patientId: p.id });
  notify(to.id, { type: 'refresh', toast: 'New referral: ' + p.name + ' from ' + req.user.name });
  refreshCare(p);
  res.json({ referral: grantView(g) });
});
app.post('/api/referrals/:id/end', auth, CLIN, (req, res) => {
  const g = db.get('referrals', req.params.id); const p = g && db.get('users', g.patientId);
  if (!g || !g.active || !p || ![g.fromId, g.clinicianId, p.primaryClinicianId].includes(req.user.id)) { denied(req, 'referral'); return res.status(404).json({ error: 'Referral not found' }); }
  const before = staffFor(p);
  g.active = false; g.endedAt = Date.now(); g.endedBy = req.user.id; db.save();
  audit(req.user, g.type === 'emergency' ? 'Ended emergency access' : 'Ended referral', p.name + ', ' + nameOf(g.clinicianId), { patientId: p.id });
  ping(before, p.id);
  res.json({ ok: true });
});
/* Emergency ("break-glass") access, HIPAA 164.312(a)(2)(ii): a doctor who must treat a patient outside
   their care team can open the chart for 24 hours by giving an exact MRN + date of birth and a reason.
   It is flagged in the audit log, the patient's own doctor is alerted, and the patient sees it. */
app.post('/api/emergency-access', auth, CLIN, (req, res) => {
  const b = req.body || {}; const reason = str(b.reason, 500);
  const w = loginLimit('bg:' + req.user.id); if (w) return res.status(429).json({ error: 'Too many attempts' });
  if (reason.length < 15) return res.status(400).json({ error: 'Describe the emergency (at least 15 characters)' });
  const p = db.find('users', u => u.role === 'patient' && u.mrn && u.mrn.toUpperCase() === str(b.mrn, 20).toUpperCase() && u.dob === str(b.dob, 10));
  if (!p) { audit(req.user, 'Emergency access: no match', str(b.mrn, 20), { flag: 'emergency' }); return res.status(404).json({ error: 'No patient matches that MRN and date of birth' }); }
  if (careTeam(p).has(req.user.id)) return res.json({ patientId: p.id, already: true });
  const g = db.insert('referrals', { id: db.id('ref'), type: 'emergency', patientId: p.id, clinicianId: req.user.id, fromId: null, reason, active: true, createdAt: Date.now(), expiresAt: Date.now() + DAY });
  audit(req.user, 'EMERGENCY ACCESS granted', p.name + ': ' + reason, { patientId: p.id, flag: 'emergency' });
  notify(p.primaryClinicianId, { type: 'refresh', toast: 'Emergency access: ' + req.user.name + ' opened ' + p.name + '\'s chart' });
  res.json({ patientId: p.id, grant: grantView(g) });
});

/* ======================================================================
   APPOINTMENTS
   ====================================================================== */
const ACTIVE = ['scheduled', 'checked_in', 'in_progress'];
app.get('/api/availability', auth, (req, res) => {
  if (req.user.role === 'pharmacist') return res.json({ booked: [] });
  const allowed = new Set(bookableClinicians(req.user).map(c => c.id));
  const booked = db.filter('appointments', a => allowed.has(a.clinicianId) && a.status !== 'cancelled' && a.start > Date.now() - DAY).map(a => ({ start: a.start, clinicianId: a.clinicianId }));
  res.json({ booked });
});
app.get('/api/appointments', auth, (req, res) => {
  const me = req.user; let list;
  if (me.role === 'patient') list = db.filter('appointments', a => a.patientId === me.id);
  else if (me.role === 'clinician') list = db.filter('appointments', a => a.clinicianId === me.id);
  else if (me.role === 'admin') { const ids = clinicianIdsOf(me.practiceId); list = db.filter('appointments', a => ids.includes(a.clinicianId)); }
  else list = [];
  res.json({ appointments: list.slice().sort((a, b) => a.start - b.start).map(a => apptView(a, me)) });
});
app.get('/api/appointments/:id', auth, (req, res) => {
  const a = apptFor(req, res); if (!a) return;
  res.json({ appointment: apptView(a, req.user) });
});
app.post('/api/appointments', auth, (req, res) => {
  const b = req.body || {}, me = req.user;
  if (me.role === 'pharmacist') return res.status(403).json({ error: 'You do not have access to this' });
  const patient = me.role === 'patient' ? me : db.get('users', b.patientId);
  if (!patient || patient.role !== 'patient' || !canAccess(me, patient)) return res.status(400).json({ error: 'Choose a patient' });
  const allowed = bookableClinicians(me, patient);
  const clin = allowed.find(c => c.id === b.clinicianId) || (me.role === 'patient' ? allowed.find(c => c.id === patient.primaryClinicianId) || allowed[0] : allowed[0]);
  if (!clin) return res.status(400).json({ error: me.role === 'admin' ? 'This patient is not under a doctor in your practice' : 'No doctor available' });
  const start = Number(b.start);
  if (!Number.isFinite(start) || start < Date.now() - 5 * 6e4 || start > Date.now() + 365 * DAY) return res.status(400).json({ error: 'Choose a time in the future' });
  if (db.find('appointments', a => a.clinicianId === clin.id && a.status !== 'cancelled' && Math.abs(a.start - start) < 30 * 6e4))
    return res.status(409).json({ error: 'That time was just taken. Please choose another.' });
  const intake = {};
  if (b.intake && typeof b.intake === 'object') Object.entries(b.intake).slice(0, 12).forEach(([k, v]) => { intake[str(k, 200)] = str(v, 200); });
  const a = db.insert('appointments', {
    id: db.id('a'), patientId: patient.id, clinicianId: clin.id, start, duration: [15, 20, 30, 40].includes(Number(b.duration)) ? Number(b.duration) : 20,
    visitType: ['Video visit', 'In-person visit', 'Phone visit'].includes(b.visitType) ? b.visitType : 'Video visit', bookedBy: me.id, bookedByRole: me.role, adminNote: me.role === 'patient' ? '' : str(b.adminNote, 500),
    reason: str(b.reason, 300) || 'Consultation', category: str(b.category, 60) || 'General', intake, summary: str(b.summary, 3000), urgent: !!b.urgent,
    status: 'scheduled', note: '', instructions: '', emCode: null, dx: [], followUp: '', avs: null, invoiceId: null, createdAt: Date.now(), completedAt: null
  });
  audit(me, 'Booked appointment', patient.name + ' with ' + clin.name + ', ' + new Date(start).toISOString(), { patientId: patient.id, practiceId: clin.practiceId });
  ping(patient.id, practiceStaff(clin.practiceId));
  if (me.id !== clin.id) notify(clin.id, { type: 'refresh', toast: 'New appointment: ' + patient.name + ', booked by ' + (me.role === 'patient' ? 'the patient' : me.name) });
  res.json({ appointment: apptView(a, me) });
});
app.post('/api/appointments/:id/reschedule', auth, STAFF, (req, res) => {
  const a = apptFor(req, res); if (!a) return;
  if (!['scheduled', 'checked_in'].includes(a.status)) return res.status(400).json({ error: 'Only upcoming visits can be rescheduled' });
  const b = req.body || {}, patient = db.get('users', a.patientId);
  const allowed = bookableClinicians(req.user, patient);
  const clin = b.clinicianId ? allowed.find(c => c.id === b.clinicianId) : db.get('users', a.clinicianId);
  if (!clin || !allowed.some(c => c.id === clin.id)) return res.status(400).json({ error: 'Choose a doctor from your practice' });
  const start = Number(b.start);
  if (!Number.isFinite(start) || start < Date.now() - 5 * 6e4) return res.status(400).json({ error: 'Choose a time in the future' });
  if (db.find('appointments', x => x.id !== a.id && x.clinicianId === clin.id && x.status !== 'cancelled' && Math.abs(x.start - start) < 30 * 6e4))
    return res.status(409).json({ error: 'That time is already booked for ' + clin.name });
  const prevClin = a.clinicianId, prevStart = a.start;
  db.update('appointments', a.id, { start, clinicianId: clin.id, status: 'scheduled', rescheduledAt: Date.now(), rescheduledBy: req.user.id });
  audit(req.user, 'Rescheduled appointment', patient.name + ' to ' + new Date(start).toISOString() + ' with ' + clin.name, { patientId: patient.id });
  ping(patient.id, practiceStaff(clin.practiceId));
  notify(clin.id, { type: 'refresh', toast: 'Appointment moved: ' + patient.name + ', by ' + req.user.name });
  if (prevClin !== clin.id) notify(prevClin, { type: 'refresh', toast: patient.name + ' was moved to ' + clin.name });
  res.json({ appointment: apptView(a, req.user), prevStart });
});
app.post('/api/appointments/:id/checkin', auth, (req, res) => {
  const a = apptFor(req, res); if (!a) return;
  if (req.user.role === 'pharmacist') return res.status(403).json({ error: 'You do not have access to this' });
  if (a.status !== 'scheduled') return res.status(400).json({ error: 'This visit is not waiting for check-in' });
  if (req.user.role === 'patient' && !req.body.consent) return res.status(400).json({ error: 'Please agree to the telehealth consent to check in' });
  const p = db.get('users', a.patientId);
  if (req.body.phone) p.phone = str(req.body.phone, 40);
  if (req.body.insurer && REF.INSURERS.includes(req.body.insurer)) p.insurer = req.body.insurer;
  db.update('appointments', a.id, { status: 'checked_in', checkedInAt: Date.now(), consentAt: req.body.consent ? Date.now() : a.consentAt });
  audit(req.user, 'Checked in', p.name, { patientId: p.id });
  ping(a.patientId, practiceStaff((db.get('users', a.clinicianId) || {}).practiceId));
  if (req.user.id !== a.clinicianId) notify(a.clinicianId, { type: 'refresh', toast: p.name + ' is checked in and ready' });
  res.json({ appointment: apptView(a, req.user) });
});
app.post('/api/appointments/:id/cancel', auth, (req, res) => {
  const a = apptFor(req, res); if (!a) return;
  if (req.user.role === 'clinician' && a.clinicianId !== req.user.id) return res.status(403).json({ error: 'You can only change your own appointments' });
  if (!ACTIVE.includes(a.status)) return res.status(400).json({ error: 'This visit can no longer be cancelled' });
  db.update('appointments', a.id, { status: 'cancelled', cancelledAt: Date.now(), cancelledBy: req.user.id });
  audit(req.user, 'Cancelled appointment', nameOf(a.patientId), { patientId: a.patientId });
  ping(a.patientId, practiceStaff((db.get('users', a.clinicianId) || {}).practiceId));
  if (req.user.id !== a.clinicianId) notify(a.clinicianId, { type: 'refresh', toast: 'Cancelled: ' + nameOf(a.patientId) + ', ' + new Date(a.start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: process.env.TZ || 'America/Grenada' }) });
  res.json({ appointment: apptView(a, req.user) });
});
app.patch('/api/appointments/:id', auth, CLIN, (req, res) => {
  const a = apptFor(req, res, { mustOwn: true }); if (!a) return;
  if (a.status === 'done') return res.status(400).json({ error: 'This visit is signed and locked' });
  const b = req.body || {}, patch = {};
  if (b.note != null) patch.note = str(b.note, 20000);
  if (b.instructions != null) patch.instructions = str(b.instructions, 8000);
  if (b.emCode !== undefined) patch.emCode = REF.EM_CODES[b.emCode] ? b.emCode : null;
  if (Array.isArray(b.dx)) patch.dx = b.dx.filter(c => REF.ICD10.some(x => x.code === c)).slice(0, 12);
  if (b.followUp != null) patch.followUp = str(b.followUp, 40);
  if (b.status && ['scheduled', 'checked_in', 'in_progress'].includes(b.status)) patch.status = b.status;
  db.update('appointments', a.id, patch);
  ping(a.patientId, practiceStaff(req.user.practiceId));
  res.json({ appointment: apptView(a, req.user) });
});
app.post('/api/appointments/:id/complete', auth, CLIN, (req, res) => {
  const a = apptFor(req, res, { mustOwn: true }); if (!a) return;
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
  const p = db.get('users', a.patientId), done = Date.now();
  const rx = db.filter('prescriptions', r => r.appointmentId === a.id && r.status !== 'cancelled');
  const avs = { date: done, clinician: req.user.name, diagnoses: dx.map(c => REF.ICD10.find(x => x.code === c)),
    instructions, medications: rx.map(r => r.name + ', ' + r.directions), followUp, labs: db.filter('labs', l => l.appointmentId === a.id).map(l => l.name) };
  const fee = REF.EM_CODES[code].fee, self = isSelfPay(p), pct = self ? 0 : REF.COVERAGE_PCT;
  const ins = +(fee * pct / 100).toFixed(2), pat = +(fee - ins).toFixed(2);
  const inv = db.insert('invoices', {
    id: db.id('inv'), number: 'INV-' + (1040 + db.all('invoices').length + 1), practiceId: req.user.practiceId, patientId: p.id, appointmentId: a.id, createdAt: done,
    lines: [{ code: code + '-95', desc: REF.EM_CODES[code].desc, amount: fee }], total: fee, payer: self ? 'Self-pay' : p.insurer,
    coveragePct: pct, insurerPortion: ins, patientPortion: pat, patientPaid: 0, status: pat > 0 ? 'open' : 'paid',
    claim: self ? { status: 'n/a' } : { status: 'submitted', submittedAt: done, paidAt: null, paidAmount: 0 }
  });
  db.update('appointments', a.id, { status: 'done', completedAt: done, emCode: code, dx, note, instructions, followUp, avs, invoiceId: inv.id, signedBy: req.user.id });
  audit(req.user, 'Signed visit', p.name + ', ' + code, { patientId: p.id });
  ping(p.id, practiceStaff(req.user.practiceId));
  res.json({ appointment: apptView(a, req.user), invoice: invoiceView(inv) });
});
app.get('/api/appointments/:id/callmessages', auth, CLINICAL_PEOPLE, (req, res) => {
  const a = apptFor(req, res); if (!a) return;
  res.json({ messages: db.filter('callmsgs', m => m.appointmentId === a.id) });
});

/* ======================================================================
   E-PRESCRIBING: every prescription goes straight to the shared pharmacy network
   ====================================================================== */
function sendToPharmacies(rx, prescriber, patient) {
  pharmacists().forEach(id => notify(id, { type: 'refresh', toast: 'New e-prescription from ' + prescriber.name + ': ' + rx.name }));
  ping(patient.id);
}
app.post('/api/appointments/:id/prescriptions', auth, CLIN, (req, res) => {
  const a = apptFor(req, res, { mustOwn: true }); if (!a) return;
  if (a.status === 'done') return res.status(400).json({ error: 'This visit is signed. Use a refill instead.' });
  const b = req.body || {}; const name = str(b.name, 200);
  if (!name) return res.status(400).json({ error: 'Enter the medication name and strength' });
  const p = db.get('users', a.patientId);
  const rx = db.insert('prescriptions', { id: db.id('rx'), orderId: 'ord_' + a.id, appointmentId: a.id, patientId: a.patientId, prescriberId: req.user.id, name,
    directions: str(b.directions, 300) || 'As directed', quantity: str(b.quantity, 60), preferredPharmacy: REF.PHARMACIES.includes(b.pharmacy) ? b.pharmacy : (p.preferredPharmacy || ''),
    source: 'visit', status: 'sent', unavailableAt: [], dispensedBy: null, dispensedPharmacy: null, dispensedAt: null, createdAt: Date.now() });
  if (b.addToList !== false && !(p.meds || []).some(m => (m.name + ' ' + m.dose).toLowerCase().includes(name.toLowerCase().split(' ')[0]))) {
    p.meds = (p.meds || []).concat({ id: db.id('c'), name, dose: '', freq: rx.directions, status: 'active' }); db.save();
  }
  audit(req.user, 'Prescribed (sent to pharmacy network)', name + ' for ' + p.name, { patientId: p.id });
  sendToPharmacies(rx, req.user, p);
  res.json({ prescription: rxView(rx) });
});
app.delete('/api/prescriptions/:id', auth, CLIN, (req, res) => {
  const r = db.get('prescriptions', req.params.id);
  if (!r || r.prescriberId !== req.user.id) { denied(req, 'prescription'); return res.status(404).json({ error: 'Not found' }); }
  if (r.status === 'dispensed') return res.status(409).json({ error: 'Already dispensed at ' + r.dispensedPharmacy + '. Contact the pharmacy.' });
  r.status = 'cancelled'; r.cancelledAt = Date.now(); db.save();
  audit(req.user, 'Cancelled prescription', r.name + ' for ' + nameOf(r.patientId), { patientId: r.patientId });
  pharmacists().forEach(id => notify(id, { type: 'refresh', toast: 'Prescription cancelled by ' + req.user.name + ': ' + r.name }));
  ping(r.patientId);
  res.json({ ok: true });
});
app.get('/api/prescriptions', auth, CLINICAL_PEOPLE, (req, res) => {
  let pid = req.user.id;
  if (req.user.role === 'clinician') { const p = patientFor(req, res, req.query.patientId); if (!p) return; pid = p.id; }
  res.json({ prescriptions: db.filter('prescriptions', r => r.patientId === pid).sort((a, b) => b.createdAt - a.createdAt).map(rxView) });
});

/* ---------------- pharmacy network ---------------- */
function orderView(items) {
  const r0 = items[0], p = db.get('users', r0.patientId) || {}, doc = db.get('users', r0.prescriberId) || {};
  const live = items.filter(i => i.status !== 'cancelled');
  const filled = live.filter(i => i.status === 'dispensed').length;
  return {
    orderId: r0.orderId, createdAt: Math.min(...items.map(i => i.createdAt)), source: r0.source, preferredPharmacy: r0.preferredPharmacy,
    // minimum necessary for safe dispensing: identity, contact, allergies. No diagnoses, notes, results or messages.
    patient: { name: p.name, dob: p.dob, sex: p.sex, mrn: p.mrn, phone: p.phone, allergies: (p.allergies || []).map(a => ({ name: a.name, reaction: a.reaction, severity: a.severity })) },
    prescriber: { name: doc.name, credentials: doc.credentials, practiceName: practiceName(doc.practiceId) },
    status: !live.length ? 'cancelled' : filled === live.length ? 'completed' : filled ? 'partial' : 'open', filled, total: live.length,
    items: items.map(i => ({ id: i.id, name: i.name, directions: i.directions, quantity: i.quantity, status: i.status, dispensedPharmacy: i.dispensedPharmacy,
      dispensedByName: i.dispensedBy ? nameOf(i.dispensedBy) : null, dispensedAt: i.dispensedAt, unavailableAt: i.unavailableAt || [], cancelledAt: i.cancelledAt || null }))
  };
}
app.get('/api/pharmacy/orders', auth, PHARM, (req, res) => {
  const groups = new Map();
  db.all('prescriptions').forEach(r => { if (!groups.has(r.orderId)) groups.set(r.orderId, []); groups.get(r.orderId).push(r); });
  const orders = [...groups.values()].map(orderView).filter(o => o.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt);
  res.json({ orders, pharmacy: req.user.pharmacy });
});
function pharmItem(req, res) {
  const r = db.get('prescriptions', req.params.id);
  if (!r) { res.status(404).json({ error: 'Prescription not found' }); return null; }
  return r;
}
app.post('/api/pharmacy/items/:id/dispense', auth, PHARM, (req, res) => {
  const r = pharmItem(req, res); if (!r) return;
  const b = req.body || {};
  if (!b.verifiedIdentity) return res.status(400).json({ error: 'Confirm you checked the patient\'s name and date of birth' });
  if (r.status === 'cancelled') return res.status(409).json({ error: 'The prescriber cancelled this prescription' });
  if (r.status === 'dispensed') return res.status(409).json({ error: 'Already dispensed at ' + r.dispensedPharmacy + ' (' + new Date(r.dispensedAt).toLocaleString('en-GB', { timeZone: process.env.TZ || 'America/Grenada' }) + ')' });
  // single-threaded event loop: the check above and this write cannot interleave, so an item can never be dispensed twice
  Object.assign(r, { status: 'dispensed', dispensedBy: req.user.id, dispensedPharmacy: req.user.pharmacy, dispensedAt: Date.now(), dispenseNote: str(b.note, 300), quantityDispensed: str(b.quantity, 60) || r.quantity });
  r.unavailableAt = (r.unavailableAt || []).filter(x => x !== req.user.pharmacy);
  db.save();
  const p = db.get('users', r.patientId);
  audit(req.user, 'Dispensed', r.name + ' for ' + (p ? p.name : ''), { patientId: r.patientId });
  pharmacists().forEach(id => notify(id, id === req.user.id ? { type: 'refresh' } : { type: 'refresh', toast: req.user.pharmacy + ' dispensed ' + r.name }));
  notify(r.patientId, { type: 'refresh', toast: r.name + ' was dispensed at ' + req.user.pharmacy });
  ping(r.prescriberId);
  res.json({ ok: true });
});
app.post('/api/pharmacy/items/:id/unavailable', auth, PHARM, (req, res) => {
  const r = pharmItem(req, res); if (!r) return;
  if (r.status !== 'sent') return res.status(409).json({ error: 'This item is no longer open' });
  const set = new Set(r.unavailableAt || []), me = req.user.pharmacy;
  const on = !set.has(me); on ? set.add(me) : set.delete(me);
  r.unavailableAt = [...set]; db.save();
  audit(req.user, on ? 'Marked out of stock' : 'Marked back in stock', r.name, { patientId: r.patientId });
  ping(pharmacists());
  res.json({ ok: true, unavailable: on });
});
app.post('/api/pharmacy/items/:id/undo', auth, PHARM, (req, res) => {
  const r = pharmItem(req, res); if (!r) return;
  const reason = str((req.body || {}).reason, 300);
  if (r.status !== 'dispensed' || r.dispensedPharmacy !== req.user.pharmacy) return res.status(403).json({ error: 'Only the pharmacy that dispensed this item can correct it' });
  if (Date.now() - r.dispensedAt > 30 * 6e4) return res.status(400).json({ error: 'Corrections are only allowed within 30 minutes. Contact the prescriber.' });
  if (reason.length < 5) return res.status(400).json({ error: 'Give a reason for the correction' });
  Object.assign(r, { status: 'sent', dispensedBy: null, dispensedPharmacy: null, dispensedAt: null }); db.save();
  audit(req.user, 'Reversed dispensing', r.name + ': ' + reason, { patientId: r.patientId, flag: 'correction' });
  ping(pharmacists(), r.patientId, r.prescriberId);
  res.json({ ok: true });
});

/* ======================================================================
   LABS
   ====================================================================== */
app.get('/api/labs', auth, CLINICAL_PEOPLE, (req, res) => {
  const me = req.user; let list;
  if (me.role === 'patient') list = db.filter('labs', l => l.patientId === me.id && l.status === 'released');
  else if (req.query.patientId) { const p = patientFor(req, res, req.query.patientId); if (!p) return; list = db.filter('labs', l => l.patientId === p.id); }
  else list = db.filter('labs', l => l.orderedBy === me.id);
  res.json({ labs: list.sort((a, b) => (b.releasedAt || b.resultedAt || b.orderedAt) - (a.releasedAt || a.resultedAt || a.orderedAt)).map(labView) });
});
function labFor(req, res) {
  const l = db.get('labs', req.params.id);
  const ok = l && (req.user.role === 'patient' ? l.patientId === req.user.id && l.status === 'released' : canAccess(req.user, db.get('users', l.patientId)));
  if (!ok) { if (l) denied(req, 'lab result'); res.status(404).json({ error: 'Result not found' }); return null; }
  return l;
}
app.get('/api/labs/:id', auth, CLINICAL_PEOPLE, (req, res) => { const l = labFor(req, res); if (!l) return; if (req.user.role === 'clinician') audit(req.user, 'Viewed result', l.name, { patientId: l.patientId }); res.json({ lab: labView(l) }); });
app.post('/api/labs', auth, CLIN, (req, res) => {
  const b = req.body || {};
  const p = patientFor(req, res, b.patientId); if (!p) return;
  const t = REF.LAB_TESTS[b.test]; if (!t) return res.status(400).json({ error: 'Choose a test' });
  const appt = b.appointmentId ? db.get('appointments', b.appointmentId) : null;
  const l = db.insert('labs', { id: db.id('lab'), patientId: p.id, appointmentId: appt && appt.clinicianId === req.user.id ? appt.id : null, orderedBy: req.user.id, test: b.test, name: t.name,
    status: 'ordered', orderedAt: Date.now(), resultedAt: null, releasedAt: null, results: [], comment: '', viewedByPatient: false });
  audit(req.user, 'Ordered lab', t.name + ' for ' + p.name, { patientId: p.id });
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/result', auth, CLIN, (req, res) => {
  const l = labFor(req, res); if (!l) return;
  if (l.status !== 'ordered') return res.status(400).json({ error: 'Results already received' });
  db.update('labs', l.id, { status: 'resulted', resultedAt: Date.now(), results: REF.simulateLab(l.test, db.get('users', l.patientId)) });
  ping(l.orderedBy);
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/release', auth, CLIN, (req, res) => {
  const l = labFor(req, res); if (!l) return;
  if (l.status !== 'resulted') return res.status(400).json({ error: 'Only received results can be released' });
  db.update('labs', l.id, { status: 'released', releasedAt: Date.now(), comment: str((req.body || {}).comment, 4000), reviewedBy: req.user.id, viewedByPatient: false });
  audit(req.user, 'Released results', l.name + ' to ' + nameOf(l.patientId), { patientId: l.patientId });
  ping(l.patientId, l.orderedBy);
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/viewed', auth, PAT, (req, res) => {
  const l = labFor(req, res); if (!l) return;
  db.update('labs', l.id, { viewedByPatient: true }); res.json({ ok: true });
});

/* ======================================================================
   MESSAGES (patient <-> a doctor on their care team)
   ====================================================================== */
app.get('/api/threads', auth, CLINICAL_PEOPLE, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient' ? db.filter('threads', t => t.patientId === me.id) : db.filter('threads', t => t.clinicianId === me.id && (!req.query.patientId || t.patientId === req.query.patientId));
  res.json({ threads: list.sort((a, b) => b.updatedAt - a.updatedAt).map(t => threadView(t, me.id)) });
});
function threadFor(req, res) {
  const t = db.get('threads', req.params.id);
  const ok = t && (req.user.role === 'patient' ? t.patientId === req.user.id : t.clinicianId === req.user.id);
  if (!ok) { if (t) denied(req, 'message thread'); res.status(404).json({ error: 'Conversation not found' }); return null; }
  return t;
}
app.get('/api/threads/:id', auth, CLINICAL_PEOPLE, (req, res) => {
  const t = threadFor(req, res); if (!t) return;
  if (t.unread && t.unread[req.user.id]) { delete t.unread[req.user.id]; db.save(); }
  res.json({ thread: threadView(t, req.user.id) });
});
app.post('/api/threads', auth, CLINICAL_PEOPLE, (req, res) => {
  const b = req.body || {}, me = req.user;
  const subject = str(b.subject, 140), body = str(b.body, 5000);
  if (!subject || !body) return res.status(400).json({ error: 'Add a subject and a message' });
  const p = me.role === 'patient' ? me : patientFor(req, res, b.patientId); if (!p) return;
  const team = careTeam(p);
  const clinicianId = me.role === 'clinician' ? me.id : (team.has(b.clinicianId) ? b.clinicianId : p.primaryClinicianId);
  if (!team.has(clinicianId)) return res.status(400).json({ error: 'Choose a doctor on your care team' });
  const other = me.role === 'patient' ? clinicianId : p.id, now = Date.now();
  const t = db.insert('threads', { id: db.id('thr'), patientId: p.id, clinicianId, subject, createdAt: now, updatedAt: now,
    messages: [{ id: db.id('m'), fromId: me.id, fromName: me.name, fromRole: me.role, body, at: now }], unread: { [other]: true } });
  audit(me, 'Sent message', subject, { patientId: p.id, practiceId: (db.get('users', clinicianId) || {}).practiceId });
  notify(other, { type: 'refresh', toast: 'New message from ' + me.name });
  res.json({ thread: threadView(t, me.id) });
});
app.post('/api/threads/:id/messages', auth, CLINICAL_PEOPLE, (req, res) => {
  const t = threadFor(req, res); if (!t) return;
  const body = str((req.body || {}).body, 5000); if (!body) return res.status(400).json({ error: 'Type a message' });
  const now = Date.now();
  t.messages.push({ id: db.id('m'), fromId: req.user.id, fromName: req.user.name, fromRole: req.user.role, body, at: now });
  t.updatedAt = now; t.unread = t.unread || {};
  const other = req.user.role === 'patient' ? t.clinicianId : t.patientId;
  t.unread[other] = true; db.save();
  audit(req.user, 'Replied to message', t.subject, { patientId: t.patientId, practiceId: (db.get('users', t.clinicianId) || {}).practiceId });
  notify(other, { type: 'refresh', toast: 'New message from ' + req.user.name });
  res.json({ thread: threadView(t, req.user.id) });
});

/* ======================================================================
   REFILLS (go to the doctor who prescribed, or the patient's primary doctor)
   ====================================================================== */
app.get('/api/refills', auth, CLINICAL_PEOPLE, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient' ? db.filter('refills', r => r.patientId === me.id) : db.filter('refills', r => r.clinicianId === me.id);
  res.json({ refills: list.slice().sort((a, b) => b.createdAt - a.createdAt).map(refillView) });
});
app.post('/api/refills', auth, PAT, (req, res) => {
  const b = req.body || {}; const medication = str(b.medication, 200), me = req.user;
  if (!medication) return res.status(400).json({ error: 'Choose a medication' });
  if (db.find('refills', r => r.patientId === me.id && r.status === 'pending' && r.medication.toLowerCase() === medication.toLowerCase()))
    return res.status(409).json({ error: 'You already have a refill request pending for this medication' });
  const first = medication.toLowerCase().split(' ')[0], team = careTeam(me);
  const prior = db.filter('prescriptions', r => r.patientId === me.id && r.name.toLowerCase().startsWith(first) && team.has(r.prescriberId)).sort((a, b) => b.createdAt - a.createdAt)[0];
  const clinicianId = prior ? prior.prescriberId : me.primaryClinicianId;
  const r = db.insert('refills', { id: db.id('rf'), patientId: me.id, clinicianId, medication, pharmacy: REF.PHARMACIES.includes(b.pharmacy) ? b.pharmacy : '',
    note: str(b.note, 500), status: 'pending', createdAt: Date.now(), decidedAt: null, decisionNote: '' });
  audit(me, 'Requested refill', medication, { patientId: me.id, practiceId: (db.get('users', clinicianId) || {}).practiceId });
  notify(clinicianId, { type: 'refresh', toast: 'Refill request from ' + me.name });
  res.json({ refill: refillView(r) });
});
app.post('/api/refills/:id/decide', auth, CLIN, (req, res) => {
  const r = db.get('refills', req.params.id);
  if (!r || r.clinicianId !== req.user.id) { if (r) denied(req, 'refill'); return res.status(404).json({ error: 'Not found' }); }
  if (r.status !== 'pending') return res.status(400).json({ error: 'This request was already handled' });
  const decision = (req.body || {}).decision;
  if (!['approved', 'denied'].includes(decision)) return res.status(400).json({ error: 'Approve or deny the request' });
  db.update('refills', r.id, { status: decision, decidedAt: Date.now(), decisionNote: str(req.body.note, 500), decidedBy: req.user.id });
  const p = db.get('users', r.patientId);
  if (decision === 'approved') {
    const rx = db.insert('prescriptions', { id: db.id('rx'), orderId: 'ord_' + r.id, appointmentId: null, patientId: r.patientId, prescriberId: req.user.id, name: r.medication,
      directions: 'Continue as previously prescribed', quantity: str(req.body.quantity, 60) || '90 days', preferredPharmacy: r.pharmacy || p.preferredPharmacy || '', source: 'refill',
      status: 'sent', unavailableAt: [], dispensedBy: null, dispensedPharmacy: null, dispensedAt: null, createdAt: Date.now() });
    sendToPharmacies(rx, req.user, p);
  }
  audit(req.user, decision === 'approved' ? 'Approved refill (sent to pharmacy network)' : 'Denied refill', r.medication + ' for ' + p.name, { patientId: r.patientId });
  notify(r.patientId, { type: 'refresh', toast: 'Your refill for ' + r.medication + ' was ' + decision });
  res.json({ refill: refillView(r) });
});

/* ======================================================================
   BILLING (practice-scoped)
   ====================================================================== */
app.get('/api/invoices', auth, (req, res) => {
  const me = req.user;
  if (me.role === 'pharmacist') return res.json({ invoices: [] });
  const list = me.role === 'patient' ? db.filter('invoices', i => i.patientId === me.id) : db.filter('invoices', i => i.practiceId === me.practiceId);
  res.json({ invoices: list.slice().sort((a, b) => b.createdAt - a.createdAt).map(invoiceView) });
});
function invoiceFor(req, res) {
  const i = db.get('invoices', req.params.id);
  const ok = i && (req.user.role === 'patient' ? i.patientId === req.user.id : (req.user.role !== 'pharmacist' && i.practiceId === req.user.practiceId));
  if (!ok) { if (i) denied(req, 'invoice'); res.status(404).json({ error: 'Statement not found' }); return null; }
  return i;
}
app.post('/api/invoices/:id/pay', auth, only('patient', 'admin'), (req, res) => {
  const i = invoiceFor(req, res); if (!i) return;
  if (i.status === 'paid') return res.status(400).json({ error: 'This statement is already paid' });
  db.update('invoices', i.id, { patientPaid: i.patientPortion, status: 'paid', paidAt: Date.now() });
  audit(req.user, req.user.role === 'admin' ? 'Recorded front-desk payment (' + (str((req.body || {}).method, 20) || 'cash') + ')' : 'Paid statement (demo)', i.number, { patientId: i.patientId, practiceId: i.practiceId });
  ping(i.patientId, practiceStaff(i.practiceId));
  res.json({ invoice: invoiceView(i) });
});
app.post('/api/invoices/:id/claim', auth, STAFF, (req, res) => {
  const i = invoiceFor(req, res); if (!i) return;
  const action = (req.body || {}).action;
  if (i.claim.status === 'n/a') return res.status(400).json({ error: 'Self-pay visits have no insurance claim' });
  if (action === 'pay' && i.claim.status === 'submitted') i.claim = { ...i.claim, status: 'paid', paidAt: Date.now(), paidAmount: i.insurerPortion };
  else if (action === 'deny' && i.claim.status === 'submitted') i.claim = { ...i.claim, status: 'denied', deniedAt: Date.now() };
  else if (action === 'resubmit' && i.claim.status === 'denied') i.claim = { ...i.claim, status: 'submitted', submittedAt: Date.now() };
  else return res.status(400).json({ error: 'That action does not apply to this claim' });
  db.save();
  audit(req.user, { pay: 'Posted insurer payment', deny: 'Recorded claim denial', resubmit: 'Resubmitted claim' }[action], i.number, { patientId: i.patientId });
  ping(practiceStaff(i.practiceId));
  res.json({ invoice: invoiceView(i) });
});
app.get('/api/reports', auth, STAFF, (req, res) => {
  const now = Date.now(), since = now - 30 * DAY, me = req.user, clinIds = clinicianIdsOf(me.practiceId);
  const inv = db.filter('invoices', i => i.practiceId === me.practiceId);
  const recent = inv.filter(i => i.createdAt >= since);
  const sum = (arr, f) => +arr.reduce((s, x) => s + f(x), 0).toFixed(2);
  const byCode = {};
  inv.forEach(i => { const c = i.lines[0].code.split('-')[0]; byCode[c] = byCode[c] || { code: c, count: 0, amount: 0 }; byCode[c].count++; byCode[c].amount += i.total; });
  const done = db.filter('appointments', a => a.status === 'done' && clinIds.includes(a.clinicianId));
  const byDay = [];
  for (let d = 13; d >= 0; d--) { const s = new Date(now - d * DAY); s.setHours(0, 0, 0, 0); const e = s.getTime() + DAY; byDay.push({ day: s.getTime(), visits: done.filter(a => a.completedAt >= s.getTime() && a.completedAt < e).length }); }
  res.json({ charges30: sum(recent, i => i.total), collected: sum(inv, i => (i.claim.paidAmount || 0) + i.patientPaid),
    arInsurance: sum(inv.filter(i => i.claim.status === 'submitted'), i => i.insurerPortion), arPatient: sum(inv.filter(i => i.status === 'open'), i => i.patientPortion - i.patientPaid),
    denied: inv.filter(i => i.claim.status === 'denied').length, visits30: done.filter(a => a.completedAt >= since).length,
    byCode: Object.values(byCode).sort((a, b) => a.code.localeCompare(b.code)), byDay });
});

/* ======================================================================
   AUDIT (each practice or pharmacy sees only its own trail)
   ====================================================================== */
app.get('/api/activity', auth, only('clinician', 'admin', 'pharmacist'), (req, res) => {
  const me = req.user;
  const mine = me.role === 'pharmacist' ? e => e.pharmacy === me.pharmacy : e => e.practiceId === me.practiceId;
  const list = db.all('audit').filter(mine).slice(-60).reverse().map(e => ({ at: e.at, action: e.action, detail: e.detail, flag: e.flag || null, who: nameOf(e.uid) }));
  res.json({ activity: list, integrity: db.verifyAudit() });
});

/* ======================================================================
   static frontend + error handling
   ====================================================================== */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
// never leak stack traces or data in errors
app.use((err, req, res, next) => { console.error('Request error:', err && err.type ? err.type : (err && err.message)); res.status(err && err.status === 413 ? 413 : 500).json({ error: err && err.status === 413 ? 'Request too large' : 'Something went wrong' }); });

/* ======================================================================
   WebSocket: live updates, in-call chat and WebRTC signalling
   ====================================================================== */
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024,
  verifyClient: ({ req }) => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } } });
const rooms = new Map();
function wsUser(req) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  const r = m && readSession(decodeURIComponent(m[1]));
  return r && r.u && !gateFor(r.u) ? r : null;
}
wss.on('connection', (ws, req) => {
  const r = wsUser(req);
  if (!r) { ws.close(4001, 'unauthorized'); return; }
  const user = r.u; ws.sid = r.s.id;
  ws.uid = user.id; ws.room = null; ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  if (!sockets.has(user.id)) sockets.set(user.id, new Set());
  sockets.get(user.id).add(ws);
  ws.send(JSON.stringify({ type: 'hello' }));
  ws.on('message', raw => {
    if (!db.get('sessions', ws.sid)) { ws.close(4001, 'signed out'); return; }   // session ended: drop the socket
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'join') {
      const a = db.get('appointments', m.appointmentId);
      // only the patient and the treating doctor may enter a visit room
      if (!a || !((user.role === 'patient' && a.patientId === user.id) || (user.role === 'clinician' && a.clinicianId === user.id))) return;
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
      const out = JSON.stringify({ type: m.type, sdp: m.sdp, candidate: m.candidate, body: m.type === 'chat' ? str(m.body, 2000) : undefined, fromRole: user.role, fromName: user.name });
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
setInterval(() => {
  wss.clients.forEach(ws => { if (!ws.isAlive || !db.get('sessions', ws.sid)) return ws.terminate(); ws.isAlive = false; try { ws.ping(); } catch {} });
}, 30000);

db.ready.then(() => server.listen(PORT, () => {
  const pw = require('./seed').DEMO_PASSWORD;
  console.log(`\n  Telecare Grenada running:  http://localhost:${PORT}\n`);
  console.log('  Demo logins (password: ' + pw + ')');
  console.log('    Doctors    : dr.shah@telecare.gd, dr.mitchell@telecare.gd');
  console.log('    Front desk : admin@telecare.gd (Dr. Shah), admin.mitchell@telecare.gd (Dr. Mitchell)');
  console.log('    Pharmacies : pharmacy@telecare.gd, pharmacy2@telecare.gd');
  console.log('    Patients   : marcus@demo.gd, jamila@demo.gd, ruth@demo.gd, denzil@demo.gd');
  console.log('  Two-step verification required for: ' + REQUIRE_MFA + '\n');
})).catch(e => { console.error('Could not open the database:', e.message); process.exit(1); });

let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => {
  if (stopping) return; stopping = true;
  console.log('Saving data and shutting down…');
  try { await db.close(); } catch (e) { console.error(e.message); }
  process.exit(0);
});
