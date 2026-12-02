/*
 * Clinical and billing reference data shared by the server and the seed.
 * Fees are in Eastern Caribbean dollars (EC$). Codes follow CPT E/M (with
 * telehealth modifier -95) and ICD-10-CM conventions.
 */
const EM_CODES = {
  '99212': { desc: 'Telehealth visit, established patient, straightforward', fee: 80 },
  '99213': { desc: 'Telehealth visit, established patient, low complexity', fee: 100 },
  '99214': { desc: 'Telehealth visit, established patient, moderate complexity', fee: 140 },
  '99215': { desc: 'Telehealth visit, established patient, high complexity', fee: 190 }
};

const ICD10 = [
  ['E11.9', 'Type 2 diabetes mellitus without complications'],
  ['I10', 'Essential (primary) hypertension'],
  ['E78.5', 'Hyperlipidaemia, unspecified'],
  ['L20.9', 'Atopic dermatitis, unspecified'],
  ['L30.9', 'Dermatitis, unspecified'],
  ['J06.9', 'Acute upper respiratory infection, unspecified'],
  ['J02.9', 'Acute pharyngitis, unspecified'],
  ['R51.9', 'Headache, unspecified'],
  ['K52.9', 'Noninfective gastroenteritis and colitis, unspecified'],
  ['N39.0', 'Urinary tract infection, site not specified'],
  ['M54.50', 'Low back pain, unspecified'],
  ['R50.9', 'Fever, unspecified'],
  ['Z76.0', 'Encounter for issue of repeat prescription'],
  // notifiable conditions (reported to the Ministry of Health automatically when a visit is signed)
  ['A90', 'Dengue fever'], ['A27.9', 'Leptospirosis, unspecified'], ['J11.1', 'Influenza-like illness'], ['U07.1', 'COVID-19'], ['A09', 'Infectious gastroenteritis and colitis']
].map(([code, name]) => ({ code, name }));

const LAB_TESTS = {
  HBA1C: { name: 'Hemoglobin A1c', items: [{ name: 'Hemoglobin A1c', unit: '%', lo: 4.0, hi: 5.6, dec: 1 }] },
  LIPID: { name: 'Lipid panel', items: [
    { name: 'Total cholesterol', unit: 'mmol/L', lo: 0, hi: 5.2, dec: 1 },
    { name: 'LDL cholesterol', unit: 'mmol/L', lo: 0, hi: 3.4, dec: 1 },
    { name: 'HDL cholesterol', unit: 'mmol/L', lo: 1.0, hi: 99, dec: 2 },
    { name: 'Triglycerides', unit: 'mmol/L', lo: 0, hi: 1.7, dec: 1 }] },
  BMP: { name: 'Basic metabolic panel', items: [
    { name: 'Sodium', unit: 'mmol/L', lo: 135, hi: 145, dec: 0 },
    { name: 'Potassium', unit: 'mmol/L', lo: 3.5, hi: 5.1, dec: 1 },
    { name: 'Creatinine', unit: 'µmol/L', lo: 45, hi: 110, dec: 0 },
    { name: 'Glucose (fasting)', unit: 'mmol/L', lo: 3.9, hi: 5.5, dec: 1 },
    { name: 'Urea', unit: 'mmol/L', lo: 2.5, hi: 7.8, dec: 1 }] },
  CBC: { name: 'Complete blood count', items: [
    { name: 'White blood cells', unit: '×10⁹/L', lo: 4.0, hi: 11.0, dec: 1 },
    { name: 'Haemoglobin', unit: 'g/L', lo: 120, hi: 160, dec: 0 },
    { name: 'Platelets', unit: '×10⁹/L', lo: 150, hi: 400, dec: 0 }] },
  TSH: { name: 'Thyroid stimulating hormone', items: [{ name: 'TSH', unit: 'mIU/L', lo: 0.4, hi: 4.0, dec: 2 }] },
  UA: { name: 'Urinalysis', items: [{ name: 'Protein', qual: true }, { name: 'Glucose', qual: true }, { name: 'Leukocytes', qual: true }] }
};

const PHARMACIES = ["St. George's Town Pharmacy", 'Grand Anse Pharmacy', 'Grenville Pharmacy', 'Gouyave Pharmacy', 'Carriacou Pharmacy'];
const INSURERS = ['Self-pay', 'Sagicor', 'Pan-American Life', 'Guardian Life', 'Massy United Insurance'];
const COVERAGE_PCT = 80; // insured patients: insurer pays 80%, patient 20%

function rangeText(it) {
  if (it.qual) return 'Negative';
  if (it.lo === 0) return '< ' + it.hi;
  if (it.hi >= 99) return '> ' + it.lo;
  return it.lo + ' – ' + it.hi;
}
function flagFor(it, v) {
  if (it.qual) return v === 'Negative' ? 'N' : 'A';
  if (v > it.hi) return 'H';
  if (v < it.lo) return 'L';
  return 'N';
}
function buildResults(key, values) {
  return LAB_TESTS[key].items.map((it, i) => ({
    name: it.name, value: values[i], unit: it.unit || '', range: rangeText(it),
    lo: it.qual ? null : it.lo, hi: it.qual ? null : (it.hi >= 99 ? null : it.hi), flag: flagFor(it, values[i])
  }));
}
/* Generates plausible results for a demo lab feed, biased by the patient's conditions. */
function simulateLab(key, patient) {
  const conds = ((patient && patient.conditions) || []).map(c => c.name.toLowerCase()).join(' ');
  const diab = /diabet/.test(conds), cardio = /hypertens|diabet|lipid/.test(conds);
  const r = (a, b) => a + Math.random() * (b - a);
  const vals = LAB_TESTS[key].items.map(it => {
    if (it.qual) return (diab && it.name === 'Glucose' && Math.random() < 0.5) ? 'Trace' : 'Negative';
    const n = it.name; let v;
    if (diab && n === 'Hemoglobin A1c') v = r(7.4, 8.9);
    else if (diab && /Glucose/.test(n)) v = r(7.2, 11.5);
    else if (cardio && n === 'Total cholesterol') v = r(5.3, 6.3);
    else if (cardio && n === 'LDL cholesterol') v = r(3.4, 4.3);
    else if (cardio && n === 'Triglycerides') v = r(1.7, 2.6);
    else if (cardio && n === 'HDL cholesterol') v = r(0.85, 1.25);
    else if (it.lo === 0) v = r(it.hi * 0.55, it.hi * 0.92);
    else if (it.hi >= 99) v = r(it.lo * 1.1, it.lo * 1.6);
    else { const span = it.hi - it.lo; v = r(it.lo + span * 0.2, it.hi - span * 0.2); }
    return Number(v.toFixed(it.dec || 0));
  });
  return buildResults(key, vals);
}

module.exports = { EM_CODES, ICD10, LAB_TESTS, PHARMACIES, INSURERS, COVERAGE_PCT, rangeText, flagFor, buildResults, simulateLab };
