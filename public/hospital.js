/* Telecare Grenada: hospital network workspaces.
   Hospital administrator (HV), nurse (NV) and IT support (IV). Hospital doctors use the doctor workspace and
   admissions staff use the front-desk tools. The server decides what each role can see; these menus follow it. */
'use strict';

IC.building = '<path d="M4 21V5l8-3 8 3v16"/><path d="M9 21v-5h6v5"/><path d="M12 7v4M10 9h4"/>';
IC.wrench = '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>';
IC.pulse = '<path d="M3 12h4l3-7 4 14 3-7h4"/>';
IC.server = '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>';

const HV = {}, NV = {}, IV = {};
window.ROLE_VIEWS = { hospadmin: HV, nurse: NV, itstaff: IV };
window.ROLE_LABEL = { hospadmin: 'Hospital admin', nurse: 'Nursing', itstaff: 'IT support' };
window.ROLE_FOOT = {
  hospadmin: u => `<b>${esc(u.name)}</b><br>${esc(u.title || 'Hospital administrator')} · ${esc(u.orgName || '')}<br><span class="faint">You manage facilities and staff. Patient records stay with the care team.</span>`,
  nurse: u => `<b>${esc(u.name)}${u.credentials ? ', ' + esc(u.credentials) : ''}</b><br>${esc(u.title || 'Nurse')}${u.facilityName ? ' · ' + esc(u.facilityName) : ''}<br><span class="faint">Nursing chart only. Doctor notes, documents and billing are restricted.</span>`,
  itstaff: u => `<b>${esc(u.name)}</b><br>${esc(u.title || 'IT support')} · ${esc(u.orgName || '')}<br><span class="faint">System and account support. You never see patient information.</span>`
};
const ACCOUNT_NAV = [{ g: 'Account' }, { r: 'notifications', l: 'Notifications', i: 'bell', b: 'unreadNotifications' }, { r: 'profile', l: 'Profile', i: 'user' }, { r: 'security', l: 'Security', i: 'shield' }];
NAV.hospadmin = [{ g: 'Hospital' }, { r: 'dashboard', l: 'Overview', i: 'grid' }, { r: 'facilities', l: 'Network', i: 'building' }, { r: 'staff', l: 'Staff', i: 'users' },
  { r: 'activity', l: 'Staff activity', i: 'clock' }, ...ACCOUNT_NAV];
NAV.nurse = [{ g: 'Nursing' }, { r: 'dashboard', l: 'Today', i: 'cal', b: 'toCheckIn' }, { r: 'patients', l: 'Patients', i: 'users' }, ...ACCOUNT_NAV];
NAV.itstaff = [{ g: 'IT support' }, { r: 'dashboard', l: 'System status', i: 'server', b: 'systemAlerts' }, { r: 'accounts', l: 'Staff accounts', i: 'users', b: 'locked' },
  { r: 'signins', l: 'Sign-in log', i: 'shield' }, { r: 'systems', l: 'Connected systems', i: 'link' }, ...ACCOUNT_NAV];
TABS.hospadmin = ['dashboard', 'facilities', 'staff', 'activity'];
TABS.nurse = ['dashboard', 'patients', 'notifications'];
TABS.itstaff = ['dashboard', 'accounts', 'signins'];
['facilities', 'staff', 'accounts', 'signins', 'systems', 'patient'].forEach(r => LIVE.add(r));
[HV, NV, IV].forEach(V => { V.notifications = notificationsPage; V.profile = staffProfilePage; V.security = securityPage; });

/* small pieces */
const kpiH = (l, n, s, icon, href, tone) => h(`<a class="card kpi${tone ? ' ' + tone : ''}" href="${href}" style="text-decoration:none;color:inherit"><div class="l">${ic(icon, 15)}${esc(l)}</div><div class="n tnum">${esc(String(n))}</div><div class="s">${esc(s)}</div></a>`);
const tableCard = (heads, rowsHtml, empty) => h(`<div class="card"><div class="table-wrap"><table class="t"><thead><tr>${heads.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rowsHtml || `<tr><td colspan="${heads.length}" class="muted">${esc(empty || 'Nothing yet')}</td></tr>`}</tbody></table></div></div>`);
const ROLE_PILL = { hospadmin: 'accent', clinician: 'info', nurse: 'good', admin: 'neutral', itstaff: 'warn' };
const rolePill = u => `<span class="pill ${ROLE_PILL[u.role] || 'neutral'}">${esc(u.roleLabel)}</span>`;
const lastSeen = t => t ? rel(t) : '<span class="faint">Never</span>';
function linkDialog(title, x, who) {
  const box = h(`<div><p class="muted" style="margin-bottom:10px">${x.emailed ? 'The link was emailed. You can also send it yourself:' : 'Send this one-time link to <b>' + esc(who) + '</b> (it was not emailed):'}</p>
    <div class="linkrow row" style="gap:8px"><input readonly value="${esc(x.link)}" aria-label="One-time link" style="flex:1;min-width:0"></div><p class="small faint" style="margin-top:8px">It works once. Treat it like a password.</p></div>`);
  box.querySelector('.linkrow').append(btn('Copy', 'btn-ghost btn-sm', async () => { try { await navigator.clipboard.writeText(x.link); toast('Link copied'); } catch { box.querySelector('input').select(); toast('Press Ctrl+C (or Cmd+C) to copy'); } }));
  modal({ title, body: box, actions: [{ label: 'Done', kind: 'btn-primary' }] });
}
const errBox = (b, m) => { const e = b.querySelector('.formerr'); if (e) { e.innerHTML = ''; e.append(h(`<div class="err">${esc(m)}</div>`)); } };

