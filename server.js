/*
 * Telecare Grenada: telemedicine platform server (v5).
 *
 * Workspaces: patient portal, doctor workspace, front desk, pharmacy network, and the platform owner's console.
 *
 * Access model (minimum necessary):
 *   - The PLATFORM OWNER approves, rejects, revokes and reinstates doctors and pharmacies after checking their
 *     uploaded certificates. The owner runs the platform but cannot open patient records.
 *   - Each DOCTOR runs a practice, sets their own fees, working hours and time off, and invites/removes their own front-desk staff.
 *   - Each PHARMACY (its manager account) invites/removes the pharmacists who work there.
 *   - A patient's CARE TEAM is their primary doctor plus doctors they were referred to (or, for 24 hours, a doctor
 *     using logged emergency access). A doctor can also be given READ-ONLY access to a patient file for a set time.
 *   - FRONT DESK sees demographics, insurance/ID documents, scheduling and billing for their own practice.
 *   - PHARMACISTS see every e-prescription in the network with only what dispensing needs.
 *   - PATIENTS see only their own record.
 * Every workflow event creates an in-app notification and a privacy-safe email (see mailer.js).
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
const mailer = require('./mailer');
const SAMPLE = require('./sample')(db);
const VIDEO = require('./video');
const SCHED = require('./schedule');
const BETA = require('./beta');
const ICD = require('./icd');
const ICD_DEFAULT = ['9', '10', '11'].includes(process.env.ICD_SYSTEM) && (process.env.ICD_SYSTEM !== '11' || ICD.icd11On) ? process.env.ICD_SYSTEM : '10';   // coding system doctors see by default
SEC.setVideoOrigin(VIDEO.origin, VIDEO.connect);

const PORT = process.env.PORT || 4000;
const PROD = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || (PROD ? null : 'telecare-dev-secret-change-me');
if (!JWT_SECRET) { console.error('JWT_SECRET must be set in production.'); process.exit(1); }
const BASE_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || ('http://localhost:' + PORT)).replace(/\/$/, '');
const REQUIRE_MFA = process.env.REQUIRE_MFA || 'off';   // 'off' | 'staff' | 'all'
const IDLE_MS = (Number(process.env.SESSION_IDLE_MINUTES) || 15) * 6e4;
const ABSOLUTE_MS = 12 * 36e5;
const LOCK_AFTER = 5, LOCK_MS = 15 * 6e4;
const BCRYPT_COST = 12;
const DAY = 864e5;
const COOKIE = 'tc_sid';
const DEVICE_COOKIE = 'tc_dev';
/* Closed beta: every self sign-up waits for the owner's approval; BETA_APPROVAL=off lets patients in straight away. */
const BETA_APPROVAL = process.env.BETA_APPROVAL !== 'off';
const BETA_CAP = Number(process.env.BETA_CAP) || 100;                    // most approved beta testers (patients) at one time
const BETA_TERMS_ALL = process.env.BETA_TERMS_ALL === 'on';               // also ask accounts created before the notice to accept it
const WATERMARK = process.env.WATERMARK !== 'off';                        // faint account watermark on every signed-in screen
const MAX_SESSIONS = Number(process.env.MAX_SESSIONS) || 3;               // devices signed in at once per account
const USER_RATE = Number(process.env.USER_RATE_PER_MIN) || 240;           // requests per minute per account before it is treated as scraping
const MAX_UPLOAD = 8 * 1024 * 1024, MAX_AVATAR = 2 * 1024 * 1024;
/* Beta: certificates and registration numbers are optional. Set REQUIRE_CERTIFICATES=true before launch. */
const REQUIRE_CERTS = process.env.REQUIRE_CERTIFICATES === 'true';
/* Video relay: STUN finds a direct path; a TURN relay is needed when either side is on a mobile network or strict Wi-Fi.
   Set TURN_URL (comma-separated, e.g. turn:global.relay.metered.ca:80,turns:global.relay.metered.ca:443), TURN_USERNAME, TURN_CREDENTIAL. */
const STUN = { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] };
/* Video relay (TURN), in order of preference:
   1. TURN_CREDENTIALS_URL: a Metered (or compatible) URL that returns an iceServers list, e.g.
      https://YOURAPP.metered.live/api/v1/turn/credentials?apiKey=KEY  (free account: 20 GB a month)
   2. TURN_URL + TURN_USERNAME + TURN_CREDENTIAL: any fixed TURN server
   Without either, only direct connections are tried, which fail on many mobile and strict networks. */
let iceCache = { at: 0, list: null };
async function iceServers() {
  if (process.env.TURN_CREDENTIALS_URL) {
    if (iceCache.list && Date.now() - iceCache.at < 30 * 6e4) return iceCache.list;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(process.env.TURN_CREDENTIALS_URL, { signal: ctl.signal }).finally(() => clearTimeout(t));
      const list = await r.json();
      if (Array.isArray(list) && list.length) { iceCache = { at: Date.now(), list: [STUN, ...list] }; return iceCache.list; }
      console.error('TURN credentials: unexpected answer', r.status);
    } catch (e) { console.error('TURN credentials:', e.message); }
    if (iceCache.list) return iceCache.list;
  }
  if (process.env.TURN_URL) return [STUN, { urls: process.env.TURN_URL.split(',').map(x => x.trim()).filter(Boolean), username: process.env.TURN_USERNAME || '', credential: process.env.TURN_CREDENTIAL || '' }];
  return [STUN];
}

/* BUILD changes whenever the app's files change; open pages compare it and reload themselves onto the new version */
const BUILD = (() => { const h = require('crypto').createHash('sha1'); for (const f of ['app.js', 'portal.js', 'hospital.js', 'care.js', 'hours.js', 'icd.js', 'styles.css', 'index.html']) { try { h.update(require('fs').readFileSync(path.join(__dirname, 'public', f))); } catch {} } return h.digest('hex').slice(0, 10); })();
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

/* ---------------- transport + headers ---------------- */
app.use((req, res, next) => {
  if (PROD && req.headers['x-forwarded-proto'] === 'http') return res.redirect(301, 'https://' + req.headers.host + req.originalUrl);
  next();
});
app.use(SEC.headers);
app.use((req, res, next) => { res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex'); next(); });   // closed beta: keep it out of search engines
app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
app.use(/^\/api\/patients\/[^/]+\/fhir\/preview$/, express.json({ limit: '6mb' }));   // FHIR files can be large
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());
app.use('/api', (req, res, next) => {   // CSRF: state-changing calls must come from our own origin
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ error: 'Cross-site request blocked' }); } catch { return res.status(403).json({ error: 'Cross-site request blocked' }); } }
  else if (site && site !== 'same-origin' && site !== 'none') return res.status(403).json({ error: 'Cross-site request blocked' });
  next();
});
const apiLimit = SEC.limiter(600, 60e3);
/* Hospital administrators, nurses and IT staff reach only the endpoints made for them (default deny). */
const HOSP_OPEN = [/^\/(health|directory|register|login|login\/mfa|logout|session\/ping|password|password\/forgot|meta|summary|me|me\/email|me\/avatar|client-error|terms|terms\/accept|beta\/status)$/, /^\/token\//, /^\/mfa\//, /^\/notifications(\/read)?$/, /^\/users\/[^/]+\/avatar$/, /^\/hospital\//];
/* nurses also read the full patient file and its documents; hospital admissions staff only book (no billing, documents or activity) */
const NURSE_OPEN = [/^\/patients\/[^/]+\/file(\.pdf)?$/, /^\/documents\/[^/]+\/file$/, /^\/procedures/];
const DESK_OPEN = [/^\/appointments/, /^\/availability$/, /^\/patients$/, /^\/patients\/[^/]+$/, /^\/procedures/];
app.use('/api', (req, res, next) => {
  const c = req.cookies && req.cookies[COOKIE], s = c && db.get('sessions', SEC.hashToken(c)), u = s && db.get('users', s.uid);
  const extra = u && u.role === 'nurse' ? NURSE_OPEN : [];
  if (u && (require('./hospital').HOSP_ROLES.includes(u.role) && !HOSP_OPEN.concat(extra).some(rx => rx.test(req.path)) || hospitalDesk(u) && !HOSP_OPEN.concat(DESK_OPEN).some(rx => rx.test(req.path)))) {
    audit(u, 'Access denied', 'role-restricted endpoint ' + req.path, { flag: 'denied' });
    return res.status(403).json({ error: 'You do not have access to this' });
  }
  next();
});
app.use('/api', (req, res, next) => { const w = apiLimit(req.ip); if (w) { res.setHeader('Retry-After', w); return res.status(429).json({ error: 'Too many requests. Please slow down.' }); } next(); });

/* ---------------- helpers ---------------- */
const str = (v, max = 2000) => String(v == null ? '' : v).trim().slice(0, max);
const money = n => 'EC$' + Number(n || 0).toFixed(2);
const SECRET_FIELDS = ['passHash', 'mfa', 'mfaPending', 'failedLogins', 'lockedUntil', 'lastTotpStep', 'knownDevices', 'termsIpHash', 'termsUa'];
const validEmail = e => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e);
const nameOf = id => { const u = db.get('users', id); if (u) return u.name; const s = id && String(id).startsWith('sys_') && db.get('systems', id); return s ? s.name + ' (connected system)' : 'Unknown'; };
const isSelfPay = p => /self|out of pocket/i.test((p && p.insurer) || 'Self-pay');
const fmtWhen = t => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: process.env.TZ || 'America/Grenada' });

/* organisations: a doctor's practice or a pharmacy business */
const practiceOf = u => u && u.practiceId ? db.get('practices', u.practiceId) : null;
const pharmacyOf = u => u && u.pharmacyId ? db.get('pharmacies', u.pharmacyId) : null;
const PRACTICE_ROLES = ['clinician', 'admin', 'nurse', 'hospadmin', 'itstaff'];   // nurse, hospadmin and itstaff work for a hospital (see hospital.js)
const orgOf = u => u ? (u.role === 'pharmacist' ? pharmacyOf(u) : PRACTICE_ROLES.includes(u.role) ? practiceOf(u) : null) : null;
const isOrgOwner = u => { const o = orgOf(u); return !!(o && o.ownerId === u.id); };
const practiceName = pid => { const p = db.get('practices', pid); return p ? p.name : ''; };
/* a provider (doctor, front desk, pharmacist) can work only while they AND their organisation are active */
/* owner holds on any single account: 'suspended' (a pause, optionally until a date) or 'revoked' (access ended) */
const holdOf = u => { const x = u && u.accessHold; if (!x) return null; if (x.kind === 'suspended' && x.until && x.until <= Date.now()) return null; return x; };
const activeUser = u => !!u && u.status === 'active' && !u.disabled && !holdOf(u) && (u.role === 'patient' || u.role === 'owner' || (orgOf(u) && orgOf(u).status === 'approved'));
const clinicianIdsOf = practiceId => db.filter('users', u => u.role === 'clinician' && u.practiceId === practiceId && activeUser(u)).map(u => u.id);
const approvedPharmacies = () => db.filter('pharmacies', p => p.status === 'approved' && !p.government);
/* hospital doctors' prescriptions go to their hospital's government pharmacy only; everyone else's go to the private network */
const govPharmacyOf = rx => { const d = rx && db.get('users', rx.prescriberId), pr = d && d.practiceId && db.get('practices', d.practiceId); return pr && pr.kind === 'hospital' && pr.pharmacyId ? pr.pharmacyId : null; };
const pharmSees = (u, rx) => { const to = govPharmacyOf(rx); return to ? u.pharmacyId === to : !(pharmacyOf(u) || {}).government; };
const pharmacyNames = () => { const n = approvedPharmacies().map(p => p.name); return n.length ? n : REF.PHARMACIES; };

/* doctor-set fees */
const DEFAULT_FEES = () => ({ visits: [
  { code: '99212', label: 'Brief consultation', amount: 80 }, { code: '99213', label: 'Standard consultation', amount: 100 },
  { code: '99214', label: 'Extended consultation', amount: 140 }, { code: '99215', label: 'Complex consultation', amount: 190 }],
  defaultCode: '99213', extras: [{ id: 'x1', label: 'Medical certificate or sick note', amount: 40 }, { id: 'x2', label: 'Referral letter', amount: 30 }],
  home: { offered: true, amount: 100, area: '' } });
const feesOf = c => { const f = (c && c.fees) || DEFAULT_FEES(); if (!f.home) f.home = DEFAULT_FEES().home; return f; };
const homeOf = c => { const h = feesOf(c).home; return { offered: !!h.offered, amount: h.amount, area: h.area || '' }; };
const visitFee = (c, code) => { const f = feesOf(c), v = f.visits.find(x => x.code === code); return v ? v.amount : (REF.EM_CODES[code] ? REF.EM_CODES[code].fee : 0); };
const consultFee = c => visitFee(c, feesOf(c).defaultCode || '99213');

function avatarUrl(u) { return u && u.avatarId ? '/api/users/' + u.id + '/avatar?v=' + u.avatarId.slice(-6) : null; }
function publicUser(u) {
  if (!u) return null;
  const o = { ...u }; SECRET_FIELDS.forEach(k => delete o[k]);
  o.mfaEnabled = !!(u.mfa && u.mfa.enabled);
  o.avatar = avatarUrl(u);
  const org = orgOf(u);
  if (org) { o.orgName = org.name; o.orgStatus = org.status; o.isOrgOwner = org.ownerId === u.id; o.orgKind = org.government ? 'government' : (org.kind || ''); }
  if (u.practiceId) o.practiceName = practiceName(u.practiceId);
  if (u.facilityId) { const f = db.get('facilities', u.facilityId); if (f) o.facilityName = f.name; }
  return o;
}
const brief = u => u ? { id: u.id, name: u.name, role: u.role, mrn: u.mrn, dob: u.dob, sex: u.sex, insurer: u.insurer, specialty: u.specialty, credentials: u.credentials,
  practiceId: u.practiceId, practiceName: practiceName(u.practiceId), avatar: avatarUrl(u), consultFee: u.role === 'clinician' ? consultFee(u) : undefined, home: u.role === 'clinician' ? homeOf(u) : undefined } : null;

function audit(user, action, detail, meta = {}) {
  const m = { ...meta };
  if (user && PRACTICE_ROLES.includes(user.role)) m.practiceId = m.practiceId || user.practiceId;
  if (user && user.role === 'pharmacist') m.pharmacy = m.pharmacy || user.pharmacy;
  return db.log(user ? user.id : null, action, detail, m);
}

