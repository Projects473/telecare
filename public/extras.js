/* Telecare Grenada v5.33: settings and accessibility, family accounts, queue status, feedback, medicine reminders,
   vaccinations, prescribing alerts, note templates and dictation, referral letters, wards and beds, notifiable
   diseases, government pharmacy stock, claim export, the Ministry of Health dashboard, help and the guided tour,
   and offline saving for health centres and medical stations. Loaded last. */
'use strict';

IC.help = '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17h.01"/>';
IC.gear = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14.1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>';
IC.bed = '<path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/>';
IC.star = '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>';
IC.family = '<circle cx="8" cy="7" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14 20c0-2.5 1.3-4.5 3-4.5s4 1.5 4 4.5"/>';
IC.virus = '<circle cx="12" cy="12" r="5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.5 3.5M15.5 15.5 19 19M19 5l-3.5 3.5M8.5 15.5 5 19"/>';
IC.box = '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>';
IC.syringe = '<path d="m18 2 4 4M16 4l4 4M14 6l4 4-9 9-4 1 1-4z"/><path d="M8 12l4 4"/>';
IC.wifi = '<path d="M2 8.8a15 15 0 0 1 20 0M5 12.6a10 10 0 0 1 14 0M8.5 16.4a5 5 0 0 1 7 0"/><path d="M12 20h.01"/><path d="M3 3l18 18"/>';
IC.letter = '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>';

const MV = {};   // Ministry of Health
window.ROLE_VIEWS.ministry = MV;
window.ROLE_LABEL.ministry = 'Ministry of Health';
window.ROLE_FOOT.ministry = u => `<b>${esc(u.name)}</b><br>${esc(u.title || 'Ministry of Health')}<br><span class="faint">Totals and trends only. Patient names are never shown.</span>`;
NAV.ministry = [{ g: 'Ministry of Health' }, { r: 'dashboard', l: 'National overview', i: 'bars' }, { r: 'cases', l: 'Notifiable diseases', i: 'virus', b: 'newCases' }, { r: 'feedback', l: 'Patient feedback', i: 'star' },
  { g: 'Account' }, { r: 'notifications', l: 'Notifications', i: 'bell', b: 'unreadNotifications' }, { r: 'profile', l: 'Profile', i: 'user' }, { r: 'security', l: 'Security', i: 'shield' }];
TABS.ministry = ['dashboard', 'cases', 'feedback'];
MV.notifications = notificationsPage; MV.profile = staffProfilePage; MV.security = securityPage;

/* every menu gets Settings and Help; doctors and nurses get letters and wards; patients get family, reminders and vaccinations */
(function navAdditions() {
  NAV.gpharm = NAV.pharmacist.slice();   // the government pharmacy gets its own menu (stock)
  const add = (key, after, items) => { const l = NAV[key]; if (!l) return; const i = after ? l.findIndex(n => n.r === after) : -1; items.forEach(it => { if (l.some(n => n.r === it.r)) return; }); l.splice(i >= 0 ? i + 1 : l.length, 0, ...items.filter(it => !l.some(n => n.r === it.r))); };
  Object.keys(NAV).forEach(k => add(k, null, [{ r: 'settings', l: 'Settings', i: 'gear' }, { r: 'help', l: 'Help', i: 'help' }]));
  add('patient', 'procedures', [{ r: 'reminders', l: 'Medicine reminders', i: 'pill' }, { r: 'vaccines', l: 'Vaccinations', i: 'syringe' }, { r: 'family', l: 'Family', i: 'family' }]);
  ['clinician', 'hdoc'].forEach(k => add(k, 'procedures', [{ r: 'letters', l: 'Referral letters', i: 'letter' }]));
  add('hdoc', 'letters', [{ r: 'wards', l: 'Wards & beds', i: 'bed' }, { r: 'round', l: 'Ward round', i: 'heart' }]);
  ['clinician', 'hdoc'].forEach(k => add(k, 'activity', [{ r: 'feedback', l: 'Patient feedback', i: 'star' }]));
  add('nurse', 'procedures', [{ r: 'wards', l: 'Wards & beds', i: 'bed' }, { r: 'round', l: 'Inpatients', i: 'heart' }, { r: 'letters', l: 'Referral letters', i: 'letter' }]);
  add('hdesk', 'procedures', [{ r: 'wards', l: 'Wards & beds', i: 'bed' }]);
  add('hospadmin', 'charges', [{ r: 'wards', l: 'Beds', i: 'bed' }, { r: 'feedback', l: 'Patient feedback', i: 'star' }]);
  add('gpharm', 'dashboard', [{ r: 'stock', l: 'Stock', i: 'box' }]);
  add('owner', 'support', [{ r: 'ministry', l: 'Ministry dashboard', i: 'bars' }, { r: 'feedback', l: 'Patient feedback', i: 'star' }]);
  TABS.hdoc = ['dashboard', 'schedule', 'wards', 'patients']; TABS.gpharm = ['dashboard', 'stock', 'activity'];
  ['letters', 'wards', 'round', 'cases', 'stock', 'feedback', 'family', 'vaccines', 'reminders'].forEach(r => LIVE.add(r));
})();

