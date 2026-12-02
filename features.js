/**
 * Telecare Grenada: features for every kind of user (v5.33).
 *
 *  - WhatsApp and SMS reminders (Twilio), with each patient choosing how they are reached
 *  - Family accounts: a parent manages a child, an adult child manages an elderly parent
 *  - Medicine reminders and refill alerts
 *  - Queue position on the day
 *  - Feedback after visits and tests
 *  - Prescribing alerts (allergies, interactions, pregnancy, children) and abnormal vital-sign alerts
 *  - Referral letters between doctors and facilities (with a PDF letter)
 *  - Notifiable disease reporting to the Ministry of Health, and the Ministry dashboard
 *  - Government pharmacy stock, childhood vaccinations, and insurance claim export (FHIR Claim)
 *  - Personal settings: text size, contrast, simple mode, note templates, the guided tour
 *
 * Text messages and emails never contain diagnoses, medicine names or results. They say that something is due
 * and ask the person to sign in.
 */
'use strict';
const PDFDocument = require('pdfkit');

const PARISHES = ["St. George", 'St. Andrew', 'St. David', 'St. John', 'St. Mark', 'St. Patrick', 'Carriacou', 'Petite Martinique'];
const PARISH_HINTS = [
  [/petite martinique/i, 'Petite Martinique'], [/carriacou|hillsborough|l'esterre|windward|belair/i, 'Carriacou'],
  [/sauteurs|st\.? patrick|hermitage|union|mt\.? rich/i, 'St. Patrick'], [/victoria|st\.? mark/i, 'St. Mark'], [/gouyave|st\.? john|grand roy|florida/i, 'St. John'],
  [/grenville|grand bras|st\.? andrew|birchgrove|tivoli|paraclete|paradise|crochu|mt\.? carmel|mirabeau/i, 'St. Andrew'],
  [/st\.? david|westerhall|perdmontemps|vincennes|belle vue/i, 'St. David'],
  [/st\.? george|grand anse|morne jaloux|calliste|woburn|lance aux epines|true blue|point salines|happy hill|snug corner|la borie|good hope|mt\.? moritz|new hampshire|st\.? paul/i, 'St. George']
];
const parishOf = p => (p && PARISHES.includes(p.parish)) ? p.parish : ((PARISH_HINTS.find(([rx]) => rx.test((p && p.address) || '')) || [])[1] || 'Unknown');

/* ---------------- prescribing safety ---------------- */
const CLASS = {
  penicillin: /penicillin|amoxicillin|ampicillin|co-amoxiclav|augmentin|flucloxacillin|cloxacillin|piperacillin/i,
  cephalosporin: /cef|ceph/i,
  sulfonamide: /sulfa|sulpha|co-trimoxazole|bactrim|septrin|sulfamethoxazole|sulfasalazine/i,
  nsaid: /ibuprofen|diclofenac|naproxen|aspirin|ketorolac|indometh|celecoxib|mefenamic|piroxicam/i,
  opioid: /codeine|morphine|tramadol|oxycodone|pethidine/i,
  macrolide: /erythromycin|azithromycin|clarithromycin/i,
  quinolone: /ciprofloxacin|levofloxacin|moxifloxacin|ofloxacin/i,
  tetracycline: /doxycycline|tetracycline|minocycline/i
};
const ALLERGY_CLASS = [[/penicillin|amoxicillin/i, 'penicillin'], [/sulfa|sulpha|septrin|bactrim/i, 'sulfonamide'], [/aspirin|nsaid|ibuprofen|diclofenac|naproxen/i, 'nsaid'],
  [/codeine|morphine|opioid|tramadol/i, 'opioid'], [/erythromycin|azithromycin|clarithromycin|macrolide/i, 'macrolide'], [/cipro|quinolone/i, 'quinolone'], [/cephalo|cef/i, 'cephalosporin']];
const RX = {
  warfarin: /warfarin/i, ssri: /sertraline|fluoxetine|citalopram|escitalopram|paroxetine/i, tramadol: /tramadol/i, aceArb: /pril\b|sartan/i,
  ksparing: /spironolactone|amiloride|potassium chloride|slow-k|potassium/i, statin: /simvastatin|atorvastatin|lovastatin/i, macrolide: /clarithromycin|erythromycin/i,
  pde5: /sildenafil|tadalafil|vardenafil/i, nitrate: /isosorbide|nitroglycerin|glyceryl trinitrate|\bgtn\b/i, methotrexate: /methotrexate/i, trimethoprim: /trimethoprim|co-trimoxazole|septrin|bactrim/i,
  lithium: /lithium/i, thiazide: /hydrochlorothiazide|bendroflumethiazide|indapamide|chlorthalidone/i, dtg: /dolutegravir/i, cations: /calcium carbonate|ferrous|iron|antacid|magnesium|zinc/i,
  betablocker: /bisoprolol|atenolol|metoprolol|propranolol|carvedilol/i, ratelimitCcb: /verapamil|diltiazem/i, clopidogrel: /clopidogrel/i, ppi: /omeprazole|esomeprazole/i,
  digoxin: /digoxin/i, amiodarone: /amiodarone/i, azole: /fluconazole|metronidazole|ciprofloxacin|co-trimoxazole|clarithromycin|erythromycin/i,
  pregnancyAvoid: /warfarin|isotretinoin|pril\b|sartan|methotrexate|doxycycline|tetracycline|simvastatin|atorvastatin|valproate|misoprostol/i
};
const PAIRS = [
  ['warfarin', 'nsaid', 'major', 'Warfarin with an anti-inflammatory or aspirin: high risk of bleeding.'],
  ['warfarin', 'azole', 'major', 'This antibiotic or antifungal can raise the INR sharply on warfarin. Check the INR within 3 to 5 days or choose another.'],
  ['aceArb', 'ksparing', 'moderate', 'ACE inhibitor or ARB with a potassium-sparing medicine or potassium: risk of high potassium. Check potassium.'],
  ['aceArb', 'nsaid', 'moderate', 'ACE inhibitor or ARB with an anti-inflammatory can harm the kidneys, especially with a diuretic.'],
  ['ssri', 'tramadol', 'major', 'SSRI with tramadol: risk of serotonin syndrome and seizures.'],
  ['ssri', 'nsaid', 'moderate', 'SSRI with an anti-inflammatory or aspirin: higher risk of stomach bleeding. Consider a stomach protector.'],
  ['statin', 'macrolide', 'major', 'Simvastatin or atorvastatin with clarithromycin or erythromycin: risk of muscle breakdown. Pause the statin or use azithromycin.'],
  ['pde5', 'nitrate', 'major', 'Sildenafil or tadalafil with a nitrate: dangerous drop in blood pressure. Do not combine.'],
  ['methotrexate', 'trimethoprim', 'major', 'Methotrexate with trimethoprim or co-trimoxazole: risk of severe bone marrow suppression.'],
  ['lithium', 'nsaid', 'major', 'Lithium with an anti-inflammatory raises lithium levels.'], ['lithium', 'aceArb', 'major', 'Lithium with an ACE inhibitor or ARB raises lithium levels.'], ['lithium', 'thiazide', 'major', 'Lithium with a thiazide raises lithium levels.'],
  ['dtg', 'cations', 'moderate', 'Dolutegravir with calcium, iron, magnesium or antacids: take dolutegravir 2 hours before or 6 hours after them.'],
  ['betablocker', 'ratelimitCcb', 'major', 'Beta-blocker with verapamil or diltiazem: risk of very slow heart rate and heart block.'],
  ['clopidogrel', 'ppi', 'moderate', 'Clopidogrel with omeprazole or esomeprazole: clopidogrel may work less well. Prefer pantoprazole.'],
  ['digoxin', 'amiodarone', 'major', 'Digoxin with amiodarone raises digoxin levels. Halve the digoxin dose and monitor.'], ['digoxin', 'ratelimitCcb', 'major', 'Digoxin with verapamil or diltiazem raises digoxin levels.']
];
const is = (key, name) => (RX[key] || CLASS[key]).test(name);
function rxAlerts(p, drug, { ageYears, pregnant } = {}) {
  const out = [], name = String(drug || '');
  (p.allergies || []).forEach(a => {
    const an = String(a.name || '');
    const cls = (ALLERGY_CLASS.find(([rx]) => rx.test(an)) || [])[1];
    if ((an.length > 3 && name.toLowerCase().includes(an.toLowerCase())) || (cls && CLASS[cls].test(name)))
      out.push({ severity: 'major', kind: 'allergy', message: 'Allergy: ' + p.name + ' is allergic to ' + an + (a.reaction ? ' (' + a.reaction + ')' : '') + '. ' + name + ' may cause the same reaction.' });
    else if (cls === 'penicillin' && CLASS.cephalosporin.test(name)) out.push({ severity: 'moderate', kind: 'allergy', message: 'Penicillin allergy: a small risk of cross-reaction with cephalosporins.' });
  });
  const active = (p.meds || []).filter(m => m.status !== 'stopped').map(m => (m.name + ' ' + (m.dose || '')).trim()).concat(((p.history && p.history.meds) || []).map(m => m.name));
  active.forEach(m => {
    if (m.toLowerCase().split(' ')[0] === name.toLowerCase().split(' ')[0]) out.push({ severity: 'moderate', kind: 'duplicate', message: 'Already taking ' + m + '. Check this is not a duplicate.' });
    PAIRS.forEach(([a, b, sev, msg]) => { if ((is(a, name) && is(b, m)) || (is(b, name) && is(a, m))) out.push({ severity: sev, kind: 'interaction', message: msg + ' (current: ' + m + ')' }); });
  });
  if (pregnant && RX.pregnancyAvoid.test(name)) out.push({ severity: 'major', kind: 'pregnancy', message: name + ' should be avoided in pregnancy.' });
  if (ageYears != null && ageYears < 16 && /aspirin/i.test(name)) out.push({ severity: 'major', kind: 'child', message: 'Aspirin is not given to children under 16 (risk of Reye syndrome).' });
  if (ageYears != null && ageYears < 12 && /codeine|tramadol/i.test(name)) out.push({ severity: 'major', kind: 'child', message: 'Codeine and tramadol are not given to children under 12.' });
  if (ageYears != null && ageYears < 8 && CLASS.tetracycline.test(name)) out.push({ severity: 'moderate', kind: 'child', message: 'Tetracyclines can stain the teeth of children under 8.' });
  const seen = new Set(); return out.filter(x => !seen.has(x.message) && seen.add(x.message));
}
const VITAL_LIMITS = v => [
  v.sys != null && (v.sys >= 180 || v.dia >= 110) && 'Blood pressure ' + v.sys + '/' + v.dia + ' (very high)',
  v.sys != null && v.sys < 90 && 'Blood pressure ' + v.sys + '/' + v.dia + ' (low)',
  v.spo2 != null && v.spo2 < 92 && 'Oxygen ' + v.spo2 + '% (low)',
  v.hr != null && (v.hr > 120 || v.hr < 45) && 'Pulse ' + v.hr + (v.hr > 120 ? ' (fast)' : ' (slow)'),
  v.temp != null && v.temp >= 39 && 'Temperature ' + v.temp + ' °C (high fever)',
  v.glucose != null && (v.glucose < 4 || v.glucose > 20) && 'Blood sugar ' + v.glucose + ' mmol/L (' + (v.glucose < 4 ? 'low' : 'very high') + ')',
  v.rr != null && (v.rr > 28 || v.rr < 8) && 'Breathing rate ' + v.rr
].filter(Boolean);

/* ---------------- notifiable diseases (reported to the Ministry) ---------------- */
const NOTIFIABLE = [
  { key: 'dengue', code: 'A90', name: 'Dengue', rx: /^A9[01]/ }, { key: 'chik', code: 'A92.0', name: 'Chikungunya', rx: /^A92\.0/ }, { key: 'zika', code: 'A92.5', name: 'Zika', rx: /^A92\.5|^U06/ },
  { key: 'lepto', code: 'A27.9', name: 'Leptospirosis', rx: /^A27/ }, { key: 'typhoid', code: 'A01.0', name: 'Typhoid fever', rx: /^A01/ }, { key: 'tb', code: 'A15.0', name: 'Tuberculosis', rx: /^A1[5-9]/ },
  { key: 'measles', code: 'B05.9', name: 'Measles', rx: /^B05/ }, { key: 'covid', code: 'U07.1', name: 'COVID-19', rx: /^U07\.1/ }, { key: 'ili', code: 'J11.1', name: 'Influenza-like illness', rx: /^J1[01]/ },
  { key: 'gastro', code: 'A09', name: 'Infectious gastroenteritis', rx: /^A0[89]/ }, { key: 'hepa', code: 'B15.9', name: 'Hepatitis A', rx: /^B15/ }, { key: 'malaria', code: 'B54', name: 'Malaria', rx: /^B5[0-4]/ }
];
const ageGroup = dob => { if (!dob) return 'Unknown'; const a = Math.floor((Date.now() - new Date(dob)) / 3.156e10); return a < 5 ? '0-4' : a < 15 ? '5-14' : a < 25 ? '15-24' : a < 45 ? '25-44' : a < 65 ? '45-64' : '65+'; };
const ageYears = dob => dob ? Math.floor((Date.now() - new Date(dob)) / 3.156e10) : null;

/* ---------------- childhood vaccinations (typical PAHO-based schedule; the Ministry should confirm) ---------------- */
const VACCINES = [
  { key: 'penta', name: 'Pentavalent (DTP-HepB-Hib)', rx: /penta|dtp-hepb/i, doses: [2, 4, 6] },
  { key: 'polio', name: 'Polio (IPV/OPV)', rx: /polio|ipv|opv/i, doses: [2, 4, 6, 54] },
  { key: 'rota', name: 'Rotavirus', rx: /rota/i, doses: [2, 4] },
  { key: 'pcv', name: 'Pneumococcal (PCV)', rx: /pneumo|pcv/i, doses: [2, 4, 12] },
  { key: 'mmr', name: 'Measles, mumps and rubella (MMR)', rx: /mmr|measles/i, doses: [12, 18] },
  { key: 'dtbooster', name: 'DTP booster', rx: /booster/i, doses: [18, 54] },
  { key: 'hpv', name: 'HPV', rx: /hpv|papilloma/i, doses: [108] }
];
function vaccineStatus(p) {
  const months = p.dob ? (Date.now() - new Date(p.dob)) / (30.44 * 864e5) : null;
  if (months == null || months > 18 * 12) return { child: false, items: [] };
  const imms = p.immunizations || [];
  const items = [];
  VACCINES.forEach(v => {
    const given = imms.filter(i => v.rx.test(i.name || '')).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    v.doses.forEach((m, i) => {
      if (m > months + 6 && i > 0 && !given[i]) return;   // far future doses are not listed
      const due = new Date(new Date(p.dob).getTime() + m * 30.44 * 864e5);
      const done = given[i];
      const status = done ? 'done' : months >= m + 1 ? 'overdue' : months >= m - 0.5 ? 'due' : 'upcoming';
      items.push({ key: v.key, name: v.name, dose: i + 1, of: v.doses.length, dueAt: due.getTime(), status, givenOn: done ? done.date : null, lot: done ? done.lot || '' : '' });
    });
  });
  return { child: true, items, upToDate: !items.some(i => i.status === 'overdue') };
}

module.exports = function features(x) {
  const { app, db, auth, only, audit, str, tell, ping, notify, canAccess, canTreat, careTeam, nameOf, activeUser, DAY, HOSP, mailer, BASE_URL, SEC, bcrypt, BCRYPT_COST, validEmail,
    isRestricted, practiceOf, pharmacyOf, clinicianIdsOf, brief, REF, publicUser } = x;

  /* ======================================================================
     WHATSAPP AND SMS (Twilio)
     ====================================================================== */
  const TW = { sid: process.env.TWILIO_ACCOUNT_SID || '', token: process.env.TWILIO_AUTH_TOKEN || '', sms: process.env.TWILIO_SMS_FROM || '', wa: process.env.TWILIO_WHATSAPP_FROM || '' };
  const smsOn = !!(TW.sid && TW.token && TW.sms), waOn = !!(TW.sid && TW.token && TW.wa);
  function e164(phone) {
    const raw = String(phone || '').trim(), d = raw.replace(/\D/g, '');
    if (raw.startsWith('+') && d.length >= 8) return '+' + d;
    if (d.length === 7) return '+1473' + d;
    if (d.length === 10) return '+1' + d;
    if (d.length === 11 && d[0] === '1') return '+' + d;
    return null;
  }
  const channelsOf = u => ({ email: true, sms: false, whatsapp: false, ...(u.channels || {}) });
  const proxiesOf = pid => db.filter('proxies', r => r.ownerId === pid && r.active).map(r => db.get('users', r.proxyId)).filter(Boolean);
  async function twilio(from, to, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(TW.sid) + '/Messages.json', { method: 'POST', signal: ctl.signal,
        headers: { authorization: 'Basic ' + Buffer.from(TW.sid + ':' + TW.token).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ From: from, To: to, Body: body }).toString() });
      if (!r.ok) { const j = await r.json().catch(() => ({})); return { status: 'failed', error: ('Twilio ' + r.status + ': ' + (j.message || '')).slice(0, 200) }; }
      return { status: 'sent' };
    } catch (e) { return { status: 'failed', error: String(e.message || e).slice(0, 200) }; } finally { clearTimeout(t); }
  }
  /* sends a short text to a patient (or, for a child or someone who has no phone of their own, to their family members) */
  async function sendText(u, body, kind = 'Reminder') {
    if (!u || u.sample || u.demoAccount) return;
    const targets = u.dependantOf || !u.phone ? proxiesOf(u.id).map(pu => ({ pu, prefix: 'For ' + u.name.split(' ')[0] + ': ' })) : [{ pu: u, prefix: '' }];
    for (const { pu, prefix } of targets) {
      const ch = channelsOf(pu), to = e164(pu.phone), via = ch.whatsapp ? 'whatsapp' : ch.sms ? 'sms' : null;
      if (!via || !to || pu.sample || pu.demoAccount) continue;
      const text = 'Telecare Grenada: ' + prefix + body + ' ' + BASE_URL;
      const r = (via === 'whatsapp' ? waOn : smsOn) ? await twilio(via === 'whatsapp' ? 'whatsapp:' + TW.wa.replace(/^whatsapp:/, '') : TW.sms, via === 'whatsapp' ? 'whatsapp:' + to : to, text) : { status: 'not_configured' };
      db.insert('outbox', { id: db.id('em'), at: Date.now(), uid: pu.id, to: to.slice(0, -4).replace(/\d/g, '•') + to.slice(-4), subject: (via === 'whatsapp' ? 'WhatsApp' : 'SMS') + ': ' + kind, status: r.status, error: r.error || null, preview: text, channel: via });
      const box = db.all('outbox'); if (box.length > 600) box.splice(0, box.length - 500);
    }
  }
  const when = t => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Grenada' });
  const grenadaNow = () => { const d = new Date(Date.now() - 4 * 36e5); return { day: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16) }; };

  /* ======================================================================
     THE SCHEDULER: reminders, medicine times, refills, vaccinations (every minute)
     ====================================================================== */
  const dosesPerDay = d => /four times|qds|qid/i.test(d) ? 4 : /three times|tds|tid/i.test(d) ? 3 : /twice|bd|bid|morning and night/i.test(d) ? 2 : 1;
  function daysSupply(rx) {
    const q = String(rx.quantityDispensed || rx.quantity || ''), m = q.match(/(\d+)\s*day/i); if (m) return Number(m[1]);
    const n = Number((q.match(/\d+/) || [])[0]); if (!n || /ml|g\b|inhaler|bottle|cream|gel|spray/i.test(q)) return null;
    return Math.round(n / dosesPerDay(rx.directions || ''));
  }
  let ticking = false;
  async function tick() {
    if (ticking || db.isFenced()) return; ticking = true;
    try {
      const now = Date.now(), { day, hm } = grenadaNow();
      /* appointment and hospital test reminders: the day before and 2 hours before */
      const remind = async (rec, label, where, isProc) => {
        const p = db.get('users', rec.patientId); if (!p || p.sample) return;
        const left = rec.start - now;
        if (left > 2 * 36e5 && left <= 24 * 36e5 && !rec.remind24) { rec.remind24 = now; await sendText(p, 'reminder of your ' + label + ' on ' + when(rec.start) + where + '.' + (isProc ? ' Check how to prepare in the app.' : ''), 'Appointment reminder'); }
        else if (left > 0 && left <= 2 * 36e5 && !rec.remind2) { rec.remind2 = now; rec.remind24 = rec.remind24 || now; await sendText(p, 'your ' + label + ' is at ' + when(rec.start).split(', ').pop() + ' today' + where + '.', 'Appointment reminder'); }
      };
      for (const a of db.filter('appointments', a => a.status === 'scheduled' && a.start > now && a.start - now <= 24 * 36e5)) {
        await remind(a, a.visitType === 'Home visit' ? 'home visit' : 'video visit', ' with ' + nameOf(a.clinicianId), false);
      }
      for (const pr of db.filter('procedures', p => p.status === 'scheduled' && p.start > now && p.start - now <= 24 * 36e5)) {
        const f = db.get('facilities', pr.facilityId) || {};
        await remind(pr, 'hospital appointment', ' at ' + (f.name || 'the hospital'), true);
      }
      /* medicine times chosen by the patient */
      for (const u of db.filter('users', u => u.role === 'patient' && Array.isArray(u.medReminders) && u.medReminders.length)) {
        u.medSent = u.medSent || {};
        for (const m of u.medReminders) for (const t of m.times || []) {
          const k = m.name + '@' + t; if (t !== hm || u.medSent[k] === day) continue;
          u.medSent[k] = day;
          tell(u.id, { title: 'Time for your medicine: ' + m.name, body: t, link: 'health/meds', mail: false });
          await sendText(u, 'time for your ' + t + ' medicine.', 'Medicine reminder');
        }
      }
      /* refill alerts: 5 days before a dispensed supply runs out */
      for (const rx of db.filter('prescriptions', r => r.status === 'dispensed' && !r.refillAlerted && !r.sample && r.dispensedAt)) {
        const days = daysSupply(rx); if (!days || days < 7) { rx.refillAlerted = 'n/a'; continue; }
        if (now >= rx.dispensedAt + (days - 5) * DAY) {
          rx.refillAlerted = now;
          const p = db.get('users', rx.patientId); if (!p) continue;
          tell(p.id, { title: 'Running low on ' + rx.name + '?', body: 'Your supply runs out in about 5 days. Request a refill.', link: 'health/meds', mail: { subject: 'Time to request a refill', lines: ['One of your medicines will run out in about 5 days.', 'Sign in to request a refill from your doctor.'] } });
          await sendText(p, 'one of your medicines runs out in about 5 days. Request a refill in the app.', 'Refill alert');
        }
      }
      /* vaccinations due (checked once a day per child) */
      if (hm >= '09:00' && hm < '09:05') for (const p of db.filter('users', u => u.role === 'patient' && !u.sample && u.dob && ageYears(u.dob) < 18)) {
        const vs = vaccineStatus(p); p.vaxNotified = p.vaxNotified || {};
        for (const it of vs.items.filter(i => i.status === 'due' || i.status === 'overdue')) {
          const k = it.key + it.dose; if (p.vaxNotified[k]) continue; p.vaxNotified[k] = now;
          tell(p.id, { title: it.name + ' dose ' + it.dose + ' is ' + (it.status === 'overdue' ? 'overdue' : 'due'), link: 'vaccines', mail: { subject: 'A vaccination is due', lines: ['A childhood vaccination is due.', 'Sign in to see which one, and visit your health centre.'] } });
          await sendText(p, 'a childhood vaccination is due. Visit your health centre or sign in for details.', 'Vaccination reminder');
        }
      }
      db.save();
    } catch (e) { console.error('scheduler:', e.message); } finally { ticking = false; }
  }
  setInterval(tick, 60 * 1000).unref();
  setTimeout(tick, 15 * 1000).unref();

  /* ======================================================================
     PERSONAL SETTINGS: how to reach me, display, templates, tour
     ====================================================================== */
  app.put('/api/me/settings', auth, (req, res) => {
    const u = req.user, b = req.body || {};
    if (req.actor) return res.status(403).json({ error: 'Switch back to your own account to change settings' });
    if (b.channels) u.channels = { email: true, sms: !!b.channels.sms, whatsapp: !!b.channels.whatsapp };
    if (b.prefs) u.prefs = { textSize: ['normal', 'large', 'xlarge'].includes(b.prefs.textSize) ? b.prefs.textSize : 'normal', contrast: !!b.prefs.contrast, reduceMotion: !!b.prefs.reduceMotion, simple: !!b.prefs.simple };
    if (b.parish != null) u.parish = PARISHES.includes(b.parish) ? b.parish : '';
    if (b.nhiNumber != null && u.role === 'patient') u.nhiNumber = str(b.nhiNumber, 30);
    if (b.tourDone != null) u.tourDone = !!b.tourDone;
    if (Array.isArray(b.templates) && u.role === 'clinician') u.templates = b.templates.slice(0, 20).map(t => ({ name: str(t.name, 60), text: str(t.text, 4000) })).filter(t => t.name && t.text);
    db.save();
    res.json({ user: publicUser(u), messaging: { sms: smsOn, whatsapp: waOn } });
  });
  app.get('/api/me/settings', auth, (req, res) => res.json({ channels: channelsOf(req.user), prefs: req.user.prefs || {}, parish: req.user.parish || '', parishes: PARISHES, nhiNumber: req.user.nhiNumber || '',
    templates: req.user.templates || [], messaging: { sms: smsOn, whatsapp: waOn }, phone: req.user.phone || '' }));

  /* ======================================================================
     FAMILY ACCOUNTS
     ====================================================================== */
  const levelOf = r => r.level === 'view' ? 'view' : 'full';
  const familyView = (r, me) => { const o = db.get('users', r.ownerId) || {}, pr = db.get('users', r.proxyId) || {};
    const v = { id: r.id, ownerId: r.ownerId, ownerName: o.name, ownerDob: o.dob, proxyId: r.proxyId, proxyName: pr.name, relation: r.relation, level: levelOf(r), dependant: !!o.dependantOf, createdAt: r.createdAt,
      pending: !pr.passwordChangedAt && !pr.sample, signInId: pr.noEmail ? pr.email : '' };
    /* the other parents or guardians of a child, for anyone with full access to that child */
    if (me && o.dependantOf && r.proxyId === me.id && levelOf(r) === 'full')
      v.guardians = db.filter('proxies', z => z.ownerId === o.id && z.active && z.proxyId !== me.id).map(z => { const g = db.get('users', z.proxyId) || {};
        return { id: z.id, name: g.name, relation: z.relation, level: levelOf(z), pending: !g.passwordChangedAt, contact: g.noEmail ? (g.phone || '') : g.email, signInId: g.noEmail ? g.email : '' }; });
    return v; };
  app.get('/api/family', auth, only('patient'), (req, res) => {
    const me = req.actor || req.user;
    res.json({ manage: db.filter('proxies', r => r.proxyId === me.id && r.active).map(r => familyView(r, me)), managedBy: db.filter('proxies', r => r.ownerId === me.id && r.active).map(r => familyView(r, me)), actingAs: req.actor ? req.user.id : null });
  });
  app.post('/api/family/dependants', auth, only('patient'), async (req, res) => {
    if (req.actor) return res.status(403).json({ error: 'Switch back to your own account first' });
    const me = req.user, b = req.body || {}, name = str(b.name, 120), dob = str(b.dob, 10);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return res.status(400).json({ error: 'Enter the child\'s name and date of birth' });
    if (ageYears(dob) >= 18) return res.status(400).json({ error: 'Adults have their own account. Ask them to add you as a family member instead.' });
    const mrn = x.nextMrn();
    const kid = db.insert('users', { id: db.id('u'), role: 'patient', name, email: 'dep-' + mrn.toLowerCase().replace('-', '') + '@patients.telecare.gd', noEmail: true, dependantOf: me.id, passHash: await bcrypt.hash(SEC.newToken(), BCRYPT_COST),
      status: 'active', emailNotifications: false, createdAt: Date.now(), registeredBy: me.id, mrn, dob, sex: str(b.sex, 20), address: me.address || '', parish: me.parish || '', phone: '', insurer: me.insurer || 'Self-pay', policyNo: '',
      primaryClinicianId: db.get('users', b.clinicianId) && db.get('users', b.clinicianId).role === 'clinician' ? b.clinicianId : me.primaryClinicianId, conditions: [], allergies: [], meds: [], immunizations: [], vitals: [], sampleSeeded: true });
    db.insert('proxies', { id: db.id('px'), ownerId: kid.id, proxyId: me.id, relation: 'Parent or guardian', active: true, createdAt: Date.now() });
    audit(me, 'Added a child to their account', name + ' (' + mrn + ')', { patientId: kid.id });
    res.json({ child: publicUser(kid) });
  });
  /* an adult gives a family member access to their own account */
  app.post('/api/family/grant', auth, only('patient'), (req, res) => {
    if (req.actor) return res.status(403).json({ error: 'Switch back to your own account first' });
    const me = req.user, b = req.body || {}, other = db.userByEmail(str(b.email, 200));
    if (!other || other.role !== 'patient' || other.id === me.id || other.dependantOf) return res.status(404).json({ error: 'There is no Telecare patient account with that email. Ask them to sign up first.' });
    if (db.find('proxies', r => r.ownerId === me.id && r.proxyId === other.id && r.active)) return res.status(409).json({ error: 'They already have access' });
    const r = db.insert('proxies', { id: db.id('px'), ownerId: me.id, proxyId: other.id, relation: str(b.relation, 40) || 'Family member', level: b.level === 'view' ? 'view' : 'full', active: true, createdAt: Date.now() });
    audit(me, 'Gave a family member access', other.name, { patientId: me.id, flag: 'security' });
    tell(other.id, { title: me.name + ' gave you access to their Telecare account', body: 'Switch to them from the menu at the top.', link: 'family', mail: { subject: 'You can now help manage a family member\'s care', lines: [me.name + ' gave you access to their Telecare Grenada account.', 'Sign in and switch to them from the top of the screen.'] } });
    res.json({ grant: familyView(r) });
  });
  app.post('/api/family/:id/end', auth, only('patient'), (req, res) => {
    const me = req.actor || req.user, r = db.get('proxies', req.params.id);
    if (!r || !r.active || (r.ownerId !== me.id && r.proxyId !== me.id && !fullAccess(me, r.ownerId))) return res.status(404).json({ error: 'Not found' });
    const owner = db.get('users', r.ownerId);
    if (owner && owner.dependantOf && levelOf(r) === 'full' && !db.find('proxies', z => z.ownerId === owner.id && z.active && z.id !== r.id && levelOf(z) === 'full')) return res.status(400).json({ error: 'A child needs at least one parent or guardian with full access' });
    if (owner && owner.dependantOf && r.proxyId === me.id && db.filter('proxies', z => z.ownerId === owner.id && z.active).length === 1) return res.status(400).json({ error: 'A child needs at least one parent or guardian on their account' });
    r.active = false; r.endedAt = Date.now(); db.save();
    audit(me, 'Ended family access', nameOf(r.ownerId) + ' / ' + nameOf(r.proxyId), { patientId: r.ownerId, flag: 'security' });
    res.json({ ok: true });
  });
  const canActAs = (actor, targetId) => !!db.find('proxies', r => r.proxyId === actor.id && r.ownerId === targetId && r.active);
  const accessLevel = (actor, targetId) => { const r = db.find('proxies', z => z.proxyId === actor.id && z.ownerId === targetId && z.active); return r ? levelOf(r) : null; };
  const fullAccess = (actor, targetId) => accessLevel(actor, targetId) === 'full';

  /* another parent or guardian for a child. They do not need an account: one is created for them, and they get a
     one-time link to set a password (by email, or a sign-in ID and link to send by WhatsApp or SMS). "View only" lets
     them see the child's file, results and bookings; "Full" also lets them book, message the doctor and manage. */
  app.post('/api/family/:childId/guardians', auth, only('patient'), async (req, res) => {
    if (req.actor) return res.status(403).json({ error: 'Switch back to your own account first' });
    const me = req.user, child = db.get('users', req.params.childId), b = req.body || {};
    if (!child || !child.dependantOf || !fullAccess(me, child.id)) return res.status(404).json({ error: 'Child not found' });
    const name = str(b.name, 120), email = str(b.email, 200).toLowerCase(), phone = str(b.phone, 40), level = b.level === 'full' ? 'full' : 'view';
    if (!name) return res.status(400).json({ error: 'Enter their name' });
    if (email && !validEmail(email)) return res.status(400).json({ error: 'Check the email address' });
    if (!email && !e164(phone)) return res.status(400).json({ error: 'Enter their email or mobile number' });
    let g = email ? db.userByEmail(email) : null, created = false, link = null;
    if (g && g.role !== 'patient') return res.status(409).json({ error: 'That email belongs to a staff account. Use a personal email.' });
    if (g && (g.id === me.id || g.dependantOf)) return res.status(400).json({ error: 'Choose someone else' });
    if (g && db.find('proxies', z => z.ownerId === child.id && z.proxyId === g.id && z.active)) return res.status(409).json({ error: 'They already have access to ' + child.name.split(' ')[0] });
    if (!g) {
      const mrn = x.nextMrn(), noEmail = !email;
      g = db.insert('users', { id: db.id('u'), role: 'patient', name, email: email || 'guardian-' + mrn.toLowerCase().replace('-', '') + '@patients.telecare.gd', noEmail, phone, guardianOnly: true, sampleSeeded: true,
        passHash: await bcrypt.hash(SEC.newToken(), BCRYPT_COST), status: 'active', emailNotifications: !noEmail, createdAt: Date.now(), registeredBy: me.id, mrn, conditions: [], allergies: [], meds: [], immunizations: [], vitals: [],
        channels: noEmail ? { email: true, sms: false, whatsapp: true } : undefined });
      created = true;
      link = await x.inviteUser(g, me, 'to see ' + child.name.split(' ')[0] + '\'s health record');
    }
    const r = db.insert('proxies', { id: db.id('px'), ownerId: child.id, proxyId: g.id, relation: str(b.relation, 40) || 'Parent or guardian', level, active: true, createdAt: Date.now(), addedBy: me.id });
    audit(me, 'Added a parent or guardian', g.name + ' for ' + child.name + ' (' + (level === 'view' ? 'view only' : 'full access') + ')', { patientId: child.id, flag: 'security' });
    if (!created) tell(g.id, { title: me.name + ' gave you access to ' + child.name + '\'s health record', body: level === 'view' ? 'View only: their file and bookings.' : 'Full access.', link: 'family',
      mail: { subject: 'You can now see a child\'s health record', lines: [me.name + ' gave you access to ' + child.name.split(' ')[0] + '\'s Telecare Grenada record.', 'Sign in and switch to them from the top of the screen.'] } });
    else if (g.noEmail) await sendText(g, me.name + ' gave you access to ' + child.name.split(' ')[0] + '\'s health record. Sign-in ID: ' + g.email + '. Set your password with the link ' + me.name.split(' ')[0] + ' sends you.', 'Guardian invitation');
    res.json({ guardian: { id: r.id, name: g.name, level, pending: !g.passwordChangedAt }, created, inviteLink: link, signInId: g.noEmail ? g.email : '', emailed: created && !g.noEmail && mailer.configured });
  });
  app.post('/api/family/:id/level', auth, only('patient'), (req, res) => {
    if (req.actor) return res.status(403).json({ error: 'Switch back to your own account first' });
    const r = db.get('proxies', req.params.id), me = req.user;
    if (!r || !r.active || r.proxyId === me.id || !(r.ownerId === me.id || fullAccess(me, r.ownerId))) return res.status(404).json({ error: 'Not found' });
    const level = req.body && req.body.level === 'full' ? 'full' : 'view';
    r.level = level; db.save();
    audit(me, 'Changed family access', nameOf(r.proxyId) + ' for ' + nameOf(r.ownerId) + ': ' + (level === 'view' ? 'view only' : 'full access'), { patientId: r.ownerId, flag: 'security' });
    res.json({ ok: true });
  });
  app.post('/api/family/:id/resend', auth, only('patient'), async (req, res) => {
    if (req.actor) return res.status(403).json({ error: 'Switch back to your own account first' });
    const r = db.get('proxies', req.params.id), me = req.user, g = r && db.get('users', r.proxyId);
    if (!r || !r.active || !g || !(r.ownerId === me.id || fullAccess(me, r.ownerId))) return res.status(404).json({ error: 'Not found' });
    if (g.passwordChangedAt) return res.status(400).json({ error: 'They have already set up their account' });
    const link = await x.inviteUser(g, me, 'to see ' + nameOf(r.ownerId).split(' ')[0] + '\'s health record');
    res.json({ inviteLink: link, signInId: g.noEmail ? g.email : '', emailed: !g.noEmail && mailer.configured });
  });

  /* ======================================================================
     MEDICINE REMINDERS
     ====================================================================== */
  app.put('/api/me/med-reminders', auth, only('patient'), (req, res) => {
    const items = (Array.isArray((req.body || {}).items) ? req.body.items : []).slice(0, 20).map(i => ({ name: str(i.name, 100), times: (Array.isArray(i.times) ? i.times : []).filter(t => /^\d{2}:\d{2}$/.test(t)).slice(0, 6) })).filter(i => i.name && i.times.length);
    req.user.medReminders = items; db.save();
    audit(req.user, 'Updated medicine reminders', items.length + ' medicines', { patientId: req.user.id });
    res.json({ items });
  });
  app.get('/api/me/med-reminders', auth, only('patient'), (req, res) => res.json({ items: req.user.medReminders || [],
    meds: (req.user.meds || []).filter(m => m.status !== 'stopped').map(m => (m.name + ' ' + (m.dose || '')).trim()).concat(((req.user.history && req.user.history.meds) || []).map(m => m.name)) }));

  /* ======================================================================
     QUEUE ON THE DAY
     ====================================================================== */
  app.get('/api/me/queue', auth, only('patient'), (req, res) => {
    const me = req.user, t0 = new Date(Date.now() - 4 * 36e5); t0.setUTCHours(0, 0, 0, 0); const s0 = t0.getTime() + 4 * 36e5, s1 = s0 + DAY;
    const out = [];
    db.filter('appointments', a => a.patientId === me.id && a.start >= s0 && a.start < s1 && ['scheduled', 'checked_in', 'in_progress'].includes(a.status)).forEach(a => {
      if (a.status === 'checked_in') {
        const ahead = db.filter('appointments', b => b.clinicianId === a.clinicianId && b.id !== a.id && ['checked_in', 'in_progress'].includes(b.status) && b.start >= s0 && (b.status === 'in_progress' || (b.checkedInAt || 0) < (a.checkedInAt || 0))).length;
        out.push({ kind: 'visit', id: a.id, label: 'Visit with ' + nameOf(a.clinicianId), position: ahead + 1, waitMin: ahead * 20, status: a.status, start: a.start });
      } else out.push({ kind: 'visit', id: a.id, label: 'Visit with ' + nameOf(a.clinicianId), position: null, status: a.status, start: a.start });
    });
    db.filter('procedures', p => p.patientId === me.id && p.start >= s0 && p.start < s1 && ['scheduled', 'arrived'].includes(p.status)).forEach(p => {
      const svc = require('./procedures').SERVICES.find(s => s.code === p.service) || { name: p.service, minutes: 20, cap: 1 }, f = db.get('facilities', p.facilityId) || {};
      if (p.status === 'arrived') {
        const ahead = db.filter('procedures', q => q.facilityId === p.facilityId && q.service === p.service && q.status === 'arrived' && q.id !== p.id && (q.arrivedAt || 0) < (p.arrivedAt || 0)).length;
        out.push({ kind: 'test', id: p.id, label: svc.name + ' at ' + f.name, position: ahead + 1, waitMin: Math.round(ahead * svc.minutes / (svc.cap || 1)), status: p.status, start: p.start });
      } else out.push({ kind: 'test', id: p.id, label: svc.name + ' at ' + f.name, position: null, status: p.status, start: p.start });
    });
    const adm = db.find('admissions', a => a.patientId === me.id && a.status === 'admitted');
    res.json({ items: out, admission: adm ? { ward: (db.get('wards', adm.wardId) || {}).name, bed: adm.bedLabel, facility: (db.get('facilities', (db.get('wards', adm.wardId) || {}).facilityId) || {}).name, since: adm.admittedAt } : null });
  });

  /* ======================================================================
     FEEDBACK AFTER VISITS AND TESTS
     ====================================================================== */
  app.get('/api/feedback/pending', auth, only('patient'), (req, res) => {
    const me = req.user, since = Date.now() - 14 * DAY, have = new Set(db.filter('feedback', f => f.patientId === me.id).map(f => f.refId));
    const visits = db.filter('appointments', a => a.patientId === me.id && a.status === 'done' && (a.completedAt || 0) > since && !have.has(a.id)).map(a => ({ kind: 'visit', refId: a.id, label: 'Visit with ' + nameOf(a.clinicianId), at: a.completedAt }));
    const tests = db.filter('procedures', p => p.patientId === me.id && p.status === 'done' && (p.completedAt || 0) > since && !have.has(p.id)).map(p => ({ kind: 'test', refId: p.id, label: ((require('./procedures').SERVICES.find(s => s.code === p.service) || {}).name || 'Test') + ' at ' + ((db.get('facilities', p.facilityId) || {}).name || 'the hospital'), at: p.completedAt }));
    res.json({ pending: visits.concat(tests).sort((a, b) => b.at - a.at).slice(0, 3) });
  });
  app.post('/api/feedback', auth, only('patient'), (req, res) => {
    const me = req.user, b = req.body || {}, rating = Math.round(Number(b.rating));
    if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'Choose 1 to 5 stars' });
    const a = b.kind === 'visit' ? db.get('appointments', b.refId) : db.get('procedures', b.refId);
    if (!a || a.patientId !== me.id || a.status !== 'done') return res.status(404).json({ error: 'Not found' });
    if (db.find('feedback', f => f.refId === a.id)) return res.status(409).json({ error: 'Thanks, you already rated this' });
    const doc = b.kind === 'visit' ? db.get('users', a.clinicianId) : null;
    db.insert('feedback', { id: db.id('fb'), patientId: me.id, kind: b.kind === 'visit' ? 'visit' : 'test', refId: a.id, clinicianId: doc ? doc.id : null, practiceId: doc ? doc.practiceId : a.hospitalId,
      facilityId: b.kind === 'visit' ? null : a.facilityId, rating, comment: str(b.comment, 600), at: Date.now() });
    res.json({ ok: true });
  });
  function feedbackSummary(list) {
    const n = list.length, avg = n ? +(list.reduce((s, f) => s + f.rating, 0) / n).toFixed(2) : null;
    const dist = [1, 2, 3, 4, 5].map(k => list.filter(f => f.rating === k).length);
    return { count: n, average: avg, distribution: dist, recent: list.slice().sort((a, b) => b.at - a.at).filter(f => f.comment).slice(0, 15)
      .map(f => ({ at: f.at, rating: f.rating, comment: f.comment, about: f.clinicianId ? nameOf(f.clinicianId) : ((db.get('facilities', f.facilityId) || {}).name || ''), kind: f.kind })) };
  }
  app.get('/api/feedback/summary', auth, only('clinician', 'hospadmin', 'owner', 'ministry'), (req, res) => {
    const me = req.user, since = Date.now() - 90 * DAY;
    const list = db.filter('feedback', f => f.at > since && (me.role === 'owner' || me.role === 'ministry' || (me.role === 'hospadmin' ? f.practiceId === me.practiceId : f.clinicianId === me.id)));
    res.json({ ...feedbackSummary(list), scope: me.role === 'clinician' ? 'Your patients' : me.role === 'hospadmin' ? 'This hospital' : 'All of Telecare Grenada', days: 90 });
  });

  /* ======================================================================
     PRESCRIBING ALERTS AND ABNORMAL READINGS
     ====================================================================== */
  const pregnant = p => /^yes$/i.test((p.history && p.history.pregnant) || '') || (p.conditions || []).some(c => /^Z3[3-4]|pregnan/i.test((c.code || '') + ' ' + c.name));
  const alertsFor = (p, name) => rxAlerts(p, name, { ageYears: ageYears(p.dob), pregnant: pregnant(p) });
  app.post('/api/patients/:id/rx-check', auth, only('clinician'), (req, res) => {
    const p = db.get('users', req.params.id);
    if (!p || p.role !== 'patient' || !canAccess(req.user, p)) return res.status(404).json({ error: 'Patient not found' });
    const name = str((req.body || {}).name, 200);
    const stock = stockLookup(req.user, name);
    res.json({ alerts: name ? alertsFor(p, name) : [], stock });
  });
  function vitalsAlert(p, v, by) {
    const issues = VITAL_LIMITS(v); if (!issues.length) return;
    const team = [...careTeam(p)];
    team.forEach(id => tell(id, { title: 'Abnormal reading: ' + p.name, body: issues.join('; ') + (by ? ' (recorded by ' + by.name + ')' : ''), link: 'chart/' + p.id, mail: false }));
    audit(by || p, 'Abnormal reading alert', issues.join('; '), { patientId: p.id, flag: 'clinical' });
    return issues;
  }

  /* ======================================================================
     REFERRAL LETTERS
     ====================================================================== */
  const letterView = (l, me) => ({ ...l, fromName: nameOf(l.fromId), toName: nameOf(l.toId), patientName: nameOf(l.patientId), mrn: (db.get('users', l.patientId) || {}).mrn || '',
    toFacility: (db.get('facilities', l.toFacilityId) || {}).name || '', direction: me && l.toId === me.id ? 'in' : 'out' });
  app.post('/api/patients/:id/letters', auth, only('clinician', 'nurse'), (req, res) => {
    const p = db.get('users', req.params.id), me = req.user, b = req.body || {};
    if (!p || p.role !== 'patient' || !canAccess(me, p)) return res.status(404).json({ error: 'Patient not found' });
    const to = db.get('users', b.toId);
    if (!to || to.role !== 'clinician' || !activeUser(to) || to.id === me.id) return res.status(400).json({ error: 'Choose the doctor you are referring to' });
    const reason = str(b.reason, 1000); if (!reason) return res.status(400).json({ error: 'Write the reason for referral' });
    const v = (p.vitals || []).slice(-1)[0];
    const l = db.insert('letters', { id: db.id('lt'), patientId: p.id, fromId: me.id, toId: to.id, toFacilityId: to.facilityId || null, urgency: ['routine', 'soon', 'urgent'].includes(b.urgency) ? b.urgency : 'routine',
      reason, question: str(b.question, 600), status: 'sent', createdAt: Date.now(),
      snapshot: { problems: (p.conditions || []).map(c => c.name), meds: (p.meds || []).filter(m => m.status !== 'stopped').map(m => (m.name + ' ' + (m.dose || '') + ' ' + (m.freq || '')).trim()),
        allergies: (p.allergies || []).map(a => a.name + (a.reaction ? ' (' + a.reaction + ')' : '')), vitals: v ? [v.sys ? 'BP ' + v.sys + '/' + v.dia : '', v.hr ? 'HR ' + v.hr : '', v.spo2 ? 'SpO2 ' + v.spo2 + '%' : '', v.glucose ? 'Glucose ' + v.glucose : ''].filter(Boolean).join(', ') : '' } });
    if (!db.find('referrals', g => g.patientId === p.id && g.clinicianId === to.id && g.active)) db.insert('referrals', { id: db.id('ref'), type: 'referral', patientId: p.id, clinicianId: to.id, fromId: me.id, reason, active: true, createdAt: Date.now(), expiresAt: null, letterId: l.id });
    audit(me, 'Sent referral letter', p.name + ' to ' + to.name + ' (' + l.urgency + ')', { patientId: p.id });
    tell(to.id, { title: (l.urgency === 'urgent' ? 'Urgent referral: ' : 'New referral: ') + p.name, body: 'From ' + me.name, link: 'letters', mail: { subject: 'You have a new referral', lines: ['A colleague referred a patient to you on Telecare Grenada.', 'Sign in to read the referral letter.'] } });
    tell(p.id, { title: 'You were referred to ' + to.name, body: to.specialty || '', link: 'visits', mail: { subject: 'You have been referred', lines: ['Your care team referred you to another doctor.', 'Sign in for details. They or the hospital will contact you to book.'] } });
    res.json({ letter: letterView(l, me) });
  });
  app.get('/api/letters', auth, only('clinician', 'nurse'), (req, res) => {
    const me = req.user;
    res.json({ letters: db.filter('letters', l => l.toId === me.id || l.fromId === me.id).sort((a, b) => b.createdAt - a.createdAt).map(l => letterView(l, me)) });
  });
  const myLetter = (req, res) => { const l = db.get('letters', req.params.id); if (!l || (l.toId !== req.user.id && l.fromId !== req.user.id)) { res.status(404).json({ error: 'Not found' }); return null; } return l; };
  app.post('/api/letters/:id/accept', auth, only('clinician'), (req, res) => {
    const l = myLetter(req, res); if (!l) return; if (l.toId !== req.user.id) return res.status(403).json({ error: 'Only the doctor it was sent to can accept it' });
    l.status = 'accepted'; l.acceptedAt = Date.now(); db.save();
    tell(l.fromId, { title: req.user.name + ' accepted your referral for ' + nameOf(l.patientId), link: 'letters', mail: false });
    res.json({ letter: letterView(l, req.user) });
  });
  app.post('/api/letters/:id/reply', auth, only('clinician'), (req, res) => {
    const l = myLetter(req, res); if (!l) return; if (l.toId !== req.user.id) return res.status(403).json({ error: 'Only the doctor it was sent to can reply' });
    const text = str((req.body || {}).text, 4000); if (!text) return res.status(400).json({ error: 'Write your reply' });
    Object.assign(l, { status: 'replied', reply: text, repliedAt: Date.now() }); db.save();
    audit(req.user, 'Replied to referral', nameOf(l.patientId), { patientId: l.patientId });
    tell(l.fromId, { title: 'Reply to your referral for ' + nameOf(l.patientId), body: 'From ' + req.user.name, link: 'letters', mail: { subject: 'A reply to your referral', lines: ['A colleague replied to your referral.', 'Sign in to read it.'] } });
    res.json({ letter: letterView(l, req.user) });
  });
  app.get('/api/letters/:id/pdf', auth, only('clinician', 'nurse'), (req, res) => {
    const l = myLetter(req, res); if (!l) return;
    const p = db.get('users', l.patientId) || {}, from = db.get('users', l.fromId) || {}, to = db.get('users', l.toId) || {};
    const doc = new PDFDocument({ size: 'A4', margin: 56 });
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', 'inline; filename="referral-' + (p.mrn || 'letter') + '.pdf"'); res.setHeader('Cache-Control', 'no-store');
    doc.pipe(res);
    const T = '#0f766e', M = '#5b6b68';
    doc.font('Helvetica-Bold').fontSize(16).fillColor(T).text('Telecare Grenada', { continued: true }).font('Helvetica').fillColor(M).fontSize(11).text('   Referral letter');
    doc.moveDown(0.8).fillColor('#13201e').fontSize(10);
    doc.text(new Date(l.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));
    doc.moveDown(0.6).font('Helvetica-Bold').text('To: ').font('Helvetica').text(to.name + (to.specialty ? ', ' + to.specialty : '') + (l.toFacilityId ? ', ' + ((db.get('facilities', l.toFacilityId) || {}).name || '') : ''));
    doc.font('Helvetica-Bold').text('From: ').font('Helvetica').text(from.name + (from.specialty ? ', ' + from.specialty : '') + (from.title ? ' (' + from.title + ')' : ''));
    doc.moveDown(0.6).font('Helvetica-Bold').text('Patient: ').font('Helvetica').text(p.name + ', ' + (p.mrn || '') + (p.dob ? ', born ' + p.dob : '') + (p.sex ? ', ' + p.sex : ''));
    doc.font('Helvetica-Bold').text('Urgency: ').font('Helvetica').text({ routine: 'Routine', soon: 'Soon (within 2 weeks)', urgent: 'Urgent' }[l.urgency]);
    doc.moveDown(0.8).font('Helvetica-Bold').text('Reason for referral').font('Helvetica').text(l.reason);
    if (l.question) doc.moveDown(0.5).font('Helvetica-Bold').text('Question for you').font('Helvetica').text(l.question);
    const s = l.snapshot || {};
    doc.moveDown(0.8).font('Helvetica-Bold').text('Summary at the time of referral');
    doc.font('Helvetica').text('Problems: ' + (s.problems && s.problems.length ? s.problems.join('; ') : 'none recorded'));
    doc.text('Medicines: ' + (s.meds && s.meds.length ? s.meds.join('; ') : 'none recorded'));
    doc.text('Allergies: ' + (s.allergies && s.allergies.length ? s.allergies.join('; ') : 'none known'));
    if (s.vitals) doc.text('Latest readings: ' + s.vitals);
    if (l.reply) doc.moveDown(0.8).font('Helvetica-Bold').text('Reply from ' + to.name + ' (' + new Date(l.repliedAt).toLocaleDateString('en-GB') + ')').font('Helvetica').text(l.reply);
    doc.moveDown(1.2).fontSize(8.5).fillColor(M).text('Confidential health information. Generated by Telecare Grenada.');
    doc.end();
    audit(req.user, 'Opened referral letter PDF', p.name, { patientId: p.id });
  });

  /* ======================================================================
     NOTIFIABLE DISEASES
     ====================================================================== */
  function reportCase(p, code, by, { source = 'auto', onset, notes } = {}) {
    const n = NOTIFIABLE.find(z => z.rx.test(code)); if (!n || !p) return null;
    if (db.find('cases', c => c.patientId === p.id && c.condition === n.key && c.reportedAt > Date.now() - 14 * DAY)) return null;
    const org = by ? (by.facilityId && db.get('facilities', by.facilityId)) || practiceOf(by) : null;
    const c = db.insert('cases', { id: db.id('cs'), patientId: p.id, condition: n.key, conditionName: n.name, code, onset: onset || new Date().toISOString().slice(0, 10), reportedAt: Date.now(), reportedBy: by ? by.id : null,
      reporter: by ? by.name : '', where: org ? org.name : '', parish: parishOf(p), ageGroup: ageGroup(p.dob), sex: p.sex || '', status: 'reported', source, notes: str(notes, 600), sample: !!p.sample });
    audit(by, 'Reported notifiable disease', n.name + ' (' + parishOf(p) + ')', { patientId: p.id, flag: 'clinical' });
    db.filter('users', u => u.role === 'ministry' && activeUser(u)).forEach(u => tell(u.id, { title: 'New ' + n.name + ' report from ' + c.parish, link: 'cases', mail: false }));
    return c;
  }
  function onVisitSigned(a, p, doc) { (a.dx || []).forEach(code => reportCase(p, code, doc)); }
  app.post('/api/patients/:id/notifiable', auth, only('clinician'), (req, res) => {
    const p = db.get('users', req.params.id), b = req.body || {};
    if (!p || p.role !== 'patient' || !canAccess(req.user, p)) return res.status(404).json({ error: 'Patient not found' });
    const n = NOTIFIABLE.find(z => z.key === b.condition); if (!n) return res.status(400).json({ error: 'Choose the condition' });
    const c = reportCase(p, n.code, req.user, { source: 'manual', onset: /^\d{4}-\d{2}-\d{2}$/.test(b.onset || '') ? b.onset : undefined, notes: b.notes });
    if (!c) return res.status(409).json({ error: 'This patient already has a ' + n.name + ' report in the last 14 days' });
    res.json({ case: { id: c.id, condition: c.conditionName, parish: c.parish } });
  });
  app.get('/api/notifiable', auth, (req, res) => res.json({ conditions: NOTIFIABLE.map(n => ({ key: n.key, name: n.name })) }));

  /* ======================================================================
     MINISTRY OF HEALTH (role 'ministry': totals and trends only, no patient names)
     ====================================================================== */
  const MIN = only('ministry', 'owner');
  const small = n => n > 0 && n < 5 ? '<5' : n;   // small numbers hidden to protect privacy
  const weekStart = t => { const d = new Date(t - 4 * 36e5); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.getTime() + 4 * 36e5; };
  app.get('/api/ministry/overview', auth, MIN, (req, res) => {
    const now = Date.now(), d30 = now - 30 * DAY, W = 12, w0 = weekStart(now) - (W - 1) * 7 * DAY;
    const patients = db.filter('users', u => u.role === 'patient');
    const appts = db.all('appointments'), done30 = appts.filter(a => a.status === 'done' && (a.completedAt || 0) >= d30);
    const waits = done30.filter(a => a.createdAt && a.start > a.createdAt).map(a => (a.start - a.createdAt) / DAY);
    const procs = db.all('procedures'), reported = procs.filter(p => p.status === 'done' && p.completedAt >= d30 && p.createdAt);
    const tat = reported.map(p => (p.completedAt - (p.start || p.createdAt)) / 36e5).filter(h => h >= 0);
    const cases = db.all('cases').filter(c => c.reportedAt >= w0);
    const weeks = [...Array(W)].map((_, i) => w0 + i * 7 * DAY);
    const series = key => weeks.map(w => cases.filter(c => (!key || c.condition === key) && c.reportedAt >= w && c.reportedAt < w + 7 * DAY).length);
    const condKeys = [...new Set(cases.map(c => c.condition))];
    const kids = patients.filter(p => p.dob && ageYears(p.dob) < 6), cov = kids.map(vaccineStatus).filter(v => v.child);
    const wards = db.all('wards'), beds = wards.reduce((s, w) => s + w.beds.length, 0), occupied = db.filter('admissions', a => a.status === 'admitted').length;
    const stock = db.all('stock'), out = stock.filter(s => s.qty <= 0).length, low = stock.filter(s => s.qty > 0 && s.qty <= (s.reorder || 0)).length, expiring = stock.filter(s => s.expiry && new Date(s.expiry).getTime() < now + 60 * DAY).length;
    const fb = db.filter('feedback', f => f.at >= now - 90 * DAY);
    const dxCount = {}; done30.forEach(a => (a.dx || []).forEach(c => { dxCount[c] = (dxCount[c] || 0) + 1; }));
    const icdName = c => (REF.ICD10.find(z => z.code === c) || {}).name || (require('./specialties').ICD[c]) || c;
    const parishRows = PARISHES.map(pa => {
      const pp = patients.filter(p => parishOf(p) === pa), ids = new Set(pp.map(p => p.id));
      const cv = pp.filter(p => p.dob && ageYears(p.dob) < 6).map(vaccineStatus).filter(v => v.child);
      return { parish: pa, patients: pp.length, visits30: done30.filter(a => ids.has(a.patientId)).length, cases12w: small(cases.filter(c => c.parish === pa).length),
        dengue12w: small(cases.filter(c => c.parish === pa && c.condition === 'dengue').length), coverage: cv.length ? Math.round(100 * cv.filter(v => v.upToDate).length / cv.length) : null };
    });
    res.json({
      kpis: { patients: patients.length, visits30: done30.length, telehealth30: done30.filter(a => a.visitType !== 'Home visit').length, home30: done30.filter(a => a.visitType === 'Home visit').length,
        waitDays: waits.length ? +(waits.reduce((s, x) => s + x, 0) / waits.length).toFixed(1) : null, tests30: reported.length, turnaroundHours: tat.length ? Math.round(tat.reduce((s, x) => s + x, 0) / tat.length) : null,
        beds, occupied, occupancy: beds ? Math.round(100 * occupied / beds) : null, stockOut: out, stockLow: low, expiring, coverage: cov.length ? Math.round(100 * cov.filter(v => v.upToDate).length / cov.length) : null, children: cov.length,
        satisfaction: fb.length ? +(fb.reduce((s, f) => s + f.rating, 0) / fb.length).toFixed(1) : null, feedback: fb.length, cases12w: cases.length },
      weeks, casesByWeek: series(null), byCondition: condKeys.map(k => ({ key: k, name: (NOTIFIABLE.find(n => n.key === k) || {}).name || k, total: cases.filter(c => c.condition === k).length, weekly: series(k) })).sort((a, b) => b.total - a.total),
      visitsByWeek: weeks.map(w => appts.filter(a => a.status === 'done' && a.completedAt >= w && a.completedAt < w + 7 * DAY).length),
      parishes: parishRows, topDiagnoses: Object.entries(dxCount).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([code, n]) => ({ code, name: icdName(code), count: n })),
      demoFigures: db.demo, smallNumbers: 'Counts from 1 to 4 are shown as <5 to protect privacy.' });
  });
  app.get('/api/ministry/cases', auth, MIN, (req, res) => {
    const since = Date.now() - 84 * DAY;
    res.json({ cases: db.filter('cases', c => c.reportedAt >= since).sort((a, b) => b.reportedAt - a.reportedAt).slice(0, 300).map(c => {
      const p = c.patientId ? db.get('users', c.patientId) : null;
      return { id: c.id, condition: c.conditionName, reportedAt: c.reportedAt, onset: c.onset, parish: c.parish, ageGroup: c.ageGroup, sex: c.sex, where: c.where, reporter: c.reporter, status: c.status, source: c.source,
        ref: p ? (p.mrn || '') + ' ' + (p.name || '').split(' ').map(w => w[0]).join('') : 'Historical report', notes: c.notes || '' }; }), conditions: NOTIFIABLE.map(n => ({ key: n.key, name: n.name })) });
  });
  app.post('/api/ministry/cases/:id', auth, only('ministry'), (req, res) => {
    const c = db.get('cases', req.params.id); if (!c) return res.status(404).json({ error: 'Not found' });
    if (['reported', 'investigating', 'confirmed', 'ruled_out'].includes((req.body || {}).status)) c.status = req.body.status;
    db.save(); audit(req.user, 'Updated case status', c.conditionName + ' ' + c.status); res.json({ ok: true });
  });
  /* weekly counts by condition and parish, for CARPHA / regional surveillance returns */
  app.get('/api/ministry/cases.csv', auth, MIN, (req, res) => {
    const since = Date.now() - 84 * DAY, rows = {};
    db.filter('cases', c => c.reportedAt >= since).forEach(c => { const wk = new Date(weekStart(c.reportedAt) - 4 * 36e5).toISOString().slice(0, 10), k = [wk, c.conditionName, c.parish, c.ageGroup, c.sex].join('|'); rows[k] = (rows[k] || 0) + 1; });
    const csv = ['week_starting,condition,parish,age_group,sex,cases'].concat(Object.entries(rows).sort().map(([k, n]) => k.split('|').map(v => '"' + v.replace(/"/g, '""') + '"').join(',') + ',' + n)).join('\n');
    res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', 'attachment; filename="notifiable-weekly-counts.csv"'); res.send(csv);
    audit(req.user, 'Exported notifiable disease counts', '12 weeks');
  });

  /* ======================================================================
     GOVERNMENT PHARMACY STOCK
     ====================================================================== */
  const govPharm = u => u && u.role === 'pharmacist' && (pharmacyOf(u) || {}).government ? pharmacyOf(u) : null;
  const GOV = (req, res, next) => govPharm(req.user) ? next() : res.status(403).json({ error: 'Stock is kept by the government pharmacy' });
  const stockView = s => ({ ...s, status: s.qty <= 0 ? 'out' : s.qty <= (s.reorder || 0) ? 'low' : 'ok', expiringSoon: !!(s.expiry && new Date(s.expiry).getTime() < Date.now() + 60 * DAY) });
  const firstWord = n => String(n || '').toLowerCase().split(/[\s/]+/)[0];
  const matchStock = (pharmacyId, name) => db.filter('stock', s => s.pharmacyId === pharmacyId).find(s => firstWord(name) && firstWord(s.name) === firstWord(name));
  function stockLookup(u, name) {
    const pr = u && u.practiceId && db.get('practices', u.practiceId); if (!pr || pr.kind !== 'hospital' || !pr.pharmacyId || !name) return null;
    const s = matchStock(pr.pharmacyId, name); if (!s) return { status: 'unknown', pharmacy: (db.get('pharmacies', pr.pharmacyId) || {}).name };
    const v = stockView(s); return { status: v.status, qty: s.qty, unit: s.unit, name: s.name + (s.strength ? ' ' + s.strength : ''), pharmacy: (db.get('pharmacies', pr.pharmacyId) || {}).name };
  }
  app.get('/api/stock/lookup', auth, only('clinician'), (req, res) => res.json({ stock: stockLookup(req.user, str(req.query.q, 100)) }));
  app.get('/api/pharmacy/stock', auth, only('pharmacist'), GOV, (req, res) => res.json({ items: db.filter('stock', s => s.pharmacyId === req.user.pharmacyId).sort((a, b) => a.name.localeCompare(b.name)).map(stockView) }));
  app.post('/api/pharmacy/stock', auth, only('pharmacist'), GOV, (req, res) => {
    const b = req.body || {}, name = str(b.name, 80); if (!name) return res.status(400).json({ error: 'Enter the medicine name' });
    const s = db.insert('stock', { id: db.id('st'), pharmacyId: req.user.pharmacyId, name, strength: str(b.strength, 40), form: str(b.form, 30) || 'tablets', unit: str(b.unit, 20) || 'tablets',
      qty: Math.max(0, Math.round(Number(b.qty) || 0)), reorder: Math.max(0, Math.round(Number(b.reorder) || 0)), expiry: /^\d{4}-\d{2}-\d{2}$/.test(b.expiry || '') ? b.expiry : '', updatedAt: Date.now(), log: [] });
    audit(req.user, 'Added stock item', name); res.json({ item: stockView(s) });
  });
  app.post('/api/pharmacy/stock/:id/adjust', auth, only('pharmacist'), GOV, (req, res) => {
    const s = db.get('stock', req.params.id), b = req.body || {}; if (!s || s.pharmacyId !== req.user.pharmacyId) return res.status(404).json({ error: 'Not found' });
    const delta = Math.round(Number(b.delta) || 0); if (!delta && b.expiry == null && b.reorder == null) return res.status(400).json({ error: 'Enter how many were received or removed' });
    s.qty = Math.max(0, s.qty + delta); if (b.expiry != null && /^\d{4}-\d{2}-\d{2}$/.test(b.expiry)) s.expiry = b.expiry; if (b.reorder != null) s.reorder = Math.max(0, Math.round(Number(b.reorder) || 0));
    s.log = (s.log || []).concat({ at: Date.now(), by: req.user.name, delta, reason: str(b.reason, 120) }).slice(-30); s.updatedAt = Date.now(); db.save();
    audit(req.user, delta > 0 ? 'Received stock' : delta < 0 ? 'Removed stock' : 'Updated stock item', s.name + ' ' + (delta > 0 ? '+' : '') + delta + (b.reason ? ' (' + str(b.reason, 120) + ')' : ''));
    res.json({ item: stockView(s) });
  });
  function onDispensed(rx, pharmacist) {
    const ph = govPharm(pharmacist); if (!ph) return;
    const s = matchStock(ph.id, rx.name); if (!s) return;
    const n = Number((String(rx.quantityDispensed || rx.quantity || '').match(/\d+/) || [])[0]) || 1;
    s.qty = Math.max(0, s.qty - (/(ml|g|inhaler|bottle|spray)/i.test(rx.quantity || '') ? 1 : n));
    s.log = (s.log || []).concat({ at: Date.now(), by: pharmacist.name, delta: -n, reason: 'Dispensed' }).slice(-30); s.updatedAt = Date.now(); db.save();
  }

  /* ======================================================================
     VACCINATIONS
     ====================================================================== */
  app.get('/api/me/vaccines', auth, only('patient'), (req, res) => res.json({ ...vaccineStatus(req.user), schedule: VACCINES.map(v => ({ name: v.name, months: v.doses })), note: 'Based on a typical PAHO childhood schedule. Your health centre will confirm.' }));
  app.get('/api/patients/:id/vaccines', auth, only('clinician', 'nurse'), (req, res) => {
    const p = db.get('users', req.params.id); if (!p || p.role !== 'patient' || !canAccess(req.user, p)) return res.status(404).json({ error: 'Patient not found' });
    res.json({ ...vaccineStatus(p), vaccines: VACCINES.map(v => ({ key: v.key, name: v.name, doses: v.doses.length })) });
  });
  app.post('/api/patients/:id/vaccinations', auth, only('clinician', 'nurse'), (req, res) => {
    const p = db.get('users', req.params.id), b = req.body || {}, me = req.user;
    if (!p || p.role !== 'patient' || !canAccess(me, p)) return res.status(404).json({ error: 'Patient not found' });
    const v = VACCINES.find(z => z.key === b.vaccine); const name = v ? v.name : str(b.name, 80);
    if (!name) return res.status(400).json({ error: 'Choose the vaccine' });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : new Date(Date.now() - 4 * 36e5).toISOString().slice(0, 10);
    p.immunizations = (p.immunizations || []).concat({ id: db.id('c'), name, date, lot: str(b.lot, 40), site: str(b.site, 40), by: me.name, facility: (db.get('facilities', me.facilityId) || {}).name || '' }); db.save();
    audit(me, 'Recorded vaccination', name + ' for ' + p.name, { patientId: p.id });
    ping(p.id, [...careTeam(p)]);
    res.json({ ...vaccineStatus(p) });
  });

  /* ======================================================================
     INSURANCE CLAIM EXPORT (HL7 FHIR R4 Claim)
     ====================================================================== */
  app.get('/api/claims/export', auth, only('clinician', 'admin'), (req, res) => {
    const me = req.user, pr = practiceOf(me); if (!pr || pr.kind === 'hospital') return res.status(400).json({ error: 'Public hospital visits are not billed' });
    const from = Date.parse(req.query.from || '') || Date.now() - 30 * DAY, to = (Date.parse(req.query.to || '') || Date.now()) + DAY;
    const inv = db.filter('invoices', i => i.practiceId === pr.id && i.createdAt >= from && i.createdAt < to && i.claim && i.claim.status !== 'n/a');
    if (req.query.format === 'csv') {
      const rows = ['claim_number,date,patient_mrn,nhi_number,payer,policy,code,description,amount,insurer_portion,status'];
      inv.forEach(i => { const p = db.get('users', i.patientId) || {}; i.lines.forEach(l => rows.push([i.number, new Date(i.createdAt).toISOString().slice(0, 10), p.mrn || '', p.nhiNumber || '', i.payer, p.policyNo || '', l.code, l.desc, l.amount, i.insurerPortion, i.claim.status].map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','))); });
      res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', 'attachment; filename="claims.csv"');
      audit(me, 'Exported insurance claims (CSV)', inv.length + ' claims'); return res.send(rows.join('\n'));
    }
    const bundle = { resourceType: 'Bundle', type: 'collection', timestamp: new Date().toISOString(), entry: inv.map(i => {
      const p = db.get('users', i.patientId) || {}, a = db.get('appointments', i.appointmentId) || {}, doc = db.get('users', a.clinicianId) || {};
      return { fullUrl: 'urn:uuid:' + i.id, resource: { resourceType: 'Claim', id: i.id, identifier: [{ system: BASE_URL + '/claims', value: i.number }], status: 'active', type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/claim-type', code: 'professional' }] },
        use: 'claim', patient: { identifier: { system: BASE_URL + '/mrn', value: p.mrn }, display: p.name }, created: new Date(i.createdAt).toISOString(),
        provider: { display: (doc.name || '') + ', ' + pr.name, identifier: doc.licenceNumber ? { system: 'urn:grenada:gmdc', value: doc.licenceNumber } : undefined }, priority: { coding: [{ code: 'normal' }] },
        insurance: [{ sequence: 1, focal: true, coverage: { display: i.payer + (p.policyNo ? ' policy ' + p.policyNo : '') + (p.nhiNumber ? ', NHI ' + p.nhiNumber : '') } }],
        diagnosis: (a.dx || []).map((c, k) => ({ sequence: k + 1, diagnosisCodeableConcept: { coding: [{ system: 'http://hl7.org/fhir/sid/icd-10', code: c }] } })),
        item: i.lines.map((l, k) => ({ sequence: k + 1, productOrService: { coding: [{ system: 'http://www.ama-assn.org/go/cpt', code: l.code.replace('-95', '') }], text: l.desc }, unitPrice: { value: l.amount, currency: 'XCD' }, net: { value: l.amount, currency: 'XCD' } })),
        total: { value: i.total, currency: 'XCD' } } };
    }) };
    res.setHeader('Content-Disposition', 'attachment; filename="claims-fhir.json"');
    audit(me, 'Exported insurance claims (FHIR)', inv.length + ' claims');
    res.json(bundle);
  });

  /* ======================================================================
     MINISTRY ACCOUNTS (created by the platform owner)
     ====================================================================== */
  app.post('/api/owner/ministry-users', auth, only('owner'), async (req, res) => {
    const b = req.body || {}, name = str(b.name, 120), email = str(b.email, 200).toLowerCase();
    if (!name || !validEmail(email)) return res.status(400).json({ error: 'Enter a name and a valid email' });
    if (db.userByEmail(email)) return res.status(409).json({ error: 'That email is already in use' });
    const u = db.insert('users', { id: db.id('u'), role: 'ministry', name, email, title: str(b.title, 80) || 'Ministry of Health', status: 'active', emailNotifications: true, createdAt: Date.now(), createdBy: req.user.id, passHash: await bcrypt.hash(SEC.newToken(), BCRYPT_COST) });
    const link = await x.inviteUser(u, req.user, 'the Ministry of Health dashboard');
    audit(req.user, 'Created Ministry of Health account', name, { flag: 'security' });
    res.json({ user: publicUser(u), inviteLink: link, emailed: mailer.configured });
  });

  return { sendText, tick, rxAlerts: alertsFor, vitalsAlert, onVisitSigned, onDispensed, canActAs, accessLevel, fullAccess, parishOf, vaccineStatus, reportCase, NOTIFIABLE, VACCINES, PARISHES, ageYears, messaging: () => ({ sms: smsOn, whatsapp: waOn }) };
};
module.exports.PARISHES = PARISHES;
module.exports.VACCINES = VACCINES;
module.exports.NOTIFIABLE = NOTIFIABLE;
module.exports.rxAlertsRaw = rxAlerts;