/* ---------------- care team & access control ---------------- */
const activeGrants = pid => db.filter('referrals', g => g.patientId === pid && g.active && (!g.expiresAt || g.expiresAt > Date.now()));
/* care team = doctors who may treat (write). Read-only "file shares" are excluded. */
function careTeam(p) {
  const s = new Set(); if (!p) return s;
  if (p.primaryClinicianId) s.add(p.primaryClinicianId);
  activeGrants(p.id).filter(g => g.type !== 'share').forEach(g => s.add(g.clinicianId));
  return s;
}
function accessType(u, p) {
  if (!u || !p) return null;
  if (p.primaryClinicianId === u.id) return 'primary';
  const gs = activeGrants(p.id).filter(x => x.clinicianId === u.id);
  return (gs.find(g => g.type !== 'share') || gs[0] || {}).type || null;
}
function canAccess(u, p) {   // READ access
  if (!u || !p || p.role !== 'patient' || !activeUser(u)) return false;
  if (u.role === 'patient') return u.id === p.id;
  if (u.role === 'clinician') return !!accessType(u, p);
  if (u.role === 'admin' || u.role === 'nurse') { const team = careTeam(p); return clinicianIdsOf(u.practiceId).some(id => team.has(id)); }
  if (u.role === 'pharmacist') return !!(pharmacyOf(u) || {}).government && !!db.find('prescriptions', r => r.patientId === p.id && govPharmacyOf(r) === u.pharmacyId);
  return false;
}
const canTreat = (u, p) => u && u.role === 'clinician' && careTeam(p).has(u.id);   // WRITE access for doctors
function denied(req, what) { audit(req.user, 'Access denied', what + ' ' + (req.params.id || ''), { flag: 'denied' }); }
function patientFor(req, res, id, { write } = {}) {
  const p = db.get('users', id || req.params.id);
  const ok = p && p.role === 'patient' && canAccess(req.user, p) && (!write || req.user.role !== 'clinician' || canTreat(req.user, p));
  if (!ok) {
    if (p && p.role === 'patient' && write && canAccess(req.user, p)) { res.status(403).json({ error: 'You have read-only access to this patient file' }); return null; }
    if (p) denied(req, 'patient record'); res.status(404).json({ error: 'Patient not found' }); return null;
  }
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
function bookableClinicians(u, patient) {
  if (u.role === 'patient') {   // any verified doctor; the preferred doctor first
    const all = db.filter('users', c => c.role === 'clinician' && activeUser(c));
    return all.sort((a, b) => (b.id === u.primaryClinicianId) - (a.id === u.primaryClinicianId) || a.name.localeCompare(b.name));
  }
  if (u.role === 'admin') { const team = patient ? careTeam(patient) : null; return clinicianIdsOf(u.practiceId).filter(id => !team || team.has(id)).map(id => db.get('users', id)); }
  if (u.role === 'clinician') return [u];
  return [];
}

/* ---------------- roles ---------------- */
const only = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : (denied(req, 'role-restricted endpoint ' + req.path), res.status(403).json({ error: 'You do not have access to this' }));
const CLIN = only('clinician'), PAT = only('patient'), STAFF = only('clinician', 'admin'), PHARM = only('pharmacist'), OWNER = only('owner');
const CLINICAL_PEOPLE = only('clinician', 'patient');
const RECORD_READERS = only('clinician', 'nurse', 'pharmacist');   // the full patient file (read only for nurses and the government pharmacy)
const hospitalDesk = u => u && u.role === 'admin' && (db.get('practices', u.practiceId) || {}).kind === 'hospital';

/* ---------------- sessions ---------------- */
function sessionCookie(res, token, req) { res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: !!req.secure, path: '/' }); }
function createSession(req, res, user) {
  const token = SEC.newToken(), now = Date.now();
  db.insert('sessions', { id: SEC.hashToken(token), uid: user.id, createdAt: now, lastSeen: now, ua: str(req.headers['user-agent'], 160) });
  db.all('sessions').filter(s => now - s.lastSeen > IDLE_MS || now - s.createdAt > ABSOLUTE_MS).forEach(s => db.remove('sessions', s.id));
  /* one person, a few devices: the oldest sign-ins end when an account is open on too many devices at once (stops shared logins) */
  const mine = db.all('sessions').filter(s => s.uid === user.id).sort((a, b) => a.createdAt - b.createdAt);
  if (mine.length > MAX_SESSIONS) { mine.slice(0, mine.length - MAX_SESSIONS).forEach(s => db.remove('sessions', s.id)); audit(user, 'Signed out on an older device', 'more than ' + MAX_SESSIONS + ' devices signed in', { flag: 'security' }); }
  sessionCookie(res, token, req);
  checkDevice(req, res, user);
}
/* each browser gets a random device ID; a sign-in from a browser the account has not used before is emailed to its owner */
function checkDevice(req, res, user) {
  let dev = String((req.cookies || {})[DEVICE_COOKIE] || '');
  if (!/^[A-Za-z0-9_-]{30,60}$/.test(dev)) { dev = SEC.newToken(); res.cookie(DEVICE_COOKIE, dev, { httpOnly: true, sameSite: 'strict', secure: !!req.secure, path: '/', maxAge: 400 * DAY }); }
  const hd = SEC.hashToken('dev|' + dev).slice(0, 32), known = user.knownDevices || [];
  if (known.includes(hd)) return;
  const ua = str(req.headers['user-agent'], 160), what = (ua.match(/(Edg|Chrome|CriOS|Firefox|FxiOS|Safari)\/[\d.]+/) || ['a web browser'])[0].split('/')[0].replace('CriOS', 'Chrome').replace('FxiOS', 'Firefox').replace('Edg', 'Edge')
    + (/(iPhone|iPad)/.test(ua) ? ' on iPhone or iPad' : /Android/.test(ua) ? ' on Android' : /Mac OS X/.test(ua) ? ' on a Mac' : /Windows/.test(ua) ? ' on Windows' : '');
  if (known.length) {
    audit(user, 'Signed in on a new device', what, { flag: 'security' });
    sendEmail(user, { subject: 'New sign-in to your Telecare account', lines: ['Your Telecare account was just signed in to from a device it has not used before (' + what + ', ' + fmtWhen(Date.now()) + ').', 'If this was you, there is nothing to do. If it was not, reset your password now. Accounts are personal and must not be shared.'] }, { force: true }).catch(() => {});
  }
  user.knownDevices = [...known, hd].slice(-10); db.save();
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
/* gates: what an account must do (or wait for) before using the platform */
const needsTerms = u => u.role !== 'owner' && !u.sample && !u.demoAccount && (u.termsRequired || BETA_TERMS_ALL) && u.termsVersion !== BETA.TERMS.version;
function gateFor(u) {
  if (holdOf(u)) return 'hold';
  if (u.role !== 'owner') {
    if (u.status === 'suspended') return 'suspended';
    if (needsTerms(u)) return 'terms';
    if (u.role === 'patient' && ['pending', 'declined', 'revoked'].includes(u.status)) return 'beta';
    if (u.status === 'pending' || u.status === 'rejected') return 'verification';
    const org = orgOf(u);
    if (org && org.status !== 'approved') return org.ownerId === u.id && (org.status === 'pending' || org.status === 'rejected') ? 'verification' : 'suspended';
  }
  if (u.mustChangePassword) return 'password';
  const needMfa = REQUIRE_MFA === 'all' || (REQUIRE_MFA === 'staff' && u.role !== 'patient');
  if (needMfa && !(u.mfa && u.mfa.enabled)) return 'mfa';
  return null;
}
/* the one-time welcome after an account is first let in, and a welcome back at every later sign-in */
function greetingFor(u, fresh) {
  if (!u || gateFor(u)) return null;
  const name = u.signupName || u.name;
  if (u.welcomePending) { u.welcomePending = false; u.welcomedAt = Date.now(); db.save(); return { kind: 'welcome', name, role: u.role }; }
  return fresh ? { kind: 'welcome_back', name, role: u.role } : null;
}
const GATE_ALLOW = {
  base: [/^\/api\/me$/, /^\/api\/logout$/, /^\/api\/session\/ping$/, /^\/api\/notifications/],
  password: [/^\/api\/password$/],
  mfa: [/^\/api\/mfa\//, /^\/api\/password$/],
  terms: [/^\/api\/terms(\/accept)?$/],
  hold: [],
  beta: [/^\/api\/beta\/status$/, /^\/api\/terms$/],
  verification: [/^\/api\/verification/, /^\/api\/documents/, /^\/api\/password$/, /^\/api\/mfa\//, /^\/api\/me\/avatar$/],
  suspended: []
};
function auth(req, res, next) {
  const r = readSession(req.cookies[COOKIE]);
  if (!r || r.expired) { res.clearCookie(COOKIE, { path: '/' }); return res.status(401).json({ error: r && r.expired ? 'You were signed out after ' + Math.round(IDLE_MS / 6e4) + ' minutes of inactivity.' : 'Please sign in', code: r && r.expired ? 'session_expired' : 'signed_out' }); }
  req.user = r.u; req.session = r.s;
  const slow = userLimit(r.u.id);
  if (slow) {
    if (!r.u.scrapeFlaggedAt || Date.now() - r.u.scrapeFlaggedAt > 36e5) {
      r.u.scrapeFlaggedAt = Date.now(); audit(r.u, 'Unusual request volume (possible scraping)', req.method + ' ' + req.path, { flag: 'security' });
      owners().forEach(o => tell(o, { title: 'Unusual activity: ' + r.u.name + ' (' + r.u.email + ')', body: 'This account made far more requests than a person normally does, which can mean copying or scraping. It was slowed down. Check the Activity log and revoke access in Beta sign-ups if needed.', link: 'activity' }));
    }
    res.setHeader('Retry-After', slow); return res.status(429).json({ error: 'Too many requests from your account. Please slow down.' });
  }
  if (req.headers['x-background'] !== '1') r.s.lastSeen = Date.now();
  const gate = gateFor(r.u);
  if (gate) {
    const p = req.originalUrl.split('?')[0];
    if (![...GATE_ALLOW.base, ...GATE_ALLOW[gate]].some(rx => rx.test(p)))
      return res.status(403).json({ error: { password: 'Please set a new password first.', mfa: 'Please turn on two-step verification first.', verification: 'Your account is waiting for verification.', terms: 'Please accept the beta notice first.', hold: 'Access to your account has been paused.', beta: 'Your beta access is waiting for approval.', suspended: 'Access to your account has been suspended.' }[gate], code: 'gate_' + gate });
  }
  next();
}

/* ---------------- realtime + notifications + email ---------------- */
const sockets = new Map();
function notify(uid, payload) {
  const set = sockets.get(uid); if (!set) return;
  const msg = JSON.stringify(payload || { type: 'refresh' });
  for (const ws of set) { try { if (ws.readyState === 1) ws.send(msg); } catch {} }
}
const ping = (...uids) => uids.flat().forEach(u => u && notify(u, { type: 'refresh' }));
const redact = s => String(s || '').replace(/([?&](invite|reset)=)[A-Za-z0-9_-]+/g, '$1[removed]');
async function sendEmail(u, mail, { force } = {}) {
  if (!u || !u.email || u.sample || u.demoAccount || (!force && u.emailNotifications === false)) return;
  const url = mail.url || BASE_URL;
  const r = await mailer.send({ to: u.email, subject: mail.subject, title: mail.title || mail.subject, lines: mail.lines || [], button: { label: mail.buttonLabel || 'Open Telecare Grenada', url } });
  db.insert('outbox', { id: db.id('em'), at: Date.now(), uid: u.id, to: u.email, subject: mail.subject, status: r.status, error: r.error || null, preview: redact((mail.lines || []).join(' ') + (mail.url ? ' ' + mail.url : '')) });
  const box = db.all('outbox'); if (box.length > 600) box.splice(0, box.length - 500);
  if (r.status === 'not_configured' && !PROD && mail.url && /invite=|reset=/.test(mail.url)) console.log('  [email not configured] link for ' + u.email + ': ' + mail.url);
  return r;
}
/* tell(): in-app notification + live toast + privacy-safe email, in one place, for every workflow */
function tell(uid, { title, body = '', link = '', mail, toast = true }) {
  const u = db.get('users', uid); if (!u) return;
  db.insert('notifications', { id: db.id('nt'), uid, at: Date.now(), title, body, link, read: false });
  const mine = db.filter('notifications', n => n.uid === uid);
  if (mine.length > 120) mine.slice(0, mine.length - 100).forEach(n => db.remove('notifications', n.id));
  notify(uid, toast ? { type: 'refresh', toast: title } : { type: 'refresh' });
  if (mail !== false) sendEmail(u, mail || { subject: 'You have a new notification', lines: ['There is something new for you on Telecare Grenada.', 'Sign in to see the details.'] }).catch(() => {});
}
const owners = () => db.filter('users', u => u.role === 'owner' && u.status === 'active').map(u => u.id);
function staffFor(p) {
  const team = [...careTeam(p)], out = new Set(team);
  const practices = new Set(team.map(id => (db.get('users', id) || {}).practiceId).filter(Boolean));
  db.filter('users', u => u.role === 'admin' && practices.has(u.practiceId)).forEach(u => out.add(u.id));
  return [...out];
}
const practiceStaff = practiceId => db.filter('users', u => (u.role === 'admin' || u.role === 'clinician') && u.practiceId === practiceId).map(u => u.id);
const practiceDesk = practiceId => db.filter('users', u => u.role === 'admin' && u.practiceId === practiceId && activeUser(u)).map(u => u.id);
const pharmacists = rx => db.filter('users', u => u.role === 'pharmacist' && activeUser(u) && (!rx || pharmSees(u, rx))).map(u => u.id);
const refreshCare = p => ping(staffFor(p), p.id);

/* ---------------- one-time links (invites, password resets) ---------------- */
function makeLink(uid, kind, ttlMs) {
  db.all('tokens').filter(t => t.uid === uid && t.kind === kind && !t.usedAt).forEach(t => db.remove('tokens', t.id));
  const t = SEC.newToken();
  db.insert('tokens', { id: SEC.hashToken(t), uid, kind, createdAt: Date.now(), expiresAt: Date.now() + ttlMs, usedAt: null });
  return BASE_URL + '/?' + kind + '=' + t;
}
function readToken(t) {
  const rec = db.get('tokens', SEC.hashToken(String(t || '')));
  if (!rec || rec.usedAt || rec.expiresAt < Date.now()) return null;
  const u = db.get('users', rec.uid); return u ? { rec, u } : null;
}
async function inviteUser(u, inviter, orgLabel) {
  const link = makeLink(u.id, 'invite', 7 * DAY);
  await sendEmail(u, { subject: 'You have been invited to Telecare Grenada', title: 'Welcome to Telecare Grenada',
    lines: [(inviter ? inviter.name : 'Telecare Grenada') + ' created an account for you' + (orgLabel ? ' at ' + orgLabel : '') + '.', 'Use the button below to set your password. The link works once and expires in 7 days.'],
    url: link, buttonLabel: 'Set my password' }, { force: true });
  return link;
}

/* ---------------- views ---------------- */
function rxView(r) { return { ...r, prescriberName: nameOf(r.prescriberId), practiceName: practiceName((db.get('users', r.prescriberId) || {}).practiceId) }; }
function apptView(a, viewer) {
  const p = db.get('users', a.patientId);
  const v = { ...a, patient: { ...brief(p), phone: p && p.phone, email: p && p.email }, clinician: brief(db.get('users', a.clinicianId)), bookedByName: a.bookedBy ? nameOf(a.bookedBy) : null,
    prescriptions: db.filter('prescriptions', r => r.appointmentId === a.id && r.status !== 'cancelled').map(rxView),
    labs: db.filter('labs', l => l.appointmentId === a.id), dxInfo: (a.dx || []).map(ICD.describe).filter(Boolean) };
  v.photos = (a.photoIds || []).map(id => db.get('documents', id)).filter(d => d && !d.deleted).map(d => ({ id: d.id, url: '/api/documents/' + d.id + '/file', filename: d.filename }));
  if (viewer && viewer.role === 'admin') ['note', 'intake', 'summary', 'prescriptions', 'labs', 'dx', 'avs', 'instructions', 'emCode', 'photos', 'photoIds', 'reportedAllergies', 'currentMeds'].forEach(k => delete v[k]);
  if (viewer && viewer.role === 'patient') delete v.adminNote;
  return v;
}
const labView = l => ({ ...l, patientName: nameOf(l.patientId), orderedByName: nameOf(l.orderedBy) });
function threadView(t, me) { const last = t.messages[t.messages.length - 1]; return { ...t, patientName: nameOf(t.patientId), clinicianName: nameOf(t.clinicianId), last: last || null, unreadForMe: !!(t.unread && t.unread[me]) }; }
const refillView = r => ({ ...r, patientName: nameOf(r.patientId) });
function invoiceView(i) {
  const a = i.appointmentId ? db.get('appointments', i.appointmentId) : null;
  return { ...i, patientName: nameOf(i.patientId), visitReason: a ? a.reason : '', visitDate: a ? (a.completedAt || a.start) : i.createdAt, balance: +(i.patientPortion - i.patientPaid).toFixed(2), practiceName: practiceName(i.practiceId) };
}
const adminPatient = p => { const o = publicUser(p); ['conditions', 'allergies', 'meds', 'immunizations', 'vitals'].forEach(k => delete o[k]); return o; };
function grantView(g) { return { ...g, clinicianName: nameOf(g.clinicianId), fromName: g.fromId ? nameOf(g.fromId) : null, clinician: brief(db.get('users', g.clinicianId)) }; }
const docView = d => ({ id: d.id, kind: d.kind, category: d.category, filename: d.filename, mime: d.mime, size: d.size, uploadedAt: d.uploadedAt, uploadedByName: nameOf(d.uploadedBy), url: '/api/documents/' + d.id + '/file' });
const PATIENT_DOC_CATS = ['Insurance card (front)', 'Insurance card (back)', 'Government ID', 'Previous medical records', 'Medical history', 'Lab or imaging report', 'Symptom photo', 'Other'];
const VERIFY_DOC_CATS = ['Medical practice certificate', 'Medical council registration', 'Pharmacy registration certificate', 'Business registration', 'Pharmacist licence', 'Other'];
const DESK_DOC_CATS = ['Insurance card (front)', 'Insurance card (back)', 'Government ID'];

/* ======================================================================
   AUTHENTICATION
   ====================================================================== */
app.get('/api/health', (req, res) => res.status(db.isFenced() ? 503 : 200).json({ ok: !db.isFenced(), build: BUILD, storage: db.mode, encryptedAtRest: db.encrypted, email: mailer.configured ? 'configured' : 'not configured' }));
app.get('/api/directory', (req, res) => {
  res.json({ clinicians: db.filter('users', u => u.role === 'clinician' && activeUser(u)).map(u => ({ id: u.id, name: u.name, specialty: u.specialty, practiceName: practiceName(u.practiceId), consultFee: consultFee(u) })),
    insurers: REF.INSURERS, policy: 'At least 12 characters, with a letter and a number', emailConfigured: mailer.configured, requireCertificates: REQUIRE_CERTS, terms: BETA.TERMS, betaApproval: BETA_APPROVAL });
});
app.get('/api/terms', (req, res) => res.json({ terms: BETA.TERMS }));
app.post('/api/terms/accept', auth, (req, res) => {
  const b = req.body || {}, u = req.user;
  if (b.accept !== true || b.version !== BETA.TERMS.version) return res.status(400).json({ error: 'Tick the box to agree to the notice.' });
  Object.assign(u, BETA.acceptance(req)); u.termsRequired = true; db.save();
  audit(u, 'Accepted beta confidentiality and copyright notice', 'version ' + BETA.TERMS.version, { flag: 'security' });
  res.json({ user: publicUser(u), gate: gateFor(u), greeting: greetingFor(u, false) });
});
app.get('/api/beta/status', auth, (req, res) => {
  const u = req.user, doc = db.get('users', u.requestedClinicianId || u.primaryClinicianId);
  res.json({ status: u.status, note: u.betaNote || '', appliedAt: u.createdAt, termsAcceptedAt: u.termsAcceptedAt || null, termsVersion: u.termsVersion || null, doctor: doc ? doc.name : null });
});

const loginLimit = SEC.limiter(30, 15 * 6e4);
const userLimit = SEC.limiter(USER_RATE, 60e3);
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-' + Date.now(), BCRYPT_COST);

app.post('/api/register', async (req, res) => {
  const w = loginLimit('reg:' + req.ip); if (w) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const b = req.body || {};
  const email = str(b.email, 200).toLowerCase(), name = str(b.name, 120), password = String(b.password || '');
  if (!email || !password || !name) return res.status(400).json({ error: 'Name, email and password are required' });
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  const bot = BETA.botCheck(b);
  if (bot) { console.log('  sign-up blocked (' + bot + ')'); return res.status(400).json({ error: 'We could not create your account. Please try again.' }); }
  if (BETA.isDisposable(email)) return res.status(400).json({ error: 'Please use your own long-term email address, not a temporary one.' });
  if (b.acceptTerms !== true || b.termsVersion !== BETA.TERMS.version) return res.status(400).json({ error: 'Please read the beta notice and tick the box to agree to it.' });
  const role = ['clinician', 'pharmacist'].includes(b.role) ? b.role : 'patient';   // front desk and pharmacist staff are invited, never self-registered
  const problem = SEC.passwordProblem(password, { email, name }); if (problem) return res.status(400).json({ error: problem });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });
  const now = Date.now();
  const user = { id: db.id('u'), role, email, name, signupName: name, passHash: await bcrypt.hash(password, BCRYPT_COST), createdAt: now, passwordChangedAt: now, status: 'active', emailNotifications: true,
    selfRegistered: true, welcomePending: true, termsRequired: true, ...BETA.acceptance(req) };
  if (role === 'patient') {
    const doc = db.get('users', b.clinicianId);
    if (!doc || doc.role !== 'clinician' || !activeUser(doc)) return res.status(400).json({ error: 'Choose your doctor' });
    Object.assign(user, { mrn: 'TG-' + (10600 + db.filter('users', u => u.role === 'patient').length + 1), dob: str(b.dob, 10), sex: str(b.sex, 20), phone: str(b.phone, 40),
      insurer: REF.INSURERS.includes(b.insurer) ? b.insurer : 'Self-pay', address: '', primaryClinicianId: doc.id, conditions: [], allergies: [], meds: [], immunizations: [], vitals: [] });
    /* closed beta: no doctor can see them, and nothing is set up, until the owner approves them */
    if (BETA_APPROVAL) { user.status = 'pending'; user.requestedClinicianId = doc.id; delete user.primaryClinicianId; }
  } else if (role === 'clinician') {
    const licence = str(b.licenceNumber, 40), practice = str(b.practiceName, 120);
    if (!licence && REQUIRE_CERTS) return res.status(400).json({ error: 'Enter your Medical and Dental Council registration number' });
    const pr = db.insert('practices', { id: db.id('pr'), name: practice || (name.replace(/^Dr\.?\s*/i, '') + ' Practice'), ownerId: user.id, status: 'pending', createdAt: now });
    Object.assign(user, { specialty: str(b.specialty, 80) || 'General Practice', credentials: str(b.credentials, 20) || 'MD', licenceNumber: licence, practiceId: pr.id, status: 'pending' });
  } else {
    const phName = str(b.pharmacyName, 120), reg = str(b.regNumber, 40);
    if (!phName) return res.status(400).json({ error: 'Enter the pharmacy name' });
    if (!reg && REQUIRE_CERTS) return res.status(400).json({ error: 'Enter the pharmacy registration number' });
    if (db.find('pharmacies', p => p.name.toLowerCase() === phName.toLowerCase() && p.status !== 'rejected')) return res.status(409).json({ error: 'That pharmacy is already registered. Ask its manager to invite you.' });
    const ph = db.insert('pharmacies', { id: db.id('ph'), name: phName, address: str(b.address, 200), regNumber: reg, ownerId: user.id, status: 'pending', createdAt: now });
    Object.assign(user, { credentials: 'RPh', title: 'Pharmacy Manager', pharmacyId: ph.id, pharmacy: ph.name, status: 'pending' });
  }
  db.insert('users', user);
  audit(user, 'Created account', role, role === 'patient' ? { patientId: user.id } : {});
  audit(user, 'Accepted beta confidentiality and copyright notice', 'version ' + BETA.TERMS.version, { flag: 'security' });
  if (role === 'patient' && user.status === 'pending') {
    sendEmail(user, { subject: 'We received your Telecare beta request', lines: ['Thank you for signing up for the Telecare beta.', 'The Telecare team verifies every new account before access is given. We will email you as soon as yours is approved.', 'Reminder: Telecare is confidential. Please do not share it or your sign-in with anyone.'] }).catch(() => {});
    owners().forEach(o => tell(o, { title: 'New beta sign-up to verify: ' + name, link: 'beta', mail: { subject: 'New Telecare beta sign-up to verify', lines: ['Someone new signed up for the Telecare beta and is waiting for you to verify them.', 'Sign in and open Beta sign-ups to approve or decline.'] } }));
  } else if (role === 'patient') {
    try { SAMPLE.forPatient(user); } catch (e) { console.error('sample data:', e.message); }
    tell(user.primaryClinicianId, { title: 'New patient registered with you: ' + name, link: 'patients', mail: { subject: 'A new patient registered with your practice', lines: ['A new patient chose you as their doctor on Telecare Grenada.', 'Sign in to see their details.'] } });
    sendEmail(user, { subject: 'Welcome to Telecare Grenada', lines: ['Your patient account is ready.', 'You can book video visits, message your doctor, see results and manage prescriptions.'] }).catch(() => {});
  } else {
    const kind = role === 'clinician' ? 'doctor' : 'pharmacy';
    sendEmail(user, { subject: 'We received your ' + kind + ' application', lines: ['Thank you for applying to join Telecare Grenada.', (REQUIRE_CERTS ? 'Please upload your ' + (role === 'clinician' ? 'medical practice certificate' : 'proof of pharmacy registration') + ' if you have not already. We verify every application with the relevant authority before access is granted.' : 'During the beta, certificates are optional.') + ' We will email you when your application is reviewed.'] }).catch(() => {});
    owners().forEach(o => tell(o, { title: 'New ' + kind + ' application: ' + (role === 'clinician' ? name : str(b.pharmacyName, 120)), link: 'applications', mail: { subject: 'New ' + kind + ' application to review', lines: ['A new ' + kind + ' has applied to join Telecare Grenada.', 'Sign in to review their documents.'] } }));
  }
  createSession(req, res, user);
  res.json({ user: publicUser(user), gate: gateFor(user), greeting: greetingFor(user, false) });
});

app.post('/api/login', async (req, res) => {
  const w = loginLimit('ip:' + req.ip); if (w) return res.status(429).json({ error: 'Too many sign-in attempts from this network. Try again in ' + Math.ceil(w / 60) + ' minutes.' });
  const email = str((req.body || {}).email, 200), password = String((req.body || {}).password || '');
  const user = db.userByEmail(email);
  if (user && user.lockedUntil && user.lockedUntil > Date.now()) {
    audit(user, 'Sign-in blocked (account locked)', '', { flag: 'security' });
    return res.status(423).json({ error: 'This account is locked after too many failed attempts. Try again in ' + Math.ceil((user.lockedUntil - Date.now()) / 6e4) + ' minutes.' });
  }
  const ok = await bcrypt.compare(password, user && user.passHash ? user.passHash : DUMMY_HASH);
  if (!user || !ok || user.disabled) {
    if (user) {
      user.failedLogins = (user.failedLogins || 0) + 1;
      if (user.failedLogins >= LOCK_AFTER) {
        user.lockedUntil = Date.now() + LOCK_MS; user.failedLogins = 0; audit(user, 'Account locked', LOCK_AFTER + ' failed sign-ins', { flag: 'security' });
        sendEmail(user, { subject: 'Your account was locked', lines: ['We locked your Telecare Grenada account for 15 minutes after several failed sign-in attempts.', 'If this was not you, reset your password after the lock ends.'] }, { force: true }).catch(() => {});
      } else audit(user, 'Failed sign-in', '', { flag: 'security' });
      db.save();
    }
    return res.status(401).json({ error: user && user.disabled ? 'This account has been disabled. Contact your practice or pharmacy.' : 'Incorrect email or password' });
  }
  user.failedLogins = 0; user.lockedUntil = null;
  if (user.mfa && user.mfa.enabled) { db.save(); return res.json({ mfaRequired: true, ticket: jwt.sign({ uid: user.id, kind: 'mfa' }, JWT_SECRET, { expiresIn: '5m' }) }); }
  audit(user, 'Signed in', '');
  createSession(req, res, user);
  res.json({ user: publicUser(user), gate: gateFor(user), greeting: greetingFor(user, true) });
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
  res.json({ user: publicUser(user), gate: gateFor(user), greeting: greetingFor(user, true) });
});
app.post('/api/logout', (req, res) => {
  const r = readSession(req.cookies[COOKIE]);
  if (r && r.s) { db.remove('sessions', r.s.id); audit(r.u, 'Signed out', ''); }
  res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true });
});
app.get('/api/me', auth, (req, res) => {
  const u = req.user, org = orgOf(u);
  res.json({ user: publicUser(u), gate: gateFor(u), greeting: greetingFor(u, false), session: { idleMs: IDLE_MS, startedAt: req.session.createdAt, expiresAt: req.session.createdAt + ABSOLUTE_MS },
    org: org ? { id: org.id, name: org.name, status: org.status, reviewNote: org.reviewNote || '', type: u.role === 'pharmacist' ? 'pharmacy' : 'practice' } : null });
});
app.post('/api/session/ping', auth, (req, res) => res.json({ ok: true, idleMs: IDLE_MS }));
app.patch('/api/me', auth, (req, res) => {
  const b = req.body || {}, u = req.user;
  if (b.name != null && u.role !== 'patient' && str(b.name, 120)) u.name = str(b.name, 120);
  if (b.phone != null) u.phone = str(b.phone, 40);
  if (b.title != null && u.role !== 'patient') u.title = str(b.title, 80);
  if (b.bio != null && u.role === 'clinician') u.bio = str(b.bio, 600);
  if (b.emailNotifications != null) u.emailNotifications = !!b.emailNotifications;
  if (b.icdSystem != null && ICD.SYSTEMS().some(x => x.id === b.icdSystem && x.on)) u.icdSystem = b.icdSystem;
  db.save(); audit(u, 'Updated own profile', '');
  res.json({ user: publicUser(u) });
});