/* ======================= display settings and accessibility ======================= */
function applyPrefs(p) {
  const c = document.documentElement.classList; p = p || {};
  c.toggle('text-large', p.textSize === 'large'); c.toggle('text-xlarge', p.textSize === 'xlarge');
  c.toggle('hc', !!p.contrast); c.toggle('reduce-motion', !!p.reduceMotion); c.toggle('simple', !!p.simple && S.user && S.user.role === 'patient');
}
const _startApp = startApp;
startApp = async function () {
  applyPrefs(S.user && S.user.prefs);
  await _startApp();
  try { afterStart(); } catch (e) { console.error(e); }
};
function afterStart() {
  if (!$('#skipLink')) document.body.prepend(h('<a href="#main" id="skipLink" class="skip">Skip to main content</a>'));
  const m = $('#main'); if (m) m.setAttribute('tabindex', '-1');
  if (S.user.role === 'patient') familySwitcher();
  flushOffline();
  if (!S.user.tourDone && !S.actor) { let seen = false; try { seen = localStorage.getItem('tc_tour_' + S.user.id) === '1'; } catch {} if (!seen) setTimeout(() => startTour(), 900); }
}
const PREF_LABEL = { normal: 'Normal', large: 'Large', xlarge: 'Extra large' };
async function settingsPage() {
  const Sx = await api('/me/settings'), u = S.user, pr = Sx.prefs || {};
  const disp = h(`<form class="card card-pad"><h3>Display</h3><p class="small muted" style="margin:4px 0 12px">Make Telecare easier to read and use on this and every device you sign in on.</p>
    <div class="field" style="margin-top:0"><label>Text size</label><div class="seg" id="st_size">${Object.entries(PREF_LABEL).map(([k, l]) => `<button type="button" data-v="${k}" class="${(pr.textSize || 'normal') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <label class="check"><input type="checkbox" id="st_hc" ${pr.contrast ? 'checked' : ''}> High contrast (stronger text and borders)</label>
    <label class="check"><input type="checkbox" id="st_rm" ${pr.reduceMotion ? 'checked' : ''}> Reduce motion and animations</label>
    ${u.role === 'patient' ? `<label class="check"><input type="checkbox" id="st_simple" ${pr.simple ? 'checked' : ''}> Simple mode: bigger buttons and only the most-used things on the home screen</label>` : ''}
    <div style="margin-top:14px"><button class="btn btn-primary" type="submit">Save display settings</button></div></form>`);
  let size = pr.textSize || 'normal';
  disp.querySelectorAll('#st_size button').forEach(b => b.onclick = () => { size = b.dataset.v; disp.querySelectorAll('#st_size button').forEach(z => z.classList.toggle('on', z === b)); applyPrefs({ ...pr, textSize: size }); });
  disp.onsubmit = async e => { e.preventDefault(); try { const r = await api('/me/settings', { method: 'PUT', body: { prefs: { textSize: size, contrast: disp.querySelector('#st_hc').checked, reduceMotion: disp.querySelector('#st_rm').checked, simple: !!(disp.querySelector('#st_simple') || {}).checked } } });
    S.user = Object.assign(S.user, r.user); applyPrefs(S.user.prefs); toast('Display settings saved'); } catch (x) { toast(x.message, true); } };
  const parts = [disp];
  if (u.role === 'patient') {
    const ch = Sx.channels || {};
    const msg = h(`<form class="card card-pad"><h3>How we reach you</h3><p class="small muted" style="margin:4px 0 12px">Reminders for appointments, scans, medicines and vaccinations. Messages never include health details.</p>
      <div class="field" style="margin-top:0"><label for="st_phone">Mobile number</label><input type="tel" id="st_phone" value="${esc(Sx.phone)}" placeholder="(473) 000-0000"></div>
      <label class="check"><input type="checkbox" id="st_wa" ${ch.whatsapp ? 'checked' : ''}> WhatsApp</label>
      <label class="check"><input type="checkbox" id="st_sms" ${ch.sms ? 'checked' : ''}> Text message (SMS)</label>
      <label class="check"><input type="checkbox" checked disabled> Email and in-app notifications (always on)</label>
      ${!Sx.messaging.whatsapp && !Sx.messaging.sms ? '<p class="small faint" style="margin-top:6px">WhatsApp and SMS sending is being set up. Your choice is saved and used as soon as it is on.</p>' : ''}
      <div class="frow" style="margin-top:10px"><div class="field" style="margin:0"><label for="st_par">Parish</label><select id="st_par"><option value="">Choose</option>${Sx.parishes.map(p => `<option ${p === Sx.parish ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label for="st_nhi">National health insurance number (if you have one)</label><input type="text" id="st_nhi" value="${esc(Sx.nhiNumber)}" maxlength="30"></div></div>
      <div style="margin-top:14px"><button class="btn btn-primary" type="submit">Save</button></div></form>`);
    msg.onsubmit = async e => { e.preventDefault(); try { await api('/me', { method: 'PATCH', body: { phone: val(msg, '#st_phone') } });
      await api('/me/settings', { method: 'PUT', body: { channels: { whatsapp: msg.querySelector('#st_wa').checked, sms: msg.querySelector('#st_sms').checked }, parish: val(msg, '#st_par'), nhiNumber: val(msg, '#st_nhi') } }); toast('Saved'); } catch (x) { toast(x.message, true); } };
    parts.push(msg);
  }
  if (u.role === 'clinician') parts.push(templatesCard(Sx.templates || []));
  const tour = card('Getting started', h('<div class="card-body"><p class="small muted">See the short tour of your menus again.</p></div>'));
  tour.querySelector('.card-body').append(btn('Show the tour', 'btn-ghost btn-sm', () => startTour(), 'help'));
  parts.push(tour);
  const g = h('<div class="stack"></div>'); parts.forEach(p => g.append(p));
  return wrap(pageHead('Account', 'Settings', 'Display, accessibility and how Telecare contacts you.'), g);
}
[PV, CV, AV, RV, OV, HV, NV, IV, KV, MV].forEach(V => { V.settings = settingsPage; V.help = helpPage; });

/* ======================= help and the guided tour ======================= */
const HELP = {
  patient: [['Book a visit', 'Visits > Book. Tell us what is wrong and we suggest the right doctor. Video visits work on any phone.'], ['Your health file', 'My health file has your visits, results, medicines and documents. Download it as a PDF any time.'],
    ['Tests and scans', 'When your doctor orders an X-ray, scan or other test, choose a time under Tests & scans and read how to prepare.'], ['Family', 'Add your children, or let a family member help manage your care, under Family.'],
    ['Reminders', 'Turn on WhatsApp or SMS reminders in Settings, and set medicine times under Medicine reminders.'], ['Emergencies', 'For chest pain, trouble breathing or severe bleeding, call 911.']],
  clinician: [['Your day', 'Dashboard and Schedule show today\'s visits. Start the video from the visit.'], ['Charts', 'Patients > open a chart. Order tests and scans, write referral letters and report notifiable diseases from the chart.'],
    ['Prescribing', 'Telecare checks allergies, interactions, pregnancy and age when you prescribe. Major alerts must be confirmed.'], ['Notes', 'Use a template or the microphone to dictate your visit note.'], ['Referral letters', 'Referral letters shows letters you sent and received. Accept, reply and download them as PDFs.']],
  nurse: [['Today', 'Check patients in, take vitals and leave nursing notes. Abnormal readings alert the doctor.'], ['Full record', 'Open a patient, then Full medical record for notes, results and documents, or to download the PDF.'],
    ['Wards', 'Wards & beds shows every bed. Admit, transfer, and write handovers.'], ['Vaccinations', 'Record vaccinations from the nursing chart. Children who are overdue are flagged.'], ['No internet?', 'Vitals and notes are saved on this device and sent when the connection returns.']],
  admin: [['Bookings', 'Book and check in appointments, tests and scans. Admit patients to free beds.'], ['Registration', 'Register new patients. Without an email they get a sign-in ID and link you can send by WhatsApp.']],
  hospadmin: [['Staff', 'Add and manage doctors, nurses, pharmacists, admissions and IT.'], ['Network', 'Facilities, partners and the tests each offers.'], ['Charges', 'Prices for tests and scans, and what was paid.'], ['Beds and feedback', 'Bed occupancy and patient feedback, without patient names.']],
  pharmacist: [['Prescriptions', 'New e-prescriptions arrive in the queue. Check identity before dispensing.'], ['Stock', 'The government pharmacy keeps its stock here. Dispensing takes items out automatically.']],
  itstaff: [['Accounts', 'Unlock staff, reset two-step sign-in and send reset links.'], ['Problems', 'Report bugs and errors to the platform owner under Report a problem.']],
  ministry: [['National overview', 'Visits, waiting times, tests, beds, vaccination coverage and satisfaction. Small numbers are hidden to protect privacy.'], ['Notifiable diseases', 'Cases reported automatically when doctors sign visits with a notifiable diagnosis. Export weekly counts as CSV.']],
  owner: [['Applications', 'Approve doctors and pharmacies after checking their registration.'], ['Problem reports', 'Bugs reported by hospital IT, and errors the app recorded.'], ['Ministry dashboard', 'The same national overview the Ministry sees.']]
};
const helpFor = () => HELP[S.user.role] || HELP.patient;
async function helpPage() {
  const list = h('<div class="stack"></div>');
  helpFor().forEach(([t, d]) => list.append(h(`<div class="card card-pad"><h3 style="margin-bottom:4px">${esc(t)}</h3><p class="muted">${esc(d)}</p></div>`)));
  const more = card('Still stuck?', h(`<div class="card-body"><p class="small muted">${S.user.role === 'patient' ? 'Message your doctor from Messages, or call your health centre. For emergencies call 911.' : S.user.role === 'itstaff' ? 'Report the problem to the platform owner from Report a problem.' : 'Ask your hospital IT support team or practice administrator.'}</p></div>`));
  more.querySelector('.card-body').append(btn('Show the tour again', 'btn-ghost btn-sm', () => startTour(), 'help'));
  return wrap(pageHead('Help', 'How to use Telecare', 'Short guides for what you do most.'), list, h('<div style="height:12px"></div>'), more);
}
function startTour() {
  const steps = [['Welcome to Telecare Grenada', S.user.role === 'patient' ? 'Here is a quick look at what you can do. You can see this again from Help.' : 'A quick look at your workspace. You can see this again from Help.']].concat(helpFor());
  let i = 0;
  const show = () => {
    const [t, d] = steps[i];
    const body = h(`<div><p style="font-size:1.05em">${esc(d)}</p><div class="small faint" style="margin-top:12px">${i + 1} of ${steps.length}</div></div>`);
    modal({ title: t, body, actions: [{ label: i === 0 ? 'Skip' : 'Back', onClick: () => { if (i === 0) { done(); return; } i--; setTimeout(show, 0); } }, { label: i === steps.length - 1 ? 'Done' : 'Next', kind: 'btn-primary', onClick: () => { if (i === steps.length - 1) { done(); return; } i++; setTimeout(show, 0); } }] });
  };
  const done = () => { try { localStorage.setItem('tc_tour_' + S.user.id, '1'); } catch {} if (!S.actor) api('/me/settings', { method: 'PUT', body: { tourDone: true }, quiet: true }).then(r => { S.user.tourDone = true; }).catch(() => {}); };
  show();
}

/* ======================= family accounts ======================= */
async function familySwitcher() {
  let F; try { F = await api('/family', { bg: true }); } catch { return; }
  S.family = F;
  const people = F.manage;
  /* a parent or guardian who only has an account to see a child's record goes straight to that child, once per visit */
  if (S.user.guardianOnly && !S.actor && people.length) { let done = false; try { done = sessionStorage.getItem('tc_auto_act') === '1'; } catch {}
    if (!done) { try { sessionStorage.setItem('tc_auto_act', '1'); sessionStorage.setItem('tc_act_as', people[0].ownerId); } catch {} location.hash = '#/home'; location.reload(); return; } }
  const bar = $('.bar-in'); if (!bar || $('#famSel')) return;
  if (people.length || S.actor) {
    const me = S.actor || S.user;
    const sel = h(`<select id="famSel" class="famsel" aria-label="Whose account">${[`<option value="">${esc(me.name.split(' ')[0])} (me)</option>`].concat(people.map(p => `<option value="${p.ownerId}" ${S.actor && S.user.id === p.ownerId ? 'selected' : ''}>${esc(p.ownerName)}</option>`)).join('')}</select>`);
    sel.onchange = () => { try { if (sel.value) sessionStorage.setItem('tc_act_as', sel.value); else sessionStorage.removeItem('tc_act_as'); } catch {} location.hash = '#/home'; location.reload(); };
    bar.insertBefore(sel, $('#refreshBtn'));
  }
  document.documentElement.classList.toggle('viewonly', !!(S.actor && S.actor.level === 'view'));
  if (S.actor && !$('#actBanner')) {
    const b = h(`<div id="actBanner" class="actbanner">${ic('family', 16)}<span>${S.actor.level === 'view' ? `You are viewing <b>${esc(S.user.name)}</b>'s account. <span class="pill info">View only</span>` : `You are managing <b>${esc(S.user.name)}</b>'s account.`}</span></div>`);
    b.append(btn('Back to my account', 'btn-ghost btn-sm', () => { try { sessionStorage.removeItem('tc_act_as'); } catch {} location.hash = '#/home'; location.reload(); }));
    $('.shell').before(b);
  }
}
PV.family = async () => {
  if (S.actor) return wrap(pageHead('Family', 'Family', 'Switch back to your own account to manage family access.'), card(null, emptyState('Managing ' + S.user.name, 'Use the menu at the top to switch back.')));
  const F = await api('/family');
  const mine = card('People you look after', h('<div class="list"></div>'), btn('Add a child', 'btn-primary btn-sm', addChildDialog, 'plus'));
  F.manage.forEach(p => { const first = p.ownerName.split(' ')[0];
    const r = h(`<div class="li"><span class="ico">${ic('user')}</span><div class="main"><div class="t">${esc(p.ownerName)} ${p.level === 'view' ? '<span class="pill info">View only</span>' : ''}</div><div class="sub">${esc(p.relation)}${p.ownerDob ? ' · born ' + fmtDate(p.ownerDob) : ''}</div></div><div class="wrapflex"></div></div>`);
    r.lastElementChild.append(btn((p.level === 'view' ? 'View ' : 'Switch to ') + first, 'btn-primary btn-sm', () => { try { sessionStorage.setItem('tc_act_as', p.ownerId); } catch {} location.hash = '#/home'; location.reload(); }));
    if (!p.dependant || p.level === 'view') r.lastElementChild.append(btn('Stop', 'btn-ghost btn-sm', async () => { if (!await confirmDialog('Stop seeing ' + first + '\'s account?', 'A parent with full access can add you again.', 'Stop', 'btn-danger')) return; await api('/family/' + p.id + '/end', { method: 'POST' }); toast('Access ended'); try { sessionStorage.removeItem('tc_act_as'); } catch {} render(); }));
    mine.querySelector('.list').append(r);
    /* the child's other parents and guardians, for anyone with full access */
    if (p.dependant && p.level === 'full') {
      const g = h(`<div class="guardians"><div class="gh">Who else can see ${esc(first)}'s record</div></div>`);
      (p.guardians || []).forEach(z => {
        const row = h(`<div class="grow"><div class="main"><div class="t">${esc(z.name)} <span class="pill ${z.level === 'full' ? 'good' : 'info'}">${z.level === 'full' ? 'Full access' : 'View only'}</span>${z.pending ? ' <span class="pill warn">Not signed in yet</span>' : ''}</div><div class="sub">${esc(z.relation)}${z.contact ? ' · ' + esc(z.contact) : ''}</div></div><div class="wrapflex"></div></div>`);
        const lv = h(`<select class="lvsel" aria-label="Access for ${esc(z.name)}"><option value="view" ${z.level === 'view' ? 'selected' : ''}>View only</option><option value="full" ${z.level === 'full' ? 'selected' : ''}>Full access</option></select>`);
        lv.onchange = async () => { try { await api('/family/' + z.id + '/level', { body: { level: lv.value } }); toast('Access changed'); } catch (e) { toast(e.message); render(); } };
        row.lastElementChild.append(lv);
        if (z.pending) row.lastElementChild.append(btn('Resend link', 'btn-ghost btn-sm', async () => { try { const R = await api('/family/' + z.id + '/resend', { method: 'POST' }); inviteResult(z.name, R, first); } catch (e) { toast(e.message); } }));
        row.lastElementChild.append(btn('Remove', 'btn-danger-ghost btn-sm', async () => { if (!await confirmDialog('Remove ' + z.name + '?', 'They will no longer see ' + first + '\'s record or bookings.', 'Remove', 'btn-danger')) return; try { await api('/family/' + z.id + '/end', { method: 'POST' }); toast('Removed'); render(); } catch (e) { toast(e.message); } }));
        g.append(row); });
      if (!(p.guardians || []).length) g.append(h(`<div class="small muted">Only you so far.</div>`));
      g.append(btn('Add another parent or guardian', 'btn-ghost btn-sm', () => guardianDialog(p), 'plus'));
      mine.querySelector('.list').append(g);
    } });
  if (!F.manage.length) mine.querySelector('.list').append(emptyState('No one yet', 'Add your children so you can book visits, see their records and get their vaccination reminders.'));
  const them = card('People who can help manage your care', h('<div class="list"></div>'), btn('Give access', 'btn-ghost btn-sm', grantDialog, 'plus'));
  F.managedBy.forEach(p => { const r = h(`<div class="li"><span class="ico">${ic('family')}</span><div class="main"><div class="t">${esc(p.proxyName)}</div><div class="sub">${esc(p.relation)} · since ${fmtDate(p.createdAt)}</div></div></div>`);
    r.append(btn('Remove access', 'btn-danger-ghost btn-sm', async () => { if (!await confirmDialog('Remove ' + p.proxyName + '\'s access?', 'They will no longer see your records or book for you.', 'Remove', 'btn-danger')) return; await api('/family/' + p.id + '/end', { method: 'POST' }); toast('Access removed'); render(); }));
    them.querySelector('.list').append(r); });
  if (!F.managedBy.length) them.querySelector('.list').append(emptyState('Only you', 'You can let a family member (for example an adult son or daughter) book for you and see your records. They need their own Telecare account.'));
  return wrap(pageHead('My health', 'Family', 'Manage your children\'s care, or let a family member help with yours. Everything they do is recorded.'), mine, h('<div style="height:14px"></div>'), them);
};
function addChildDialog() {
  const body = h(`<div><div class="field" style="margin-top:0"><label for="fc_name">Child's full name</label><input type="text" id="fc_name" maxlength="120"></div>
    <div class="frow"><div class="field" style="margin:0"><label for="fc_dob">Date of birth</label><input type="date" id="fc_dob"></div><div class="field" style="margin:0"><label for="fc_sex">Sex</label><select id="fc_sex"><option></option><option>Female</option><option>Male</option></select></div></div>
    <p class="small muted" style="margin-top:10px">Your child gets their own health record. You book their visits and see their results by switching to them at the top of the screen.</p><div class="formerr"></div></div>`);
  modal({ title: 'Add a child', body, actions: [{ label: 'Cancel' }, { label: 'Add', kind: 'btn-primary', onClick: async b => { try { await api('/family/dependants', { body: { name: val(b, '#fc_name'), dob: val(b, '#fc_dob'), sex: val(b, '#fc_sex') } }); toast('Added. Switch to them from the top of the screen.'); setTimeout(() => location.reload(), 900); } catch (e) { errBox(b, e.message); return false; } } }] });
}
function guardianDialog(p) {
  const first = p.ownerName.split(' ')[0];
  const body = h(`<div><div class="field" style="margin-top:0"><label for="gd_n">Their full name</label><input type="text" id="gd_n" maxlength="120"></div>
    <div class="frow"><div class="field" style="margin:0"><label for="gd_r">Relationship to ${esc(first)}</label><input type="text" id="gd_r" maxlength="40" placeholder="e.g. Father, mother, grandmother"></div>
    <div class="field" style="margin:0"><label for="gd_l">Access</label><select id="gd_l"><option value="view">View only</option><option value="full">Full access</option></select></div></div>
    <div class="frow"><div class="field" style="margin:0"><label for="gd_e">Email <span class="muted">(optional)</span></label><input type="email" id="gd_e" maxlength="200"></div>
    <div class="field" style="margin:0"><label for="gd_p">Mobile <span class="muted">(if no email)</span></label><input type="tel" id="gd_p" maxlength="40" placeholder="473 ..."></div></div>
    <p class="small muted" style="margin-top:10px"><b>View only:</b> they can see ${esc(first)}'s health file, results, vaccinations and bookings, but cannot book, cancel or message the doctor. <b>Full access:</b> they can do everything you can.<br>They do not need a Telecare account. We make one for them and give you a link to send them.</p><div class="formerr"></div></div>`);
  modal({ title: 'Add a parent or guardian for ' + first, body, actions: [{ label: 'Cancel' }, { label: 'Add', kind: 'btn-primary', onClick: async b => {
    try { const R = await api('/family/' + p.ownerId + '/guardians', { body: { name: val(b, '#gd_n'), relation: val(b, '#gd_r'), level: val(b, '#gd_l'), email: val(b, '#gd_e'), phone: val(b, '#gd_p') } });
      if (R.created) setTimeout(() => inviteResult(R.guardian.name, R, first), 50); else toast(R.guardian.name + ' can now see ' + first + '\'s record');
      render(); } catch (e) { errBox(b, e.message); return false; } } }] });
}
/* shows the sign-in ID and the one-time link so the parent can send it by WhatsApp or text */
function inviteResult(name, R, first) {
  const msg = 'Hi ' + name.split(' ')[0] + ', I added you on Telecare Grenada so you can see ' + (first ? first + '\'s' : 'our child\'s') + ' health record and bookings.' + (R.signInId ? ' Your sign-in ID is ' + R.signInId + '.' : '') + ' Set your password here (works once, 7 days): ' + R.inviteLink;
  const body = h(`<div><p>${R.emailed ? 'We emailed ' + esc(name) + ' a link to set a password.' : 'Send ' + esc(name) + ' this message by WhatsApp or text. The link works once and expires in 7 days.'}</p>
    ${R.signInId ? `<div class="field"><label>Sign-in ID</label><input type="text" readonly value="${esc(R.signInId)}"></div>` : ''}
    <div class="field"><label>Message to send</label><textarea readonly rows="5">${esc(msg)}</textarea></div></div>`);
  modal({ title: 'Invitation for ' + name, body, actions: [{ label: 'Done' }, { label: 'Copy message', kind: 'btn-primary', onClick: async b => { const t = b.querySelector('textarea');
    try { await navigator.clipboard.writeText(msg); toast('Copied'); } catch { t.focus(); t.select(); toast('Selected. Copy it with your keyboard.'); } return false; } }] });
}
function grantDialog() {
  const body = h(`<div><div class="field" style="margin-top:0"><label for="fg_e">Their Telecare email</label><input type="email" id="fg_e"></div><div class="field"><label for="fg_r">Relationship</label><input type="text" id="fg_r" placeholder="e.g. Daughter, son, spouse, carer" maxlength="40"></div>
    <p class="small muted" style="margin-top:10px">They will be able to see your records, book visits and message your doctors for you. You can remove their access at any time.</p><div class="formerr"></div></div>`);
  modal({ title: 'Give a family member access', body, actions: [{ label: 'Cancel' }, { label: 'Give access', kind: 'btn-primary', onClick: async b => { try { await api('/family/grant', { body: { email: val(b, '#fg_e'), relation: val(b, '#fg_r') } }); toast('Access given'); render(); } catch (e) { errBox(b, e.message); return false; } } }] });
}

/* ======================= patient home: queue, admission, feedback, simple mode ======================= */
const _pvHome = PV.home;
PV.home = async p => {
  const [node, Q, FB] = await Promise.all([_pvHome(p), api('/me/queue', { bg: true }).catch(() => null), api('/feedback/pending', { bg: true }).catch(() => null)]);
  const top = h('<div class="stack" style="margin-bottom:14px"></div>');
  if (Q && Q.admission) top.append(h(`<div class="callout info">${ic('bed', 18)}<div><b>You are in ${esc(Q.admission.ward)}, bed ${esc(Q.admission.bed)}</b> at ${esc(Q.admission.facility)} since ${fmtDate(Q.admission.since)}. Your family can see this in the app.</div></div>`));
  (Q ? Q.items : []).forEach(q => top.append(h(`<div class="card card-pad queuecard"><div class="row" style="gap:14px;align-items:center"><div class="qpos">${q.position ? esc(String(q.position)) : ic('clock', 22)}</div><div><b>${esc(q.label)}</b>
    <div class="small muted">${q.position ? (q.position === 1 ? 'You are next.' : 'You are number ' + q.position + ' in line. About ' + q.waitMin + ' minutes.') : 'Today at ' + fmtTime(q.start) + '. ' + (q.kind === 'visit' ? 'Check in from Visits when you are ready.' : 'Tell the desk when you arrive.')}</div></div></div></div>`)));
  if (FB && FB.pending.length) {
    const f = FB.pending[0];
    const c = h(`<div class="card card-pad"><b>How was your ${esc(f.label.toLowerCase().startsWith('visit') ? 'visit' : 'test')}?</b><div class="small muted">${esc(f.label)}, ${fmtDate(f.at)}</div><div class="stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">${ic('star', 26)}</button>`).join('')}</div></div>`);
    c.querySelectorAll('.stars button').forEach(b => b.onclick = () => feedbackDialog(f, Number(b.dataset.n)));
    top.append(c);
  }
  if (document.documentElement.classList.contains('simple')) {
    const big = h(`<div class="bigbtns">${[['visits', 'cal', 'Book or join a visit'], ['messages', 'msg', 'Message my doctor'], ['results', 'flask', 'My results'], ['procedures', 'scan', 'Tests & scans'], ['file', 'folder', 'My health file'], ['reminders', 'pill', 'My medicines']]
      .map(([r, i, l]) => `<a href="#/${r}" class="bigbtn">${ic(i, 30)}<span>${l}</span></a>`).join('')}</div>`);
    top.append(big);
    const w = node.querySelector('.pagehead'); const wrapEl = h('<div class="wrap"></div>'); if (w) wrapEl.append(w); wrapEl.append(top);
    wrapEl.append(h(`<div class="callout crit" style="margin-top:14px">${ic('alert', 16)}<div>For chest pain, trouble breathing or severe bleeding, call <b>911</b>.</div></div>`));
    return wrapEl;
  }
  if (top.children.length) { const ph = node.querySelector('.pagehead'); if (ph) ph.after(top); else node.prepend(top); }
  return node;
};
function feedbackDialog(f, n) {
  let rating = n;
  const body = h(`<div><div class="stars big" role="radiogroup">${[1, 2, 3, 4, 5].map(k => `<button type="button" data-n="${k}" class="${k <= n ? 'on' : ''}" aria-label="${k} stars">${ic('star', 30)}</button>`).join('')}</div>
    <div class="field"><label for="fb_c">Anything to tell us? (optional)</label><textarea id="fb_c" rows="3" maxlength="600" placeholder="What went well, and what could be better"></textarea></div><p class="small muted">Staff see your comment without your name.</p><div class="formerr"></div></div>`);
  body.querySelectorAll('.stars button').forEach(b => b.onclick = () => { rating = Number(b.dataset.n); body.querySelectorAll('.stars button').forEach(z => z.classList.toggle('on', Number(z.dataset.n) <= rating)); });
  modal({ title: f.label, body, actions: [{ label: 'Cancel' }, { label: 'Send', kind: 'btn-primary', onClick: async b => { try { await api('/feedback', { body: { kind: f.kind, refId: f.refId, rating, comment: val(b, '#fb_c') } }); toast('Thank you for your feedback'); render(); } catch (e) { errBox(b, e.message); return false; } } }] });
}

/* ======================= medicine reminders ======================= */
PV.reminders = async () => {
  const R = await api('/me/med-reminders');
  let items = R.items.slice();
  const box = h('<div class="stack"></div>');
  const draw = () => {
    box.innerHTML = '';
    const names = [...new Set(R.meds.concat(items.map(i => i.name)))];
    if (!names.length) { box.append(card(null, emptyState('No medicines on your list', 'When your doctor prescribes something, it appears here so you can set reminder times.'))); return; }
    names.forEach(nm => {
      const it = items.find(i => i.name === nm) || { name: nm, times: [] };
      const c = h(`<div class="card card-pad"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div><b>${esc(nm)}</b><div class="small muted">${it.times.length ? 'Reminders at ' + it.times.join(', ') : 'No reminders'}</div></div><div class="wrapflex times"></div></div></div>`);
      const t = c.querySelector('.times');
      ['07:00', '08:00', '12:00', '18:00', '20:00', '22:00'].forEach(tm => { const b = h(`<button type="button" class="chip ${it.times.includes(tm) ? 'on' : ''}" aria-pressed="${it.times.includes(tm)}">${tm}</button>`);
        b.onclick = () => { const cur = items.find(i => i.name === nm); if (cur) { cur.times = cur.times.includes(tm) ? cur.times.filter(z => z !== tm) : cur.times.concat(tm).sort(); if (!cur.times.length) items = items.filter(i => i !== cur); } else items.push({ name: nm, times: [tm] }); draw(); };
        t.append(b); });
      box.append(c);
    });
  };
  draw();
  const save = btn('Save reminders', 'btn-primary', async () => { await api('/me/med-reminders', { method: 'PUT', body: { items } }); toast('Reminders saved'); }, 'check');
  return wrap(pageHead('My health', 'Medicine reminders', 'Pick the times you take each medicine. You get a reminder in the app, and by WhatsApp or SMS if you turned that on in Settings. You also get a reminder 5 days before a supply runs out.', [save]), box);
};

/* ======================= vaccinations ======================= */
const VS = { done: ['Given', 'good'], due: ['Due now', 'warn'], overdue: ['Overdue', 'crit'], upcoming: ['Upcoming', 'neutral'] };
function vaccineTable(V) {
  return h(`<div class="table-wrap"><table class="t"><thead><tr><th>Vaccine</th><th>Dose</th><th>Due</th><th>Status</th></tr></thead><tbody>${V.items.map(i => `<tr><td><b>${esc(i.name)}</b></td><td class="tnum">${i.dose} of ${i.of}</td><td class="tnum small">${fmtDate(i.dueAt)}</td><td><span class="pill ${VS[i.status][1]}">${VS[i.status][0]}</span>${i.givenOn ? ' <span class="small faint">' + esc(i.givenOn) + '</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`);
}
PV.vaccines = async () => {
  const V = await api('/me/vaccines');
  if (!V.child) {
    const me = await api('/me/file'); const imms = (me.patient && me.patient.immunizations) || [];
    return wrap(pageHead('My health', 'Vaccinations', 'Your vaccination record.'), card('Vaccines on record', h(`<div class="list">${imms.map(i => `<div class="li"><span class="ico">${ic('syringe')}</span><div class="main"><div class="t">${esc(i.name)}</div><div class="sub">${esc(i.date || '')}</div></div></div>`).join('') || '<div class="muted small" style="padding:14px">None recorded yet.</div>'}</div>`)),
      h(`<p class="small muted" style="margin-top:12px">For children, switch to them from the top of the screen to see their schedule.</p>`));
  }
  const over = V.items.filter(i => i.status === 'overdue');
  return wrap(pageHead('My health', 'Vaccinations', V.note), over.length ? h(`<div class="callout crit" style="margin-bottom:14px">${ic('alert', 17)}<div><b>${over.length} overdue.</b> Visit your health centre. Bring the child health book.</div></div>`) : h(`<div class="callout good" style="margin-bottom:14px">${ic('check', 17)}<div><b>Up to date.</b> We will remind you when the next one is due.</div></div>`), card(null, vaccineTable(V)));
};
function vaccineCard(pid, canRecord) {
  const c = card('Childhood vaccinations', h('<div class="card-body vbody"><div class="muted small">Loading…</div></div>'));
  api('/patients/' + pid + '/vaccines').then(V => {
    const b = c.querySelector('.vbody'); b.innerHTML = '';
    if (!V.child) { c.remove(); return; }
    const over = V.items.filter(i => i.status === 'overdue');
    b.append(h(`<p class="small ${over.length ? '' : 'muted'}" style="margin-bottom:8px">${over.length ? '<b style="color:var(--crit)">' + over.length + ' overdue</b>: ' + over.map(i => esc(i.name) + ' dose ' + i.dose).join(', ') : 'Up to date.'}</p>`), vaccineTable(V));
    if (canRecord) b.append(h('<div style="margin-top:10px"></div>'), btn('Record a vaccination', 'btn-primary btn-sm', () => recordVaccine(pid, V), 'syringe'));
  }).catch(() => c.remove());
  c.style.gridColumn = '1 / -1';
  return c;
}
function recordVaccine(pid, V) {
  const body = h(`<div><div class="field" style="margin-top:0"><label for="rv_v">Vaccine</label><select id="rv_v">${V.vaccines.map(v => `<option value="${v.key}">${esc(v.name)}</option>`).join('')}</select></div>
    <div class="frow"><div class="field" style="margin:0"><label for="rv_d">Date given</label><input type="date" id="rv_d" value="${isoDate(new Date())}"></div><div class="field" style="margin:0"><label for="rv_l">Batch / lot number</label><input type="text" id="rv_l" maxlength="40"></div></div>
    <div class="field"><label for="rv_s">Site</label><select id="rv_s"><option>Left thigh</option><option>Right thigh</option><option>Left arm</option><option>Right arm</option><option>Oral</option></select></div><div class="formerr"></div></div>`);
  modal({ title: 'Record vaccination', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => { try { await api('/patients/' + pid + '/vaccinations', { body: { vaccine: val(b, '#rv_v'), date: val(b, '#rv_d'), lot: val(b, '#rv_l'), site: val(b, '#rv_s') } }); toast('Vaccination recorded'); render(); } catch (e) { errBox(b, e.message); return false; } } }] });
}

