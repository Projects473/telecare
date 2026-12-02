/**
 * Telecare Grenada: tests, scans and procedures at hospital facilities.
 *
 * X-ray, ultrasound, CT, MRI, mammogram, ECG, echocardiogram, stress test, blood tests, dialysis, endoscopy and
 * physiotherapy. A doctor orders one (or a hospital's admissions staff book one from an outside referral). The
 * patient, or the hospital's admissions staff, choose a time from the facility's free slots. Nurses and doctors
 * at the hospital run the day's list; a doctor writes the report for scans, heart tests and procedures, and the
 * ordering doctor and the patient are told when it is ready. Dialysis and physiotherapy can be booked as a series.
 *
 * Who can see an order: the patient; doctors who can open the patient's chart; and the doctors, nurses and
 * admissions staff of the hospital that runs the facility. Hospital administrators and IT staff see none.
 */
'use strict';

const SERVICES = [
  { code: 'xray', name: 'X-ray', cat: 'Imaging', minutes: 15, cap: 2, prep: 'No special preparation. Leave jewellery at home and wear clothes without metal near the area being imaged.' },
  { code: 'us', name: 'Ultrasound scan', cat: 'Imaging', minutes: 30, cap: 1, prep: 'Follow your doctor\'s instructions. For an abdominal scan you are usually asked not to eat for 6 hours; for a pelvic scan, to arrive with a full bladder.' },
  { code: 'ct', name: 'CT scan', cat: 'Imaging', minutes: 30, cap: 1, prep: 'You may be asked not to eat for 4 hours. Tell staff if you have kidney problems, diabetes, or an allergy to contrast dye, or if you could be pregnant.' },
  { code: 'mri', name: 'MRI scan', cat: 'Imaging', minutes: 60, cap: 1, prep: 'Tell staff about any pacemaker, implant, metal fragments or recent surgery. Leave jewellery and cards with a magnetic strip at home.' },
  { code: 'mammo', name: 'Mammogram', cat: 'Imaging', minutes: 20, cap: 1, prep: 'Do not use deodorant, powder or lotion under the arms or on the breasts that day.' },
  { code: 'ecg', name: 'ECG (heart tracing)', cat: 'Heart', minutes: 15, cap: 2, prep: 'No special preparation.' },
  { code: 'echo', name: 'Echocardiogram', cat: 'Heart', minutes: 45, cap: 1, prep: 'No special preparation. Take your usual medicines.' },
  { code: 'stress', name: 'Exercise stress test', cat: 'Heart', minutes: 60, cap: 1, prep: 'Wear comfortable shoes and clothes. Ask your doctor which medicines to take that day.' },
  { code: 'lab', name: 'Blood tests (sample collection)', cat: 'Laboratory', minutes: 10, cap: 4, prep: 'Only fast if your doctor asked for fasting tests (usually 8 to 10 hours, water is fine).' },
  { code: 'dialysis', name: 'Haemodialysis session', cat: 'Treatment', minutes: 240, cap: 4, series: true, shifts: [7, 12], prep: 'Bring your dialysis record and list of medicines. Eat a light meal before you come.' },
  { code: 'endo', name: 'Endoscopy or colonoscopy', cat: 'Procedures', minutes: 45, cap: 1, prep: 'Your doctor gives you fasting and bowel preparation instructions. You need someone to take you home afterwards.' },
  { code: 'physio', name: 'Physiotherapy session', cat: 'Therapy', minutes: 45, cap: 2, series: true, prep: 'Wear loose, comfortable clothing.' }
];
const SVC = Object.fromEntries(SERVICES.map(s => [s.code, s]));
const REPORTED = ['Imaging', 'Heart', 'Procedures'];   // a doctor writes the report for these
const GRENADA_UTC_OFFSET_H = 4;                         // Grenada is UTC-4 all year (no daylight saving)

