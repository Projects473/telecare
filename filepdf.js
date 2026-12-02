/*
 * The patient file as a real PDF, built on the server, so "Download PDF" works on every device
 * (including the iPhone home-screen app and in-app browsers, where the browser's print dialog does not open).
 */
const PDFDocument = require('pdfkit');

const TEAL = '#0f766e', INK = '#13201e', MUTED = '#5b6b68', LINE = '#d9e3e1', SOFT = '#eef6f4', RED = '#b42318';
/* the built-in PDF fonts only cover Western characters; swap the few others we use */
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const safe = v => String(v == null ? '' : v).replace(/×10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (m, d) => 'x10^' + [...d].map(c => SUP[c]).join('')).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => SUP[c])
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, ', ').replace(/…/g, '...').replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ–•€]/g, '');
const date = t => t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Grenada' }) : '';
const dateTime = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Grenada' }) : '';
const ageOf = dob => { if (!dob) return ''; const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a >= 0 ? a + ' years' : ''; };

module.exports = function filePdf(F, { forDoctor, baseUrl } = {}) {
  const p = F.patient || {};
  const doc = new PDFDocument({ size: 'A4', margins: { top: 54, bottom: 60, left: 50, right: 50 }, bufferPages: true,
    info: { Title: 'Health file: ' + safe(p.name), Author: 'Telecare Grenada', Subject: 'Confidential health record' } });
  const W = doc.page.width - 100, X = 50;
  const room = h => { if (doc.y + h > doc.page.height - 70) doc.addPage(); };
  const text = (t, o = {}) => doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size || 10).fillColor(o.color || INK).text(safe(t), o.x ?? X, o.y, { width: o.width ?? W, ...o.opts });
  const section = title => {
    room(60); doc.moveDown(0.9);
    const y = doc.y;
    doc.rect(X, y, 3, 14).fill(TEAL);
    doc.font('Helvetica-Bold').fontSize(12.5).fillColor(INK).text(safe(title), X + 10, y, { width: W - 10 });
    doc.moveDown(0.35);
  };
  const kv = (k, v) => { if (v == null || v === '') return; room(16); const y = doc.y;
    doc.font('Helvetica').fontSize(9.5).fillColor(MUTED).text(safe(k), X, y, { width: 130 });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(safe(v), X + 135, y, { width: W - 135 }); doc.y = Math.max(doc.y, y + 13); doc.x = X; };
  const none = t => text(t, { color: MUTED, size: 9.5 });
  const rule = () => { doc.moveTo(X, doc.y + 4).lineTo(X + W, doc.y + 4).lineWidth(0.6).strokeColor(LINE).stroke(); doc.y += 9; };
  /* simple table: cols = [{ label, width (fraction), get }] */
  const table = (rows, cols) => {
    const widths = cols.map(c => c.w * W), pad = 4;
    const head = () => { room(22); const y = doc.y; doc.rect(X, y, W, 17).fill(SOFT); let x = X;
      cols.forEach((c, i) => { doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUTED).text(safe(c.label.toUpperCase()), x + pad, y + 5, { width: widths[i] - 2 * pad }); x += widths[i]; }); doc.y = y + 20; };
    head();
    rows.forEach(r => {
      const cells = cols.map(c => safe(c.get(r)));
      const hgt = Math.max(...cells.map((t, i) => doc.font(cols[i].bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).heightOfString(t || '-', { width: widths[i] - 2 * pad }))) + 6;
      if (doc.y + hgt > doc.page.height - 70) { doc.addPage(); head(); }
      const y = doc.y; let x = X;
      cells.forEach((t, i) => { doc.font(cols[i].bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(cols[i].color ? cols[i].color(r) : INK).text(t || '-', x + pad, y + 3, { width: widths[i] - 2 * pad }); x += widths[i]; });
      doc.y = y + hgt; doc.moveTo(X, doc.y).lineTo(X + W, doc.y).lineWidth(0.4).strokeColor(LINE).stroke(); doc.y += 2;
    });
    doc.x = X;
  };

  /* ---------- header ---------- */
  doc.rect(0, 0, doc.page.width, 6).fill(TEAL);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(TEAL).text('TELECARE GRENADA', X, 30, { characterSpacing: 1.2 });
  doc.font('Helvetica-Bold').fontSize(22).fillColor(INK).text(safe(p.name || 'Patient'), X, 46);
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(safe(['Health file', forDoctor ? 'for clinical use' : 'personal copy', 'generated ' + dateTime(F.generatedAt || Date.now())].join(' · ')), X, doc.y + 2);
  doc.moveDown(0.8);
  const boxY = doc.y;
  doc.roundedRect(X, boxY, W, 74, 8).fill(SOFT);
  const facts = [['MRN', p.mrn || '-'], ['Date of birth', p.dob ? date(p.dob) + ' (' + ageOf(p.dob) + ')' : '-'], ['Sex', p.sex || '-'], ['Phone', p.phone || '-'],
    ['Insurance', (p.insurer || 'Self-pay') + (p.policyNo ? ', ' + p.policyNo : '')], ['Blood type', (p.history && p.history.bloodType) || 'Not known'], ['Address', p.address || '-'], ['Emergency contact', p.emergencyContact || '-']];
  facts.forEach(([k, v], i) => { const col = i % 4, row = Math.floor(i / 4), cx = X + 12 + col * (W - 24) / 4, cy = boxY + 10 + row * 32;
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(safe(k.toUpperCase()), cx, cy, { width: (W - 24) / 4 - 6, characterSpacing: 0.4 });
    doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(safe(v), cx, cy + 10, { width: (W - 24) / 4 - 6, height: 20, ellipsis: true }); });
  doc.y = boxY + 84; doc.x = X;

  /* ---------- allergies first: the most safety-critical facts ---------- */
  const al = p.allergies || [];
  section('Allergies');
  if (al.length) al.forEach(a => { room(16); doc.font('Helvetica-Bold').fontSize(10).fillColor(RED).text(safe(a.name), X, doc.y, { continued: true }).font('Helvetica').fillColor(INK)
    .text(safe([a.reaction, a.severity].filter(Boolean).length ? ': ' + [a.reaction, a.severity].filter(Boolean).join(', ') : '') + (a.source ? '  (' + safe(a.source) + ')' : '')); });
  else none(p.noKnownAllergies ? 'No known allergies (reported by the patient).' : 'No allergies recorded.');

  section('Problem list');
  if ((p.conditions || []).length) table(p.conditions, [{ label: 'Condition', w: 0.5, get: c => c.name, bold: true }, { label: 'ICD-10', w: 0.14, get: c => c.code }, { label: 'Since', w: 0.12, get: c => c.since }, { label: 'Source', w: 0.24, get: c => c.source || 'Telecare' }]);
  else none('No conditions recorded.');

  section('Medicines');
  const meds = p.meds || [], hm = (p.history && p.history.meds) || [];
  if (meds.length || hm.length) table([...meds.map(m => ({ ...m, from: m.source || 'Doctor' })), ...hm.map(m => ({ ...m, status: 'active', from: 'Reported by patient' }))],
    [{ label: 'Medicine', w: 0.34, get: m => m.name, bold: true }, { label: 'Dose', w: 0.16, get: m => m.dose }, { label: 'How often', w: 0.26, get: m => m.freq }, { label: 'From', w: 0.24, get: m => m.from }]);
  else none('No medicines recorded.');

  const hs = p.history || {};
  if (hs.updatedAt) {
    section('Medical history (reported by the patient)');
    kv('Blood type', hs.bloodType || 'Not known');
    kv('Illnesses', [...new Map((hs.conditions || []).map(c => [String(c).trim().toLowerCase(), c])).values()].join(', '));
    kv('Family history', [...(hs.family || []).map(f => f.condition + (f.relation ? ' (' + f.relation.toLowerCase() + ')' : '')), hs.familyNotes].filter(Boolean).join('; '));
    kv('Operations', hs.surgeries); kv('Smoking', hs.smoking); kv('Alcohol', hs.alcohol); kv('Pregnant', hs.pregnant); kv('Notes', hs.notes);
    text('Last updated ' + date(hs.updatedAt), { color: MUTED, size: 8.5 });
  }

  section('Immunizations');
  if ((p.immunizations || []).length) table(p.immunizations, [{ label: 'Vaccine', w: 0.55, get: i => i.name, bold: true }, { label: 'Date', w: 0.2, get: i => i.date ? date(i.date) : '' }, { label: 'Source', w: 0.25, get: i => i.source || 'Telecare' }]);
  else none('No immunizations recorded.');

  const vit = (p.vitals || []).slice().sort((a, b) => b.at - a.at).slice(0, 8);
  section('Recent vital signs');
  if (vit.length) table(vit, [{ label: 'Date', w: 0.2, get: v => date(v.at) }, { label: 'Blood pressure', w: 0.18, get: v => v.sys ? v.sys + '/' + v.dia : '' }, { label: 'Pulse', w: 0.1, get: v => v.hr }, { label: 'Weight', w: 0.12, get: v => v.weight ? v.weight + ' kg' : '' },
    { label: 'Glucose', w: 0.12, get: v => v.glucose != null ? v.glucose : '' }, { label: 'O2', w: 0.08, get: v => v.spo2 ? v.spo2 + '%' : '' }, { label: 'Source', w: 0.2, get: v => v.source === 'patient' ? 'Patient' : v.source && v.source !== 'clinic' ? v.source : 'Clinic' }]);
  else none('No readings recorded.');

  section('Visits');
  if ((F.visits || []).length) F.visits.forEach(v => {
    room(48); rule();
    text(date(v.date) + '  ·  ' + (v.clinician || '') + (v.practice ? ', ' + v.practice : ''), { bold: true, size: 10 });
    text(v.reason, { color: MUTED, size: 9.5 });
    if ((v.diagnoses || []).length) text('Diagnoses: ' + v.diagnoses.filter(Boolean).map(d => d.name + ' (' + d.code + ')').join('; '), { size: 9.5 });
    if (v.instructions) text('Instructions: ' + v.instructions, { size: 9.5 });
    if (v.followUp) text('Follow-up: ' + v.followUp, { size: 9.5 });
    if (forDoctor && v.note) { doc.moveDown(0.2); text(v.note, { size: 9, color: '#33413f' }); }
  });
  else none('No completed visits yet.');

  section('Test results');
  if ((F.results || []).length) F.results.forEach(l => {
    room(50); text(l.name + '  ·  ' + date(l.resultedAt || l.orderedAt) + (l.status !== 'released' ? '  (not yet released to the patient)' : ''), { bold: true, size: 10 }); doc.moveDown(0.15);
    table(l.results || [], [{ label: 'Test', w: 0.4, get: r => r.name }, { label: 'Result', w: 0.2, get: r => r.value + (r.unit ? ' ' + r.unit : ''), bold: true, color: r => r.flag && r.flag !== 'N' ? RED : INK },
      { label: 'Range', w: 0.25, get: r => r.range }, { label: 'Flag', w: 0.15, get: r => ({ H: 'High', L: 'Low', A: 'Abnormal' })[r.flag] || '' }]);
    if (l.comment) text('Doctor\'s comment: ' + l.comment, { size: 9, color: MUTED });
    doc.moveDown(0.4);
  });
  else none('No released results yet.');

  if ((F.procedures || []).length) {
    section('Tests, scans and procedures');
    table(F.procedures, [{ label: 'Test', w: 0.26, get: x => x.name + (x.sessionNo ? ' (' + x.sessionNo + '/' + x.sessions + ')' : ''), bold: true }, { label: 'When', w: 0.2, get: x => x.start ? dateTime(x.start) : 'Not booked yet' },
      { label: 'Where', w: 0.24, get: x => x.facility }, { label: 'Status', w: 0.3, get: x => ({ requested: 'Waiting for a time', scheduled: 'Booked', arrived: 'In progress', done: x.report ? 'Reported' + (x.reportedByName ? ' by ' + x.reportedByName : '') : 'Completed' })[x.status] || x.status }]);
    F.procedures.filter(x => x.report).forEach(x => { room(40); text(x.name + ' report' + (x.images && x.images.length ? ' (' + x.images.length + ' image' + (x.images.length === 1 ? '' : 's') + ' on file)' : '') + ': ' + x.report, { size: 9, color: MUTED }); doc.moveDown(0.2); });
    doc.moveDown(0.3);
  }
  section('Prescriptions');
  if ((F.prescriptions || []).length) table(F.prescriptions, [{ label: 'Medicine', w: 0.32, get: r => r.name, bold: true }, { label: 'Directions', w: 0.3, get: r => r.directions }, { label: 'Prescribed', w: 0.18, get: r => date(r.createdAt) + (r.prescriberName ? '\n' + r.prescriberName : '') },
    { label: 'Status', w: 0.2, get: r => r.status === 'dispensed' ? 'Dispensed' + (r.dispensedPharmacy ? ', ' + r.dispensedPharmacy : '') : 'Sent to pharmacies' }]);
  else none('No prescriptions yet.');

  if ((F.upcoming || []).length) { section('Upcoming visits'); table(F.upcoming, [{ label: 'When', w: 0.3, get: u => dateTime(u.start) }, { label: 'Doctor', w: 0.3, get: u => u.clinician }, { label: 'Reason', w: 0.4, get: u => u.reason }]); }
  if ((F.careTeam || []).length) { section('Care team'); table(F.careTeam.filter(Boolean), [{ label: 'Doctor', w: 0.4, get: c => c.name, bold: true }, { label: 'Specialty', w: 0.3, get: c => c.specialty }, { label: 'Practice', w: 0.3, get: c => c.practiceName }]); }
  if ((F.documents || []).length) { section('Documents on file'); table(F.documents, [{ label: 'Document', w: 0.45, get: d => d.category }, { label: 'File', w: 0.35, get: d => d.filename }, { label: 'Uploaded', w: 0.2, get: d => date(d.uploadedAt) }]); }

  /* ---------- footer on every page ---------- */
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;   // writing inside the bottom margin must not start a new page
    const y = doc.page.height - 40;
    doc.moveTo(X, y - 6).lineTo(X + W, y - 6).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(safe('Confidential health information for ' + (p.name || 'the patient') + '. ' + (baseUrl ? baseUrl.replace(/^https?:\/\//, '') : 'Telecare Grenada')), X, y, { width: W - 60, lineBreak: false });
    doc.text('Page ' + (i - range.start + 1) + ' of ' + range.count, X + W - 60, y, { width: 60, align: 'right', lineBreak: false });
  }
  doc.end();
  return doc;
};
