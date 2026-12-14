/*
 * Linking with other EHR systems through HL7 FHIR R4 (4.0.1).
 *
 * OUT: other systems read Telecare records at /fhir/R4.
 *   - The platform owner registers each system and gives it a client ID and secret.
 *   - The system swaps those for a one-hour access token (OAuth 2.0 client credentials) at /fhir/R4/auth/token.
 *   - It can only read patients who have switched on sharing with that system in Privacy & security.
 *   - Read only. Every read is written to the audit log, so patients see it in "Who has accessed your record".
 *   - Resources: Patient, Practitioner, Encounter, Condition, AllergyIntolerance, MedicationStatement,
 *     MedicationRequest, Immunization, Observation (vital signs and released lab results), DiagnosticReport,
 *     and Patient/[id]/$everything.
 *
 * IN: a doctor on the care team imports records from another system into a chart.
 *   - From a FHIR file (Bundle JSON) the patient or the other provider supplies, or
 *   - fetched live from a connected system the owner set up with that system's FHIR address and access token.
 *   - The doctor previews everything first; nothing is added until they choose what to keep.
 *     Imported entries are marked with where they came from. Imported results arrive "to review".
 */
const crypto = require('crypto');

const ICD = require('./icd');
const ICD9 = 'http://hl7.org/fhir/sid/icd-9-cm', ICD11 = 'http://id.who.int/icd/release/11/mms';
/* one diagnosis as FHIR codings in every system we know it in */
const dxCodings = code => { const d = ICD.describe(code); if (!d) return code ? [{ system: 'http://hl7.org/fhir/sid/icd-10', code: String(code) }] : [];
  return [{ system: 'http://hl7.org/fhir/sid/icd-10', code: d.code, display: d.name }, d.icd11 && { system: ICD11, code: d.icd11.code, display: d.icd11.name }, d.icd9 && !d.icd9.approx && { system: ICD9, code: d.icd9.code, display: d.icd9.name }].filter(Boolean); };