module.exports = function procedures(x) {
  const { app, db, auth, only, audit, str, tell, ping, canAccess, canTreat, nameOf, activeUser, DAY, isRestricted, isAttending } = x;
  /* the hospital's price for a test (EC$); 0 means no charge */
  const chargeFor = (f, code) => { const h = f && db.get('practices', f.networkId); return h && h.charges ? Number(h.charges[code]) || 0 : 0; };
  const money = n => 'EC$' + Number(n || 0).toFixed(2);

  const fac = id => id ? db.get('facilities', id) : null;
  const hospitalIdOf = u => { const p = u && u.practiceId && db.get('practices', u.practiceId); return p && p.kind === 'hospital' ? p.id : null; };
  const offers = (f, code) => f && f.linked !== false && f.kind !== 'partner' && (f.offers || []).includes(code);
  const hospitalStaffIds = (hid, roles) => db.filter('users', u => u.practiceId === hid && roles.includes(u.role) && activeUser(u)).map(u => u.id);

  /* local Grenada clock: day 'YYYY-MM-DD', hour, minute -> timestamp */
  const at = (day, h, m = 0) => { const [y, mo, d] = day.split('-').map(Number); return Date.UTC(y, mo - 1, d, h + GRENADA_UTC_OFFSET_H, m); };
  const dayOf = t => new Date(t - GRENADA_UTC_OFFSET_H * 36e5).toISOString().slice(0, 10);
  const weekday = day => new Date(day + 'T12:00:00Z').getUTCDay();
  function slotTimes(svc, day) {
    if ([0, 6].includes(weekday(day))) return [];
    if (svc.shifts) return svc.shifts.map(h => at(day, h));
    const step = Math.max(30, Math.ceil(svc.minutes / 30) * 30), out = [];
    for (let m = 8 * 60; m + svc.minutes <= 16 * 60; m += step) out.push(at(day, Math.floor(m / 60), m % 60));
    return out;
  }
  const busy = (fid, code, t, skipId) => db.filter('procedures', p => p.facilityId === fid && p.service === code && p.start === t && ['scheduled', 'arrived'].includes(p.status) && p.id !== skipId).length;
  function freeSlots(code, fid, day, skipId) {
    const svc = SVC[code]; if (!svc) return [];
    return slotTimes(svc, day).filter(t => t > Date.now() + 30 * 6e4).map(t => ({ start: t, left: svc.cap - busy(fid, code, t, skipId) })).filter(s => s.left > 0);
  }

  /* who may do what */
  function canSee(u, p) {
    if (!u || !p) return false;
    const pt = db.get('users', p.patientId);
    if (u.role === 'patient') return p.patientId === u.id;
    if (['clinician', 'nurse', 'admin'].includes(u.role) && hospitalIdOf(u) && hospitalIdOf(u) === p.hospitalId) return true;
    if (u.role === 'clinician') return p.orderedBy === u.id || canAccess(u, pt);
    return false;
  }
  const hospitalWorker = (u, p, roles) => roles.includes(u.role) && hospitalIdOf(u) && hospitalIdOf(u) === p.hospitalId;
  function view(p, u) {
    const s = SVC[p.service] || { name: p.service, cat: '' }, f = fac(p.facilityId) || {}, pt = db.get('users', p.patientId) || {};
    const forPatient = u && u.role === 'patient';
    /* restricted records (e.g. HIV): only the patient and their own doctors see why a test was done and what it found */
    const hidden = isRestricted(pt) && !(u && (forPatient || p.orderedBy === u.id || isAttending(u, pt)));
    const desk = (u && u.role === 'admin') || hidden;   // admissions staff book; they do not see results
    return { restricted: hidden, id: p.id, orderId: p.orderId, service: p.service, name: s.name, cat: s.cat, minutes: s.minutes, prep: s.prep, series: !!s.series, needsReport: REPORTED.includes(s.cat),
      facilityId: p.facilityId, facility: f.name || '', facilityLocation: f.location || '', patientId: p.patientId, patientName: pt.name, mrn: pt.mrn || '',
      orderedBy: p.orderedBy, orderedByName: p.orderedBy ? nameOf(p.orderedBy) : '', referredBy: p.referredBy || '', indication: hidden ? '' : (p.indication || ''), priority: p.priority || 'routine',
      charge: p.charge || 0, payment: p.payment || 'none', paidAt: p.paidAt || null, receipt: p.receipt || '', waivedReason: p.waivedReason || '',
      status: p.status, start: p.start || null, sessionNo: p.sessionNo || null, sessions: p.sessions || null, createdAt: p.createdAt,
      report: desk ? '' : (p.report || ''), reportedByName: p.reportedBy ? nameOf(p.reportedBy) : '', reportedAt: p.reportedAt || null, sessionNotes: forPatient || desk ? '' : (p.sessionNotes || ''),
      completedAt: p.completedAt || null, cancelReason: p.cancelReason || '',
      images: desk ? [] : (p.images || []).map(id => { const d = db.get('documents', id); return d && !d.deleted ? { id, url: '/api/documents/' + id + '/file', filename: d.filename, mime: d.mime, demo: !!d.demoScan } : null; }).filter(Boolean) };
  }
  function load(req, res) {
    const p = db.get('procedures', req.params.id);
    if (!p || !canSee(req.user, p)) { if (p) audit(req.user, 'Access denied', 'procedure ' + req.params.id, { flag: 'denied' }); res.status(404).json({ error: 'Not found' }); return null; }
    return p;
  }
  const notifyHospital = (p, title, roles = ['admin']) => hospitalStaffIds(p.hospitalId, roles).forEach(id => tell(id, { title, link: 'procedures', mail: false }));
  const when = t => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Grenada' });

  /* ---------------- catalogue and free times ---------------- */
  app.get('/api/procedures/catalog', auth, (req, res) => {
    res.json({ services: SERVICES.map(s => ({ code: s.code, name: s.name, cat: s.cat, minutes: s.minutes, prep: s.prep, series: !!s.series })),
      facilities: db.filter('facilities', f => f.linked !== false && f.kind !== 'partner' && (f.offers || []).length).map(f => ({ id: f.id, name: f.name, kind: f.kind, parish: f.parish || '', offers: f.offers, charges: Object.fromEntries((f.offers || []).map(c => [c, chargeFor(f, c)])) })) });
  });
  app.get('/api/procedures/slots', auth, (req, res) => {
    const f = fac(req.query.facilityId), code = req.query.service, day = /^\d{4}-\d{2}-\d{2}$/.test(req.query.day || '') ? req.query.day : dayOf(Date.now());
    if (!offers(f, code)) return res.json({ slots: [], day });
    res.json({ day, slots: freeSlots(code, f.id, day, req.query.skip) });
  });

  /* ---------------- lists ---------------- */
  app.get('/api/procedures', auth, (req, res) => {
    const u = req.user;
    if (['hospadmin', 'itstaff', 'owner'].includes(u.role)) return res.status(403).json({ error: 'You do not have access to this' });
    let list;
    if (req.query.patientId) {
      const pt = db.get('users', req.query.patientId);
      const ok = pt && pt.role === 'patient' && (u.role === 'patient' ? pt.id === u.id : canAccess(u, pt) || (hospitalIdOf(u) && db.find('procedures', p => p.patientId === pt.id && p.hospitalId === hospitalIdOf(u))));
      if (!ok) return res.status(404).json({ error: 'Patient not found' });
      list = db.filter('procedures', p => p.patientId === pt.id && canSee(u, p));
    } else if (u.role === 'patient') list = db.filter('procedures', p => p.patientId === u.id);
    else {
      const hid = hospitalIdOf(u);
      list = db.filter('procedures', p => (hid && p.hospitalId === hid) || p.orderedBy === u.id);
    }
    res.json({ procedures: list.sort((a, b) => (a.start || a.createdAt) - (b.start || b.createdAt)).map(p => view(p, u)), hospital: !!hospitalIdOf(u) });
  });

  /* ---------------- order (doctor) or book from an outside referral (hospital admissions) ---------------- */
  app.post('/api/procedures', auth, only('clinician', 'admin'), (req, res) => {
    const u = req.user, b = req.body || {}, pt = db.get('users', b.patientId), svc = SVC[b.service], f = fac(b.facilityId);
    if (!pt || pt.role !== 'patient' || !canAccess(u, pt)) return res.status(404).json({ error: 'Patient not found' });
    if (!svc) return res.status(400).json({ error: 'Choose a test or procedure' });
    if (!offers(f, svc.code)) return res.status(400).json({ error: 'Choose a facility that offers ' + svc.name.toLowerCase() });
    if (u.role === 'clinician' && !canTreat(u, pt)) return res.status(403).json({ error: 'You have read-only access to this patient' });
    if (u.role === 'admin' && hospitalIdOf(u) !== f.networkId) return res.status(400).json({ error: 'Choose one of your hospital\'s facilities' });
    const indication = str(b.indication, 600);
    if (!indication) return res.status(400).json({ error: u.role === 'admin' ? 'Enter the reason on the referral' : 'Enter the clinical reason (what you are looking for)' });
    const referredBy = u.role === 'admin' ? str(b.referredBy, 120) : '';
    if (u.role === 'admin' && !referredBy) return res.status(400).json({ error: 'Enter the referring doctor' });
    const sessions = svc.series ? Math.min(Math.max(parseInt(b.sessions, 10) || 1, 1), 36) : 1;
    const p = db.insert('procedures', { id: db.id('px'), orderId: db.id('pxo'), patientId: pt.id, service: svc.code, facilityId: f.id, hospitalId: f.networkId,
      orderedBy: u.role === 'clinician' ? u.id : null, referredBy, indication, priority: b.priority === 'urgent' ? 'urgent' : 'routine', sessions, sessionNo: svc.series ? 1 : null,
      status: 'requested', start: null, createdAt: Date.now(), createdBy: u.id, charge: chargeFor(f, svc.code), payment: chargeFor(f, svc.code) > 0 ? 'unpaid' : 'none' });
    audit(u, u.role === 'clinician' ? 'Ordered ' + svc.name : 'Booked ' + svc.name + ' from a referral', pt.name + ' at ' + f.name, { patientId: pt.id });
    let start = Number(b.start);
    if (start) { const r = schedule(p, start, u, { repeat: b.repeat }); if (r.error) { db.remove('procedures', p.id); return res.status(400).json(r); } }
    else {
      tell(pt.id, { title: svc.name + ' requested at ' + f.name, body: 'Choose a time under Tests & scans.', link: 'procedures', mail: { subject: 'A test has been requested for you', lines: ['Your doctor requested a test at ' + f.name + '.', 'Sign in to choose a time that suits you.'] } });
      notifyHospital(p, (p.priority === 'urgent' ? 'Urgent: ' : '') + svc.name + ' request for ' + pt.name);
    }
    ping(pt.id);
    res.json({ procedure: view(p, u) });
  });

  function schedule(p, start, u, { repeat } = {}) {
    const svc = SVC[p.service], f = fac(p.facilityId);
    if (!slotTimes(svc, dayOf(start)).includes(start) || start < Date.now()) return { error: 'Choose one of the free times' };
    if (busy(p.facilityId, p.service, start, p.id) >= svc.cap) return { error: 'That time was just taken. Choose another.' };
    const wasScheduled = p.status === 'scheduled';
    Object.assign(p, { status: 'scheduled', start, bookedBy: u.id, bookedAt: Date.now() }); db.save();
    let extra = 0;
    /* a series (dialysis, physiotherapy): the same time on the chosen weekdays until the number of sessions is reached */
    if (svc.series && !wasScheduled && (p.sessions || 1) > 1 && repeat && Array.isArray(repeat.days) && repeat.days.length) {
      const days = repeat.days.map(Number).filter(d => d >= 1 && d <= 5), base = new Date(start - GRENADA_UTC_OFFSET_H * 36e5);
      const hh = base.getUTCHours(), mm = base.getUTCMinutes();
      let t = start, n = 1;
      for (let i = 1; i < 120 && n < p.sessions; i++) {
        const day = dayOf(start + i * DAY); if (!days.includes(weekday(day))) continue;
        t = at(day, hh, mm);
        if (busy(p.facilityId, p.service, t) >= svc.cap) continue;
        n++; extra++;
        db.insert('procedures', { ...p, id: db.id('px'), start: t, sessionNo: n, report: '', sessionNotes: '', createdAt: Date.now() });
      }
    }
    const pt = db.get('users', p.patientId);
    audit(u, (wasScheduled ? 'Rescheduled ' : 'Scheduled ') + svc.name, pt.name + ', ' + when(start) + (extra ? ' (+' + extra + ' more sessions)' : ''), { patientId: pt.id });
    tell(pt.id, { title: svc.name + ' ' + (wasScheduled ? 'moved to ' : 'booked for ') + when(start), body: f.name + (extra ? '. ' + (extra + 1) + ' sessions booked.' : ''), link: 'procedures',
      mail: { subject: 'Your ' + svc.name.toLowerCase() + ' is booked', lines: ['Your ' + svc.name.toLowerCase() + ' is booked for ' + when(start) + ' at ' + f.name + '.', 'Sign in to see how to prepare.'] } });
    if (u.role === 'patient') notifyHospital(p, pt.name + ' booked ' + svc.name + ', ' + when(start));
    return { ok: true, extra };
  }
  app.post('/api/procedures/:id/schedule', auth, only('patient', 'admin', 'nurse'), (req, res) => {
    const p = load(req, res); if (!p) return;
    const u = req.user;
    if (u.role !== 'patient' && !hospitalWorker(u, p, ['admin', 'nurse'])) return res.status(403).json({ error: 'Only the hospital\'s admissions staff can book this' });
    if (!['requested', 'scheduled'].includes(p.status)) return res.status(400).json({ error: 'This can no longer be booked' });
    const r = schedule(p, Number((req.body || {}).start), u, { repeat: (req.body || {}).repeat });
    if (r.error) return res.status(400).json(r);
    ping(p.patientId); res.json({ procedure: view(p, u), extra: r.extra });
  });

  /* ---------------- on the day: arrived, done (with report), cancelled ---------------- */
  app.post('/api/procedures/:id/status', auth, only('patient', 'clinician', 'nurse', 'admin'), (req, res) => {
    const p = load(req, res); if (!p) return;
    const u = req.user, b = req.body || {}, svc = SVC[p.service], pt = db.get('users', p.patientId);
    if (b.status === 'cancelled') {
      const may = (u.role === 'patient' && p.patientId === u.id) || p.orderedBy === u.id || hospitalWorker(u, p, ['admin', 'nurse', 'clinician']);
      if (!may || ['done', 'cancelled'].includes(p.status)) return res.status(400).json({ error: 'This cannot be cancelled' });
      Object.assign(p, { status: 'cancelled', cancelledAt: Date.now(), cancelledBy: u.id, cancelReason: str(b.reason, 300) }); db.save();
      audit(u, 'Cancelled ' + svc.name, pt.name, { patientId: pt.id });
      if (u.role === 'patient') notifyHospital(p, pt.name + ' cancelled ' + svc.name);
      else tell(pt.id, { title: 'Your ' + svc.name.toLowerCase() + ' was cancelled', body: p.cancelReason, link: 'procedures', mail: { subject: 'A booking was cancelled', lines: ['A test or procedure booking was cancelled.', 'Sign in for details.'] } });
      if (p.orderedBy && p.orderedBy !== u.id) tell(p.orderedBy, { title: svc.name + ' cancelled for ' + pt.name, link: 'procedures', mail: false, toast: false });
      ping(pt.id); return res.json({ procedure: view(p, u) });
    }
    if (!hospitalWorker(u, p, ['clinician', 'nurse', 'admin'])) return res.status(403).json({ error: 'Only staff at ' + ((fac(p.facilityId) || {}).name || 'the hospital') + ' can do this' });
    if (b.status === 'arrived') {
      if (p.status !== 'scheduled') return res.status(400).json({ error: 'This is not waiting for arrival' });
      Object.assign(p, { status: 'arrived', arrivedAt: Date.now() }); db.save();
      audit(u, 'Patient arrived for ' + svc.name, pt.name, { patientId: pt.id });
      hospitalStaffIds(p.hospitalId, ['nurse', 'clinician']).forEach(id => ping(id));
      return res.json({ procedure: view(p, u) });
    }
    if (b.status === 'done') {
      if (!['scheduled', 'arrived'].includes(p.status)) return res.status(400).json({ error: 'This is not in progress' });
      if (u.role === 'admin') return res.status(403).json({ error: 'A nurse or doctor completes this' });
      const report = str(b.report, 4000), notes = str(b.notes, 2000);
      if (REPORTED.includes(svc.cat) && u.role !== 'clinician') return res.status(403).json({ error: 'A doctor writes the report for this' });
      if (REPORTED.includes(svc.cat) && !report) return res.status(400).json({ error: 'Write the report' });
      Object.assign(p, { status: 'done', completedAt: Date.now(), completedBy: u.id, report, reportedBy: report ? u.id : null, reportedAt: report ? Date.now() : null, sessionNotes: notes }); db.save();
      audit(u, report ? 'Reported ' + svc.name : 'Completed ' + svc.name, pt.name, { patientId: pt.id });
      if (p.orderedBy && p.orderedBy !== u.id) tell(p.orderedBy, { title: (report ? svc.name + ' report ready: ' : svc.name + ' done: ') + pt.name, link: 'procedures', mail: { subject: 'A report is ready', lines: ['A test you ordered has been completed.', 'Sign in to read it.'] } });
      tell(pt.id, { title: report ? 'Your ' + svc.name.toLowerCase() + ' report is ready' : 'Your ' + svc.name.toLowerCase() + ' is complete', body: report ? 'Your doctor will go through it with you.' : '', link: 'procedures', mail: { subject: report ? 'Your report is ready' : 'Your visit is complete', lines: ['There is an update about your test or procedure.', 'Sign in to see it.'] } });
      ping(pt.id); return res.json({ procedure: view(p, u) });
    }
    res.status(400).json({ error: 'Unknown status' });
  });

  /* payment at the hospital desk (admissions): paid with a receipt number, or waived with a reason */
  app.post('/api/procedures/:id/payment', auth, only('admin'), (req, res) => {
    const p = load(req, res); if (!p) return;
    if (!hospitalWorker(req.user, p, ['admin'])) return res.status(403).json({ error: 'Only this hospital\'s admissions staff take payments' });
    if (!(p.charge > 0)) return res.status(400).json({ error: 'There is no charge for this' });
    const b = req.body || {}, pt = db.get('users', p.patientId), svc = SVC[p.service];
    if (b.status === 'paid') { const receipt = str(b.receipt, 40); if (!receipt) return res.status(400).json({ error: 'Enter the receipt number' });
      Object.assign(p, { payment: 'paid', paidAt: Date.now(), paidBy: req.user.id, receipt, payMethod: ['Cash', 'Card', 'Cheque', 'Other'].includes(b.method) ? b.method : 'Cash', waivedReason: '' }); }
    else if (b.status === 'waived') { const why = str(b.reason, 200); if (!why) return res.status(400).json({ error: 'Enter why the charge is waived' });
      Object.assign(p, { payment: 'waived', paidAt: Date.now(), paidBy: req.user.id, waivedReason: why, receipt: '' }); }
    else if (b.status === 'unpaid') Object.assign(p, { payment: 'unpaid', paidAt: null, receipt: '', waivedReason: '' });
    else return res.status(400).json({ error: 'Choose paid or waived' });
    db.save();
    audit(req.user, p.payment === 'paid' ? 'Took payment for ' + svc.name : p.payment === 'waived' ? 'Waived charge for ' + svc.name : 'Reopened charge for ' + svc.name, pt.name + ', ' + money(p.charge) + (p.receipt ? ', receipt ' + p.receipt : ''), { patientId: pt.id });
    ping(pt.id); res.json({ procedure: view(p, req.user) });
  });
  /* demo: prices on the demo bookings */
  function applyCharges(h) {
    db.filter('procedures', p => p.hospitalId === h.id && p.charge == null).forEach(p => {
      p.charge = chargeFor(fac(p.facilityId), p.service); p.payment = p.charge > 0 ? (p.status === 'done' ? 'paid' : 'unpaid') : 'none';
      if (p.payment === 'paid') { p.paidAt = p.start || Date.now(); p.receipt = 'GH-' + (40000 + Math.floor(Math.random() * 9999)); p.payMethod = 'Cash'; }
    });
    db.save();
  }

  /* for the patient file and its PDF */
  function forFile(pt, isPatient) {
    return db.filter('procedures', p => p.patientId === pt.id && p.status !== 'cancelled').sort((a, b) => (b.start || b.createdAt) - (a.start || a.createdAt)).map(p => view(p, isPatient ? { role: 'patient' } : null));
  }

  /* demo: default services at the demo network's facilities, and a few bookings */
  const DEFAULT_OFFERS = {
    hospitalMain: SERVICES.map(s => s.code),
    hospital: ['xray', 'us', 'ecg', 'lab', 'physio'],
    small: ['xray', 'ecg', 'lab'],
    psychiatric: ['lab', 'ecg'],
    health_centre: ['lab', 'ecg'],
    medical_station: []
  };
  function defaultOffers(f) {
    if (f.kind === 'hospital') return f.main ? DEFAULT_OFFERS.hospitalMain : /psychiatric/i.test(f.name) ? DEFAULT_OFFERS.psychiatric : /carriacou/i.test(f.location || '') ? DEFAULT_OFFERS.small : DEFAULT_OFFERS.hospital;
    return DEFAULT_OFFERS[f.kind] || [];
  }
  function demoBookings(h, docs) {
    if (db.find('procedures', p => p.hospitalId === h.id && p.demo)) return;
    const main = db.find('facilities', f => f.networkId === h.id && f.main); if (!main) return;
    const ptOf = d => d && db.find('users', p => p.role === 'patient' && p.primaryClinicianId === d.id);
    const nextDay = n => { let d = Date.now(), k = 0; while (k < n) { d += DAY; if (![0, 6].includes(weekday(dayOf(d)))) k++; } return dayOf(d); };
    const today = dayOf(Date.now()), base = { facilityId: main.id, hospitalId: h.id, createdAt: Date.now() - 2 * DAY, priority: 'routine', createdBy: (docs.ed || {}).id };
    const add = o => db.insert('procedures', { id: db.id('px'), orderId: db.id('pxo'), sessionNo: null, sessions: 1, demo: true, ...base, ...o });
    const ed = ptOf(docs.ed), card = ptOf(docs.cardio), ob = ptOf(docs.ob), neph = ptOf(docs.neph), ortho = ptOf(docs.ortho);
    if (ed) add({ patientId: ed.id, service: 'xray', orderedBy: docs.ed.id, indication: 'Deep cut to the hand from a cutlass. Exclude a foreign body or fracture.', priority: 'urgent', status: 'requested', start: null });
    if (card) add({ patientId: card.id, service: 'echo', orderedBy: docs.cardio.id, indication: 'Breathless on exertion. Assess heart function.', status: 'scheduled', start: at(nextDay(2), 10) });
    if (ob) add({ patientId: ob.id, service: 'us', orderedBy: docs.ob.id, indication: 'Repeat scan: the placenta was low-lying on the first scan.', status: 'scheduled', start: at(nextDay(1), 9) });
    if (ortho) add({ patientId: ortho.id, service: 'mri', orderedBy: docs.ortho.id, indication: 'Knee locking after a twisting injury. Possible meniscal tear.', status: 'done', start: Date.now() - 6 * DAY, completedAt: Date.now() - 6 * DAY,
      report: 'Demo report. Tear of the posterior horn of the medial meniscus. No fracture. Small joint effusion.', reportedBy: (docs.rad || docs.ortho).id, reportedAt: Date.now() - 6 * DAY });
    if (neph) {
      const order = db.id('pxo');
      [0, 1, 2, 3, 4, 5].forEach(i => { const day = i === 0 && ![0, 6].includes(weekday(today)) ? today : nextDay(i);
        add({ orderId: order, patientId: neph.id, service: 'dialysis', orderedBy: docs.neph.id, indication: 'End-stage kidney disease. Haemodialysis three times a week.', sessions: 6, sessionNo: i + 1, status: 'scheduled', start: at(day, i % 2 ? 12 : 7) }); });
    }
    db.save();
  }

  /* demo: synthetic scan images (clearly marked DEMO, drawn by the build, not real patients) on completed tests */
  async function demoScans(h, docs) {
    if (db.find('documents', d => d.demoScan)) return 0;
    const fs = require('fs'), path = require('path');
    const pts = d => d ? db.filter('users', p => p.role === 'patient' && p.primaryClinicianId === d.id) : [];
    const main = db.find('facilities', f => f.networkId === h.id && f.main); if (!main) return 0;
    const rad = docs.rad || docs.ed;
    const attach = async (pt, file, label, by, at) => {
      const buf = fs.readFileSync(path.join(__dirname, 'demo-scans', file));
      const d = { id: db.id('doc'), ownerId: pt.id, kind: 'patient', category: 'Scan image', filename: label + ' (demo).jpg', mime: 'image/jpeg', size: buf.length, uploadedAt: at, uploadedBy: by.id, demoScan: true };
      await db.putBlob(d.id, buf); db.insert('documents', d); return d.id;
    };
    const done = async (pt, service, orderedBy, daysAgo, indication, report, scans) => {
      if (!pt || !orderedBy) return;
      const t = Date.now() - daysAgo * DAY, images = [];
      for (const [file, label] of scans) images.push(await attach(pt, file, label, service === 'ecg' ? orderedBy : rad, t));
      db.insert('procedures', { id: db.id('px'), orderId: db.id('pxo'), demo: true, patientId: pt.id, service, facilityId: main.id, hospitalId: h.id, orderedBy: orderedBy.id, referredBy: '', indication, priority: 'routine',
        sessions: 1, sessionNo: null, status: 'done', start: t, completedAt: t + 36e5, completedBy: (service === 'ecg' ? orderedBy : rad).id, report, reportedBy: (service === 'ecg' ? orderedBy : rad).id, reportedAt: t + 36e5,
        images, createdAt: t - 2 * DAY, createdBy: orderedBy.id });
    };
    const ed = pts(docs.ed), card = pts(docs.cardio), ob = pts(docs.ob);
    await done(card[0], 'xray', docs.cardio, 3, 'Breathless with swollen ankles. Check for fluid on the lungs.', 'Demo report. Heart mildly enlarged. Small fluid collections at both lung bases, in keeping with heart failure.', [['chest-xray.jpg', 'Chest X-ray PA']]);
    await done(ed[2], 'xray', docs.ed, 1, 'Fell on outstretched hand. Tender over the distal radius.', 'Demo report. Undisplaced fracture of the distal radius. No dislocation. Suggest a cast and fracture clinic follow-up.', [['wrist-xray.jpg', 'Left wrist X-ray']]);
    await done(card[1], 'ecg', docs.cardio, 5, 'Palpitations.', 'Demo report. Sinus rhythm, rate 70. Normal axis and intervals. No acute ST changes.', [['ecg.jpg', 'ECG rhythm strip']]);
    await done(ob[0], 'us', docs.ob, 7, 'Early pregnancy. Confirm dates.', 'Demo report. Single live intrauterine pregnancy. Crown-rump length 5.4 cm, about 12 weeks. Heartbeat seen. Placenta low-lying; repeat scan advised.', [['obstetric-ultrasound.jpg', 'Obstetric ultrasound']]);
    const mri = db.find('procedures', p => p.hospitalId === h.id && p.service === 'mri' && p.status === 'done');
    if (mri) { const pt = db.get('users', mri.patientId); mri.images = [await attach(pt, 'knee-mri.jpg', 'Right knee MRI', rad, mri.completedAt || Date.now())]; }
    db.save();
    return 5;
  }

  return { SERVICES, forFile, defaultOffers, demoBookings, demoScans, applyCharges };
};
module.exports.SERVICES = SERVICES;
