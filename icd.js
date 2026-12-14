/*
 * Telecare: diagnosis coding in ICD-9-CM, ICD-10 (WHO) and ICD-11 (WHO MMS).
 * © 2026 Savvy Tech (Greg Hosten), Grenada. All rights reserved. Confidential.
 *
 * Every diagnosis is STORED as a WHO ICD-10 code (what Grenada reports to WHO). Doctors can search and
 * see codes in the system they prefer; each stored code carries its ICD-9-CM and ICD-11 equivalents.
 *
 * Data (icd/ folder):
 *   icd10-who-2019.json      WHO ICD-10 2019 categories and subcategories
 *   icd9-cm-v32.json         ICD-9-CM version 32 diagnosis codes (CMS, the final release)
 *   map-icd9.json            ICD-10 <-> ICD-9-CM, from the CMS General Equivalence Mappings (GEMs)
 *   10To11MapToOneCategory.txt, 11To10MapToOneCategory.txt
 *                            WHO's official ICD-10 <-> ICD-11 mapping tables (ICD-11 browser, Info tab,
 *                            "ICD-10 / ICD-11 mapping tables"). ICD-11 is switched on when these are present.
 */
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, 'icd');
const read = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));

const T10 = new Map(read('icd10-who-2019.json'));
const T9 = new Map(read('icd9-cm-v32.json'));
const M9 = read('map-icd9.json');
/* codes from earlier Telecare versions that were ICD-10-CM spellings, not WHO ICD-10 */
const ALIAS = { 'R51.9': 'R51', 'M54.50': 'M54.5' };
const canon = c => { c = String(c || '').trim().toUpperCase(); return ALIAS[c] || c; };

/* ---------- ICD-11 from WHO's mapping tables, when present ---------- */
const T11 = new Map(), M10to11 = new Map(), M11to10 = new Map();
function loadWhoTable(file, fn) {
  const p = path.join(DIR, file); if (!fs.existsSync(p)) return false;
  const lines = fs.readFileSync(p, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const head = lines.shift().split('\t').map(h => h.trim().toLowerCase());
  const col = name => { const n = name.toLowerCase(), i = head.findIndex(h => h === n); if (i >= 0) return i;
    const [ver, what] = n.startsWith('icd10') ? ['10', n.slice(5)] : ['11', n.slice(5)];   // tolerate small header differences between WHO releases
    return head.findIndex(h => h.includes(ver) && h.endsWith(what)); };
  lines.forEach(l => fn(l.split('\t').map(x => x.trim()), col));
  return true;
}
const dot10 = c => { c = String(c || '').replace('.', '').toUpperCase(); return c.length <= 3 ? c : c.slice(0, 3) + '.' + c.slice(3); };
const has11 = loadWhoTable('11To10MapToOneCategory.txt', (r, col) => {
  const c11 = r[col('icd11Code')], t11 = (r[col('icd11Title')] || '').replace(/^[-\s]+/, ''), c10 = r[col('icd10Code')];
  if (!c11) return;
  if (!T11.has(c11)) T11.set(c11, t11);
  if (c10 && c10 !== 'No Mapping' && T10.has(dot10(c10)) && !M11to10.has(c11)) M11to10.set(c11, dot10(c10));
});
loadWhoTable('10To11MapToOneCategory.txt', (r, col) => {
  const c10 = dot10(r[col('icd10Code')]), c11 = r[col('icd11Code')];
  if (c10 && c11 && c11 !== 'No Mapping' && T10.has(c10)) { M10to11.set(c10, c11); if (!M11to10.has(c11)) M11to10.set(c11, c10); if (!T11.has(c11)) T11.set(c11, (r[col('icd11Title')] || '').replace(/^[-\s]+/, '')); }
});
const icd11On = has11 || M10to11.size > 0;

/* ---------- lookups ---------- */
const valid = code => T10.has(canon(code));
function describe(code) {
  const c = canon(code), name = T10.get(c);
  if (!name) return null;
  const m9 = M9.from10[c], c11 = M10to11.get(c);
  return { code: c, name,
    icd9: m9 ? { code: m9[0], name: T9.get(m9[0]) || '', approx: !!m9[1] } : null,
    icd11: c11 ? { code: c11, name: T11.get(c11) || '' } : null };
}
/* turn a code in any system into the stored WHO ICD-10 code */
function toIcd10(code, system) {
  const c = String(code || '').trim().toUpperCase();
  if (system === '9') { const m = M9.from9[c] || M9.from9[c.replace(/\.?0+$/, '')]; return m ? m[0] : null; }
  if (system === '11') return M11to10.get(c) || null;
  return valid(c) ? canon(c) : null;
}
/* search by code or words in one system; returns stored ICD-10 codes with what to show */
function search(q, system = '10', limit = 30) {
  q = String(q || '').trim().toLowerCase(); if (q.length < 2) return [];
  const words = q.split(/\s+/).filter(Boolean);
  const table = system === '9' ? T9 : system === '11' ? T11 : T10;
  const hits = [];
  for (const [code, title] of table) {
    const lc = code.toLowerCase(), lt = title.toLowerCase();
    let score;
    if (lc === q || lc.replace('.', '') === q.replace('.', '')) score = 0;
    else if (lc.startsWith(q)) score = 1;
    else if (words.every(w => lt.includes(w))) score = 2 + (lt.startsWith(words[0]) ? 0 : 0.5) + lt.length / 100;   // short, plain titles first
    else continue;
    const c10 = system === '10' ? code : toIcd10(code, system);
    hits.push({ score, shown: { system, code, name: title }, code: c10 });
    if (hits.length > 4000) break;
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit).map(h => ({ ...h.shown, icd10: h.code ? describe(h.code) : null }));
}
/* how a stored code reads in a chosen system */
function shown(code, system) {
  const d = describe(code); if (!d) return { code: String(code), name: String(code), system: '10' };
  if (system === '9' && d.icd9) return { code: d.icd9.code, name: d.icd9.name, system: '9', approx: d.icd9.approx };
  if (system === '11' && d.icd11) return { code: d.icd11.code, name: d.icd11.name, system: '11' };
  return { code: d.code, name: d.name, system: '10' };
}
const SYSTEMS = () => [
  { id: '10', label: 'ICD-10 (WHO)', on: true },
  { id: '11', label: 'ICD-11 (WHO)', on: icd11On },
  { id: '9', label: 'ICD-9-CM', on: true }];

module.exports = { canon, valid, describe, toIcd10, search, shown, SYSTEMS, icd11On, counts: { icd10: T10.size, icd9: T9.size, icd11: T11.size } };
