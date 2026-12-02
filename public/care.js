/* Telecare Grenada: tests, scans and procedures (X-ray, ultrasound, CT, MRI, ECG, dialysis and more), the full
   patient record for nurses and the government pharmacy, problem reports to the platform owner, and automatic
   error reporting. Loaded after app.js, portal.js and hospital.js. */
'use strict';

IC.scan = '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>';
IC.bug = '<rect x="7" y="8" width="10" height="12" rx="5"/><path d="M12 8V5M9 5l1.5 1.5M15 5l-1.5 1.5M4 13h3M17 13h3M5 19l2.5-2M19 19l-2.5-2M5 8l2.5 2M19 8l-2.5 2"/>';

/* ======================= automatic error reports ======================= */
(function errorReporter() {
  let sent = 0;
  const report = (message, where) => {
    if (!S.user || sent >= 5 || !message) return;
    if (/ResizeObserver|Script error\.?$|extension|NotAllowedError|AbortError|play\(\)/i.test(message)) return;   // browser noise, not app bugs
    sent++;
    fetch('/api/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ message: String(message).slice(0, 300), where: (location.hash || '#/').slice(0, 60) + (where ? ' ' + where : ''), browser: navigator.userAgent.slice(0, 80) }) }).catch(() => {});
  };
  window.addEventListener('error', e => { if (e.filename && !e.filename.startsWith(location.origin)) return; report(e.message, e.filename ? e.filename.split('/').pop() + ':' + e.lineno : ''); });
  window.addEventListener('unhandledrejection', e => { const r = e.reason; if (r && (r.status || r.code)) return; report(r && r.message ? r.message : String(r || ''), 'promise'); });
})();

/* ======================= tests, scans and procedures ======================= */
let CATALOG = null;
const catalog = async () => CATALOG || (CATALOG = await api('/procedures/catalog'));
const PX = { requested: ['To book', 'warn'], scheduled: ['Booked', 'info'], arrived: ['Arrived', 'accent'], done: ['Completed', 'good'], cancelled: ['Cancelled', 'neutral'] };
const pxPill = s => `<span class="pill ${(PX[s] || ['', 'neutral'])[1]}">${(PX[s] || [s])[0]}</span>`;
const pxWhen = x => x.start ? dayLabel(x.start) + ', ' + fmtTime(x.start) : 'Time not chosen yet';
const nextWeekday = () => { const d = new Date(); do d.setDate(d.getDate() + 1); while ([0, 6].includes(d.getDay())); return isoDate(d); };
const WEEKDAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']];

/* the free-time picker: used by patients, admissions staff and nurses */
function slotPicker(box, { service, facilityId, skip, onPick }) {
  box.innerHTML = '';
  const top = h(`<div class="field" style="margin:0;max-width:220px"><label>Day</label><input type="date" class="sp_day" min="${isoDate(new Date())}" value="${nextWeekday()}"></div>`);
  const grid = h('<div class="sp_grid" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px"></div>');
  box.append(top, grid);
  const load = async () => {
    grid.innerHTML = '<span class="small muted">Finding free times…</span>'; onPick(null);
    const day = top.querySelector('.sp_day').value;
    const { slots } = await api('/procedures/slots?service=' + encodeURIComponent(service) + '&facilityId=' + encodeURIComponent(facilityId) + '&day=' + day + (skip ? '&skip=' + skip : ''));
    grid.innerHTML = '';
    slots.forEach(s => { const b = h(`<button type="button" class="btn btn-ghost btn-sm">${fmtTime(s.start)}</button>`); b.onclick = () => { grid.querySelectorAll('button').forEach(x => x.classList.remove('btn-primary')); b.classList.add('btn-primary'); onPick(s.start); }; grid.append(b); });
    if (!slots.length) grid.append(h(`<span class="small muted">No free times that day${[0, 6].includes(new Date(day + 'T12:00').getDay()) ? ' (closed at weekends)' : ''}. Try another day.</span>`));
  };
  top.querySelector('.sp_day').onchange = load; load();
}
function seriesPicker(svc, sessions) {
  const d = h(`<div class="field"><label>Repeat on</label><div class="wrapflex sr_days">${WEEKDAYS.map(([n, l]) => `<label class="check" style="margin:0"><input type="checkbox" value="${n}" ${svc.code === 'dialysis' ? ([1, 3, 5].includes(n) ? 'checked' : '') : ([2, 4].includes(n) ? 'checked' : '')}> ${l}</label>`).join('')}</div>
    <p class="small muted" style="margin-top:6px">The first session is the time you pick; the rest follow at the same time on these days until ${sessions} sessions are booked.</p></div>`);
  d.days = () => [...d.querySelectorAll('input:checked')].map(i => Number(i.value));
  return d;
}
async function bookTimeDialog(x) {
  const C = await catalog(), svc = C.services.find(s => s.code === x.service) || { name: x.name, code: x.service };
  const body = h(`<div><p class="muted small" style="margin-bottom:10px"><b>${esc(x.name)}</b> at ${esc(x.facility)}${x.patientName && S.user.role !== 'patient' ? ' for ' + esc(x.patientName) : ''}.</p><div class="slots"></div><div class="series"></div>
    ${x.prep ? `<div class="callout info small" style="margin-top:12px">${ic('alert', 15)}<div><b>How to prepare.</b> ${esc(x.prep)}</div></div>` : ''}<div class="formerr"></div></div>`);
  let start = null, series = null;
  if (x.series && x.status === 'requested' && (x.sessions || 1) > 1) { series = seriesPicker(svc, x.sessions); body.querySelector('.series').append(series); }
  slotPicker(body.querySelector('.slots'), { service: x.service, facilityId: x.facilityId, skip: x.id, onPick: t => { start = t; } });
  modal({ title: x.status === 'scheduled' ? 'Move to another time' : 'Choose a time', body, actions: [{ label: 'Cancel' }, { label: 'Book this time', kind: 'btn-primary', onClick: async b => {
    if (!start) { errBox(b, 'Choose one of the free times'); return false; }
    try { const r = await api('/procedures/' + x.id + '/schedule', { body: { start, repeat: series ? { days: series.days() } : null } }); toast('Booked for ' + dayLabel(start) + ', ' + fmtTime(start) + (r.extra ? ' plus ' + r.extra + ' more sessions' : '')); render(); }
    catch (e) { errBox(b, e.message); return false; } } }] });
}
/* order (doctor) or book from an outside referral (hospital admissions) */
async function procedureDialog({ patient, patients, book } = {}) {
  const C = await catalog();
  const cats = [...new Set(C.services.map(s => s.cat))];
  const body = h(`<div>${patient ? `<p class="muted small" style="margin-bottom:6px">For <b>${esc(patient.name)}</b></p>` : `<div class="field" style="margin-top:0"><label for="px_pt">Patient</label><select id="px_pt">${(patients || []).map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.mrn || '')})</option>`).join('')}</select></div>`}
    <div class="frow"><div class="field" style="margin:0"><label for="px_s">Test or procedure</label><select id="px_s">${cats.map(c => `<optgroup label="${esc(c)}">${C.services.filter(s => s.cat === c).map(s => `<option value="${s.code}">${esc(s.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="px_f">Where</label><select id="px_f"></select></div></div>
    <div class="frow"><div class="field" style="margin:0"><label for="px_pr">Priority</label><select id="px_pr"><option value="routine">Routine</option><option value="urgent">Urgent</option></select></div>
    <div class="field" style="margin:0" id="px_sesF" hidden><label for="px_ses">Number of sessions</label><input id="px_ses" type="number" min="1" max="36" value="12"></div></div>
    ${book ? `<div class="field"><label for="px_ref">Referring doctor</label><input type="text" id="px_ref" maxlength="120" placeholder="e.g. Dr. J. Smith, private practice"></div>` : ''}
    <div class="field"><label for="px_ind">${book ? 'Reason on the referral' : 'Clinical reason'}</label><textarea id="px_ind" rows="3" maxlength="600" placeholder="e.g. Persistent cough for 6 weeks. Exclude pneumonia."></textarea></div>
    ${book ? '<h4 class="lbl" style="margin:14px 0 6px">Time</h4><div class="slots"></div><div class="series"></div>' : '<p class="small muted" style="margin-top:8px">The patient is notified and can choose a time, or the hospital\'s admissions team books it.</p>'}
    <div class="callout info small prep" style="margin-top:12px"></div><div class="formerr"></div></div>`);
  const sel = body.querySelector('#px_s'), fsel = body.querySelector('#px_f');
  let start = null, series = null;
  const sync = () => {
    const s = C.services.find(x => x.code === sel.value), fl = C.facilities.filter(f => f.offers.includes(s.code) && (!book || f.networkMine !== false));
    const keep = fsel.value; fsel.innerHTML = fl.map(f => `<option value="${f.id}" ${f.id === keep ? 'selected' : ''}>${esc(f.name)}</option>`).join('') || '<option value="">Not offered in the network</option>';
    body.querySelector('#px_sesF').hidden = !s.series; body.querySelector('#px_ses').value = s.code === 'dialysis' ? 12 : 6;
    const fc = C.facilities.find(f => f.id === fsel.value), price = fc && fc.charges ? fc.charges[s.code] || 0 : 0;
    body.querySelector('.prep').innerHTML = `${ic('alert', 15)}<div><b>${price ? 'Hospital charge ' + money(price) + (s.series ? ' per session' : '') + ', paid at the hospital.' : 'No hospital charge.'}</b> <b>Preparation the patient is given:</b> ${esc(s.prep)}</div>`;
    if (book) {
      start = null; series = null; body.querySelector('.series').innerHTML = '';
      if (s.series) { series = seriesPicker(s, Number(body.querySelector('#px_ses').value) || 1); body.querySelector('.series').append(series); }
      if (fsel.value) slotPicker(body.querySelector('.slots'), { service: s.code, facilityId: fsel.value, onPick: t => { start = t; } }); else body.querySelector('.slots').innerHTML = '';
    }
  };
  sel.onchange = sync; fsel.onchange = sync; sync();
  modal({ title: book ? 'Book a test or scan' : 'Order a test or scan', wide: true, body, actions: [{ label: 'Cancel' }, { label: book ? 'Book' : 'Send order', kind: 'btn-primary', icon: book ? 'cal' : 'send', onClick: async b => {
    if (book && !start) { errBox(b, 'Choose a time'); return false; }
    try {
      await api('/procedures', { body: { patientId: patient ? patient.id : val(b, '#px_pt'), service: sel.value, facilityId: fsel.value, priority: val(b, '#px_pr'), indication: val(b, '#px_ind'), sessions: val(b, '#px_ses'),
        referredBy: book ? val(b, '#px_ref') : undefined, start: book ? start : undefined, repeat: series ? { days: series.days() } : undefined } });
      toast(book ? 'Booked. The patient was notified.' : 'Order sent. The patient and the hospital were notified.'); render();
    } catch (e) { errBox(b, e.message); return false; } } }] });
}
function procDetail(x) {
  const body = h(`<div><div class="facts small" style="margin-bottom:10px"><span>${pxPill(x.status)}</span><span><b>${esc(pxWhen(x))}</b></span><span>${esc(x.facility)}</span>${x.sessionNo ? `<span>Session ${x.sessionNo} of ${x.sessions}</span>` : ''}${x.priority === 'urgent' ? '<span class="pill crit">Urgent</span>' : ''}</div>
    ${S.user.role !== 'patient' ? `<div class="kv"><span>Patient</span><span><b>${esc(x.patientName)}</b> ${esc(x.mrn)}</span></div>` : ''}
    <div class="kv"><span>${x.orderedByName ? 'Ordered by' : 'Referred by'}</span><span>${esc(x.orderedByName || x.referredBy || '-')}</span></div>
    ${x.indication ? `<div class="kv"><span>Reason</span><span>${esc(x.indication)}</span></div>` : ''}
    <div class="kv"><span>Hospital charge</span><span>${x.charge > 0 ? money(x.charge) + (x.payment === 'paid' ? ' · paid' + (x.receipt ? ', receipt ' + esc(x.receipt) : '') : x.payment === 'waived' ? ' · waived' + (x.waivedReason && S.user.role !== 'patient' ? ' (' + esc(x.waivedReason) + ')' : '') : ' · pay at the hospital before the test') : 'No charge'}</span></div>
    ${x.restricted ? '<p class="small muted" style="margin-top:8px">Restricted record: the reason and results are visible only to the patient\'s own doctors.</p>' : ''}
    ${x.report ? `<h4 class="lbl" style="margin:14px 0 6px">Report${x.reportedByName ? ' by ' + esc(x.reportedByName) : ''}</h4><div class="note-box" style="white-space:pre-wrap">${esc(x.report)}</div>` : ''}
    ${(x.images || []).length ? `<h4 class="lbl" style="margin:14px 0 6px">Images</h4><div class="wrapflex px_imgs"></div>` : ''}
    ${x.sessionNotes ? `<h4 class="lbl" style="margin:14px 0 6px">Session notes</h4><div class="note-box" style="white-space:pre-wrap">${esc(x.sessionNotes)}</div>` : ''}
    ${x.status !== 'done' && x.prep ? `<div class="callout info small" style="margin-top:12px">${ic('alert', 15)}<div><b>How to prepare.</b> ${esc(x.prep)}</div></div>` : ''}
    ${x.cancelReason ? `<p class="small muted" style="margin-top:10px">Cancelled: ${esc(x.cancelReason)}</p>` : ''}</div>`);
  const ib = body.querySelector('.px_imgs');
  (x.images || []).forEach(im => { const b = h(`<button type="button" class="card" style="padding:0;overflow:hidden;width:140px;cursor:zoom-in"><img src="${esc(im.url)}" alt="${esc(im.filename)}" style="display:block;width:140px;height:110px;object-fit:cover;background:#000"><div class="small" style="padding:6px 8px;text-align:left">${esc(im.filename.replace(/\.jpg$/, ''))}</div></button>`);
    b.onclick = () => openFileViewer(im.url, im.filename, { title: x.name, mime: im.mime }); ib.append(b); });
  modal({ title: x.name, body, actions: [{ label: 'Close', kind: 'btn-primary' }] });
}
function completeDialog(x) {
  const doctor = S.user.role === 'clinician';
  const body = h(`<div><p class="muted small" style="margin-bottom:10px"><b>${esc(x.name)}</b> for ${esc(x.patientName)}. ${esc(x.indication)}</p>
    ${x.needsReport ? `<div class="field" style="margin-top:0"><label for="cp_r">Report</label><textarea id="cp_r" rows="7" maxlength="4000" placeholder="Findings and impression"></textarea></div>` : ''}
    <div class="field"><label for="cp_n">${x.needsReport ? 'Notes (optional)' : 'Session notes'}</label><textarea id="cp_n" rows="${x.needsReport ? 2 : 4}" maxlength="2000" placeholder="${x.service === 'dialysis' ? 'e.g. Pre-weight 72.4 kg, post-weight 70.1 kg. BP stable. No cramps.' : 'What was done, how the patient tolerated it'}"></textarea></div>
    <p class="small muted">${x.needsReport ? 'The ordering doctor and the patient are told the report is ready.' : 'The ordering doctor is told the session is complete.'}</p><div class="formerr"></div></div>`);
  modal({ title: x.needsReport ? 'Write the report' : 'Complete session', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => {
    try { await api('/procedures/' + x.id + '/status', { body: { status: 'done', report: doctor ? val(b, '#cp_r') : '', notes: val(b, '#cp_n') } }); toast('Saved'); render(); } catch (e) { errBox(b, e.message); return false; } } }] });
}
async function cancelProc(x) {
  const body = h(`<div><p class="muted">${esc(x.name)}, ${esc(pxWhen(x))}.</p><div class="field"><label for="cx_r">Reason (optional)</label><input type="text" id="cx_r" maxlength="300"></div></div>`);
  modal({ title: 'Cancel this booking?', body, actions: [{ label: 'Go back' }, { label: 'Cancel booking', kind: 'btn-danger', onClick: async b => { await api('/procedures/' + x.id + '/status', { body: { status: 'cancelled', reason: val(b, '#cx_r') } }); toast('Cancelled'); render(); } }] });
}
const chargePill = x => !(x.charge > 0) ? '' : x.payment === 'paid' ? `<span class="pill good">${money(x.charge)} paid</span>` : x.payment === 'waived' ? '<span class="pill neutral">Charge waived</span>' : x.status === 'cancelled' ? '' : `<span class="pill warn">${money(x.charge)} to pay</span>`;
function paymentDialog(x) {
  const body = h(`<div><p class="muted small" style="margin-bottom:10px"><b>${esc(x.name)}</b> for ${esc(x.patientName)}. Hospital charge <b>${money(x.charge)}</b>.</p>
    <div class="seg" style="margin:0 0 12px"><button type="button" class="on" data-m="paid">Paid</button><button type="button" data-m="waived">Waive</button></div>
    <div class="pm_paid"><div class="frow"><div class="field" style="margin:0"><label for="pm_r">Receipt number</label><input type="text" id="pm_r" maxlength="40" placeholder="e.g. GH-40211"></div>
      <div class="field" style="margin:0"><label for="pm_m">Paid by</label><select id="pm_m"><option>Cash</option><option>Card</option><option>Cheque</option><option>Other</option></select></div></div></div>
    <div class="pm_waive" hidden><div class="field" style="margin-top:0"><label for="pm_w">Reason</label><input type="text" id="pm_w" maxlength="200" placeholder="e.g. Child under 16, pensioner, exemption letter"></div></div><div class="formerr"></div></div>`);
  let mode = 'paid';
  body.querySelectorAll('.seg button').forEach(b => b.onclick = () => { mode = b.dataset.m; body.querySelectorAll('.seg button').forEach(z => z.classList.toggle('on', z === b)); body.querySelector('.pm_paid').hidden = mode !== 'paid'; body.querySelector('.pm_waive').hidden = mode !== 'waived'; });
  modal({ title: 'Hospital charge', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => {
    try { await api('/procedures/' + x.id + '/payment', { body: { status: mode, receipt: val(b, '#pm_r'), method: val(b, '#pm_m'), reason: val(b, '#pm_w') } }); toast(mode === 'paid' ? 'Payment recorded' : 'Charge waived'); render(); }
    catch (e) { errBox(b, e.message); return false; } } }] });
}
/* one row with the right buttons for whoever is looking */
function procRow(x, { hospital, showPatient = true } = {}) {
  const r = h(`<div class="li"><span class="ico">${ic(x.cat === 'Treatment' ? 'heart' : x.cat === 'Laboratory' ? 'flask' : x.cat === 'Heart' ? 'pulse' : 'scan')}</span><div class="main" style="cursor:pointer"><div class="t">${esc(x.name)}${x.sessionNo ? ` <span class="faint small">session ${x.sessionNo}/${x.sessions}</span>` : ''} ${pxPill(x.status)}${x.priority === 'urgent' && !['done', 'cancelled'].includes(x.status) ? ' <span class="pill crit">Urgent</span>' : ''} ${chargePill(x)}${x.restricted ? ' <span class="pill neutral">Restricted record</span>' : ''}</div>
    <div class="sub">${showPatient ? '<b>' + esc(x.patientName) + '</b> · ' : ''}${esc(pxWhen(x))} · ${esc(x.facility)}${x.orderedByName ? ' · ' + esc(x.orderedByName) : x.referredBy ? ' · referred by ' + esc(x.referredBy) : ''}</div>
    ${x.indication ? `<div class="sub faint">${esc(x.indication)}</div>` : ''}</div><div class="wrapflex acts"></div></div>`);
  r.querySelector('.main').onclick = () => procDetail(x);
  const a = r.querySelector('.acts'), role = S.user.role;
  const mineAsPatient = role === 'patient';
  if (role === 'admin' && hospital && x.charge > 0 && x.payment === 'unpaid' && x.status !== 'cancelled') a.append(btn('Take payment', 'btn-ghost btn-sm', () => paymentDialog(x), 'coin'));
  if (x.status === 'requested' && (mineAsPatient || (hospital && ['admin', 'nurse'].includes(role)))) a.append(btn(mineAsPatient ? 'Choose a time' : 'Book time', 'btn-primary btn-sm', () => bookTimeDialog(x), 'cal'));
  if (x.status === 'scheduled' && (mineAsPatient || (hospital && ['admin', 'nurse'].includes(role)))) a.append(btn('Move', 'btn-ghost btn-sm', () => bookTimeDialog(x)));
  if (x.status === 'scheduled' && hospital && ['admin', 'nurse', 'clinician'].includes(role) && sameDay(x.start, Date.now())) a.append(btn('Arrived', 'btn-ghost btn-sm', async () => { await api('/procedures/' + x.id + '/status', { body: { status: 'arrived' } }); toast(x.patientName + ' marked arrived'); render(); }, 'check'));
  if (['scheduled', 'arrived'].includes(x.status) && hospital && (role === 'clinician' || (role === 'nurse' && !x.needsReport)) && x.start <= Date.now() + 12 * 36e5)
    a.append(btn(x.needsReport && role === 'clinician' ? 'Write report' : 'Complete', 'btn-primary btn-sm', () => completeDialog(x), 'doc'));
  if (x.status === 'done' && (x.report || x.sessionNotes || (x.images || []).length)) a.append(btn(x.report ? ((x.images || []).length ? 'Report & images' : 'Read report') : 'Notes', 'btn-ghost btn-sm', () => procDetail(x), 'doc'));
  if (['requested', 'scheduled'].includes(x.status) && (mineAsPatient || x.orderedBy === S.user.id || (hospital && role !== 'clinician'))) a.append(btn('Cancel', 'btn-ghost btn-sm', () => cancelProc(x)));
  return r;
}
/* the worklist for hospital staff (admissions, nurses, doctors) and a doctor's own orders */
async function procWorklist(tab) {
  const { procedures, hospital } = await api('/procedures');
  const role = S.user.role, today = startOfDay(new Date()).getTime(), tomorrow = today + D;
  const groups = {
    requests: ['Requests to book', procedures.filter(x => x.status === 'requested').sort((a, b) => (b.priority === 'urgent') - (a.priority === 'urgent') || a.createdAt - b.createdAt)],
    today: ['Today', procedures.filter(x => ['scheduled', 'arrived', 'done'].includes(x.status) && x.start >= today && x.start < tomorrow)],
    upcoming: ['Upcoming', procedures.filter(x => x.status === 'scheduled' && x.start >= tomorrow)],
    done: ['Completed', procedures.filter(x => x.status === 'done').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)).slice(0, 60)]
  };
  if (!hospital) groups.requests[0] = 'Waiting for a time';
  tab = groups[tab] ? tab : (groups.requests[1].length && role === 'admin' ? 'requests' : 'today');
  const tabs = h(`<div class="tabs">${Object.entries(groups).map(([k, [l, list]]) => `<button class="${k === tab ? 'on' : ''}" data-k="${k}">${l} (${list.length})</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('procedures/' + b.dataset.k));
  const c = card(null, h('<div class="list"></div>'));
  groups[tab][1].forEach(x => c.querySelector('.list').append(procRow(x, { hospital })));
  if (!groups[tab][1].length) c.querySelector('.list').append(emptyState('Nothing here', tab === 'requests' ? 'New orders from doctors appear here for booking.' : 'No bookings in this list.'));
  const acts = [];
  if (role === 'admin') acts.push(btn('Book from a referral', 'btn-primary', async () => { const { patients } = await api('/patients'); procedureDialog({ patients, book: true }); }, 'plus'));
  const sub = { admin: 'Book X-rays, scans, heart tests, blood tests, dialysis and therapy. Doctors\' orders wait under Requests; patients can also pick their own time.',
    nurse: 'Mark patients as arrived and complete sessions such as dialysis, blood tests and physiotherapy. Doctors write the reports for scans and heart tests.',
    clinician: hospital ? 'Your orders, and the hospital\'s list. Write the report when a scan or test is done.' : 'Tests and scans you ordered at the hospital network, and their reports.' }[role] || '';
  return wrap(pageHead('Diagnostics and treatment', 'Tests & scans', sub, acts), tabs, c);
}

/* patients: their tests and scans */
PV.procedures = async () => {
  const { procedures } = await api('/procedures');
  const toBook = procedures.filter(x => x.status === 'requested'), up = procedures.filter(x => ['scheduled', 'arrived'].includes(x.status)), done = procedures.filter(x => x.status === 'done').reverse();
  const sect = (title, list, empty) => { const c = card(title, h('<div class="list"></div>')); list.forEach(x => c.querySelector('.list').append(procRow(x, { showPatient: false }))); if (!list.length) c.querySelector('.list').append(emptyState(empty)); return c; };
  const w = wrap(pageHead('My health', 'Tests & scans', 'X-rays, scans, heart tests, dialysis and other appointments your doctor arranged at a hospital or health centre.'));
  const due = procedures.filter(x => x.charge > 0 && x.payment === 'unpaid' && ['requested', 'scheduled'].includes(x.status)).reduce((t, x) => t + x.charge, 0);
  if (due) w.append(h(`<div class="callout info" style="margin-bottom:14px">${ic('coin', 17)}<div><b>${money(due)} to pay at the hospital</b> for your booked tests. Pay at admissions when you arrive. Visits with public hospital doctors are free.</div></div>`));
  if (toBook.length) w.append(h(`<div class="callout warn" style="margin-bottom:14px">${ic('cal', 17)}<div><b>${toBook.length} to book.</b> Choose a time that suits you, or the hospital will call you.</div></div>`));
  const g = h('<div class="stack"></div>'); g.append(sect('To book', toBook, 'Nothing waiting'), sect('Upcoming', up, 'Nothing booked'), sect('Completed', done, 'No completed tests yet'));
  w.append(g); return w;
};
/* doctors: their orders (and, at a hospital, the hospital's list) */
CV.procedures = procWorklist;
(function navAdditions() {
  const ins = (list, after, items) => { const i = list.findIndex(n => n.r === after); if (i >= 0) list.splice(i + 1, 0, ...items); };
  ins(NAV.patient, 'results', [{ r: 'procedures', l: 'Tests & scans', i: 'scan' }]);
  ins(NAV.clinician, 'patients', [{ r: 'procedures', l: 'Tests & scans', i: 'scan' }]);
  ins(NAV.owner, 'connections', [{ r: 'support', l: 'Problem reports', i: 'bug', b: 'openTickets' }]);
  LIVE.add('procedures'); LIVE.add('support'); LIVE.add('charges');
  NAV.hdoc = NAV.clinician.filter(n => !['fees', 'billing'].includes(n.r)); TABS.hdoc = TABS.clinician; window.ROLE_VIEWS.hdoc = CV;
})();

/* the chart: an order button and the patient's tests and scans */
const _chart = CV.chart;
CV.chart = async param => {
  const node = await _chart(param);
  const [pid, tab = 'summary'] = (param || '').split('/');
  const acts = node.querySelector('.banner .actions'), name = (node.querySelector('.banner h2') || {}).firstChild;
  const patient = { id: pid, name: name ? name.textContent.trim() : '' };
  if (acts && [...acts.querySelectorAll('button')].some(b => /Patient file/.test(b.textContent))) acts.append(btn('Order test or scan', 'btn-ghost btn-sm', () => procedureDialog({ patient }), 'scan'));
  try {
    const P = await api('/patients/' + pid + '/chart?log=0');
    const pill = [...node.querySelectorAll('.banner .pill.info')].find(x => /Read-only file share/.test(x.textContent));
    if (pill && P.access === 'hospital') pill.textContent = 'Hospital record (read only)';
    const head = node.querySelector('.banner');
    if (P.restricted && head) head.after(h(`<div class="callout warn small" style="margin-top:12px">${ic('shield', 15)}<div><b>Restricted record.</b> ${P.autoRestricted ? 'This patient has HIV on their problem list' : 'A treating doctor marked this record confidential'}: only the patient's own doctors can open it. Other hospital doctors, nurses and the pharmacy cannot.</div></div>`));
    if (!P.readOnly && acts) {
      if (P.autoRestricted) acts.append(h(`<span class="pill neutral">${ic('shield', 12)} Restricted</span>`));
      else acts.append(btn(P.confidential ? 'Remove confidential' : 'Mark confidential', 'btn-ghost btn-sm', async () => {
        if (!await confirmDialog(P.confidential ? 'Open this record to the hospital again?' : 'Mark this record confidential?', P.confidential ? 'Doctors and nurses at the hospital will be able to read it again.' : 'Only the patient\'s own doctors (you, their primary doctor and referrals) will be able to open it. Other hospital doctors, nurses and the pharmacy will not.', P.confidential ? 'Remove' : 'Mark confidential')) return;
        await api('/patients/' + pid, { method: 'PATCH', body: { confidential: !P.confidential } }); toast(P.confidential ? 'Record opened to the hospital' : 'Record marked confidential'); render(); }, 'shield'));
    }
  } catch {}
  if (tab === 'summary') {
    try {
      const { procedures } = await api('/procedures?patientId=' + pid);
      const grid = node.querySelector('.grid');
      if (grid && procedures.length) { const c = card('Tests, scans and procedures', h('<div class="list"></div>')); procedures.slice().reverse().slice(0, 8).forEach(x => c.querySelector('.list').append(procRow(x, { showPatient: false }))); c.style.gridColumn = '1 / -1'; grid.append(c); }
    } catch {}
  }
  return node;
};
/* the health file (patients, doctors, nurses, government pharmacy): tests and scans, and nurses' notes */
const _hfv = healthFileView;
healthFileView = function (F, opts) {
  const el = _hfv(F, opts), g = el.querySelector('.grid');
  if (g && F.procedures) {
    const c = card('Tests, scans and procedures (' + F.procedures.length + ')', h('<div class="list"></div>'));
    F.procedures.forEach(x => { const r = h(`<button class="li"><span class="ico">${ic('scan')}</span><div class="main"><div class="t">${esc(x.name)} ${pxPill(x.status)}</div><div class="sub">${esc(pxWhen(x))} · ${esc(x.facility)}${x.report ? ' · report available' : ''}${(x.images || []).length ? ' · ' + x.images.length + ' image' + (x.images.length === 1 ? '' : 's') : ''}</div></div>${ic('chev', 16)}</button>`); r.onclick = () => procDetail(x); c.querySelector('.list').append(r); });
    if (!F.procedures.length) c.querySelector('.list').append(emptyState('None'));
    g.append(c);
  }
  if (g && (F.nursingNotes || []).length) {
    const c = card('Nursing notes', h(`<div class="list">${F.nursingNotes.slice(0, 10).map(n => `<div class="li"><span class="ico">${ic('doc')}</span><div class="main"><div class="t">${esc(n.kind)} <span class="faint small">· ${esc(n.byName)} · ${fmtDT(n.at)}</span></div><div class="sub" style="white-space:pre-wrap">${esc(n.text)}</div></div></div>`).join('')}</div>`));
    c.style.gridColumn = '1 / -1'; g.append(c);
  }
  return el;
};
/* the full record for nurses and the government pharmacy: read only, with the same PDF as doctors */
const _pfp = patientFilePage;
patientFilePage = async function (id) {
  const node = await _pfp(id);
  if (S.user.role !== 'clinician') {
    const pill = [...node.querySelectorAll('.pill.info')].find(p => /Shared with you/.test(p.textContent)); if (pill) pill.textContent = 'Read only';
    const back = node.querySelector('a.linkbtn');
    if (back) { back.setAttribute('href', S.user.role === 'nurse' ? '#/patient/' + id : '#/dashboard'); back.lastChild.textContent = S.user.role === 'nurse' ? ' Nursing chart' : ' Prescriptions'; }
  }
  return node;
};
const _rvDash = RV.dashboard;
RV.dashboard = async f => { const node = await _rvDash(f); if (S.user.orgKind === 'government') { const p = node.querySelector('.pagehead p'); if (p) p.textContent = 'Every prescription from this hospital\'s doctors arrives here, and only here. Open a patient\'s medical record from their prescription.'; } return node; };
RV.files = id => id ? patientFilePage(id) : (go('dashboard'), null);
const _orderCard = orderCard;
orderCard = function (o, myPharmacy) {
  const c = _orderCard(o, myPharmacy);
  if (o.government && S.user.orgKind === 'government') {
    const head = c.querySelector('.card-head'); const b = btn('Medical record', 'btn-ghost btn-sm', () => go('files/' + o.patientId), 'folder');
    b.style.marginLeft = 'auto'; head.append(b);
  }
  return c;
};

/* ======================= owner: problem reports from hospital IT ======================= */
const SEV = { low: ['Low', 'neutral'], normal: ['Normal', 'info'], high: ['High', 'warn'], critical: ['Critical', 'crit'] };
const TST = { open: ['Open', 'warn'], in_progress: ['In progress', 'info'], resolved: ['Resolved', 'good'] };
const sevPill = s => `<span class="pill ${(SEV[s] || SEV.normal)[1]}">${(SEV[s] || SEV.normal)[0]}</span>`;
const tstPill = s => `<span class="pill ${(TST[s] || TST.open)[1]}">${(TST[s] || TST.open)[0]}</span>`;
function ticketThread(t) {
  return `<div class="stack" style="gap:10px">${t.messages.map(m => `<div class="note-box" style="${m.owner ? 'border-left:3px solid var(--accent)' : ''}"><div class="small faint" style="margin-bottom:4px"><b>${esc(m.by)}</b>${m.owner ? ' (platform owner)' : ''} · ${fmtDT(m.at)}</div><div style="white-space:pre-wrap">${esc(m.text)}</div></div>`).join('')}</div>
    ${t.system ? `<div class="facts small" style="margin-top:10px"><span>Version <b>${esc(t.system.build)}</b></span><span>Database <b>${esc(t.system.storage)}</b></span><span>Video <b>${esc(t.system.video)}</b></span><span>Email <b>${t.system.email ? 'on' : 'off'}</b></span>${t.system.page ? `<span>Page <b>${esc(t.system.page)}</b></span>` : ''}</div>${t.system.browser ? `<div class="small faint" style="margin-top:4px">${esc(t.system.browser)}</div>` : ''}` : ''}
    ${t.errorRef && t.errorRef.message ? `<div class="callout crit small" style="margin-top:10px">${ic('bug', 15)}<div><b>Linked error</b> (${esc(t.errorRef.source)}, ${fmtDT(t.errorRef.at)}${t.errorRef.count > 1 ? ', ' + t.errorRef.count + ' times' : ''}): ${esc(t.errorRef.message)} <span class="faint">${esc(t.errorRef.where)}</span></div></div>` : ''}`;
}
const errTable = (errors, onReport) => {
  const t = h(`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Where</th><th>Error</th><th></th></tr></thead><tbody>${errors.length ? '' : '<tr><td colspan="4" class="muted">No errors in the last 7 days.</td></tr>'}</tbody></table></div>`);
  errors.forEach(e => { const r = h(`<tr><td class="tnum small">${fmtDT(e.at)}${e.count > 1 ? `<div class="faint">${e.count} times</div>` : ''}</td><td class="small">${esc(e.source === 'server' ? 'Server' : 'Browser')}${e.role ? ' · ' + esc(e.role) : ''}<div class="faint">${esc(e.where)}</div></td><td class="small" style="word-break:break-word">${esc(e.message)}<div class="faint">v ${esc(e.build)}</div></td><td class="nolabel"></td></tr>`);
    if (onReport) r.lastElementChild.append(btn('Report', 'btn-ghost btn-sm', () => onReport(e), 'bug')); t.querySelector('tbody').append(r); });
  return t;
};
OV.support = async () => {
  const { tickets, errors } = await api('/owner/support');
  const list = card('Problem reports from hospital IT', h('<div class="list"></div>'));
  tickets.forEach(t => {
    const r = h(`<button class="li ${t.unread ? 'unread' : ''}"><span class="ico">${ic('bug')}</span><div class="main"><div class="t">${esc(t.number)} · ${esc(t.title)} ${tstPill(t.status)} ${sevPill(t.severity)}</div><div class="sub">${esc(t.from)}, ${esc(t.hospital)} · ${esc(t.area)} · ${rel(t.updatedAt)} · ${t.messages.length} message${t.messages.length === 1 ? '' : 's'}</div></div>${ic('chev', 16)}</button>`);
    r.onclick = () => {
      const body = h(`<div>${ticketThread(t)}<div class="field"><label for="tk_r">Reply</label><textarea id="tk_r" rows="4" maxlength="4000" placeholder="What you found, what you changed, or what you need from them"></textarea></div>
        <div class="field"><label for="tk_s">Status</label><select id="tk_s">${Object.entries(TST).map(([k, [l]]) => `<option value="${k}" ${k === t.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>`);
      modal({ title: t.number + ': ' + t.title, wide: true, body, actions: [{ label: 'Close' }, { label: 'Send', kind: 'btn-primary', icon: 'send', onClick: async b => { await api('/owner/support/' + t.id, { body: { text: val(b, '#tk_r'), status: val(b, '#tk_s') } }); toast('Updated. IT support was notified.'); refreshSummary(); render(); } }] });
      if (t.unread) api('/owner/support/' + t.id, { body: {} }).then(refreshSummary).catch(() => {});
    };
    list.querySelector('.list').append(r);
  });
  if (!tickets.length) list.querySelector('.list').append(emptyState('No reports yet', 'When hospital IT staff report a bug or problem, it appears here and you get an email.'));
  const er = card('Errors recorded in the app, last 7 days'); er.append(errTable(errors));
  return wrap(pageHead('Oversight', 'Problem reports', 'Bugs and problems reported by hospital IT staff, and errors the app recorded by itself (no patient details are stored with errors).'), list, h('<div style="height:16px"></div>'), er);
};
