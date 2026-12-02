/**
 * Telecare Grenada: hospital wards, beds and admissions (v5.33).
 *
 * Admissions staff, nurses and doctors admit a patient to a bed; nurses and doctors transfer them and write
 * handover notes; a doctor discharges them with a summary. The hospital administrator sees bed numbers only.
 */
'use strict';

const DEMO_WARDS = [
  ['gh', 'Male Medical Ward', 20], ['gh', 'Female Medical Ward', 20], ['gh', 'Surgical Ward', 16], ['gh', 'Maternity Ward', 12], ['gh', 'Paediatric Ward', 12], ['gh', 'Intensive Care Unit', 6],
  ['pah', 'General Ward', 16], ['prh', 'General Ward', 10], ['mtgay', 'Acute Ward', 15]
];

module.exports = function wards(x) {
  const { app, db, auth, only, audit, str, tell, ping, canAccess, nameOf, activeUser, DAY, hospitalPatient, isRestricted } = x;
  const hospitalIdOf = u => { const p = u && u.practiceId && db.get('practices', u.practiceId); return p && p.kind === 'hospital' ? p.id : null; };
  const H = (...roles) => [auth, only(...roles), (req, res, next) => { const h = hospitalIdOf(req.user); if (!h) return res.status(403).json({ error: 'Wards are for hospital staff' }); req.hid = h; next(); }];
  const wardsOf = hid => db.filter('wards', w => w.hospitalId === hid);
  const admissionIn = (wardId, bedId) => db.find('admissions', a => a.status === 'admitted' && a.wardId === wardId && a.bedId === bedId);
  const facName = id => (db.get('facilities', id) || {}).name || '';

  app.get('/api/wards', ...H('clinician', 'nurse', 'admin', 'hospadmin'), (req, res) => {
    const u = req.user, names = u.role !== 'hospadmin', clinical = ['clinician', 'nurse'].includes(u.role);
    res.json({ wards: wardsOf(req.hid).map(w => ({ id: w.id, name: w.name, facility: facName(w.facilityId), facilityId: w.facilityId,
      beds: w.beds.map(b => { const a = admissionIn(w.id, b.id); if (!a) return { id: b.id, label: b.label, free: true };
        if (!names) return { id: b.id, label: b.label, free: false };
        const p = db.get('users', a.patientId) || {}, hidden = isRestricted(p) && !canAccess(u, p);
        return { id: b.id, label: b.label, free: false, admissionId: a.id, patientId: p.id, patientName: p.name, mrn: p.mrn || '', sex: p.sex || '', dob: p.dob || '', since: a.admittedAt,
          attending: nameOf(a.attendingId), reason: clinical && !hidden ? a.reason : '', restricted: hidden }; }) })),
      doctors: names ? db.filter('users', d => d.role === 'clinician' && d.practiceId === req.hid && activeUser(d)).map(d => ({ id: d.id, name: d.name, specialty: d.specialty })) : [] });
  });
  const bedFree = (w, bedId) => w && w.beds.some(b => b.id === bedId) && !admissionIn(w.id, bedId);
  app.post('/api/admissions', ...H('clinician', 'nurse', 'admin'), (req, res) => {
    const b = req.body || {}, u = req.user, p = db.get('users', b.patientId), w = db.get('wards', b.wardId);
    if (!p || p.role !== 'patient' || !(canAccess(u, p) || hospitalPatient(u, p))) return res.status(404).json({ error: 'Patient not found' });
    if (!w || w.hospitalId !== req.hid) return res.status(400).json({ error: 'Choose a ward' });
    if (!bedFree(w, b.bedId)) return res.status(409).json({ error: 'That bed is not free' });
    if (db.find('admissions', a => a.patientId === p.id && a.status === 'admitted')) return res.status(409).json({ error: p.name + ' is already admitted' });
    const doc = db.get('users', b.attendingId); if (!doc || doc.role !== 'clinician' || doc.practiceId !== req.hid) return res.status(400).json({ error: 'Choose the attending doctor' });
    const a = db.insert('admissions', { id: db.id('adm'), patientId: p.id, hospitalId: req.hid, wardId: w.id, bedId: b.bedId, bedLabel: (w.beds.find(z => z.id === b.bedId) || {}).label, attendingId: doc.id,
      reason: str(b.reason, 400), admittedAt: Date.now(), admittedBy: u.id, status: 'admitted', transfers: [] });
    if (!db.find('referrals', g => g.patientId === p.id && g.clinicianId === doc.id && g.active) && p.primaryClinicianId !== doc.id)
      db.insert('referrals', { id: db.id('ref'), type: 'referral', patientId: p.id, clinicianId: doc.id, fromId: u.id, reason: 'Inpatient admission', active: true, createdAt: Date.now(), expiresAt: null });
    audit(u, 'Admitted patient', p.name + ' to ' + w.name + ', bed ' + a.bedLabel, { patientId: p.id });
    tell(doc.id, { title: 'New admission: ' + p.name, body: w.name + ', bed ' + a.bedLabel, link: 'wards', mail: false });
    ping(db.filter('users', z => z.practiceId === req.hid && ['nurse', 'clinician', 'admin'].includes(z.role)).map(z => z.id));
    res.json({ admission: a });
  });
  const load = (req, res) => { const a = db.get('admissions', req.params.id); if (!a || a.hospitalId !== req.hid || a.status !== 'admitted') { res.status(404).json({ error: 'Admission not found' }); return null; } return a; };
  app.post('/api/admissions/:id/transfer', ...H('clinician', 'nurse', 'admin'), (req, res) => {
    const a = load(req, res); if (!a) return; const b = req.body || {}, w = db.get('wards', b.wardId);
    if (!w || w.hospitalId !== req.hid || !bedFree(w, b.bedId)) return res.status(409).json({ error: 'Choose a free bed' });
    a.transfers.push({ at: Date.now(), from: (db.get('wards', a.wardId) || {}).name + ' ' + a.bedLabel, to: w.name + ' ' + (w.beds.find(z => z.id === b.bedId) || {}).label, by: req.user.name });
    Object.assign(a, { wardId: w.id, bedId: b.bedId, bedLabel: (w.beds.find(z => z.id === b.bedId) || {}).label }); db.save();
    audit(req.user, 'Transferred patient', nameOf(a.patientId) + ' to ' + w.name + ', bed ' + a.bedLabel, { patientId: a.patientId });
    res.json({ admission: a });
  });
  app.post('/api/admissions/:id/discharge', ...H('clinician'), (req, res) => {
    const a = load(req, res); if (!a) return; const summary = str((req.body || {}).summary, 4000);
    if (!summary) return res.status(400).json({ error: 'Write the discharge summary' });
    Object.assign(a, { status: 'discharged', dischargedAt: Date.now(), dischargedBy: req.user.id, summary }); db.save();
    audit(req.user, 'Discharged patient', nameOf(a.patientId), { patientId: a.patientId });
    tell(a.patientId, { title: 'You have been discharged', body: 'Your discharge summary is in your health file.', link: 'file', mail: { subject: 'Your hospital discharge', lines: ['You have been discharged from hospital.', 'Sign in to read your discharge summary and follow-up plan.'] } });
    res.json({ admission: a });
  });
  app.post('/api/admissions/:id/handover', ...H('clinician', 'nurse'), (req, res) => {
    const a = load(req, res); if (!a) return; const p = db.get('users', a.patientId);
    if (!canAccess(req.user, p)) return res.status(403).json({ error: 'This record is restricted to the patient\'s own doctors' });
    const text = str((req.body || {}).text, 3000); if (!text) return res.status(400).json({ error: 'Write the handover' });
    db.insert('nursenotes', { id: db.id('nn'), patientId: p.id, hospitalId: req.hid, admissionId: a.id, by: req.user.id, byName: req.user.name, facility: (db.get('wards', a.wardId) || {}).name || '', kind: 'Handover', text, at: Date.now() });
    audit(req.user, 'Wrote handover', p.name, { patientId: p.id });
    res.json({ ok: true });
  });
  /* ward round: the doctor's inpatients, with the latest readings and notes */
  app.get('/api/admissions/round', ...H('clinician', 'nurse'), (req, res) => {
    const u = req.user;
    const list = db.filter('admissions', a => a.hospitalId === req.hid && a.status === 'admitted' && (req.query.all || u.role === 'nurse' || a.attendingId === u.id)).map(a => {
      const p = db.get('users', a.patientId) || {}, hidden = !canAccess(u, p), w = db.get('wards', a.wardId) || {};
      const base = { id: a.id, patientId: p.id, patientName: p.name, mrn: p.mrn || '', ward: w.name, bed: a.bedLabel, since: a.admittedAt, days: Math.max(1, Math.ceil((Date.now() - a.admittedAt) / DAY)), attending: nameOf(a.attendingId), mine: a.attendingId === u.id, restricted: hidden };
      if (hidden) return base;
      const v = (p.vitals || []).slice(-1)[0];
      return { ...base, reason: a.reason, allergies: (p.allergies || []).map(z => z.name), vitals: v || null, notes: db.filter('nursenotes', n => n.patientId === p.id).sort((m, n) => n.at - m.at).slice(0, 3).map(n => ({ at: n.at, kind: n.kind, by: n.byName, text: n.text })) };
    });
    res.json({ patients: list });
  });

  function demo(h, facilityKey) {
    if (db.find('wards', w => w.hospitalId === h.id)) return;
    DEMO_WARDS.forEach(([key, name, n]) => {
      const f = facilityKey(key); if (!f) return;
      const prefix = name.split(' ').map(s => s[0]).join('').toUpperCase().slice(0, 3);
      db.insert('wards', { id: db.id('wd'), hospitalId: h.id, facilityId: f.id, name, beds: [...Array(n)].map((_, i) => ({ id: 'b' + (i + 1), label: prefix + '-' + (i + 1) })), createdAt: Date.now() });
    });
    /* a few demo inpatients, matched to the doctor's specialty */
    const docBy = rx => db.find('users', d => d.role === 'clinician' && d.practiceId === h.id && rx.test(d.specialty || ''));
    const ptOf = d => d ? db.filter('users', p => p.role === 'patient' && p.sample && p.primaryClinicianId === d.id) : [];
    const ward = rx => db.find('wards', w => w.hospitalId === h.id && rx.test(w.name));
    const plan = [[/cardio/i, /^Male Medical|^Female Medical/, 'Heart failure with fluid overload, IV furosemide'], [/nephro/i, /^Male Medical|^Female Medical/, 'Missed dialysis, high potassium'],
      [/general surg/i, /Surgical/, 'Gallstones, for laparoscopic cholecystectomy'], [/paediat/i, /Paediatric/, 'Acute asthma, nebulisers'], [/obstet/i, /Maternity/, 'Severe vomiting in pregnancy, IV fluids'],
      [/internal/i, /^Male Medical|^Female Medical/, 'Uncontrolled blood pressure'], [/emergenc/i, /Intensive/, 'Observation after a road traffic collision'], [/psychiat/i, /Acute Ward/, 'Acute psychiatric admission']];
    let k = 0;
    plan.forEach(([drx, wrx, reason]) => {
      const d = docBy(drx), p = ptOf(d)[1] || ptOf(d)[0]; if (!d || !p) return;
      const wards = db.filter('wards', w => w.hospitalId === h.id && wrx.test(w.name)), w = wards.find(z => (p.sex === 'Female') === /Female|Maternity|Paediatric|Intensive|Acute|Surgical/.test(z.name)) || wards[0]; if (!w) return;
      const bed = w.beds.find(b => !admissionIn(w.id, b.id)); if (!bed) return;
      db.insert('admissions', { id: db.id('adm'), patientId: p.id, hospitalId: h.id, wardId: w.id, bedId: bed.id, bedLabel: bed.label, attendingId: d.id, reason, admittedAt: Date.now() - (1 + (k++ % 4)) * DAY, admittedBy: d.id, status: 'admitted', transfers: [], demo: true });
    });
    db.save();
  }
  return { demo };
};