/* ======================= doctor's chart: referral letters, notifiable diseases, vaccinations ======================= */
const _chart2 = CV.chart;
CV.chart = async param => {
  const node = await _chart2(param);
  const [pid, tab = 'summary'] = (param || '').split('/');
  const acts = node.querySelector('.banner .actions'), name = ((node.querySelector('.banner h2') || {}).firstChild || {}).textContent || '';
  if (acts) acts.append(btn('Referral letter', 'btn-ghost btn-sm', () => letterDialog({ id: pid, name: name.trim() }), 'letter'), btn('Report disease', 'btn-ghost btn-sm', () => notifiableDialog({ id: pid, name: name.trim() }), 'virus'));
  if (tab === 'summary') { const g = node.querySelector('.grid'); if (g) g.append(vaccineCard(pid, true)); }
  return node;
};
async function letterDialog(p) {
  const docs = (S.meta.directory || S.meta.clinicians || []).filter(d => d.id !== S.user.id);
  const body = h(`<div><p class="small muted" style="margin-bottom:8px">For <b>${esc(p.name)}</b>. Their problems, medicines, allergies and latest readings are added automatically.</p>
    <div class="field" style="margin-top:0"><label for="lt_to">Refer to</label><select id="lt_to">${docs.map(d => `<option value="${d.id}">${esc(d.name)} · ${esc(d.specialty || '')} · ${esc(d.practiceName || '')}</option>`).join('')}</select></div>
    <div class="field"><label for="lt_u">Urgency</label><select id="lt_u"><option value="routine">Routine</option><option value="soon">Soon (within 2 weeks)</option><option value="urgent">Urgent</option></select></div>
    <div class="field"><label for="lt_r">Reason for referral</label><textarea id="lt_r" rows="4" maxlength="1000"></textarea></div>
    <div class="field"><label for="lt_q">Question for the specialist (optional)</label><input type="text" id="lt_q" maxlength="600"></div>
    <p class="small muted">They can treat ${esc(p.name.split(' ')[0])} and reply to you. ${esc(p.name.split(' ')[0])} is told about the referral.</p><div class="formerr"></div></div>`);
  modal({ title: 'Referral letter', wide: true, body, actions: [{ label: 'Cancel' }, { label: 'Send letter', kind: 'btn-primary', icon: 'send', onClick: async b => { try { await api('/patients/' + p.id + '/letters', { body: { toId: val(b, '#lt_to'), urgency: val(b, '#lt_u'), reason: val(b, '#lt_r'), question: val(b, '#lt_q') } }); toast('Referral sent'); } catch (e) { errBox(b, e.message); return false; } } }] });
}
async function notifiableDialog(p) {
  const { conditions } = await api('/notifiable');
  const body = h(`<div><p class="small muted" style="margin-bottom:8px">Reports go to the Ministry of Health surveillance team. Signing a visit with a notifiable diagnosis (for example dengue A90) reports it automatically.</p>
    <div class="field" style="margin-top:0"><label for="nf_c">Condition</label><select id="nf_c">${conditions.map(c => `<option value="${c.key}">${esc(c.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="nf_o">Date symptoms started</label><input type="date" id="nf_o" value="${isoDate(new Date())}"></div><div class="field"><label for="nf_n">Notes (optional)</label><textarea id="nf_n" rows="2" maxlength="600" placeholder="e.g. Rapid test positive; travel history"></textarea></div><div class="formerr"></div></div>`);
  modal({ title: 'Report a notifiable disease: ' + p.name, body, actions: [{ label: 'Cancel' }, { label: 'Report', kind: 'btn-primary', onClick: async b => { try { const r = await api('/patients/' + p.id + '/notifiable', { body: { condition: val(b, '#nf_c'), onset: val(b, '#nf_o'), notes: val(b, '#nf_n') } }); toast(r.case.condition + ' reported to the Ministry'); } catch (e) { errBox(b, e.message); return false; } } }] });
}
const LS = { sent: ['Sent', 'warn'], accepted: ['Accepted', 'info'], replied: ['Replied', 'good'] };
async function lettersPage() {
  const { letters } = await api('/letters');
  const row = l => { const r = h(`<div class="li"><span class="ico">${ic('letter')}</span><div class="main"><div class="t">${esc(l.patientName)} <span class="pill ${LS[l.status][1]}">${LS[l.status][0]}</span>${l.urgency !== 'routine' ? ` <span class="pill ${l.urgency === 'urgent' ? 'crit' : 'warn'}">${l.urgency === 'urgent' ? 'Urgent' : 'Soon'}</span>` : ''}</div>
      <div class="sub">${l.direction === 'in' ? 'From ' + esc(l.fromName) : 'To ' + esc(l.toName)} · ${rel(l.createdAt)} · ${esc(l.mrn)}</div><div class="sub faint">${esc(l.reason.slice(0, 160))}</div></div><div class="wrapflex acts"></div></div>`);
    const a = r.querySelector('.acts');
    a.append(btn('Letter', 'btn-ghost btn-sm', () => savePdf('/api/letters/' + l.id + '/pdf', 'referral.pdf'), 'doc'));
    if (S.user.role === 'clinician') a.append(btn('Chart', 'btn-ghost btn-sm', () => go('chart/' + l.patientId)));
    if (l.direction === 'in' && l.status === 'sent' && S.user.role === 'clinician') a.append(btn('Accept', 'btn-primary btn-sm', async () => { await api('/letters/' + l.id + '/accept', { method: 'POST' }); toast('Accepted. The referring doctor was told.'); render(); }, 'check'));
    if (l.direction === 'in' && l.status !== 'replied' && S.user.role === 'clinician') a.append(btn('Reply', 'btn-ghost btn-sm', () => {
      const body = h(`<div><div class="note-box small" style="margin-bottom:10px">${esc(l.reason)}${l.question ? '<br><b>Question:</b> ' + esc(l.question) : ''}</div><div class="field"><label for="lr_t">Your reply (findings and plan)</label><textarea id="lr_t" rows="6" maxlength="4000"></textarea></div><div class="formerr"></div></div>`);
      modal({ title: 'Reply to ' + l.fromName, wide: true, body, actions: [{ label: 'Cancel' }, { label: 'Send reply', kind: 'btn-primary', onClick: async b => { try { await api('/letters/' + l.id + '/reply', { body: { text: val(b, '#lr_t') } }); toast('Reply sent'); render(); } catch (e) { errBox(b, e.message); return false; } } }] });
    }, 'send'));
    if (l.reply && l.direction === 'out') a.append(btn('Read reply', 'btn-primary btn-sm', () => modal({ title: 'Reply from ' + l.toName, body: `<div class="note-box" style="white-space:pre-wrap">${esc(l.reply)}</div>`, actions: [{ label: 'Close', kind: 'btn-primary' }] })));
    return r; };
  const inc = card('Received', h('<div class="list"></div>')), out = card('Sent', h('<div class="list"></div>'));
  letters.filter(l => l.direction === 'in').forEach(l => inc.querySelector('.list').append(row(l))); letters.filter(l => l.direction === 'out').forEach(l => out.querySelector('.list').append(row(l)));
  if (!inc.querySelector('.li')) inc.querySelector('.list').append(emptyState('None', 'Referrals sent to you appear here.'));
  if (!out.querySelector('.li')) out.querySelector('.list').append(emptyState('None', S.user.role === 'clinician' ? 'Send one from a patient\'s chart.' : 'Send one from a patient\'s nursing chart.'));
  return wrap(pageHead('Clinical', 'Referral letters', 'Letters between doctors and facilities, with a PDF copy. Accepting a referral lets you treat the patient.'), inc, h('<div style="height:14px"></div>'), out);
}
CV.letters = lettersPage; NV.letters = lettersPage;

/* nursing chart: vaccinations and referral letters */
const _nvPatient = NV.patient;
NV.patient = async pid => {
  const node = await _nvPatient(pid);
  const g = node.querySelector('.grid'); if (g) g.append(vaccineCard(pid, true));
  const acts = node.querySelector('.banner .actions'), nm = ((node.querySelector('.banner h2') || {}).textContent || '').trim();
  if (acts) { if (!S.meta.directory) { try { S.meta.directory = (await api('/meta')).clinicians; } catch {} } acts.append(btn('Referral letter', 'btn-ghost btn-sm', () => letterDialog({ id: pid, name: nm }), 'letter')); }
  return node;
};

/* ======================= prescribing alerts and stock ======================= */
const _api = api;
api = async function (path, opts = {}) {
  try { return await _api(path, opts); }
  catch (e) {
    if (e.code === 'rx_alerts' && opts.body && /\/prescriptions$/.test(path)) {
      const r = await rxAlertDialog(e);
      if (r) return _api(path, { ...opts, body: { ...opts.body, acknowledged: true } });
      const x = new Error('Prescription not sent'); x.status = 409; throw x;
    }
    if (offlineQueueable(path, opts) && (!navigator.onLine || e instanceof TypeError || e.status === 0)) return queueOffline(path, opts);
    throw e;
  }
};
function rxAlertDialog(e) {
  return new Promise(res => {
    let decided = false;
    const body = h(`<div><p class="muted" style="margin-bottom:10px">Telecare found the following. Prescribe only if you are sure.</p><div class="stack">${e.alerts.map(a => `<div class="callout ${a.severity === 'major' ? 'crit' : 'warn'} small">${ic('alert', 15)}<div><b>${a.severity === 'major' ? 'Major' : 'Moderate'} · ${esc(a.kind)}</b><br>${esc(a.message)}</div></div>`).join('')}</div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="rxa_ok"> I have reviewed these alerts and still want to prescribe</label><div class="formerr"></div></div>`);
    modal({ title: 'Prescribing alerts', body, actions: [{ label: 'Do not prescribe', onClick: () => { decided = true; res(false); } }, { label: 'Prescribe anyway', kind: 'btn-danger', onClick: b => { if (!b.querySelector('#rxa_ok').checked) { errBox(b, 'Tick the box to confirm'); return false; } decided = true; res(true); } }] });
    const obs = new MutationObserver(() => { if (!document.body.contains(body)) { obs.disconnect(); if (!decided) res(false); } }); obs.observe(document.body, { childList: true });
  });
}
const _enc = CV.encounter;
CV.encounter = async aid => {
  const node = await _enc(aid);
  try {
    const { appointment: a } = await _api('/appointments/' + aid, { bg: true });
    const rxIn = node.querySelector('#rx_n');
    if (rxIn && a) {
      const hint = h('<div class="small rxhint" style="margin-top:6px"></div>'); rxIn.closest('form').after(hint);
      const check = async () => { const n = rxIn.value.trim(); if (n.length < 3) { hint.innerHTML = ''; return; }
        try { const r = await _api('/patients/' + a.patientId + '/rx-check', { body: { name: n }, bg: true });
          hint.innerHTML = r.alerts.map(z => `<div style="color:var(--${z.severity === 'major' ? 'crit' : 'warn'})">${ic('alert', 13)} ${esc(z.message)}</div>`).join('') +
            (r.stock ? `<div class="faint">${ic('box', 13)} ${esc(r.stock.pharmacy || 'Pharmacy')}: ${r.stock.status === 'ok' ? 'in stock' + (r.stock.qty != null ? ' (' + r.stock.qty + ' ' + esc(r.stock.unit || '') + ')' : '') : r.stock.status === 'low' ? '<b>low stock</b> (' + r.stock.qty + ')' : r.stock.status === 'out' ? '<b style="color:var(--crit)">out of stock</b>' : 'not on the stock list'}</div>` : ''); } catch {} };
      rxIn.addEventListener('change', check); rxIn.addEventListener('blur', check);
    }
    /* templates and dictation for the visit note */
    const note = node.querySelector('#enc_note'), inst = node.querySelector('#enc_inst');
    if (note) {
      const all = noteTemplates();
      const bar = h(`<div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 8px"><select class="tplsel" aria-label="Insert a template" style="max-width:260px"><option value="">Insert a template…</option>${all.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join('')}</select></div>`);
      bar.querySelector('select').onchange = e => { const t = all[e.target.value]; if (!t) return; note.value = note.value.trim() && !/^S:\s*O:\s*A:\s*P:\s*$/.test(note.value.trim()) ? note.value + '\n\n' + t.text : t.text; note.dispatchEvent(new Event('input', { bubbles: true })); e.target.value = ''; };
      const mic = dictateButton(note); if (mic) bar.append(mic);
      note.before(bar);
      if (inst) { const m2 = dictateButton(inst); if (m2) { m2.style.marginBottom = '6px'; m2.style.width = 'auto'; m2.style.alignSelf = 'flex-start'; const holder = h('<div></div>'); holder.append(m2); inst.before(holder); } }
    }
  } catch {}
  return node;
};
const BUILTIN_TEMPLATES = [
  { name: 'General SOAP', text: 'S: \nO: BP / , HR , SpO2 %, Temp \nA: \nP: ' },
  { name: 'Hypertension review', text: 'S: Home BP readings . Adherence to medicines: . Side effects: none. Chest pain / headaches: none.\nO: BP / , HR . \nA: Hypertension, control.\nP: Continue . Home BP diary. Kidney function and potassium. Review in  weeks.' },
  { name: 'Diabetes review', text: 'S: Home glucose  to  mmol/L. Hypos: none. Diet and activity: .\nO: Weight  kg. Feet checked: .\nA: Type 2 diabetes, control.\nP: Continue . HbA1c. Eye screening. Review in 3 months.' },
  { name: 'Antenatal visit', text: 'S: Gestation  weeks. Fetal movements: . Bleeding/pain: none. Headache/visual change: none.\nO: BP / , urine protein , fundal height  cm, FHR .\nA: Pregnancy, progressing normally.\nP: Iron and folic acid. Next visit in  weeks. Warning signs explained.' },
  { name: 'Child with fever', text: 'S: Fever for  days, max . Feeding: . Wet nappies: . Rash: . Vaccinations up to date: .\nO: Temp , HR , RR , SpO2 %. Alert and playful: . \nA: \nP: Paracetamol by weight. Fluids. Red flags explained (drowsy, not drinking, breathing difficulty, non-blanching rash).' },
  { name: 'Mental health review', text: 'S: Mood , sleep , appetite . Thoughts of self-harm: . Medication adherence and side effects: .\nO: Appearance and behaviour , speech , affect .\nA: \nP: Safety plan reviewed. Crisis numbers given. Follow-up in  weeks.' }
];
const noteTemplates = () => BUILTIN_TEMPLATES.concat((S.user.templates || []));
function dictateButton(ta) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return null;
  let rec = null;
  const b = btn('Dictate', 'btn-ghost btn-sm', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = 'en-GB'; rec.continuous = true; rec.interimResults = false;
    rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) { const t = e.results[i][0].transcript.trim(); ta.value += (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + t; ta.dispatchEvent(new Event('input', { bubbles: true })); } };
    rec.onend = () => { rec = null; b.classList.remove('btn-danger'); b.querySelector('span').textContent = 'Dictate'; };
    rec.onerror = ev => toast(ev.error === 'not-allowed' ? 'Allow the microphone to dictate' : 'Dictation stopped', true);
    rec.start(); b.classList.add('btn-danger'); b.querySelector('span').textContent = 'Stop dictation'; toast('Listening… speak your note');
  }, 'mic');
  b.type = 'button'; return b;
}
function templatesCard(list) {
  const c = card('My note templates', h(`<div class="card-body"><p class="small muted" style="margin-bottom:8px">Your own templates appear with the built-in ones (SOAP, hypertension, diabetes, antenatal, child with fever, mental health) when you write a visit note.</p><div class="tpls stack"></div></div>`));
  const box = c.querySelector('.tpls'); let items = list.slice();
  const draw = () => { box.innerHTML = ''; items.forEach((t, i) => { const r = h(`<div class="note-box"><div class="row" style="justify-content:space-between"><b>${esc(t.name)}</b></div><div class="small" style="white-space:pre-wrap">${esc(t.text.slice(0, 200))}</div></div>`);
    r.querySelector('.row').append(btn('Remove', 'btn-ghost btn-sm', async () => { items.splice(i, 1); await api('/me/settings', { method: 'PUT', body: { templates: items } }); S.user.templates = items; draw(); })); box.append(r); }); };
  draw();
  c.querySelector('.card-body').append(btn('Add template', 'btn-ghost btn-sm', () => {
    const body = h(`<div><div class="field" style="margin-top:0"><label for="tp_n">Name</label><input type="text" id="tp_n" maxlength="60"></div><div class="field"><label for="tp_t">Text</label><textarea id="tp_t" rows="8" maxlength="4000">S: \nO: \nA: \nP: </textarea></div></div>`);
    modal({ title: 'New template', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => { items.push({ name: val(b, '#tp_n'), text: b.querySelector('#tp_t').value }); try { await api('/me/settings', { method: 'PUT', body: { templates: items } }); S.user.templates = items; draw(); toast('Template saved'); } catch (e) { items.pop(); toast(e.message, true); } } }] });
  }, 'plus'));
  return c;
}