module.exports = function setupFhir(ctx) {
  const { app, express, db, audit, str, BASE_URL, auth, only, patientFor, canTreat, activeUser, tell, SEC } = ctx;
  const FHIR_BASE = BASE_URL + '/fhir/R4';
  const MRN_SYSTEM = BASE_URL + '/fhir/sid/mrn';
  const GMDC_SYSTEM = BASE_URL + '/fhir/sid/gmdc-registration';
  const LOINC = 'http://loinc.org', UCUM = 'http://unitsofmeasure.org', ICD10 = 'http://hl7.org/fhir/sid/icd-10', CVX = 'http://hl7.org/fhir/sid/cvx';
  const MAX_IMPORT = 5 * 1024 * 1024;

  /* ---------- ids: Telecare ids look like u_3fa1..., FHIR ids may only use letters, digits, '-' and '.' ---------- */
  const fid = x => String(x).replace(/_/g, '-');
  const tid = x => String(x).replace('-', '_');
  const sub = (p, item) => fid(p.id) + '.' + fid(item.id);
  const splitSub = x => { const [a, b] = String(x).split('.'); return b ? [tid(a), tid(b)] : [null, null]; };
  const iso = t => t ? new Date(t).toISOString() : undefined;
  const ref = (type, id, display) => ({ reference: type + '/' + id, ...(display ? { display } : {}) });

  /* ---------- terminology ---------- */
  const LAB_LOINC = {
    'Hemoglobin A1c': ['4548-4', 'Hemoglobin A1c/Hemoglobin.total in Blood'],
    'Total cholesterol': ['14647-2', 'Cholesterol [Moles/volume] in Serum or Plasma'],
    'LDL cholesterol': ['22748-8', 'Cholesterol in LDL [Moles/volume] in Serum or Plasma'],
    'HDL cholesterol': ['14646-4', 'Cholesterol in HDL [Moles/volume] in Serum or Plasma'],
    'Triglycerides': ['14927-8', 'Triglyceride [Moles/volume] in Serum or Plasma'],
    'Sodium': ['2951-2', 'Sodium [Moles/volume] in Serum or Plasma'],
    'Potassium': ['2823-3', 'Potassium [Moles/volume] in Serum or Plasma'],
    'Creatinine': ['14682-9', 'Creatinine [Moles/volume] in Serum or Plasma'],
    'Glucose (fasting)': ['14771-0', 'Fasting glucose [Moles/volume] in Serum or Plasma'],
    'Urea': ['22664-7', 'Urea [Moles/volume] in Serum or Plasma'],
    'White blood cells': ['6690-2', 'Leukocytes [#/volume] in Blood by Automated count'],
    'Haemoglobin': ['718-7', 'Hemoglobin [Mass/volume] in Blood'],
    'Platelets': ['777-3', 'Platelets [#/volume] in Blood by Automated count'],
    'TSH': ['3016-3', 'Thyrotropin [Units/volume] in Serum or Plasma'],
    'Protein': ['20454-5', 'Protein [Presence] in Urine by Test strip'],
    'Glucose': ['25428-4', 'Glucose [Presence] in Urine by Test strip'],
    'Leukocytes': ['5799-2', 'Leukocyte esterase [Presence] in Urine by Test strip']
  };
  const PANEL_LOINC = { HBA1C: '4548-4', LIPID: '57698-3', BMP: '51990-0', CBC: '58410-2', TSH: '3016-3', UA: '24357-6' };
  const UCUM_OF = { '%': '%', 'mmol/L': 'mmol/L', 'µmol/L': 'umol/L', 'umol/L': 'umol/L', '×10⁹/L': '10*9/L', 'g/L': 'g/L', 'mIU/L': 'm[IU]/L', 'mm[Hg]': 'mm[Hg]', '/min': '/min', 'kg': 'kg' };
  const VACCINE_CVX = [[/influenza|flu/i, '88', 'influenza virus vaccine, unspecified formulation'], [/covid/i, '213', 'SARS-COV-2 (COVID-19) vaccine, unspecified formulation'],
    [/tetanus|\btd\b|tdap/i, '139', 'Td(adult) unspecified formulation'], [/hpv/i, '137', 'HPV, unspecified formulation'], [/hepatitis b|hep b/i, '45', 'hepatitis B vaccine, unspecified formulation'],
    [/mmr|measles/i, '03', 'measles, mumps and rubella virus vaccine'], [/pneumo/i, '109', 'pneumococcal vaccine, unspecified formulation'], [/yellow fever/i, '37', 'yellow fever vaccine']];
  const quantity = (value, unit) => { const u = UCUM_OF[unit] || unit; return { value, unit: unit || u, ...(UCUM_OF[unit] ? { system: UCUM, code: u } : {}) }; };
  const interp = flag => flag && flag !== 'N' ? [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: flag, display: { H: 'High', L: 'Low', A: 'Abnormal' }[flag] || flag }] }] : undefined;
  const cat = (code, display, system = 'http://terminology.hl7.org/CodeSystem/observation-category') => [{ coding: [{ system, code, display }] }];

  /* ---------- Telecare -> FHIR ---------- */
  const splitName = n => { const parts = String(n || '').replace(/^(Dr\.?|Mr\.?|Mrs\.?|Ms\.?)\s+/i, '').trim().split(/\s+/); return { family: parts.length > 1 ? parts.pop() : parts[0] || '', given: parts }; };
  const gender = s => ({ male: 'male', female: 'female' }[String(s || '').toLowerCase()] || (s ? 'other' : 'unknown'));
  function Patient(p) {
    const n = splitName(p.name);
    return { resourceType: 'Patient', id: fid(p.id),
      identifier: p.mrn ? [{ use: 'usual', type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'MR', display: 'Medical record number' }] }, system: MRN_SYSTEM, value: p.mrn }] : undefined,
      active: p.status !== 'disabled' && !p.disabled,
      name: [{ use: 'official', text: p.name, family: n.family, given: n.given.length ? n.given : undefined }],
      telecom: [p.phone && { system: 'phone', value: p.phone, use: 'mobile' }, p.email && { system: 'email', value: p.email }].filter(Boolean),
      gender: gender(p.sex), birthDate: /^\d{4}-\d{2}-\d{2}$/.test(p.dob || '') ? p.dob : undefined,
      address: p.address ? [{ use: 'home', text: p.address, country: 'GD' }] : undefined,
      generalPractitioner: p.primaryClinicianId ? [ref('Practitioner', fid(p.primaryClinicianId), nameOf(p.primaryClinicianId))] : undefined };
  }
  function Practitioner(u) {
    const n = splitName(u.name);
    return { resourceType: 'Practitioner', id: fid(u.id), active: activeUser(u),
      identifier: u.licenceNumber ? [{ system: GMDC_SYSTEM, value: u.licenceNumber }] : undefined,
      name: [{ use: 'official', text: u.name, family: n.family, given: n.given.length ? n.given : undefined, prefix: /^Dr\.?\s/.test(u.name || '') ? ['Dr.'] : undefined }],
      qualification: u.credentials ? [{ code: { text: u.credentials + (u.specialty ? ', ' + u.specialty : '') } }] : undefined };
  }
  const subj = p => ref('Patient', fid(p.id), p.name);
  const nameOf = id => { const u = db.get('users', id); return u ? u.name : undefined; };
  function Conditions(p) {
    return (p.conditions || []).map(c => ({ resourceType: 'Condition', id: sub(p, c),
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
      verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: 'confirmed' }] },
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'problem-list-item', display: 'Problem List Item' }] }],
      code: { coding: c.code && ICD.valid(c.code) ? dxCodings(c.code) : undefined, text: c.name },
      subject: subj(p), onsetString: c.since || undefined, note: c.source ? [{ text: 'Imported from ' + c.source }] : undefined }));
  }
  function Allergies(p) {
    return (p.allergies || []).map(a => ({ resourceType: 'AllergyIntolerance', id: sub(p, a),
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }] },
      verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification', code: 'confirmed' }] },
      code: { text: a.name }, patient: subj(p),
      reaction: a.reaction || a.severity ? [{ manifestation: [{ text: a.reaction || 'Reaction' }], severity: ['mild', 'moderate', 'severe'].includes(String(a.severity).toLowerCase()) ? String(a.severity).toLowerCase() : undefined }] : undefined }));
  }
  function MedStatements(p) {
    return (p.meds || []).map(m => ({ resourceType: 'MedicationStatement', id: sub(p, m),
      status: m.status === 'stopped' ? 'stopped' : m.status === 'completed' ? 'completed' : 'active',
      medicationCodeableConcept: { text: [m.name, m.dose].filter(Boolean).join(' ') }, subject: subj(p),
      dosage: m.freq || m.dose ? [{ text: [m.dose, m.freq].filter(Boolean).join(', ') }] : undefined }));
  }
  function MedRequests(p) {
    return db.filter('prescriptions', r => r.patientId === p.id).map(r => ({ resourceType: 'MedicationRequest', id: fid(r.id),
      status: r.status === 'cancelled' ? 'cancelled' : r.status === 'dispensed' ? 'completed' : 'active', intent: 'order',
      medicationCodeableConcept: { text: r.name }, subject: subj(p), authoredOn: iso(r.createdAt),
      requester: r.prescriberId ? ref('Practitioner', fid(r.prescriberId), nameOf(r.prescriberId)) : undefined,
      dosageInstruction: r.directions ? [{ text: r.directions }] : undefined,
      note: r.quantity ? [{ text: 'Quantity: ' + r.quantity }] : undefined }));
  }
  function Immunizations(p) {
    return (p.immunizations || []).map(i => { const m = VACCINE_CVX.find(([re]) => re.test(i.name || ''));
      return { resourceType: 'Immunization', id: sub(p, i), status: 'completed',
        vaccineCode: { coding: m ? [{ system: CVX, code: m[1], display: m[2] }] : undefined, text: i.name }, patient: subj(p),
        occurrenceDateTime: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(i.date || '') ? i.date : undefined, occurrenceString: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(i.date || '') ? undefined : (i.date || 'Unknown date'),
        primarySource: false }; });
  }
  function Vitals(p) {
    const out = [];
    (p.vitals || []).forEach(v => {
      const base = (kind, code, display, catCode = 'vital-signs') => ({ resourceType: 'Observation', id: sub(p, v) + '.' + kind, status: 'final', category: cat(catCode, catCode === 'vital-signs' ? 'Vital Signs' : 'Laboratory'),
        code: { coding: [{ system: LOINC, code, display }], text: display }, subject: subj(p), effectiveDateTime: iso(v.at),
        note: v.source === 'patient' ? [{ text: 'Reported by the patient' }] : v.source && v.source !== 'clinic' ? [{ text: 'Source: ' + v.source }] : undefined });
      if (v.sys != null && v.dia != null) out.push({ ...base('bp', '85354-9', 'Blood pressure panel with all children optional'), component: [
        { code: { coding: [{ system: LOINC, code: '8480-6', display: 'Systolic blood pressure' }] }, valueQuantity: quantity(v.sys, 'mm[Hg]') },
        { code: { coding: [{ system: LOINC, code: '8462-4', display: 'Diastolic blood pressure' }] }, valueQuantity: quantity(v.dia, 'mm[Hg]') }] });
      if (v.hr != null) out.push({ ...base('hr', '8867-4', 'Heart rate'), valueQuantity: quantity(v.hr, '/min') });
      if (v.weight != null) out.push({ ...base('wt', '29463-7', 'Body weight'), valueQuantity: quantity(v.weight, 'kg') });
      if (v.spo2 != null) { const o = base('spo2', '59408-5', 'Oxygen saturation in Arterial blood by Pulse oximetry'); o.code.coding.push({ system: LOINC, code: '2708-6', display: 'Oxygen saturation in Arterial blood' }); out.push({ ...o, valueQuantity: quantity(v.spo2, '%') }); }
      if (v.glucose != null) out.push({ ...base('glu', '14743-9', 'Glucose [Moles/volume] in Capillary blood by Glucometer', 'laboratory'), valueQuantity: quantity(v.glucose, 'mmol/L') });
    });
    return out;
  }
  /* only results the doctor has reviewed and released to the patient leave Telecare */
  const releasedLabs = p => db.filter('labs', l => l.patientId === p.id && l.status === 'released');
  function LabObservations(p) {
    const out = [];
    releasedLabs(p).forEach(l => (l.results || []).forEach((r, i) => {
      const lo = LAB_LOINC[r.name];
      const num = typeof r.value === 'number' || (!l.external && r.value !== '' && !isNaN(Number(r.value)));
      out.push({ resourceType: 'Observation', id: fid(l.id) + '.' + i, status: 'final', category: cat('laboratory', 'Laboratory'),
        code: { coding: lo ? [{ system: LOINC, code: lo[0], display: lo[1] }] : undefined, text: r.name }, subject: subj(p),
        effectiveDateTime: iso(l.resultedAt || l.orderedAt), issued: iso(l.releasedAt),
        ...(num ? { valueQuantity: quantity(Number(r.value), r.unit) } : { valueString: String(r.value) }),
        interpretation: interp(r.flag),
        referenceRange: r.range ? [{ low: r.lo != null && r.lo > 0 ? quantity(r.lo, r.unit) : undefined, high: r.hi != null ? quantity(r.hi, r.unit) : undefined, text: r.range }] : undefined });
    }));
    return out;
  }
  function Reports(p) {
    return releasedLabs(p).map(l => ({ resourceType: 'DiagnosticReport', id: fid(l.id), status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0074', code: 'LAB', display: 'Laboratory' }] }],
      code: { coding: PANEL_LOINC[l.test] ? [{ system: LOINC, code: PANEL_LOINC[l.test], display: l.name }] : undefined, text: l.name }, subject: subj(p),
      effectiveDateTime: iso(l.resultedAt || l.orderedAt), issued: iso(l.releasedAt),
      performer: l.orderedBy ? [ref('Practitioner', fid(l.orderedBy), nameOf(l.orderedBy))] : undefined,
      result: (l.results || []).map((r, i) => ref('Observation', fid(l.id) + '.' + i, r.name)), conclusion: l.comment || undefined }));
  }
  const ENC_STATUS = { scheduled: 'planned', checked_in: 'arrived', in_progress: 'in-progress', done: 'finished', cancelled: 'cancelled', no_show: 'cancelled' };
  function Encounters(p) {
    return db.filter('appointments', a => a.patientId === p.id).map(a => ({ resourceType: 'Encounter', id: fid(a.id), status: ENC_STATUS[a.status] || 'unknown',
      class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'VR', display: 'virtual' },
      type: [{ text: a.visitType || 'Video visit' }], subject: subj(p),
      participant: a.clinicianId ? [{ individual: ref('Practitioner', fid(a.clinicianId), nameOf(a.clinicianId)) }] : undefined,
      period: { start: iso(a.start), end: iso(a.completedAt || (a.start && a.duration ? a.start + a.duration * 6e4 : undefined)) },
      reasonCode: [a.reason && { text: a.reason }, ...((a.dx || []).map(c => ({ coding: dxCodings(typeof c === 'string' ? c : c.code) })))].filter(Boolean) }));
  }
  /* what the patient reported themselves in their medical history */
  const BLOOD_SNOMED = { 'A+': '278149003', 'A-': '278152006', 'B+': '278150003', 'B-': '278153001', 'AB+': '278151004', 'AB-': '278154007', 'O+': '278147001', 'O-': '278148006' };
  const RELATION_CODE = { Mother: 'MTH', Father: 'FTH', Sister: 'SIS', Brother: 'BRO', Grandmother: 'GRMTH', Grandfather: 'GRFTH', Aunt: 'AUNT', Uncle: 'UNCLE', Child: 'CHILD', Son: 'SON', Daughter: 'DAU', Cousin: 'COUSN' };
  function Reported(p) {
    const h = p.history || {}, out = [];
    if (h.bloodType) out.push({ resourceType: 'Observation', id: fid(p.id) + '.blood', status: 'final', category: cat('laboratory', 'Laboratory'),
      code: { coding: [{ system: LOINC, code: '882-1', display: 'ABO and Rh group [Type] in Blood' }], text: 'Blood type' }, subject: subj(p), effectiveDateTime: iso(h.updatedAt),
      valueCodeableConcept: { coding: BLOOD_SNOMED[h.bloodType] ? [{ system: 'http://snomed.info/sct', code: BLOOD_SNOMED[h.bloodType] }] : undefined, text: h.bloodType }, note: [{ text: 'Reported by the patient' }] });
    (h.meds || []).forEach((m, i) => out.push({ resourceType: 'MedicationStatement', id: fid(p.id) + '.hm' + i, status: 'active', medicationCodeableConcept: { text: [m.name, m.dose].filter(Boolean).join(' ') }, subject: subj(p),
      informationSource: subj(p), dosage: m.freq ? [{ text: m.freq }] : undefined, note: [{ text: 'Reported by the patient' }] }));
    return out;
  }
  function FamilyHistory(p) {
    return ((p.history || {}).family || []).map((f, i) => ({ resourceType: 'FamilyMemberHistory', id: fid(p.id) + '.fh' + i, status: 'completed', patient: subj(p),
      relationship: { coding: RELATION_CODE[f.relation] ? [{ system: 'http://terminology.hl7.org/CodeSystem/v3-RoleCode', code: RELATION_CODE[f.relation], display: f.relation }] : undefined, text: f.relation || 'Family member' },
      condition: [{ code: { text: f.condition } }] }));
  }
  const clean = o => JSON.parse(JSON.stringify(o));   // drops undefined fields
  function everything(p) {
    const docs = new Set([p.primaryClinicianId, ...db.filter('appointments', a => a.patientId === p.id).map(a => a.clinicianId), ...db.filter('prescriptions', r => r.patientId === p.id).map(r => r.prescriberId)].filter(Boolean));
    return [Patient(p), ...[...docs].map(id => db.get('users', id)).filter(Boolean).map(Practitioner), ...Encounters(p), ...Conditions(p), ...Allergies(p),
      ...MedStatements(p), ...MedRequests(p), ...Immunizations(p), ...Vitals(p), ...LabObservations(p), ...Reports(p), ...Reported(p), ...FamilyHistory(p)].map(clean);
  }
  const BY_TYPE = { Condition: Conditions, AllergyIntolerance: Allergies, MedicationStatement: p => [...MedStatements(p), ...Reported(p).filter(r => r.resourceType === 'MedicationStatement')], MedicationRequest: MedRequests, Immunization: Immunizations,
    Observation: p => [...Vitals(p), ...LabObservations(p), ...Reported(p).filter(r => r.resourceType === 'Observation')], DiagnosticReport: Reports, Encounter: Encounters, FamilyMemberHistory: FamilyHistory };
  const bundle = (resources, self) => ({ resourceType: 'Bundle', id: crypto.randomUUID(), meta: { lastUpdated: new Date().toISOString() }, type: 'searchset', total: resources.length,
    link: self ? [{ relation: 'self', url: FHIR_BASE + self }] : undefined,
    entry: resources.map(r => ({ fullUrl: FHIR_BASE + '/' + r.resourceType + '/' + r.id, resource: r, search: { mode: 'match' } })) });

  /* ---------- connected systems ---------- */
  const systems = () => db.all('systems');
  const sysView = s => ({ id: s.id, name: s.name, organization: s.organization || '', contact: s.contact || '', purpose: s.purpose || '', clientId: s.clientId, status: s.status,
    createdAt: s.createdAt, lastUsedAt: s.lastUsedAt || null, importUrl: s.importUrl || '', hasImportToken: !!s.importToken,
    sharingPatients: db.filter('users', u => u.role === 'patient' && (u.fhirShare || []).includes(s.id)).length });
  const hashSecret = x => crypto.createHash('sha256').update(String(x)).digest('hex');
  const newSecret = () => crypto.randomBytes(24).toString('base64url');
  const cleanUrl = u => { u = str(u, 300).replace(/\/+$/, ''); if (!u) return ''; let x; try { x = new URL(u); } catch { return null; }
    if (x.protocol !== 'https:' && !(x.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(x.hostname) && process.env.NODE_ENV !== 'production')) return null; return x.toString().replace(/\/+$/, ''); };

  const OWNER = only('owner');
  app.get('/api/owner/systems', auth, OWNER, (req, res) => res.json({ systems: systems().map(sysView), fhirBase: FHIR_BASE, tokenUrl: FHIR_BASE + '/auth/token' }));
  app.post('/api/owner/systems', auth, OWNER, (req, res) => {
    const b = req.body || {}, name = str(b.name, 100);
    if (!name) return res.status(400).json({ error: 'Enter the system name' });
    const importUrl = cleanUrl(b.importUrl); if (importUrl === null) return res.status(400).json({ error: 'The FHIR address must start with https://' });
    const secret = newSecret();
    const s = db.insert('systems', { id: db.id('sys'), name, organization: str(b.organization, 120), contact: str(b.contact, 160), purpose: str(b.purpose, 300),
      clientId: 'tg-' + crypto.randomBytes(8).toString('hex'), secretHash: hashSecret(secret), status: 'active', importUrl, importToken: str(b.importToken, 4000) || '',
      createdAt: Date.now(), createdBy: req.user.id });
    audit(req.user, 'Connected a health system', name);
    res.json({ system: sysView(s), clientSecret: secret, fhirBase: FHIR_BASE, tokenUrl: FHIR_BASE + '/auth/token' });
  });
  app.patch('/api/owner/systems/:id', auth, OWNER, (req, res) => {
    const s = db.get('systems', req.params.id); if (!s) return res.status(404).json({ error: 'Not found' });
    const b = req.body || {}, patch = {};
    ['name', 'organization', 'contact', 'purpose'].forEach(f => { if (b[f] != null) patch[f] = str(b[f], f === 'purpose' ? 300 : 160); });
    if (b.importUrl != null) { const u = cleanUrl(b.importUrl); if (u === null) return res.status(400).json({ error: 'The FHIR address must start with https://' }); patch.importUrl = u; }
    if (b.importToken != null && b.importToken !== '') patch.importToken = str(b.importToken, 4000);
    if (b.clearImportToken) patch.importToken = '';
    if (b.status === 'revoked' || b.status === 'active') { patch.status = b.status; if (b.status === 'revoked') dropTokens(s.id); }
    db.update('systems', s.id, patch);
    audit(req.user, b.status === 'revoked' ? 'Disconnected a health system' : b.status === 'active' ? 'Reconnected a health system' : 'Updated a health system', s.name);
    res.json({ system: sysView(s) });
  });
  app.post('/api/owner/systems/:id/secret', auth, OWNER, (req, res) => {
    const s = db.get('systems', req.params.id); if (!s) return res.status(404).json({ error: 'Not found' });
    const secret = newSecret(); db.update('systems', s.id, { secretHash: hashSecret(secret) }); dropTokens(s.id);
    audit(req.user, 'Issued a new secret for a health system', s.name);
    res.json({ clientSecret: secret });
  });
  app.get('/api/owner/systems/:id/log', auth, OWNER, (req, res) => {
    const s = db.get('systems', req.params.id); if (!s) return res.status(404).json({ error: 'Not found' });
    res.json({ entries: db.all('audit').filter(e => e.uid === s.id).slice(-200).reverse().map(e => ({ at: e.at, action: e.action, detail: e.detail })) });
  });

  /* patients choose which systems may read their record */
  app.get('/api/me/systems', auth, only('patient'), (req, res) => {
    const mine = req.user.fhirShare || [];
    res.json({ systems: systems().filter(s => s.status === 'active' || mine.includes(s.id)).map(s => ({ id: s.id, name: s.name, organization: s.organization || '', purpose: s.purpose || '', active: s.status === 'active', sharing: mine.includes(s.id) })) });
  });
  app.post('/api/me/systems/:id', auth, only('patient'), (req, res) => {
    const s = db.get('systems', req.params.id); if (!s) return res.status(404).json({ error: 'Not found' });
    const on = !!(req.body || {}).sharing, cur = new Set(req.user.fhirShare || []);
    if (on && s.status !== 'active') return res.status(400).json({ error: 'This system is no longer connected' });
    on ? cur.add(s.id) : cur.delete(s.id);
    db.update('users', req.user.id, { fhirShare: [...cur] });
    audit(req.user, on ? 'Allowed a health system to read their record' : 'Stopped sharing with a health system', s.name, { patientId: req.user.id });
    res.json({ ok: true });
  });

  /* FHIR file of a patient's record: the patient's own copy, or a doctor's export from the chart */
  app.get('/api/patients/:id/fhir', auth, only('clinician', 'patient'), (req, res) => {
    const p = patientFor(req, res); if (!p) return;
    audit(req.user, req.user.role === 'patient' ? 'Downloaded own record (FHIR)' : 'Exported record (FHIR)', p.name, { patientId: p.id });
    res.setHeader('Content-Type', 'application/fhir+json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="' + (p.name || 'patient').replace(/[^\w]+/g, '-') + '-fhir.json"');
    res.send(JSON.stringify({ ...bundle(everything(p)), type: 'collection', total: undefined, link: undefined, entry: everything(p).map(r => ({ fullUrl: FHIR_BASE + '/' + r.resourceType + '/' + r.id, resource: r })) }, null, 2));
  });

  /* ---------- the FHIR server other systems call ---------- */
  const fhirRouter = express.Router();
  const tokens = new Map();   // sha256(token) -> { systemId, exp }
  function dropTokens(sid) { for (const [k, v] of tokens) if (v.systemId === sid) tokens.delete(k); }
  const tokenLimit = SEC.limiter(30, 60e3), readLimit = SEC.limiter(300, 60e3);
  const outcome = (res, code, severity, issueCode, text) => res.status(code).type('application/fhir+json').send(JSON.stringify({ resourceType: 'OperationOutcome', issue: [{ severity, code: issueCode, diagnostics: text }] }));

  fhirRouter.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  fhirRouter.get('/metadata', (req, res) => res.type('application/fhir+json').send(JSON.stringify(capability())));
  fhirRouter.get('/.well-known/smart-configuration', (req, res) => res.json({ token_endpoint: FHIR_BASE + '/auth/token', token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
    grant_types_supported: ['client_credentials'], scopes_supported: ['system/*.read'], capabilities: ['client-confidential-symmetric'] }));
  fhirRouter.post('/auth/token', express.urlencoded({ extended: false, limit: '10kb' }), express.json({ limit: '10kb' }), (req, res) => {
    const w = tokenLimit(req.ip); if (w) { res.setHeader('Retry-After', w); return res.status(429).json({ error: 'slow_down' }); }
    let id = (req.body || {}).client_id, secret = (req.body || {}).client_secret;
    const basic = /^Basic\s+(.+)$/i.exec(req.headers.authorization || '');
    if (basic) { const [a, b] = Buffer.from(basic[1], 'base64').toString().split(':'); id = decodeURIComponent(a || ''); secret = decodeURIComponent(b || ''); }
    if ((req.body || {}).grant_type !== 'client_credentials') return res.status(400).json({ error: 'unsupported_grant_type' });
    const s = systems().find(x => x.clientId === id);
    const ok = s && secret && crypto.timingSafeEqual(Buffer.from(s.secretHash), Buffer.from(hashSecret(secret)));
    if (!ok || s.status !== 'active') { if (s) db.log(s.id, 'FHIR sign-in refused', s.status !== 'active' ? 'System is disconnected' : 'Wrong secret', { flag: 'security' }); return res.status(401).json({ error: 'invalid_client' }); }
    const token = crypto.randomBytes(32).toString('base64url');
    tokens.set(hashSecret(token), { systemId: s.id, exp: Date.now() + 36e5 });
    db.update('systems', s.id, { lastUsedAt: Date.now() });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ access_token: token, token_type: 'Bearer', expires_in: 3600, scope: 'system/*.read' });
  });
  /* everything below needs a valid token */
  fhirRouter.use((req, res, next) => {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
    const t = m && tokens.get(hashSecret(m[1]));
    if (!t || t.exp < Date.now()) { res.setHeader('WWW-Authenticate', 'Bearer realm="Telecare Grenada FHIR"'); return outcome(res, 401, 'error', 'login', 'A valid access token is required. Get one from ' + FHIR_BASE + '/auth/token'); }
    const s = db.get('systems', t.systemId);
    if (!s || s.status !== 'active') return outcome(res, 401, 'error', 'login', 'This system has been disconnected');
    const w = readLimit(s.id); if (w) { res.setHeader('Retry-After', w); return outcome(res, 429, 'error', 'throttled', 'Too many requests'); }
    if (req.method !== 'GET') return outcome(res, 405, 'error', 'not-supported', 'This server is read-only');
    req.system = s; next();
  });
  const sharing = s => db.filter('users', u => u.role === 'patient' && !u.sample && (u.fhirShare || []).includes(s.id) && u.status !== 'disabled' && !u.disabled);
  const patientById = (s, id) => { const u = db.get('users', tid(id)); return u && u.role === 'patient' && sharing(s).includes(u) ? u : null; };
  const logRead = (s, p, what) => db.log(s.id, 'FHIR read by ' + s.name, what + (p ? ': ' + p.name : ''), p ? { patientId: p.id, flag: 'fhir' } : { flag: 'fhir' });
  const send = (res, obj) => res.type('application/fhir+json').send(JSON.stringify(obj));
  const patientParam = q => { const v = q.patient || q.subject || ''; return String(v).replace(/^.*Patient\//, ''); };
  const tokenMatch = (codings, want) => { if (!want) return true; const [sys, code] = String(want).includes('|') ? String(want).split('|') : [null, want];
    return (codings || []).some(c => c.code === code && (!sys || c.system === sys)); };

  fhirRouter.get('/Patient', (req, res) => {
    const q = req.query, s = req.system;
    let list = sharing(s);
    if (q._id) list = list.filter(p => fid(p.id) === q._id);
    if (q.identifier) { const [sys, v] = String(q.identifier).includes('|') ? String(q.identifier).split('|') : [null, q.identifier]; list = list.filter(p => p.mrn === v && (!sys || sys === MRN_SYSTEM)); }
    if (q.name) list = list.filter(p => (p.name || '').toLowerCase().includes(String(q.name).toLowerCase()));
    if (q.family) list = list.filter(p => splitName(p.name).family.toLowerCase().startsWith(String(q.family).toLowerCase()));
    if (q.given) list = list.filter(p => splitName(p.name).given.join(' ').toLowerCase().includes(String(q.given).toLowerCase()));
    if (q.birthdate) list = list.filter(p => p.dob === String(q.birthdate).replace(/^eq/, ''));
    if (q.gender) list = list.filter(p => gender(p.sex) === q.gender);
    list = list.slice(0, Math.min(Number(q._count) || 50, 100));
    list.forEach(p => logRead(s, p, 'Patient search'));
    send(res, bundle(list.map(Patient).map(clean), req.originalUrl.replace(/^\/fhir\/R4/, '')));
  });
  fhirRouter.get('/Patient/:id/\\$everything', (req, res) => {
    const p = patientById(req.system, req.params.id); if (!p) return outcome(res, 404, 'error', 'not-found', 'Patient not found or not shared with this system');
    logRead(req.system, p, 'Whole record ($everything)');
    send(res, bundle(everything(p), '/Patient/' + req.params.id + '/$everything'));
  });
  fhirRouter.get('/Patient/:id', (req, res) => {
    const p = patientById(req.system, req.params.id); if (!p) return outcome(res, 404, 'error', 'not-found', 'Patient not found or not shared with this system');
    logRead(req.system, p, 'Patient details'); send(res, clean(Patient(p)));
  });
  /* a doctor is visible only if they treat at least one patient who shares with this system */
  const visibleDocs = s => { const ids = new Set(); sharing(s).forEach(p => everything(p).filter(r => r.resourceType === 'Practitioner').forEach(r => ids.add(r.id))); return ids; };
  fhirRouter.get('/Practitioner', (req, res) => {
    const ids = visibleDocs(req.system); let list = [...ids].map(i => db.get('users', tid(i))).filter(Boolean);
    if (req.query._id) list = list.filter(u => fid(u.id) === req.query._id);
    if (req.query.identifier) { const v = String(req.query.identifier).split('|').pop(); list = list.filter(u => u.licenceNumber === v); }
    if (req.query.name) list = list.filter(u => (u.name || '').toLowerCase().includes(String(req.query.name).toLowerCase()));
    send(res, bundle(list.map(Practitioner).map(clean), req.originalUrl.replace(/^\/fhir\/R4/, '')));
  });
  fhirRouter.get('/Practitioner/:id', (req, res) => {
    if (!visibleDocs(req.system).has(req.params.id)) return outcome(res, 404, 'error', 'not-found', 'Practitioner not found');
    send(res, clean(Practitioner(db.get('users', tid(req.params.id)))));
  });
  Object.entries(BY_TYPE).forEach(([type, make]) => {
    fhirRouter.get('/' + type, (req, res) => {
      const pid = patientParam(req.query);
      if (!pid) return outcome(res, 400, 'error', 'required', 'Search by patient: ' + type + '?patient=[id]');
      const p = patientById(req.system, pid); if (!p) return send(res, bundle([], req.originalUrl.replace(/^\/fhir\/R4/, '')));
      let list = make(p).map(clean);
      if (req.query.category) list = list.filter(r => (r.category || []).some(c => tokenMatch(c.coding, req.query.category)));
      if (req.query.code) list = list.filter(r => tokenMatch(((r.code || r.vaccineCode || {}).coding), req.query.code));
      if (req.query.status) list = list.filter(r => String(req.query.status).split(',').includes(r.status));
      logRead(req.system, p, type + ' search');
      send(res, bundle(list, req.originalUrl.replace(/^\/fhir\/R4/, '')));
    });
    fhirRouter.get('/' + type + '/:id', (req, res) => {
      const rid = req.params.id;
      // composite ids start with the patient id; others are looked up in their own collection
      let pId = splitSub(rid)[0];
      if (!pId) { const t = tid(rid.split('.')[0]); const o = db.get('appointments', t) || db.get('prescriptions', t) || db.get('labs', t); pId = o && o.patientId; }
      const p = pId && patientById(req.system, fid(pId)); if (!p) return outcome(res, 404, 'error', 'not-found', type + ' not found');
      const r = make(p).map(clean).find(x => x.id === rid); if (!r) return outcome(res, 404, 'error', 'not-found', type + ' not found');
      logRead(req.system, p, type); send(res, r);
    });
  });
  fhirRouter.use((req, res) => outcome(res, 404, 'error', 'not-supported', 'Not supported on this server. See ' + FHIR_BASE + '/metadata'));
  app.use('/fhir/R4', fhirRouter);

  function capability() {
    const sp = (name, type) => ({ name, type });
    const clinical = Object.keys(BY_TYPE).map(type => ({ type, interaction: [{ code: 'read' }, { code: 'search-type' }],
      searchParam: [sp('patient', 'reference'), ...(['Observation', 'Condition'].includes(type) ? [sp('category', 'token')] : []), ...(['Observation', 'DiagnosticReport', 'Condition', 'Immunization'].includes(type) ? [sp('code', 'token')] : []), sp('status', 'token')] }));
    return clean({ resourceType: 'CapabilityStatement', status: 'active', date: new Date().toISOString().slice(0, 10), publisher: 'Telecare Grenada', kind: 'instance',
      software: { name: 'Telecare Grenada', version: '5' }, implementation: { description: 'Telecare Grenada FHIR R4 API (read-only, patient-consented)', url: FHIR_BASE },
      fhirVersion: '4.0.1', format: ['json'],
      rest: [{ mode: 'server', documentation: 'Read-only. Register with the platform owner for a client ID and secret, then use the OAuth 2.0 client credentials flow. Only patients who allowed your system are visible.',
        security: { service: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/restful-security-service', code: 'SMART-on-FHIR' }] }],
          extension: [{ url: 'http://fhir-registry.smarthealthit.org/StructureDefinition/oauth-uris', extension: [{ url: 'token', valueUri: FHIR_BASE + '/auth/token' }] }] },
        resource: [
          { type: 'Patient', interaction: [{ code: 'read' }, { code: 'search-type' }], searchParam: [sp('_id', 'token'), sp('identifier', 'token'), sp('name', 'string'), sp('family', 'string'), sp('given', 'string'), sp('birthdate', 'date'), sp('gender', 'token')],
            operation: [{ name: 'everything', definition: 'http://hl7.org/fhir/OperationDefinition/Patient-everything' }] },
          { type: 'Practitioner', interaction: [{ code: 'read' }, { code: 'search-type' }], searchParam: [sp('_id', 'token'), sp('identifier', 'token'), sp('name', 'string')] },
          ...clinical] }] });
  }

  /* ======================= IMPORT: other systems -> a Telecare chart ======================= */
  const previews = new Map();   // previewId -> { by, patientId, items, source, exp }
  const asArray = x => Array.isArray(x) ? x : x == null ? [] : [x];
  const ccText = cc => cc ? (cc.text || (asArray(cc.coding).find(c => c.display) || {}).display || (asArray(cc.coding)[0] || {}).code || '') : '';
  const codeIn = (cc, system) => (asArray(cc && cc.coding).find(c => c.system === system) || {}).code;
  const isoDay = s => (s ? String(s).slice(0, 10) : '');
  const resourcesFrom = input => {
    const out = [];
    const walk = r => { if (!r || typeof r !== 'object') return; if (r.resourceType === 'Bundle') asArray(r.entry).forEach(e => walk(e && e.resource)); else if (r.resourceType) out.push(r); };
    asArray(input).forEach(walk);
    return out.slice(0, 5000);
  };
  function parse(resources, sourceName) {
    const items = [], skipped = {}, people = [];
    const add = (kind, label, detail, data, when) => items.push({ id: 'i' + items.length, kind, label: str(label, 200), detail: str(detail, 300), when: when || '', data });
    const obs = resources.filter(r => r.resourceType === 'Observation');
    resources.forEach(r => {
      switch (r.resourceType) {
        case 'Patient': { const n = asArray(r.name)[0] || {}; people.push({ name: n.text || [asArray(n.given).join(' '), n.family].filter(Boolean).join(' '), dob: r.birthDate || '', sex: r.gender || '' }); break; }
        case 'Condition': {
          const st = codeIn(r.clinicalStatus, 'http://terminology.hl7.org/CodeSystem/condition-clinical');
          if (st && !['active', 'recurrence', 'relapse'].includes(st)) { skipped['Resolved conditions'] = (skipped['Resolved conditions'] || 0) + 1; break; }
          const name = ccText(r.code); if (!name) break;
          const raw10 = codeIn(r.code, ICD10) || codeIn(r.code, 'http://hl7.org/fhir/sid/icd-10-cm') || '', raw11 = codeIn(r.code, ICD11), raw9 = codeIn(r.code, ICD9);
          const code = (raw10 && (ICD.toIcd10(raw10, '10') || ICD.toIcd10(raw10.replace(/(\.\d)\d+$/, '$1'), '10'))) || (raw11 && ICD.toIcd10(raw11, '11')) || (raw9 && ICD.toIcd10(raw9, '9')) || raw10 || '';
          add('condition', name, code ? 'ICD-10 ' + code + (raw11 && !raw10 ? ' (from ICD-11 ' + raw11 + ')' : raw9 && !raw10 ? ' (from ICD-9 ' + raw9 + ')' : '') : 'Condition', { name, code, since: isoDay(r.onsetDateTime || r.onsetString || (r.onsetPeriod || {}).start || r.recordedDate).slice(0, 4) }, isoDay(r.recordedDate || r.onsetDateTime));
          break; }
        case 'AllergyIntolerance': {
          const st = codeIn(r.clinicalStatus, 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical');
          if (st && st !== 'active') { skipped['Inactive allergies'] = (skipped['Inactive allergies'] || 0) + 1; break; }
          const name = ccText(r.code); if (!name) break;
          const rx = asArray(r.reaction)[0] || {}; const reaction = rx.description || ccText(asArray(rx.manifestation)[0]) || '';
          const sev = rx.severity || (r.criticality === 'high' ? 'severe' : '');
          add('allergy', name, [reaction, sev].filter(Boolean).join(', ') || 'Allergy', { name, reaction, severity: sev ? sev[0].toUpperCase() + sev.slice(1) : '' });
          break; }
        case 'MedicationStatement': case 'MedicationRequest': {
          if (['stopped', 'completed', 'cancelled', 'entered-in-error', 'not-taken', 'revoked'].includes(r.status)) { skipped['Past medicines'] = (skipped['Past medicines'] || 0) + 1; break; }
          let name = ccText(r.medicationCodeableConcept);
          if (!name && r.medicationReference) { const mid = String(r.medicationReference.reference || '').split('/').pop(); const m = resources.find(x => x.resourceType === 'Medication' && x.id === mid); name = (m && ccText(m.code)) || r.medicationReference.display || ''; }
          if (!name) break;
          const dose = asArray(r.dosage || r.dosageInstruction)[0] || {};
          add('med', name, dose.text || 'Medicine', { name, dose: '', freq: str(dose.text || '', 200), status: 'active' }, isoDay(r.authoredOn || r.dateAsserted));
          break; }
        case 'Immunization': {
          if (r.status && r.status !== 'completed') break;
          const name = ccText(r.vaccineCode); if (!name) break;
          const date = isoDay(r.occurrenceDateTime || r.occurrenceString || r.recorded);
          add('immunization', name, date || 'Date unknown', { name, date }, date);
          break; }
      }
    });
    /* vital signs and results */
    const lab = {}, vit = {};
    obs.forEach(o => {
      if (['entered-in-error', 'cancelled'].includes(o.status)) return;
      const when = o.effectiveDateTime || (o.effectivePeriod || {}).start || o.issued || '';
      const code = codeIn(o.code, LOINC); const cats = asArray(o.category).map(c => codeIn(c, 'http://terminology.hl7.org/CodeSystem/observation-category') || ccText(c)).join(' ');
      const vq = o.valueQuantity || {};
      const vitalKey = { '8867-4': 'hr', '29463-7': 'weight', '3141-9': 'weight', '59408-5': 'spo2', '2708-6': 'spo2', '14743-9': 'glucose', '2339-0': null, '85354-9': 'bp', '55284-4': 'bp' }[code];
      if (/vital/.test(cats) || vitalKey) {
        const k = isoDay(when) + (when ? 'T' + String(when).slice(11, 16) : '');
        const v = vit[k] || (vit[k] = { at: when ? Date.parse(when) || null : null });
        if (vitalKey === 'bp' || code === '85354-9') asArray(o.component).forEach(c => { const cc = codeIn(c.code, LOINC); if (cc === '8480-6') v.sys = (c.valueQuantity || {}).value; if (cc === '8462-4') v.dia = (c.valueQuantity || {}).value; });
        else if (vitalKey === 'weight') v.weight = vq.unit && /lb/i.test(vq.unit) ? Math.round(vq.value * 0.4536 * 10) / 10 : vq.value;
        else if (vitalKey && vq.value != null) v[vitalKey] = vitalKey === 'glucose' && /mg\/dl/i.test(vq.unit || vq.code || '') ? Math.round(vq.value / 18 * 10) / 10 : vq.value;
        else if (code === '8480-6') v.sys = vq.value; else if (code === '8462-4') v.dia = vq.value;
        return;
      }
      if (cats && !/laboratory|lab/i.test(cats)) { skipped['Other observations'] = (skipped['Other observations'] || 0) + 1; return; }
      const name = ccText(o.code); if (!name) return;
      const value = o.valueQuantity ? o.valueQuantity.value : o.valueString != null ? o.valueString : o.valueCodeableConcept ? ccText(o.valueCodeableConcept) : o.valueBoolean != null ? String(o.valueBoolean) : '';
      if (value === '' || value == null) return;
      const rr = asArray(o.referenceRange)[0] || {};
      const flag = codeIn(asArray(o.interpretation)[0], 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation') || '';
      const day = isoDay(when) || 'undated';
      (lab[day] = lab[day] || []).push({ name: str(name, 120), value: typeof value === 'number' ? value : str(value, 60), unit: str(vq.unit || '', 20),
        range: str(rr.text || [rr.low && rr.low.value, rr.high && rr.high.value].filter(x => x != null).join(' – '), 40), lo: rr.low ? rr.low.value : null, hi: rr.high ? rr.high.value : null,
        flag: ['H', 'HH', 'L', 'LL', 'A', 'AA'].includes(flag) ? flag[0] : flag === 'N' ? 'N' : '' });
    });
    Object.entries(vit).forEach(([k, v]) => {
      const parts = [v.sys != null && v.dia != null && 'BP ' + v.sys + '/' + v.dia, v.hr != null && 'Pulse ' + v.hr, v.weight != null && v.weight + ' kg', v.spo2 != null && 'O2 ' + v.spo2 + '%', v.glucose != null && 'Glucose ' + v.glucose].filter(Boolean);
      if (parts.length && v.at) add('vital', 'Vital signs', parts.join(', '), v, k.slice(0, 10));
    });
    Object.entries(lab).sort().reverse().forEach(([day, results]) => add('lab', 'Results' + (day !== 'undated' ? ' from ' + day : ''), results.length + ' result' + (results.length === 1 ? '' : 's') + ': ' + results.slice(0, 3).map(r => r.name).join(', ') + (results.length > 3 ? '…' : ''), { day, results }, day === 'undated' ? '' : day));
    return { items, skipped, people, source: sourceName };
  }
  /* mark entries the chart already has */
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function markDuplicates(p, items) {
    const have = { condition: (p.conditions || []).map(c => [norm(c.name), c.code]), allergy: (p.allergies || []).map(a => [norm(a.name)]), med: (p.meds || []).map(m => [norm(m.name).split(' ')[0]]),
      immunization: (p.immunizations || []).map(i => [norm(i.name), i.date]) };
    items.forEach(it => {
      const d = it.data;
      if (it.kind === 'condition') it.duplicate = have.condition.some(([n, c]) => n === norm(d.name) || (c && c === d.code));
      if (it.kind === 'allergy') it.duplicate = have.allergy.some(([n]) => n === norm(d.name));
      if (it.kind === 'med') it.duplicate = have.med.some(([n]) => n && n === norm(d.name).split(' ')[0]);
      if (it.kind === 'immunization') it.duplicate = have.immunization.some(([n, dt]) => n === norm(d.name) && dt === d.date);
      if (it.kind === 'vital') it.duplicate = (p.vitals || []).some(v => v.at === d.at);
      if (it.kind === 'lab') it.duplicate = db.filter('labs', l => l.patientId === p.id && l.external && l.day === d.day).length > 0;
    });
  }
  async function fetchFrom(s, remoteId) {
    const base = s.importUrl; if (!base) throw Object.assign(new Error('This system has no FHIR address for importing. Add it in Connected systems.'), { status: 400 });
    const headers = { Accept: 'application/fhir+json, application/json' }; if (s.importToken) headers.Authorization = 'Bearer ' + s.importToken;
    let total = 0;
    const get = async url => {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
      try {
        const r = await fetch(url, { headers, signal: ctl.signal, redirect: 'error' });
        const text = await r.text(); total += text.length; if (total > MAX_IMPORT) throw Object.assign(new Error('The record is too large to import in one go'), { status: 413 });
        if (!r.ok) throw Object.assign(new Error('The other system answered ' + r.status), { status: r.status === 404 ? 404 : 502, remote: r.status });
        return JSON.parse(text);
      } catch (e) { if (e.name === 'AbortError') throw Object.assign(new Error('The other system did not answer in time'), { status: 504 }); if (e instanceof SyntaxError) throw Object.assign(new Error('The other system did not send FHIR data'), { status: 502 }); throw e; }
      finally { clearTimeout(t); }
    };
    const pages = async first => { const out = []; let b = first, n = 0; while (b && n < 6) { out.push(b); const next = asArray(b.link).find(l => l.relation === 'next'); if (!next || !String(next.url).startsWith(base)) break; b = await get(next.url); n++; } return out; };
    const id = encodeURIComponent(String(remoteId).trim());
    try { return await pages(await get(base + '/Patient/' + id + '/$everything')); }
    catch (e) {
      if (e.remote === 404 && !(e.message || '').includes('Patient')) { /* fall through */ }
      if (e.status === 413 || e.status === 504) throw e;
      const out = [await get(base + '/Patient/' + id)];
      for (const t of ['Condition', 'AllergyIntolerance', 'MedicationRequest', 'MedicationStatement', 'Immunization', 'Observation']) { try { out.push(...await pages(await get(base + '/' + t + '?patient=' + id + '&_count=200'))); } catch (x) { if (x.status === 413) throw x; } }
      return out;
    }
  }
  /* sources the doctor can import from */
  app.get('/api/fhir/sources', auth, only('clinician'), (req, res) => res.json({ systems: systems().filter(s => s.status === 'active' && s.importUrl).map(s => ({ id: s.id, name: s.name, organization: s.organization || '' })) }));
  app.post('/api/patients/:id/fhir/preview', auth, only('clinician'), async (req, res) => {
    const p = patientFor(req, res, null, { write: true }); if (!p) return;
    if (!canTreat(req.user, p)) return res.status(403).json({ error: 'Only doctors on this patient\'s care team can import records' });
    const b = req.body || {};
    let resources, sourceName;
    try {
      if (b.systemId) {
        const s = db.get('systems', b.systemId); if (!s || s.status !== 'active') return res.status(404).json({ error: 'That system is not connected' });
        if (!str(b.remoteId, 120)) return res.status(400).json({ error: 'Enter the patient\'s ID in ' + s.name });
        resources = resourcesFrom(await fetchFrom(s, b.remoteId)); sourceName = s.name;
      } else if (b.bundle) {
        resources = resourcesFrom(b.bundle); sourceName = str(b.sourceName, 120) || 'FHIR file';
      } else return res.status(400).json({ error: 'Choose a FHIR file or a connected system' });
    } catch (e) { return res.status(e.status || 502).json({ error: e.message || 'Could not read the records' }); }
    if (!resources.length) return res.status(400).json({ error: 'No FHIR records were found. The file should be a FHIR R4 Bundle or resource in JSON.' });
    const parsed = parse(resources, sourceName);
    markDuplicates(p, parsed.items);
    const pv = crypto.randomBytes(12).toString('hex');
    previews.set(pv, { by: req.user.id, patientId: p.id, items: parsed.items, source: sourceName, exp: Date.now() + 20 * 6e4 });
    for (const [k, v] of previews) if (v.exp < Date.now()) previews.delete(k);
    const who = parsed.people[0];
    const mismatch = who && ((who.dob && p.dob && who.dob !== p.dob) || (who.name && norm(who.name).split(' ').pop() !== norm(p.name).split(' ').pop()));
    audit(req.user, 'Previewed records from ' + sourceName, p.name, { patientId: p.id });
    res.json({ previewId: pv, source: sourceName, items: parsed.items.map(({ data, ...x }) => x), skipped: parsed.skipped, person: who || null, mismatch: !!mismatch, count: resources.length });
  });
  app.post('/api/patients/:id/fhir/import', auth, only('clinician'), (req, res) => {
    const p = patientFor(req, res, null, { write: true }); if (!p) return;
    if (!canTreat(req.user, p)) return res.status(403).json({ error: 'Only doctors on this patient\'s care team can import records' });
    const b = req.body || {}, pv = previews.get(b.previewId);
    if (!pv || pv.by !== req.user.id || pv.patientId !== p.id || pv.exp < Date.now()) return res.status(400).json({ error: 'This preview has expired. Load the records again.' });
    const pick = new Set(asArray(b.items)); const chosen = pv.items.filter(i => pick.has(i.id));
    if (!chosen.length) return res.status(400).json({ error: 'Choose at least one item to add' });
    const src = pv.source, now = Date.now(), cid = () => db.id('c'), counts = {};
    const patch = { conditions: [...(p.conditions || [])], allergies: [...(p.allergies || [])], meds: [...(p.meds || [])], immunizations: [...(p.immunizations || [])], vitals: [...(p.vitals || [])] };
    chosen.forEach(it => {
      const d = it.data; counts[it.kind] = (counts[it.kind] || 0) + 1;
      if (it.kind === 'condition') patch.conditions.push({ id: cid(), name: d.name, code: d.code, since: d.since, source: src, importedAt: now });
      if (it.kind === 'allergy') patch.allergies.push({ id: cid(), name: d.name, reaction: d.reaction, severity: d.severity, source: src, importedAt: now });
      if (it.kind === 'med') patch.meds.push({ id: cid(), name: d.name, dose: d.dose, freq: d.freq, status: 'active', source: src, importedAt: now });
      if (it.kind === 'immunization') patch.immunizations.push({ id: cid(), name: d.name, date: d.date, source: src, importedAt: now });
      if (it.kind === 'vital') patch.vitals.push({ id: cid(), at: d.at, sys: d.sys ?? null, dia: d.dia ?? null, hr: d.hr ?? null, weight: d.weight ?? null, glucose: d.glucose ?? null, spo2: d.spo2 ?? null, source: 'Imported from ' + src });
      if (it.kind === 'lab') db.insert('labs', { id: db.id('lab'), patientId: p.id, appointmentId: null, orderedBy: req.user.id, test: 'EXTERNAL', name: 'Results from ' + src + (d.day !== 'undated' ? ' (' + d.day + ')' : ''),
        status: 'resulted', external: true, day: d.day, sourceName: src, orderedAt: Date.parse(d.day) || now, resultedAt: Date.parse(d.day) || now, releasedAt: null, results: d.results, comment: '', viewedByPatient: false });
    });
    patch.vitals.sort((a, b) => (a.at || 0) - (b.at || 0));
    db.update('users', p.id, patch);
    previews.delete(b.previewId);
    const summary = Object.entries(counts).map(([k, n]) => n + ' ' + ({ condition: 'condition', allergy: 'allergy', med: 'medicine', immunization: 'immunization', vital: 'vital-sign reading', lab: 'result set' }[k]) + (n === 1 ? '' : 's')).join(', ');
    audit(req.user, 'Imported records from ' + src, p.name + ': ' + summary, { patientId: p.id });
    tell(p.id, { title: 'Records from ' + src + ' were added to your file', body: 'Your doctor added ' + summary + '.', link: 'health', toast: false, mail: { subject: 'Records were added to your health file', lines: ['Your doctor added records from another health system to your Telecare file.', 'Sign in to see them.'] } });
    res.json({ ok: true, summary });
  });

  return { everything, parse, Patient };
};
