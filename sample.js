/*
 * Beta sample data: gives each new tester a realistic, fully fictional dashboard for the side they chose.
 *   - Patient: health history, a past visit with notes and a statement, a released result, prescriptions,
 *     a welcome message from their doctor and an upcoming appointment.
 *   - Doctor (on approval): four sample patients with today's and tomorrow's visits, a patient checked in,
 *     results to review, a refill request, unread messages, statements and open prescriptions.
 *   - Pharmacy (on approval): open e-prescriptions to dispense and one already dispensed by them.
 * Every record is marked sample: true. Sample patients cannot sign in and never receive email.
 * Turn off with SAMPLE_DATA=false.
 */
const REF = require('./reference');
const DAY = 864e5, H = 36e5, MIN = 6e4;
const pick = a => a[Math.floor(Math.random() * a.length)];
const SPEC = require('./specialties');
const icd = c => REF.ICD10.find(x => x.code === c) || (SPEC.ICD[c] ? { code: c, name: SPEC.ICD[c] } : { code: c, name: c });

const PROFILES = [
  { conditions: [['Essential hypertension', 'I10', '2021']], allergies: [['Penicillin', 'Rash', 'Moderate']],
    meds: [['Amlodipine', '5 mg', 'Once daily']], vit: { sys: 138, dia: 86, hr: 74, weight: 78, glucose: null },
    visit: { reason: 'Blood pressure check and refill', code: '99213', dx: ['I10'],
      note: 'S: Home BP 135 to 142 / 84 to 90. No headaches or chest pain. Taking amlodipine daily.\nO: Well on video. BP 138/86, HR 74.\nA: Hypertension, improving.\nP: Continue amlodipine 5 mg. Home BP diary. Basic metabolic panel. Review in 6 weeks.',
      instructions: 'Keep taking amlodipine 5 mg every morning. Check your blood pressure at the same time each day and send your readings through Messages.', rx: ['Amlodipine 5 mg tablets', 'Once daily in the morning', '30 tablets'], lab: 'BMP',
      comment: 'All normal. Your kidney function and potassium are fine on your current medicine.' } },
  { conditions: [['Type 2 diabetes mellitus', 'E11.9', '2019']], allergies: [],
    meds: [['Metformin', '500 mg', 'Twice daily with food']], vit: { sys: 132, dia: 82, hr: 78, weight: 91, glucose: 8.6 },
    visit: { reason: 'Diabetes review', code: '99214', dx: ['E11.9'],
      note: 'S: Morning sugars 8 to 10 mmol/L. Taking metformin with meals. Walking 3 times a week.\nO: Well on video. Home glucose log reviewed.\nA: Type 2 diabetes, fair control.\nP: Continue metformin 500 mg twice daily. HbA1c ordered. Diet and activity advice given. Review in 3 months.',
      instructions: 'Take metformin with breakfast and dinner. Keep a log of your morning sugar readings and aim for 30 minutes of walking most days.', rx: ['Metformin 500 mg tablets', 'One tablet twice daily with food', '60 tablets'], lab: 'HBA1C',
      comment: 'Your A1c is a little above our target of 7%. Keep going with the walking and your medicine, and we will recheck in 3 months.' } },
  { conditions: [['Asthma, mild persistent', 'J45.909', '2015']], allergies: [['Dust mites', 'Sneezing, wheeze', 'Mild']],
    meds: [['Salbutamol inhaler', '100 mcg', '2 puffs as needed']], vit: { sys: 118, dia: 76, hr: 72, weight: 64, glucose: null },
    visit: { reason: 'Cough and wheeze at night', code: '99213', dx: ['J45.909'],
      note: 'S: Night cough and wheeze for 2 weeks, using salbutamol 3 to 4 times a week. No fever.\nO: Speaking full sentences, SpO2 98% on home monitor.\nA: Asthma, not fully controlled.\nP: Start beclometasone inhaler twice daily. Continue salbutamol as needed. Asthma action plan. Review in 4 weeks.',
      instructions: 'Use your new brown inhaler twice a day, every day, even when you feel well. Use the blue inhaler only when you need it. Go to A&E if you are too breathless to speak.', rx: ['Beclometasone 100 mcg inhaler', '2 puffs twice daily', '1 inhaler'], lab: 'CBC',
      comment: 'Your blood count is normal.' } },
  { conditions: [], allergies: [['Shellfish', 'Hives', 'Moderate']], meds: [], vit: { sys: 116, dia: 74, hr: 68, weight: 70, glucose: null },
    visit: { reason: 'Sore throat and cough, 3 days', code: '99212', dx: ['J06.9'],
      note: 'S: Three days of sore throat and dry cough, low-grade fever. No shortness of breath.\nO: Well, throat mildly red on video, SpO2 97%.\nA: Viral upper respiratory infection.\nP: Fluids, rest, paracetamol as needed. Return if breathing difficulty or fever beyond 3 more days.',
      instructions: 'Rest and drink plenty of fluids. Take paracetamol 1 g up to four times a day if needed. Contact us or go to A&E if you have trouble breathing.', rx: ['Paracetamol 500 mg tablets', '2 tablets up to four times daily as needed', '32 tablets'], lab: 'CBC',
      comment: 'Your blood count is normal, which fits a viral infection.' } }
];
const SAMPLE_PEOPLE = [
  ['Keisha Mitchell', 'F', '1988-03-14', 'Sagicor Life'], ['Andre Charles', 'M', '1975-09-02', 'Self-pay'], ['Patrice Francis', 'F', '1996-11-21', 'Guardian General'],
  ['Damian Joseph', 'M', '1969-06-30', 'Beacon Insurance'], ['Shelly-Ann Noel', 'F', '1982-01-09', 'Sagicor Life'], ['Kerwin Alexander', 'M', '2001-07-17', 'Self-pay'],
  ['Tamara Lewis', 'F', '1991-04-03', 'Self-pay'], ['Ronald Phillip', 'M', '1958-12-11', 'Beacon Insurance'], ['Nicole Bascombe', 'F', '1984-08-25', 'Sagicor Life'], ['Jason Ventour', 'M', '1993-02-14', 'Self-pay'], ['Gemma Antoine', 'F', '1947-05-30', 'Self-pay'], ['Curtis Thomas', 'M', '1979-10-08', 'Guardian General'], ['Alisha Mc Leish', 'F', '1999-06-19', 'Self-pay'], ['Dexter Noel', 'M', '1966-03-27', 'Sagicor Life'], ['Marissa Duncan', 'F', '1987-11-02', 'Beacon Insurance'], ['Kendall Pierre', 'M', '2004-01-15', 'Self-pay'], ['Rosanna Fleary', 'F', '1972-09-09', 'Guardian General'], ['Vincent Charles', 'M', '1951-07-21', 'Self-pay'], ['Sherryann Isaac', 'F', '1994-12-30', 'Sagicor Life'], ['Lennox Frank', 'M', '1961-02-06', 'Beacon Insurance'], ['Judith Modeste', 'F', '1956-08-13', 'Self-pay'], ['Akeem Hood', 'M', '1998-05-24', 'Self-pay'], ['Celia Gittens', 'F', '1977-03-18', 'Guardian General'], ['Brandon St. Bernard', 'M', '1990-10-29', 'Sagicor Life'], ['Petra La Grenade', 'F', '1983-06-07', 'Self-pay'], ['Ian Mark', 'M', '1970-01-22', 'Beacon Insurance'], ['Danielle Andall', 'F', '2002-09-16', 'Self-pay'], ['Rawle Cox', 'M', '1964-04-11', 'Guardian General'], ['Anika Belfon', 'F', '1995-07-05', 'Sagicor Life'], ['Glenroy Mitchell', 'M', '1953-11-28', 'Self-pay']
];
const COMPLAINTS = [['Follow-up on blood pressure', 'Refill / other'], ['Headaches for a week', 'Head'], ['Rash on the arm', 'Skin'], ['Back pain after lifting', 'Pain'], ['Cough and cold symptoms', 'Chest / breathing'], ['Medication review', 'Refill / other']];