/* change your sign-in email (password required); the old address is told */
app.post('/api/me/email', auth, async (req, res) => {
  const u = req.user, b = req.body || {}, email = str(b.email, 200).toLowerCase();
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  if (!(await bcrypt.compare(String(b.password || ''), u.passHash))) { audit(u, 'Failed email change', '', { flag: 'security' }); return res.status(400).json({ error: 'Your password is not right' }); }
  if (email === u.email) return res.status(400).json({ error: 'That is already your email' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already used by another account' });
  const old = u.email;
  u.email = email; db.save();
  audit(u, 'Changed sign-in email', old + ' to ' + email, { flag: 'security' });
  sendEmail({ ...u, email: old }, { subject: 'Your Telecare Grenada email was changed', lines: ['The sign-in email for your account was changed to ' + email + '.', 'If this was not you, contact Telecare Grenada immediately.'] }, { force: true }).catch(() => {});
  sendEmail(u, { subject: 'Your new sign-in email is confirmed', lines: ['From now on, sign in to Telecare Grenada with ' + email + '.'] }, { force: true }).catch(() => {});
  res.json({ user: publicUser(u) });
});

/* one-time links: invites and password resets */
app.post('/api/token/check', (req, res) => {
  const r = readToken((req.body || {}).token);
  if (!r) return res.status(400).json({ error: 'This link has expired or was already used. Ask for a new one.' });
  res.json({ kind: r.rec.kind, name: r.u.name, email: r.u.email });
});
app.post('/api/token/accept', async (req, res) => {
  const w = loginLimit('tok:' + req.ip); if (w) return res.status(429).json({ error: 'Too many attempts.' });
  const r = readToken((req.body || {}).token);
  if (!r) return res.status(400).json({ error: 'This link has expired or was already used. Ask for a new one.' });
  const pw = String((req.body || {}).password || '');
  const problem = SEC.passwordProblem(pw, r.u); if (problem) return res.status(400).json({ error: problem });
  r.u.passHash = await bcrypt.hash(pw, BCRYPT_COST); r.u.mustChangePassword = false; r.u.passwordChangedAt = Date.now(); r.u.failedLogins = 0; r.u.lockedUntil = null;
  r.rec.usedAt = Date.now();
  if (r.rec.kind === 'invite' && !r.u.welcomedAt) { r.u.welcomePending = true; r.u.termsRequired = true; r.u.signupName = r.u.signupName || r.u.name; }
  revokeSessions(r.u.id);
  audit(r.u, r.rec.kind === 'reset' ? 'Reset password by email link' : 'Accepted invitation', '', { flag: 'security' });
  if (r.rec.kind === 'reset') sendEmail(r.u, { subject: 'Your password was changed', lines: ['The password for your Telecare Grenada account was just changed.', 'If this was not you, contact support immediately.'] }, { force: true }).catch(() => {});
  db.save();
  createSession(req, res, r.u);
  res.json({ user: publicUser(r.u), gate: gateFor(r.u), greeting: greetingFor(r.u, r.rec.kind !== 'invite') });
});
app.post('/api/password/forgot', (req, res) => {
  const w = loginLimit('fp:' + req.ip); if (w) return res.status(429).json({ error: 'Too many requests. Try again later.' });
  const u = db.userByEmail(str((req.body || {}).email, 200));
  if (u && u.status !== 'suspended' && !u.disabled) {
    const link = makeLink(u.id, 'reset', 60 * 6e4);
    sendEmail(u, { subject: 'Reset your Telecare Grenada password', lines: ['We received a request to reset your password.', 'The link below works once and expires in 1 hour. If you did not ask for this, you can ignore this email.'], url: link, buttonLabel: 'Choose a new password' }, { force: true })
      .then(r => { if (!r || r.status !== 'sent') owners().forEach(o => tell(o, { title: 'Password reset needed: ' + u.name + ' (' + u.email + ')', body: 'The reset email could not be sent. Create a reset link for them in Users.', link: 'users', mail: false })); })
      .catch(() => {});
    audit(u, 'Requested password reset', '', { flag: 'security' });
  }
  res.json({ ok: true, emailConfigured: mailer.configured });   // same answer whether or not the account exists
});

app.post('/api/password', auth, async (req, res) => {
  const b = req.body || {}, u = req.user;
  if (!(await bcrypt.compare(String(b.current || ''), u.passHash))) { audit(u, 'Failed password change', '', { flag: 'security' }); return res.status(400).json({ error: 'Your current password is not right' }); }
  const problem = SEC.passwordProblem(b.next, u); if (problem) return res.status(400).json({ error: problem });
  if (await bcrypt.compare(String(b.next), u.passHash)) return res.status(400).json({ error: 'Choose a password you have not used here before' });
  u.passHash = await bcrypt.hash(String(b.next), BCRYPT_COST); u.mustChangePassword = false; u.passwordChangedAt = Date.now();
  db.all('sessions').filter(s => s.uid === u.id && s.id !== req.session.id).forEach(s => db.remove('sessions', s.id));
  audit(u, 'Changed password', '', { flag: 'security' }); db.save();
  sendEmail(u, { subject: 'Your password was changed', lines: ['The password for your Telecare Grenada account was just changed, and other devices were signed out.', 'If this was not you, reset your password now.'] }, { force: true }).catch(() => {});
  res.json({ user: publicUser(u) });
});
app.post('/api/mfa/setup', auth, async (req, res) => {
  const u = req.user; const secret = SEC.newTotpSecret();
  u.mfaPending = { secret, at: Date.now() }; db.save();
  const otpauth = `otpauth://totp/${encodeURIComponent('Telecare Grenada:' + u.email)}?secret=${secret}&issuer=${encodeURIComponent('Telecare Grenada')}&algorithm=SHA1&digits=6&period=30`;
  res.json({ secret: secret.match(/.{1,4}/g).join(' '), otpauth, qr: await QRCode.toDataURL(otpauth, { margin: 1, width: 220 }) });
});
app.post('/api/mfa/enable', auth, (req, res) => {
  const u = req.user;
  if (!u.mfaPending || Date.now() - u.mfaPending.at > 15 * 6e4) return res.status(400).json({ error: 'Setup timed out. Please start again.' });
  const step = SEC.totpVerify(u.mfaPending.secret, (req.body || {}).code);
  if (!step) return res.status(400).json({ error: 'That code is not right. Enter the 6-digit code shown in your app.' });
  u.mfa = { enabled: true, secret: u.mfaPending.secret, enabledAt: Date.now() }; u.lastTotpStep = step; delete u.mfaPending;
  audit(u, 'Turned on two-step verification', '', { flag: 'security' }); db.save();
  sendEmail(u, { subject: 'Two-step verification is on', lines: ['Two-step verification was turned on for your account.'] }, { force: true }).catch(() => {});
  res.json({ user: publicUser(u) });
});
app.post('/api/mfa/disable', auth, async (req, res) => {
  const u = req.user, b = req.body || {};
  if (REQUIRE_MFA === 'all' || (REQUIRE_MFA === 'staff' && u.role !== 'patient')) return res.status(400).json({ error: 'Two-step verification is required for your account' });
  if (!u.mfa || !u.mfa.enabled) return res.status(400).json({ error: 'Two-step verification is not on' });
  if (!(await bcrypt.compare(String(b.password || ''), u.passHash)) || !SEC.totpVerify(u.mfa.secret, b.code, u.lastTotpStep || 0)) return res.status(400).json({ error: 'Password or code is not right' });
  u.mfa = null; audit(u, 'Turned off two-step verification', '', { flag: 'security' }); db.save();
  sendEmail(u, { subject: 'Two-step verification was turned off', lines: ['Two-step verification was turned off for your account. If this was not you, reset your password now.'] }, { force: true }).catch(() => {});
  res.json({ user: publicUser(u) });
});

/* ---------------- notifications ---------------- */
app.get('/api/notifications', auth, (req, res) => {
  const list = db.filter('notifications', n => n.uid === req.user.id).sort((a, b) => b.at - a.at).slice(0, 50);
  res.json({ notifications: list, unread: list.filter(n => !n.read).length });
});
app.post('/api/notifications/read', auth, (req, res) => {
  const ids = Array.isArray((req.body || {}).ids) ? req.body.ids : null;
  db.filter('notifications', n => n.uid === req.user.id && !n.read && (!ids || ids.includes(n.id))).forEach(n => { n.read = true; });
  db.save(); res.json({ ok: true });
});

/* ---------------- patient rights ---------------- */
app.get('/api/me/access-log', auth, PAT, (req, res) => {
  const list = db.all('audit').filter(e => e.patientId === req.user.id && e.uid !== req.user.id).slice(-200).reverse()
    .map(e => { const u = db.get('users', e.uid) || {}; const sys = !u.id && e.uid && db.get('systems', e.uid);
      if (sys) return { at: e.at, action: e.action.replace(/ by .*$/, ''), who: sys.name, role: 'connected system', where: sys.organization || '', flag: e.flag || null };
      return { at: e.at, action: e.action, who: u.name || 'System', role: u.role || '', where: u.pharmacy || practiceName(u.practiceId) || '', flag: e.flag || null }; });
  res.json({ entries: list });
});
function patientFile(p, viewer) {
  const isPatient = viewer.role === 'patient';
  return {
    generatedAt: Date.now(), patient: publicUser(p),
    careTeam: [...careTeam(p)].map(id => brief(db.get('users', id))),
    visits: db.filter('appointments', a => a.patientId === p.id && a.status === 'done').sort((a, b) => b.completedAt - a.completedAt)
      .map(a => ({ id: a.id, date: a.completedAt, clinician: nameOf(a.clinicianId), practice: practiceName((db.get('users', a.clinicianId) || {}).practiceId), reason: a.reason,
        diagnoses: (a.avs && a.avs.diagnoses) || [], instructions: a.instructions, followUp: a.followUp, note: isPatient ? undefined : a.note })),
    upcoming: db.filter('appointments', a => a.patientId === p.id && ['scheduled', 'checked_in'].includes(a.status)).map(a => ({ start: a.start, clinician: nameOf(a.clinicianId), reason: a.reason })),
    results: db.filter('labs', l => l.patientId === p.id && (l.status === 'released' || (!isPatient && l.status === 'resulted'))).sort((a, b) => (b.resultedAt || 0) - (a.resultedAt || 0)).map(labView),
    prescriptions: db.filter('prescriptions', r => r.patientId === p.id && r.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt).map(rxView),
    documents: db.filter('documents', d => d.ownerId === p.id && d.kind === 'patient' && !d.deleted).map(docView),
    procedures: PROC.forFile(p, isPatient), nursingNotes: isPatient ? [] : HOSP.notesFor(p)
  };
}
app.get('/api/me/file', auth, PAT, (req, res) => { audit(req.user, 'Viewed own health file', '', { patientId: req.user.id }); res.json(patientFile(req.user, req.user)); });
app.get('/api/me/export', auth, PAT, (req, res) => {
  const me = req.user;
  const record = { exportedAt: new Date().toISOString(), ...patientFile(me, me), messages: db.filter('threads', t => t.patientId === me.id), statements: db.filter('invoices', i => i.patientId === me.id).map(invoiceView) };
  audit(me, 'Downloaded own health record', '', { patientId: me.id });
  res.setHeader('Content-Disposition', 'attachment; filename="telecare-health-record.json"');
  res.json(record);
});

/* ======================================================================
   UPLOADS: documents and profile photos (encrypted file store)
   ====================================================================== */
function sniff(buf) {
  if (buf.length > 4 && buf.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (buf.length > 8 && buf[0] === 0x89 && buf.subarray(1, 4).toString() === 'PNG') return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.length > 12 && /^ftyp(heic|heix|mif1|msf1|hevc)/.test(buf.subarray(4, 12).toString())) return 'image/heic';
  return null;
}
const cleanName = n => (str(n, 120).replace(/[^\w .()-]/g, '_') || 'file');
const rawBody = limit => express.raw({ type: () => true, limit });

app.post('/api/documents', auth, rawBody(MAX_UPLOAD), async (req, res) => {
  const u = req.user, buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Choose a file to upload' });
  const mime = sniff(buf); if (!mime) return res.status(415).json({ error: 'Upload a PDF, JPG, PNG, WEBP or HEIC file' });
  const category = str(req.query.category, 60);
  let kind;
  if (u.role === 'patient') { kind = 'patient'; if (!PATIENT_DOC_CATS.includes(category)) return res.status(400).json({ error: 'Choose what kind of document this is' });
    if (category === 'Symptom photo' && !/^image\//.test(mime)) return res.status(415).json({ error: 'Symptom photos must be pictures (JPG, PNG, WEBP or HEIC)' }); }
  else if ((u.role === 'clinician' || u.role === 'pharmacist') && isOrgOwner(u)) { kind = 'verification'; if (!VERIFY_DOC_CATS.includes(category)) return res.status(400).json({ error: 'Choose what kind of document this is' }); }
  else return res.status(403).json({ error: 'You cannot upload documents here' });
  const d = { id: db.id('doc'), ownerId: u.id, kind, category, filename: cleanName(req.query.filename), mime, size: buf.length, uploadedAt: Date.now(), uploadedBy: u.id };
  await db.putBlob(d.id, buf);
  db.insert('documents', d);
  audit(u, 'Uploaded document', d.category, kind === 'patient' ? { patientId: u.id } : {});
  if (kind === 'patient' && u.primaryClinicianId && category !== 'Symptom photo') tell(u.primaryClinicianId, { title: u.name + ' uploaded a document (' + category + ')', link: 'chart/' + u.id + '/files', mail: false, toast: false });
  if (kind === 'verification') owners().forEach(o => tell(o, { title: 'New verification document from ' + (orgOf(u) || {}).name, link: 'applications', mail: false }));
  res.json({ document: docView(d) });
});
app.get('/api/documents', auth, (req, res) => {
  res.json({ documents: db.filter('documents', d => d.ownerId === req.user.id && !d.deleted).sort((a, b) => b.uploadedAt - a.uploadedAt).map(docView), categories: req.user.role === 'patient' ? PATIENT_DOC_CATS : VERIFY_DOC_CATS });
});
function canSeeDoc(u, d) {
  if (!d || d.deleted) return false;
  if (d.ownerId === u.id) return true;
  if (d.kind === 'verification') return u.role === 'owner';
  const p = db.get('users', d.ownerId);
  if (u.role === 'clinician') return canAccess(u, p);
  if (u.role === 'admin') return !hospitalDesk(u) && DESK_DOC_CATS.includes(d.category) && canAccess(u, p);
  if (u.role === 'nurse' || u.role === 'pharmacist') return d.kind === 'patient' && canAccess(u, p);   // hospital nurses and the government pharmacy read the full record
  return false;
}
app.get('/api/documents/:id/file', auth, async (req, res) => {
  const d = db.get('documents', req.params.id);
  if (!canSeeDoc(req.user, d)) { if (d) denied(req, 'document'); return res.status(404).json({ error: 'Document not found' }); }
  const buf = await db.getBlob(d.id); if (!buf) return res.status(404).json({ error: 'File missing' });
  if (d.ownerId !== req.user.id) audit(req.user, 'Viewed document', d.category + ' of ' + nameOf(d.ownerId), d.kind === 'patient' ? { patientId: d.ownerId } : {});
  res.removeHeader('Content-Security-Policy');
  res.setHeader('Content-Type', d.mime);
  res.setHeader('Content-Disposition', (d.mime === 'image/heic' || req.query.download ? 'attachment' : 'inline') + '; filename="' + d.filename.replace(/"/g, '') + '"');
  res.setHeader('Cache-Control', 'no-store');
  res.end(buf);
});
app.delete('/api/documents/:id', auth, async (req, res) => {
  const d = db.get('documents', req.params.id);
  if (!d || d.deleted || d.ownerId !== req.user.id) return res.status(404).json({ error: 'Document not found' });
  if (d.kind === 'verification' && req.user.status === 'active') return res.status(400).json({ error: 'Approved verification documents are kept on file' });
  d.deleted = true; d.deletedAt = Date.now(); db.save();
  await db.delBlob(d.id).catch(() => {});
  audit(req.user, 'Deleted document', d.category, d.kind === 'patient' ? { patientId: req.user.id } : {});
  res.json({ ok: true });
});
app.get('/api/patients/:id/documents', auth, STAFF, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  const docs = db.filter('documents', d => d.ownerId === p.id && d.kind === 'patient' && !d.deleted && canSeeDoc(req.user, d));
  res.json({ documents: docs.sort((a, b) => b.uploadedAt - a.uploadedAt).map(docView) });
});

/* profile photos: a patient's photo is health information, so only people who can see that patient can load it */
app.post('/api/me/avatar', auth, rawBody(MAX_AVATAR), async (req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Choose a photo' });
  const mime = sniff(buf); if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return res.status(415).json({ error: 'Use a JPG, PNG or WEBP photo' });
  const u = req.user, old = u.avatarId, fid = db.id('av');
  await db.putBlob(fid, buf);
  u.avatarId = fid; u.avatarMime = mime; db.save();
  if (old) db.delBlob(old).catch(() => {});
  audit(u, 'Updated profile photo', '', u.role === 'patient' ? { patientId: u.id } : {});
  res.json({ user: publicUser(u) });
});
app.delete('/api/me/avatar', auth, async (req, res) => {
  const u = req.user; if (u.avatarId) { await db.delBlob(u.avatarId).catch(() => {}); u.avatarId = null; db.save(); }
  res.json({ user: publicUser(u) });
});
app.get('/api/users/:id/avatar', auth, async (req, res) => {
  const t = db.get('users', req.params.id), me = req.user;
  const ok = t && t.avatarId && (t.id === me.id || (t.role === 'patient' ? canAccess(me, t) : true));
  if (!ok) return res.status(404).end();
  const buf = await db.getBlob(t.avatarId); if (!buf) return res.status(404).end();
  res.setHeader('Content-Type', t.avatarMime || 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.end(buf);
});

/* ======================================================================
   VERIFICATION (doctors and pharmacies) + OWNER CONSOLE
   ====================================================================== */
app.get('/api/verification', auth, (req, res) => {
  const u = req.user, org = orgOf(u);
  res.json({ status: u.status, org: org ? { name: org.name, status: org.status, reviewNote: org.reviewNote || '', regNumber: org.regNumber, licenceNumber: u.licenceNumber, type: u.role === 'pharmacist' ? 'pharmacy' : 'practice' } : null,
    documents: db.filter('documents', d => d.ownerId === u.id && d.kind === 'verification' && !d.deleted).map(docView), categories: VERIFY_DOC_CATS, requireCertificates: REQUIRE_CERTS });
});
app.post('/api/verification/resubmit', auth, (req, res) => {
  const u = req.user, org = orgOf(u);
  if (!org || org.ownerId !== u.id || !['rejected', 'pending'].includes(u.status)) return res.status(400).json({ error: 'Nothing to resubmit' });
  if (REQUIRE_CERTS && !db.find('documents', d => d.ownerId === u.id && d.kind === 'verification' && !d.deleted)) return res.status(400).json({ error: 'Upload your certificate first' });
  u.status = 'pending'; org.status = 'pending'; org.reviewNote = ''; db.save();
  audit(u, 'Resubmitted application', org.name);
  owners().forEach(o => tell(o, { title: 'Application resubmitted: ' + org.name, link: 'applications', mail: { subject: 'An application was resubmitted', lines: ['An applicant uploaded new documents and resubmitted.', 'Sign in to review it.'] } }));
  res.json({ ok: true });
});

function providerView(u) {
  const org = orgOf(u), isDoc = u.role === 'clinician';
  return { id: u.id, name: u.name, email: u.email, role: u.role, kind: isDoc ? 'doctor' : 'pharmacy', status: u.status, createdAt: u.createdAt, specialty: u.specialty, credentials: u.credentials,
    licenceNumber: u.licenceNumber, phone: u.phone, avatar: avatarUrl(u),
    org: org ? { id: org.id, name: org.name, status: org.status, regNumber: org.regNumber, address: org.address, reviewNote: org.reviewNote || '', approvedAt: org.approvedAt } : null,
    documents: db.filter('documents', d => d.ownerId === u.id && d.kind === 'verification' && !d.deleted).map(docView),
    staff: org ? db.filter('users', x => x.id !== u.id && (isDoc ? x.practiceId === org.id : x.pharmacyId === org.id)).length : 0,
    patients: isDoc ? db.filter('users', p => p.role === 'patient' && p.primaryClinicianId === u.id).length : undefined };
}
const providerOwners = () => db.filter('users', u => (u.role === 'clinician' || u.role === 'pharmacist') && isOrgOwner(u));
app.get('/api/owner/overview', auth, OWNER, (req, res) => {
  const now = Date.now(), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const users = db.all('users'), appts = db.all('appointments'), rx = db.all('prescriptions'), inv = db.all('invoices');
  const weeks = [];
  for (let w = 7; w >= 0; w--) { const s = now - (w + 1) * 7 * DAY, e = now - w * 7 * DAY; weeks.push({ start: s, patients: users.filter(u => u.role === 'patient' && u.createdAt >= s && u.createdAt < e).length, visits: appts.filter(a => a.status === 'done' && a.completedAt >= s && a.completedAt < e).length }); }
  const byPractice = db.filter('practices', p => p.status === 'approved').map(p => ({ name: p.name, patients: users.filter(u => u.role === 'patient' && clinicianIdsOf(p.id).includes(u.primaryClinicianId)).length,
    visits30: appts.filter(a => a.status === 'done' && a.completedAt > now - 30 * DAY && clinicianIdsOf(p.id).includes(a.clinicianId)).length,
    billed30: +inv.filter(i => i.practiceId === p.id && i.createdAt > now - 30 * DAY).reduce((s, i) => s + i.total, 0).toFixed(2) }));
  const byPharmacy = approvedPharmacies().map(p => ({ name: p.name, dispensed30: rx.filter(r => r.dispensedPharmacy === p.name && r.dispensedAt > now - 30 * DAY).length, staff: users.filter(u => u.pharmacyId === p.id).length }));
  res.json({
    counts: { doctors: users.filter(u => u.role === 'clinician' && u.status === 'active').length, pharmacies: approvedPharmacies().length,
      patients: users.filter(u => u.role === 'patient' && !u.sample).length, frontDesk: users.filter(u => u.role === 'admin').length, pharmacists: users.filter(u => u.role === 'pharmacist').length,
      pending: providerOwners().filter(u => u.status === 'pending').length, betaPending: betaPeople().filter(u => u.status === 'pending').length, betaActive: betaPeople().filter(u => u.status === 'active').length, betaCap: BETA_CAP, suspended: providerOwners().filter(u => u.status === 'suspended').length,
      apptsToday: appts.filter(a => a.start >= t0.getTime() && a.start < t0.getTime() + DAY && a.status !== 'cancelled').length,
      visits30: appts.filter(a => a.status === 'done' && a.completedAt > now - 30 * DAY).length,
      rxSent30: rx.filter(r => r.createdAt > now - 30 * DAY && r.status !== 'cancelled').length, rxDispensed30: rx.filter(r => r.dispensedAt > now - 30 * DAY).length,
      billed30: +inv.filter(i => i.createdAt > now - 30 * DAY).reduce((s, i) => s + i.total, 0).toFixed(2),
      emails30: db.filter('outbox', e => e.at > now - 30 * DAY).length, emailsFailed30: db.filter('outbox', e => e.at > now - 30 * DAY && e.status === 'failed').length },
    weeks, byPractice, byPharmacy,
    system: { requireCertificates: REQUIRE_CERTS, storage: db.mode, encrypted: db.encrypted, email: mailer.configured, emailFrom: mailer.configured ? mailer.from : null, audit: db.verifyAudit(), requireMfa: REQUIRE_MFA, idleMinutes: Math.round(IDLE_MS / 6e4) },
    pendingList: providerOwners().filter(u => u.status === 'pending').sort((a, b) => b.createdAt - a.createdAt).map(providerView)
  });
});
app.get('/api/owner/providers', auth, OWNER, (req, res) => {
  const rank = { pending: 0, rejected: 1, suspended: 2, active: 3 };
  res.json({ providers: providerOwners().sort((a, b) => (rank[a.status] - rank[b.status]) || b.createdAt - a.createdAt).map(providerView) });
});
app.post('/api/owner/providers/:id/decision', auth, OWNER, (req, res) => {
  const u = db.get('users', req.params.id), org = u && orgOf(u);
  if (!u || !org || org.ownerId !== u.id) return res.status(404).json({ error: 'Provider not found' });
  const action = (req.body || {}).action, reason = str((req.body || {}).reason, 500), kind = u.role === 'clinician' ? 'doctor' : 'pharmacy';
  const staffIds = db.filter('users', x => x.id !== u.id && (u.role === 'clinician' ? x.practiceId === org.id : x.pharmacyId === org.id)).map(x => x.id);
  if (action === 'approve') {
    if (REQUIRE_CERTS && !db.find('documents', d => d.ownerId === u.id && d.kind === 'verification' && !d.deleted)) return res.status(400).json({ error: 'There is no certificate on file to verify' });
    u.status = 'active'; org.status = 'approved'; org.approvedAt = Date.now(); org.approvedBy = req.user.id; org.reviewNote = '';
    try { u.role === 'clinician' ? SAMPLE.forDoctor(u) : SAMPLE.forPharmacy(u); } catch (e) { console.error('sample data:', e.message); }
    tell(u.id, { title: 'Your ' + kind + ' account is approved', mail: { subject: 'Your Telecare Grenada application is approved', lines: ['Good news: your credentials were verified and your ' + kind + ' account is now active.', u.role === 'clinician' ? 'Sign in to set your fees and invite your front-desk staff.' : 'Sign in to start receiving e-prescriptions and invite your pharmacists.'] } });
  } else if (action === 'reject') {
    if (reason.length < 5) return res.status(400).json({ error: 'Give the applicant a reason' });
    u.status = 'rejected'; org.status = 'rejected'; org.reviewNote = reason;
    tell(u.id, { title: 'Your application needs attention', mail: { subject: 'Your Telecare Grenada application needs attention', lines: ['We could not approve your application yet.', 'Reason: ' + reason, 'Sign in to upload new documents and resubmit.'] } });
  } else if (action === 'suspend') {
    if (reason.length < 5) return res.status(400).json({ error: 'Give a reason for revoking access' });
    u.status = 'suspended'; org.status = 'suspended'; org.reviewNote = reason; org.suspendedAt = Date.now();
    [u.id, ...staffIds].forEach(revokeSessions);
    tell(u.id, { title: 'Your access was revoked', mail: { subject: 'Your Telecare Grenada access was revoked', lines: ['Access for ' + org.name + ' has been revoked.', 'Reason: ' + reason, 'Contact Telecare Grenada if you believe this is a mistake.'] } });
  } else if (action === 'reinstate') {
    u.status = 'active'; org.status = 'approved'; org.reviewNote = ''; org.suspendedAt = null;
    tell(u.id, { title: 'Your access was restored', mail: { subject: 'Your Telecare Grenada access was restored', lines: ['Access for ' + org.name + ' has been restored. You and your staff can sign in again.'] } });
  } else return res.status(400).json({ error: 'Unknown action' });
  db.save();
  audit(req.user, { approve: 'Approved', reject: 'Rejected', suspend: 'Revoked access for', reinstate: 'Reinstated' }[action] + ' ' + kind, org.name + (reason ? ': ' + reason : ''), { flag: 'security' });
  ping(owners(), staffIds);
  res.json({ provider: providerView(u) });
});
/* Owner: beta sign-ups (patients who registered themselves). Verify, decline, revoke and restore. */
const betaPeople = () => db.filter('users', u => u.role === 'patient' && !u.sample && !u.demoAccount && !u.registeredBy);
function betaView(u) {
  const doc = db.get('users', u.requestedClinicianId || u.primaryClinicianId);
  return { id: u.id, name: u.name, signupName: u.signupName || u.name, email: u.email, phone: u.phone || '', dob: u.dob || '', status: u.status, createdAt: u.createdAt, note: u.betaNote || '',
    doctor: doc ? doc.name : '', termsVersion: u.termsVersion || null, termsAcceptedAt: u.termsAcceptedAt || null, approvedAt: u.betaApprovedAt || null, lastSeen: Math.max(0, ...db.filter('sessions', s => s.uid === u.id).map(s => s.lastSeen)) || null,
    devices: (u.knownDevices || []).length, avatar: avatarUrl(u), hold: holdOf(u) ? { kind: holdOf(u).kind, reason: holdOf(u).reason, until: holdOf(u).until || null } : null };
}
app.get('/api/owner/beta', auth, OWNER, (req, res) => {
  const rank = { pending: 0, active: 1, declined: 2, revoked: 3 };
  const list = betaPeople().sort((a, b) => ((rank[a.status] ?? 4) - (rank[b.status] ?? 4)) || b.createdAt - a.createdAt).map(betaView);
  res.json({ people: list, cap: BETA_CAP, active: list.filter(u => u.status === 'active').length, approval: BETA_APPROVAL, termsVersion: BETA.TERMS.version });
});
app.post('/api/owner/beta/:id/decision', auth, OWNER, (req, res) => {
  const u = db.get('users', req.params.id);
  if (!u || !betaPeople().includes(u)) return res.status(404).json({ error: 'Sign-up not found' });
  const action = (req.body || {}).action, reason = str((req.body || {}).reason, 500);
  if (action === 'approve' || action === 'restore') {
    if (u.status === 'active') return res.status(400).json({ error: 'Already active' });
    if (betaPeople().filter(x => x.status === 'active').length >= BETA_CAP) return res.status(400).json({ error: 'The beta is full (' + BETA_CAP + ' testers). Revoke someone, or raise BETA_CAP in Render.' });
    const first = !u.betaApprovedAt;
    u.status = 'active'; u.betaNote = ''; u.betaApprovedAt = u.betaApprovedAt || Date.now(); u.betaApprovedBy = req.user.id;
    if (!u.primaryClinicianId && u.requestedClinicianId) {
      const doc = db.get('users', u.requestedClinicianId);
      u.primaryClinicianId = doc && activeUser(doc) ? doc.id : (db.find('users', c => c.role === 'clinician' && activeUser(c)) || {}).id;
      delete u.requestedClinicianId;
    }
    if (first) {
      try { SAMPLE.forPatient(u); } catch (e) { console.error('sample data:', e.message); }
      if (u.primaryClinicianId) tell(u.primaryClinicianId, { title: 'New patient registered with you: ' + u.name, link: 'patients', mail: { subject: 'A new patient registered with your practice', lines: ['A new patient chose you as their doctor on Telecare.', 'Sign in to see their details.'] } });
    }
    tell(u.id, { title: action === 'approve' ? 'Your Telecare beta access is approved' : 'Your Telecare access was restored', mail: { subject: action === 'approve' ? 'You are in: your Telecare beta access is approved' : 'Your Telecare access was restored',
      lines: [action === 'approve' ? 'Good news: the Telecare team verified your account and your beta access is now active.' : 'Your access to Telecare has been restored.', 'Sign in with the email and password you chose. Please keep Telecare and your sign-in confidential.'] } });
  } else if (action === 'decline' || action === 'revoke') {
    if (action === 'revoke' && reason.length < 5) return res.status(400).json({ error: 'Give a reason for revoking access' });
    if (action === 'decline' && u.status !== 'pending') return res.status(400).json({ error: 'Only a waiting sign-up can be declined' });
    u.status = action === 'decline' ? 'declined' : 'revoked'; u.betaNote = reason; revokeSessions(u.id);
    tell(u.id, { title: action === 'decline' ? 'Your beta request was not approved' : 'Your Telecare access was revoked', mail: { subject: action === 'decline' ? 'Your Telecare beta request' : 'Your Telecare access was revoked',
      lines: action === 'decline' ? ['Thank you for your interest in Telecare. We are not able to approve your beta request at this time.', reason ? 'Note: ' + reason : 'The beta has a limited number of places.']
        : ['Your access to the Telecare beta has been revoked.', 'Reason: ' + reason, 'Your obligations under the beta confidentiality and copyright notice continue.'] } });
  } else return res.status(400).json({ error: 'Unknown action' });
  db.save();
  audit(req.user, { approve: 'Approved beta tester', restore: 'Restored beta tester', decline: 'Declined beta sign-up', revoke: 'Revoked beta tester' }[action], u.name + ' (' + u.email + ')' + (reason ? ': ' + reason : ''), { flag: 'security' });
  ping(owners(), u.id);
  res.json({ person: betaView(u) });
});

/* Owner: find any account and create a one-time password reset link (for when email cannot be delivered).
   Shows names, emails, roles and organisations only, never health information. */
app.get('/api/owner/users', auth, OWNER, (req, res) => {
  const q = str(req.query.q, 80).toLowerCase();
  const ROLE = { patient: 'Patient', clinician: 'Doctor', admin: 'Front desk', pharmacist: 'Pharmacy', owner: 'Owner', nurse: 'Nurse', hospadmin: 'Hospital administrator', itstaff: 'IT support' };
  const list = db.filter('users', u => !u.sample && (!q || (u.name + ' ' + u.email).toLowerCase().includes(q)))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 200)
    .map(u => ({ id: u.id, name: u.name, email: u.email, role: u.role, roleLabel: u.role === 'pharmacist' && isOrgOwner(u) ? 'Pharmacy manager' : u.role === 'pharmacist' ? 'Pharmacist' : ROLE[u.role],
      org: (orgOf(u) || {}).name || '', status: u.disabled ? 'disabled' : u.status, hold: holdOf(u) ? { kind: holdOf(u).kind, reason: holdOf(u).reason, at: holdOf(u).at, until: holdOf(u).until || null } : null, self: u.id === req.user.id, createdAt: u.createdAt, locked: !!(u.lockedUntil && u.lockedUntil > Date.now()), avatar: avatarUrl(u) }));
  res.json({ users: list, total: db.filter('users', u => !u.sample).length });
});
app.post('/api/owner/users/:id/reset', auth, OWNER, async (req, res) => {
  const u = db.get('users', req.params.id);
  if (!u) return res.status(404).json({ error: 'Account not found' });
  const link = makeLink(u.id, 'reset', DAY);
  u.lockedUntil = null; u.failedLogins = 0; revokeSessions(u.id); db.save();
  const r = await sendEmail(u, { subject: 'Reset your Telecare Grenada password', lines: ['The Telecare Grenada team created a password reset link for you.', 'The link works once and expires in 24 hours.'], url: link, buttonLabel: 'Choose a new password' }, { force: true });
  audit(req.user, 'Created password reset link', u.name + ' (' + u.email + ')', { flag: 'security' });
  res.json({ link, emailed: !!(r && r.status === 'sent') });
});
/* Owner: suspend, revoke or restore any single account. Records are kept; the person is signed out everywhere at once. */
app.post('/api/owner/users/:id/access', auth, OWNER, (req, res) => {
  const u = db.get('users', req.params.id);
  if (!u || u.sample) return res.status(404).json({ error: 'Account not found' });
  if (u.id === req.user.id) return res.status(400).json({ error: 'You cannot suspend or revoke your own account' });
  const b = req.body || {}, action = b.action, reason = str(b.reason, 500), days = Number(b.days) || 0;
  if (action === 'suspend' || action === 'revoke') {
    if (reason.length < 5) return res.status(400).json({ error: 'Give a reason (at least 5 characters)' });
    if (action === 'suspend' && days && (days < 1 || days > 365)) return res.status(400).json({ error: 'Choose between 1 and 365 days' });
    u.accessHold = { kind: action === 'suspend' ? 'suspended' : 'revoked', reason, at: Date.now(), by: req.user.id, until: action === 'suspend' && days ? Date.now() + days * DAY : null };
    revokeSessions(u.id);
    const until = u.accessHold.until ? ' until ' + fmtWhen(u.accessHold.until) : '';
    tell(u.id, { title: action === 'suspend' ? 'Your Telecare access is suspended' : 'Your Telecare access was revoked', mail: { subject: action === 'suspend' ? 'Your Telecare access is suspended' : 'Your Telecare access was revoked',
      lines: action === 'suspend' ? ['Your access to Telecare has been suspended' + until + '.', 'Reason: ' + reason, 'Contact the Telecare team if you have questions.']
        : ['Your access to Telecare has been revoked.', 'Reason: ' + reason, 'Your obligations under the beta confidentiality and copyright notice continue.'] } });
  } else if (action === 'restore') {
    if (!u.accessHold) return res.status(400).json({ error: 'This account is not suspended or revoked' });
    u.accessHold = null;
    tell(u.id, { title: 'Your Telecare access was restored', mail: { subject: 'Your Telecare access was restored', lines: ['Your access to Telecare has been restored. You can sign in again.'] } });
  } else return res.status(400).json({ error: 'Unknown action' });
  db.save();
  audit(req.user, { suspend: 'Suspended account', revoke: 'Revoked account', restore: 'Restored account' }[action], u.name + ' (' + u.email + ')' + (reason ? ': ' + reason : '') + (action === 'suspend' ? (days ? ', ' + days + ' days' : ', until restored') : ''), { flag: 'security' });
  ping(owners(), u.id);
  res.json({ ok: true });
});
app.get('/api/owner/outbox', auth, OWNER, (req, res) => {
  res.json({ emails: db.all('outbox').slice(-200).reverse().map(e => ({ ...e, toName: nameOf(e.uid) })), configured: mailer.configured, from: mailer.from });
});

/* ======================================================================
   META & SUMMARY
   ====================================================================== */
/* diagnosis codes: search in ICD-9-CM, ICD-10 or ICD-11; every result carries the WHO ICD-10 code that is stored */
const icdLimit = SEC.limiter(120, 60e3);
app.get('/api/icd/search', auth, (req, res) => {
  if (req.user.role === 'patient') return res.status(403).json({ error: 'You do not have access to this' });
  if (icdLimit(req.user.id)) return res.status(429).json({ error: 'Too many searches. Please slow down.' });
  const sys = ['9', '10', '11'].includes(req.query.system) ? req.query.system : '10';
  if (sys === '11' && !ICD.icd11On) return res.status(400).json({ error: 'ICD-11 is not switched on yet' });
  res.json({ results: ICD.search(str(req.query.q, 80), sys, 30) });
});
app.get('/api/icd/describe', auth, (req, res) => {
  const codes = str(req.query.codes, 600).split(',').map(x => x.trim()).filter(Boolean).slice(0, 50);
  res.json({ codes: codes.map(c => { const d = ICD.describe(c); return d && { ...d, asked: c }; }).filter(Boolean) });
});
app.get('/api/meta', auth, async (req, res) => {
  const u = req.user;
  const sys = ICD.SYSTEMS().some(x => x.id === u.icdSystem && x.on) ? u.icdSystem : ICD_DEFAULT;
  const out = { em: REF.EM_CODES, icd: REF.ICD10.map(x => ICD.describe(x.code)), icdSystems: ICD.SYSTEMS(), icdSystem: sys, pharmacies: pharmacyNames(), insurers: REF.INSURERS, coveragePct: REF.COVERAGE_PCT,
    labs: Object.entries(REF.LAB_TESTS).map(([key, t]) => ({ key, name: t.name })), idleMs: IDLE_MS, emailConfigured: mailer.configured, watermark: WATERMARK, copyright: '© ' + new Date().getFullYear() + ' Savvy Tech. All rights reserved. Confidential beta.',
    clinicians: (u.role === 'patient' ? bookableClinicians(u) : (u.role === 'clinician' || u.role === 'admin') ? clinicianIdsOf(u.practiceId).map(id => db.get('users', id)) : []).map(brief),
    docCategories: u.role === 'patient' ? PATIENT_DOC_CATS : VERIFY_DOC_CATS, iceServers: VIDEO.enabled ? [] : await iceServers(), videoProvider: VIDEO.provider };
  if (u.role === 'clinician') { out.directory = db.filter('users', x => x.role === 'clinician' && x.id !== u.id && activeUser(x)).map(brief); out.fees = feesOf(u); }
  if (u.role === 'patient') { out.primaryClinicianId = u.primaryClinicianId; out.careTeamIds = [...careTeam(u)];
    out.careGrants = activeGrants(u.id).filter(g => g.type !== 'share').map(g => ({ id: g.id, clinicianId: g.clinicianId, type: g.type, createdAt: g.createdAt })); }
  res.json(out);
});
app.get('/api/summary', auth, (req, res) => {
  const me = req.user;
  const unreadNotes = db.filter('notifications', n => n.uid === me.id && !n.read).length;
  if (me.role === 'owner') return res.json({ unreadNotifications: unreadNotes, pending: providerOwners().filter(u => u.status === 'pending').length, betaPending: betaPeople().filter(u => u.status === 'pending').length, openTickets: db.filter('tickets', t => t.status !== 'resolved' && t.unreadOwner).length });
  if (me.role === 'patient') {
    const inv = db.filter('invoices', i => i.patientId === me.id && i.status === 'open');
    return res.json({ unreadNotifications: unreadNotes,
      unreadMessages: db.filter('threads', t => t.patientId === me.id && t.unread && t.unread[me.id]).length,
      newResults: db.filter('labs', l => l.patientId === me.id && l.status === 'released' && !l.viewedByPatient).length,
      balanceDue: +inv.reduce((s, i) => s + (i.patientPortion - i.patientPaid), 0).toFixed(2) });
  }
  if (HOSP.roles.includes(me.role)) return res.json({ unreadNotifications: unreadNotes, ...HOSP.summary(me) });
  if (me.role === 'pharmacist') {
    const open = db.filter('prescriptions', r => r.status === 'sent' && pharmSees(me, r)), orders = new Set(open.map(r => r.orderId));
    return res.json({ unreadNotifications: unreadNotes, openItems: open.length, openOrders: orders.size,
      partial: [...orders].filter(o => db.find('prescriptions', r => r.orderId === o && r.status === 'dispensed')).length });
  }
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const s0 = t0.getTime(), s1 = s0 + DAY;
  const clinIds = clinicianIdsOf(me.practiceId), inv = db.filter('invoices', i => i.practiceId === me.practiceId);
  if (me.role === 'admin') {
    const todays = db.filter('appointments', a => clinIds.includes(a.clinicianId) && a.start >= s0 && a.start < s1 && a.status !== 'cancelled');
    return res.json({ unreadNotifications: unreadNotes, today: todays.length, toCheckIn: todays.filter(a => a.status === 'scheduled').length, checkedIn: todays.filter(a => a.status === 'checked_in').length,
      claimsDenied: inv.filter(i => i.claim.status === 'denied').length, claimsPending: inv.filter(i => i.claim.status === 'submitted').length, openStatements: inv.filter(i => i.status === 'open').length });
  }
  const unread = db.filter('threads', t => t.clinicianId === me.id && t.unread && t.unread[me.id]).length;
  const refills = db.filter('refills', r => r.clinicianId === me.id && r.status === 'pending').length;
  const results = db.filter('labs', l => l.orderedBy === me.id && l.status === 'resulted').length;
  res.json({ unreadNotifications: unreadNotes, unreadMessages: unread, pendingRefills: refills, resultsToReview: results, inbox: unread + refills + results,
    checkedIn: db.filter('appointments', a => a.status === 'checked_in' && a.clinicianId === me.id).length });
});

/* ======================================================================
   FEES (set by each doctor)
   ====================================================================== */
app.get('/api/fees', auth, CLIN, (req, res) => res.json({ fees: feesOf(req.user) }));
app.put('/api/fees', auth, CLIN, (req, res) => {
  const b = req.body || {}, cur = feesOf(req.user);
  const amt = v => { const n = Math.round(Number(v) * 100) / 100; return v !== '' && v != null && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null; };
  const visits = Object.keys(REF.EM_CODES).map(code => {
    const inb = (Array.isArray(b.visits) ? b.visits : []).find(v => v.code === code) || {}, old = cur.visits.find(v => v.code === code) || { code, label: code, amount: REF.EM_CODES[code].fee };
    const a = amt(inb.amount); return { code, label: str(inb.label, 60) || old.label, amount: a == null ? old.amount : a };
  });
  const extras = (Array.isArray(b.extras) ? b.extras : []).slice(0, 20).map(x => ({ id: str(x.id, 20) || db.id('x'), label: str(x.label, 80), amount: amt(x.amount) })).filter(x => x.label && x.amount != null);
  const defaultCode = visits.some(v => v.code === b.defaultCode) ? b.defaultCode : cur.defaultCode;
  const hb = b.home || {}, home = { offered: hb.offered != null ? !!hb.offered : cur.home.offered, amount: amt(hb.amount) != null ? amt(hb.amount) : cur.home.amount, area: hb.area != null ? str(hb.area, 120) : cur.home.area };
  req.user.fees = { visits, extras, defaultCode, home, updatedAt: Date.now() }; db.save();
  audit(req.user, 'Updated fee schedule', visits.map(v => v.label + ' ' + money(v.amount)).join(', '));
  ping(practiceDesk(req.user.practiceId));
  res.json({ fees: req.user.fees });
});

/* ======================================================================
   ORGANISATION STAFF: doctors manage front desk, pharmacies manage pharmacists
   ====================================================================== */
app.get('/api/org', auth, only('clinician', 'admin', 'pharmacist'), (req, res) => {
  const u = req.user, org = orgOf(u), isPh = u.role === 'pharmacist';
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const staff = db.filter('users', x => isPh ? x.pharmacyId === org.id : x.practiceId === org.id).map(x => ({
    id: x.id, name: x.name, email: x.email, role: x.role, title: x.title, specialty: x.specialty, disabled: !!x.disabled, mfaEnabled: !!(x.mfa && x.mfa.enabled), avatar: avatarUrl(x),
    invited: !x.passwordChangedAt && !!db.find('tokens', t => t.uid === x.id && t.kind === 'invite' && !t.usedAt), createdAt: x.createdAt, isOwner: org.ownerId === x.id,
    today: x.role === 'clinician' ? db.filter('appointments', a => a.clinicianId === x.id && a.status !== 'cancelled' && a.start >= t0.getTime() && a.start < t0.getTime() + DAY).length : null }));
  res.json({ org: { id: org.id, name: org.name, status: org.status, type: isPh ? 'pharmacy' : 'practice', regNumber: org.regNumber, address: org.address }, staff, isOwner: org.ownerId === u.id, staffRole: isPh ? 'pharmacist' : 'admin' });
});
function orgOwnerOnly(req, res, next) { if (!isOrgOwner(req.user) || req.user.role === 'admin') { denied(req, 'staff management'); return res.status(403).json({ error: 'Only the ' + (req.user.role === 'pharmacist' ? 'pharmacy manager' : 'practice doctor') + ' can manage staff' }); } next(); }
function ownStaff(req, res) {
  const me = req.user, u = db.get('users', req.params.id), isPh = me.role === 'pharmacist';
  const ok = u && u.id !== me.id && (isPh ? u.role === 'pharmacist' && u.pharmacyId === me.pharmacyId : u.role === 'admin' && u.practiceId === me.practiceId);
  if (!ok) { denied(req, 'staff account'); res.status(404).json({ error: 'Staff member not found' }); return null; }
  return u;
}
app.post('/api/org/staff', auth, only('clinician', 'pharmacist'), orgOwnerOnly, async (req, res) => {
  const b = req.body || {}, me = req.user, isPh = me.role === 'pharmacist', org = orgOf(me);
  const name = str(b.name, 120), email = str(b.email, 200).toLowerCase();
  if (!name || !validEmail(email)) return res.status(400).json({ error: 'Enter a name and a valid email' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already in use' });
  const u = db.insert('users', { id: db.id('u'), role: isPh ? 'pharmacist' : 'admin', name, email, title: str(b.title, 80) || (isPh ? 'Pharmacist' : 'Front Desk'), status: 'active', emailNotifications: true,
    ...(isPh ? { pharmacyId: org.id, pharmacy: org.name, credentials: 'RPh' } : { practiceId: org.id }), createdBy: me.id,
    passHash: await bcrypt.hash(SEC.newToken(), BCRYPT_COST), createdAt: Date.now() });
  const link = await inviteUser(u, me, org.name);
  audit(me, isPh ? 'Created pharmacist account' : 'Created front-desk account', name, { flag: 'security' });
  ping(isPh ? db.filter('users', x => x.pharmacyId === org.id).map(x => x.id) : practiceStaff(org.id));
  res.json({ user: publicUser(u), inviteLink: link, emailed: mailer.configured });
});
app.post('/api/org/staff/:id/status', auth, only('clinician', 'pharmacist'), orgOwnerOnly, (req, res) => {
  const u = ownStaff(req, res); if (!u) return;
  u.disabled = !!(req.body || {}).disabled; if (u.disabled) revokeSessions(u.id);
  audit(req.user, (u.disabled ? 'Revoked access for ' : 'Restored access for ') + u.role, u.name, { flag: 'security' }); db.save();
  sendEmail(u, { subject: 'Your Telecare Grenada access was ' + (u.disabled ? 'revoked' : 'restored'), lines: [(u.disabled ? 'Your access at ' + (orgOf(u) || {}).name + ' was revoked by ' + req.user.name + '.' : 'Your access at ' + (orgOf(u) || {}).name + ' was restored.')] }, { force: true }).catch(() => {});
  res.json({ ok: true });
});
app.post('/api/org/staff/:id/reset', auth, only('clinician', 'pharmacist'), orgOwnerOnly, async (req, res) => {
  const u = ownStaff(req, res); if (!u) return;
  u.passHash = await bcrypt.hash(SEC.newToken(), BCRYPT_COST); u.mfa = null; u.lockedUntil = null; u.failedLogins = 0; u.passwordChangedAt = null;
  revokeSessions(u.id);
  const link = await inviteUser(u, req.user, (orgOf(u) || {}).name);
  audit(req.user, 'Reset staff sign-in', u.name, { flag: 'security' }); db.save();
  res.json({ inviteLink: link, emailed: mailer.configured });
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
    const o = { ...brief(p), phone: p.phone, nextVisit: next ? next.start : null, lastVisit: last ? last.completedAt : null, balance: hospitalDesk(me) ? 0 : +balance.toFixed(2),
      primaryClinicianName: nameOf(p.primaryClinicianId), access: me.role === 'clinician' ? accessType(me, p) : (clinIds.includes(p.primaryClinicianId) ? 'primary' : 'referral'),
      documents: db.filter('documents', d => d.ownerId === p.id && d.kind === 'patient' && !d.deleted && canSeeDoc(me, d)).length };
    if (me.role === 'clinician') { o.conditions = (p.conditions || []).map(c => c.name); o.allergies = (p.allergies || []).map(a => a.name); }
    return o;
  }).sort((a, b) => a.name.localeCompare(b.name));
  res.json({ patients: list });
});
app.get('/api/patients/:id', auth, STAFF, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  if (req.user.role === 'admin') audit(req.user, 'Viewed registration', p.name, { patientId: p.id });
  res.json({ patient: req.user.role === 'admin' ? adminPatient(p) : publicUser(p), careTeam: [...careTeam(p)].map(id => brief(db.get('users', id))) });
});
app.get('/api/me/profile', auth, PAT, (req, res) => res.json({ patient: publicUser(req.user), careTeam: [...careTeam(req.user)].map(id => brief(db.get('users', id))) }));
app.post('/api/patients', auth, STAFF, async (req, res) => {
  const b = req.body || {}, me = req.user;
  const name = str(b.name, 120), email = str(b.email, 200).toLowerCase();
  if (!name) return res.status(400).json({ error: 'Enter the patient\'s full name' });
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address for the patient portal' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already registered' });
  const clinIds = clinicianIdsOf(me.practiceId);
  const primary = me.role === 'clinician' ? me.id : (clinIds.includes(b.clinicianId) ? b.clinicianId : clinIds[0]);
  if (!primary) return res.status(400).json({ error: 'Your practice has no active doctor' });
  const user = db.insert('users', { id: db.id('u'), role: 'patient', email, name, passHash: await bcrypt.hash(SEC.newToken(), BCRYPT_COST), createdAt: Date.now(), registeredBy: me.id, status: 'active', emailNotifications: true,
    mrn: 'TG-' + (10600 + db.filter('users', u => u.role === 'patient').length + 1), dob: str(b.dob, 10), sex: str(b.sex, 20), phone: str(b.phone, 40), address: str(b.address, 160),
    insurer: REF.INSURERS.includes(b.insurer) ? b.insurer : 'Self-pay', policyNo: str(b.policyNo, 40), primaryClinicianId: primary,
    conditions: [], allergies: [], meds: [], immunizations: [], vitals: [] });
  try { SAMPLE.forPatient(user); } catch (e) { console.error('sample data:', e.message); }
  const link = await inviteUser(user, me, practiceName(me.practiceId));
  audit(me, 'Registered patient', name + ' (' + user.mrn + ')', { patientId: user.id });
  if (me.id !== primary) tell(primary, { title: 'New patient registered: ' + name, link: 'patients', mail: false });
  ping(staffFor(user));
  res.json({ patient: adminPatient(user), inviteLink: link, emailed: mailer.configured });
});
app.get('/api/patients/:id/chart', auth, CLIN, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  const how = accessType(req.user, p);
  if (req.query.log !== '0') audit(req.user, 'Opened chart', p.name + (how && how !== 'primary' ? ' (' + how + ')' : ''), { patientId: p.id, flag: how === 'emergency' ? 'emergency' : null });
  res.json({
    patient: publicUser(p), access: how, readOnly: !canTreat(req.user, p), nursingNotes: HOSP.notesFor(p),
    careTeam: [...careTeam(p)].map(id => brief(db.get('users', id))),
    grants: db.filter('referrals', g => g.patientId === p.id).sort((a, b) => b.createdAt - a.createdAt).map(grantView),
    appointments: db.filter('appointments', a => a.patientId === p.id && a.status !== 'cancelled').sort((a, b) => b.start - a.start).map(a => apptView(a, req.user)),
    labs: db.filter('labs', l => l.patientId === p.id).sort((a, b) => b.orderedAt - a.orderedAt).map(labView),
    refills: db.filter('refills', r => r.patientId === p.id).sort((a, b) => b.createdAt - a.createdAt).map(refillView),
    invoices: db.filter('invoices', i => i.patientId === p.id && i.practiceId === req.user.practiceId).sort((a, b) => b.createdAt - a.createdAt).map(invoiceView),
    prescriptions: db.filter('prescriptions', r => r.patientId === p.id && r.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt).map(rxView),
    threads: db.filter('threads', t => t.patientId === p.id && t.clinicianId === req.user.id).sort((a, b) => b.updatedAt - a.updatedAt).map(t => threadView(t, req.user.id)),
    documents: db.filter('documents', d => d.ownerId === p.id && d.kind === 'patient' && !d.deleted).sort((a, b) => b.uploadedAt - a.uploadedAt).map(docView)
  });
});
/* the health file as a PDF (works where the browser's print dialog does not, e.g. the iPhone home-screen app) */
const filePdf = require('./filepdf');
function sendFilePdf(req, res, p, forDoctor) {
  const F = patientFile(p, req.user);
  if (forDoctor) F.patient = publicUser(p);
  const name = (p.name || 'patient').replace(/[^\w]+/g, '-') + '-health-file.pdf';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', (req.query.inline ? 'inline' : 'attachment') + '; filename="' + name + '"');
  res.setHeader('Cache-Control', 'no-store');
  filePdf(F, { forDoctor, baseUrl: BASE_URL }).pipe(res);
}
app.get('/api/me/file.pdf', auth, PAT, (req, res) => { audit(req.user, 'Downloaded own health file (PDF)', '', { patientId: req.user.id }); sendFilePdf(req, res, req.user, false); });
app.get('/api/patients/:id/file.pdf', auth, RECORD_READERS, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  audit(req.user, 'Downloaded patient file (PDF)', p.name, { patientId: p.id });
  sendFilePdf(req, res, p, true);
});
app.get('/api/patients/:id/file', auth, RECORD_READERS, (req, res) => {
  const p = patientFor(req, res); if (!p) return;
  audit(req.user, 'Opened patient file', p.name, { patientId: p.id });
  res.json({ ...patientFile(p, req.user), access: accessType(req.user, p), readOnly: !canTreat(req.user, p) });
});