/* ======================= wards and beds ======================= */
async function wardsPage(sel) {
  const W = await api('/wards'), role = S.user.role, names = role !== 'hospadmin';
  const wardId = sel && W.wards.some(w => w.id === sel) ? sel : (W.wards[0] || {}).id;
  const tot = W.wards.reduce((s, w) => s + w.beds.length, 0), occ = W.wards.reduce((s, w) => s + w.beds.filter(b => !b.free).length, 0);
  const k = h('<div class="kpis"></div>');
  k.append(kpiH('Beds', tot, W.wards.length + ' wards', 'bed', '#/wards'), kpiH('Occupied', occ, tot ? Math.round(100 * occ / tot) + '% occupancy' : '', 'users', '#/wards', tot && occ / tot > 0.85 ? 'attn' : ''), kpiH('Free', tot - occ, 'Ready for admission', 'check', '#/wards'));
  const tabs = h(`<div class="tabs" style="margin-top:16px">${W.wards.map(w => `<button class="${w.id === wardId ? 'on' : ''}" data-w="${w.id}">${esc(w.name)}${w.facility && !/General Hospital$/.test(w.facility) ? ' · ' + esc(w.facility.replace(' Hospital', '')) : ''} (${w.beds.filter(b => !b.free).length}/${w.beds.length})</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('wards/' + b.dataset.w));
  const w = W.wards.find(z => z.id === wardId);
  const grid = h('<div class="bedgrid"></div>');
  (w ? w.beds : []).forEach(b => {
    const el = h(`<div class="bed ${b.free ? 'free' : 'taken'}"><div class="bl">${esc(b.label)}</div>${b.free ? '<div class="small faint">Free</div>' : names ? `<div class="bn">${esc(b.patientName)}</div><div class="small faint">${esc(b.mrn)} · ${b.since ? (Math.max(1, Math.ceil((Date.now() - b.since) / D))) + 'd' : ''}</div><div class="small faint">${esc(b.attending || '')}</div>${b.reason ? `<div class="small" style="margin-top:4px">${esc(b.reason)}</div>` : ''}${b.restricted ? '<span class="pill neutral">Restricted</span>' : ''}` : '<div class="small faint">Occupied</div>'}<div class="wrapflex acts" style="margin-top:6px"></div></div>`);
    const a = el.querySelector('.acts');
    if (b.free && names) a.append(btn('Admit', 'btn-primary btn-sm', () => admitDialog(W, w, b)));
    if (!b.free && names) {
      a.append(btn('Move', 'btn-ghost btn-sm', () => transferDialog(W, b)));
      if (role !== 'admin' && !b.restricted) a.append(btn('Handover', 'btn-ghost btn-sm', () => handoverDialog(b)));
      if (role === 'clinician' && !b.restricted) a.append(btn('Discharge', 'btn-ghost btn-sm', () => dischargeDialog(b)));
    }
    grid.append(el);
  });
  return wrap(pageHead('Hospital', role === 'hospadmin' ? 'Beds' : 'Wards & beds', names ? 'Admit to a free bed, move patients, write handovers and discharge.' : 'Bed numbers by ward. Patient names are not shown to administrators.'), k, tabs, grid);
}
async function admitDialog(W, w, b) {
  const pts = S.user.role === 'nurse' ? (await api('/hospital/nurse/patients')).patients : (await api('/patients')).patients;
  const body = h(`<div><p class="small muted" style="margin-bottom:8px">${esc(w.name)}, bed ${esc(b.label)}</p>
    <div class="field" style="margin-top:0"><label for="ad_p">Patient</label><input type="search" id="ad_q" placeholder="Search name or MRN" style="margin-bottom:6px"><select id="ad_p" size="6">${pts.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.mrn || '')})</option>`).join('')}</select></div>
    <div class="field"><label for="ad_d">Attending doctor</label><select id="ad_d">${W.doctors.map(d => `<option value="${d.id}">${esc(d.name)} · ${esc(d.specialty || '')}</option>`).join('')}</select></div>
    <div class="field"><label for="ad_r">Reason for admission</label><input type="text" id="ad_r" maxlength="400"></div><div class="formerr"></div></div>`);
  body.querySelector('#ad_q').oninput = e => { const q = e.target.value.toLowerCase(); [...body.querySelectorAll('#ad_p option')].forEach(o => { o.hidden = q && !o.textContent.toLowerCase().includes(q); }); };
  modal({ title: 'Admit patient', body, actions: [{ label: 'Cancel' }, { label: 'Admit', kind: 'btn-primary', onClick: async x => { try { await api('/admissions', { body: { patientId: val(x, '#ad_p'), wardId: w.id, bedId: b.id, attendingId: val(x, '#ad_d'), reason: val(x, '#ad_r') } }); toast('Admitted. The doctor was told.'); render(); } catch (e) { errBox(x, e.message); return false; } } }] });
}
function transferDialog(W, b) {
  const opts = W.wards.flatMap(w => w.beds.filter(z => z.free).map(z => `<option value="${w.id}|${z.id}">${esc(w.name)} · ${esc(z.label)}</option>`)).join('');
  const body = h(`<div><p class="small muted" style="margin-bottom:8px">${esc(b.patientName)}, now in bed ${esc(b.label)}</p><div class="field" style="margin-top:0"><label for="tr_b">Move to</label><select id="tr_b">${opts}</select></div><div class="formerr"></div></div>`);
  modal({ title: 'Move patient', body, actions: [{ label: 'Cancel' }, { label: 'Move', kind: 'btn-primary', onClick: async x => { const [wardId, bedId] = val(x, '#tr_b').split('|'); try { await api('/admissions/' + b.admissionId + '/transfer', { body: { wardId, bedId } }); toast('Moved'); render(); } catch (e) { errBox(x, e.message); return false; } } }] });
}
function handoverDialog(b) {
  const body = h(`<div><p class="small muted" style="margin-bottom:8px">${esc(b.patientName)}, bed ${esc(b.label)}</p><div class="field" style="margin-top:0"><label for="ho_t">Handover (situation, background, assessment, recommendation)</label><textarea id="ho_t" rows="6" maxlength="3000" placeholder="S: \nB: \nA: \nR: "></textarea></div><div class="formerr"></div></div>`);
  const m = dictateButton(body.querySelector('#ho_t')); if (m) body.querySelector('.field').append(m);
  modal({ title: 'Handover', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async x => { try { await api('/admissions/' + b.admissionId + '/handover', { body: { text: val(x, '#ho_t') } }); toast('Handover saved'); } catch (e) { errBox(x, e.message); return false; } } }] });
}
function dischargeDialog(b) {
  const body = h(`<div><p class="small muted" style="margin-bottom:8px">${esc(b.patientName)}, bed ${esc(b.label)}</p><div class="field" style="margin-top:0"><label for="dc_s">Discharge summary and follow-up plan</label><textarea id="dc_s" rows="7" maxlength="4000"></textarea></div><div class="formerr"></div></div>`);
  modal({ title: 'Discharge', body, actions: [{ label: 'Cancel' }, { label: 'Discharge', kind: 'btn-primary', onClick: async x => { try { await api('/admissions/' + b.admissionId + '/discharge', { body: { summary: val(x, '#dc_s') } }); toast('Discharged. The patient was notified.'); render(); } catch (e) { errBox(x, e.message); return false; } } }] });
}
async function roundPage() {
  const all = S.user.role === 'nurse' || route().param === 'all';
  const { patients } = await api('/admissions/round' + (all && S.user.role !== 'nurse' ? '?all=1' : ''));
  const list = h('<div class="stack"></div>');
  patients.forEach(p => {
    const v = p.vitals;
    const c = h(`<div class="card card-pad"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div><b>${esc(p.patientName)}</b> <span class="small faint">${esc(p.mrn)}</span>${p.restricted ? ' <span class="pill neutral">Restricted</span>' : ''}
      <div class="small muted">${esc(p.ward)} · bed ${esc(p.bed)} · day ${p.days} · ${esc(p.attending)}</div>${p.reason ? `<div class="small">${esc(p.reason)}</div>` : ''}</div><div class="wrapflex acts"></div></div>
      ${p.allergies && p.allergies.length ? `<div class="wrapflex" style="margin-top:6px">${p.allergies.map(a => `<span class="chip allergy">${esc(a)}</span>`).join('')}</div>` : ''}
      ${v ? `<div class="facts small" style="margin-top:8px">${v.sys ? `<span>BP <b>${v.sys}/${v.dia}</b></span>` : ''}${v.hr ? `<span>HR <b>${v.hr}</b></span>` : ''}${v.spo2 ? `<span>SpO2 <b>${v.spo2}%</b></span>` : ''}${v.temp ? `<span>Temp <b>${v.temp}</b></span>` : ''}<span class="faint">${rel(v.at)}</span></div>` : ''}
      ${(p.notes || []).map(n => `<div class="note-box small" style="margin-top:8px"><b>${esc(n.kind)}</b> · ${esc(n.by)} · ${rel(n.at)}<div style="white-space:pre-wrap">${esc(n.text)}</div></div>`).join('')}</div>`);
    const a = c.querySelector('.acts');
    if (!p.restricted) { a.append(btn(S.user.role === 'nurse' ? 'Nursing chart' : 'Chart', 'btn-ghost btn-sm', () => go((S.user.role === 'nurse' ? 'patient/' : 'chart/') + p.patientId)));
      a.append(btn('Handover', 'btn-ghost btn-sm', () => handoverDialog({ admissionId: p.id, patientName: p.patientName, label: p.bed }))); }
    list.append(c);
  });
  if (!patients.length) list.append(card(null, emptyState('No inpatients', S.user.role === 'nurse' ? 'Admitted patients appear here.' : 'Patients admitted under you appear here.')));
  const acts = S.user.role === 'clinician' ? [btn(all ? 'Only mine' : 'All inpatients', 'btn-ghost', () => go(all ? 'round' : 'round/all'))] : [];
  return wrap(pageHead('Hospital', S.user.role === 'nurse' ? 'Inpatients' : 'Ward round', 'Latest readings and notes for each inpatient.', acts), list);
}
[CV, NV, KV, HV].forEach(V => { V.wards = wardsPage; }); CV.round = roundPage; NV.round = roundPage;

/* ======================= patient feedback (staff, owner, ministry) ======================= */
async function feedbackPage() {
  const F = await api('/feedback/summary');
  const k = h('<div class="kpis"></div>');
  k.append(kpiH('Average rating', F.average != null ? F.average + ' / 5' : '-', F.count + ' ratings, last ' + F.days + ' days', 'star', '#/feedback'), kpiH('5 stars', F.distribution[4], 'Excellent', 'check', '#/feedback'), kpiH('1 or 2 stars', F.distribution[0] + F.distribution[1], 'Needs attention', 'alert', '#/feedback', F.distribution[0] + F.distribution[1] ? 'attn' : ''));
  const max = Math.max(1, ...F.distribution);
  const dist = card('Ratings', h(`<div class="card-body">${[5, 4, 3, 2, 1].map(n => `<div class="row" style="gap:10px;margin:4px 0"><span class="tnum" style="width:44px">${n} ${ic('star', 12)}</span><div style="flex:1;background:var(--surface-2);border-radius:6px;height:12px"><div style="width:${100 * F.distribution[n - 1] / max}%;background:var(--accent);height:12px;border-radius:6px"></div></div><span class="tnum small" style="width:28px;text-align:right">${F.distribution[n - 1]}</span></div>`).join('')}</div>`));
  const com = card('Recent comments', h(`<div class="list">${F.recent.map(c => `<div class="li"><span class="ico">${ic('star')}</span><div class="main"><div class="t">${'★'.repeat(c.rating)}${'☆'.repeat(5 - c.rating)} <span class="small faint">· ${esc(c.about)} · ${rel(c.at)}</span></div><div class="sub">${esc(c.comment)}</div></div></div>`).join('') || '<div class="muted small" style="padding:14px">No comments yet.</div>'}</div>`));
  const g = h('<div class="grid g-main" style="margin-top:16px"><div class="stack"></div><div class="stack"></div></div>'); g.children[0].append(com); g.children[1].append(dist);
  return wrap(pageHead('Quality', 'Patient feedback', F.scope + '. Patients rate visits and tests after they happen. Comments are shown without names.'), k, g);
}
[CV, HV, OV, MV].forEach(V => { V.feedback = feedbackPage; });

/* ======================= government pharmacy stock ======================= */
RV.stock = async () => {
  const { items } = await api('/pharmacy/stock');
  const out = items.filter(i => i.status === 'out'), low = items.filter(i => i.status === 'low'), exp = items.filter(i => i.expiringSoon);
  const k = h('<div class="kpis"></div>');
  k.append(kpiH('Items', items.length, 'On the stock list', 'box', '#/stock'), kpiH('Out of stock', out.length, out.map(i => i.name).slice(0, 2).join(', ') || 'None', 'alert', '#/stock', out.length ? 'attn' : ''),
    kpiH('Low', low.length, 'At or below reorder level', 'clock', '#/stock', low.length ? 'attn' : ''), kpiH('Expiring in 60 days', exp.length, 'Use first or return', 'cal', '#/stock', exp.length ? 'attn' : ''));
  const t = tableCard(['Medicine', 'In stock', 'Reorder at', 'Expiry', 'Status', '']), tb = t.querySelector('tbody'); tb.innerHTML = '';
  items.forEach(i => { const r = h(`<tr><td><b>${esc(i.name)}</b> <span class="small faint">${esc(i.strength || '')}</span></td><td class="tnum">${i.qty} <span class="small faint">${esc(i.unit || '')}</span></td><td class="tnum">${i.reorder}</td><td class="tnum small">${esc(i.expiry || '-')}${i.expiringSoon ? ' <span class="pill warn">Soon</span>' : ''}</td>
      <td>${i.status === 'out' ? '<span class="pill crit">Out</span>' : i.status === 'low' ? '<span class="pill warn">Low</span>' : '<span class="pill good">OK</span>'}</td><td class="nolabel"><div class="wrapflex"></div></td></tr>`);
    r.querySelector('.wrapflex').append(btn('Receive', 'btn-ghost btn-sm', () => stockDialog(i, 1)), btn('Remove', 'btn-ghost btn-sm', () => stockDialog(i, -1)));
    tb.append(r); });
  return wrap(pageHead('Government pharmacy', 'Stock', 'Dispensing takes items out automatically. Doctors see whether a medicine is in stock when they prescribe.', [btn('Add item', 'btn-primary', addStockDialog, 'plus')]), k, h('<div style="height:16px"></div>'), t);
};
function stockDialog(i, sign) {
  const body = h(`<div><p class="small muted" style="margin-bottom:8px">${esc(i.name)} ${esc(i.strength || '')}: ${i.qty} in stock</p><div class="frow"><div class="field" style="margin:0"><label for="sk_n">${sign > 0 ? 'Quantity received' : 'Quantity removed'}</label><input type="number" id="sk_n" min="1"></div>
    ${sign > 0 ? `<div class="field" style="margin:0"><label for="sk_e">Expiry of this batch</label><input type="date" id="sk_e"></div>` : `<div class="field" style="margin:0"><label for="sk_r">Reason</label><select id="sk_r"><option>Expired</option><option>Damaged</option><option>Count correction</option><option>Sent to another facility</option></select></div>`}</div><div class="formerr"></div></div>`);
  modal({ title: sign > 0 ? 'Receive stock' : 'Remove stock', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => { try { await api('/pharmacy/stock/' + i.id + '/adjust', { body: { delta: sign * Math.abs(Number(val(b, '#sk_n')) || 0), expiry: sign > 0 ? val(b, '#sk_e') || undefined : undefined, reason: sign > 0 ? 'Received' : val(b, '#sk_r') } }); toast('Stock updated'); render(); } catch (e) { errBox(b, e.message); return false; } } }] });
}
function addStockDialog() {
  const body = h(`<div><div class="frow"><div class="field" style="margin:0"><label for="as_n">Medicine</label><input type="text" id="as_n" maxlength="80"></div><div class="field" style="margin:0"><label for="as_s">Strength</label><input type="text" id="as_s" maxlength="40" placeholder="e.g. 500 mg"></div></div>
    <div class="frow" style="margin-top:10px"><div class="field" style="margin:0"><label for="as_q">Quantity</label><input type="number" id="as_q" min="0"></div><div class="field" style="margin:0"><label for="as_r">Reorder at</label><input type="number" id="as_r" min="0"></div><div class="field" style="margin:0"><label for="as_e">Expiry</label><input type="date" id="as_e"></div></div><div class="formerr"></div></div>`);
  modal({ title: 'Add stock item', body, actions: [{ label: 'Cancel' }, { label: 'Add', kind: 'btn-primary', onClick: async b => { try { await api('/pharmacy/stock', { body: { name: val(b, '#as_n'), strength: val(b, '#as_s'), qty: val(b, '#as_q'), reorder: val(b, '#as_r'), expiry: val(b, '#as_e') } }); toast('Added'); render(); } catch (e) { errBox(b, e.message); return false; } } }] });
}

/* ======================= insurance claim export (private practices) ======================= */
const _billing = CV.billing;
CV.billing = async f => {
  const node = await _billing(f);
  if (isPublicDoc && isPublicDoc()) return node;
  const c = card('Insurance claims export', h(`<div class="card-body"><p class="small muted" style="margin-bottom:10px">Download claims for insurers or a national health insurance scheme, as HL7 FHIR Claim resources (JSON) or a spreadsheet (CSV). Patients' NHI numbers are included when recorded.</p>
    <div class="frow" style="align-items:end"><div class="field" style="margin:0"><label for="ce_f">From</label><input type="date" id="ce_f" value="${isoDate(Date.now() - 30 * D)}"></div><div class="field" style="margin:0"><label for="ce_t">To</label><input type="date" id="ce_t" value="${isoDate(new Date())}"></div></div><div class="wrapflex ce_b" style="margin-top:10px"></div></div>`));
  const q = () => '?from=' + val(c, '#ce_f') + '&to=' + val(c, '#ce_t');
  c.querySelector('.ce_b').append(btn('FHIR (JSON)', 'btn-primary btn-sm', () => downloadFile('/api/claims/export' + q(), 'claims-fhir.json'), 'download'), btn('Spreadsheet (CSV)', 'btn-ghost btn-sm', () => downloadFile('/api/claims/export' + q() + '&format=csv', 'claims.csv'), 'download'));
  node.append(h('<div style="height:16px"></div>'), c);
  return node;
};
AV.billing = p => CV.billing(p);

/* ======================= Ministry of Health ======================= */
function mohLineChart(series, labels, { height = 180 } = {}) {
  const W = 640, H = height, pad = 28, max = Math.max(1, ...series.flatMap(s => s.values));
  const x = i => pad + i * (W - pad * 2) / Math.max(1, labels.length - 1), y = v => H - pad - v * (H - pad * 2) / max;
  const COL = ['var(--accent)', '#d97706', '#2563eb', '#be123c', '#7c3aed', '#059669'];
  return h(`<div class="chartwrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.name).join(', '))}" style="width:100%;height:auto">
    ${[0, 0.5, 1].map(f => `<line x1="${pad}" x2="${W - pad}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(--border)"/><text x="4" y="${y(max * f) + 4}" font-size="10" fill="var(--fg-faint)">${Math.round(max * f)}</text>`).join('')}
    ${series.map((s, k) => `<polyline fill="none" stroke="${COL[k % COL.length]}" stroke-width="2.5" points="${s.values.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/>`).join('')}
    ${labels.map((l, i) => i % 2 === 0 ? `<text x="${x(i)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="var(--fg-faint)">${esc(l)}</text>` : '').join('')}</svg>
    <div class="wrapflex small" style="margin-top:6px">${series.map((s, k) => `<span class="row" style="gap:6px"><i style="width:12px;height:3px;background:${COL[k % COL.length]};display:inline-block"></i>${esc(s.name)}</span>`).join('')}</div></div>`);
}
MV.dashboard = async () => {
  const O = await api('/ministry/overview'), K = O.kpis;
  const wk = O.weeks.map(t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
  const k1 = h('<div class="kpis"></div>');
  k1.append(kpiH('Registered patients', K.patients, 'On Telecare Grenada', 'users', '#/dashboard'), kpiH('Visits, 30 days', K.visits30, K.home30 + ' home visits, the rest by video', 'cal', '#/dashboard'),
    kpiH('Booking to visit', K.waitDays != null ? K.waitDays + ' days' : '-', 'Average wait, last 30 days', 'clock', '#/dashboard'), kpiH('Notifiable reports', K.cases12w, 'Last 12 weeks', 'virus', '#/cases'));
  const k2 = h('<div class="kpis" style="margin-top:12px"></div>');
  k2.append(kpiH('Tests and scans', K.tests30, (K.turnaroundHours != null ? K.turnaroundHours + ' h' : '-') + ' average turnaround', 'scan', '#/dashboard'), kpiH('Bed occupancy', K.occupancy != null ? K.occupancy + '%' : '-', K.occupied + ' of ' + K.beds + ' beds', 'bed', '#/dashboard', K.occupancy > 85 ? 'attn' : ''),
    kpiH('Children up to date', K.coverage != null ? K.coverage + '%' : '-', K.children + ' children under 6 on Telecare', 'syringe', '#/dashboard'), kpiH('Satisfaction', K.satisfaction != null ? K.satisfaction + ' / 5' : '-', K.feedback + ' ratings, 90 days', 'star', '#/feedback'));
  const k3 = h('<div class="kpis" style="margin-top:12px"></div>');
  k3.append(kpiH('Medicines out of stock', K.stockOut, K.stockLow + ' low · ' + K.expiring + ' expiring in 60 days', 'box', '#/dashboard', K.stockOut ? 'attn' : ''));
  const trend = card('Notifiable diseases by week', h('<div class="card-body"></div>'), linkAct('All reports', '#/cases'));
  trend.querySelector('.card-body').append(mohLineChart(O.byCondition.slice(0, 5).map(c => ({ name: c.name, values: c.weekly })), wk));
  const visits = card('Visits by week', h('<div class="card-body"></div>')); visits.querySelector('.card-body').append(mohLineChart([{ name: 'Visits completed', values: O.visitsByWeek }], wk, { height: 150 }));
  const par = card('By parish', h(`<div class="table-wrap"><table class="t"><thead><tr><th>Parish</th><th class="num">Patients</th><th class="num">Visits, 30 d</th><th class="num">Reports, 12 wk</th><th class="num">Dengue, 12 wk</th><th class="num">Children up to date</th></tr></thead><tbody>${O.parishes.map(p => `<tr><td><b>${esc(p.parish)}</b></td><td class="num tnum">${p.patients}</td><td class="num tnum">${p.visits30}</td><td class="num tnum">${p.cases12w}</td><td class="num tnum">${p.dengue12w}</td><td class="num tnum">${p.coverage != null ? p.coverage + '%' : '-'}</td></tr>`).join('')}</tbody></table></div>`));
  const dx = card('Top diagnoses, 30 days', h(`<div class="list">${O.topDiagnoses.map(d => `<div class="li"><div class="main"><div class="t">${esc(d.name)}</div><div class="sub">${esc(d.code)}</div></div><b class="tnum">${d.count}</b></div>`).join('') || '<div class="muted small" style="padding:14px">No signed visits yet.</div>'}</div>`));
  const g = h('<div class="grid g-main" style="margin-top:16px"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(trend, visits, par); g.children[1].append(dx);
  return wrap(pageHead(longDate(Date.now()), 'National overview', 'Activity across Telecare Grenada. ' + O.smallNumbers + (O.demoFigures ? ' This beta includes demo surveillance figures.' : '')), k1, k2, k3, g);
};
const CS = { reported: ['Reported', 'warn'], investigating: ['Investigating', 'info'], confirmed: ['Confirmed', 'crit'], ruled_out: ['Ruled out', 'neutral'] };
MV.cases = async filter => {
  const { cases, conditions } = await api('/ministry/cases');
  const f = conditions.some(c => c.name === filter) ? filter : 'all';
  const list = cases.filter(c => f === 'all' || c.condition === f);
  const tabs = h(`<div class="filters">${[['all', 'All']].concat([...new Set(cases.map(c => c.condition))].map(c => [c, c])).map(([k, l]) => `<button class="${k === f ? 'on' : ''}" data-k="${esc(k)}">${esc(l)} · ${k === 'all' ? cases.length : cases.filter(c => c.condition === k).length}</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('cases/' + encodeURIComponent(b.dataset.k)));
  const t = tableCard(['Reported', 'Condition', 'Parish', 'Age / sex', 'Where', 'Reference', 'Status']), tb = t.querySelector('tbody'); tb.innerHTML = '';
  list.slice(0, 200).forEach(c => { const r = h(`<tr><td class="tnum small">${fmtDT(c.reportedAt)}<div class="faint">onset ${esc(c.onset || '')}</div></td><td><b>${esc(c.condition)}</b>${c.source === 'auto' ? '<div class="small faint">From a signed visit</div>' : ''}</td><td>${esc(c.parish)}</td><td class="small">${esc(c.ageGroup)} · ${esc(c.sex || '')}</td><td class="small">${esc(c.where)}<div class="faint">${esc(c.reporter)}</div></td><td class="small">${esc(c.ref)}</td><td class="nolabel"></td></tr>`);
    const s = h(`<select aria-label="Status">${Object.entries(CS).map(([k, [l]]) => `<option value="${k}" ${k === c.status ? 'selected' : ''}>${l}</option>`).join('')}</select>`);
    if (S.user.role === 'ministry') { s.onchange = async () => { await api('/ministry/cases/' + c.id, { body: { status: s.value } }); toast('Updated'); }; r.lastElementChild.append(s); } else r.lastElementChild.innerHTML = `<span class="pill ${CS[c.status][1]}">${CS[c.status][0]}</span>`;
    tb.append(r); });
  if (!list.length) tb.append(h('<tr><td colspan="7" class="muted">No reports.</td></tr>'));
  return wrap(pageHead('Surveillance', 'Notifiable diseases', 'Reported automatically when a doctor signs a visit with a notifiable diagnosis, or reported from the chart. References are the medical record number and initials only.',
    [btn('Weekly counts (CSV)', 'btn-primary', () => downloadFile('/api/ministry/cases.csv', 'notifiable-weekly-counts.csv'), 'download')]), tabs, t);
};
OV.ministry = MV.dashboard;
const _ovUsers = OV.users;
OV.users = async () => {
  const node = await _ovUsers();
  const acts = node.querySelector('.pagehead .actions');
  if (acts) acts.append(btn('Add Ministry user', 'btn-ghost', () => {
    const body = h(`<div><div class="field" style="margin-top:0"><label for="mu_n">Name</label><input type="text" id="mu_n" maxlength="120"></div><div class="field"><label for="mu_e">Work email</label><input type="email" id="mu_e"></div><div class="field"><label for="mu_t">Title</label><input type="text" id="mu_t" maxlength="80" placeholder="e.g. Chief Medical Officer"></div>
      <p class="small muted">They see the national overview and notifiable disease reports, never patient names.</p><div class="formerr"></div><div class="mu_out"></div></div>`);
    modal({ title: 'Add a Ministry of Health user', body, actions: [{ label: 'Close' }, { label: 'Create', kind: 'btn-primary', onClick: async b => { try { const r = await api('/owner/ministry-users', { body: { name: val(b, '#mu_n'), email: val(b, '#mu_e'), title: val(b, '#mu_t') } }); b.querySelector('.mu_out').append(inviteBox(r.user.name, r.user.email, r.inviteLink, r.emailed)); } catch (e) { errBox(b, e.message); } return false; } }] });
  }, 'plus'));
  return node;
};

/* ======================= offline saving (health centres and medical stations) ======================= */
const OFFLINE_PATHS = [/^\/hospital\/nurse\/patients\/[^/]+\/(vitals|notes)$/, /^\/hospital\/nurse\/appointments\/[^/]+\/checkin$/, /^\/patients\/[^/]+\/vaccinations$/];
const offlineQueueable = (path, opts) => (opts.method || (opts.body ? 'POST' : 'GET')) === 'POST' && OFFLINE_PATHS.some(rx => rx.test(path));
const OQ_KEY = () => 'tc_offline_' + (S.user ? S.user.id : 'x');
const readQ = () => { try { return JSON.parse(localStorage.getItem(OQ_KEY()) || '[]'); } catch { return []; } };
const writeQ = q => { try { localStorage.setItem(OQ_KEY(), JSON.stringify(q)); } catch {} };
function queueOffline(path, opts) {
  const q = readQ(); q.push({ path, body: opts.body || {}, at: Date.now() }); writeQ(q);
  toast('No connection. Saved on this device and will be sent when you are back online.');
  offlineBanner();
  return { queued: true, vital: {}, note: { at: Date.now(), kind: (opts.body || {}).kind || 'Note', text: (opts.body || {}).text || '', byName: S.user.name }, appointment: {} };
}
async function flushOffline() {
  const q = readQ(); if (!q.length || !navigator.onLine) { offlineBanner(); return; }
  const left = [];
  for (const it of q) { try { await _api(it.path, { body: { ...it.body, offlineAt: it.at }, bg: true }); } catch (e) { if (e instanceof TypeError || !navigator.onLine) left.push(it); } }
  writeQ(left); offlineBanner();
  if (q.length > left.length) toast((q.length - left.length) + ' saved item' + (q.length - left.length === 1 ? '' : 's') + ' sent');
}
function offlineBanner() {
  let b = $('#offBanner'); const n = readQ().length, off = !navigator.onLine;
  if (!off && !n) { if (b) b.remove(); return; }
  if (!b) { b = h('<div id="offBanner" class="offbanner"></div>'); document.body.append(b); }
  b.innerHTML = `${ic('wifi', 15)} ${off ? 'You are offline.' : ''} ${n ? n + ' item' + (n === 1 ? '' : 's') + ' waiting to be sent.' : 'Vitals and notes you save are kept on this device until you reconnect.'}`;
}
window.addEventListener('online', () => { flushOffline(); });
window.addEventListener('offline', offlineBanner);
