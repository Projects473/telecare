/*
 * Demo practice data, created on first run (and whenever data/db.json is deleted).
 * All people and records are fictional. Times are relative to "now" so the
 * schedule always looks current.
 *
 * Two independent practices (Dr. Shah, Dr. Mitchell), each with its own front desk.
 * Marcus is referred from Dr. Shah to Dr. Mitchell, so both can see his chart.
 * Two pharmacists share one prescription network.
 */
const DEMO_PASSWORD = 'Telecare#2026';

/* A tiny, valid one-page PDF used as a sample uploaded certificate in the demo. */
function samplePdf(lines) {
  const esc = t => String(t).replace(/[\\()]/g, m => '\\' + m);
  const body = 'BT /F1 20 Tf 60 760 Td (' + esc(lines[0]) + ') Tj ET\n' + lines.slice(1).map((l, i) => 'BT /F1 12 Tf 60 ' + (720 - i * 22) + ' Td (' + esc(l) + ') Tj ET').join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length ' + Buffer.byteLength(body) + ' >>\nstream\n' + body + '\nendstream', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = Buffer.byteLength(out);
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return Buffer.from(out);
}
const bcrypt = require('bcryptjs');
const { buildResults, EM_CODES, ICD10, COVERAGE_PCT } = require('./reference');