/* ======================= HOSPITAL ADMINISTRATOR ======================= */
HV.dashboard = async () => {
  const O = await api('/hospital/overview'), r = O.byRole, k = O.byKind;
  const k1 = h('<div class="kpis"></div>');
  k1.append(kpiH('Staff', r.clinician + r.nurse + r.admin + r.itstaff + r.hospadmin, r.clinician + ' doctors · ' + r.nurse + ' nurses', 'users', '#/staff'),
    kpiH('Facilities linked', k.hospital + k.health_centre + k.medical_station, k.hospital + ' hospitals · ' + k.health_centre + ' health centres · ' + k.medical_station + ' stations', 'building', '#/facilities'),
    kpiH('Partner facilities', k.partner, 'Outside the public network', 'link', '#/facilities/partners'),
    kpiH('Accounts to check', O.staffAttention, O.staffAttention ? 'Locked or without two-step' : 'All secure', 'shield', '#/staff', O.staffAttention ? 'attn' : ''));
  const k2 = h('<div class="kpis" style="margin-top:12px"></div>');
  k2.append(kpiH('Appointments today', O.activity.today, 'Across your doctors', 'cal', '#/dashboard'), kpiH('Visits, 30 days', O.activity.visits30, 'Completed', 'check', '#/dashboard'),
    kpiH('Patients in care', O.activity.patients, 'Counts only. Records stay with the care team.', 'heart', '#/dashboard'));
  const roles = card('Staff by role', h(`<div class="list">${[['clinician', 'Doctors', 'Full clinical workspace'], ['nurse', 'Nurses', 'Schedule, vitals and nursing notes'], ['admin', 'Admissions & records', 'Scheduling, registration and billing'], ['itstaff', 'IT support', 'System and account support, no patient data'], ['hospadmin', 'Administrators', 'Facilities and staff, no patient records']]
    .map(([k, l, s]) => `<a class="li" href="#/staff/${k}"><span class="ico">${ic('users')}</span><div class="main"><div class="t">${l}</div><div class="sub">${s}</div></div><b class="tnum">${r[k]}</b>${ic('chev', 16)}</a>`).join('')}</div>`), btn('Add staff', 'btn-primary btn-sm', () => addStaffDialog(), 'plus'));
  const hosp = card('Hospitals in the network', h(`<div class="list">${O.hospitals.map(f => `<div class="li"><span class="ico">${ic('building')}</span><div class="main"><div class="t">${esc(f.name)} ${f.main ? '<span class="pill accent">Main</span>' : ''}</div><div class="sub">${esc(f.location)} · ${f.staff} staff on Telecare</div></div></div>`).join('')}</div>`), linkAct('Whole network', '#/facilities'));
  const part = card('Partner facilities', h(`<div class="list">${O.partners.map(f => `<div class="li"><span class="ico">${ic('link')}</span><div class="main"><div class="t">${esc(f.name)} ${f.linked ? '<span class="pill good">Linked</span>' : '<span class="pill neutral">Unlinked</span>'}</div><div class="sub">${esc(f.location || f.parish)}</div></div></div>`).join('') || '<div class="muted small">None yet</div>'}</div>`), linkAct('Manage', '#/facilities/partners'));
  const g = h('<div class="grid g-main" style="margin-top:16px"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(roles, hosp); g.children[1].append(part);
  return wrap(pageHead(longDate(Date.now()), O.hospital.name, 'The hospital network on Telecare Grenada: facilities, partners and staff. You manage people and places; patient records stay with each patient\'s care team.'), k1, k2, g);
};

HV.facilities = async tab => {
  tab = ['hospitals', 'centres', 'partners'].includes(tab) ? tab : 'hospitals';
  const { facilities, parishes } = await api('/hospital/facilities');
  const by = k => facilities.filter(f => f.kind === k);
  const tabs = h(`<div class="tabs">${[['hospitals', 'Hospitals', by('hospital').length], ['centres', 'Health centres & stations', by('health_centre').length + by('medical_station').length], ['partners', 'Partners', by('partner').length]]
    .map(([k, l, n]) => `<button class="${k === tab ? 'on' : ''}" data-k="${k}">${l} (${n})</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('facilities/' + b.dataset.k));
  const row = f => {
    const r = h(`<div class="li"><span class="ico">${ic(f.kind === 'partner' ? 'link' : f.kind === 'medical_station' ? 'heart' : 'building')}</span><div class="main"><div class="t">${esc(f.name)} ${f.main ? '<span class="pill accent">Main</span>' : ''}${f.kind === 'partner' ? (f.linked ? ' <span class="pill good">Linked</span>' : ' <span class="pill neutral">Unlinked</span>') + ` <span class="pill neutral">${esc(f.ownership === 'public' ? 'Public' : 'Private')}</span>` : ''}</div>
      <div class="sub">${esc([f.location, f.parish && f.location.indexOf(f.parish) < 0 ? f.parish : ''].filter(Boolean).join(' · '))}${f.phone ? ' · ' + esc(f.phone) : ''} · ${f.staff} staff</div>${f.services ? `<div class="sub faint">${esc(f.services)}</div>` : ''}</div><div class="wrapflex acts"></div></div>`);
    const acts = r.querySelector('.acts');
    acts.append(btn('Edit', 'btn-ghost btn-sm', () => editFacility(f, parishes)));
    if (f.kind === 'partner') acts.append(btn(f.linked ? 'Unlink' : 'Link', f.linked ? 'btn-danger-ghost btn-sm' : 'btn-primary btn-sm', async () => {
      if (f.linked && !await confirmDialog('Unlink ' + f.name + '?', 'It stays on your list so you can link it again later.', 'Unlink', 'btn-danger')) return;
      await api('/hospital/facilities/' + f.id, { method: 'PATCH', body: { linked: !f.linked } }); toast(f.linked ? 'Unlinked' : 'Linked'); render(); }));
    return r;
  };
  const w = wrap(pageHead('Hospital network', 'Network & partners', 'Grenada\'s public hospitals, district health centres and medical stations, plus outside facilities you work with. Public facilities are part of the Ministry of Health network and stay linked.',
    tab === 'partners' ? [btn('Add partner facility', 'btn-primary', () => addPartner(parishes), 'plus')] : []), tabs);
  if (tab === 'hospitals') { const c = card(null, h('<div class="list"></div>')); by('hospital').forEach(f => c.querySelector('.list').append(row(f))); w.append(c); }
  if (tab === 'centres') {
    by('health_centre').forEach(c => {
      const kids = by('medical_station').filter(s => s.parentId === c.id);
      const box = card(null, h('<div class="list"></div>')); box.querySelector('.list').append(row(c));
      const d = h(`<details style="padding:0 18px 14px"><summary class="small" style="cursor:pointer;font-weight:650;padding:6px 0">${kids.length} medical station${kids.length === 1 ? '' : 's'}</summary><div class="list"></div></details>`);
      kids.forEach(s => d.querySelector('.list').append(row(s)));
      box.append(d); box.style.marginBottom = '12px'; w.append(box);
    });
  }
  if (tab === 'partners') {
    const c = card(null, h('<div class="list"></div>')); by('partner').forEach(f => c.querySelector('.list').append(row(f)));
    if (!by('partner').length) c.querySelector('.list').append(emptyState('No partners yet', 'Add a private hospital, medical centre or clinic you refer patients to.'));
    w.append(h(`<div class="callout info small" style="margin-bottom:14px">${ic('link', 16)}<div>Linking a partner records it in your network so staff can be referred there. It does not give the partner access to any patient records.</div></div>`), c);
  }
  return w;
};
function facilityForm(f, parishes, partner) {
  return h(`<div>${partner ? `<div class="field"><label for="fc_n">Name</label><input id="fc_n" maxlength="120" value="${esc(f.name || '')}" placeholder="e.g. St. George's Medical Centre"></div>
    <div class="frow"><div class="field" style="margin:0"><label for="fc_p">Parish</label><select id="fc_p"><option value="">Choose</option>${parishes.map(p => `<option ${p === f.parish ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="fc_o">Ownership</label><select id="fc_o"><option value="private" ${f.ownership !== 'public' ? 'selected' : ''}>Private</option><option value="public" ${f.ownership === 'public' ? 'selected' : ''}>Public</option></select></div></div>` : ''}
    <div class="field"><label for="fc_l">Location</label><input id="fc_l" maxlength="120" value="${esc(f.location || '')}"></div>
    <div class="field"><label for="fc_ph">Phone</label><input id="fc_ph" maxlength="40" value="${esc(f.phone || '')}" placeholder="(473) "></div>
    <div class="field"><label for="fc_s">Services</label><textarea id="fc_s" rows="2" maxlength="400">${esc(f.services || '')}</textarea></div>
    <div class="field"><label for="fc_no">Notes for staff</label><textarea id="fc_no" rows="2" maxlength="600">${esc(f.notes || '')}</textarea></div><div class="formerr"></div></div>`);
}
const facilityBody = (b, partner) => ({ ...(partner ? { name: val(b, '#fc_n'), parish: val(b, '#fc_p'), ownership: val(b, '#fc_o') } : {}), location: val(b, '#fc_l'), phone: val(b, '#fc_ph'), services: val(b, '#fc_s'), notes: val(b, '#fc_no') });
function addPartner(parishes) {
  modal({ title: 'Add partner facility', body: facilityForm({}, parishes, true), actions: [{ label: 'Cancel' }, { label: 'Add and link', kind: 'btn-primary', onClick: async b => {
    try { await api('/hospital/facilities', { body: facilityBody(b, true) }); toast('Partner linked to your network'); render(); } catch (x) { errBox(b, x.message); return false; } } }] });
}
function editFacility(f, parishes) {
  const partner = f.kind === 'partner';
  modal({ title: f.name, body: facilityForm(f, parishes, partner), actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => {
    try { await api('/hospital/facilities/' + f.id, { method: 'PATCH', body: facilityBody(b, partner) }); toast('Saved'); render(); } catch (x) { errBox(b, x.message); return false; } } }] });
}

let STAFF_META = null;
HV.staff = async role => {
  const D0 = await api('/hospital/staff'); STAFF_META = D0;
  const roles = [['all', 'Everyone'], ['clinician', 'Doctors'], ['nurse', 'Nurses'], ['admin', 'Admissions'], ['itstaff', 'IT'], ['hospadmin', 'Administrators']];
  role = roles.some(r => r[0] === role) ? role : 'all';
  const list = D0.staff.filter(u => role === 'all' || u.role === role);
  const tabs = h(`<div class="tabs">${roles.map(([k, l]) => `<button class="${k === role ? 'on' : ''}" data-k="${k}">${l} (${k === 'all' ? D0.staff.length : D0.staff.filter(u => u.role === k).length})</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('staff/' + b.dataset.k));
  const t = tableCard(['Name', 'Role', 'Facility', 'Sign-in', '']), tb = t.querySelector('tbody'); tb.innerHTML = '';
  list.forEach(u => {
    const st = u.disabled ? '<span class="pill neutral">Disabled</span>' : u.locked ? '<span class="pill warn">Locked</span>' : u.invited ? '<span class="pill warn">Invite sent</span>' : `<span class="small">${lastSeen(u.lastSignIn)}</span>`;
    const r = h(`<tr><td><div class="row"><span class="av"></span><div style="min-width:0"><b>${esc(u.name)}</b><div class="small faint">${esc(u.email)}</div><div class="small muted">${esc(u.title)}${u.specialty ? ' · ' + esc(u.specialty) : ''}</div></div></div></td>
      <td>${rolePill(u)}</td><td class="small">${esc(u.facility || '-')}</td><td>${st}<div class="small faint">${u.mfaEnabled ? 'Two-step on' : 'Two-step off'}</div></td><td class="nolabel"><div class="wrapflex"></div></td></tr>`);
    r.querySelector('.av').replaceWith(avatarEl(u));
    const a = r.querySelector('.wrapflex');
    if (u.role === 'hospadmin' || u.id === S.user.id) a.append(h('<span class="small faint">Administrator</span>'));
    else {
      a.append(btn('Edit', 'btn-ghost btn-sm', () => editStaffDialog(u)));
      a.append(btn(u.disabled ? 'Enable' : 'Disable', u.disabled ? 'btn-primary btn-sm' : 'btn-danger-ghost btn-sm', async () => {
        if (!u.disabled && !await confirmDialog('Disable ' + u.name + '?', 'They are signed out at once and cannot sign in until you enable the account again.', 'Disable', 'btn-danger')) return;
        await api('/hospital/staff/' + u.id + '/status', { body: { disabled: !u.disabled } }); toast(u.disabled ? 'Account enabled' : 'Account disabled'); render(); }));
      a.append(btn('Reset link', 'btn-ghost btn-sm', async () => {
        if (!await confirmDialog('Create a password reset link for ' + u.name + '?', 'They are signed out everywhere and get a one-time link to choose a new password. It expires in 24 hours.', 'Create link')) return;
        linkDialog('Password reset link', await api('/hospital/staff/' + u.id + '/reset', { method: 'POST' }), u.name); }, 'shield'));
    }
    tb.append(r);
  });
  if (!list.length) tb.append(h('<tr><td colspan="5" class="muted">No staff in this group yet.</td></tr>'));
  return wrap(pageHead('Hospital staff', 'Staff', 'Add doctors, nurses, admissions staff and IT support. Each role sees only what it needs: nurses get a nursing chart, admissions get scheduling and billing, IT gets system tools and never patient data.',
    [btn('Add staff', 'btn-primary', () => addStaffDialog(), 'plus')]), tabs, t);
};
function staffForm(u, M) {
  const doc = u.role === 'clinician';
  const b = h(`<div>${u.id ? '' : `<div class="frow"><div class="field" style="margin:0"><label for="st_n">Full name</label><input id="st_n" maxlength="120"></div><div class="field" style="margin:0"><label for="st_e">Work email</label><input id="st_e" type="email" maxlength="200"></div></div>`}
    <div class="frow"><div class="field" style="margin:0"><label for="st_r">Role</label><select id="st_r">${M.roles.map(r => `<option value="${r.id}" ${r.id === (u.role || 'nurse') ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></div>
    <div class="field" style="margin:0"><label for="st_f">Works at</label><select id="st_f">${M.facilities.map(f => `<option value="${f.id}" ${f.id === u.facilityId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></div></div>
    <div class="field"><label for="st_t">Job title</label><input id="st_t" maxlength="80" value="${esc(u.title || '')}" placeholder="e.g. Staff Nurse, Medical Officer, Records Clerk"></div>
    <div class="docf" ${doc ? '' : 'hidden'}><div class="frow"><div class="field" style="margin:0"><label for="st_s">Specialty</label><input id="st_s" maxlength="80" value="${esc(u.specialty || '')}" placeholder="e.g. Internal Medicine"></div>
      <div class="field" style="margin:0"><label for="st_l">Medical and Dental Council no.</label><input id="st_l" maxlength="40" value="${esc(u.licenceNumber || '')}"></div></div></div>
    <p class="small muted rolehelp" style="margin-top:10px"></p><div class="formerr"></div></div>`);
  const help = { clinician: 'Doctors get the full clinical workspace for patients under their care.', nurse: 'Nurses see today\'s schedule, check patients in, and use a nursing chart: allergies, problems, medicines, vitals and nursing notes. No doctor notes, documents or billing.',
    admin: 'Admissions & records: scheduling, registration and billing. No clinical records.', itstaff: 'IT support: system status and help with staff accounts. No patient information at all.' };
  const sync = () => { const r = val(b, '#st_r'); b.querySelector('.docf').hidden = r !== 'clinician'; b.querySelector('.rolehelp').textContent = help[r] || ''; };
  b.querySelector('#st_r').onchange = sync; sync();
  return b;
}
async function addStaffDialog() {
  const M = STAFF_META || await api('/hospital/staff');
  modal({ title: 'Add staff member', body: staffForm({}, M), actions: [{ label: 'Cancel' }, { label: 'Create account', kind: 'btn-primary', onClick: async b => {
    try {
      const x = await api('/hospital/staff', { body: { name: val(b, '#st_n'), email: val(b, '#st_e'), role: val(b, '#st_r'), facilityId: val(b, '#st_f'), title: val(b, '#st_t'), specialty: val(b, '#st_s'), licenceNumber: val(b, '#st_l') } });
      setTimeout(() => { linkDialog('Invitation for ' + x.user.name, { link: x.inviteLink, emailed: x.emailed }, x.user.name); }, 50); render();
    } catch (x) { errBox(b, x.message); return false; } } }] });
}
function editStaffDialog(u) {
  modal({ title: u.name, body: staffForm(u, STAFF_META), actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async b => {
    try { await api('/hospital/staff/' + u.id, { method: 'PATCH', body: { role: val(b, '#st_r'), facilityId: val(b, '#st_f'), title: val(b, '#st_t'), specialty: val(b, '#st_s'), licenceNumber: val(b, '#st_l') } });
      toast(val(b, '#st_r') !== u.role ? 'Role changed. They were signed out so their new menus apply.' : 'Saved'); render(); } catch (x) { errBox(b, x.message); return false; } } }] });
}
HV.activity = async () => {
  const { activity } = await api('/hospital/activity');
  const rows = activity.map(e => `<tr><td class="tnum small">${fmtDT(e.at)}</td><td><b>${esc(e.who)}</b><div class="small faint">${esc(e.role)}</div></td><td>${esc(e.action)}${e.flag === 'denied' ? ' <span class="pill crit">Denied</span>' : e.flag === 'security' ? ' <span class="pill warn">Security</span>' : ''}</td><td class="small muted">${esc(e.detail)}</td></tr>`).join('');
  return wrap(pageHead('Oversight', 'Staff activity', 'What your staff did and when. Which patient, and anything from their record, is hidden here: it is visible only to the patient\'s care team.'),
    tableCard(['When', 'Who', 'Action', 'Detail'], rows, 'No activity yet'));
};

/* ======================= NURSE ======================= */
NV.dashboard = async () => {
  const { appointments } = await api('/hospital/nurse/schedule');
  const waiting = appointments.filter(a => a.status === 'scheduled'), inn = appointments.filter(a => a.status === 'checked_in');
  const k = h('<div class="kpis"></div>');
  k.append(kpiH('Appointments today', appointments.length, 'Across the hospital\'s doctors', 'cal', '#/dashboard'), kpiH('To check in', waiting.length, 'Waiting to arrive', 'clock', '#/dashboard', waiting.length ? 'attn' : ''),
    kpiH('Checked in', inn.length, 'Ready for the doctor', 'check', '#/dashboard'));
  const t = tableCard(['Time', 'Patient', 'Doctor', 'Reason', 'Status', '']), tb = t.querySelector('tbody'); tb.innerHTML = '';
  appointments.forEach(a => {
    const r = h(`<tr><td class="tnum"><b>${fmtTime(a.start)}</b><div class="small faint">${esc(a.visitType || '')}</div></td><td><a href="#/patient/${a.patientId}"><b>${esc(a.patientName)}</b></a><div class="small faint">${esc(a.mrn)}${a.age != null ? ' · ' + a.age + ' y' : ''}${a.sex ? ' · ' + esc(a.sex) : ''}</div></td>
      <td class="small">${esc(a.clinicianName)}<div class="faint">${esc(a.facility)}</div></td><td class="small">${esc(a.reason || '-')}${a.urgent ? ' <span class="pill crit">Urgent</span>' : ''}</td><td>${statusPill(a.status)}</td><td class="nolabel"><div class="wrapflex"></div></td></tr>`);
    const c = r.querySelector('.wrapflex');
    if (a.status === 'scheduled') c.append(btn('Check in', 'btn-primary btn-sm', async () => { await api('/hospital/nurse/appointments/' + a.id + '/checkin', { method: 'POST' }); toast(a.patientName + ' checked in. The doctor was told.'); render(); }, 'check'));
    c.append(btn('Vitals', 'btn-ghost btn-sm', () => nurseVitalsDialog(a.patientId, a.patientName), 'pulse'));
    tb.append(r);
  });
  if (!appointments.length) tb.append(h('<tr><td colspan="6" class="muted">No appointments today.</td></tr>'));
  return wrap(pageHead(longDate(Date.now()), greeting() + ', ' + S.user.name.split(' ')[0], 'Check patients in, take their vitals and leave nursing notes for the doctor.'), k, h('<div style="height:16px"></div>'), t);
};
NV.patients = async () => {
  const { patients } = await api('/hospital/nurse/patients');
  const search = h(`<input type="search" placeholder="Search by name or MRN" aria-label="Search patients" style="max-width:320px">`);
  const t = tableCard(['Patient', 'Primary doctor', 'Allergies', 'Last vitals']), tb = t.querySelector('tbody');
  const draw = q => {
    tb.innerHTML = '';
    patients.filter(p => !q || (p.name + ' ' + p.mrn).toLowerCase().includes(q.toLowerCase())).forEach(p => {
      const r = h(`<tr class="click"><td><b>${esc(p.name)}</b>${p.sample ? ' <span class="pill neutral">Sample</span>' : ''}<div class="small faint">${esc(p.mrn)}${p.age != null ? ' · ' + p.age + ' y' : ''}${p.sex ? ' · ' + esc(p.sex) : ''}</div></td><td class="small">${esc(p.primaryDoctor)}</td>
        <td>${p.allergies.length ? p.allergies.map(a => `<span class="chip allergy">${esc(a)}</span>`).join(' ') : '<span class="small faint">None recorded</span>'}</td><td class="small">${p.lastVitals ? rel(p.lastVitals) : '-'}</td></tr>`);
      r.onclick = () => go('patient/' + p.id); tb.append(r);
    });
    if (!tb.children.length) tb.append(h('<tr><td colspan="4" class="muted">No patients match.</td></tr>'));
  };
  search.oninput = () => draw(search.value.trim()); draw('');
  return wrap(pageHead('Nursing', 'Patients', 'Patients under the care of the hospital\'s doctors.', [search]), t);
};
NV.patient = async pid => {
  const C = await api('/hospital/nurse/patients/' + pid), p = C.patient;
  const banner = h(`<div class="card banner"><span class="avatar lg"></span><div style="flex:1;min-width:220px"><h2>${esc(p.name)}</h2>
    <div class="facts"><span><b>${esc(p.mrn || '-')}</b> MRN</span><span><b>${p.dob ? fmtDate(p.dob) : '-'}</b>${p.age != null ? ' (' + p.age + ' y' + (p.sex ? ' · ' + esc(p.sex) : '') + ')' : ''}</span><span>Blood type <b>${esc(p.bloodType || 'not recorded')}</b></span><span>Doctor <b>${esc(p.primaryDoctor || '-')}</b></span>${p.phone ? `<span>${esc(p.phone)}</span>` : ''}</div>
    <div class="wrapflex" style="align-items:center;margin-top:8px">${C.allergies.length ? C.allergies.map(a => `<span class="chip allergy">${ic('alert', 13)}${esc(a.name)}${a.reaction ? ': ' + esc(a.reaction) : ''}</span>`).join('') : '<span class="pill good">No known allergies</span>'}</div></div><div class="actions wrapflex"></div></div>`);
  banner.querySelector('.avatar').replaceWith(avatarEl({ name: p.name, avatar: p.avatar }, 'lg'));
  banner.querySelector('.actions').append(btn('Record vitals', 'btn-primary btn-sm', () => nurseVitalsDialog(p.id, p.name), 'pulse'), btn('Nursing note', 'btn-ghost btn-sm', () => nurseNoteDialog(p.id), 'plus'));
  const li = (items, empty) => items.length ? `<div class="list">${items.join('')}</div>` : `<div class="muted small">${empty}</div>`;
  const tag = x => x.reported ? ' <span class="pill neutral">Reported by patient</span>' : '';
  const g = h('<div class="grid g2" style="margin-top:16px"></div>');
  g.append(card('Problems', h(`<div class="card-body">${li(C.conditions.map(c => `<div class="li"><div class="main"><div class="t">${esc(c.name)}${tag(c)}</div>${c.since ? `<div class="sub">Since ${esc(c.since)}</div>` : ''}</div></div>`), 'None recorded')}</div>`)),
    card('Current medicines', h(`<div class="card-body">${li(C.meds.map(m => `<div class="li"><span class="ico">${ic('pill')}</span><div class="main"><div class="t">${esc(m.name)}${tag(m)}</div><div class="sub">${esc([m.dose, m.freq].filter(Boolean).join(' · '))}</div></div></div>`), 'None recorded')}</div>`)),
    card('Immunisations', h(`<div class="card-body">${li(C.immunizations.map(i => `<div class="li"><div class="main"><div class="t">${esc(i.name)}</div><div class="sub">${esc(i.date || '')}</div></div></div>`), 'None recorded')}</div>`)),
    card('Family history and lifestyle', h(`<div class="card-body">${li(C.family.map(f => `<div class="li"><div class="main"><div class="t">${esc(f.condition)}</div><div class="sub">${esc(f.relation || '')}</div></div></div>`), 'No family history recorded')}
      <div class="facts small" style="margin-top:10px">${p.smoking ? `<span>Smoking <b>${esc(p.smoking)}</b></span>` : ''}${p.alcohol ? `<span>Alcohol <b>${esc(p.alcohol)}</b></span>` : ''}${p.pregnant ? `<span>Pregnant <b>${esc(p.pregnant)}</b></span>` : ''}</div></div>`)));
  const vit = card('Vitals', null, btn('Record vitals', 'btn-ghost btn-sm', () => nurseVitalsDialog(p.id, p.name), 'plus'));
  vit.append(h(`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>BP</th><th>Pulse</th><th>Temp</th><th>Resp</th><th>SpO2</th><th>Sugar</th><th>Weight</th><th>By</th></tr></thead><tbody>${C.vitals.map(v => `<tr><td class="tnum small">${fmtDT(v.at)}</td><td class="tnum">${v.sys ? v.sys + '/' + v.dia : '-'}</td><td class="tnum">${v.hr || '-'}</td><td class="tnum">${v.temp ? v.temp + ' °C' : '-'}</td><td class="tnum">${v.rr || '-'}</td><td class="tnum">${v.spo2 ? v.spo2 + '%' : '-'}</td><td class="tnum">${v.glucose || '-'}</td><td class="tnum">${v.weight ? v.weight + ' kg' : '-'}</td><td class="small">${esc(v.byName || (v.source === 'patient' ? 'Patient' : 'Clinic'))}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">No readings yet</td></tr>'}</tbody></table></div>`));
  vit.style.gridColumn = '1 / -1';
  const notes = card('Nursing notes', h(`<div class="card-body">${li(C.notes.map(n => `<div class="li"><span class="ico"${n.kind === 'Concern for doctor' ? ' style="background:var(--crit-soft);color:var(--crit)"' : ''}>${ic(n.kind === 'Concern for doctor' ? 'alert' : 'doc')}</span><div class="main"><div class="t">${esc(n.kind)} <span class="faint small">· ${esc(n.byName)}${n.facility ? ', ' + esc(n.facility) : ''} · ${fmtDT(n.at)}</span></div><div class="sub" style="white-space:pre-wrap">${esc(n.text)}</div></div></div>`), 'No nursing notes yet. Doctors see your notes in the patient\'s chart.')}</div>`),
    btn('Add note', 'btn-primary btn-sm', () => nurseNoteDialog(p.id), 'plus'));
  const visits = card('Visits', h(`<div class="table-wrap"><table class="t"><thead><tr><th>Date</th><th>Doctor</th><th>Reason</th><th>Status</th></tr></thead><tbody>${C.visits.map(a => `<tr><td class="tnum small">${fmtDT(a.start)}</td><td class="small">${esc(a.clinicianName)}</td><td class="small">${esc(a.reason || '-')}</td><td>${statusPill(a.status)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No visits</td></tr>'}</tbody></table></div>`));
  notes.style.gridColumn = '1 / -1';
  visits.style.gridColumn = '1 / -1';
  g.append(vit, notes, visits);
  return wrap(pageHead('Nursing chart', p.name, 'Doctor notes, documents, prescriptions and billing are not part of the nursing chart.', [btn('All patients', 'btn-ghost', () => go('patients'), 'back')]), banner, g);
};
function nurseVitalsDialog(pid, name) {
  const f = (id, l, ph) => `<div class="field" style="margin:0"><label for="${id}">${l}</label><input id="${id}" inputmode="decimal" placeholder="${ph}"></div>`;
  const b = h(`<div><p class="muted small" style="margin-bottom:10px">${esc(name || '')}. Fill in what you measured.</p>
    <div class="frow">${f('nv_sys', 'Blood pressure, top', '120')}${f('nv_dia', 'Blood pressure, bottom', '80')}</div>
    <div class="frow" style="margin-top:10px">${f('nv_hr', 'Pulse (per minute)', '72')}${f('nv_rr', 'Breathing (per minute)', '16')}</div>
    <div class="frow" style="margin-top:10px">${f('nv_t', 'Temperature (°C)', '36.8')}${f('nv_o', 'Oxygen SpO2 (%)', '98')}</div>
    <div class="frow" style="margin-top:10px">${f('nv_g', 'Blood sugar (mmol/L)', '5.6')}${f('nv_w', 'Weight (kg)', '70')}</div><div class="formerr"></div></div>`);
  modal({ title: 'Record vitals', body: b, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async x => {
    try { await api('/hospital/nurse/patients/' + pid + '/vitals', { body: { sys: val(x, '#nv_sys'), dia: val(x, '#nv_dia'), hr: val(x, '#nv_hr'), rr: val(x, '#nv_rr'), temp: val(x, '#nv_t'), spo2: val(x, '#nv_o'), glucose: val(x, '#nv_g'), weight: val(x, '#nv_w') } });
      toast('Vitals saved. The care team can see them.'); render(); } catch (e) { errBox(x, e.message); return false; } } }] });
}
function nurseNoteDialog(pid) {
  const b = h(`<div><div class="field" style="margin-top:0"><label for="nn_k">Type</label><select id="nn_k"><option>Observation</option><option>Care given</option><option>Handover</option><option>Concern for doctor</option></select></div>
    <div class="field"><label for="nn_t">Note</label><textarea id="nn_t" rows="5" maxlength="3000" placeholder="e.g. Patient settled, pain 3 out of 10, tolerating fluids."></textarea></div>
    <p class="small muted">The patient's doctors see this in the chart. "Concern for doctor" also notifies the primary doctor.</p><div class="formerr"></div></div>`);
  modal({ title: 'Nursing note', body: b, actions: [{ label: 'Cancel' }, { label: 'Save note', kind: 'btn-primary', onClick: async x => {
    try { await api('/hospital/nurse/patients/' + pid + '/notes', { body: { kind: val(x, '#nn_k'), text: val(x, '#nn_t') } }); toast('Note saved'); render(); } catch (e) { errBox(x, e.message); return false; } } }] });
}

/* ======================= IT SUPPORT ======================= */
IV.dashboard = async () => {
  const [Sx, A] = await Promise.all([api('/hospital/it/status'), api('/hospital/it/accounts')]);
  const acc = A.accounts, locked = acc.filter(a => a.locked).length, noMfa = acc.filter(a => !a.disabled && !a.mfaEnabled).length;
  const k = h('<div class="kpis"></div>');
  k.append(kpiH('Locked accounts', locked, locked ? 'Unlock in Staff accounts' : 'None locked', 'shield', '#/accounts', locked ? 'attn' : ''),
    kpiH('Without two-step', noMfa, 'Of ' + acc.filter(a => !a.disabled).length + ' active accounts', 'users', '#/accounts', noMfa ? 'attn' : ''),
    kpiH('Signed in now', Sx.sessions, 'Hospital staff sessions', 'user', '#/accounts'),
    kpiH('Emails failed, 24 h', Sx.emailsFailed24h, Sx.email.configured ? 'Delivery is on' : 'Email not set up', 'mail', '#/dashboard', Sx.emailsFailed24h ? 'attn' : ''));
  const ok = (good, label, detail) => `<div class="hrow"><span class="hdot ${good ? 'good' : 'crit'}">${ic(good ? 'check' : 'alert', 13)}</span><div><b>${esc(label)}</b><div class="small muted">${esc(detail)}</div></div></div>`;
  const up = s => s < 3600 ? Math.round(s / 60) + ' minutes' : s < 86400 ? (s / 3600).toFixed(1) + ' hours' : (s / 86400).toFixed(1) + ' days';
  const health = card('System health', h(`<div class="card-body">${ok(Sx.storage === 'postgres', 'Database', Sx.storage === 'postgres' ? 'PostgreSQL, permanent' : 'Local file: data is lost on restart')}
    ${ok(Sx.writer, 'Database writer', Sx.writer ? 'This copy of the app owns the database' : 'Another copy took over. This one is shutting down.')}
    ${ok(Sx.encrypted, 'Encryption at rest', Sx.encrypted ? 'AES-256-GCM' : 'Not encrypted')}
    ${ok(Sx.audit.ok, 'Audit trail', Sx.audit.ok ? Sx.audit.checked + ' entries verified, none altered' : 'Integrity check failed: report to the platform owner')}
    ${ok(Sx.email.configured, 'Email', Sx.email.configured ? 'Sending' + (Sx.email.provider ? ' via ' + Sx.email.provider : '') : 'Not set up')}
    ${ok(true, 'Video visits', Sx.video.provider === 'livekit' ? 'LiveKit' : Sx.video.provider === 'daily' ? 'Daily' : 'Direct browser-to-browser (WebRTC)')}
    ${ok(Sx.requireMfa !== 'off', 'Two-step verification', Sx.requireMfa === 'off' ? 'Optional for staff' : 'Required for ' + Sx.requireMfa)}
    ${ok(true, 'Automatic sign-out', 'After ' + Sx.idleMinutes + ' minutes without activity')}</div>`));
  const ver = card('Server', h(`<div class="card-body"><div class="facts small"><span>Version <b>${esc(Sx.build)}</b></span><span>Node <b>${esc(Sx.node)}</b></span><span>Up <b>${up(Sx.uptimeSec)}</b></span><span>Memory <b>${Sx.memoryMb} MB</b></span></div>
    <p class="small muted" style="margin-top:12px">Server settings, hosting and secrets are managed by the platform owner. Report problems here to them with the version number above.</p></div>`));
  const g = h('<div class="grid g-main" style="margin-top:16px"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(health); g.children[1].append(ver);
  return wrap(pageHead(longDate(Date.now()), 'System status', 'Keep the hospital\'s Telecare accounts healthy. You can help staff sign in, but you never see patient information.'), k, g);
};
IV.accounts = async () => {
  const { accounts } = await api('/hospital/it/accounts');
  const t = tableCard(['Account', 'Role', 'Status', 'Last sign-in', '']), tb = t.querySelector('tbody'); tb.innerHTML = '';
  const act = (u, a, label, title, text, kind) => btn(label, kind || 'btn-ghost btn-sm', async () => {
    if (!await confirmDialog(title, text, label)) return;
    const x = await api('/hospital/it/accounts/' + u.id + '/' + a, { method: 'POST' });
    if (a === 'reset') linkDialog('Password reset link', x, u.name); else { toast('Done'); render(); } });
  accounts.forEach(u => {
    const pills = [u.disabled ? '<span class="pill neutral">Disabled</span>' : '', u.locked ? '<span class="pill warn">Locked</span>' : '', u.mfaEnabled ? '<span class="pill good">Two-step on</span>' : '<span class="pill neutral">Two-step off</span>', u.sessions ? `<span class="pill info">${u.sessions} signed in</span>` : ''].join(' ');
    const r = h(`<tr><td><b>${esc(u.name)}</b><div class="small faint">${esc(u.email)}</div><div class="small muted">${esc(u.facility || '')}</div></td><td>${rolePill(u)}</td><td>${pills}</td><td class="small">${lastSeen(u.lastSignIn)}</td><td class="nolabel"><div class="wrapflex"></div></td></tr>`);
    const c = r.querySelector('.wrapflex');
    if (u.role === 'hospadmin') c.append(h('<span class="small faint">Managed by the platform owner</span>'));
    else if (u.id === S.user.id) c.append(h('<span class="small faint">You</span>'));
    else {
      if (u.locked) c.append(act(u, 'unlock', 'Unlock', 'Unlock ' + u.name + '?', 'They can try signing in again straight away.', 'btn-primary btn-sm'));
      if (u.mfaEnabled) c.append(act(u, 'reset-mfa', 'Reset two-step', 'Reset two-step verification for ' + u.name + '?', 'Use this when they lost their phone. They are signed out and set up two-step again at their next sign-in. Check who you are talking to first.'));
      if (u.sessions) c.append(act(u, 'signout', 'Sign out', 'Sign ' + u.name + ' out everywhere?', 'Every device they are signed in on is signed out.'));
      c.append(act(u, 'reset', 'Reset link', 'Create a password reset link for ' + u.name + '?', 'They are signed out and get a one-time link to choose a new password. It expires in 24 hours.'));
    }
    tb.append(r);
  });
  return wrap(pageHead('IT support', 'Staff accounts', 'Help staff who are locked out, lost their phone or forgot their password. Only the hospital administrator can add staff or change roles.'), t);
};
IV.signins = async () => {
  const { events } = await api('/hospital/it/signins');
  const rows = events.map(e => `<tr><td class="tnum small">${fmtDT(e.at)}</td><td><b>${esc(e.who)}</b></td><td>${esc(e.action)}${e.flag === 'denied' ? ' <span class="pill crit">Denied</span>' : /fail|locked|blocked/i.test(e.action) ? ' <span class="pill warn">Check</span>' : ''}</td><td class="small muted">${esc(e.detail || '')}</td></tr>`).join('');
  return wrap(pageHead('IT support', 'Sign-in log', 'Sign-ins, failed attempts, lockouts, password and two-step changes, and blocked requests by hospital staff.'), tableCard(['When', 'Who', 'Event', 'Detail'], rows, 'No sign-in events yet'));
};
IV.systems = async () => {
  const { systems } = await api('/hospital/it/systems');
  const rows = systems.map(s => `<tr><td><b>${esc(s.name)}</b><div class="small faint">${esc(s.organization)}</div></td><td>${s.status === 'active' ? '<span class="pill good">Active</span>' : `<span class="pill neutral">${esc(s.status)}</span>`}</td><td class="small">${s.importUrl ? esc(s.importUrl) : '-'}</td><td class="small">${s.lastUsedAt ? rel(s.lastUsedAt) : 'Never'}</td></tr>`).join('');
  return wrap(pageHead('IT support', 'Connected systems', 'Other health record systems linked to Telecare through HL7 FHIR. Read only: the platform owner adds and removes connections.'), tableCard(['System', 'Status', 'Address', 'Last used'], rows, 'No systems connected'));
};