module.exports = function makeSample(db) {
  const enabled = process.env.SAMPLE_DATA !== 'false';
  const insurerOk = i => REF.INSURERS.includes(i) ? i : 'Self-pay';
  const pharmacies = () => { const n = db.filter('pharmacies', p => p.status === 'approved' && !p.government).map(p => p.name); return n.length ? n : REF.PHARMACIES; };
  const anyDoctor = () => db.find('users', u => u.role === 'clinician' && u.status === 'active' && !u.disabled);
  let invN = () => 'INV-' + (1040 + db.all('invoices').length + 1);

  function fill(p, prof, now) {
    if ((p.conditions || []).length || (p.meds || []).length || (p.vitals || []).length) {   // keep what is there, add a few readings
      p.vitals = (p.vitals || []).concat([20, 3].map((d, i) => ({ id: db.id('c'), at: now - d * DAY, sys: prof.vit.sys + 3 - i * 3, dia: prof.vit.dia + 2 - i, hr: prof.vit.hr, weight: prof.vit.weight, glucose: null, spo2: 98, source: 'clinic' })));
      return;
    }
    p.conditions = prof.conditions.map(([name, code, since]) => ({ id: db.id('c'), name, code, since }));
    p.allergies = prof.allergies.map(([name, reaction, severity]) => ({ id: db.id('c'), name, reaction, severity }));
    p.meds = prof.meds.map(([name, dose, freq]) => ({ id: db.id('c'), name, dose, freq, status: 'active' }));
    p.immunizations = [{ id: db.id('c'), name: 'Influenza (seasonal)', date: new Date(now - 60 * DAY).toISOString().slice(0, 10) }, { id: db.id('c'), name: 'Tetanus booster', date: '2022-05-10' }];
    const v = prof.vit;
    p.vitals = [40, 20, 3].map((d, i) => ({ id: db.id('c'), at: now - d * DAY, sys: v.sys + 6 - i * 3, dia: v.dia + 3 - i, hr: v.hr + 2 - i, weight: v.weight, glucose: v.glucose == null ? null : +(v.glucose + 0.8 - i * 0.4).toFixed(1), spo2: 98, source: i === 2 ? 'patient' : 'clinic' }));
  }
  function pastVisit(p, doc, prof, daysAgo, { claim = 'submitted', paid = false } = {}) {
    const now = Date.now(), start = now - daysAgo * DAY, done = start + 20 * MIN, V = prof.visit;
    const a = db.insert('appointments', { id: db.id('a'), sample: true, patientId: p.id, clinicianId: doc.id, start, duration: 20, visitType: 'Video visit', bookedBy: p.id, bookedByRole: 'patient', adminNote: '',
      reason: V.reason, category: 'General', intake: {}, summary: '', urgent: false, quotedFee: 0, status: 'done', note: V.note, instructions: V.instructions, emCode: V.code, dx: V.dx, followUp: '6 weeks',
      avs: { date: done, clinician: doc.name, diagnoses: V.dx.map(icd), instructions: V.instructions, medications: [V.rx[0] + ', ' + V.rx[1]], followUp: '6 weeks', labs: [] }, invoiceId: null, createdAt: start - 3 * DAY, completedAt: done, signedBy: doc.id });
    const pr = db.get('practices', doc.practiceId); if (pr && pr.kind === 'hospital') return a;   // public hospital: no charge for the visit
    const fees = doc.fees && doc.fees.visits ? doc.fees.visits.find(x => x.code === V.code) : null;
    const fee = fees ? fees.amount : REF.EM_CODES[V.code].fee, self = /self/i.test(p.insurer || 'Self-pay'), pct = self ? 0 : REF.COVERAGE_PCT;
    const ins = +(fee * pct / 100).toFixed(2), pat = +(fee - ins).toFixed(2);
    const inv = db.insert('invoices', { id: db.id('inv'), sample: true, number: invN(), practiceId: doc.practiceId, patientId: p.id, appointmentId: a.id, createdAt: done,
      lines: [{ code: V.code + '-95', desc: (fees ? fees.label : REF.EM_CODES[V.code].desc) + ' (telehealth)', amount: fee }], total: fee, payer: self ? 'Self-pay' : p.insurer, coveragePct: pct,
      insurerPortion: ins, patientPortion: pat, patientPaid: paid ? pat : 0, status: paid || pat === 0 ? 'paid' : 'open',
      claim: self ? { status: 'n/a' } : { status: claim, submittedAt: done, paidAt: claim === 'paid' ? done + 6 * DAY : null, paidAmount: claim === 'paid' ? ins : 0 } });
    a.invoiceId = inv.id;
    return a;
  }
  function prescription(p, doc, items, { createdAt, dispensedBy, pharmacy, apptId } = {}) {
    const orderId = 'ord_' + db.id('s');
    return items.map(([name, directions, quantity]) => db.insert('prescriptions', { id: db.id('rx'), sample: true, orderId, appointmentId: apptId || null, patientId: p.id, prescriberId: doc.id, name, directions, quantity,
      preferredPharmacy: pick(pharmacies()), source: apptId ? 'visit' : 'refill', status: pharmacy ? 'dispensed' : 'sent', unavailableAt: [], dispensedBy: dispensedBy || null, dispensedPharmacy: pharmacy || null,
      dispensedAt: pharmacy ? (createdAt || Date.now()) + 3 * H : null, createdAt: createdAt || Date.now() - 2 * H }));
  }
  function lab(p, doc, test, status, apptId, comment, daysAgo) {
    const now = Date.now(), t = REF.LAB_TESTS[test];
    return db.insert('labs', { id: db.id('lab'), sample: true, patientId: p.id, appointmentId: apptId || null, orderedBy: doc.id, test, name: t.name, status, orderedAt: now - (daysAgo + 2) * DAY,
      resultedAt: now - daysAgo * DAY, releasedAt: status === 'released' ? now - (daysAgo - 1) * DAY : null, results: REF.simulateLab(test, p), comment: status === 'released' ? comment : '', viewedByPatient: false, reviewedBy: status === 'released' ? doc.id : undefined });
  }
  function thread(p, doc, subject, msgs, unreadFor) {
    const now = Date.now();
    const messages = msgs.map(([from, body, hoursAgo]) => { const u = from === 'doc' ? doc : p; return { id: db.id('m'), fromId: u.id, fromName: u.name, fromRole: u.role, body, at: now - hoursAgo * H }; });
    return db.insert('threads', { id: db.id('thr'), sample: true, patientId: p.id, clinicianId: doc.id, subject, createdAt: messages[0].at, updatedAt: messages[messages.length - 1].at, messages, unread: { [unreadFor]: true } });
  }
  const nextSlot = (daysAhead, hour) => { const d = new Date(Date.now() + daysAhead * DAY); d.setHours(hour, 0, 0, 0); return d.getTime(); };
  const freeSlot = (docId, t) => { while (db.find('appointments', a => a.clinicianId === docId && a.status !== 'cancelled' && Math.abs(a.start - t) < 30 * MIN)) t += 30 * MIN; return t; };

  /* ---------- a new patient ---------- */
  function forPatient(p) {
    if (!enabled || p.sampleSeeded) return;
    const doc = db.get('users', p.primaryClinicianId); if (!doc) return;
    const now = Date.now(), prof = pick(PROFILES);
    fill(p, prof, now);
    if (!p.dob) p.dob = '1990-06-15';
    const past = pastVisit(p, doc, prof, 21, { claim: 'paid', paid: false });
    prescription(p, doc, [prof.visit.rx], { createdAt: past.completedAt, pharmacy: pick(pharmacies()), apptId: past.id });
    if (prof.meds.length) prescription(p, doc, [[prof.meds[0][0] + ' ' + prof.meds[0][1] + ' tablets', prof.meds[0][2], '90 days']], { createdAt: now - 2 * DAY });
    lab(p, doc, prof.visit.lab, 'released', past.id, prof.visit.comment, 18);
    thread(p, doc, 'Welcome to Telecare', [['doc', 'Hi ' + p.name.split(' ')[0] + ', welcome to Telecare Grenada. You can message me here any time with questions about your care, and book a video visit from the Visits page. (This is sample data for the beta.)', 3]], p.id);
    db.insert('appointments', { id: db.id('a'), sample: true, patientId: p.id, clinicianId: doc.id, start: freeSlot(doc.id, nextSlot(3, 10)), duration: 20, visitType: 'Video visit', bookedBy: p.id, bookedByRole: 'patient', adminNote: '',
      reason: 'Follow-up visit', category: 'General', intake: {}, summary: '', urgent: false, quotedFee: 0, status: 'scheduled', note: '', instructions: '', emCode: null, dx: [], followUp: '', avs: null, invoiceId: null, createdAt: now, completedAt: null });
    p.sampleSeeded = true; db.save();
  }

  /* ---------- a newly approved doctor ---------- */
  function samplePatient(doc, person, prof) {
    const [name, sex, dob, insurer] = person;
    const p = db.insert('users', { id: db.id('u'), role: 'patient', sample: true, disabled: true, status: 'active', emailNotifications: false, name, email: 'sample-' + db.id('x') + '@sample.telecare.gd',
      passHash: '!', createdAt: Date.now() - 200 * DAY, mrn: 'TG-S' + Math.floor(1000 + Math.random() * 8999), dob, sex: sex === 'F' ? 'Female' : 'Male', phone: '(473) 555-0' + Math.floor(100 + Math.random() * 899),
      insurer: insurerOk(insurer), policyNo: insurer === 'Self-pay' ? '' : 'POL-' + Math.floor(100000 + Math.random() * 899999), address: pick(["St. George's", 'Grand Anse', 'Gouyave', 'Grenville', 'Sauteurs', 'Hillsborough, Carriacou']),
      primaryClinicianId: doc ? doc.id : null, conditions: [], allergies: [], meds: [], immunizations: [], vitals: [] });
    fill(p, prof, Date.now());
    return p;
  }
  function forDoctor(doc) {
    if (!enabled || doc.sampleSeeded) return;
    /* the patients and their problems match the doctor's specialty (specialties.js); general profiles otherwise */
    const set = SPEC.forSpecialty(doc.specialty), PR = set ? set.profiles : PROFILES, CMP = set ? set.complaints : COMPLAINTS;
    const now = Date.now(), pool = SPEC.peopleFor(set, SAMPLE_PEOPLE), people = pool.slice().sort(() => Math.random() - 0.5).slice(0, 4);
    const prof = i => PR[i % PR.length];
    const pts = people.map((person, i) => samplePatient(doc, person, prof(i)));
    pts.forEach((p, i) => { const past = pastVisit(p, doc, prof(i), 14 + i * 9, { claim: i === 1 ? 'denied' : i === 2 ? 'paid' : 'submitted', paid: i === 3 });
      if (i < 2) prescription(p, doc, [prof(i).visit.rx], { createdAt: past.completedAt, pharmacy: pick(pharmacies()), apptId: past.id }); });
    // today's and tomorrow's schedule
    const d = new Date(); let base = d.getHours() < 16 ? Math.ceil(now / (30 * MIN)) * 30 * MIN : nextSlot(1, 9);
    const visit = (p, start, status, [reason, category], summary) => db.insert('appointments', { id: db.id('a'), sample: true, patientId: p.id, clinicianId: doc.id, start: freeSlot(doc.id, start), duration: 20, visitType: 'Video visit',
      bookedBy: p.id, bookedByRole: 'patient', adminNote: '', reason, category, intake: {}, summary, urgent: false, quotedFee: 0, status, checkedInAt: status === 'checked_in' ? now : undefined, consentAt: status === 'checked_in' ? now : undefined,
      note: '', instructions: '', emCode: null, dx: [], followUp: '', avs: null, invoiceId: null, createdAt: now - DAY, completedAt: null });
    const c = set ? CMP.slice() : CMP.slice().sort(() => Math.random() - 0.5);
    visit(pts[0], base, 'checked_in', c[0], 'Sample patient, checked in and waiting. ' + (pts[0].conditions[0] ? 'Known ' + pts[0].conditions[0].name.toLowerCase() + '.' : 'No chronic conditions.'));
    visit(pts[1], base + 60 * MIN, 'scheduled', c[1], '');
    visit(pts[2], base + 120 * MIN, 'scheduled', c[2], '');
    visit(pts[3], nextSlot(1, 11), 'scheduled', c[3], '');
    // inbox: a result to review, a refill request, unread messages
    if (prof(1).visit.lab) lab(pts[1], doc, prof(1).visit.lab, 'resulted', null, '', 1);
    if (prof(0).visit.lab) lab(pts[0], doc, prof(0).visit.lab, 'released', null, prof(0).visit.comment, 10);
    if (pts[0].meds[0] || !set) db.insert('refills', { id: db.id('rf'), sample: true, patientId: pts[0].id, clinicianId: doc.id, medication: (pts[0].meds[0] ? (pts[0].meds[0].name + ' ' + pts[0].meds[0].dose).trim() : 'Amlodipine 5 mg'), pharmacy: pick(pharmacies()),
      note: 'Down to my last few tablets.', status: 'pending', createdAt: now - 4 * H, decidedAt: null, decisionNote: '' });
    if (set) set.threads.forEach(([subject, msgs], i) => thread(pts[2 - i], doc, subject, msgs, doc.id));
    else {
      thread(pts[2], doc, 'Question about my inhaler', [['p', 'Hello Doctor, should I keep using the brown inhaler even on days when I feel fine?', 6]], doc.id);
      thread(pts[1], doc, 'Sugar readings this week', [['p', 'My morning readings were 8.2, 7.9, 9.1 and 8.4. Is that okay?', 26], ['doc', 'Thanks, those are improving. Keep logging and we will review at your visit.', 20], ['p', 'Will do, thank you!', 19]], doc.id);
    }
    // an open prescription in the network
    prescription(pts[3], doc, [set ? prof(3).visit.rx : ['Cetirizine 10 mg tablets', 'One tablet daily as needed', '30 tablets']], { createdAt: now - 90 * MIN });
    doc.sampleSeeded = true; db.save();
  }

  /* ---------- a newly approved pharmacy ---------- */
  function forPharmacy(manager) {
    if (!enabled || manager.sampleSeeded) return;
    const doc = anyDoctor(); if (!doc) return;
    const now = Date.now(), people = SAMPLE_PEOPLE.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    const pts = people.map((person, i) => samplePatient(null, person, PROFILES[(i + 1) % PROFILES.length]));
    prescription(pts[0], doc, [PROFILES[1].visit.rx, ['Atorvastatin 20 mg tablets', 'One tablet at night', '30 tablets']], { createdAt: now - 40 * MIN });
    prescription(pts[1], doc, [PROFILES[2].visit.rx], { createdAt: now - 3 * H });
    prescription(pts[2], doc, [PROFILES[3].visit.rx], { createdAt: now - 2 * DAY, pharmacy: manager.pharmacy, dispensedBy: manager.id });
    manager.sampleSeeded = true; db.save();
  }

  return { forPatient, forDoctor, forPharmacy, enabled };
};