module.exports = function seed(id) {
  const pw = bcrypt.hashSync(DEMO_PASSWORD, 12);
  const now = Date.now(), D = 864e5, H = 36e5, HALF = 18e5;
  let base = Math.ceil(now / HALF) * HALF;
  { const eod = new Date(now); eod.setHours(24, 0, 0, 0); if (base + 5 * HALF > eod.getTime()) base = eod.getTime() - 5 * HALF; } // keep today's demo schedule on today
  const db = { version: 5, users: [], practices: [], pharmacies: [], referrals: [], sessions: [], tokens: [], documents: [], notifications: [], outbox: [], _blobs: [], appointments: [], prescriptions: [], callmsgs: [], threads: [], labs: [], refills: [], invoices: [], audit: [] };
  const cid = () => id('c');
  const icd = c => ({ code: c, name: (ICD10.find(x => x.code === c) || {}).name || c });

  // platform owner: grants and revokes doctors and pharmacies
  const owner = { id: id('u'), role: 'owner', email: 'owner@telecare.gd', name: 'Greg Hosten', title: 'Platform Owner', status: 'active', passHash: pw, createdAt: now - 420 * D };
  db.users.push(owner);
  const pr1 = { id: id('pr'), name: 'Shah Family Medicine', status: 'approved', approvedAt: now - 399 * D, createdAt: now - 400 * D };
  const pr2 = { id: id('pr'), name: 'Mitchell Internal Medicine', status: 'approved', approvedAt: now - 199 * D, createdAt: now - 200 * D };
  const doc = { id: id('u'), role: 'clinician', email: 'dr.shah@telecare.gd', name: 'Dr. Kunal Shah', credentials: 'MD', specialty: 'Family Medicine', licenceNumber: 'GMDC-2014-118', practiceId: pr1.id, passHash: pw, createdAt: now - 400 * D };
  const doc2 = { id: id('u'), role: 'clinician', email: 'dr.mitchell@telecare.gd', name: 'Dr. Anya Mitchell', credentials: 'MD', specialty: 'Internal Medicine', licenceNumber: 'GMDC-2019-342', practiceId: pr2.id, passHash: pw, createdAt: now - 200 * D };
  pr1.ownerId = doc.id; pr2.ownerId = doc2.id;
  db.practices.push(pr1, pr2);
  // front-desk staff are created by (and belong to) one doctor's practice
  const admin = { id: id('u'), role: 'admin', email: 'admin@telecare.gd', name: 'Nadia Joseph', title: 'Practice Administrator', practiceId: pr1.id, createdBy: doc.id, passHash: pw, createdAt: now - 380 * D };
  const admin2 = { id: id('u'), role: 'admin', email: 'admin.mitchell@telecare.gd', name: 'Trevor Charles', title: 'Front Desk Coordinator', practiceId: pr2.id, createdBy: doc2.id, passHash: pw, createdAt: now - 190 * D };
  // pharmacy businesses: the manager account registers the pharmacy and creates its pharmacists
  const phA = { id: id('ph'), name: "St. George's Town Pharmacy", address: 'Halifax Street, St. George\'s', regNumber: 'PH-0042', status: 'approved', approvedAt: now - 299 * D, createdAt: now - 300 * D };
  const phB = { id: id('ph'), name: 'Grand Anse Pharmacy', address: 'Grand Anse Main Road', regNumber: 'PH-0057', status: 'approved', approvedAt: now - 249 * D, createdAt: now - 250 * D };
  const ph1 = { id: id('u'), role: 'pharmacist', email: 'pharmacy@telecare.gd', name: 'Kezia Paul', credentials: 'RPh', title: 'Pharmacy Manager', pharmacyId: phA.id, pharmacy: phA.name, passHash: pw, createdAt: now - 300 * D };
  const ph2 = { id: id('u'), role: 'pharmacist', email: 'pharmacy2@telecare.gd', name: 'Andre Lewis', credentials: 'RPh', title: 'Pharmacy Manager', pharmacyId: phB.id, pharmacy: phB.name, passHash: pw, createdAt: now - 250 * D };
  const ph3 = { id: id('u'), role: 'pharmacist', email: 'joel@stgeorgespharmacy.gd', name: 'Joel Antoine', credentials: 'RPh', title: 'Pharmacist', pharmacyId: phA.id, pharmacy: phA.name, createdBy: ph1.id, passHash: pw, createdAt: now - 120 * D };
  phA.ownerId = ph1.id; phB.ownerId = ph2.id;
  db.pharmacies.push(phA, phB);
  db.users.push(doc, doc2, admin, admin2, ph1, ph2, ph3);

  // applications waiting for the owner's review, each with an uploaded document
  const pr3 = { id: id('pr'), name: 'Noel Family Clinic', status: 'pending', createdAt: now - 1 * D };
  const docP = { id: id('u'), role: 'clinician', email: 'dr.noel@demo.gd', name: 'Dr. Lisa Noel', credentials: 'MBBS', specialty: 'Family Medicine', licenceNumber: 'GMDC-2026-077', practiceId: pr3.id, status: 'pending', passHash: pw, createdAt: now - 1 * D };
  pr3.ownerId = docP.id; db.practices.push(pr3);
  const phC = { id: id('ph'), name: 'Carriacou Community Pharmacy', address: 'Main Street, Hillsborough, Carriacou', regNumber: 'PH-0101', status: 'pending', createdAt: now - 5 * 36e5 };
  const phP = { id: id('u'), role: 'pharmacist', email: 'carriacou.pharmacy@demo.gd', name: 'Marlon Fleary', credentials: 'RPh', title: 'Pharmacy Manager', pharmacyId: phC.id, pharmacy: phC.name, status: 'pending', passHash: pw, createdAt: now - 5 * 36e5 };
  phC.ownerId = phP.id; db.pharmacies.push(phC);
  db.users.push(docP, phP);
  const addDoc = (u, category, filename, lines, at) => {
    const fid = id('doc'); const buf = samplePdf(lines);
    db._blobs.push({ id: fid, data: buf });
    db.documents.push({ id: fid, ownerId: u.id, kind: 'verification', category, filename, mime: 'application/pdf', size: buf.length, uploadedAt: at, uploadedBy: u.id });
  };
  addDoc(docP, 'Medical practice certificate', 'practice-certificate-lisa-noel.pdf', ['SAMPLE ONLY - DEMO DOCUMENT', 'Certificate of Registration to Practise Medicine', 'Name: Dr. Lisa Noel, MBBS', 'Registration number: GMDC-2026-077', 'This is a fictional document for the Telecare Grenada demo.'], now - 1 * D);
  addDoc(phP, 'Pharmacy registration certificate', 'pharmacy-registration-carriacou.pdf', ['SAMPLE ONLY - DEMO DOCUMENT', 'Pharmacy Premises Registration', 'Carriacou Community Pharmacy', 'Registration number: PH-0101', 'Pharmacist in charge: Marlon Fleary, RPh', 'This is a fictional document for the Telecare Grenada demo.'], now - 5 * 36e5);

  const vit = (d, sys, dia, hr, weight, glucose, source) => ({ id: cid(), at: now - d * D, sys, dia, hr, weight, glucose: glucose == null ? null : glucose, spo2: 98, source: source || 'clinic' });
  const P = o => { const u = { id: id('u'), role: 'patient', passHash: pw, createdAt: now - 300 * D, address: "St. George's, Grenada", immunizations: [], vitals: [], conditions: [], allergies: [], meds: [], primaryClinicianId: doc.id, ...o }; db.users.push(u); return u; };

  const marcus = P({
    email: 'marcus@demo.gd', name: 'Marcus Baptiste', dob: '1972-06-09', sex: 'Male', phone: '(473) 420-7781', insurer: 'Sagicor', mrn: 'TG-10482', address: 'Grand Anse, St. George',
    conditions: [{ id: cid(), ...icd('E11.9'), since: '2016' }, { id: cid(), ...icd('I10'), since: '2018' }],
    allergies: [],
    meds: [{ id: cid(), name: 'Metformin', dose: '1000 mg', freq: 'Twice daily with food', status: 'active' }, { id: cid(), name: 'Losartan', dose: '50 mg', freq: 'Once daily', status: 'active' }],
    immunizations: [{ id: cid(), name: 'Influenza', date: '2025-10-14' }, { id: cid(), name: 'COVID-19 booster', date: '2024-11-02' }, { id: cid(), name: 'Tetanus (Td)', date: '2019-05-20' }],
    vitals: [vit(170, 152, 94, 84, 96.4, 7.8), vit(140, 150, 92, 82, 96.9, 9.1), vit(110, 149, 92, 83, 97.2, 10.4), vit(80, 148, 91, 80, 97.5, 11.2), vit(45, 146, 90, 82, 97.8, 12.6), vit(6, 144, 90, 81, 98.1, 13.1, 'patient')]
  });
  const jamila = P({
    email: 'jamila@demo.gd', name: 'Jamila Charles', dob: '1997-03-14', sex: 'Female', phone: '(473) 415-0192', insurer: 'Pan-American Life', mrn: 'TG-10517', address: 'True Blue, St. George',
    conditions: [{ id: cid(), ...icd('I10'), since: '2024' }],
    allergies: [{ id: cid(), name: 'Penicillin', reaction: 'Hives', severity: 'Moderate' }],
    meds: [{ id: cid(), name: 'Amlodipine', dose: '5 mg', freq: 'Once daily', status: 'active' }],
    immunizations: [{ id: cid(), name: 'Influenza', date: '2025-11-03' }, { id: cid(), name: 'HPV (dose 3)', date: '2016-08-12' }],
    vitals: [vit(150, 150, 96, 78, 72.0), vit(120, 147, 94, 77, 71.8), vit(90, 144, 92, 76, 71.5), vit(60, 141, 90, 76, 71.4), vit(28, 139, 88, 76, 71.2), vit(3, 137, 86, 74, 71.0, null, 'patient')]
  });
  const ruth = P({
    email: 'ruth@demo.gd', name: 'Ruth Alexander', dob: '1979-11-02', sex: 'Female', phone: '(473) 404-3356', insurer: 'Sagicor', mrn: 'TG-10533', address: 'Grenville, St. Andrew',
    conditions: [{ id: cid(), ...icd('L20.9'), since: '2010' }],
    allergies: [{ id: cid(), name: 'Sulfa drugs', reaction: 'Rash', severity: 'Mild' }],
    meds: [{ id: cid(), name: 'Cetirizine', dose: '10 mg', freq: 'Once daily as needed', status: 'active' }, { id: cid(), name: 'Hydrocortisone 1% cream', dose: 'Thin layer', freq: 'Twice daily as needed', status: 'active' }],
    immunizations: [{ id: cid(), name: 'Influenza', date: '2025-10-30' }],
    vitals: [vit(200, 124, 80, 72, 64.5), vit(20, 122, 78, 70, 64.0)]
  });
  const denzil = P({
    email: 'denzil@demo.gd', name: 'Denzil Francis', dob: '1988-01-23', sex: 'Male', phone: '(473) 419-2204', insurer: 'Self-pay', mrn: 'TG-10560', address: 'Gouyave, St. John', primaryClinicianId: doc2.id,
    vitals: [vit(10, 126, 80, 88, 81.0)]
  });

  const appt = o => { const a = { id: id('a'), clinicianId: doc.id, duration: 20, visitType: 'Video visit', intake: {}, summary: '', urgent: false, note: '', instructions: '', emCode: null, dx: [], followUp: '', avs: null, invoiceId: null, createdAt: (o.start || now) - 4 * D, completedAt: null, ...o }; db.appointments.push(a); return a; };

  // today's schedule
  appt({ patientId: marcus.id, start: base, status: 'checked_in', reason: 'Diabetes review, sugars running high', category: 'Refill / other',
    intake: { 'Is this to continue a medicine you already take?': 'Yes', 'Any new symptoms since your last visit?': 'Yes, some' },
    summary: '54-year-old man with type 2 diabetes and hypertension. Home glucose 11 to 13 mmol/L over two weeks, stomach upset since metformin increase. Requests medication review.' });
  appt({ patientId: jamila.id, start: base + 2 * HALF, status: 'scheduled', reason: 'Blood pressure follow-up and refill', category: 'Refill / other',
    summary: '29-year-old woman with hypertension on amlodipine 5 mg. Home readings improving (135 to 140 / 84 to 88). Needs refill and review.' });
  appt({ patientId: ruth.id, start: base + 4 * HALF, status: 'scheduled', reason: 'Itchy rash on both forearms', category: 'Skin',
    intake: { 'Is the area spreading quickly or do you have a fever?': 'No', 'Have you been able to take a photo to share?': 'Yes' },
    summary: '47-year-old woman with atopic dermatitis. Dry, itchy rash on both forearms for five days. No fever, not spreading.' });

  appt({ patientId: denzil.id, clinicianId: doc2.id, start: base + HALF, status: 'scheduled', reason: 'Lower back pain after lifting', category: 'Pain', bookedBy: admin2.id, bookedByRole: 'admin', adminNote: 'Called the front desk; prefers afternoon slots.' });

  // invoices helper
  let invN = 1040;
  const invoice = (a, p, code, claimStatus, patientPaidFull) => {
    const practiceId = (db.users.find(u => u.id === a.clinicianId) || doc).practiceId;
    const fee = EM_CODES[code].fee, self = /self/i.test(p.insurer), pct = self ? 0 : COVERAGE_PCT;
    const ins = +(fee * pct / 100).toFixed(2), pat = +(fee - ins).toFixed(2);
    const inv = {
      id: id('inv'), number: 'INV-' + (++invN), practiceId, patientId: p.id, appointmentId: a.id, createdAt: a.completedAt,
      lines: [{ code: code + '-95', desc: EM_CODES[code].desc, amount: fee }], total: fee, payer: self ? 'Self-pay' : p.insurer,
      coveragePct: pct, insurerPortion: ins, patientPortion: pat, patientPaid: patientPaidFull ? pat : 0, status: patientPaidFull ? 'paid' : 'open',
      claim: self ? { status: 'n/a' } : { status: claimStatus, submittedAt: a.completedAt, paidAt: claimStatus === 'paid' ? a.completedAt + 6 * D : null, paidAmount: claimStatus === 'paid' ? ins : 0 }
    };
    db.invoices.push(inv); a.invoiceId = inv.id; return inv;
  };

  // past visits
  const mPast = appt({ patientId: marcus.id, start: now - 45 * D, completedAt: now - 45 * D + 25 * 6e4, status: 'done', reason: 'Diabetes check-in', category: 'Refill / other', emCode: '99214', dx: ['E11.9', 'I10'],
    note: 'S: Routine diabetes review. Adherent to metformin 500 mg BID. Occasional fatigue.\nO: Appears well. Home glucose 10 to 11 mmol/L. BP 146/90.\nA: Type 2 diabetes, sub-optimal control. Hypertension, stable.\nP: Increase metformin to 1000 mg BID with food. HbA1c ordered. Continue losartan. Review in 6 weeks.',
    instructions: 'Take metformin 1000 mg twice a day with breakfast and dinner. Keep a log of your morning sugar readings. Book your HbA1c blood test at Spice Isle Imaging this week.', followUp: '6 weeks' });
  mPast.avs = { date: mPast.completedAt, clinician: doc.name, diagnoses: [icd('E11.9'), icd('I10')], instructions: mPast.instructions, medications: ['Metformin 1000 mg, twice daily with food'], followUp: '6 weeks' };
  invoice(mPast, marcus, '99214', 'paid', false); // patient still owes EC$28

  const jPast = appt({ patientId: jamila.id, start: now - 28 * D, completedAt: now - 28 * D + 18 * 6e4, status: 'done', reason: 'High blood pressure readings', category: 'Refill / other', emCode: '99213', dx: ['I10'],
    note: 'S: Home BP 145 to 150 / 90 to 95. Mild headaches.\nO: Well on video. BP 139/88 today.\nA: Hypertension, improving on amlodipine.\nP: Continue amlodipine 5 mg daily. Home BP diary. Basic metabolic panel. Review in 4 weeks.',
    instructions: 'Keep taking amlodipine 5 mg every morning. Check your blood pressure at the same time each day and send me your readings through Messages.', followUp: '4 weeks' });
  jPast.avs = { date: jPast.completedAt, clinician: doc.name, diagnoses: [icd('I10')], instructions: jPast.instructions, medications: ['Amlodipine 5 mg, once daily'], followUp: '4 weeks' };
  invoice(jPast, jamila, '99213', 'submitted', true);

  const dPast = appt({ patientId: denzil.id, clinicianId: doc2.id, start: now - 10 * D, completedAt: now - 10 * D + 15 * 6e4, status: 'done', reason: 'Sore throat and cough, 3 days', category: 'Chest / breathing', emCode: '99213', dx: ['J06.9'],
    note: 'S: Three days of sore throat and dry cough, low-grade fever. No shortness of breath or chest pain.\nO: Well, SpO2 97%, throat mildly red on video.\nA: Viral upper respiratory infection.\nP: Supportive care, fluids, paracetamol as needed. Return if breathing difficulty or fever beyond 3 more days.',
    instructions: 'Rest and drink plenty of fluids. Take paracetamol 1 g up to four times a day if needed. Contact us or go to A&E if you have trouble breathing.', followUp: 'As needed' });
  dPast.avs = { date: dPast.completedAt, clinician: doc2.name, diagnoses: [icd('J06.9')], instructions: dPast.instructions, medications: ['Paracetamol 1 g, up to four times daily as needed'], followUp: 'As needed' };
  invoice(dPast, denzil, '99213', 'n/a', true);

  /* e-prescriptions: every order is visible to every pharmacy in the network */
  const rx = (o) => ({ id: id('rx'), status: 'sent', quantity: '', unavailableAt: [], dispensedBy: null, dispensedPharmacy: null, dispensedAt: null, ...o });
  const ord = id('ord'), ord2 = id('ord');
  db.prescriptions.push(
    rx({ orderId: 'ord_' + mPast.id, appointmentId: mPast.id, patientId: marcus.id, prescriberId: doc.id, name: 'Metformin 1000 mg tablets', directions: 'Twice daily with food', quantity: '60 tablets', preferredPharmacy: 'Grand Anse Pharmacy', source: 'visit', createdAt: mPast.completedAt,
      status: 'dispensed', dispensedBy: ph2.id, dispensedPharmacy: 'Grand Anse Pharmacy', dispensedAt: mPast.completedAt + 3 * H }),
    rx({ orderId: 'ord_' + dPast.id, appointmentId: dPast.id, patientId: denzil.id, prescriberId: doc2.id, name: 'Paracetamol 500 mg tablets', directions: '2 tablets up to four times daily as needed', quantity: '32 tablets', preferredPharmacy: 'Gouyave Pharmacy', source: 'visit', createdAt: dPast.completedAt,
      status: 'dispensed', dispensedPharmacy: 'Gouyave Pharmacy', dispensedAt: dPast.completedAt + 2 * H }),
    rx({ orderId: id('ord'), appointmentId: null, patientId: marcus.id, prescriberId: doc.id, name: 'Losartan 50 mg tablets', directions: 'Once daily', quantity: '90 tablets', preferredPharmacy: 'Grand Anse Pharmacy', source: 'refill', createdAt: now - 20 * D,
      status: 'dispensed', dispensedBy: ph2.id, dispensedPharmacy: 'Grand Anse Pharmacy', dispensedAt: now - 20 * D + 5 * H }),
    // partly filled: Grand Anse had one item, St. George's has none of the statin, so it is still open for any pharmacy
    rx({ orderId: ord, patientId: marcus.id, prescriberId: doc2.id, name: 'Atorvastatin 20 mg tablets', directions: 'One tablet at night', quantity: '30 tablets', preferredPharmacy: "St. George's Town Pharmacy", source: 'referral', createdAt: now - 2 * H,
      unavailableAt: ["St. George's Town Pharmacy"] }),
    rx({ orderId: ord, patientId: marcus.id, prescriberId: doc2.id, name: 'Metformin XR 500 mg tablets', directions: 'Two tablets with evening meal', quantity: '60 tablets', preferredPharmacy: "St. George's Town Pharmacy", source: 'referral', createdAt: now - 2 * H,
      status: 'dispensed', dispensedBy: ph2.id, dispensedPharmacy: 'Grand Anse Pharmacy', dispensedAt: now - 70 * 6e4 }),
    // new, nothing filled yet
    rx({ orderId: ord2, patientId: ruth.id, prescriberId: doc.id, name: 'Hydrocortisone 1% cream, 30 g', directions: 'Apply thinly to the rash twice daily for 7 days', quantity: '1 tube', preferredPharmacy: 'Grenville Pharmacy', source: 'visit', createdAt: now - 3 * H }),
    rx({ orderId: ord2, patientId: ruth.id, prescriberId: doc.id, name: 'Cetirizine 10 mg tablets', directions: 'One tablet daily as needed for itch', quantity: '30 tablets', preferredPharmacy: 'Grenville Pharmacy', source: 'visit', createdAt: now - 3 * H })
  );
  marcus.meds.push({ id: cid(), name: 'Atorvastatin', dose: '20 mg', freq: 'At night', status: 'active' });

  // Marcus referred from Dr. Shah to Dr. Mitchell: both are on his care team
  db.referrals.push({ id: id('ref'), type: 'referral', patientId: marcus.id, clinicianId: doc2.id, fromId: doc.id, reason: 'Internal medicine review of diabetes control and cholesterol', active: true, createdAt: now - 6 * D, expiresAt: null });

  db.labs.push(
    { id: id('lab'), patientId: marcus.id, appointmentId: mPast.id, orderedBy: doc.id, test: 'HBA1C', name: 'Hemoglobin A1c', status: 'released', orderedAt: now - 45 * D, resultedAt: now - 42 * D, releasedAt: now - 41 * D,
      results: buildResults('HBA1C', [8.4]), comment: 'Your A1c is 8.4%, above our target of 7%. The higher metformin dose should help. We will recheck in 3 months.', viewedByPatient: true },
    { id: id('lab'), patientId: marcus.id, appointmentId: mPast.id, orderedBy: doc.id, test: 'LIPID', name: 'Lipid panel', status: 'resulted', orderedAt: now - 3 * D, resultedAt: now - 20 * H, releasedAt: null,
      results: buildResults('LIPID', [5.9, 3.8, 0.98, 2.1]), comment: '', viewedByPatient: false },
    { id: id('lab'), patientId: jamila.id, appointmentId: jPast.id, orderedBy: doc.id, test: 'BMP', name: 'Basic metabolic panel', status: 'released', orderedAt: now - 28 * D, resultedAt: now - 26 * D, releasedAt: now - 25 * D,
      results: buildResults('BMP', [139, 4.2, 71, 5.1, 4.6]), comment: 'All normal. Your kidney function and potassium are fine on your current medication.', viewedByPatient: false }
  );

  db.threads.push(
    { id: id('thr'), patientId: marcus.id, clinicianId: doc.id, subject: 'Metformin and stomach upset', createdAt: now - 2 * D, updatedAt: now - 2 * D,
      messages: [{ id: id('m'), fromId: marcus.id, fromName: marcus.name, fromRole: 'patient', at: now - 2 * D,
        body: "Hi Dr. Shah, since my dose went up I've had some stomach upset after breakfast. Is that normal, and should I keep taking it with food?" }],
      unread: { [doc.id]: true } },
    { id: id('thr'), patientId: jamila.id, clinicianId: doc.id, subject: 'Home blood pressure readings', createdAt: now - 3 * D, updatedAt: now - 1 * D,
      messages: [
        { id: id('m'), fromId: jamila.id, fromName: jamila.name, fromRole: 'patient', at: now - 3 * D, body: 'Here are my readings this week: 138/86, 135/84, 140/88, 136/85. Should I keep the same dose?' },
        { id: id('m'), fromId: doc.id, fromName: doc.name, fromRole: 'clinician', at: now - 1 * D, body: "Thanks Jamila, those are much better than last month. Keep amlodipine 5 mg as it is and keep logging. We'll review together at your next visit." }],
      unread: { [jamila.id]: true } }
  );

  db.refills.push(
    { id: id('rf'), patientId: jamila.id, clinicianId: doc.id, medication: 'Amlodipine 5 mg', pharmacy: "St. George's Town Pharmacy", note: 'Down to my last 4 tablets.', status: 'pending', createdAt: now - 5 * H, decidedAt: null, decisionNote: '' },
    { id: id('rf'), patientId: marcus.id, clinicianId: doc.id, medication: 'Losartan 50 mg', pharmacy: 'Grand Anse Pharmacy', note: '', status: 'approved', createdAt: now - 21 * D, decidedAt: now - 20 * D, decisionNote: 'Approved for 90 days.' }
  );

  db.audit.push(
    { id: id('ev'), at: now - 20 * D, uid: doc.id, action: 'Approved refill', detail: 'Losartan 50 mg for Marcus Baptiste', patientId: marcus.id, practiceId: pr1.id },
    { id: id('ev'), at: now - 10 * D, uid: doc2.id, action: 'Signed visit', detail: 'Denzil Francis, 99213', patientId: denzil.id, practiceId: pr2.id },
    { id: id('ev'), at: now - 6 * D, uid: doc.id, action: 'Referred patient', detail: 'Marcus Baptiste to Dr. Anya Mitchell', patientId: marcus.id, practiceId: pr1.id },
    { id: id('ev'), at: now - 5 * D, uid: doc2.id, action: 'Opened chart', detail: 'Marcus Baptiste (referral)', patientId: marcus.id, practiceId: pr2.id },
    { id: id('ev'), at: now - 70 * 6e4, uid: ph2.id, action: 'Dispensed', detail: 'Metformin XR 500 mg tablets for Marcus Baptiste', patientId: marcus.id, pharmacy: 'Grand Anse Pharmacy' },
    { id: id('ev'), at: now - 1 * D, uid: doc.id, action: 'Replied to message', detail: 'Jamila Charles', patientId: jamila.id, practiceId: pr1.id }
  );
  db.users.forEach(u => { if (!u.status) u.status = 'active'; if (u.emailNotifications === undefined) u.emailNotifications = true; });
  return db;
};
module.exports.DEMO_PASSWORD = DEMO_PASSWORD;
