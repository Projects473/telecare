/**
 * Telecare Grenada: hospital network.
 *
 * A hospital is an organisation (a "practice" of kind 'hospital') with its own staff and facilities. Every
 * hospital role sees something different, and the server enforces it (the menus only mirror these rules):
 *
 *   hospadmin  Hospital administrator. Runs the network: facilities, outside partners, staff accounts
 *              (doctors, nurses, admin staff, IT). Sees staff activity with patient details hidden.
 *              Never opens patient charts.
 *   clinician  Hospital doctor. Uses the normal doctor workspace (charts, notes, prescribing, video).
 *   nurse      Today's schedule and check-in, the hospital's patient list, a read-only nursing chart
 *              (no doctor notes, documents, billing or prescribing), vitals and nursing notes.
 *   admin      Admissions and records. Uses the normal front-desk tools (scheduling, registration, billing).
 *   itstaff    IT support. System status, staff account health (unlock, reset links, reset two-step,
 *              sign out), the sign-in log and connected systems (read only). No patient data at all,
 *              and no creating staff or changing roles.
 *
 * The hospital administrator, nurses and IT staff can only reach /api/hospital/* plus their own account
 * endpoints: a guard in server.js refuses everything else for these roles (default deny).
 */
'use strict';

const HOSP_ROLES = ['hospadmin', 'nurse', 'itstaff'];
const STAFF_ROLES = ['clinician', 'nurse', 'pharmacist', 'admin', 'itstaff'];   // what a hospital administrator may create
const SPECIALTIES = ['Anaesthesiology', 'Cardiology', 'Dermatology', 'Emergency Medicine', 'Endocrinology', 'Family Medicine', 'Gastroenterology', 'General Practice', 'General Surgery', 'Internal Medicine',
  'Nephrology', 'Neurology', 'Obstetrics and Gynaecology', 'Oncology', 'Ophthalmology', 'Orthopaedics', 'Otolaryngology (Ear, Nose and Throat)', 'Paediatrics', 'Psychiatry', 'Pulmonology', 'Radiology', 'Urology'];
const ROLE_LABEL = { hospadmin: 'Hospital administrator', clinician: 'Doctor', nurse: 'Nurse', pharmacist: 'Pharmacist (government pharmacy)', admin: 'Admissions (bookings)', itstaff: 'IT support' };
const KIND_LABEL = { hospital: 'Hospital', health_centre: 'Health centre', medical_station: 'Medical station', partner: 'Partner facility' };
const PARISHES = ["St. George", 'St. Andrew', 'St. David', 'St. John', 'St. Mark', 'St. Patrick', 'Carriacou', 'Petite Martinique'];

/* Grenada's public health facilities (Ministry of Health), used for the demo network.
   Sources: Wikipedia "List of hospitals in Grenada"; NOW Grenada list of health centres and medical stations;
   UK FCDO "Grenada: list of medical facilities". */
const NETWORK = {
  hospitals: [
    { key: 'gh', name: 'General Hospital', location: "St. George's", parish: 'St. George', main: true, services: 'Accident and emergency, surgery, medicine, maternity, paediatrics, intensive care, laboratory, radiology' },
    { key: 'pah', name: 'Princess Alice Hospital', location: 'Mirabeau, St. Andrew', parish: 'St. Andrew', services: 'Accident and emergency, medicine, maternity, outpatients' },
    { key: 'prh', name: 'Princess Royal Hospital', location: 'Belair, Carriacou', parish: 'Carriacou', services: 'Accident and emergency, medicine, maternity, outpatients' },
    { key: 'mtgay', name: 'Mt. Gay Psychiatric Hospital', location: "Mt. Gay, St. George's", parish: 'St. George', services: 'Inpatient and outpatient mental health care' }
  ],
  centres: [
    { key: 'melville', name: 'Melville Street Health Centre', location: "St. George's", parish: 'St. George', stations: ['Good Hope', 'Grand Anse', 'La Borie', 'Snug Corner', 'New Hampshire', 'Morne Jaloux', 'Happy Hill', 'Mt. Moritz', 'Woburn', 'Calliste'] },
    { key: 'grandbras', name: 'Grand Bras Health Centre', location: 'Grand Bras, St. Andrew', parish: 'St. Andrew', stations: ['Birchgrove', 'Tivoli', 'Mt. Carmel', 'Paraclete', 'Crochu', 'Paradise'] },
    { key: 'gouyave', name: 'Gouyave Health Centre', location: 'Gouyave, St. John', parish: 'St. John', stations: [['Grand Roy', 'St. John'], ['Florida', 'St. John'], ['Victoria', 'St. Mark']] },
    { key: 'bellevue', name: 'Belle Vue Health Centre', location: 'St. David', parish: 'St. David', stations: ['Perdmontemps', 'Vincennes', 'Westerhall'] },
    { key: 'sauteurs', name: 'Sauteurs Health Centre', location: 'Sauteurs, St. Patrick', parish: 'St. Patrick', stations: ['Mt. Rich', 'Hermitage', 'Union'] },
    { key: 'hillsborough', name: 'Hillsborough Health Centre', location: 'Hillsborough, Carriacou', parish: 'Carriacou', stations: [["L'Esterre", 'Carriacou'], ['Mt. Pleasant', 'Carriacou'], ['Windward', 'Carriacou'], ['Petite Martinique', 'Petite Martinique']] }
  ],
  partners: [
    { key: 'staug', name: "St. Augustine's Medical Services", location: "St. Paul's, St. George", parish: 'St. George', services: 'Private hospital: inpatient care, surgery, diagnostics' }
  ]
};