function cleanList(arr, fields) {
  if (!Array.isArray(arr)) return null;
  return arr.slice(0, 100).map(x => { const o = { id: str(x.id, 40) || db.id('c') }; fields.forEach(f => { const v = str(x[f], 200); if (f !== 'source' || v) o[f] = v; }); return o; });
}
app.patch('/api/patients/:id', auth, (req, res) => {
  if (!['clinician', 'admin', 'patient'].includes(req.user.role)) return res.status(403).json({ error: 'You do not have access to this' });
  const p = patientFor(req, res, null, { write: true }); if (!p) return;
  const b = req.body || {}, patch = {}, me = req.user;
  if (me.role === 'clinician') {
    const c = cleanList(b.conditions, ['name', 'code', 'since', 'source']); if (c) patch.conditions = c;
    const a = cleanList(b.allergies, ['name', 'reaction', 'severity', 'source']); if (a) patch.allergies = a;
    const m = cleanList(b.meds, ['name', 'dose', 'freq', 'status', 'source']); if (m) patch.meds = m;
    const im = cleanList(b.immunizations, ['name', 'date', 'source']); if (im) patch.immunizations = im;
  }
  ['phone', 'address', 'dob', 'sex', 'emergencyContact'].forEach(f => { if (b[f] != null) patch[f] = str(b[f], 160); });
  if (b.insurer != null && REF.INSURERS.includes(b.insurer)) patch.insurer = b.insurer;
  if (b.policyNo != null) patch.policyNo = str(b.policyNo, 40);
  if (b.preferredPharmacy != null && (b.preferredPharmacy === '' || pharmacyNames().includes(b.preferredPharmacy))) patch.preferredPharmacy = b.preferredPharmacy;
  if (me.role === 'patient' && b.primaryClinicianId && b.primaryClinicianId !== p.primaryClinicianId) {
    const doc = db.get('users', b.primaryClinicianId);
    if (!doc || doc.role !== 'clinician' || !activeUser(doc)) return res.status(400).json({ error: 'Choose a doctor' });
    const old = p.primaryClinicianId;
    patch.primaryClinicianId = doc.id;
    // the previous doctor keeps access as a care-team doctor, which the patient can remove in Privacy & security
    if (old && !activeGrants(p.id).some(g => g.clinicianId === old && g.type !== 'share')) db.insert('referrals', { id: db.id('ref'), type: 'patient', patientId: p.id, clinicianId: old, fromId: p.id, reason: 'Previous preferred doctor', active: true, createdAt: Date.now(), expiresAt: null });
    activeGrants(p.id).filter(g => g.clinicianId === doc.id && g.type !== 'share').forEach(g => { g.active = false; g.endedAt = Date.now(); g.endedBy = p.id; });
    tell(doc.id, { title: p.name + ' chose you as their preferred doctor', link: 'patients', mail: { subject: 'A patient chose you as their preferred doctor', lines: ['A patient on Telecare Grenada chose you as their preferred doctor.', 'Sign in to see their details.'] } });
  }
  if (me.role === 'admin' && b.name) patch.name = str(b.name, 120);
  db.update('users', p.id, patch);
  audit(me, { clinician: 'Updated chart', admin: 'Updated registration', patient: 'Updated profile' }[me.role], p.name + ': ' + Object.keys(patch).join(', '), { patientId: p.id });
  refreshCare(p);
  const out = db.get('users', p.id);
  res.json({ patient: me.role === 'admin' ? adminPatient(out) : publicUser(out) });
});
/* medical history the patient fills in themselves; doctors see it in the chart as "reported by the patient" */
app.put('/api/me/history', auth, only('patient'), (req, res) => {
  const b = req.body || {}, list = (v, n, len) => (Array.isArray(v) ? v : []).slice(0, n).map(x => str(x, len)).filter(Boolean);
  const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  const family = (Array.isArray(b.family) ? b.family : []).slice(0, 30).map(x => typeof x === 'string' ? { condition: str(x, 80), relation: '' } : { condition: str(x && x.condition, 80), relation: str(x && x.relation, 40) }).filter(x => x.condition);
  const meds = (Array.isArray(b.meds) ? b.meds : []).slice(0, 30).map(x => ({ name: str(x && x.name, 80), dose: str(x && x.dose, 60), freq: str(x && x.freq, 80) })).filter(x => x.name);
  const uniq = arr => { const seen = new Set(); return arr.filter(x => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const history = { conditions: uniq(list(b.conditions, 40, 80)), surgeries: str(b.surgeries, 1500), family, familyNotes: str(b.familyNotes, 600),
    bloodType: BLOOD.includes(b.bloodType) ? b.bloodType : '', meds,
    smoking: ['Never', 'Former', 'Current'].includes(b.smoking) ? b.smoking : '', alcohol: ['None', 'Occasionally', 'Weekly', 'Daily'].includes(b.alcohol) ? b.alcohol : '',
    pregnant: ['No', 'Yes', 'Not sure', ''].includes(b.pregnant) ? b.pregnant : '', notes: str(b.notes, 2000), updatedAt: Date.now() };
  const patch = { history };
  /* allergies the patient lists replace the ones they reported before; allergies a doctor entered are kept */
  if (Array.isArray(b.allergies)) {
    const mine = b.allergies.slice(0, 30).map(x => ({ name: str(x && x.name, 80), type: ['medicine', 'food', 'other'].includes(x && x.type) ? x.type : 'other' })).filter(x => x.name);
    const fromDoctor = (req.user.allergies || []).filter(x => x.source !== 'Reported by patient');
    const have = new Set(fromDoctor.map(x => String(x.name).toLowerCase()));
    patch.allergies = fromDoctor.concat(mine.filter(x => !have.has(x.name.toLowerCase())).map(x => ({ id: db.id('c'), name: x.name, reaction: '', severity: '', type: x.type, source: 'Reported by patient' })));
    patch.noKnownAllergies = !!b.noKnownAllergies && !patch.allergies.length;
  }
  db.update('users', req.user.id, patch);
  audit(req.user, 'Updated medical history', '', { patientId: req.user.id });
  if (req.user.primaryClinicianId) tell(req.user.primaryClinicianId, { title: req.user.name + ' updated their medical history', link: 'chart/' + req.user.id, mail: false, toast: false });
  refreshCare(req.user);
  res.json({ history });
});
app.post('/api/patients/:id/vitals', auth, CLINICAL_PEOPLE, (req, res) => {
  const p = patientFor(req, res, null, { write: true }); if (!p) return;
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

/* ---------------- referrals, file sharing, emergency access ---------------- */
app.post('/api/patients/:id/referrals', auth, CLIN, (req, res) => {
  const p = patientFor(req, res, null, { write: true }); if (!p) return;
  const b = req.body || {}, to = db.get('users', b.toId), reason = str(b.reason, 500);
  const mode = b.mode === 'share' ? 'share' : 'referral';
  if (!to || to.role !== 'clinician' || !activeUser(to)) return res.status(400).json({ error: 'Choose the doctor' });
  if (careTeam(p).has(to.id)) return res.status(400).json({ error: to.name + ' is already on this patient\'s care team' });
  if (reason.length < 5) return res.status(400).json({ error: 'Add a reason' });
  const days = Math.min(90, Math.max(1, Number(b.days) || 30));
  const g = db.insert('referrals', { id: db.id('ref'), type: mode, patientId: p.id, clinicianId: to.id, fromId: req.user.id, reason, active: true, createdAt: Date.now(), expiresAt: mode === 'share' ? Date.now() + days * DAY : null });
  audit(req.user, mode === 'share' ? 'Shared patient file (read-only)' : 'Referred patient', p.name + ' to ' + to.name + (mode === 'share' ? ' for ' + days + ' days' : ''), { patientId: p.id });
  tell(to.id, { title: (mode === 'share' ? 'Patient file shared with you: ' : 'New referral: ') + p.name + ' from ' + req.user.name, link: 'files/' + p.id,
    mail: { subject: mode === 'share' ? 'A patient file was shared with you' : 'You have a new patient referral', lines: [req.user.name + (mode === 'share' ? ' shared a patient file with you (read-only, ' + days + ' days).' : ' referred a patient to you.'), 'Sign in to open the patient file.'] } });
  tell(p.id, { title: mode === 'share' ? req.user.name + ' shared your file with ' + to.name : 'You were referred to ' + to.name, link: 'security',
    mail: { subject: mode === 'share' ? 'Your health file was shared with another doctor' : 'You were referred to another doctor', lines: [req.user.name + (mode === 'share' ? ' shared your health file with ' + to.name + ' for ' + days + ' days, so they can advise on your care.' : ' referred you to ' + to.name + ' (' + (to.specialty || 'Doctor') + ').'), 'You can see who has accessed your record in Privacy & security.'] } });
  refreshCare(p);
  res.json({ referral: grantView(g) });
});
app.post('/api/referrals/:id/end', auth, only('clinician', 'patient'), (req, res) => {
  const g = db.get('referrals', req.params.id); const p = g && db.get('users', g.patientId);
  if (!g || !g.active || !p || ![g.fromId, g.clinicianId, p.primaryClinicianId].includes(req.user.id)) { denied(req, 'referral'); return res.status(404).json({ error: 'Referral not found' }); }
  if (db.find('appointments', a => a.patientId === p.id && a.clinicianId === g.clinicianId && ['scheduled', 'checked_in', 'in_progress'].includes(a.status)) && req.user.id === p.id) return res.status(400).json({ error: 'Cancel your upcoming visit with this doctor first' });
  const before = staffFor(p);
  g.active = false; g.endedAt = Date.now(); g.endedBy = req.user.id; db.save();
  audit(req.user, { emergency: 'Ended emergency access', share: 'Ended file share', referral: 'Ended referral', patient: 'Removed doctor from care team' }[g.type], p.name + ', ' + nameOf(g.clinicianId), { patientId: p.id });
  if (g.clinicianId !== req.user.id) tell(g.clinicianId, { title: 'Your access to ' + p.name + '\'s file ended', mail: false });
  ping(before, p.id);
  res.json({ ok: true });
});
app.post('/api/emergency-access', auth, CLIN, (req, res) => {
  const b = req.body || {}; const reason = str(b.reason, 500);
  const w = loginLimit('bg:' + req.user.id); if (w) return res.status(429).json({ error: 'Too many attempts' });
  if (reason.length < 15) return res.status(400).json({ error: 'Describe the emergency (at least 15 characters)' });
  const p = db.find('users', u => u.role === 'patient' && u.mrn && u.mrn.toUpperCase() === str(b.mrn, 20).toUpperCase() && u.dob === str(b.dob, 10));
  if (!p) { audit(req.user, 'Emergency access: no match', str(b.mrn, 20), { flag: 'emergency' }); return res.status(404).json({ error: 'No patient matches that MRN and date of birth' }); }
  if (careTeam(p).has(req.user.id)) return res.json({ patientId: p.id, already: true });
  const g = db.insert('referrals', { id: db.id('ref'), type: 'emergency', patientId: p.id, clinicianId: req.user.id, fromId: null, reason, active: true, createdAt: Date.now(), expiresAt: Date.now() + DAY });
  audit(req.user, 'EMERGENCY ACCESS granted', p.name + ': ' + reason, { patientId: p.id, flag: 'emergency' });
  tell(p.primaryClinicianId, { title: 'Emergency access: ' + req.user.name + ' opened ' + p.name + '\'s chart', mail: { subject: 'Emergency access to one of your patients', lines: [req.user.name + ' used emergency access to open the record of one of your patients.', 'Sign in to review the reason.'] } });
  tell(p.id, { title: 'Emergency access to your record by ' + req.user.name, link: 'security', mail: { subject: 'Emergency access to your health record', lines: [req.user.name + ' used emergency access to open your health record for urgent care.', 'This is logged. You can review it under Privacy & security.'] } });
  owners().forEach(o => tell(o, { title: 'Emergency access used by ' + req.user.name, link: 'activity', mail: false }));
  res.json({ patientId: p.id, grant: grantView(g) });
});

/* ======================================================================
   WORKING HOURS AND TIME OFF (set by each doctor)
   ====================================================================== */
/* booked visits that a new set of hours or time off would leave outside the doctor's availability */
const fmtMin = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function scheduleConflicts(clin, draft, onlyAway) {
  const probe = { ...clin, ...draft };
  return db.filter('appointments', a => a.clinicianId === clin.id && ['scheduled', 'checked_in'].includes(a.status) && a.start > Date.now())
    .filter(a => { const why = SCHED.unavailableReason(probe, a.start, Math.max(30, a.duration || 20)); return onlyAway ? why === 'away' : !!why; })
    .sort((x, y) => x.start - y.start)
    .map(a => ({ id: a.id, start: a.start, patientName: nameOf(a.patientId), visitType: a.visitType, reason: a.reason }));
}
function tellDeskAboutConflicts(clin, conflicts, what) {
  if (!conflicts.length) return;
  const n = conflicts.length + ' booked visit' + (conflicts.length === 1 ? '' : 's');
  practiceDesk(clin.practiceId).forEach(x => tell(x, { title: clin.name + ' ' + what + ': ' + n + ' to move', link: 'schedule', mail: { subject: 'Visits to reschedule', lines: [clin.name + ' ' + what + '.', n + ' now fall outside their availability. Please sign in to move or cancel them.'] } }));
}
const hoursView = c => ({ hours: SCHED.hoursOf(c), timeOff: SCHED.timeOffOf(c).map(o => ({ ...o, ...SCHED.offInterval(o) })).sort((a, b) => a.start - b.start), dayNames: SCHED.DAY_NAMES });
app.get('/api/hours', auth, CLIN, (req, res) => res.json(hoursView(req.user)));
app.put('/api/hours', auth, CLIN, (req, res) => {
  const b = req.body || {}, r = SCHED.cleanHours(b);
  if (r.error) return res.status(400).json({ error: r.error });
  const conflicts = scheduleConflicts(req.user, { hours: r.hours, timeOff: [] });
  if (conflicts.length && !b.force) return res.status(409).json({ error: 'Some booked visits fall outside these hours', code: 'conflicts', conflicts });
  db.update('users', req.user.id, { hours: r.hours });
  audit(req.user, 'Updated working hours', r.hours.days.map((d, i) => SCHED.DAY_NAMES[i].slice(0, 3) + ' ' + (d.on ? fmtMin(d.from) + '-' + fmtMin(d.to) : 'off')).join(', '));
  tellDeskAboutConflicts(req.user, conflicts, 'changed their working hours');
  ping(practiceStaff(req.user.practiceId));
  res.json({ ...hoursView(db.get('users', req.user.id)), conflicts });
});
app.post('/api/timeoff', auth, CLIN, (req, res) => {
  const b = req.body || {}, r = SCHED.cleanTimeOff(b);
  if (r.error) return res.status(400).json({ error: r.error });
  const entry = { id: db.id('off'), ...r.entry, createdAt: Date.now() };
  const list = SCHED.timeOffOf(req.user).concat(entry);
  const conflicts = scheduleConflicts(req.user, { timeOff: [entry] }, true);
  if (conflicts.length && !b.force) return res.status(409).json({ error: 'You have booked visits during this time', code: 'conflicts', conflicts });
  db.update('users', req.user.id, { timeOff: list.filter(o => SCHED.offInterval(o).end > Date.now() - 30 * DAY) });
  audit(req.user, 'Added time off', entry.from + (entry.to !== entry.from ? ' to ' + entry.to : '') + (entry.fromMin != null ? ' ' + fmtMin(entry.fromMin) + '-' + fmtMin(entry.toMin) : ''));
  tellDeskAboutConflicts(req.user, conflicts, 'blocked off time');
  ping(practiceStaff(req.user.practiceId));
  res.json({ ...hoursView(db.get('users', req.user.id)), conflicts });
});
app.delete('/api/timeoff/:id', auth, CLIN, (req, res) => {
  const list = SCHED.timeOffOf(req.user), o = list.find(x => x.id === req.params.id);
  if (!o) return res.status(404).json({ error: 'Time off not found' });
  db.update('users', req.user.id, { timeOff: list.filter(x => x.id !== o.id) });
  audit(req.user, 'Removed time off', o.from + (o.to !== o.from ? ' to ' + o.to : ''));
  ping(practiceStaff(req.user.practiceId));
  res.json(hoursView(db.get('users', req.user.id)));
});

/* ======================================================================
   APPOINTMENTS
   ====================================================================== */
const ACTIVE = ['scheduled', 'checked_in', 'in_progress'];
function apptMailLines(a, forWhom) {
  const doc = db.get('users', a.clinicianId) || {};
  return forWhom === 'patient' ? [fmtWhen(a.start) + ' with ' + doc.name + ' (' + a.visitType + ').', 'Sign in to check in before your visit.'] : [fmtWhen(a.start) + ' (' + a.visitType + ').', 'Sign in to see the details.'];
}
app.get('/api/availability', auth, (req, res) => {
  const allowed = new Set(bookableClinicians(req.user).map(c => c.id));
  const staff = ['clinician', 'admin'].includes(req.user.role), schedules = {};
  allowed.forEach(id => { const c = db.get('users', id); if (c) schedules[id] = SCHED.publicSchedule(c, staff && c.practiceId === req.user.practiceId); });
  res.json({ booked: db.filter('appointments', a => allowed.has(a.clinicianId) && a.status !== 'cancelled' && a.start > Date.now() - DAY).map(a => ({ start: a.start, clinicianId: a.clinicianId, duration: a.duration || 20 })), schedules });
});
app.get('/api/appointments', auth, (req, res) => {
  const me = req.user; let list;
  if (me.role === 'patient') list = db.filter('appointments', a => a.patientId === me.id);
  else if (me.role === 'clinician') list = db.filter('appointments', a => a.clinicianId === me.id);
  else if (me.role === 'admin') { const ids = clinicianIdsOf(me.practiceId); list = db.filter('appointments', a => ids.includes(a.clinicianId)); }
  else list = [];
  res.json({ appointments: list.slice().sort((a, b) => a.start - b.start).map(a => apptView(a, me)) });
});
app.get('/api/appointments/:id', auth, (req, res) => { const a = apptFor(req, res); if (!a) return; res.json({ appointment: apptView(a, req.user) }); });
app.post('/api/appointments', auth, (req, res) => {
  const b = req.body || {}, me = req.user;
  if (!['patient', 'admin', 'clinician'].includes(me.role)) return res.status(403).json({ error: 'You do not have access to this' });
  const patient = me.role === 'patient' ? me : db.get('users', b.patientId);
  if (!patient || patient.role !== 'patient' || !canAccess(me, patient) || (me.role === 'clinician' && !canTreat(me, patient))) return res.status(400).json({ error: 'Choose a patient' });
  const allowed = bookableClinicians(me, patient);
  const clin = allowed.find(c => c.id === b.clinicianId) || (me.role === 'patient' ? allowed.find(c => c.id === patient.primaryClinicianId) || allowed[0] : allowed[0]);
  if (!clin) return res.status(400).json({ error: me.role === 'admin' ? 'This patient is not under a doctor in your practice' : 'No doctor available' });
  const start = Number(b.start);
  if (!Number.isFinite(start) || start < Date.now() - 5 * 6e4 || start > Date.now() + 365 * DAY) return res.status(400).json({ error: 'Choose a time in the future' });
  const home = b.visitType === 'Home visit';
  if (home && !homeOf(clin).offered) return res.status(400).json({ error: clin.name + ' does not offer home visits. Choose a video visit or another doctor.' });
  const homeAddress = home ? str(b.homeAddress, 300) : '';
  if (home && homeAddress.length < 5) return res.status(400).json({ error: 'Enter the address for the home visit' });
  const duration = home ? 60 : [15, 20, 30, 40].includes(Number(b.duration)) ? Number(b.duration) : 20;
  const notWorking = SCHED.unavailableMessage(clin, start, Math.max(30, duration));
  if (notWorking) return res.status(409).json({ error: notWorking, code: 'not_working' });
  const clash = db.find('appointments', a => a.clinicianId === clin.id && a.status !== 'cancelled' && start < a.start + Math.max(30, a.duration || 20) * 6e4 && a.start < start + Math.max(30, duration) * 6e4);
  if (clash) return res.status(409).json({ error: 'That time was just taken. Please choose another.' });
  const intake = {};
  if (b.intake && typeof b.intake === 'object') Object.entries(b.intake).slice(0, 30).forEach(([k, v]) => { intake[str(k, 200)] = str(v, 300); });
  /* who the visit is for (the account holder, or someone they care for) and their age */
  const fw = b.forWhom && typeof b.forWhom === 'object' ? b.forWhom : {};
  const ageN = Number(fw.age), ageUnit = fw.ageUnit === 'months' ? 'months' : 'years';
  const forWhom = fw.self === false ? { self: false, name: str(fw.name, 80), relation: str(fw.relation, 40), age: Number.isFinite(ageN) && ageN >= 0 && ageN <= (ageUnit === 'months' ? 36 : 120) ? ageN : null, ageUnit }
    : { self: true, age: Number.isFinite(ageN) && ageN >= 0 && ageN <= 120 ? ageN : null, ageUnit };
  if (forWhom.self === false && !forWhom.name) return res.status(400).json({ error: 'Enter the name of the person the visit is for' });
  /* allergies and medicines the patient reported while booking */
  const al = b.allergies && typeof b.allergies === 'object' ? b.allergies : null;
  const reportedAllergies = al ? { none: !!al.none, items: (Array.isArray(al.items) ? al.items : []).slice(0, 30).map(x => ({ name: str(x.name, 80), type: ['medicine', 'food', 'other'].includes(x.type) ? x.type : 'other', reaction: str(x.reaction, 120) })).filter(x => x.name) } : null;
  const currentMeds = str(b.currentMeds, 600);
  /* symptom photos already uploaded by this patient */
  const photoIds = (Array.isArray(b.photoIds) ? b.photoIds : []).slice(0, 4).filter(id => { const d = db.get('documents', id); return d && !d.deleted && d.ownerId === patient.id && d.category === 'Symptom photo' && !d.appointmentId; });
  const triage = ['emergency', 'urgent', 'routine'].includes(b.triage) ? b.triage : (b.urgent ? 'urgent' : 'routine');
  const a = db.insert('appointments', {
    id: db.id('a'), patientId: patient.id, clinicianId: clin.id, start, duration,
    visitType: ['Video visit', 'In-person visit', 'Phone visit', 'Home visit'].includes(b.visitType) ? b.visitType : 'Video visit', homeAddress, homeNotes: home ? str(b.homeNotes, 300) : '',
    homeFee: home ? homeOf(clin).amount : 0, forWhom, reportedAllergies, currentMeds, photoIds, triage, bookedBy: me.id, bookedByRole: me.role, adminNote: me.role === 'patient' ? '' : str(b.adminNote, 500),
    reason: str(b.reason, 300) || 'Consultation', category: str(b.category, 60) || 'General', intake, summary: str(b.summary, 3000), urgent: triage !== 'routine', quotedFee: consultFee(clin) + (home ? homeOf(clin).amount : 0),
    status: 'scheduled', note: '', instructions: '', emCode: null, dx: [], followUp: '', avs: null, invoiceId: null, createdAt: Date.now(), completedAt: null
  });
  audit(me, 'Booked appointment', patient.name + ' with ' + clin.name + ', ' + new Date(start).toISOString() + (home ? ', home visit' : ''), { patientId: patient.id, practiceId: clin.practiceId });
  photoIds.forEach(id => db.update('documents', id, { appointmentId: a.id }));
  /* allergies the patient reported for themselves go on their allergy list */
  if (me.role === 'patient' && forWhom.self && reportedAllergies) {
    const have = new Set((patient.allergies || []).map(x => String(x.name).toLowerCase()));
    const add = reportedAllergies.items.filter(x => !have.has(x.name.toLowerCase())).map(x => ({ id: db.id('c'), name: x.name, reaction: x.reaction || '', severity: '', source: 'Reported by patient' }));
    const patch = {}; if (add.length) patch.allergies = (patient.allergies || []).concat(add);
    if (reportedAllergies.none && !(patient.allergies || []).length) patch.noKnownAllergies = true;
    if (Object.keys(patch).length) db.update('users', patient.id, patch);
  }
  if (me.role === 'patient' && !careTeam(patient).has(clin.id)) {   // the patient chose this doctor, so the doctor may open their record
    db.insert('referrals', { id: db.id('ref'), type: 'patient', patientId: patient.id, clinicianId: clin.id, fromId: patient.id, reason: 'Patient booked a visit', active: true, createdAt: Date.now(), expiresAt: null });
    audit(me, 'Added doctor to own care team', clin.name, { patientId: patient.id });
  }
  tell(patient.id, { title: 'Appointment booked: ' + fmtWhen(start) + ' with ' + clin.name, link: 'visits', toast: me.id !== patient.id, mail: { subject: 'Your appointment is booked', lines: apptMailLines(a, 'patient') } });
  if (me.id !== clin.id) tell(clin.id, { title: 'New appointment: ' + patient.name + ', ' + fmtWhen(start), link: 'schedule', mail: { subject: 'New appointment booked', lines: ['A patient booked a visit with you.', ...apptMailLines(a, 'staff')] } });
  practiceDesk(clin.practiceId).filter(x => x !== me.id).forEach(x => tell(x, { title: 'New booking: ' + patient.name + ' with ' + clin.name, link: 'schedule', mail: false, toast: false }));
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
  const notWorking = SCHED.unavailableMessage(clin, start, Math.max(30, a.duration || 20));
  if (notWorking) return res.status(409).json({ error: notWorking, code: 'not_working' });
  if (db.find('appointments', x => x.id !== a.id && x.clinicianId === clin.id && x.status !== 'cancelled' && Math.abs(x.start - start) < 30 * 6e4)) return res.status(409).json({ error: 'That time is already booked for ' + clin.name });
  const prevClin = a.clinicianId;
  db.update('appointments', a.id, { start, clinicianId: clin.id, status: 'scheduled', rescheduledAt: Date.now(), rescheduledBy: req.user.id });
  audit(req.user, 'Rescheduled appointment', patient.name + ' to ' + new Date(start).toISOString() + ' with ' + clin.name, { patientId: patient.id });
  tell(patient.id, { title: 'Your appointment moved to ' + fmtWhen(start), link: 'visits', mail: { subject: 'Your appointment was rescheduled', lines: ['Your appointment has a new time:', ...apptMailLines(a, 'patient')] } });
  if (req.user.id !== clin.id) tell(clin.id, { title: 'Appointment moved: ' + patient.name + ', now ' + fmtWhen(start), link: 'schedule', mail: { subject: 'An appointment was rescheduled', lines: ['A visit on your schedule moved to ' + fmtWhen(start) + '.', 'Sign in to see the details.'] } });
  if (prevClin !== clin.id) tell(prevClin, { title: patient.name + ' was moved to ' + clin.name, link: 'schedule', mail: false });
  ping(practiceStaff(clin.practiceId));
  res.json({ appointment: apptView(a, req.user) });
});
app.post('/api/appointments/:id/checkin', auth, (req, res) => {
  const a = apptFor(req, res); if (!a) return;
  if (a.status !== 'scheduled') return res.status(400).json({ error: 'This visit is not waiting for check-in' });
  if (req.user.role === 'patient' && !req.body.consent) return res.status(400).json({ error: 'Please agree to the telehealth consent to check in' });
  const p = db.get('users', a.patientId);
  if (req.body.phone) p.phone = str(req.body.phone, 40);
  if (req.body.insurer && REF.INSURERS.includes(req.body.insurer)) p.insurer = req.body.insurer;
  db.update('appointments', a.id, { status: 'checked_in', checkedInAt: Date.now(), consentAt: req.body.consent ? Date.now() : a.consentAt });
  audit(req.user, 'Checked in', p.name, { patientId: p.id });
  if (req.user.id !== a.clinicianId) tell(a.clinicianId, { title: p.name + ' is checked in and ready', link: 'schedule', mail: false });
  ping(a.patientId, practiceStaff((db.get('users', a.clinicianId) || {}).practiceId));
  res.json({ appointment: apptView(a, req.user) });
});
app.post('/api/appointments/:id/cancel', auth, (req, res) => {
  const a = apptFor(req, res); if (!a) return;
  if (req.user.role === 'clinician' && a.clinicianId !== req.user.id) return res.status(403).json({ error: 'You can only change your own appointments' });
  if (!ACTIVE.includes(a.status)) return res.status(400).json({ error: 'This visit can no longer be cancelled' });
  db.update('appointments', a.id, { status: 'cancelled', cancelledAt: Date.now(), cancelledBy: req.user.id });
  audit(req.user, 'Cancelled appointment', nameOf(a.patientId), { patientId: a.patientId });
  if (req.user.id !== a.patientId) tell(a.patientId, { title: 'Your appointment on ' + fmtWhen(a.start) + ' was cancelled', link: 'visits', mail: { subject: 'Your appointment was cancelled', lines: ['Your appointment on ' + fmtWhen(a.start) + ' was cancelled.', 'Sign in to book a new time.'] } });
  if (req.user.id !== a.clinicianId) tell(a.clinicianId, { title: 'Cancelled: ' + nameOf(a.patientId) + ', ' + fmtWhen(a.start), link: 'schedule', mail: { subject: 'An appointment was cancelled', lines: ['The visit on ' + fmtWhen(a.start) + ' was cancelled.'] } });
  ping(practiceStaff((db.get('users', a.clinicianId) || {}).practiceId));
  res.json({ appointment: apptView(a, req.user) });
});
app.patch('/api/appointments/:id', auth, CLIN, (req, res) => {
  const a = apptFor(req, res, { mustOwn: true }); if (!a) return;
  if (a.status === 'done') return res.status(400).json({ error: 'This visit is signed and locked' });
  const b = req.body || {}, patch = {};
  if (b.note != null) patch.note = str(b.note, 20000);
  if (b.instructions != null) patch.instructions = str(b.instructions, 8000);
  if (b.emCode !== undefined) patch.emCode = REF.EM_CODES[b.emCode] ? b.emCode : null;
  if (Array.isArray(b.dx)) patch.dx = [...new Set(b.dx.filter(ICD.valid).map(ICD.canon))].slice(0, 12);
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
  const b = req.body || {}, doc = req.user, fees = feesOf(doc);
  const code = b.emCode || a.emCode;
  if (!REF.EM_CODES[code]) return res.status(400).json({ error: 'Choose a visit level before signing' });
  const dx = [...new Set((Array.isArray(b.dx) ? b.dx : a.dx).filter(ICD.valid).map(ICD.canon))];
  if (!dx.length) return res.status(400).json({ error: 'Add at least one diagnosis before signing' });
  const note = b.note != null ? str(b.note, 20000) : a.note;
  if (!note) return res.status(400).json({ error: 'Write the visit note before signing' });
  const instructions = b.instructions != null ? str(b.instructions, 8000) : a.instructions;
  const followUp = b.followUp != null ? str(b.followUp, 40) : a.followUp;
  const p = db.get('users', a.patientId), done = Date.now();
  const rx = db.filter('prescriptions', r => r.appointmentId === a.id && r.status !== 'cancelled');
  const avs = { date: done, clinician: doc.name, diagnoses: dx.map(ICD.describe),
    instructions, medications: rx.map(r => r.name + ', ' + r.directions), followUp, labs: db.filter('labs', l => l.appointmentId === a.id).map(l => l.name) };
  // the doctor's own fees: the visit fee (covered by insurance) plus any extra items (paid by the patient)
  const visit = fees.visits.find(v => v.code === code) || { label: REF.EM_CODES[code].desc, amount: REF.EM_CODES[code].fee };
  const extras = (Array.isArray(b.extras) ? b.extras : []).map(id => fees.extras.find(x => x.id === id)).filter(Boolean);
  const atHome = a.visitType === 'Home visit';
  const lines = [{ code: atHome ? code : code + '-95', desc: visit.label + (atHome ? ' (home visit)' : ' (telehealth)'), amount: visit.amount },
    ...(atHome && a.homeFee ? [{ code: 'HOME', desc: 'Home visit call-out', amount: a.homeFee }] : []), ...extras.map(x => ({ code: 'EXTRA', desc: x.label, amount: x.amount }))];
  const total = +lines.reduce((s, l) => s + l.amount, 0).toFixed(2);
  const self = isSelfPay(p), pct = self ? 0 : REF.COVERAGE_PCT;
  const ins = +(visit.amount * pct / 100).toFixed(2), pat = +(total - ins).toFixed(2);
  const inv = db.insert('invoices', {
    id: db.id('inv'), number: 'INV-' + (1040 + db.all('invoices').length + 1), practiceId: doc.practiceId, patientId: p.id, appointmentId: a.id, createdAt: done,
    lines, total, payer: self ? 'Self-pay' : p.insurer, coveragePct: pct, insurerPortion: ins, patientPortion: pat, patientPaid: 0, status: pat > 0 ? 'open' : 'paid',
    claim: self ? { status: 'n/a' } : { status: 'submitted', submittedAt: done, paidAt: null, paidAmount: 0 }
  });
  db.update('appointments', a.id, { status: 'done', completedAt: done, emCode: code, dx, note, instructions, followUp, avs, invoiceId: inv.id, signedBy: doc.id });
  audit(doc, 'Signed visit', p.name + ', ' + code + ', ' + money(total), { patientId: p.id });
  tell(p.id, { title: 'Your visit summary is ready', link: 'visits', mail: { subject: 'Your visit summary is ready', lines: ['Your doctor has finished your visit notes.', 'Sign in to read your after-visit summary and instructions.'] } });
  if (pat > 0) tell(p.id, { title: 'New statement: ' + money(pat) + ' due', link: 'billing', mail: { subject: 'You have a new statement', lines: ['A new statement is available for your recent visit.', 'Amount due from you: ' + money(pat) + '.'] }, toast: false });
  ping(practiceStaff(doc.practiceId));
  res.json({ appointment: apptView(a, doc), invoice: invoiceView(inv) });
});
/* Daily video: a private room for this appointment, and a token for its patient or doctor only */
const videoLimit = SEC.limiter(30, 10 * 6e4);
app.post('/api/appointments/:id/video', auth, CLINICAL_PEOPLE, async (req, res) => {
  if (!VIDEO.enabled) return res.status(400).json({ error: 'Video provider not configured' });
  const a = db.get('appointments', req.params.id), u = req.user;
  if (!a || !((u.role === 'patient' && a.patientId === u.id) || (u.role === 'clinician' && a.clinicianId === u.id))) { if (a) denied(req, 'video room'); return res.status(404).json({ error: 'Only this appointment\'s patient and doctor can join its video visit' }); }
  if (['cancelled', 'done'].includes(a.status)) return res.status(400).json({ error: 'This visit is ' + (a.status === 'done' ? 'finished' : 'cancelled') });
  const w = videoLimit(u.id); if (w) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  try {
    const info = await VIDEO.joinInfo(a.id, { userId: u.id, name: u.role === 'clinician' ? u.name : u.name.split(' ')[0], isDoctor: u.role === 'clinician' });
    audit(u, 'Joined video visit', nameOf(a.patientId), { patientId: a.patientId });
    res.json(info);
  } catch (e) { console.error('video room:', e.message); res.status(502).json({ error: 'The video service did not respond. Try again in a moment, or use the chat.' }); }
});
app.get('/api/appointments/:id/callmessages', auth, CLINICAL_PEOPLE, (req, res) => { const a = apptFor(req, res); if (!a) return; res.json({ messages: db.filter('callmsgs', m => m.appointmentId === a.id) }); });

/* ======================================================================
   E-PRESCRIBING: every prescription goes straight to the shared pharmacy network
   ====================================================================== */
function sendToPharmacies(rx, prescriber, patient) {
  pharmacists(rx).forEach(id => tell(id, { title: 'New e-prescription from ' + prescriber.name + ': ' + rx.name, link: 'dashboard',
    mail: { subject: 'New e-prescription received', lines: ['A new e-prescription was sent to the Telecare pharmacy network.', 'Sign in to view and dispense it.'] } }));
  tell(patient.id, { title: 'Prescription sent to pharmacies: ' + rx.name, link: 'health/meds', mail: { subject: 'Your prescription was sent to the pharmacy network', lines: ['Your doctor sent a prescription to the Telecare pharmacy network.', 'Any participating pharmacy can fill it. We will let you know when it is dispensed.'] } });
}
app.post('/api/appointments/:id/prescriptions', auth, CLIN, (req, res) => {
  const a = apptFor(req, res, { mustOwn: true }); if (!a) return;
  if (a.status === 'done') return res.status(400).json({ error: 'This visit is signed. Use a refill instead.' });
  const b = req.body || {}; const name = str(b.name, 200);
  if (!name) return res.status(400).json({ error: 'Enter the medication name and strength' });
  const p = db.get('users', a.patientId);
  const rx = db.insert('prescriptions', { id: db.id('rx'), orderId: 'ord_' + a.id, appointmentId: a.id, patientId: a.patientId, prescriberId: req.user.id, name,
    directions: str(b.directions, 300) || 'As directed', quantity: str(b.quantity, 60), preferredPharmacy: pharmacyNames().includes(b.pharmacy) ? b.pharmacy : (p.preferredPharmacy || ''),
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
  pharmacists(r).forEach(id => tell(id, { title: 'Prescription cancelled by ' + req.user.name + ': ' + r.name, link: 'dashboard', mail: false }));
  tell(r.patientId, { title: 'A prescription was cancelled by your doctor: ' + r.name, link: 'health/meds', mail: { subject: 'A prescription was cancelled', lines: ['Your doctor cancelled one of your prescriptions.', 'Sign in for details, or message your doctor.'] } });
  res.json({ ok: true });
});
app.get('/api/prescriptions', auth, CLINICAL_PEOPLE, (req, res) => {
  let pid = req.user.id;
  if (req.user.role === 'clinician') { const p = patientFor(req, res, req.query.patientId); if (!p) return; pid = p.id; }
  else if (req.query.patientId && req.query.patientId !== req.user.id) { denied(req, 'prescriptions of another patient'); return res.status(404).json({ error: 'Patient not found' }); }
  res.json({ prescriptions: db.filter('prescriptions', r => r.patientId === pid).sort((a, b) => b.createdAt - a.createdAt).map(rxView) });
});

/* ---------------- pharmacy network ---------------- */
function orderView(items) {
  const r0 = items[0], p = db.get('users', r0.patientId) || {}, doc = db.get('users', r0.prescriberId) || {};
  const live = items.filter(i => i.status !== 'cancelled'), filled = live.filter(i => i.status === 'dispensed').length;
  return {
    orderId: r0.orderId, patientId: r0.patientId, government: !!govPharmacyOf(r0), createdAt: Math.min(...items.map(i => i.createdAt)), source: r0.source, preferredPharmacy: r0.preferredPharmacy,
    patient: { name: p.name, dob: p.dob, sex: p.sex, mrn: p.mrn, phone: p.phone, allergies: (p.allergies || []).map(a => ({ name: a.name, reaction: a.reaction, severity: a.severity })) },
    prescriber: { name: doc.name, credentials: doc.credentials, practiceName: practiceName(doc.practiceId) },
    status: !live.length ? 'cancelled' : filled === live.length ? 'completed' : filled ? 'partial' : 'open', filled, total: live.length,
    items: items.map(i => ({ id: i.id, name: i.name, directions: i.directions, quantity: i.quantity, status: i.status, dispensedPharmacy: i.dispensedPharmacy,
      dispensedByName: i.dispensedBy ? nameOf(i.dispensedBy) : null, dispensedAt: i.dispensedAt, unavailableAt: i.unavailableAt || [], cancelledAt: i.cancelledAt || null }))
  };
}
app.get('/api/pharmacy/orders', auth, PHARM, (req, res) => {
  const groups = new Map();
  db.all('prescriptions').filter(r => pharmSees(req.user, r)).forEach(r => { if (!groups.has(r.orderId)) groups.set(r.orderId, []); groups.get(r.orderId).push(r); });
  res.json({ orders: [...groups.values()].map(orderView).filter(o => o.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt), pharmacy: req.user.pharmacy });
});
function pharmItem(req, res) { const r = db.get('prescriptions', req.params.id); if (!r || !pharmSees(req.user, r)) { if (r) denied(req, 'prescription routed to another pharmacy'); res.status(404).json({ error: 'Prescription not found' }); return null; } return r; }
app.post('/api/pharmacy/items/:id/dispense', auth, PHARM, (req, res) => {
  const r = pharmItem(req, res); if (!r) return;
  const b = req.body || {};
  if (!b.verifiedIdentity) return res.status(400).json({ error: 'Confirm you checked the patient\'s name and date of birth' });
  if (r.status === 'cancelled') return res.status(409).json({ error: 'The prescriber cancelled this prescription' });
  if (r.status === 'dispensed') return res.status(409).json({ error: 'Already dispensed at ' + r.dispensedPharmacy + ' (' + new Date(r.dispensedAt).toLocaleString('en-GB', { timeZone: process.env.TZ || 'America/Grenada' }) + ')' });
  Object.assign(r, { status: 'dispensed', dispensedBy: req.user.id, dispensedPharmacy: req.user.pharmacy, dispensedAt: Date.now(), dispenseNote: str(b.note, 300), quantityDispensed: str(b.quantity, 60) || r.quantity });
  r.unavailableAt = (r.unavailableAt || []).filter(x => x !== req.user.pharmacy);
  db.save();
  const p = db.get('users', r.patientId);
  audit(req.user, 'Dispensed', r.name + ' for ' + (p ? p.name : ''), { patientId: r.patientId });
  pharmacists(r).forEach(id => notify(id, id === req.user.id ? { type: 'refresh' } : { type: 'refresh', toast: req.user.pharmacy + ' dispensed ' + r.name }));
  tell(r.patientId, { title: r.name + ' was dispensed at ' + req.user.pharmacy, link: 'health/meds', mail: { subject: 'Your medicine was dispensed', lines: ['One of your prescriptions was dispensed at ' + req.user.pharmacy + '.', 'Sign in to see which pharmacy has your other prescriptions.'] } });
  tell(r.prescriberId, { title: r.name + ' dispensed at ' + req.user.pharmacy + ' for ' + (p ? p.name : ''), mail: false, toast: false });
  res.json({ ok: true });
});
app.post('/api/pharmacy/items/:id/unavailable', auth, PHARM, (req, res) => {
  const r = pharmItem(req, res); if (!r) return;
  if (r.status !== 'sent') return res.status(409).json({ error: 'This item is no longer open' });
  const set = new Set(r.unavailableAt || []), me = req.user.pharmacy;
  const on = !set.has(me); on ? set.add(me) : set.delete(me);
  r.unavailableAt = [...set]; db.save();
  audit(req.user, on ? 'Marked out of stock' : 'Marked back in stock', r.name, { patientId: r.patientId });
  ping(pharmacists(r));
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
  ping(pharmacists(r), r.patientId, r.prescriberId);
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
function labFor(req, res, { write } = {}) {
  const l = db.get('labs', req.params.id), p = l && db.get('users', l.patientId);
  const ok = l && (req.user.role === 'patient' ? l.patientId === req.user.id && l.status === 'released' : (write ? canTreat(req.user, p) : canAccess(req.user, p)));
  if (!ok) { if (l) denied(req, 'lab result'); res.status(404).json({ error: 'Result not found' }); return null; }
  return l;
}
app.get('/api/labs/:id', auth, CLINICAL_PEOPLE, (req, res) => { const l = labFor(req, res); if (!l) return; if (req.user.role === 'clinician') audit(req.user, 'Viewed result', l.name, { patientId: l.patientId }); res.json({ lab: labView(l) }); });
app.post('/api/labs', auth, CLIN, (req, res) => {
  const b = req.body || {};
  const p = patientFor(req, res, b.patientId, { write: true }); if (!p) return;
  const t = REF.LAB_TESTS[b.test]; if (!t) return res.status(400).json({ error: 'Choose a test' });
  const appt = b.appointmentId ? db.get('appointments', b.appointmentId) : null;
  const l = db.insert('labs', { id: db.id('lab'), patientId: p.id, appointmentId: appt && appt.clinicianId === req.user.id ? appt.id : null, orderedBy: req.user.id, test: b.test, name: t.name,
    status: 'ordered', orderedAt: Date.now(), resultedAt: null, releasedAt: null, results: [], comment: '', viewedByPatient: false });
  audit(req.user, 'Ordered lab', t.name + ' for ' + p.name, { patientId: p.id });
  tell(p.id, { title: 'Your doctor ordered a test: ' + t.name, link: 'results', mail: { subject: 'Your doctor ordered a test', lines: ['Your doctor ordered a lab test for you.', 'Sign in for details.'] }, toast: false });
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/result', auth, CLIN, (req, res) => {
  const l = labFor(req, res, { write: true }); if (!l) return;
  if (l.status !== 'ordered') return res.status(400).json({ error: 'Results already received' });
  db.update('labs', l.id, { status: 'resulted', resultedAt: Date.now(), results: REF.simulateLab(l.test, db.get('users', l.patientId)) });
  tell(l.orderedBy, { title: 'Results ready to review: ' + l.name + ' for ' + nameOf(l.patientId), link: 'inbox/result', mail: { subject: 'Lab results are ready for your review', lines: ['New lab results arrived for one of your patients.', 'Sign in to review and release them.'] } });
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/release', auth, CLIN, (req, res) => {
  const l = labFor(req, res, { write: true }); if (!l) return;
  if (l.status !== 'resulted') return res.status(400).json({ error: 'Only received results can be released' });
  db.update('labs', l.id, { status: 'released', releasedAt: Date.now(), comment: str((req.body || {}).comment, 4000), reviewedBy: req.user.id, viewedByPatient: false });
  audit(req.user, 'Released results', l.name + ' to ' + nameOf(l.patientId), { patientId: l.patientId });
  tell(l.patientId, { title: 'New test results: ' + l.name, link: 'results/' + l.id, mail: { subject: 'New test results are available', lines: ['Your doctor reviewed and released new test results.', 'Sign in to see them, along with your doctor\'s note.'] } });
  res.json({ lab: labView(l) });
});
app.post('/api/labs/:id/viewed', auth, PAT, (req, res) => { const l = labFor(req, res); if (!l) return; db.update('labs', l.id, { viewedByPatient: true }); res.json({ ok: true }); });

/* ======================================================================
   MESSAGES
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
const msgMail = { subject: 'You have a new secure message', lines: ['You have a new secure message on Telecare Grenada.', 'For your privacy, sign in to read it.'] };
app.get('/api/threads/:id', auth, CLINICAL_PEOPLE, (req, res) => {
  const t = threadFor(req, res); if (!t) return;
  if (t.unread && t.unread[req.user.id]) { delete t.unread[req.user.id]; db.save(); }
  res.json({ thread: threadView(t, req.user.id) });
});
app.post('/api/threads', auth, CLINICAL_PEOPLE, (req, res) => {
  const b = req.body || {}, me = req.user;
  const subject = str(b.subject, 140), body = str(b.body, 5000);
  if (!subject || !body) return res.status(400).json({ error: 'Add a subject and a message' });
  const p = me.role === 'patient' ? me : patientFor(req, res, b.patientId, { write: true }); if (!p) return;
  const team = careTeam(p);
  const clinicianId = me.role === 'clinician' ? me.id : (team.has(b.clinicianId) ? b.clinicianId : p.primaryClinicianId);
  if (!team.has(clinicianId)) return res.status(400).json({ error: 'Choose a doctor on your care team' });
  const other = me.role === 'patient' ? clinicianId : p.id, now = Date.now();
  const t = db.insert('threads', { id: db.id('thr'), patientId: p.id, clinicianId, subject, createdAt: now, updatedAt: now,
    messages: [{ id: db.id('m'), fromId: me.id, fromName: me.name, fromRole: me.role, body, at: now }], unread: { [other]: true } });
  audit(me, 'Sent message', subject, { patientId: p.id, practiceId: (db.get('users', clinicianId) || {}).practiceId });
  tell(other, { title: 'New message from ' + me.name, link: 'messages/' + t.id, mail: msgMail });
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
  tell(other, { title: 'New message from ' + req.user.name, link: 'messages/' + t.id, mail: msgMail });
  res.json({ thread: threadView(t, req.user.id) });
});

/* ======================================================================
   REFILLS
   ====================================================================== */
app.get('/api/refills', auth, CLINICAL_PEOPLE, (req, res) => {
  const me = req.user;
  const list = me.role === 'patient' ? db.filter('refills', r => r.patientId === me.id) : db.filter('refills', r => r.clinicianId === me.id);
  res.json({ refills: list.slice().sort((a, b) => b.createdAt - a.createdAt).map(refillView) });
});
app.post('/api/refills', auth, PAT, (req, res) => {
  const b = req.body || {}; const medication = str(b.medication, 200), me = req.user;
  if (!medication) return res.status(400).json({ error: 'Choose a medication' });
  if (db.find('refills', r => r.patientId === me.id && r.status === 'pending' && r.medication.toLowerCase() === medication.toLowerCase())) return res.status(409).json({ error: 'You already have a refill request pending for this medication' });
  const first = medication.toLowerCase().split(' ')[0], team = careTeam(me);
  const prior = db.filter('prescriptions', r => r.patientId === me.id && r.name.toLowerCase().startsWith(first) && team.has(r.prescriberId)).sort((a, b) => b.createdAt - a.createdAt)[0];
  const clinicianId = prior ? prior.prescriberId : me.primaryClinicianId;
  const r = db.insert('refills', { id: db.id('rf'), patientId: me.id, clinicianId, medication, pharmacy: pharmacyNames().includes(b.pharmacy) ? b.pharmacy : '',
    note: str(b.note, 500), status: 'pending', createdAt: Date.now(), decidedAt: null, decisionNote: '' });
  audit(me, 'Requested refill', medication, { patientId: me.id, practiceId: (db.get('users', clinicianId) || {}).practiceId });
  tell(clinicianId, { title: 'Refill request from ' + me.name + ': ' + medication, link: 'inbox/refill', mail: { subject: 'New refill request', lines: ['A patient asked for a prescription refill.', 'Sign in to approve or decline it.'] } });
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
  audit(req.user, decision === 'approved' ? 'Approved refill (sent to pharmacy network)' : 'Denied refill', r.medication + ' for ' + p.name, { patientId: r.patientId });
  if (decision === 'approved') {
    const rx = db.insert('prescriptions', { id: db.id('rx'), orderId: 'ord_' + r.id, appointmentId: null, patientId: r.patientId, prescriberId: req.user.id, name: r.medication,
      directions: 'Continue as previously prescribed', quantity: str(req.body.quantity, 60) || '90 days', preferredPharmacy: r.pharmacy || p.preferredPharmacy || '', source: 'refill',
      status: 'sent', unavailableAt: [], dispensedBy: null, dispensedPharmacy: null, dispensedAt: null, createdAt: Date.now() });
    sendToPharmacies(rx, req.user, p);
  } else tell(r.patientId, { title: 'Your refill for ' + r.medication + ' was declined', link: 'health/meds', mail: { subject: 'Your refill request was declined', lines: ['Your doctor declined a refill request.', 'Sign in to read their note or book a visit.'] } });
  res.json({ refill: refillView(r) });
});

/* ======================================================================
   BILLING (practice-scoped)
   ====================================================================== */
app.get('/api/invoices', auth, (req, res) => {
  const me = req.user;
  if (!['patient', 'clinician', 'admin'].includes(me.role)) return res.json({ invoices: [] });
  const list = me.role === 'patient' ? db.filter('invoices', i => i.patientId === me.id) : db.filter('invoices', i => i.practiceId === me.practiceId);
  res.json({ invoices: list.slice().sort((a, b) => b.createdAt - a.createdAt).map(invoiceView) });
});
function invoiceFor(req, res) {
  const i = db.get('invoices', req.params.id);
  const ok = i && (req.user.role === 'patient' ? i.patientId === req.user.id : (['clinician', 'admin'].includes(req.user.role) && i.practiceId === req.user.practiceId));
  if (!ok) { if (i) denied(req, 'invoice'); res.status(404).json({ error: 'Statement not found' }); return null; }
  return i;
}
app.post('/api/invoices/:id/pay', auth, only('patient', 'admin'), (req, res) => {
  const i = invoiceFor(req, res); if (!i) return;
  if (i.status === 'paid') return res.status(400).json({ error: 'This statement is already paid' });
  db.update('invoices', i.id, { patientPaid: i.patientPortion, status: 'paid', paidAt: Date.now() });
  audit(req.user, req.user.role === 'admin' ? 'Recorded front-desk payment (' + (str((req.body || {}).method, 20) || 'cash') + ')' : 'Paid statement (demo)', i.number, { patientId: i.patientId, practiceId: i.practiceId });
  tell(i.patientId, { title: 'Payment received for ' + i.number, link: 'billing', toast: req.user.role !== 'patient', mail: { subject: 'Payment received', lines: ['We received your payment of ' + money(i.patientPortion) + ' for statement ' + i.number + '. Thank you.'] } });
  ping(practiceStaff(i.practiceId));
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
  const inv = db.filter('invoices', i => i.practiceId === me.practiceId), recent = inv.filter(i => i.createdAt >= since);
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
   AUDIT
   ====================================================================== */
app.get('/api/activity', auth, only('clinician', 'admin', 'pharmacist', 'owner'), (req, res) => {
  const me = req.user;
  const mine = me.role === 'owner' ? () => true : me.role === 'pharmacist' ? e => e.pharmacy === me.pharmacy : e => e.practiceId === me.practiceId;
  const list = db.all('audit').filter(mine).slice(me.role === 'owner' ? -150 : -60).reverse().map(e => ({ at: e.at, action: e.action, detail: e.detail, flag: e.flag || null, who: nameOf(e.uid) }));
  res.json({ activity: list, integrity: db.verifyAudit() });
});

/* ---------------- linking with other EHR systems (HL7 FHIR R4) ---------------- */
/* ---------------- hospital network: administrator, nurses, IT support (see hospital.js) ---------------- */
const HOSP = require('./hospital')({ app, db, auth, only, audit, str, bcrypt, BCRYPT_COST, SEC, validEmail, makeLink, revokeSessions, inviteUser, publicUser, avatarUrl,
  activeUser, ping, tell, mailer, VIDEO, BUILD, DAY, SAMPLE, careTeam, REQUIRE_MFA, IDLE_MS, sendEmail, owners, canAccess, canTreat, patientFor, publicUser, nameOf, SEC });
const PROC = require('./procedures')({ app, db, auth, only, audit, str, tell, ping, canAccess, canTreat, nameOf, activeUser, DAY, HOSP });
const FHIR = require('./fhir')({ app, express, db, audit, str, BASE_URL, auth, only, patientFor, canTreat, activeUser, tell, SEC });

/* ======================================================================
   static frontend + error handling
   ====================================================================== */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', setHeaders: (res, f) => { if (/\.(js|css|html|webmanifest)$/.test(f)) res.setHeader('Cache-Control', 'no-cache'); } }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too large (documents up to 8 MB, photos up to 2 MB)' });
  console.error('Request error:', err && err.type ? err.type : (err && err.message));
  try { HOSP.recordError({ source: 'server', message: (err && (err.type || err.message)) || 'Unknown error', where: req.method + ' ' + req.path.replace(/\/[a-z]+_[A-Za-z0-9]+/g, '/:id') }); } catch {}
  res.status(500).json({ error: 'Something went wrong' });
});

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
  const user = r.u; ws.sid = r.s.id; ws.uid = user.id; ws.room = null; ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  if (!sockets.has(user.id)) sockets.set(user.id, new Set());
  sockets.get(user.id).add(ws);
  ws.send(JSON.stringify({ type: 'hello', build: BUILD }));
  ws.on('message', raw => {
    if (!db.get('sessions', ws.sid)) { ws.close(4001, 'signed out'); return; }
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'join') {
      const a = db.get('appointments', m.appointmentId);
      if (!a || !((user.role === 'patient' && a.patientId === user.id) || (user.role === 'clinician' && a.clinicianId === user.id))) {
        ws.send(JSON.stringify({ type: 'join_denied', reason: !a ? 'This appointment was not found.' : 'Only this appointment\'s patient and doctor can join its video call. You are signed in as ' + user.name + '.' }));
        return;
      }
      leaveRoom(ws);
      if (!rooms.has(a.id)) rooms.set(a.id, new Set());
      const room = rooms.get(a.id);
      for (const old of [...room]) if (old.uid === user.id) { room.delete(old); old.room = null; try { old.send(JSON.stringify({ type: 'replaced' })); } catch {} }   // one window per person
      ws.room = a.id; room.add(ws);
      const others = [...room].filter(p => p !== ws && p.readyState === 1);
      ws.send(JSON.stringify({ type: 'joined', others: others.length }));
      for (const peer of others) peer.send(JSON.stringify({ type: 'peer_joined', role: user.role, name: user.name }));
      return;
    }
    if (m.type === 'leave') { leaveRoom(ws); return; }
    if (m.type === 'presence' && ws.room) {   // "switched to another app" / "back": lets the other person know why the picture stopped
      const set = rooms.get(ws.room); if (!set) return;
      const out = JSON.stringify({ type: 'presence', state: m.state === 'away' ? 'away' : 'back', fromName: user.name });
      for (const peer of set) if (peer !== ws && peer.readyState === 1) peer.send(out);
      return;
    }
    if (['offer', 'answer', 'ice', 'chat', 'hangup'].includes(m.type) && ws.room) {
      if (m.type === 'chat') db.insert('callmsgs', { id: db.id('m'), appointmentId: ws.room, fromId: user.id, fromName: user.name, body: str(m.body, 2000), at: Date.now() });
      const set = rooms.get(ws.room); if (!set) return;
      const out = JSON.stringify({ type: m.type, sdp: m.sdp, candidate: m.candidate, body: m.type === 'chat' ? str(m.body, 2000) : undefined, fromRole: user.role, fromName: user.name });
      for (const peer of set) if (peer !== ws && peer.readyState === 1) peer.send(out);
    }
  });
  ws.on('close', () => { const set = sockets.get(user.id); if (set) { set.delete(ws); if (!set.size) sockets.delete(user.id); } leaveRoom(ws); });
});
function leaveRoom(ws) {
  if (!ws.room || !rooms.has(ws.room)) { ws.room = null; return; }
  const r = rooms.get(ws.room); r.delete(ws);
  for (const peer of r) if (peer.readyState === 1) peer.send(JSON.stringify({ type: 'peer_left' }));
  if (!r.size) rooms.delete(ws.room);
  ws.room = null;
}
setInterval(() => { wss.clients.forEach(ws => { if (!ws.isAlive || !db.get('sessions', ws.sid)) return ws.terminate(); ws.isAlive = false; try { ws.ping(); } catch {} }); }, 30000);

/* Bootstrap the real owner account on a live deployment: set OWNER_EMAIL and (optionally) OWNER_NAME. */
/* demo hospital network accounts (beta only) share one password, given to the owner separately; only its hash is stored here */
const DEMO_HOSPITAL_HASH = '$2a$12$q4cN6gJ0V5sJl34v0kG0RuAZvYMT9t1ap.x..UlTvuFZHdhylNvhC';
async function bootstrapOwner() {
  const email = str(process.env.OWNER_EMAIL, 200).toLowerCase();
  if (!email || !validEmail(email)) return;
  let u = db.userByEmail(email);
  if (u && u.role !== 'owner') { console.log('  OWNER_EMAIL belongs to a non-owner account; not changed.'); return; }
  if (!u) {
    u = db.insert('users', { id: db.id('u'), role: 'owner', email, name: str(process.env.OWNER_NAME, 120) || 'Platform Owner', title: 'Platform Owner', status: 'active', emailNotifications: true,
      passHash: await bcrypt.hash(SEC.newToken(), BCRYPT_COST), createdAt: Date.now() });
    const link = await inviteUser(u, null, 'Telecare Grenada (owner)');
    console.log('  Owner account created for ' + email + (mailer.configured ? '. An invitation email was sent.' : '. Set your password here (one-time link, 7 days): ' + link));
  }
}

/* Demo accounts for Kensuke (partner review): a doctor with his own practice, a patient of that doctor, a pharmacy
   and a platform admin (owner role). Created once, never overwritten; they share one password given to the owner
   separately (only its hash is stored here). The admin account must choose a new password at first sign-in. */
const KENSUKE_HASH = '$2a$12$NREZZc6BJDkmoWj2SBW.XepU1mVinc4IUtgLZDmgY8NAQXV4QWik6';
function seedKensuke() {
  if (db.userByEmail('kensuke.doctor@demo.gd')) return;
  const now = Date.now(), base = { status: 'active', demoAccount: true, emailNotifications: false, passHash: KENSUKE_HASH, createdAt: now };
  const pr = db.insert('practices', { id: db.id('pr'), name: 'Kensuke Demo Practice', status: 'approved', approvedAt: now, createdAt: now });
  const doc = db.insert('users', { id: db.id('u'), role: 'clinician', email: 'kensuke.doctor@demo.gd', name: 'Dr. Kensuke (Demo)', credentials: 'MD', specialty: 'Family Medicine', licenceNumber: 'GMDC-DEMO-001', practiceId: pr.id, ...base });
  db.update('practices', pr.id, { ownerId: doc.id });
  const ph = db.insert('pharmacies', { id: db.id('ph'), name: 'Kensuke Demo Pharmacy', address: "Grand Anse, St. George's", regNumber: 'PH-DEMO-01', status: 'approved', approvedAt: now, createdAt: now });
  const phu = db.insert('users', { id: db.id('u'), role: 'pharmacist', email: 'kensuke.pharmacy@demo.gd', name: 'Kensuke (Demo Pharmacist)', credentials: 'RPh', title: 'Pharmacy Manager', pharmacyId: ph.id, pharmacy: ph.name, ...base });
  db.update('pharmacies', ph.id, { ownerId: phu.id });
  db.insert('users', { id: db.id('u'), role: 'patient', email: 'kensuke.patient@demo.gd', name: 'Kensuke (Demo Patient)', dob: '1985-04-12', sex: 'Male', phone: '', address: "St. George's, Grenada", mrn: 'TG-DEMO-K1',
    primaryClinicianId: doc.id, preferredPharmacy: ph.name, immunizations: [], vitals: [], conditions: [], allergies: [], meds: [], ...base });
  db.insert('users', { id: db.id('u'), role: 'owner', email: 'kensuke.admin@demo.gd', name: 'Kensuke (Platform Admin)', title: 'Platform Admin (demo)', mustChangePassword: true, ...base });
  console.log('  Demo accounts for Kensuke added (doctor, patient, pharmacy, admin)');
}

/* Beta: every patient, doctor and pharmacy gets sample data once (added on top of anything already there). */
function backfillSamples() {
  if (!SAMPLE.enabled) return;
  let n = 0;
  db.filter('users', u => !u.sample && !u.sampleSeeded && !u.disabled && u.status === 'active').forEach(u => {
    try {
      if (u.role === 'patient' && u.primaryClinicianId) { SAMPLE.forPatient(u); n++; }
      else if (u.role === 'clinician' && isOrgOwner(u) && activeUser(u)) { SAMPLE.forDoctor(u); n++; }
      else if (u.role === 'pharmacist' && isOrgOwner(u) && activeUser(u)) { SAMPLE.forPharmacy(u); n++; }
    } catch (e) { console.error('sample data:', e.message); }
  });
  if (n) console.log('  Sample data added to ' + n + ' existing account' + (n === 1 ? '' : 's'));
}
db.ready.then(bootstrapOwner).then(() => HOSP.seed({ passHash: DEMO_HOSPITAL_HASH })).then(() => HOSP.upgrade({ passHash: DEMO_HOSPITAL_HASH, PROC })).then(seedKensuke).then(backfillSamples).then(() => VIDEO.init()).then(() => server.listen(PORT, () => {
  console.log(`\n  Telecare Grenada running:  ${BASE_URL}`);
  console.log('  Email: ' + (mailer.configured ? 'sending via ' + mailer.provider + ' (' + mailer.from + ')' : 'not configured (emails are recorded in the owner\'s Email log only)'));
  console.log('  Two-step verification required for: ' + REQUIRE_MFA + '\n');
})).catch(e => { console.error('Could not open the database:', e.message); process.exit(1); });

let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => {
  if (stopping) return; stopping = true;
  console.log('Saving data and shutting down…');
  try { await db.close(); } catch (e) { console.error(e.message); }
  process.exit(0);
});