module.exports = function hospital(x) {
  const { app, db, auth, only, audit, str, bcrypt, BCRYPT_COST, SEC, validEmail, makeLink, revokeSessions, inviteUser, publicUser, avatarUrl,
    activeUser, ping, tell, mailer, VIDEO, BUILD, DAY, SAMPLE, careTeam, REQUIRE_MFA, IDLE_MS, owners, isRestricted } = x;
  const SERVICE_CODES = require('./procedures').SERVICES.map(s => s.code);

  /* ---------------- helpers ---------------- */
  const hospitalOf = u => { const p = u && u.practiceId && db.get('practices', u.practiceId); return p && p.kind === 'hospital' ? p : null; };
  const staffOf = h => db.filter('users', u => u.practiceId === h.id && u.role !== 'patient');
  const facility = id => id ? db.get('facilities', id) : null;
  const facilityName = id => { const f = facility(id); return f ? f.name : ''; };
  const clinicianIds = h => db.filter('users', u => u.role === 'clinician' && u.practiceId === h.id && activeUser(u)).map(u => u.id);
  const lastSignIn = uid => { const a = db.all('audit'); for (let i = a.length - 1; i >= 0; i--) if (a[i].uid === uid && a[i].action === 'Signed in') return a[i].at; return null; };
  const sessionsOf = uid => db.filter('sessions', s => s.uid === uid).length;
  const ageOf = dob => { if (!dob) return null; const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return Number.isFinite(a) ? a : null; };
  const startOfToday = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t.getTime(); };
  function deny(req, res, what) { audit(req.user, 'Access denied', what, { flag: 'denied' }); res.status(404).json({ error: 'Not found' }); return null; }

  /* every hospital route: the right role AND an active hospital organisation */
  const H = (...roles) => [auth, only(...roles), (req, res, next) => {
    const h = hospitalOf(req.user);
    if (!h || h.status !== 'approved') { audit(req.user, 'Access denied', 'hospital endpoint ' + req.path, { flag: 'denied' }); return res.status(403).json({ error: 'You do not have access to this' }); }
    req.hospital = h; next();
  }];
  const staffView = (u, h) => ({ id: u.id, name: u.name, email: u.email, role: u.role, roleLabel: ROLE_LABEL[u.role] || u.role, title: u.title || '', specialty: u.specialty || '',
    credentials: u.credentials || '', licenceNumber: u.licenceNumber || '', facilityId: u.facilityId || '', facility: facilityName(u.facilityId), disabled: !!u.disabled,
    mfaEnabled: !!(u.mfa && u.mfa.enabled), locked: !!(u.lockedUntil && u.lockedUntil > Date.now()), isAdmin: h.ownerId === u.id, avatar: avatarUrl(u),
    invited: !u.passwordChangedAt && !u.demoAccount && !!db.find('tokens', t => t.uid === u.id && t.kind === 'invite' && !t.usedAt), lastSignIn: lastSignIn(u.id), sessions: sessionsOf(u.id), createdAt: u.createdAt });
  const facilityView = f => ({ id: f.id, name: f.name, kind: f.kind, kindLabel: KIND_LABEL[f.kind] || f.kind, parish: f.parish || '', location: f.location || '', parentId: f.parentId || '',
    parentName: facilityName(f.parentId), main: !!f.main, linked: f.linked !== false, ownership: f.ownership || 'public', phone: f.phone || '', services: f.services || '', notes: f.notes || '',
    offers: f.offers || [], staff: db.filter('users', u => u.facilityId === f.id && !u.disabled).length, createdAt: f.createdAt });

  /* ---------------- summary (badges and the side panel) ---------------- */
  function summary(me) {
    const h = hospitalOf(me); if (!h) return {};
    const out = { hospital: h.name, facility: facilityName(me.facilityId) };
    if (me.role === 'hospadmin') {
      const staff = staffOf(h);
      out.staff = staff.filter(u => !u.disabled).length;
      out.notSignedIn = staff.filter(u => !u.disabled && !u.demoAccount && !u.passwordChangedAt).length;
      out.facilities = db.filter('facilities', f => f.networkId === h.id && f.linked !== false).length;
    }
    if (me.role === 'itstaff') {
      const staff = staffOf(h);
      out.locked = staff.filter(u => u.lockedUntil && u.lockedUntil > Date.now()).length;
      out.noMfa = staff.filter(u => !u.disabled && !(u.mfa && u.mfa.enabled)).length;
      out.systemAlerts = (db.isFenced() ? 1 : 0) + (db.mode === 'postgres' ? 0 : 1) + (db.encrypted ? 0 : 1) + (db.verifyAudit().ok ? 0 : 1);
      out.ticketReplies = db.filter('tickets', t => t.hospitalId === h.id && t.unreadIT).length;
    }
    if (me.role === 'nurse') {
      const ids = clinicianIds(h), s0 = startOfToday();
      const todays = db.filter('appointments', a => ids.includes(a.clinicianId) && a.start >= s0 && a.start < s0 + DAY && a.status !== 'cancelled');
      out.today = todays.length; out.toCheckIn = todays.filter(a => a.status === 'scheduled').length; out.checkedIn = todays.filter(a => a.status === 'checked_in').length;
    }
    return out;
  }

  /* ======================================================================
     HOSPITAL ADMINISTRATOR
     ====================================================================== */
  const ADMIN = H('hospadmin');
  app.get('/api/hospital/overview', ...ADMIN, (req, res) => {
    const h = req.hospital, staff = staffOf(h), facs = db.filter('facilities', f => f.networkId === h.id);
    const byRole = {}; STAFF_ROLES.concat('hospadmin').forEach(r => { byRole[r] = staff.filter(u => u.role === r && !u.disabled).length; });
    const byKind = {}; Object.keys(KIND_LABEL).forEach(k => { byKind[k] = facs.filter(f => f.kind === k && f.linked !== false).length; });
    const ids = clinicianIds(h), s0 = startOfToday(), d30 = Date.now() - 30 * DAY;
    const appts = db.filter('appointments', a => ids.includes(a.clinicianId));
    res.json({ hospital: { id: h.id, name: h.name }, byRole, byKind,
      activity: { today: appts.filter(a => a.start >= s0 && a.start < s0 + DAY && a.status !== 'cancelled').length, visits30: appts.filter(a => a.status === 'done' && (a.completedAt || 0) >= d30).length,
        patients: db.filter('users', p => p.role === 'patient' && careTeamHas(p, ids)).length },
      staffAttention: staff.filter(u => !u.disabled && (!(u.mfa && u.mfa.enabled) || (u.lockedUntil && u.lockedUntil > Date.now()))).length,
      hospitals: facs.filter(f => f.kind === 'hospital').map(facilityView), partners: facs.filter(f => f.kind === 'partner').map(facilityView) });
  });
  const careTeamHas = (p, ids) => { const t = careTeam(p); return ids.some(id => t.has(id)); };
  /* each hospital has a government pharmacy: its doctors' prescriptions go there and nowhere else */
  const govPharmacy = h => h.pharmacyId ? db.get('pharmacies', h.pharmacyId) : null;
  function ensureGovPharmacy(h) {
    let ph = govPharmacy(h); if (ph) return ph;
    ph = db.insert('pharmacies', { id: db.id('ph'), name: 'Government Pharmacy, ' + h.name.replace(/, Grenada$/, ''), government: true, networkId: h.id, status: 'approved', approvedAt: Date.now(),
      ownerId: h.ownerId, address: "St. George's", regNumber: 'Ministry of Health', createdAt: Date.now() });
    h.pharmacyId = ph.id; db.save(); return ph;
  }
  const pharmacistFields = h => { const ph = ensureGovPharmacy(h); return { pharmacyId: ph.id, pharmacy: ph.name, credentials: 'RPh' }; };

  app.get('/api/hospital/facilities', ...H('hospadmin'), (req, res) => {
    res.json({ facilities: db.filter('facilities', f => f.networkId === req.hospital.id).map(facilityView), parishes: PARISHES, kinds: KIND_LABEL, services: require('./procedures').SERVICES.map(s => ({ code: s.code, name: s.name, cat: s.cat })) });
  });
  /* the facility list (names only) for doctors and nurses picking where they work is not needed: the administrator assigns it */
  app.post('/api/hospital/facilities', ...ADMIN, (req, res) => {
    const b = req.body || {}, h = req.hospital, name = str(b.name, 120);
    if (!name) return res.status(400).json({ error: 'Enter the facility name' });
    if (db.find('facilities', f => f.networkId === h.id && f.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: 'That facility is already in your network' });
    const f = db.insert('facilities', { id: db.id('fac'), networkId: h.id, kind: 'partner', name, ownership: b.ownership === 'public' ? 'public' : 'private',
      parish: PARISHES.includes(b.parish) ? b.parish : '', location: str(b.location, 120), phone: str(b.phone, 40), services: str(b.services, 400), notes: str(b.notes, 600),
      linked: true, createdAt: Date.now(), createdBy: req.user.id });
    audit(req.user, 'Linked a partner facility', name);
    ping(staffOf(h).filter(u => u.role === 'hospadmin').map(u => u.id));
    res.json({ facility: facilityView(f) });
  });
  app.patch('/api/hospital/facilities/:id', ...ADMIN, (req, res) => {
    const f = db.get('facilities', req.params.id), b = req.body || {};
    if (!f || f.networkId !== req.hospital.id) return deny(req, res, 'facility ' + req.params.id);
    const patch = {};
    ['phone', 'services', 'notes', 'location'].forEach(k => { if (b[k] != null) patch[k] = str(b[k], k === 'phone' ? 40 : 600); });
    if (Array.isArray(b.offers) && f.kind !== 'partner') patch.offers = SERVICE_CODES.filter(c => b.offers.includes(c));
    if (f.kind === 'partner') {   // public facilities belong to the Ministry network: their name and link stay fixed
      if (b.name != null && str(b.name, 120)) patch.name = str(b.name, 120);
      if (b.parish != null) patch.parish = PARISHES.includes(b.parish) ? b.parish : '';
      if (b.linked != null) patch.linked = !!b.linked;
    }
    db.update('facilities', f.id, patch);
    audit(req.user, b.linked === false ? 'Unlinked a partner facility' : b.linked === true && f.kind === 'partner' ? 'Updated a partner facility' : 'Updated facility details', f.name);
    res.json({ facility: facilityView(f) });
  });

  app.get('/api/hospital/staff', ...ADMIN, (req, res) => {
    const h = req.hospital;
    res.json({ staff: staffOf(h).sort((a, b) => a.name.localeCompare(b.name)).map(u => staffView(u, h)), roles: STAFF_ROLES.map(r => ({ id: r, label: ROLE_LABEL[r] })), specialties: SPECIALTIES, pharmacy: (govPharmacy(h) || {}).name || '',
      facilities: db.filter('facilities', f => f.networkId === h.id && f.linked !== false && f.kind !== 'partner').map(f => ({ id: f.id, name: f.name, kind: f.kind })) });
  });
  const validFacility = (h, id) => { const f = facility(id); return f && f.networkId === h.id && f.kind !== 'partner' ? f.id : null; };
  app.post('/api/hospital/staff', ...ADMIN, async (req, res) => {
    const b = req.body || {}, h = req.hospital, me = req.user;
    const name = str(b.name, 120), email = str(b.email, 200).toLowerCase(), role = b.role;
    if (!STAFF_ROLES.includes(role)) return res.status(400).json({ error: 'Choose a role' });
    if (!name || !validEmail(email)) return res.status(400).json({ error: 'Enter a name and a valid email' });
    if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already in use' });
    const facilityId = validFacility(h, b.facilityId) || h.facilityId;
    if (role === 'clinician' && !str(b.licenceNumber, 40)) return res.status(400).json({ error: 'Enter the doctor\'s Medical and Dental Council registration number' });
    const u = db.insert('users', { id: db.id('u'), role, name, email, practiceId: h.id, facilityId, status: 'active', emailNotifications: true, createdBy: me.id, createdAt: Date.now(),
      title: str(b.title, 80) || (role === 'nurse' ? 'Registered Nurse' : role === 'admin' ? 'Admissions Officer' : role === 'itstaff' ? 'IT Support' : role === 'pharmacist' ? 'Pharmacist' : 'Medical Officer'),
      ...(role === 'clinician' ? { credentials: str(b.credentials, 30) || 'MBBS', specialty: str(b.specialty, 80) || 'General Practice', licenceNumber: str(b.licenceNumber, 40) } : {}),
      ...(role === 'nurse' ? { credentials: str(b.credentials, 30) || 'RN' } : {}),
      ...(role === 'pharmacist' ? pharmacistFields(h) : {}),
      passHash: await bcrypt.hash(SEC.newToken(), BCRYPT_COST) });
    const link = await inviteUser(u, me, h.name);
    audit(me, 'Created ' + ROLE_LABEL[role].toLowerCase() + ' account', name + ' at ' + facilityName(facilityId), { flag: 'security' });
    ping(staffOf(h).filter(x => x.role === 'hospadmin' || x.role === 'itstaff').map(x => x.id));
    res.json({ user: staffView(u, h), inviteLink: link, emailed: mailer.configured });
  });
  function hospitalStaff(req, res, { notAdmin = true } = {}) {
    const u = db.get('users', req.params.id), h = req.hospital;
    if (!u || u.practiceId !== h.id || u.role === 'patient' || u.id === req.user.id || (notAdmin && (u.role === 'hospadmin' || h.ownerId === u.id))) { deny(req, res, 'staff account ' + req.params.id); return null; }
    return u;
  }
  app.patch('/api/hospital/staff/:id', ...ADMIN, (req, res) => {
    const u = hospitalStaff(req, res); if (!u) return;
    const b = req.body || {}, h = req.hospital, patch = {}, changes = [];
    if (b.role != null && b.role !== u.role) {
      if (!STAFF_ROLES.includes(b.role)) return res.status(400).json({ error: 'Choose a role' });
      if (b.role === 'clinician' && !(u.licenceNumber || str(b.licenceNumber, 40))) return res.status(400).json({ error: 'A doctor needs a Medical and Dental Council registration number' });
      patch.role = b.role; changes.push('role ' + ROLE_LABEL[u.role] + ' to ' + ROLE_LABEL[b.role]);
      if (b.role === 'pharmacist') Object.assign(patch, pharmacistFields(h)); else if (u.role === 'pharmacist') Object.assign(patch, { pharmacyId: null, pharmacy: null });
    }
    if (b.facilityId != null) { const fid = validFacility(h, b.facilityId); if (!fid) return res.status(400).json({ error: 'Choose a facility in your network' }); if (fid !== u.facilityId) { patch.facilityId = fid; changes.push('facility to ' + facilityName(fid)); } }
    if (b.title != null) patch.title = str(b.title, 80);
    if (b.specialty != null) patch.specialty = str(b.specialty, 80);
    if (b.licenceNumber != null && str(b.licenceNumber, 40)) patch.licenceNumber = str(b.licenceNumber, 40);
    db.update('users', u.id, patch);
    if (patch.role) revokeSessions(u.id);   // new role, new menus: sign in again
    audit(req.user, 'Updated staff account', u.name + (changes.length ? ': ' + changes.join(', ') : ''), { flag: patch.role ? 'security' : null });
    ping(u.id);
    res.json({ user: staffView(u, h) });
  });
  app.post('/api/hospital/staff/:id/status', ...ADMIN, (req, res) => {
    const u = hospitalStaff(req, res); if (!u) return;
    const off = !!(req.body || {}).disabled;
    db.update('users', u.id, { disabled: off });
    if (off) revokeSessions(u.id);
    audit(req.user, off ? 'Disabled staff account' : 'Enabled staff account', u.name, { flag: 'security' });
    res.json({ user: staffView(u, req.hospital) });
  });
  app.post('/api/hospital/staff/:id/reset', ...ADMIN, async (req, res) => resetLink(req, res, hospitalStaff(req, res)));

  /* staff activity: what happened, by whom, but never which patient or what was in their record */
  /* the hospital's charges for tests, scans and treatment (doctors' visits at a public hospital are free) */
  const SVCS = () => require('./procedures').SERVICES;
  app.get('/api/hospital/charges', ...ADMIN, (req, res) => {
    const h = req.hospital, since = Date.now() - 30 * DAY, ch = h.charges || {};
    const list = db.filter('procedures', p => p.hospitalId === h.id && p.status !== 'cancelled' && (p.start || p.createdAt) >= since && p.charge > 0);
    const sum = f => +list.filter(f).reduce((s, p) => s + p.charge, 0).toFixed(2);
    const by = SVCS().map(s => { const l = list.filter(p => p.service === s.code); return { code: s.code, name: s.name, cat: s.cat, price: ch[s.code] || 0, count: l.length,
      paid: +l.filter(p => p.payment === 'paid').reduce((t, p) => t + p.charge, 0).toFixed(2), unpaid: +l.filter(p => p.payment === 'unpaid').reduce((t, p) => t + p.charge, 0).toFixed(2) }; });
    res.json({ services: by, currency: 'EC$', note: h.chargesNote || '', totals: { billed: sum(() => true), paid: sum(p => p.payment === 'paid'), unpaid: sum(p => p.payment === 'unpaid'), waived: sum(p => p.payment === 'waived'), count: list.length } });
  });
  app.put('/api/hospital/charges', ...ADMIN, (req, res) => {
    const b = req.body || {}, h = req.hospital, next = {};
    SVCS().forEach(s => { const v = Number((b.prices || {})[s.code]); next[s.code] = Number.isFinite(v) && v >= 0 && v <= 100000 ? Math.round(v * 100) / 100 : ((h.charges || {})[s.code] || 0); });
    h.charges = next; if (b.note != null) h.chargesNote = str(b.note, 400); db.save();
    audit(req.user, 'Updated hospital charges', SVCS().map(s => s.name + ' ' + (next[s.code] ? 'EC$' + next[s.code] : 'free')).join(', '));
    res.json({ ok: true });
  });

  app.get('/api/hospital/activity', ...ADMIN, (req, res) => {
    const h = req.hospital, ids = new Set(staffOf(h).map(u => u.id));
    const list = db.all('audit').filter(e => e.practiceId === h.id || ids.has(e.uid)).slice(-200).reverse().map(e => ({ at: e.at, action: e.action, who: (db.get('users', e.uid) || {}).name || 'System',
      role: ROLE_LABEL[(db.get('users', e.uid) || {}).role] || '', detail: e.patientId ? 'Patient record (details visible to the care team only)' : e.detail, flag: e.flag || null }));
    res.json({ activity: list });
  });

  /* ======================================================================
     IT SUPPORT
     ====================================================================== */
  const IT = H('itstaff');
  app.get('/api/hospital/it/status', ...IT, (req, res) => {
    const m = process.memoryUsage(), a = db.verifyAudit(), h = req.hospital;
    res.json({ build: BUILD, node: process.version, uptimeSec: Math.round(process.uptime()), memoryMb: Math.round(m.rss / 1048576), heapMb: Math.round(m.heapUsed / 1048576),
      storage: db.mode, encrypted: db.encrypted, writer: !db.isFenced(), email: { configured: mailer.configured, provider: mailer.provider || '' },
      video: { provider: VIDEO.provider || 'webrtc' }, audit: { ok: a.ok, checked: a.checked }, requireMfa: REQUIRE_MFA, idleMinutes: Math.round(IDLE_MS / 6e4),
      sessions: db.filter('sessions', s => { const u = db.get('users', s.uid); return u && u.practiceId === h.id; }).length,
      emailsFailed24h: db.filter('outbox', e => e.status === 'failed' && e.at > Date.now() - DAY).length });
  });
  app.get('/api/hospital/it/accounts', ...IT, (req, res) => {
    const h = req.hospital;
    res.json({ accounts: staffOf(h).sort((a, b) => a.name.localeCompare(b.name)).map(u => {
      const v = staffView(u, h); delete v.licenceNumber; return v; }) });
  });
  /* IT can help any hospital account except the administrator's and their own */
  const ITACT = {
    unlock: (u) => { u.lockedUntil = null; u.failedLogins = 0; return 'Unlocked account'; },
    'reset-mfa': (u) => { u.mfa = null; u.mfaPending = null; revokeSessions(u.id); return 'Reset two-step verification'; },
    signout: (u) => { revokeSessions(u.id); return 'Signed out of all devices'; }
  };
  app.post('/api/hospital/it/accounts/:id/:action', ...IT, async (req, res) => {
    const u = hospitalStaff(req, res); if (!u) return;
    if (req.params.action === 'reset') return resetLink(req, res, u);
    const fn = ITACT[req.params.action]; if (!fn) return res.status(404).json({ error: 'Not found' });
    const what = fn(u); db.save();
    audit(req.user, what, u.name, { flag: 'security' });
    if (req.params.action === 'reset-mfa') tell(u.id, { title: 'Your two-step verification was reset by IT support', body: 'Set it up again the next time you sign in.', mail: { subject: 'Your Telecare Grenada two-step verification was reset', lines: ['IT support at your hospital reset your two-step verification.', 'You will be asked to set it up again the next time you sign in. If you did not ask for this, tell your hospital administrator.'] } });
    res.json({ ok: true, account: staffView(u, req.hospital) });
  });
  app.get('/api/hospital/it/signins', ...IT, (req, res) => {
    const h = req.hospital, ids = new Set(staffOf(h).map(u => u.id));
    const SIGNIN = /sign-in|signed in|signed out|locked|two-step|password|reset|invitation|unlocked|disabled|enabled|access denied/i;
    const list = db.all('audit').filter(e => ids.has(e.uid) && (e.flag === 'security' || e.flag === 'denied' || SIGNIN.test(e.action))).slice(-200).reverse()
      .map(e => ({ at: e.at, action: e.action, who: (db.get('users', e.uid) || {}).name || '', flag: e.flag || null, detail: e.patientId ? '' : (e.action === 'Access denied' ? e.detail : '') }));
    res.json({ events: list });
  });
  app.get('/api/hospital/it/systems', ...IT, (req, res) => {
    res.json({ systems: db.all('systems').map(s => ({ name: s.name, organization: s.organization || '', status: s.status, createdAt: s.createdAt, lastUsedAt: s.lastUsedAt || null, importUrl: s.importUrl ? new URL(s.importUrl).host : '' })) });
  });

  async function resetLink(req, res, u) {
    if (!u) return;
    const link = makeLink(u.id, 'reset', DAY);
    u.lockedUntil = null; u.failedLogins = 0; revokeSessions(u.id); db.save();
    const { sendEmail } = x;
    const r = await sendEmail(u, { subject: 'Reset your Telecare Grenada password', lines: ['Your hospital created a password reset link for you.', 'The link works once and expires in 24 hours.'], url: link, buttonLabel: 'Choose a new password' }, { force: true });
    audit(req.user, 'Created password reset link', u.name, { flag: 'security' });
    res.json({ link, emailed: !!(r && r.status === 'sent') });
  }

  /* ======================================================================
     NURSES
     ====================================================================== */
  const NURSE = H('nurse');
  const nursePatient = (req, res) => {
    const p = db.get('users', req.params.id);
    if (!p || p.role !== 'patient' || !careTeamHas(p, clinicianIds(req.hospital))) { deny(req, res, 'patient record ' + req.params.id); return null; }
    if (isRestricted(p)) { audit(req.user, 'Access denied', 'restricted record', { patientId: p.id, flag: 'denied' }); res.status(403).json({ error: 'This record is restricted to the patient\'s attending doctor. Ask the doctor for what you need.', code: 'restricted' }); return null; }
    return p;
  };
  const apptRow = (a, h) => { const p = db.get('users', a.patientId) || {}, c = db.get('users', a.clinicianId) || {};
    return { id: a.id, start: a.start, duration: a.duration, status: a.status, visitType: a.visitType, reason: a.reason || '', urgent: !!a.urgent, patientId: p.id, patientName: p.name, mrn: p.mrn || '',
      age: ageOf(p.dob), sex: p.sex || '', clinicianName: c.name || '', facility: facilityName(c.facilityId) || h.name, checkedInAt: a.checkedInAt || null }; };
  app.get('/api/hospital/nurse/schedule', ...NURSE, (req, res) => {
    const h = req.hospital, ids = clinicianIds(h), day = Number(req.query.day) || startOfToday();
    res.json({ appointments: db.filter('appointments', a => ids.includes(a.clinicianId) && a.start >= day && a.start < day + DAY && a.status !== 'cancelled').sort((a, b) => a.start - b.start).map(a => apptRow(a, h)) });
  });
  app.post('/api/hospital/nurse/appointments/:id/checkin', ...NURSE, (req, res) => {
    const a = db.get('appointments', req.params.id), h = req.hospital;
    if (!a || !clinicianIds(h).includes(a.clinicianId)) return deny(req, res, 'appointment ' + req.params.id);
    if (a.status !== 'scheduled') return res.status(400).json({ error: 'This visit is not waiting for check-in' });
    const p = db.get('users', a.patientId);
    db.update('appointments', a.id, { status: 'checked_in', checkedInAt: Date.now(), checkedInBy: req.user.id });
    audit(req.user, 'Checked in', p.name, { patientId: p.id });
    tell(a.clinicianId, { title: p.name + ' is checked in and ready', body: 'Checked in by ' + req.user.name, link: 'schedule', mail: false });
    ping(a.patientId, staffOf(h).filter(u => ['admin', 'nurse', 'clinician'].includes(u.role)).map(u => u.id));
    res.json({ appointment: apptRow(a, h) });
  });
  app.get('/api/hospital/nurse/patients', ...NURSE, (req, res) => {
    const ids = clinicianIds(req.hospital);
    res.json({ patients: db.filter('users', p => p.role === 'patient' && careTeamHas(p, ids)).sort((a, b) => a.name.localeCompare(b.name)).map(p => {
      const v = (p.vitals || []).slice(-1)[0];
      return { id: p.id, name: p.name, mrn: p.mrn || '', age: ageOf(p.dob), sex: p.sex || '', primaryDoctor: (db.get('users', p.primaryClinicianId) || {}).name || '',
        allergies: (p.allergies || []).map(a => a.name), lastVitals: v ? v.at : null, sample: !!p.sample, restricted: isRestricted(p) };
    }) });
  });
  /* the nursing chart: what a nurse needs for safe care, and nothing else (no doctor notes, documents, billing or prescribing) */
  app.get('/api/hospital/nurse/patients/:id', ...NURSE, (req, res) => {
    const p = nursePatient(req, res); if (!p) return;
    audit(req.user, 'Opened nursing chart', p.name, { patientId: p.id });
    const hist = p.history || {};
    const names = new Set((p.conditions || []).map(c => String(c.name).toLowerCase()));
    res.json({ patient: { id: p.id, name: p.name, mrn: p.mrn || '', dob: p.dob || '', age: ageOf(p.dob), sex: p.sex || '', phone: p.phone || '', bloodType: hist.bloodType || '',
        primaryDoctor: (db.get('users', p.primaryClinicianId) || {}).name || '', avatar: avatarUrl(p), smoking: hist.smoking || '', alcohol: hist.alcohol || '', pregnant: hist.pregnant || '' },
      allergies: (p.allergies || []).map(a => ({ name: a.name, reaction: a.reaction || '', severity: a.severity || '', source: a.source || '' })),
      conditions: (p.conditions || []).map(c => ({ name: c.name, since: c.since || '' })).concat((hist.conditions || []).filter(n => !names.has(String(n).toLowerCase())).map(n => ({ name: n, since: '', reported: true }))),
      meds: (p.meds || []).filter(m => m.status !== 'stopped').map(m => ({ name: m.name, dose: m.dose || '', freq: m.freq || '' })).concat((hist.meds || []).map(m => ({ ...m, reported: true }))),
      family: hist.family || [], immunizations: (p.immunizations || []).map(i => ({ name: i.name, date: i.date || '' })),
      vitals: (p.vitals || []).slice(-12).reverse(),
      visits: db.filter('appointments', a => a.patientId === p.id && a.status !== 'cancelled').sort((a, b) => b.start - a.start).slice(0, 12)
        .map(a => ({ start: a.start, status: a.status, visitType: a.visitType, reason: a.reason || '', clinicianName: (db.get('users', a.clinicianId) || {}).name || '' })),
      notes: notesFor(p) });
  });
  app.post('/api/hospital/nurse/patients/:id/vitals', ...NURSE, (req, res) => {
    const p = nursePatient(req, res); if (!p) return;
    const n = (v, lo, hi) => { const z = Number(v); return v !== '' && v != null && Number.isFinite(z) && z >= lo && z <= hi ? z : null; };
    const b = req.body || {};
    const offAt = Number(b.offlineAt), at = offAt && offAt < Date.now() && offAt > Date.now() - 3 * DAY ? offAt : Date.now();   // saved offline at a medical station
    const v = { id: db.id('c'), at, sys: n(b.sys, 60, 260), dia: n(b.dia, 30, 160), hr: n(b.hr, 25, 220), weight: n(b.weight, 2, 400), glucose: n(b.glucose, 1, 40),
      spo2: n(b.spo2, 50, 100), temp: n(b.temp, 30, 45), rr: n(b.rr, 4, 60), source: 'nurse', by: req.user.id, byName: req.user.name };
    if ([v.sys, v.dia, v.hr, v.weight, v.glucose, v.spo2, v.temp, v.rr].every(z => z == null)) return res.status(400).json({ error: 'Enter at least one reading' });
    if ((v.sys == null) !== (v.dia == null)) return res.status(400).json({ error: 'Enter both top and bottom blood pressure numbers' });
    p.vitals = (p.vitals || []).concat(v); db.save();
    audit(req.user, 'Recorded vitals', p.name, { patientId: p.id });
    if (x.hooks && x.hooks.vitals) x.hooks.vitals(p, v, req.user);
    ping(p.id, [...careTeam(p)]);
    res.json({ vital: v });
  });
  app.post('/api/hospital/nurse/patients/:id/notes', ...NURSE, (req, res) => {
    const p = nursePatient(req, res); if (!p) return;
    const text = str((req.body || {}).text, 3000), kind = ['Observation', 'Care given', 'Handover', 'Concern for doctor'].includes(req.body.kind) ? req.body.kind : 'Observation';
    if (!text) return res.status(400).json({ error: 'Write the note first' });
    const note = db.insert('nursenotes', { id: db.id('nn'), patientId: p.id, hospitalId: req.hospital.id, by: req.user.id, byName: req.user.name, facility: facilityName(req.user.facilityId), kind, text, at: (Number(req.body.offlineAt) > Date.now() - 3 * DAY && Number(req.body.offlineAt) < Date.now()) ? Number(req.body.offlineAt) : Date.now() });
    audit(req.user, 'Added nursing note', p.name, { patientId: p.id });
    if (kind === 'Concern for doctor' && p.primaryClinicianId) tell(p.primaryClinicianId, { title: 'Nurse concern about ' + p.name, body: 'From ' + req.user.name + '. Open the chart to read it.', link: 'chart/' + p.id, mail: false });
    ping([...careTeam(p)]);
    res.json({ note: noteView(note) });
  });
  const noteView = n => ({ id: n.id, at: n.at, kind: n.kind, text: n.text, byName: n.byName, facility: n.facility || '' });
  function notesFor(p) { return db.filter('nursenotes', n => n.patientId === p.id).sort((a, b) => b.at - a.at).slice(0, 40).map(noteView); }

  /* ======================================================================
     BUGS AND ERRORS: IT support reports problems to the platform owner
     ====================================================================== */
  const ERR_MAX = 300;
  function recordError(e) {
    const list = db.all('errors');
    const msg = str(e.message, 300).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]');   // no personal details in the error log
    const prev = list[list.length - 1];
    if (prev && prev.message === msg && prev.where === e.where && Date.now() - prev.at < 6e4) { prev.count = (prev.count || 1) + 1; prev.at = Date.now(); db.save(); return; }
    db.insert('errors', { id: db.id('er'), at: Date.now(), source: e.source, message: msg, where: str(e.where, 160), role: e.role || '', build: BUILD, browser: str(e.browser, 80), count: 1 });
    if (list.length > ERR_MAX) list.splice(0, list.length - ERR_MAX);
  }
  const errLimit = SEC_LIMIT();
  function SEC_LIMIT() { const hits = new Map(); return key => { const now = Date.now(), h = (hits.get(key) || []).filter(t => now - t < 6e4); h.push(now); hits.set(key, h); return h.length > 20; }; }
  /* the app reports its own errors (any signed-in user; message and page only, never record contents) */
  app.post('/api/client-error', auth, (req, res) => {
    if (errLimit(req.user.id)) return res.json({ ok: true });
    const b = req.body || {};
    recordError({ source: 'browser', message: b.message, where: str(b.where, 60).replace(/\/[a-z]+_[A-Za-z0-9]+/g, '/:id'), role: req.user.role, browser: b.browser });
    res.json({ ok: true });
  });
  const errView = e => ({ id: e.id, at: e.at, source: e.source, message: e.message, where: e.where, role: e.role, build: e.build, browser: e.browser || '', count: e.count || 1 });
  const ticketView = (t, me) => ({ id: t.id, number: t.number, title: t.title, area: t.area, severity: t.severity, status: t.status, createdAt: t.createdAt, updatedAt: t.updatedAt,
    from: t.fromName, hospital: t.hospital, system: t.system || null, errorRef: t.errorRef ? errView(db.get('errors', t.errorRef) || {}) : null,
    messages: t.messages.map(m => ({ at: m.at, by: m.byName, owner: !!m.owner, text: m.text })), unread: me && me.role === 'owner' ? !!t.unreadOwner : !!t.unreadIT });
  const AREAS = ['Signing in', 'Video visits', 'Booking', 'Patient records', 'Prescriptions', 'Tests and scans', 'Email', 'Speed', 'Other'];
  app.get('/api/hospital/it/errors', ...IT, (req, res) => res.json({ errors: db.all('errors').filter(e => e.at > Date.now() - 7 * DAY).slice(-100).reverse().map(errView) }));
  app.get('/api/hospital/it/tickets', ...IT, (req, res) => res.json({ tickets: db.filter('tickets', t => t.hospitalId === req.hospital.id).sort((a, b) => b.updatedAt - a.updatedAt).map(t => ticketView(t, req.user)), areas: AREAS }));
  app.post('/api/hospital/it/tickets', ...IT, (req, res) => {
    const b = req.body || {}, title = str(b.title, 140), text = str(b.description, 4000);
    if (!title || !text) return res.status(400).json({ error: 'Give the problem a title and describe what happened' });
    const err = b.errorId ? db.get('errors', b.errorId) : null;
    const t = db.insert('tickets', { id: db.id('tk'), number: 'TG-' + (1000 + db.all('tickets').length + 1), hospitalId: req.hospital.id, hospital: req.hospital.name, fromId: req.user.id, fromName: req.user.name,
      title, area: AREAS.includes(b.area) ? b.area : 'Other', severity: ['low', 'normal', 'high', 'critical'].includes(b.severity) ? b.severity : 'normal', status: 'open',
      system: b.includeSystem ? { build: BUILD, storage: db.mode, email: mailer.configured, video: VIDEO.provider || 'webrtc', browser: str(b.browser, 160), page: str(b.page, 80) } : null,
      errorRef: err ? err.id : null, messages: [{ at: Date.now(), by: req.user.id, byName: req.user.name, text: text + (str(b.steps, 2000) ? '\n\nSteps to reproduce:\n' + str(b.steps, 2000) : '') }],
      unreadOwner: true, unreadIT: false, createdAt: Date.now(), updatedAt: Date.now() });
    audit(req.user, 'Reported a problem to the platform owner', t.number + ' ' + title);
    owners().forEach(id => tell(id, { title: (t.severity === 'critical' ? 'Critical problem reported: ' : 'Problem reported: ') + title, body: req.hospital.name + ', ' + req.user.name, link: 'support',
      mail: { subject: 'Telecare problem report ' + t.number + (t.severity === 'critical' ? ' (critical)' : ''), lines: [req.user.name + ' (IT support, ' + req.hospital.name + ') reported a problem: ' + title + '.', 'Sign in to the owner console to read and reply.'] } }));
    res.json({ ticket: ticketView(t, req.user) });
  });
  app.post('/api/hospital/it/tickets/:id/reply', ...IT, (req, res) => {
    const t = db.get('tickets', req.params.id), text = str((req.body || {}).text, 4000);
    if (!t || t.hospitalId !== req.hospital.id) return deny(req, res, 'ticket');
    if (!text) return res.status(400).json({ error: 'Write a reply' });
    t.messages.push({ at: Date.now(), by: req.user.id, byName: req.user.name, text }); t.updatedAt = Date.now(); t.unreadOwner = true; t.unreadIT = false; if (t.status === 'resolved') t.status = 'open'; db.save();
    owners().forEach(id => tell(id, { title: 'New reply on ' + t.number + ': ' + t.title, link: 'support', mail: false }));
    res.json({ ticket: ticketView(t, req.user) });
  });
  app.post('/api/hospital/it/tickets/:id/read', ...IT, (req, res) => { const t = db.get('tickets', req.params.id); if (t && t.hospitalId === req.hospital.id) { t.unreadIT = false; db.save(); } res.json({ ok: true }); });
  /* the platform owner's side */
  app.get('/api/owner/support', auth, only('owner'), (req, res) => {
    res.json({ tickets: db.all('tickets').slice().sort((a, b) => (a.status === 'resolved') - (b.status === 'resolved') || b.updatedAt - a.updatedAt).map(t => ticketView(t, req.user)),
      errors: db.all('errors').filter(e => e.at > Date.now() - 7 * DAY).slice(-150).reverse().map(errView) });
  });
  app.post('/api/owner/support/:id', auth, only('owner'), (req, res) => {
    const t = db.get('tickets', req.params.id), b = req.body || {}; if (!t) return res.status(404).json({ error: 'Not found' });
    const text = str(b.text, 4000);
    if (text) { t.messages.push({ at: Date.now(), by: req.user.id, byName: req.user.name, owner: true, text }); t.unreadIT = true; }
    if (['open', 'in_progress', 'resolved'].includes(b.status)) t.status = b.status;
    t.unreadOwner = false; t.updatedAt = Date.now(); db.save();
    if (text || b.status) {
      tell(t.fromId, { title: (text ? 'The platform owner replied to ' : 'Status update on ') + t.number + (b.status === 'resolved' ? ' (resolved)' : ''), link: 'support',
        mail: { subject: 'Update on your problem report ' + t.number, lines: ['The Telecare Grenada platform owner updated your problem report: ' + t.title + '.', 'Sign in to read it.'] } });
      audit(req.user, 'Updated problem report', t.number + (b.status ? ' (' + b.status + ')' : ''));
    }
    res.json({ ticket: ticketView(t, req.user) });
  });

  /* ======================================================================
     DEMO NETWORK (beta only: DEMO_DATA is not "false"). Runs once; later starts leave it alone.
     ====================================================================== */
  async function seed({ passHash }) {
    if (!db.demo || db.find('practices', p => p.network === 'grenada-public')) return null;
    const now = Date.now(), at = days => now - days * DAY;
    const h = db.insert('practices', { id: db.id('pr'), kind: 'hospital', network: 'grenada-public', name: 'General Hospital, Grenada', status: 'approved', approvedAt: at(30), createdAt: at(30) });
    const F = {}, add = o => { const f = db.insert('facilities', { id: db.id('fac'), networkId: h.id, linked: true, ownership: 'public', createdAt: at(30), phone: '', notes: '', ...o }); F[o.key || f.id] = f; delete f.key; return f; };
    NETWORK.hospitals.forEach(x => add({ key: x.key, kind: 'hospital', name: x.name, location: x.location, parish: x.parish, main: !!x.main, services: x.services }));
    NETWORK.centres.forEach(c => {
      const centre = add({ key: c.key, kind: 'health_centre', name: c.name, location: c.location, parish: c.parish, parentId: F.gh.id, services: 'Primary care, maternal and child health, immunisation, chronic disease clinics' });
      c.stations.forEach(s => { const [nm, parish] = Array.isArray(s) ? s : [s, c.parish]; add({ kind: 'medical_station', name: nm + ' Medical Station', location: nm, parish, parentId: centre.id, services: 'Nurse-led clinics, immunisation, home visits' }); });
    });
    NETWORK.partners.forEach(x => add({ key: x.key, kind: 'partner', ownership: 'private', name: x.name, location: x.location, parish: x.parish, services: x.services }));
    h.facilityId = F.gh.id; h.sampleVersion = 2;
    const person = (role, o) => db.insert('users', { id: db.id('u'), role, practiceId: h.id, status: 'active', demoAccount: true, emailNotifications: false, passHash, createdAt: at(29), ...o });
    const A = person('hospadmin', { name: 'Carla Antoine', email: 'hospital.admin@ghn.telecare.gd', title: 'Hospital Administrator', facilityId: F.gh.id });
    h.ownerId = A.id;
    const by = { createdBy: A.id };
    const accounts = [A,
      person('clinician', { ...by, name: 'Dr. Kevin Baptiste', email: 'dr.baptiste@ghn.telecare.gd', title: 'Consultant, Accident and Emergency', credentials: 'MBBS', specialty: 'Emergency Medicine', licenceNumber: 'GMDC-DEMO-201', facilityId: F.gh.id }),
      person('clinician', { ...by, name: 'Dr. Renee Fleary', email: 'dr.fleary@ghn.telecare.gd', title: 'Consultant Psychiatrist', credentials: 'MBBS, DM', specialty: 'Psychiatry', licenceNumber: 'GMDC-DEMO-202', facilityId: F.mtgay.id }),
      person('nurse', { ...by, name: 'Joanne Frederick', email: 'nurse.frederick@ghn.telecare.gd', title: 'Ward Sister', credentials: 'RN', facilityId: F.gh.id }),
      person('nurse', { ...by, name: 'Simone Lewis', email: 'nurse.lewis@ghn.telecare.gd', title: 'District Nurse', credentials: 'RN', facilityId: F.gouyave.id }),
      person('admin', { ...by, name: 'Kareem Thomas', email: 'records@ghn.telecare.gd', title: 'Admissions & Records Officer', facilityId: F.gh.id }),
      person('itstaff', { ...by, name: 'Marlon Isaac', email: 'it.support@ghn.telecare.gd', title: 'IT Support Officer', facilityId: F.gh.id })];
    db.save();
    accounts.filter(u => u.role === 'clinician').forEach(d => { try { SAMPLE.forDoctor(d); } catch (e) { console.error('hospital sample data:', e.message); } });
    const firstPt = db.find('users', p => p.role === 'patient' && p.primaryClinicianId === accounts[1].id);
    if (firstPt) db.insert('nursenotes', { id: db.id('nn'), patientId: firstPt.id, hospitalId: h.id, by: accounts[3].id, byName: accounts[3].name, facility: 'General Hospital', kind: 'Observation', text: 'Settled on arrival. Pain 4 out of 10. Observations recorded and stable.', at: now - 3 * 36e5 });
    audit(A, 'Hospital network set up', NETWORK.hospitals.length + ' hospitals, ' + NETWORK.centres.length + ' health centres, ' + db.filter('facilities', f => f.networkId === h.id && f.kind === 'medical_station').length + ' medical stations', { practiceId: h.id });
    console.log('  Demo hospital network added (General Hospital, Grenada).');
    return h;
  }

  /* v5.30 additions to the demo network (each step runs once; safe on every start): the government pharmacy and its
     pharmacist, more specialists, the tests and scans each facility offers, and a few demo bookings */
  const MORE_DOCTORS = [
    ['ob', 'Dr. Alicia Mark', 'dr.mark', 'Obstetrics and Gynaecology', 'Consultant Obstetrician and Gynaecologist', 'gh'],
    ['paed', 'Dr. Desmond Pascal', 'dr.pascal', 'Paediatrics', 'Consultant Paediatrician', 'gh'],
    ['surg', 'Dr. Shirlene Roberts', 'dr.roberts', 'General Surgery', 'Consultant General Surgeon', 'gh'],
    ['ortho', 'Dr. Andre Cox', 'dr.cox', 'Orthopaedics', 'Consultant Orthopaedic Surgeon', 'gh'],
    ['cardio', 'Dr. Natalie Bartholomew', 'dr.bartholomew', 'Cardiology', 'Consultant Cardiologist', 'gh'],
    ['im', 'Dr. Ravi Ramdhanie', 'dr.ramdhanie', 'Internal Medicine', 'Consultant Physician', 'pah'],
    ['derm', 'Dr. Elena Modeste', 'dr.modeste', 'Dermatology', 'Dermatologist', 'melville'],
    ['ent', 'Dr. Curtis Bain', 'dr.bain', 'Otolaryngology (Ear, Nose and Throat)', 'ENT Surgeon', 'gh'],
    ['eye', 'Dr. Monique Lalsee', 'dr.lalsee', 'Ophthalmology', 'Consultant Ophthalmologist', 'gh'],
    ['neph', 'Dr. Sonia Edwards', 'dr.edwards', 'Nephrology', 'Consultant Nephrologist (dialysis unit)', 'gh'],
    ['rad', 'Dr. Terrence Buckmire', 'dr.buckmire', 'Radiology', 'Consultant Radiologist', 'gh'],
    ['fm', 'Dr. Jerome Hypolite', 'dr.hypolite', 'Family Medicine', 'District Medical Officer', 'prh']
  ];
  async function regenerateSamples(h) {
    const doctors = db.filter('users', u => u.role === 'clinician' && u.practiceId === h.id);
    const ids = new Set(db.filter('users', p => p.role === 'patient' && p.sample && doctors.some(d => d.id === p.primaryClinicianId)).map(p => p.id));
    for (const c of ['appointments', 'invoices', 'prescriptions', 'labs', 'threads', 'refills', 'procedures', 'nursenotes', 'referrals', 'notifications']) db.filter(c, r => ids.has(r.patientId) || ids.has(r.uid)).forEach(r => db.remove(c, r.id));
    for (const d of db.filter('documents', d => ids.has(d.ownerId))) { try { await db.delBlob(d.id); } catch {} db.remove('documents', d.id); }
    ids.forEach(id => db.remove('users', id));
    doctors.filter(d => !/radiolog/i.test(d.specialty || '')).forEach(d => { d.sampleSeeded = false; try { SAMPLE.forDoctor(d); } catch (e) { console.error('hospital sample data:', e.message); } });
    console.log('  Demo hospital: sample patients now match each doctor\'s specialty (' + ids.size + ' old sample patients replaced).');
  }
  /* v5.33 demo: wards and inpatients, government pharmacy stock, notifiable disease history for the Ministry dashboard,
     children's vaccinations, feedback, a referral letter and a Ministry of Health account. Each part runs once. */
  function extrasDemo(h, { passHash, WARDS, FEAT, F, docs, mail, person }) {
    WARDS.demo(h, key => F(key === 'mtgay' ? 'mtgay' : key));
    const ph = govPharmacy(h);
    if (ph && !db.find('stock', z => z.pharmacyId === ph.id)) {
      const soon = n => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
      [['Amlodipine', '5 mg', 2400, 500, soon(400)], ['Metformin', '500 mg', 5200, 1000, soon(300)], ['Losartan', '50 mg', 900, 400, soon(250)], ['Atorvastatin', '20 mg', 1500, 300, soon(500)],
       ['Furosemide', '40 mg', 180, 200, soon(200)], ['Bisoprolol', '5 mg', 640, 200, soon(380)], ['Salbutamol inhaler', '100 mcg', 35, 40, soon(220)], ['Beclometasone inhaler', '100 mcg', 60, 20, soon(300)],
       ['Amoxicillin', '500 mg', 0, 300, soon(150)], ['Amoxicillin suspension', '250 mg/5 mL', 24, 20, soon(40)], ['Phenoxymethylpenicillin', '500 mg', 400, 200, soon(200)], ['Paracetamol', '500 mg', 12000, 2000, soon(700)],
       ['Ibuprofen', '400 mg', 3000, 500, soon(45)], ['Sertraline', '50 mg', 300, 120, soon(330)], ['Escitalopram', '10 mg', 90, 60, soon(280)], ['Ferrous sulphate', '200 mg', 2000, 400, soon(500)],
       ['Folic acid', '400 mcg', 1500, 300, soon(600)], ['Ondansetron', '4 mg', 120, 60, soon(90)], ['Hydrocortisone cream', '1%', 25, 15, soon(180)], ['Calcium carbonate', '500 mg', 3000, 600, soon(400)],
       ['Dolutegravir/lamivudine/tenofovir', '50/300/300 mg', 270, 90, soon(260)], ['Timolol eye drops', '0.5%', 8, 10, soon(120)], ['Tranexamic acid', '500 mg', 200, 100, soon(300)], ['Insulin glargine', '100 units/mL', 30, 20, soon(30)]]
        .forEach(([name, strength, qty, reorder, expiry]) => db.insert('stock', { id: db.id('st'), pharmacyId: ph.id, name, strength, form: /inhaler|cream|drops|suspension|insulin/i.test(name) ? 'item' : 'tablets', unit: /inhaler|cream|drops|suspension|insulin/i.test(name) ? 'items' : 'tablets', qty, reorder, expiry, updatedAt: Date.now(), log: [], demo: true }));
    }
    if (!db.find('cases', c => c.demo)) {   // historical reports so the Ministry dashboard has trends to show (marked demo)
      const weights = { 'St. George': 38, 'St. Andrew': 24, 'St. David': 11, 'St. John': 8, 'St. Mark': 4, 'St. Patrick': 10, 'Carriacou': 4, 'Petite Martinique': 1 };
      const pickParish = () => { let r = Math.random() * 100; for (const [k, w] of Object.entries(weights)) { r -= w; if (r <= 0) return k; } return 'St. George'; };
      const groups = ['0-4', '5-14', '15-24', '25-44', '45-64', '65+'], N = FEAT.NOTIFIABLE;
      const plan = { dengue: w => w >= 8 ? 6 + (w - 8) * 4 : 2 + (w % 3), ili: w => 5 + (w % 4), gastro: w => 3 + (w % 3), lepto: w => w % 5 === 0 ? 1 : 0, covid: w => w < 4 ? 2 : 1, typhoid: w => w === 6 ? 1 : 0 };
      for (let wk = 0; wk < 12; wk++) for (const [key, f] of Object.entries(plan)) {
        const n = f(wk), cond = N.find(z => z.key === key);
        for (let i = 0; i < n; i++) {
          const t = Date.now() - (11 - wk) * 7 * DAY - Math.floor(Math.random() * 6 * DAY);
          db.insert('cases', { id: db.id('cs'), patientId: null, condition: key, conditionName: cond.name, code: cond.code, onset: new Date(t - 2 * DAY).toISOString().slice(0, 10), reportedAt: t, reportedBy: null,
            reporter: 'District surveillance (demo)', where: pickParish() + ' health district', parish: pickParish(), ageGroup: groups[Math.floor(Math.random() * groups.length)], sex: Math.random() < 0.5 ? 'Female' : 'Male',
            status: t < Date.now() - 21 * DAY ? 'confirmed' : 'reported', source: 'demo', demo: true });
        }
      }
    }
    /* children: vaccinations given on time, with one child overdue for MMR so the reminder can be shown */
    const kids = db.filter('users', p => p.role === 'patient' && p.sample && p.dob && FEAT.ageYears(p.dob) < 18 && !p.vaxDemo);
    kids.forEach((p, i) => {
      p.vaxDemo = true; const ageM = (Date.now() - new Date(p.dob)) / (30.44 * DAY);
      p.immunizations = (p.immunizations || []).filter(z => !/influenza|tetanus/i.test(z.name));
      FEAT.VACCINES.forEach(v => v.doses.forEach(m => { if (m <= ageM && !(i === 0 && v.key === 'mmr' && m === 18)) p.immunizations.push({ id: db.id('c'), name: v.name, date: new Date(new Date(p.dob).getTime() + m * 30.44 * DAY).toISOString().slice(0, 10), facility: 'Melville Street Health Centre' }); }));
    });
    if (!db.find('feedback', f => f.demo)) {
      const comments = ['Very kind and explained everything clearly.', 'Waited a long time at the hospital, but the doctor was good.', 'Video call worked well, saved me the trip from Sauteurs.', 'Nurse was very helpful.',
        'The X-ray was quick.', 'Could not hear the doctor at first, then it was fine.', 'Excellent care for my son.', 'Booking was easy.', '', '', ''];
      db.filter('appointments', a => a.sample && a.status === 'done' && db.get('users', a.clinicianId) && db.get('users', a.clinicianId).practiceId === h.id).slice(0, 40).forEach((a, i) => {
        const r = i % 9 === 4 ? 3 : i % 13 === 7 ? 2 : i % 3 ? 5 : 4;
        db.insert('feedback', { id: db.id('fb'), patientId: a.patientId, kind: 'visit', refId: a.id, clinicianId: a.clinicianId, practiceId: h.id, rating: r, comment: comments[i % comments.length], at: (a.completedAt || Date.now()) + 36e5, demo: true });
      });
    }
    if (!db.find('letters', l => l.demo) && docs.fm && docs.cardio) {
      const p = db.find('users', z => z.role === 'patient' && z.sample && z.primaryClinicianId === docs.fm.id);
      if (p) {
        db.insert('letters', { id: db.id('lt'), patientId: p.id, fromId: docs.fm.id, toId: docs.cardio.id, toFacilityId: docs.cardio.facilityId, urgency: 'soon', reason: 'Breathless on exertion for 3 weeks with ankle swelling. ECG at Princess Royal shows atrial fibrillation, rate 96. Please assess and advise on anticoagulation.',
          question: 'Is an echocardiogram needed before starting anticoagulation?', status: 'sent', createdAt: Date.now() - 2 * DAY, demo: true,
          snapshot: { problems: (p.conditions || []).map(c => c.name), meds: (p.meds || []).map(m => m.name + ' ' + (m.dose || '')), allergies: (p.allergies || []).map(a => a.name), vitals: '' } });
        if (!db.find('referrals', g => g.patientId === p.id && g.clinicianId === docs.cardio.id)) db.insert('referrals', { id: db.id('ref'), type: 'referral', patientId: p.id, clinicianId: docs.cardio.id, fromId: docs.fm.id, reason: 'Referral letter', active: true, createdAt: Date.now() - 2 * DAY, expiresAt: null });
      }
    }
    if (!db.userByEmail(mail('ministry'))) db.insert('users', { id: db.id('u'), role: 'ministry', name: 'Dr. Andrea Celestine', email: mail('ministry'), title: 'Epidemiologist, Ministry of Health (demo)', status: 'active', demoAccount: true, emailNotifications: false, passHash, createdAt: Date.now() - 20 * DAY });
  }

  async function upgrade({ passHash, PROC, WARDS, FEAT }) {
    const h = db.find('practices', p => p.network === 'grenada-public');
    if (!db.demo || !h) return;
    const F = n => db.find('facilities', f => f.networkId === h.id && (n === 'gh' ? f.main : n === 'pah' ? /Princess Alice/.test(f.name) : n === 'prh' ? /Princess Royal/.test(f.name) : n === 'melville' ? /Melville/.test(f.name) : n === 'mtgay' ? /Mt\. Gay/.test(f.name) : false)) || db.find('facilities', f => f.networkId === h.id && f.main);
    const admin = db.get('users', h.ownerId), mail = n => n + '@ghn.telecare.gd';
    const person = (role, o) => db.insert('users', { id: db.id('u'), role, practiceId: h.id, status: 'active', demoAccount: true, emailNotifications: false, passHash, createdAt: Date.now() - 20 * DAY, createdBy: admin && admin.id, ...o });
    let added = 0;
    ensureGovPharmacy(h);
    if (!db.userByEmail(mail('pharmacy'))) { person('pharmacist', { name: 'Natasha Alexis', email: mail('pharmacy'), title: 'Senior Pharmacist', facilityId: F('gh').id, ...pharmacistFields(h) }); added++; }
    const docs = { ed: db.userByEmail(mail('dr.baptiste')) };
    for (const [key, name, em, spec, title, at] of MORE_DOCTORS) {
      let d = db.userByEmail(mail(em));
      if (!d) { d = person('clinician', { name, email: mail(em), title, credentials: 'MBBS', specialty: spec, licenceNumber: 'GMDC-DEMO-' + (300 + added), facilityId: F(at).id }); added++;
        if (key !== 'rad') { try { SAMPLE.forDoctor(d); } catch (e) { console.error('hospital sample data:', e.message); } } }
      docs[key] = d;
    }
    db.filter('facilities', f => f.networkId === h.id && !Array.isArray(f.offers)).forEach(f => { f.offers = PROC.defaultOffers(f); });
    if (!h.charges) { h.charges = { xray: 60, us: 120, ct: 450, mri: 950, mammo: 150, ecg: 40, echo: 250, stress: 300, lab: 30, dialysis: 0, endo: 400, physio: 35 };
      h.chargesNote = 'Demo prices. Children, pensioners and exempt patients can be marked as waived at the desk.'; }
    db.filter('invoices', i => i.practiceId === h.id).forEach(i => db.remove('invoices', i.id));   // public hospital: no visit statements
    db.filter('appointments', a => a.invoiceId && !db.get('invoices', a.invoiceId)).forEach(a => { a.invoiceId = null; });
    /* v5.32: sample patients match each doctor's specialty. Older demo data is replaced once (sample records only). */
    if (h.sampleVersion !== 2) { await regenerateSamples(h); h.sampleVersion = 2; }
    PROC.demoBookings(h, docs);
    PROC.applyCharges(h);
    /* demo: one patient with HIV, so the restricted-record rule can be shown */
    const im = docs.im && db.find('users', p => p.role === 'patient' && p.primaryClinicianId === docs.im.id);
    if (im && !db.find('users', p => p.demoRestricted)) {
      im.demoRestricted = true;
      im.conditions = (im.conditions || []).concat({ id: db.id('c'), name: 'HIV infection, on treatment', code: 'B20', since: '2019' });
      im.meds = (im.meds || []).concat({ id: db.id('c'), name: 'Dolutegravir/lamivudine/tenofovir 50/300/300 mg', dose: '1 tablet', freq: 'Once daily', status: 'active' });
    }
    try { if (await PROC.demoScans(h, docs)) console.log('  Demo scan images added to 5 completed tests.'); } catch (e) { console.error('demo scans:', e.message); }
    PROC.applyCharges(h);
    if (WARDS && FEAT) extrasDemo(h, { passHash, WARDS, FEAT, F, docs, mail, person });
    db.save();
    if (added) console.log('  Demo hospital network: added ' + added + ' accounts (specialists and the government pharmacy).');
  }

  return { roles: HOSP_ROLES, summary, notesFor, seed, upgrade, hospitalOf, ROLE_LABEL, recordError };
};
module.exports.HOSP_ROLES = HOSP_ROLES;
module.exports.NETWORK = NETWORK;
