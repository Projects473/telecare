"use strict";
/* Telecare Grenada v5: sign-in and registration, provider verification, owner console, profiles and photos,
   patient documents and health files, doctor fees, organisation staff and notifications.
   Loaded after app.js and uses its helpers (h, esc, ic, api, btn, card, wrap, modal, ...). */

const OV = {};

/* ======================= small helpers ======================= */
function avatarEl(u, size) {
  const sp = document.createElement('span');
  sp.className = 'avatar' + (size ? ' ' + size : '');
  const name = u && u.name;
  if (u && u.avatar) {
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.src = u.avatar;
    img.onerror = () => { img.remove(); sp.classList.remove('has-img'); sp.textContent = initials(name); };
    sp.classList.add('has-img'); sp.append(img);
  } else sp.textContent = initials(name);
  return sp;
}
async function uploadFile(path, file) {
  const res = await fetch('/api' + path, { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' }, credentials: 'same-origin', cache: 'no-store' });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 401 && S.user) signedOut('Your session ended. Please sign in again.'); throw new Error(d.error || 'Upload failed'); }
  S.lastServerTouch = Date.now();
  return d;
}
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const DOC_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,image/heic,.heic';
function docRow(d, { onDelete } = {}) {
  const isImg = /^image\/(png|jpeg|webp)$/.test(d.mime);
  const r = h(`<div class="li doc"><span class="ico">${ic(isImg ? 'camera' : 'doc')}</span><div class="main"><div class="t">${esc(d.category)}</div>
    <div class="sub">${esc(d.filename)} · ${fmtSize(d.size)} · ${fmtDate(d.uploadedAt)}${d.uploadedByName && S.user && d.uploadedByName !== S.user.name ? ' · ' + esc(d.uploadedByName) : ''}</div></div>
    <div class="wrapflex acts"><a class="btn btn-ghost btn-sm" href="${esc(d.url)}" target="_blank" rel="noopener">${ic('doc', 15)}<span>Open</span></a></div></div>`);
  if (onDelete) r.querySelector('.acts').append(btn('Remove', 'btn-danger-ghost btn-sm', () => onDelete(d)));
  return r;
}
function docsCard(title, docs, { empty, onDelete, action } = {}) {
  const c = card(title, h('<div class="list"></div>'), action);
  const l = c.querySelector('.list');
  (docs || []).forEach(d => l.append(docRow(d, { onDelete })));
  if (!(docs || []).length) l.append(emptyState('No documents', empty || ''));
  return c;
}
function inviteBox(title, email, link, emailed) {
  const box = h(`<div class="cred" style="margin-top:14px"><b>${esc(title)}</b>
    <p class="small muted" style="margin:6px 0 10px">${emailed ? 'An invitation was emailed to <b>' + esc(email) + '</b>. ' : 'Email is not set up yet, so send this one-time link to <b>' + esc(email) + '</b> yourself. '}They choose their own password. The link works once and expires in 7 days.</p>
    <div class="linkrow"><input readonly value="${esc(link)}" aria-label="Invitation link"></div></div>`);
  const b = btn('Copy link', 'btn-ghost btn-sm', async () => {
    const inp = box.querySelector('input');
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { inp.select(); toast('Press Ctrl+C (or Cmd+C) to copy'); }
  }, 'doc');
  box.querySelector('.linkrow').append(b);
  return box;
}
const myFees = () => (S.meta && S.meta.fees) || { visits: [], extras: [] };
const myVisitFee = code => { const v = myFees().visits.find(x => x.code === code); return v ? v.amount : ((S.meta.em[code] || {}).fee || 0); };
const pwRules = 'At least 12 characters, with a letter and a number';
function fileField(id, label, help) {
  return `<div class="field"><label for="${id}">${esc(label)}</label><label class="dropzone" for="${id}"><span class="ico">${ic('upload', 18)}</span><span class="dz-t" id="${id}_t">Choose a PDF or photo</span><span class="small faint">${esc(help || 'PDF, JPG, PNG or HEIC, up to 8 MB')}</span></label><input id="${id}" type="file" accept="${DOC_ACCEPT}" class="sr-file"></div>`;
}
function bindFileField(root, id) {
  const inp = root.querySelector('#' + id), t = root.querySelector('#' + id + '_t');
  inp.onchange = () => { const f = inp.files[0]; t.textContent = f ? f.name + ' (' + fmtSize(f.size) + ')' : 'Choose a PDF or photo'; inp.closest('.field').querySelector('.dropzone').classList.toggle('has', !!f); };
  return () => inp.files[0] || null;
}

/* ======================= sign in, register, one-time links ======================= */
function renderAuth() {
  const root = $('#root'); root.innerHTML = '';
  const q = new URLSearchParams(location.search);
  const token = q.get('invite') || q.get('reset'), tokenKind = q.get('invite') ? 'invite' : 'reset';
  let mode = token ? 'token' : 'login', role = 'patient', directory = null, ticket = null;
  root.append(h(`<div class="auth">
    <div class="auth-art">
      <div class="brand"><span class="logo">${LOGO}</span><span class="t" style="color:#fff">Telecare Grenada<span class="sub" style="color:#9ff0e2">Bringing health home</span></span></div>
      <div><h1>Your doctor, your pharmacy and your records, in one secure place.</h1>
        <p>See a Grenadian physician by video, message your care team, check test results, and have prescriptions sent straight to the pharmacy network.</p>
        <ul><li>${ic('video')} Video visits with verified local physicians</li><li>${ic('badge')} Every doctor and pharmacy checked against their council registration</li><li>${ic('pill')} Prescriptions sent to every pharmacy automatically</li><li>${ic('mail')} Updates in the app and by email</li><li>${ic('shield')} Encrypted, access-controlled and fully audited</li></ul></div>
      <p class="small" style="color:#9fd8ce">For medical emergencies, call 911.</p>
    </div>
    <div class="auth-form"><div class="auth-card" id="authCard"></div></div></div>`));
  const cardEl = $('#authCard');
  const clearUrl = () => history.replaceState(null, '', location.pathname);
  async function loadDir() { if (!directory) { try { directory = await api('/directory', { quiet: true }); } catch { directory = { clinicians: [], insurers: INSURERS }; } } }
  function finish(r) { S.user = r.user; S.authNotice = null; clearUrl(); if (r.gate) return showGate(r.gate); startApp(); }
  const errEl = msg => h(`<div class="err">${esc(msg)}</div>`);

  function drawMfa() {
    cardEl.innerHTML = '';
    cardEl.append(h(`<div><span class="eyebrow">Two-step verification</span><h1 style="margin-top:6px">Enter your code</h1><p class="muted" style="margin-top:4px">Open your authenticator app and enter the 6-digit code for Telecare Grenada.</p></div>`));
    const f = h(`<form novalidate><div class="field"><label for="mfa_code">6-digit code</label><input id="mfa_code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" style="font-size:22px;letter-spacing:.2em;text-align:center"></div><div id="mfa_err"></div>
      <button class="btn btn-primary btn-lg full" type="submit" style="margin-top:18px">Verify and sign in</button><button type="button" class="linkbtn" id="mfa_back" style="margin-top:14px">Use a different account</button></form>`);
    f.onsubmit = async e => { e.preventDefault(); const err = f.querySelector('#mfa_err'); err.innerHTML = '';
      try { finish(await api('/login/mfa', { body: { ticket, code: val(f, '#mfa_code').replace(/\s/g, '') }, quiet: true })); }
      catch (x) { err.append(errEl(x.message)); if (/start again/i.test(x.message)) { ticket = null; setTimeout(draw, 1200); } } };
    f.querySelector('#mfa_back').onclick = () => { ticket = null; draw(); };
    cardEl.append(f); setTimeout(() => f.querySelector('#mfa_code').focus(), 50);
  }

  async function drawToken() {
    cardEl.innerHTML = '<div class="loading">Checking your link…</div>';
    let info;
    try { info = await api('/token/check', { body: { token }, quiet: true }); }
    catch (x) { cardEl.innerHTML = ''; cardEl.append(h(`<div><h1>Link expired</h1><p class="muted" style="margin-top:6px">${esc(x.message)}</p></div>`)); const b = btn('Go to sign in', 'btn-primary btn-lg full', () => { clearUrl(); mode = 'login'; draw(); }); b.style.marginTop = '18px'; cardEl.append(b); return; }
    cardEl.innerHTML = '';
    cardEl.append(h(`<div><span class="eyebrow">${ic('shield', 13)} ${info.kind === 'invite' ? 'Welcome' : 'Password reset'}</span><h1 style="margin-top:6px">${info.kind === 'invite' ? 'Set your password' : 'Choose a new password'}</h1>
      <p class="muted" style="margin-top:4px">${esc(info.name)} · ${esc(info.email)}</p></div>`));
    const f = h(`<form novalidate><div class="field"><label for="t_pw">New password</label><input id="t_pw" type="password" autocomplete="new-password" placeholder="${pwRules}"></div>
      <div class="field"><label for="t_pw2">Repeat password</label><input id="t_pw2" type="password" autocomplete="new-password"></div><div id="t_err"></div>
      <button class="btn btn-primary btn-lg full" type="submit" style="margin-top:18px">${info.kind === 'invite' ? 'Save and sign in' : 'Save new password'}</button></form>`);
    f.onsubmit = async e => { e.preventDefault(); const err = f.querySelector('#t_err'); err.innerHTML = '';
      if ($('#t_pw', f).value !== $('#t_pw2', f).value) return err.append(errEl('The passwords do not match.'));
      try { const r = await api('/token/accept', { body: { token, password: $('#t_pw', f).value }, quiet: true }); toast('Password saved'); finish(r); } catch (x) { err.append(errEl(x.message)); } };
    cardEl.append(f);
  }

  function drawForgot() {
    cardEl.innerHTML = '';
    cardEl.append(h(`<div><h1>Reset your password</h1><p class="muted" style="margin-top:4px">Enter the email on your account and we will send you a one-time link.</p></div>`));
    const f = h(`<form novalidate><div class="field"><label for="fp_e">Email</label><input id="fp_e" type="email" autocomplete="email" placeholder="you@example.com"></div><div id="fp_out"></div>
      <button class="btn btn-primary btn-lg full" type="submit" style="margin-top:18px">Send reset link</button><button type="button" class="linkbtn" id="fp_back" style="margin-top:14px">Back to sign in</button></form>`);
    f.onsubmit = async e => { e.preventDefault(); const out = f.querySelector('#fp_out'); out.innerHTML = '';
      try { const r = await api('/password/forgot', { body: { email: val(f, '#fp_e') }, quiet: true });
        out.append(h(`<div class="callout good" style="margin-top:14px">${ic('mail', 18)}<div>If that email has an account, a reset link is on its way. Check your inbox and spam folder. If nothing arrives within a few minutes, contact the Telecare Grenada team and we will send you a reset link another way.</div></div>`)); }
      catch (x) { out.append(errEl(x.message)); } };
    f.querySelector('#fp_back').onclick = () => { mode = 'login'; draw(); };
    cardEl.append(f);
  }

  async function draw() {
    if (mode === 'token') return drawToken();
    if (mode === 'forgot') return drawForgot();
    if (mode === 'register') await loadDir();
    cardEl.innerHTML = '';
    if (S.authNotice) cardEl.append(h(`<div class="callout warn" style="margin-bottom:16px">${ic('shield', 18)}<div>${esc(S.authNotice)}</div></div>`));
    cardEl.append(h(`<div><h1>${mode === 'login' ? 'Sign in' : 'Create your account'}</h1><p class="muted" style="margin-top:4px">${mode === 'login' ? 'Welcome back to Telecare Grenada.' : role === 'patient' ? 'It takes about a minute.' : 'We verify every doctor and pharmacy before access is granted.'}</p></div>`));
    const seg = h(`<div class="seg"><button data-m="login" class="${mode === 'login' ? 'on' : ''}">Sign in</button><button data-m="register" class="${mode === 'register' ? 'on' : ''}">Register</button></div>`);
    seg.querySelectorAll('button').forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    cardEl.append(seg);
    const form = h('<form novalidate></form>');
    let getFile = null;
    if (mode === 'register') {
      const rs = h(`<div class="seg" style="margin-top:0"><button type="button" data-r="patient" class="${role === 'patient' ? 'on' : ''}">Patient</button><button type="button" data-r="clinician" class="${role === 'clinician' ? 'on' : ''}">Doctor</button><button type="button" data-r="pharmacist" class="${role === 'pharmacist' ? 'on' : ''}">Pharmacy</button></div>`);
      rs.querySelectorAll('button').forEach(b => b.onclick = () => { role = b.dataset.r; draw(); });
      form.append(rs);
      form.append(h(`<div class="field"><label for="a_name">${role === 'pharmacist' ? 'Your full name (pharmacy manager)' : 'Full name'}</label><input id="a_name" type="text" autocomplete="name" placeholder="${role === 'clinician' ? 'e.g. Dr. Lisa Noel' : 'e.g. Jamila Charles'}"></div>`));
    }
    form.append(h(`<div class="field"><label for="a_email">Email</label><input id="a_email" type="email" autocomplete="${mode === 'login' ? 'username' : 'email'}" placeholder="you@example.com"></div>`));
    form.append(h(`<div class="field"><label for="a_pass">Password</label><input id="a_pass" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" placeholder="${mode === 'login' ? 'Your password' : pwRules}"></div>`));
    if (mode === 'login') { const fp = h(`<div class="row" style="justify-content:space-between;margin-top:8px;flex-wrap:wrap;gap:8px"><button type="button" class="linkbtn" id="fpBtn">Forgot password?</button><button type="button" class="linkbtn" id="ccBtn">Test my camera</button></div>`); fp.querySelector('#fpBtn').onclick = () => { mode = 'forgot'; draw(); }; fp.querySelector('#ccBtn').onclick = () => openCameraCheck(false); form.append(fp); }
    if (mode === 'register' && role === 'patient') {
      form.append(h(`<div class="field"><label for="a_doc">Preferred doctor</label><select id="a_doc"><option value="">Choose your preferred doctor</option>${directory.clinicians.map(c => `<option value="${c.id}">${esc(c.name)} · ${esc(c.specialty || '')} · consultation ${money(c.consultFee)}</option>`).join('')}</select></div>`));
      form.append(h(`<div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="a_dob">Date of birth</label><input id="a_dob" type="date"></div><div class="field" style="margin:0"><label for="a_ins">Insurance</label><select id="a_ins">${(directory.insurers || INSURERS).map(i => `<option>${esc(i)}</option>`).join('')}</select></div></div>`));
      form.append(h(`<p class="small muted" style="margin-top:10px">You can book with any Telecare doctor later. Only doctors you choose or are referred to can see your health record. You can add your insurance card and ID after you sign in.</p>`));
    }
    if (mode === 'register' && role === 'clinician') {
      form.append(h(`<div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="a_prac">Practice name</label><input id="a_prac" type="text" placeholder="e.g. Noel Family Clinic"></div><div class="field" style="margin:0"><label for="a_spec">Specialty</label><input id="a_spec" type="text" placeholder="e.g. Family Medicine"></div></div>`));
      const opt = directory.requireCertificates ? '' : ' (optional during the beta)';
      form.append(h(`<div class="field"><label for="a_lic">Medical and Dental Council registration number${opt}</label><input id="a_lic" type="text" autocomplete="off" placeholder="e.g. GMDC-2026-077"></div>`));
      form.append(h(fileField('a_file', 'Medical practice certificate' + opt)));
      getFile = bindFileField(form, 'a_file');
      form.append(h(`<p class="small muted" style="margin-top:10px">${ic('badge', 12)} ${directory.requireCertificates ? 'We check your certificate with the Grenada Medical and Dental Council.' : 'During the beta you do not need to attach a certificate. Your account is reviewed by the Telecare team.'} We will email you when your account is approved.</p>`));
    }
    if (mode === 'register' && role === 'pharmacist') {
      form.append(h(`<div class="field"><label for="a_ph">Pharmacy name</label><input id="a_ph" type="text" placeholder="e.g. Carriacou Community Pharmacy"></div>`));
      const optP = directory.requireCertificates ? '' : ' (optional during the beta)';
      form.append(h(`<div class="frow" style="margin-top:12px"><div class="field" style="margin:0"><label for="a_reg">Pharmacy registration number${optP}</label><input id="a_reg" type="text" autocomplete="off" placeholder="e.g. PH-0101"></div><div class="field" style="margin:0"><label for="a_addr">Address</label><input id="a_addr" type="text" placeholder="Street, town, parish"></div></div>`));
      form.append(h(fileField('a_file', 'Proof of pharmacy registration' + optP)));
      getFile = bindFileField(form, 'a_file');
      form.append(h(`<p class="small muted" style="margin-top:10px">${ic('badge', 12)} Register as the pharmacy's manager. Once approved, you add the pharmacists who work at your pharmacy yourself.</p>`));
    }
    if (mode === 'register') form.append(h(`<p class="small faint" style="margin-top:10px">Front-desk staff are invited by their doctor, and pharmacists by their pharmacy, so they do not register here.</p>`));
    const errBox = h('<div></div>'); form.append(errBox);
    const submit = h(`<button type="submit" class="btn btn-primary btn-lg full" style="margin-top:18px">${mode === 'login' ? 'Sign in' : role === 'patient' ? 'Create account' : 'Submit application'}</button>`);
    form.append(submit);
    form.onsubmit = async e => {
      e.preventDefault(); errBox.innerHTML = '';
      const file = getFile ? getFile() : null;
      if (mode === 'register' && role !== 'patient' && !file && directory.requireCertificates) return errBox.append(errEl(role === 'clinician' ? 'Attach your medical practice certificate.' : 'Attach your proof of pharmacy registration.'));
      if (file && file.size > 8 * 1024 * 1024) return errBox.append(errEl('That file is larger than 8 MB.'));
      submit.disabled = true;
      try {
        const body = { email: val(form, '#a_email'), password: $('#a_pass', form).value };
        let r;
        if (mode === 'login') r = await api('/login', { body, quiet: true });
        else r = await api('/register', { quiet: true, body: { ...body, role, name: val(form, '#a_name'), dob: val(form, '#a_dob'), insurer: val(form, '#a_ins'), clinicianId: val(form, '#a_doc'),
          specialty: val(form, '#a_spec'), practiceName: val(form, '#a_prac'), licenceNumber: val(form, '#a_lic'), pharmacyName: val(form, '#a_ph'), regNumber: val(form, '#a_reg'), address: val(form, '#a_addr') } });
        if (r.mfaRequired) { ticket = r.ticket; drawMfa(); return; }
        if (file) { submit.textContent = 'Uploading certificate…';
          try { await uploadFile('/documents?category=' + encodeURIComponent(role === 'clinician' ? 'Medical practice certificate' : 'Pharmacy registration certificate') + '&filename=' + encodeURIComponent(file.name), file); }
          catch (x) { toast('Your account was created, but the upload failed: ' + x.message + ' Upload it again on the next screen.', true); } }
        finish(r);
      } catch (err) { errBox.append(errEl(err.message)); submit.disabled = false; }
    };
    cardEl.append(form);
  }
  draw();
}

/* ======================= gates ======================= */
function showGate(kind) {
  stopIdle();
  const root = $('#root'); root.innerHTML = '';
  const wrapEl = h(`<div class="auth" style="grid-template-columns:1fr"><div class="auth-form"><div class="auth-card${kind === 'verification' ? ' wide' : ''}"></div></div></div>`);
  root.append(wrapEl);
  const cardEl = wrapEl.querySelector('.auth-card');
  const done = async () => { const me = await api('/me'); S.user = me.user; if (me.gate) return showGate(me.gate); startApp(); };
  const signOutBtn = () => { const out = h(`<button class="linkbtn" style="margin-top:16px">Sign out</button>`); out.onclick = async () => { try { await api('/logout', { method: 'POST', quiet: true }); } catch {} S.user = null; renderAuth(); }; return out; };
  if (kind === 'password') {
    cardEl.append(h(`<div><span class="eyebrow">${ic('shield', 13)} Security</span><h1 style="margin-top:6px">Set your own password</h1><p class="muted" style="margin-top:4px">Choose a new password before continuing.</p></div>`));
    const f = h(`<form novalidate><div class="field"><label for="g_cur">Current password</label><input id="g_cur" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="g_new">New password</label><input id="g_new" type="password" autocomplete="new-password" placeholder="${pwRules}"></div>
      <div class="field"><label for="g_new2">Repeat new password</label><input id="g_new2" type="password" autocomplete="new-password"></div><div id="g_err"></div>
      <button class="btn btn-primary btn-lg full" type="submit" style="margin-top:18px">Save and continue</button></form>`);
    f.onsubmit = async e => { e.preventDefault(); const err = f.querySelector('#g_err'); err.innerHTML = '';
      if (val(f, '#g_new') !== val(f, '#g_new2')) return err.append(h('<div class="err">The new passwords do not match.</div>'));
      try { await api('/password', { body: { current: $('#g_cur', f).value, next: $('#g_new', f).value } }); toast('Password updated'); done(); } catch (x) { err.append(h(`<div class="err">${esc(x.message)}</div>`)); } };
    cardEl.append(f);
  } else if (kind === 'mfa') {
    cardEl.append(h(`<div><span class="eyebrow">${ic('shield', 13)} Security</span><h1 style="margin-top:6px">Turn on two-step verification</h1><p class="muted" style="margin-top:4px">Your account requires a code from an authenticator app every time you sign in.</p></div>`));
    const box = h('<div style="margin-top:14px"></div>'); cardEl.append(box);
    mfaSetupInto(box, done);
  } else if (kind === 'suspended') {
    cardEl.append(h(`<div><span class="eyebrow" style="color:var(--crit)">${ic('alert', 13)} Access paused</span><h1 style="margin-top:6px">Your access has been suspended</h1>
      <p class="muted" style="margin-top:6px">${S.user && S.user.role === 'pharmacist' && !S.user.isOrgOwner ? 'Your pharmacy\'s access to Telecare Grenada is paused.' : S.user && S.user.role === 'admin' ? 'Your practice\'s access to Telecare Grenada is paused.' : 'Your organisation\'s access to Telecare Grenada was revoked by the platform owner.'} Patient records are safe and unchanged. Contact Telecare Grenada if you think this is a mistake.</p></div>`));
  } else return verificationGate(cardEl, signOutBtn);
  cardEl.append(signOutBtn());
}
async function verificationGate(cardEl, signOutBtn) {
  let v;
  try { v = await api('/verification'); } catch (x) { cardEl.append(h(`<div class="err">${esc(x.message)}</div>`)); return; }
  const isPh = v.org && v.org.type === 'pharmacy', rejected = v.status === 'rejected';
  cardEl.innerHTML = '';
  cardEl.append(h(`<div><span class="eyebrow">${ic('badge', 13)} ${isPh ? 'Pharmacy' : 'Doctor'} verification</span>
    <h1 style="margin-top:6px">${rejected ? 'Your application needs attention' : 'Your application is being reviewed'}</h1>
    <p class="muted" style="margin-top:6px">${rejected ? 'We could not approve your application yet. Please read the note below, upload the right document and resubmit.'
      : isPh ? 'We are checking your pharmacy registration. You will get an email and a notification here as soon as it is approved, usually within 2 business days.'
        : 'We are checking your certificate with the Grenada Medical and Dental Council. You will get an email and a notification here as soon as it is approved, usually within 2 business days.'}</p>
    ${!v.requireCertificates && !rejected ? '<p class="small muted" style="margin-top:6px">During the beta, certificates are optional. You can upload one below if you like, but you do not have to.</p>' : ''}</div>`));
  const steps = h(`<div class="vsteps"><div class="vs done"><span>${ic('check', 13)}</span>Account created</div><div class="vs ${v.documents.length || !v.requireCertificates ? 'done' : 'on'}"><span>${v.documents.length || !v.requireCertificates ? ic('check', 13) : '2'}</span>${v.documents.length || v.requireCertificates ? 'Certificate uploaded' : 'Certificate (optional)'}</div><div class="vs ${rejected ? 'bad' : v.documents.length || !v.requireCertificates ? 'on' : ''}"><span>${rejected ? ic('x', 13) : '3'}</span>${rejected ? 'Changes requested' : 'Verification'}</div><div class="vs"><span>4</span>Access granted</div></div>`);
  cardEl.append(steps);
  if (rejected && v.org.reviewNote) cardEl.append(h(`<div class="callout crit" style="margin-top:14px">${ic('alert', 18)}<div><b>Note from the reviewer</b><br>${esc(v.org.reviewNote)}</div></div>`));
  cardEl.append(h(`<div class="kvbox" style="margin-top:14px"><div class="kv"><span>${isPh ? 'Pharmacy' : 'Practice'}</span><b>${esc(v.org.name)}</b></div><div class="kv"><span>${isPh ? 'Registration number' : 'Council registration'}</span><b>${esc((isPh ? v.org.regNumber : v.org.licenceNumber) || '-')}</b></div></div>`));
  const list = h('<div class="list" style="margin-top:10px"></div>');
  v.documents.forEach(d => list.append(docRow(d, { onDelete: async x => { await api('/documents/' + x.id, { method: 'DELETE' }); toast('Removed'); showGate('verification'); } })));
  if (!v.documents.length) list.append(emptyState('No documents yet', v.requireCertificates ? 'Upload your ' + (isPh ? 'proof of pharmacy registration' : 'medical practice certificate') + ' to start the review.' : 'Optional during the beta.'));
  cardEl.append(h(`<h3 style="margin-top:18px">Documents</h3>`), list);
  const up = h(`<form class="upform" novalidate><div class="field" style="margin:0"><label for="vg_cat">Document type</label><select id="vg_cat">${v.categories.filter(c => isPh ? !/^Medical/.test(c) : !/Pharmac/.test(c)).map(c => `<option>${esc(c)}</option>`).join('')}</select></div>${fileField('vg_file', 'File')}<div id="vg_err"></div><button class="btn btn-primary" type="submit">${ic('upload', 16)}Upload</button></form>`);
  const getF = bindFileField(up, 'vg_file');
  up.onsubmit = async e => { e.preventDefault(); const f = getF(); const err = up.querySelector('#vg_err'); err.innerHTML = '';
    if (!f) return err.append(h('<div class="err">Choose a file first.</div>'));
    try { await uploadFile('/documents?category=' + encodeURIComponent(val(up, '#vg_cat')) + '&filename=' + encodeURIComponent(f.name), f); toast('Uploaded. The reviewer has been notified.'); showGate('verification'); } catch (x) { err.append(h(`<div class="err">${esc(x.message)}</div>`)); } };
  cardEl.append(up);
  const acts = h('<div class="row" style="gap:10px;margin-top:16px;flex-wrap:wrap"></div>');
  if (rejected) acts.append(btn('Resubmit for review', 'btn-primary', async () => { await api('/verification/resubmit', { method: 'POST' }); toast('Resubmitted. We will email you when it is reviewed.'); showGate('verification'); }, 'send'));
  acts.append(btn('Check status', 'btn-ghost', async () => { const me = await api('/me'); S.user = me.user; if (!me.gate) { toast('You are approved. Welcome to Telecare Grenada.'); startApp(); } else showGate(me.gate); }, 'clock'));
  cardEl.append(acts, signOutBtn());
}

/* ======================= navigation (v5) ======================= */
NAV.owner = [
  { g: 'Platform' }, { r: 'dashboard', l: 'Overview', i: 'grid' }, { r: 'applications', l: 'Applications', i: 'badge', b: 'pending' }, { r: 'providers', l: 'Doctors & pharmacies', i: 'users' }, { r: 'users', l: 'All users', i: 'user' },
  { r: 'connections', l: 'Connected systems', i: 'link' },
  { g: 'Oversight' }, { r: 'emails', l: 'Email log', i: 'mail' }, { r: 'activity', l: 'Activity log', i: 'clock' }, { r: 'notifications', l: 'Notifications', i: 'bell', b: 'unreadNotifications' },
  { g: 'Account' }, { r: 'profile', l: 'Profile', i: 'user' }, { r: 'security', l: 'Security', i: 'shield' }];
(function extendNav() {
  const ins = (list, after, items) => { const i = list.findIndex(n => n.r === after); list.splice(i + 1, 0, ...items); };
  ins(NAV.patient, 'health', [{ r: 'file', l: 'My health file', i: 'folder' }, { r: 'documents', l: 'Documents & ID', i: 'upload' }]);
  ins(NAV.clinician, 'patients', [{ r: 'files', l: 'Patient files', i: 'folder' }]);
  ins(NAV.clinician, 'practice', [{ r: 'fees', l: 'My fees', i: 'coin' }]);
  ins(NAV.clinician, 'security', [{ r: 'profile', l: 'Profile', i: 'user' }]);
  ins(NAV.admin, 'security', [{ r: 'profile', l: 'Profile', i: 'user' }]);
  ins(NAV.pharmacist, 'dashboard', [{ r: 'team', l: 'Pharmacists', i: 'users' }]);
  ins(NAV.pharmacist, 'security', [{ r: 'profile', l: 'Profile', i: 'user' }]);
  NAV.clinician.find(n => n.r === 'practice').l = 'My practice & staff';
  TABS.owner = ['dashboard', 'applications', 'providers', 'users'];
  TABS.pharmacist = ['dashboard', 'team', 'activity'];
})();

/* ======================= notifications ======================= */
function notifRow(n) {
  const r = h(`<a class="li ${n.read ? '' : 'unread'}" href="${n.link ? '#/' + esc(n.link) : '#/notifications'}"><span class="ico">${ic('bell')}</span><div class="main"><div class="t">${esc(n.title)}</div>${n.body ? `<div class="sub">${esc(n.body)}</div>` : ''}</div><div class="end">${rel(n.at)}</div></a>`);
  r.addEventListener('click', () => { closeModal(); if (!n.read) api('/notifications/read', { body: { ids: [n.id] } }).then(refreshSummary).catch(() => {}); });
  return r;
}
async function openNotifications() {
  const { notifications } = await api('/notifications');
  const body = h('<div><div class="list sheetlist"></div></div>');
  const l = body.querySelector('.list');
  notifications.slice(0, 12).forEach(n => l.append(notifRow(n)));
  if (!notifications.length) l.append(emptyState('Nothing new', 'Updates about your visits, messages and account appear here and in your email.'));
  modal({ title: 'Notifications', body, actions: [{ label: 'See all', onClick: () => go('notifications') }, { label: 'Mark all as read', kind: 'btn-primary', onClick: async () => { await api('/notifications/read', { method: 'POST', body: {} }); refreshSummary(); } }] });
}
async function notificationsPage() {
  const { notifications } = await api('/notifications');
  const c = card(null, h('<div class="list"></div>'));
  notifications.forEach(n => c.querySelector('.list').append(notifRow(n)));
  if (!notifications.length) c.querySelector('.list').append(emptyState('No notifications yet', 'Updates about bookings, messages, results, prescriptions and your account appear here.'));
  return wrap(pageHead('Updates', 'Notifications', (S.user.emailNotifications === false ? 'Email copies are off. ' : 'Each of these is also sent to ' + esc(S.user.email) + ', without any health details. ') + '<a href="#/profile">Change</a>',
    [btn('Mark all as read', 'btn-ghost', async () => { await api('/notifications/read', { method: 'POST', body: {} }); await refreshSummary(); render(); }, 'check')]), c);
}

/* ======================= profile and photo (every role) ======================= */
function photoCard() {
  const u = S.user;
  const c = card('Profile photo');
  const b = h(`<div class="card-body"><div class="row" style="gap:16px;flex-wrap:wrap"><span id="pc_av"></span><div style="flex:1;min-width:200px">
    <p class="small muted" style="margin:0 0 10px">${u.role === 'patient' ? 'Helps your care team recognise you on video visits. Only you and your care team can see it.' : 'Shown to patients and colleagues next to your name.'} JPG, PNG or WEBP, up to 2 MB.</p>
    <div class="wrapflex" id="pc_acts"></div><input type="file" id="pc_file" accept="image/jpeg,image/png,image/webp" class="sr-file"></div></div></div>`);
  c.append(b);
  b.querySelector('#pc_av').replaceWith(avatarEl(u, 'xl'));
  const fileIn = b.querySelector('#pc_file');
  fileIn.onchange = async () => {
    const f = fileIn.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) return toast('That photo is larger than 2 MB', true);
    try { const small = await shrinkImage(f); const r = await uploadFile('/me/avatar', small); S.user = Object.assign(S.user, r.user); toast('Photo updated'); refreshMe(); } catch (x) { toast(x.message, true); }
  };
  const acts = b.querySelector('#pc_acts');
  acts.append(btn(u.avatar ? 'Change photo' : 'Upload photo', 'btn-primary btn-sm', () => fileIn.click(), 'camera'));
  if (u.avatar) acts.append(btn('Remove', 'btn-ghost btn-sm', async () => { const r = await api('/me/avatar', { method: 'DELETE' }); S.user = Object.assign(S.user, r.user); toast('Photo removed'); refreshMe(); }));
  return c;
}
function refreshMe() { const a = $('#meAvatar'); if (a) a.replaceWith(Object.assign(avatarEl(S.user), { id: 'meAvatar' })); const nm = $('.who .nm'); if (nm) nm.textContent = S.user.name; render(); }
/* crop to a square and resize so photos stay small; falls back to the original file */
async function shrinkImage(file) {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const s = Math.min(img.naturalWidth, img.naturalHeight), size = Math.min(400, s);
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    cv.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    URL.revokeObjectURL(url);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.86));
    return blob || file;
  } catch { return file; }
}
function changeEmailDialog() {
  const body = h(`<div><p class="muted">You will sign in with the new email from now on. Notifications go there too.</p>
    <div class="field"><label for="ce_e">New email</label><input id="ce_e" type="email" autocomplete="email" value=""></div>
    <div class="field"><label for="ce_p">Your current password</label><input id="ce_p" type="password" autocomplete="current-password"></div><div id="ce_err"></div></div>`);
  modal({ title: 'Change sign-in email', body, actions: [{ label: 'Cancel' }, { label: 'Change email', kind: 'btn-primary', onClick: async b => {
    try { const r = await api('/me/email', { body: { email: val(b, '#ce_e'), password: $('#ce_p', b).value } }); S.user = Object.assign(S.user, r.user); toast('Email changed to ' + r.user.email); render(); }
    catch (x) { b.querySelector('#ce_err').innerHTML = `<div class="err">${esc(x.message)}</div>`; return false; }
  } }] });
}
function emailPrefCard() {
  const u = S.user;
  const c = card('Email notifications');
  const b = h(`<div class="card-body"><label class="switch"><input type="checkbox" id="ep_on" ${u.emailNotifications === false ? '' : 'checked'}><span class="sl"></span><span><b>Email me when something happens</b><br><span class="small muted">Bookings, changes, messages, results, prescriptions and account updates, sent to ${esc(u.email)}. For your privacy, emails never include health details.</span></span></label>
    <p class="small faint" style="margin-top:10px">Security emails (password changes, sign-in alerts, approvals) are always sent.</p></div>`);
  const ce = h(`<div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px solid var(--border)"><span class="small"><span class="muted">Sign-in email</span><br><b>${esc(u.email)}</b></span></div>`);
  ce.append(btn('Change email', 'btn-ghost btn-sm', changeEmailDialog, 'mail')); b.append(ce);
  b.querySelector('#ep_on').onchange = async e => { try { const r = await api('/me', { method: 'PATCH', body: { emailNotifications: e.target.checked } }); S.user = Object.assign(S.user, r.user); toast(e.target.checked ? 'Email notifications on' : 'Email notifications off'); } catch (x) { toast(x.message, true); e.target.checked = !e.target.checked; } };
  c.append(b);
  return c;
}
async function staffProfilePage() {
  const { user: u } = await api('/me'); S.user = Object.assign(S.user, u);
  const roleLine = { clinician: (u.specialty || 'Doctor') + ' · ' + (u.orgName || ''), admin: (u.title || 'Front desk') + ' · ' + (u.orgName || ''), pharmacist: (u.title || 'Pharmacist') + ' · ' + (u.orgName || ''), owner: 'Platform owner' }[u.role];
  const f = h(`<form class="card card-pad"><h3 style="margin-bottom:4px">Your details</h3><p class="small muted" style="margin-bottom:12px">${esc(u.email)} · ${esc(roleLine)}</p>
    <div class="frow"><div class="field" style="margin:0"><label for="sp_name">Name</label><input id="sp_name" value="${esc(u.name)}"></div><div class="field" style="margin:0"><label for="sp_title">Job title</label><input id="sp_title" value="${esc(u.title || '')}" placeholder="${u.role === 'clinician' ? 'e.g. Family physician' : 'e.g. Receptionist'}"></div><div class="field" style="margin:0"><label for="sp_phone">Phone</label><input id="sp_phone" type="tel" value="${esc(u.phone || '')}"></div></div>
    ${u.role === 'clinician' ? `<div class="field"><label for="sp_bio">About you (shown to patients)</label><textarea id="sp_bio" rows="3" maxlength="600" placeholder="e.g. Family doctor in St. George's with a special interest in diabetes care.">${esc(u.bio || '')}</textarea></div>` : ''}
    <div style="margin-top:14px"><button class="btn btn-primary" type="submit">Save</button></div></form>`);
  f.onsubmit = async e => { e.preventDefault(); try { const r = await api('/me', { method: 'PATCH', body: { name: val(f, '#sp_name'), title: val(f, '#sp_title'), phone: val(f, '#sp_phone'), bio: f.querySelector('#sp_bio') ? val(f, '#sp_bio') : undefined } }); S.user = Object.assign(S.user, r.user); toast('Profile saved'); refreshMe(); } catch (x) { toast(x.message, true); } };
  const g = h('<div class="grid g2"></div>'); g.append(photoCard(), emailPrefCard());
  return wrap(pageHead('Account', 'Profile', 'How you appear on Telecare Grenada.'), g, h('<div style="height:16px"></div>'), f);
}
function doctorsCard() {
  const M = S.meta, pref = M.primaryClinicianId;
  const c = card('Your doctors');
  const b = h(`<div class="card-body"><div class="field" style="margin-top:0"><label for="pd_pref">Preferred doctor</label><select id="pd_pref">${M.clinicians.map(d => `<option value="${d.id}" ${d.id === pref ? 'selected' : ''}>${esc(d.name)} · ${esc(d.specialty || 'Doctor')}${d.practiceName ? ' · ' + esc(d.practiceName) : ''}</option>`).join('')}</select>
    <p class="small muted" style="margin-top:6px">Your preferred doctor is chosen first when you book. You can still book with any Telecare doctor.</p></div><div class="list" style="margin-top:8px"></div></div>`);
  b.querySelector('#pd_pref').onchange = async e => {
    const d = M.clinicians.find(x => x.id === e.target.value);
    if (!await confirmDialog('Make ' + d.name + ' your preferred doctor?', d.name + ' will be able to see your health record. Your previous preferred doctor stays on your care team until you remove them below.', 'Change')) { e.target.value = pref; return; }
    try { await api('/patients/' + S.user.id, { method: 'PATCH', body: { primaryClinicianId: d.id } }); S.meta = await api('/meta'); toast('Preferred doctor updated'); render(); } catch (x) { toast(x.message, true); e.target.value = pref; }
  };
  const l = b.querySelector('.list');
  (M.careTeamIds || []).forEach(id => {
    const d = M.clinicians.find(x => x.id === id) || { name: 'Doctor', id };
    const g = (M.careGrants || []).find(x => x.clinicianId === id);
    const r = h(`<div class="li" style="padding-left:0;padding-right:0"><span class="av"></span><div class="main"><div class="t">${esc(d.name)} ${id === pref ? '<span class="pill accent">Preferred</span>' : g && g.type === 'referral' ? '<span class="pill info">Referred</span>' : ''}</div><div class="sub">${esc(d.specialty || '')}${d.practiceName ? ' · ' + esc(d.practiceName) : ''} · can see your record</div></div></div>`);
    r.querySelector('.av').replaceWith(avatarEl(d));
    if (id !== pref && g && g.type === 'patient') r.append(btn('Remove', 'btn-ghost btn-sm', async () => {
      if (!await confirmDialog('Remove ' + d.name + '?', 'They will no longer be able to open your health record. Past visit notes stay in your file.', 'Remove', 'btn-danger')) return;
      await api('/referrals/' + g.id + '/end', { method: 'POST' }); S.meta = await api('/meta'); toast('Removed from your care team'); render();
    }));
    l.append(r);
  });
  c.append(b);
  return c;
}
const oldPatientProfile = PV.profile;
PV.profile = async () => {
  S.meta = await api('/meta');
  const node = await oldPatientProfile();
  const g = h('<div class="grid g2" style="margin-bottom:16px"></div>'); g.append(doctorsCard(), photoCard(), emailPrefCard());
  node.insertBefore(g, node.children[1] || null);
  const av = node.querySelector('form .avatar.lg'); if (av) av.replaceWith(avatarEl(S.user, 'lg'));
  return node;
};

/* ======================= patient: documents + health file ======================= */
PV.documents = async () => {
  const { documents, categories } = await api('/documents');
  const up = card('Upload a document');
  const f = h(`<form class="card-body upform" novalidate><p class="small muted" style="margin:0 0 12px">Add your insurance card, ID and any records your doctor may need. Only you and your care team can open them. Front-desk staff can see insurance cards and ID for billing.</p>
    <div class="field" style="margin:0"><label for="pd_cat">What is it?</label><select id="pd_cat">${categories.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>${fileField('pd_file', 'File')}<div id="pd_err"></div>
    <button class="btn btn-primary" type="submit">${ic('upload', 16)}Upload</button></form>`);
  const getF = bindFileField(f, 'pd_file');
  f.onsubmit = async e => { e.preventDefault(); const file = getF(), err = f.querySelector('#pd_err'); err.innerHTML = '';
    if (!file) return err.append(h('<div class="err">Choose a file first.</div>'));
    if (file.size > 8 * 1024 * 1024) return err.append(h('<div class="err">That file is larger than 8 MB.</div>'));
    try { await uploadFile('/documents?category=' + encodeURIComponent(val(f, '#pd_cat')) + '&filename=' + encodeURIComponent(file.name), file); toast('Uploaded. Your doctor can now see it.'); render(); } catch (x) { err.append(h(`<div class="err">${esc(x.message)}</div>`)); } };
  up.append(f);
  const have = new Set(documents.map(d => d.category));
  const check = card('Checklist', `<div>${[['Insurance card (front)', 'Needed to bill your insurer'], ['Insurance card (back)', 'Has the claims address'], ['Government ID', 'Passport, driver\'s licence or national ID']].map(([c, s]) => `<div class="kv"><span>${have.has(c) ? `<span class="pill good">${ic('check', 12)} Added</span>` : '<span class="pill neutral">Not yet</span>'} <b style="color:var(--fg)">${esc(c)}</b><br><span class="small faint">${esc(s)}</span></span></div>`).join('')}</div>`);
  const g = h('<div class="grid g-main"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(up, docsCard('Your documents', documents, { empty: 'Nothing uploaded yet.', onDelete: async d => { if (!await confirmDialog('Remove this document?', d.category + ': ' + d.filename, 'Remove', 'btn-danger')) return; await api('/documents/' + d.id, { method: 'DELETE' }); toast('Removed'); render(); } }));
  g.children[1].append(check);
  return wrap(pageHead('My health', 'Documents & ID', 'Insurance, identification and other paperwork for your care team.'), g);
};
function healthFileView(F, { forDoctor } = {}) {
  const p = F.patient;
  const el = h('<div class="hfile"></div>');
  const head = h(`<div class="card banner"><span id="hf_av"></span><div style="flex:1;min-width:200px"><h2>${esc(p.name)}</h2>
    <div class="facts"><span><b>${esc(p.mrn || '-')}</b> MRN</span><span><b>${p.dob ? fmtDate(p.dob) : '-'}</b> ${p.dob ? '(' + esc(ageSex(p)) + ')' : ''}</span><span><b>${esc(p.insurer || 'Self-pay')}</b>${p.policyNo ? ' · ' + esc(p.policyNo) : ''}</span><span><b>${esc(p.phone || '-')}</b></span></div>
    <div class="small faint" style="margin-top:6px">Health file generated ${fmtDT(F.generatedAt)}</div></div><div class="actions row noprint"></div></div>`);
  head.querySelector('#hf_av').replaceWith(avatarEl(p, 'lg'));
  el.append(head);
  const chips = (arr, cls, none) => (arr || []).length ? arr.map(x => `<span class="chip ${cls || ''}">${esc(x.name)}${x.reaction ? ' · ' + esc(x.reaction) : ''}</span>`).join('') : `<span class="muted small">${none}</span>`;
  const summary = card('Health summary', `<div class="hf-grid"><div class="sec"><h4>Conditions</h4><div class="wrapflex">${chips(p.conditions, '', 'None recorded')}</div></div>
    <div class="sec"><h4>Allergies</h4><div class="wrapflex">${chips(p.allergies, 'allergy', 'No known allergies')}</div></div>
    <div class="sec"><h4>Medications</h4>${(p.meds || []).filter(m => m.status !== 'stopped').map(m => `<div class="kv"><span style="color:var(--fg)">${esc(m.name)} ${esc(m.dose || '')}</span><span>${esc(m.freq || '')}</span></div>`).join('') || '<span class="muted small">None</span>'}</div>
    <div class="sec"><h4>Immunizations</h4>${(p.immunizations || []).map(m => `<div class="kv"><span style="color:var(--fg)">${esc(m.name)}</span><span>${m.date ? esc(m.date) : ''}</span></div>`).join('') || '<span class="muted small">None recorded</span>'}</div>
    <div class="sec"><h4>Care team</h4>${F.careTeam.map(c => `<div class="kv"><span style="color:var(--fg)">${esc(c.name)}</span><span>${esc(c.specialty || '')}${c.practiceName ? ' · ' + esc(c.practiceName) : ''}</span></div>`).join('')}</div>
    ${(p.vitals || []).length ? (() => { const v = p.vitals[p.vitals.length - 1]; return `<div class="sec"><h4>Latest readings (${fmtDate(v.at)})</h4>${v.sys ? `<div class="kv"><span>Blood pressure</span><b>${v.sys}/${v.dia}</b></div>` : ''}${v.hr ? `<div class="kv"><span>Heart rate</span><b>${v.hr} bpm</b></div>` : ''}${v.glucose ? `<div class="kv"><span>Glucose</span><b>${v.glucose} mmol/L</b></div>` : ''}${v.weight ? `<div class="kv"><span>Weight</span><b>${v.weight} kg</b></div>` : ''}</div>`; })() : ''}</div>`);
  el.append(summary);
  const visits = card('Visit history (' + F.visits.length + ')', h('<div class="list"></div>'));
  F.visits.forEach(v => {
    const r = h(`<div class="li" style="align-items:flex-start"><span class="ico">${ic('doc')}</span><div class="main"><div class="t">${esc(v.reason)}</div><div class="sub">${fmtDate(v.date)} · ${esc(v.clinician)}${v.practice ? ' · ' + esc(v.practice) : ''}</div>
      ${v.diagnoses.length ? `<div class="wrapflex" style="margin-top:6px">${v.diagnoses.map(d => `<span class="chip">${esc(d.code)} ${esc(d.name)}</span>`).join('')}</div>` : ''}
      ${v.instructions ? `<div class="small muted" style="margin-top:6px"><b>Plan:</b> ${esc(v.instructions)}</div>` : ''}${forDoctor && v.note ? `<details style="margin-top:6px"><summary class="small" style="cursor:pointer;font-weight:600">Clinical note</summary><div class="note-box" style="margin-top:8px">${esc(v.note)}</div></details>` : ''}</div></div>`);
    visits.querySelector('.list').append(r);
  });
  if (!F.visits.length) visits.querySelector('.list').append(emptyState('No completed visits yet'));
  const results = card('Test results (' + F.results.length + ')', h('<div class="list"></div>'));
  F.results.forEach(l => { const r = h(`<button class="li"><span class="ico">${ic('flask')}</span><div class="main"><div class="t">${esc(l.name)}</div><div class="sub">${fmtDate(l.resultedAt || l.orderedAt)}${l.status !== 'released' ? ' · not yet released to the patient' : ''}</div></div><div class="end">${flagPill(l)}</div></button>`);
    r.onclick = () => { const b = h('<div></div>'); if (l.comment) b.append(h(`<div class="note-box" style="margin-bottom:12px">${esc(l.comment)}</div>`)); b.append(resultTable(l)); modal({ title: l.name, body: b, wide: true, actions: [{ label: 'Close' }] }); };
    results.querySelector('.list').append(r); });
  if (!F.results.length) results.querySelector('.list').append(emptyState('No results yet'));
  const rx = card('Prescriptions (' + F.prescriptions.length + ')', h('<div class="list"></div>'));
  F.prescriptions.forEach(r => rx.querySelector('.list').append(h(`<div class="li"><span class="ico">${ic('pill')}</span><div class="main"><div class="t">${esc(r.name)}</div><div class="sub">${esc(r.directions)}${r.quantity ? ' · ' + esc(r.quantity) : ''} · ${esc(r.prescriberName)} · ${fmtDate(r.createdAt)}</div></div><div class="end">${rxStatusPill(r)}</div></div>`)));
  if (!F.prescriptions.length) rx.querySelector('.list').append(emptyState('No prescriptions'));
  const docs = docsCard('Documents (' + F.documents.length + ')', F.documents, { empty: forDoctor ? 'No insurance, ID or other documents uploaded.' : 'Add your insurance card and ID under Documents & ID.' });
  const g = h('<div class="grid g2" style="margin-top:16px"></div>'); g.append(visits, results, rx, docs);
  el.append(g);
  return el;
}
PV.file = async () => {
  const F = await api('/me/file');
  const v = healthFileView(F);
  v.querySelector('.actions').append(btn('Print or save as PDF', 'btn-ghost btn-sm', () => window.print(), 'doc'), h(`<a class="btn btn-primary btn-sm" href="#/documents">${ic('upload', 15)}<span>Add documents</span></a>`));
  return wrap(pageHead('My health', 'My health file', 'Everything in your record in one place: history, visits, results, medicines and documents. Share it by asking your doctor to refer you.'), v);
};

/* ======================= doctor: patient files + sharing ======================= */
CV.files = async id => {
  if (id) return patientFilePage(id);
  const { patients } = await api('/patients');
  const search = h(`<input type="search" placeholder="Search by name or MRN" aria-label="Search patient files" style="max-width:320px">`);
  const grid = h('<div class="filegrid"></div>');
  const draw = q => {
    grid.innerHTML = '';
    patients.filter(p => !q || (p.name + ' ' + (p.mrn || '')).toLowerCase().includes(q.toLowerCase())).forEach(p => {
      const c = h(`<a class="card filecard" href="#/files/${p.id}"><div class="row"><span class="av"></span><div style="min-width:0"><b>${esc(p.name)}</b><div class="small faint">${esc(p.mrn || '')} · ${esc(ageSex(p))}</div></div></div>
        <div class="wrapflex" style="margin-top:10px">${accessPill(p.access, p.primaryClinicianName)}${(p.conditions || []).slice(0, 2).map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
        <div class="small muted" style="margin-top:10px">${ic('doc', 13)} ${p.documents} document${p.documents === 1 ? '' : 's'} · Last visit ${p.lastVisit ? fmtDate(p.lastVisit) : 'none'}</div></a>`);
      c.querySelector('.av').replaceWith(avatarEl(p));
      grid.append(c);
    });
    if (!grid.children.length) grid.append(emptyState('No patient files', q ? 'Nothing matches that search.' : 'Patients on your care team, and files shared with you, appear here.'));
  };
  search.oninput = () => draw(search.value.trim()); draw('');
  return wrap(pageHead('Records', 'Patient files', 'Open a complete file to review, print, or share with another doctor when you refer.', [search]), grid);
};
async function patientFilePage(id) {
  const F = await api('/patients/' + id + '/file');
  const v = healthFileView(F, { forDoctor: true });
  const acts = v.querySelector('.actions');
  if (F.readOnly) acts.append(h(`<span class="pill info">Shared with you (read-only)</span>`));
  else acts.append(btn('Open chart', 'btn-ghost btn-sm', () => go('chart/' + id), 'heart'), btn('Share with a doctor', 'btn-primary btn-sm', () => shareFileDialog(F.patient), 'send'));
  acts.append(btn('Print', 'btn-ghost btn-sm', () => window.print(), 'doc'));
  return wrap(h(`<a class="linkbtn noprint" href="#/files" style="display:inline-flex;align-items:center;gap:4px;margin-bottom:12px">${ic('back', 15)} Patient files</a>`), v);
}
function shareFileDialog(p) {
  const docs = S.meta.directory || [];
  const body = h(`<div><div class="seg" style="margin:0 0 14px"><button type="button" data-m="share" class="on">Read-only share</button><button type="button" data-m="referral">Full referral</button></div>
    <p class="small muted" id="sf_help">The doctor can read ${esc(p.name)}'s file to advise you, but cannot change it or prescribe. ${esc(p.name.split(' ')[0])} is told who it was shared with.</p>
    <div class="field"><label for="sf_to">Doctor</label><select id="sf_to">${docs.map(d => `<option value="${d.id}">${esc(d.name)} · ${esc(d.specialty || '')} · ${esc(d.practiceName || '')}</option>`).join('') || '<option value="">No other doctors on the platform yet</option>'}</select></div>
    <div class="field" id="sf_daysF"><label for="sf_days">Access lasts</label><select id="sf_days"><option value="7">7 days</option><option value="14">14 days</option><option value="30" selected>30 days</option><option value="90">90 days</option></select></div>
    <div class="field"><label for="sf_why">Reason</label><textarea id="sf_why" rows="3" placeholder="e.g. Second opinion on persistent chest symptoms"></textarea></div><div id="sf_err"></div></div>`);
  let mode = 'share';
  body.querySelectorAll('.seg button').forEach(b => b.onclick = () => { mode = b.dataset.m; body.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b)); body.querySelector('#sf_daysF').hidden = mode !== 'share';
    body.querySelector('#sf_help').textContent = mode === 'share' ? 'The doctor can read the file to advise you, but cannot change it or prescribe. The patient is told who it was shared with.' : 'The doctor joins the care team: they can open the chart, message the patient and prescribe until the referral is ended.'; });
  modal({ title: 'Share ' + p.name + '\'s file', body, actions: [{ label: 'Cancel' }, { label: 'Share', kind: 'btn-primary', icon: 'send', onClick: async b => {
    try { await api('/patients/' + p.id + '/referrals', { body: { toId: val(b, '#sf_to'), reason: val(b, '#sf_why'), mode, days: val(b, '#sf_days') } }); toast(mode === 'share' ? 'File shared. The doctor was notified by email and in the app.' : 'Referral sent'); render(); }
    catch (x) { b.querySelector('#sf_err').innerHTML = `<div class="err">${esc(x.message)}</div>`; return false; }
  } }] });
}

/* ======================= doctor: fees ======================= */
CV.fees = async () => {
  const { fees } = await api('/fees');
  const f = h(`<form class="stack"></form>`);
  const visits = h(`<div class="card"><div class="card-head"><h3>Consultation fees</h3><span class="small muted">Insurance covers ${S.meta.coveragePct}% of the consultation fee</span></div><div class="table-wrap"><table class="t"><thead><tr><th>Visit level</th><th>Name shown to patients</th><th class="num">Fee (EC$)</th><th>Default</th></tr></thead><tbody></tbody></table></div></div>`);
  fees.visits.forEach(v => visits.querySelector('tbody').append(h(`<tr data-code="${v.code}"><td><b>${v.code}</b><div class="small faint">${esc(((S.meta.em[v.code] || {}).desc || '').replace('Telehealth visit, established patient, ', ''))}</div></td><td><input class="fv-l" value="${esc(v.label)}" aria-label="Name for ${v.code}"></td><td class="num"><input class="fv-a num" type="number" min="0" step="0.01" value="${v.amount}" aria-label="Fee for ${v.code}" style="max-width:120px"></td><td><input type="radio" name="fdef" value="${v.code}" ${v.code === fees.defaultCode ? 'checked' : ''} aria-label="Default"></td></tr>`)));
  const extras = h(`<div class="card"><div class="card-head"><h3>Other fees</h3><span class="small muted">Added when you sign a visit. Paid by the patient.</span></div><div class="table-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Fee (EC$)</th><th></th></tr></thead><tbody></tbody></table></div><div class="card-body" style="padding-top:0"></div></div>`);
  const addRow = x => { const r = h(`<tr data-id="${esc(x.id || '')}"><td><input class="fx-l" value="${esc(x.label || '')}" placeholder="e.g. Medical report" aria-label="Item"></td><td class="num"><input class="fx-a num" type="number" min="0" step="0.01" value="${x.amount != null ? x.amount : ''}" style="max-width:120px" aria-label="Fee"></td><td class="num"></td></tr>`);
    r.lastElementChild.append(btn('Remove', 'btn-ghost btn-sm', () => r.remove())); extras.querySelector('tbody').append(r); };
  fees.extras.forEach(addRow);
  extras.querySelector('.card-body').append(btn('Add a fee', 'btn-ghost btn-sm', () => addRow({}), 'plus'));
  const save = h(`<div class="row" style="gap:10px"><button class="btn btn-primary" type="submit">Save fees</button><span class="small muted">${fees.updatedAt ? 'Last updated ' + fmtDT(fees.updatedAt) : 'Using the standard schedule'}</span></div>`);
  f.append(visits, extras, save);
  f.onsubmit = async e => { e.preventDefault();
    const body = { defaultCode: (f.querySelector('input[name=fdef]:checked') || {}).value,
      visits: [...visits.querySelectorAll('tr[data-code]')].map(r => ({ code: r.dataset.code, label: r.querySelector('.fv-l').value, amount: r.querySelector('.fv-a').value })),
      extras: [...extras.querySelectorAll('tbody tr')].map(r => ({ id: r.dataset.id, label: r.querySelector('.fx-l').value, amount: r.querySelector('.fx-a').value })) };
    try { const r = await api('/fees', { method: 'PUT', body }); S.meta.fees = r.fees; toast('Fees saved. New bookings and visits use them.'); render(); } catch (x) { toast(x.message, true); } };
  return wrap(pageHead('Practice', 'My fees', 'You set your own fees. Patients see your consultation fee when they book, and your statements use this schedule.'), f);
};

/* ======================= organisation staff (practice front desk, pharmacy pharmacists) ======================= */
async function teamPage() {
  const { org, staff, isOwner, staffRole } = await api('/org');
  const isPh = org.type === 'pharmacy', noun = isPh ? 'pharmacist' : 'front-desk staff member';
  const lead = staff.filter(u => u.isOwner || u.role === 'clinician'), team = staff.filter(u => u.role === staffRole && !u.isOwner);
  const info = card(null, h(`<div class="card-pad"><div class="row" style="gap:14px;flex-wrap:wrap"><span class="avatar lg">${esc(initials(org.name))}</span><div style="flex:1;min-width:200px"><h2>${esc(org.name)}</h2>
    <div class="small muted">${isPh ? 'Registration ' + esc(org.regNumber || '-') + (org.address ? ' · ' + esc(org.address) : '') : lead.map(d => esc(d.name)).join(', ')} · ${team.length} ${isPh ? 'pharmacist' : 'front-desk account'}${team.length === 1 ? '' : 's'}</div></div><span class="pill good">${ic('badge', 12)} Verified</span></div>
    <div class="callout info small" style="margin-top:14px">${ic('shield', 16)}<div>${isPh ? 'Pharmacists you add see e-prescriptions and allergies only, never charts, notes or results. Remove access the moment someone leaves.' : 'Your front desk sees only your practice\'s patients, schedule, insurance and billing. They cannot see clinical notes, results, messages or prescriptions.'}</div></div></div>`));
  const t = h(`<div class="card"><div class="card-head"><h3>${isPh ? 'Pharmacists' : 'Front-desk staff'}</h3></div><div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Two-step</th><th>Added</th><th></th></tr></thead><tbody></tbody></table></div></div>`);
  const tb = t.querySelector('tbody');
  team.forEach(u => {
    const st = u.disabled ? '<span class="pill neutral">Access revoked</span>' : u.invited ? '<span class="pill warn">Invited</span>' : '<span class="pill good">Active</span>';
    const r = h(`<tr><td><div class="row"><span class="av"></span><div><b>${esc(u.name)}</b><div class="small faint">${esc(u.title || '')}</div></div></div></td><td class="small">${esc(u.email)}</td><td>${st}</td><td>${u.mfaEnabled ? '<span class="pill good">On</span>' : '<span class="pill neutral">Off</span>'}</td><td class="small">${fmtDate(u.createdAt)}</td><td class="num"></td></tr>`);
    r.querySelector('.av').replaceWith(avatarEl(u));
    const cell = r.lastElementChild;
    if (isOwner) {
      cell.append(btn(u.invited ? 'Resend invite' : 'Reset sign-in', 'btn-ghost btn-sm', async () => {
        if (!u.invited && !await confirmDialog('Reset ' + u.name + '\'s sign-in?', 'They will be signed out everywhere, two-step verification will be cleared, and they get a new link to set a password.', 'Reset')) return;
        const r2 = await api('/org/staff/' + u.id + '/reset', { method: 'POST' });
        modal({ title: 'New sign-in link', body: inviteBox(u.name, u.email, r2.inviteLink, r2.emailed), actions: [{ label: 'Done', kind: 'btn-primary', onClick: () => render() }] });
      }));
      cell.append(btn(u.disabled ? 'Restore access' : 'Revoke access', u.disabled ? 'btn-ghost btn-sm' : 'btn-danger-ghost btn-sm', async () => {
        if (!u.disabled && !await confirmDialog('Revoke ' + u.name + '\'s access?', 'They are signed out immediately and cannot sign in until you restore access. Their past actions stay in the audit log.', 'Revoke access', 'btn-danger')) return;
        await api('/org/staff/' + u.id + '/status', { body: { disabled: !u.disabled } }); toast(u.disabled ? 'Access restored' : 'Access revoked and signed out'); render();
      }));
    }
    tb.append(r);
  });
  if (!team.length) tb.append(h(`<tr><td colspan="6" class="muted">No ${isPh ? 'pharmacists' : 'front-desk staff'} yet.${isOwner ? ' Add your first one.' : ''}</td></tr>`));
  const add = () => {
    const body = h(`<div><div class="frow"><div class="field" style="margin:0"><label for="na_n">Full name</label><input id="na_n" autocomplete="off"></div><div class="field" style="margin:0"><label for="na_e">Work email</label><input id="na_e" type="email" autocomplete="off"></div></div>
      <div class="field"><label for="na_t">Job title</label><input id="na_t" placeholder="${isPh ? 'e.g. Pharmacist' : 'e.g. Receptionist'}"></div>
      <p class="small muted" style="margin-top:10px">${ic('mail', 12)} They get an email with a one-time link to set their own password. Access is limited to ${isPh ? 'dispensing for ' : 'scheduling, registration and billing for '}${esc(org.name)}.</p><div id="na_out"></div></div>`);
    let done = false;
    modal({ title: 'Add ' + noun, body, actions: [{ label: 'Close', onClick: () => { if (done) render(); } }, { label: 'Send invitation', kind: 'btn-primary', icon: 'send', onClick: async b => {
      if (done) return false;
      const out = b.querySelector('#na_out'); out.innerHTML = '';
      try { const r = await api('/org/staff', { body: { name: val(b, '#na_n'), email: val(b, '#na_e'), title: val(b, '#na_t') } });
        done = true; b.querySelectorAll('input').forEach(x => x.disabled = true); out.append(inviteBox(r.user.name + ' was added', r.user.email, r.inviteLink, r.emailed));
        S.modal.querySelector('.dlg-foot').lastElementChild.remove(); }
      catch (x) { out.append(h(`<div class="err">${esc(x.message)}</div>`)); }
      return false;
    } }] });
  };
  const title = isPh ? (isOwner ? 'Pharmacists' : 'Your pharmacy') : (isOwner ? 'My practice & staff' : 'Practice');
  const sub = isOwner ? (isPh ? 'Add the pharmacists who work at ' + esc(org.name) + ', and revoke access when they leave.' : 'Add the front-desk staff who work for you, and revoke access when they leave.') : 'Staff at ' + esc(org.name) + '. Only the ' + (isPh ? 'pharmacy manager' : 'practice doctor') + ' can add or remove accounts.';
  return wrap(pageHead(isPh ? 'Pharmacy' : 'Practice', title, sub, isOwner ? [btn('Add ' + (isPh ? 'pharmacist' : 'front-desk staff'), 'btn-primary', add, 'plus')] : []), info, h('<div style="height:16px"></div>'), t);
}
CV.practice = teamPage; AV.practice = teamPage; RV.team = teamPage;

/* ======================= OWNER CONSOLE ======================= */
const statusPillP = s => ({ pending: '<span class="pill warn">Waiting for verification</span>', active: '<span class="pill good">Active</span>', rejected: '<span class="pill crit">Changes requested</span>', suspended: '<span class="pill neutral">Access revoked</span>' }[s] || esc(s));
OV.dashboard = async () => {
  const O = await api('/owner/overview'), c = O.counts, sys = O.system;
  const kpi = (l, n, s, icon, href, tone) => h(`<a class="card kpi${tone ? ' ' + tone : ''}" href="${href}" style="text-decoration:none;color:inherit"><div class="l">${ic(icon, 15)}${esc(l)}</div><div class="n tnum">${n}</div><div class="s">${esc(s)}</div></a>`);
  const k1 = h('<div class="kpis"></div>');
  k1.append(kpi('Waiting for verification', c.pending, c.pending ? 'Doctors and pharmacies to review' : 'All applications reviewed', 'badge', '#/applications', c.pending ? 'attn' : ''),
    kpi('Verified doctors', c.doctors, c.frontDesk + ' front-desk staff', 'users', '#/providers'),
    kpi('Pharmacies', c.pharmacies, c.pharmacists + ' pharmacist accounts', 'pill', '#/providers/pharmacy'),
    kpi('Patients', c.patients, 'Registered on the platform', 'heart', '#/dashboard'));
  const k2 = h('<div class="kpis" style="margin-top:12px"></div>');
  k2.append(kpi('Appointments today', c.apptsToday, c.visits30 + ' visits signed in 30 days', 'cal', '#/dashboard'),
    kpi('Prescriptions, 30 days', c.rxSent30, c.rxDispensed30 + ' dispensed', 'pill', '#/dashboard'),
    kpi('Billed, 30 days', money(c.billed30), 'Across all practices', 'bars', '#/dashboard'),
    kpi('Emails, 30 days', c.emails30, c.emailsFailed30 ? c.emailsFailed30 + ' failed' : sys.email ? 'Delivered by SMTP' : 'Email not set up yet', 'mail', '#/emails', c.emailsFailed30 ? 'attn' : ''));
  const wk = card('Growth, last 8 weeks');
  const lbl = t => new Date(t + 7 * D).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const wb = h('<div class="card-body"><div class="lbl" style="margin-bottom:6px">New patients per week</div></div>');
  wb.append(columnChart(O.weeks.map((w, i) => ({ v: w.patients, label: 'Week to ' + lbl(w.start), short: lbl(w.start), hi: i === O.weeks.length - 1 })), 'New patients per week'));
  wb.append(h('<div class="lbl" style="margin:14px 0 6px">Visits completed per week</div>'));
  wb.append(columnChart(O.weeks.map((w, i) => ({ v: w.visits, label: 'Week to ' + lbl(w.start), short: lbl(w.start), hi: i === O.weeks.length - 1 })), 'Visits per week'));
  wk.append(wb);
  const health = card('System health');
  const ok = (good, label, detail) => `<div class="hrow"><span class="hdot ${good ? 'good' : 'crit'}">${ic(good ? 'check' : 'alert', 13)}</span><div><b>${esc(label)}</b><div class="small muted">${esc(detail)}</div></div></div>`;
  health.append(h(`<div class="card-body">${ok(sys.storage === 'postgres', 'Permanent database', sys.storage === 'postgres' ? 'PostgreSQL. Accounts survive restarts.' : 'Local file. Data is lost when the server restarts. Set DATABASE_URL.')}
    ${ok(sys.encrypted, 'Encryption at rest', sys.encrypted ? 'AES-256-GCM' : 'Set DATA_ENCRYPTION_KEY')}
    ${ok(sys.email, 'Email delivery', sys.email ? 'From ' + sys.emailFrom : 'Not set up. Set SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM.')}
    ${ok(sys.audit.ok, 'Audit trail', sys.audit.ok ? sys.audit.checked + ' entries verified' : 'Integrity check failed')}
    ${ok(sys.requireMfa !== 'off', 'Two-step verification', sys.requireMfa === 'off' ? 'Optional. Set REQUIRE_MFA=staff for a pilot.' : 'Required for ' + sys.requireMfa)}
    ${ok(true, 'Automatic sign-out', 'After ' + sys.idleMinutes + ' minutes without activity')}</div>`));
  const pend = card('Applications to review', h('<div class="list"></div>'), linkAct('Open all', '#/applications'));
  O.pendingList.forEach(p => { const r = h(`<a class="li" href="#/applications"><span class="av"></span><div class="main"><div class="t">${esc(p.kind === 'doctor' ? p.name : p.org.name)} <span class="pill ${p.kind === 'doctor' ? 'accent' : 'info'}">${p.kind === 'doctor' ? 'Doctor' : 'Pharmacy'}</span></div><div class="sub">${esc(p.kind === 'doctor' ? (p.specialty || '') + ' · ' + (p.licenceNumber || '') : (p.org.regNumber || '') + ' · ' + p.name)} · applied ${rel(p.createdAt)} · ${p.documents.length} document${p.documents.length === 1 ? '' : 's'}</div></div>${ic('chev', 16)}</a>`);
    r.querySelector('.av').replaceWith(avatarEl(p)); pend.querySelector('.list').append(r); });
  if (!O.pendingList.length) pend.querySelector('.list').append(emptyState('Nothing waiting', 'New doctor and pharmacy applications appear here, and you get an email for each one.'));
  const prac = card('Practices', h(`<div class="table-wrap"><table class="t"><thead><tr><th>Practice</th><th class="num">Patients</th><th class="num">Visits, 30 days</th><th class="num">Billed, 30 days</th></tr></thead><tbody>${O.byPractice.map(p => `<tr><td><b>${esc(p.name)}</b></td><td class="num">${p.patients}</td><td class="num">${p.visits30}</td><td class="num">${money(p.billed30)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No approved practices yet</td></tr>'}</tbody></table></div>`));
  const ph = card('Pharmacies', h(`<div class="table-wrap"><table class="t"><thead><tr><th>Pharmacy</th><th class="num">Staff</th><th class="num">Dispensed, 30 days</th></tr></thead><tbody>${O.byPharmacy.map(p => `<tr><td><b>${esc(p.name)}</b></td><td class="num">${p.staff}</td><td class="num">${p.dispensed30}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No approved pharmacies yet</td></tr>'}</tbody></table></div>`));
  const g = h('<div class="grid g-main" style="margin-top:16px"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(pend, wk, prac); g.children[1].append(health, ph);
  return wrap(pageHead(longDate(Date.now()), greeting() + ', ' + S.user.name.split(' ')[0], 'Everything happening across Telecare Grenada. Patient records stay with each patient\'s care team.'), k1, k2, g);
};

function providerCard(p, { review } = {}) {
  const isDoc = p.kind === 'doctor';
  const c = h(`<div class="card appcard"><div class="card-pad"><div class="row" style="gap:14px;flex-wrap:wrap;align-items:flex-start"><span class="av"></span><div style="flex:1;min-width:220px">
    <h3>${esc(isDoc ? p.name : p.org.name)} <span class="pill ${isDoc ? 'accent' : 'info'}">${isDoc ? 'Doctor' : 'Pharmacy'}</span> ${statusPillP(p.status)}</h3>
    <div class="facts small" style="margin-top:6px">${isDoc ? `<span>${esc(p.specialty || 'General Practice')}, ${esc(p.credentials || 'MD')}</span><span>Practice <b>${esc(p.org.name)}</b></span><span>Council no. <b>${esc(p.licenceNumber || '-')}</b></span>`
      : `<span>Manager <b>${esc(p.name)}</b></span><span>Registration <b>${esc(p.org.regNumber || '-')}</b></span>${p.org.address ? `<span>${esc(p.org.address)}</span>` : ''}`}
      <span>${esc(p.email)}</span><span>Applied ${fmtDate(p.createdAt)}</span>${p.status === 'active' ? `<span>${p.staff} staff${isDoc ? ' · ' + p.patients + ' patients' : ''}</span>` : ''}</div>
    ${p.org.reviewNote ? `<div class="callout ${p.status === 'suspended' ? 'warn' : 'crit'} small" style="margin-top:10px">${ic('alert', 15)}<div>${esc(p.org.reviewNote)}</div></div>` : ''}</div><div class="wrapflex acts"></div></div>
    <div class="docs list" style="margin-top:12px"></div></div></div>`);
  c.querySelector('.av').replaceWith(avatarEl(p, 'lg'));
  const dl = c.querySelector('.docs');
  p.documents.forEach(d => dl.append(docRow(d)));
  if (!p.documents.length) dl.append(h(`<div class="small muted">${ic('alert', 13)} No certificate uploaded (optional during the beta).</div>`));
  const acts = c.querySelector('.acts');
  const decide = async (action, title, text, label, kind, needReason) => {
    const body = h(`<div><p class="muted">${text}</p>${action === 'approve' && p.documents.length ? `<label class="check" style="margin-top:12px"><input type="checkbox" id="dc_chk"> I checked ${isDoc ? 'this certificate and registration number with the Grenada Medical and Dental Council' : 'this registration with the Grenada Pharmacy Council'}.</label>` : ''}
      ${needReason ? `<div class="field"><label for="dc_r">${action === 'reject' ? 'What the applicant needs to fix' : 'Reason'}</label><textarea id="dc_r" rows="3" placeholder="${action === 'reject' ? 'e.g. The certificate has expired. Please upload your current annual practising certificate.' : 'e.g. Registration lapsed on 1 November'}"></textarea></div>` : ''}
      <p class="small faint" style="margin-top:10px">${ic('mail', 12)} ${esc(p.name)} is notified in the app and by email. This decision is recorded in the audit log.</p><div id="dc_err"></div></div>`);
    modal({ title, body, actions: [{ label: 'Cancel' }, { label, kind, onClick: async b => {
      const err = b.querySelector('#dc_err'); err.innerHTML = '';
      if (action === 'approve' && b.querySelector('#dc_chk') && !b.querySelector('#dc_chk').checked) { err.append(h('<div class="err">Confirm that you verified the registration.</div>')); return false; }
      try { await api('/owner/providers/' + p.id + '/decision', { body: { action, reason: needReason ? val(b, '#dc_r') : '' } }); toast({ approve: 'Approved. Access granted and the applicant was emailed.', reject: 'Sent back to the applicant with your note.', suspend: 'Access revoked. Their staff were signed out.', reinstate: 'Access restored.' }[action]); refreshSummary(); render(); }
      catch (x) { err.append(h(`<div class="err">${esc(x.message)}</div>`)); return false; }
    } }] });
  };
  const who = isDoc ? p.name : p.org.name;
  if (p.status === 'pending' || p.status === 'rejected') {
    acts.append(btn('Approve', 'btn-primary btn-sm', () => decide('approve', 'Approve ' + who + '?', isDoc ? 'They can see patients, prescribe, set fees and invite front-desk staff.' : 'They start receiving e-prescriptions and can invite their pharmacists.', 'Approve and grant access', 'btn-primary'), 'check'));
    if (p.status === 'pending') acts.append(btn('Request changes', 'btn-ghost btn-sm', () => decide('reject', 'Send back to ' + who, 'The applicant can upload new documents and resubmit.', 'Send back', 'btn-danger', true), 'x'));
  } else if (p.status === 'active') acts.append(btn('Revoke access', 'btn-danger-ghost btn-sm', () => decide('suspend', 'Revoke access for ' + who + '?', (isDoc ? 'The doctor and their front desk are signed out and cannot sign in. Their patients\' records are kept, and patients can still sign in.' : 'The pharmacy and its pharmacists are signed out and stop receiving prescriptions.'), 'Revoke access', 'btn-danger', true)));
  else if (p.status === 'suspended') acts.append(btn('Restore access', 'btn-primary btn-sm', () => decide('reinstate', 'Restore access for ' + who + '?', 'They and their staff can sign in again.', 'Restore access', 'btn-primary'), 'check'));
  return c;
}
OV.applications = async () => {
  const { providers } = await api('/owner/providers');
  const pending = providers.filter(p => p.status === 'pending'), back = providers.filter(p => p.status === 'rejected');
  const w = wrap(pageHead('Verification', 'Applications', 'Check each certificate with the Grenada Medical and Dental Council or the Pharmacy Council before granting access. Applicants wait in a holding screen until you decide.'));
  w.append(h(`<h2 class="sect">Waiting for you (${pending.length})</h2>`));
  pending.forEach(p => w.append(providerCard(p, { review: true })));
  if (!pending.length) w.append(card(null, emptyState('No applications waiting', 'You get an email and a notification when a doctor or pharmacy applies.')));
  if (back.length) { w.append(h(`<h2 class="sect">Sent back to the applicant (${back.length})</h2>`)); back.forEach(p => w.append(providerCard(p))); }
  return w;
};
OV.providers = async kind => {
  kind = kind === 'pharmacy' ? 'pharmacy' : 'doctor';
  const { providers } = await api('/owner/providers');
  const list = providers.filter(p => p.kind === kind && (p.status === 'active' || p.status === 'suspended'));
  const tabs = h(`<div class="tabs">${[['doctor', 'Doctors'], ['pharmacy', 'Pharmacies']].map(([k, l]) => `<button class="${k === kind ? 'on' : ''}" data-k="${k}">${l} (${providers.filter(p => p.kind === k && (p.status === 'active' || p.status === 'suspended')).length})</button>`).join('')}</div>`);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => go('providers/' + b.dataset.k));
  const w = wrap(pageHead('Access control', 'Doctors & pharmacies', 'Grant and revoke access for verified providers. Doctors and pharmacy managers control their own staff.'), tabs);
  list.forEach(p => w.append(providerCard(p)));
  if (!list.length) w.append(card(null, emptyState('None yet', 'Approved ' + (kind === 'doctor' ? 'doctors' : 'pharmacies') + ' appear here.')));
  return w;
};
OV.emails = async () => {
  const { emails, configured, from } = await api('/owner/outbox');
  const banner = configured ? h(`<div class="callout good" style="margin-bottom:16px">${ic('mail', 18)}<div><b>Email is on.</b> Sending from ${esc(from)}. Emails never include health details; they ask people to sign in.</div></div>`)
    : h(`<div class="callout warn" style="margin-bottom:16px">${ic('mail', 18)}<div><b>Email is not set up yet</b>, so messages are recorded here but not delivered. Add <code>BREVO_API_KEY</code> and <code>MAIL_FROM</code> in Render (recommended on Render's free plan, which blocks SMTP), or the <code>SMTP_</code> settings on a paid plan, then redeploy. Sign-in links are hidden in this log.</div></div>`);
  const st = s => ({ sent: '<span class="pill good">Sent</span>', not_configured: '<span class="pill neutral">Not sent</span>', failed: '<span class="pill crit">Failed</span>' }[s] || esc(s));
  const t = h(`<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Status</th></tr></thead><tbody>${emails.map(e => `<tr><td class="tnum small">${fmtDT(e.at)}</td><td><b>${esc(e.toName)}</b><div class="small faint">${esc(e.to)}</div></td><td>${esc(e.subject)}<div class="small faint">${esc(e.preview || '').slice(0, 140)}</div></td><td>${st(e.status)}${e.error ? `<div class="small faint">${esc(e.error)}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No emails yet</td></tr>'}</tbody></table></div></div>`);
  return wrap(pageHead('Oversight', 'Email log', 'Every email the platform sends: bookings, messages, results, prescriptions, approvals and security alerts.'), banner, t);
};
OV.users = async () => {
  const { users, total } = await api('/owner/users');
  const search = h(`<input type="search" placeholder="Search by name or email" aria-label="Search users" style="max-width:320px">`);
  const t = h(`<div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Joined</th><th></th></tr></thead><tbody></tbody></table></div></div>`);
  const tb = t.querySelector('tbody');
  const st = u => u.status === 'active' ? (u.locked ? '<span class="pill warn">Locked</span>' : '<span class="pill good">Active</span>') : u.status === 'pending' ? '<span class="pill warn">Waiting</span>' : `<span class="pill neutral">${esc(u.status)}</span>`;
  const draw = q => {
    tb.innerHTML = '';
    users.filter(u => !q || (u.name + ' ' + u.email).toLowerCase().includes(q.toLowerCase())).forEach(u => {
      const r = h(`<tr><td><div class="row"><span class="av"></span><div style="min-width:0"><b>${esc(u.name)}</b><div class="small faint">${esc(u.email)}</div></div></div></td><td>${esc(u.roleLabel)}${u.org ? `<div class="small faint">${esc(u.org)}</div>` : ''}</td><td>${st(u)}</td><td class="small">${u.createdAt ? fmtDate(u.createdAt) : '-'}</td><td class="num"></td></tr>`);
      r.querySelector('.av').replaceWith(avatarEl(u));
      r.lastElementChild.append(btn('Reset password', 'btn-ghost btn-sm', async () => {
        if (!await confirmDialog('Create a reset link for ' + u.name + '?', 'They are signed out everywhere and get a one-time link to choose a new password. The link expires in 24 hours. Their old password keeps working until they use it.', 'Create link')) return;
        const x = await api('/owner/users/' + u.id + '/reset', { method: 'POST' });
        const box = h(`<div><p class="muted" style="margin-bottom:10px">${x.emailed ? 'The link was emailed to <b>' + esc(u.email) + '</b>. You can also send it yourself:' : 'Email could not be delivered, so send this link to <b>' + esc(u.name) + '</b> yourself, for example on WhatsApp. It works once and expires in 24 hours.'}</p><div class="linkrow"><input readonly value="${esc(x.link)}" aria-label="Reset link"></div></div>`);
        box.querySelector('.linkrow').append(btn('Copy link', 'btn-ghost btn-sm', async () => { try { await navigator.clipboard.writeText(x.link); toast('Link copied'); } catch { box.querySelector('input').select(); toast('Press Ctrl+C (or Cmd+C) to copy'); } }, 'doc'));
        modal({ title: 'Password reset link', body: box, actions: [{ label: 'Done', kind: 'btn-primary' }] });
      }, 'shield'));
      tb.append(r);
    });
    if (!tb.children.length) tb.append(h('<tr><td colspan="5" class="muted">No accounts match that search.</td></tr>'));
  };
  search.oninput = () => draw(search.value.trim()); draw('');
  return wrap(pageHead('Accounts', 'All users', total + ' accounts. Reset a password when someone is locked out or their reset email did not arrive. You see names and roles only, never health records.', [search]), t);
};
OV.activity = () => CV.activity();
OV.security = securityPage;

/* keep doctor fees and lists fresh for patients (a doctor can change fees at any time) */
['home', 'book'].forEach(k => { const f = PV[k]; PV[k] = async p => { try { S.meta = await api('/meta', { bg: true }); } catch {} return f(p); }; });

/* shared routes for every role */
[PV, CV, AV, RV, OV].forEach(V => { V.notifications = notificationsPage; });
CV.profile = staffProfilePage; AV.profile = staffProfilePage; RV.profile = staffProfilePage; OV.profile = staffProfilePage;

/* ======================= camera and connection check ======================= */
async function runCameraCheck(out, preview, { withRelay } = {}) {
  const lines = [], row = (ok, label, detail) => { lines.push((ok === true ? 'OK   ' : ok === false ? 'FAIL ' : 'INFO ') + label + (detail ? ': ' + detail : ''));
    out.append(h(`<div class="hrow"><span class="hdot ${ok === false ? 'crit' : 'good'}">${ic(ok === false ? 'alert' : 'check', 13)}</span><div><b>${esc(label)}</b>${detail ? `<div class="small muted">${esc(detail)}</div>` : ''}</div></div>`)); };
  const ua = navigator.userAgent;
  const inApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)|GSA\//.test(ua);
  row(!inApp, 'Browser', inApp ? 'This looks like an in-app browser (for example inside WhatsApp or Facebook). Open the link in Chrome or Safari instead.' : (ua.match(/(Edg|Chrome|CriOS|Firefox|FxiOS|Version)\/[\d.]+/) || ['Unknown'])[0] + (/(iPhone|iPad)/.test(ua) ? ' on iOS' : /Android/.test(ua) ? ' on Android' : ''));
  row(window.isSecureContext, 'Secure connection', window.isSecureContext ? 'HTTPS' : 'Not secure: cameras only work on https');
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) { row(false, 'Camera support', 'This browser cannot use the camera. Update it, or use Chrome, Safari or Edge.'); return lines; }
  try { const p = navigator.permissions && await navigator.permissions.query({ name: 'camera' }); if (p) row(p.state !== 'denied', 'Camera permission', p.state === 'denied' ? 'Blocked. Allow the camera for this site in your browser settings, then reload.' : p.state); } catch {}
  let stream = null;
  try {
    stream = await md.getUserMedia({ video: { facingMode: 'user' }, audio: true });
    const v = stream.getVideoTracks()[0], a = stream.getAudioTracks()[0], st = v ? v.getSettings() : {};
    row(!!v, 'Camera', v ? (v.label || 'Camera') + ', ' + (st.width || '?') + 'x' + (st.height || '?') + ', ' + v.readyState : 'No video track');
    row(!!a, 'Microphone', a ? (a.label || 'Microphone') : 'No audio track');
    preview.srcObject = stream; preview.muted = true; preview.hidden = false;
    try { await preview.play(); } catch (e) { row(false, 'Video playback', e.name + ': ' + e.message); }
    if (typeof paintToCanvas === 'function') paintToCanvas(preview);
    await new Promise(r => setTimeout(r, 1500));
    row(preview.videoWidth > 0, 'Picture on screen', preview.videoWidth > 0 ? preview.videoWidth + 'x' + preview.videoHeight : 'The camera started but no picture appeared');
  } catch (e) { row(false, 'Camera', e.name + ': ' + mediaError(e)); }
  try { const ds = await md.enumerateDevices(); row(null, 'Devices', ds.filter(d => d.kind === 'videoinput').length + ' camera(s), ' + ds.filter(d => d.kind === 'audioinput').length + ' microphone(s)'); } catch {}
  if (withRelay) {
    let ice = [{ urls: 'stun:stun.l.google.com:19302' }];
    try { ice = (await api('/meta', { bg: true })).iceServers || ice; } catch {}
    const found = { host: 0, srflx: 0, relay: 0 };
    try {
      const pc = new RTCPeerConnection({ iceServers: ice }); pc.createDataChannel('t');
      pc.onicecandidate = e => { const c = e.candidate && e.candidate.candidate; const m = c && c.match(/ typ (\w+)/); if (m && found[m[1]] != null) found[m[1]]++; };
      await pc.setLocalDescription(await pc.createOffer());
      await new Promise(r => setTimeout(r, 7000)); pc.close();
      row(found.srflx + found.relay > 0, 'Internet route for video', found.srflx ? 'Direct route found' : 'No direct route');
      row(found.relay > 0, 'Video relay', found.relay ? 'Reachable, so calls can connect even on strict networks' : 'Not reachable from this network. Calls may fail; try another Wi-Fi or mobile data.');
    } catch (e) { row(false, 'Network test', e.message); }
    row(!!(S.ws && S.ws.readyState === 1), 'Live connection to Telecare', S.ws && S.ws.readyState === 1 ? 'Connected' : 'Not connected. Reload the page.');
  }
  if (stream) setTimeout(() => stream.getTracks().forEach(t => t.stop()), 15000);
  lines.push('Device: ' + ua);
  return lines;
}
function cameraCheckBody(withRelay) {
  const body = h(`<div><p class="muted" style="margin-bottom:12px">This checks your camera, microphone and connection on this device. When your browser asks, tap <b>Allow</b>.</p>
    <video id="ccPrev" autoplay playsinline muted hidden style="width:100%;max-height:240px;border-radius:12px;background:#06201d;object-fit:cover;margin-bottom:10px"></video>
    <div id="ccOut"></div><div id="ccRep" style="margin-top:12px"></div></div>`);
  const out = body.querySelector('#ccOut');
  out.append(h('<div class="loading" id="ccWait">Checking… this takes about 10 seconds</div>'));
  runCameraCheck(out, body.querySelector('#ccPrev'), { withRelay }).then(lines => {
    const w = body.querySelector('#ccWait'); if (w) w.remove();
    const report = 'Telecare camera check ' + new Date().toISOString() + '\n' + lines.join('\n');
    const rep = body.querySelector('#ccRep');
    rep.append(h(`<p class="small muted" style="margin-bottom:6px">If something failed, copy this report and send it to the Telecare team.</p>`));
    rep.append(btn('Copy report', 'btn-ghost btn-sm', async () => { try { await navigator.clipboard.writeText(report); toast('Report copied'); } catch { const t = h(`<textarea rows="6" style="width:100%;font-size:12px">${esc(report)}</textarea>`); rep.append(t); t.select(); } }, 'doc'));
  });
  return body;
}
function openCameraCheck(withRelay) { modal({ title: 'Camera and connection check', body: cameraCheckBody(withRelay), wide: true, actions: [{ label: 'Done', kind: 'btn-primary' }] }); }

/* in-call report: what this device sees of the live call */
async function callReport() {
  const c = S.call, L = [];
  const sv = $('#selfVid'), rv = $('#remoteVid');
  L.push('Telecare call report ' + new Date().toISOString());
  if (!c) { L.push('No call in progress on this page'); return L; }
  if (c.lk) {
    const r = c.room, me = r && r.localParticipant;
    const pubs = me ? [...me.trackPublications.values()] : [];
    L.push('Video provider: LiveKit');
    L.push('Signed in as: ' + S.user.name + ' (' + ({ clinician: 'doctor', patient: 'patient' }[S.user.role] || S.user.role) + '), appointment ' + c.id.slice(-6));
    L.push('Joined the call: ' + (c.state === 'connected' ? 'yes' : c.state));
    L.push('Other person in the call: ' + (c.others ? 'yes' : 'NO, they have not joined yet'));
    L.push('My camera: ' + (c.mediaError ? c.mediaError : c.local ? c.local.getVideoTracks().map(t => t.readyState + (t.enabled ? '' : ', turned off') + (t.muted ? ', paused by the device' : '')).join(' ') || 'no camera (sound only)' : 'not started'));
    L.push('Sending: ' + (pubs.map(p => p.kind).join(' and ') || 'nothing'));
    L.push('Receiving: ' + (c.remote ? c.remote.getTracks().map(t => t.kind + (t.muted ? ' (no data yet)' : '')).join(' and ') : 'nothing'));
    const rv = document.getElementById('remoteVid');
    L.push('Other person on my screen: ' + (rv ? (rv.hidden ? 'hidden' : rv.videoWidth ? rv.videoWidth + 'x' + rv.videoHeight + (rv.paused ? ', PAUSED' : ', playing') : 'no picture yet' + (rv.paused ? ', paused' : '')) : 'n/a'));
    L.push('Safari drawing mode: ' + (typeof PAINT_MODE !== 'undefined' && PAINT_MODE ? 'on' : 'off'));
    L.push('This tab visible: ' + (document.visibilityState === 'visible' ? 'yes' : 'NO (browsers pause video in background tabs)'));
    try { L.push('Connection: ' + (r && r.engine && r.engine.pcManager ? (r.engine.pcManager.subscriber && r.engine.pcManager.subscriber.getConnectionState ? r.engine.pcManager.subscriber.getConnectionState() : 'up') : 'n/a')); } catch {}
    L.push('Device: ' + navigator.userAgent);
    return L;
  }
  if (c.daily) {
    L.push('Video provider: Daily');
    L.push('Signed in as: ' + S.user.name + ' (' + ({ clinician: 'doctor', patient: 'patient' }[S.user.role] || S.user.role) + '), appointment ' + c.id.slice(-6));
    L.push('Video window: ' + (c.frame ? 'open' : 'not opened'));
    L.push('Other person on this visit page: ' + (c.others ? 'yes' : 'no'));
    L.push('Tip: use the camera, microphone and settings buttons inside the video window. If the camera is blocked, allow it in the browser settings and tap Restart.');
    L.push('Device: ' + navigator.userAgent);
    return L;
  }
  const lt = c.local ? c.local.getTracks() : [];
  L.push('My camera: ' + (lt.find(t => t.kind === 'video') ? (t => t.label + ' ' + t.readyState + (t.enabled ? '' : ' (turned off)') + (t.muted ? ' (PAUSED BY THE BROWSER: another tab or app is using the camera)' : ''))(lt.find(t => t.kind === 'video')) : 'NOT STARTED'));
  L.push('My microphone: ' + (lt.find(t => t.kind === 'audio') ? lt.find(t => t.kind === 'audio').readyState : 'NOT STARTED'));
  L.push('My picture on screen: ' + (sv ? sv.videoWidth + 'x' + sv.videoHeight + (sv.paused ? ' (paused)' : '') : 'no element'));
  L.push('Live connection to Telecare: ' + (S.ws ? ['connecting', 'open', 'closing', 'closed'][S.ws.readyState] : 'none'));
  L.push('Signed in as: ' + S.user.name + ' (' + ({ clinician: 'doctor', patient: 'patient' }[S.user.role] || S.user.role) + '), appointment ' + c.id.slice(-6));
  L.push('Joined the call: ' + (c.denied ? 'NO, ' + c.denied : c.joined ? 'yes' : 'not confirmed'));
  L.push('Other person in the call: ' + (c.others ? 'yes' : 'NO, they have not joined this appointment\'s call'));
  const pc = c.pc;
  if (pc) {
    L.push('Call: signalling ' + pc.signalingState + ', connection ' + pc.connectionState + ', network ' + pc.iceConnectionState);
    try {
      const stats = await pc.getStats(); let pair = null; const byId = {};
      stats.forEach(r => { byId[r.id] = r; if (r.type === 'candidate-pair' && (r.nominated || r.selected) && r.state === 'succeeded') pair = r; });
      if (pair) { const lc = byId[pair.localCandidateId] || {}, rc = byId[pair.remoteCandidateId] || {}; L.push('Route: me ' + (lc.candidateType || '?') + ' ' + (lc.protocol || '') + ', them ' + (rc.candidateType || '?') + ' (relay means the relay server is carrying the video)'); }
      else L.push('Route: none found yet');
      let outV = null; stats.forEach(r => { if (r.type === 'outbound-rtp' && r.kind === 'video') outV = r; });
      L.push('Video sent: ' + (outV ? (outV.framesEncoded || outV.framesSent || 0) + ' frames, ' + Math.round((outV.bytesSent || 0) / 1024) + ' KB' : 'none'));
      let inV = null; stats.forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'video') inV = r; });
      L.push('Video received: ' + (inV ? (inV.framesDecoded || 0) + ' frames, ' + Math.round((inV.bytesReceived || 0) / 1024) + ' KB' : 'none'));
    } catch {}
  } else L.push('Call: not set up');
  L.push('Their picture on screen: ' + (rv && !rv.hidden ? rv.videoWidth + 'x' + rv.videoHeight + (rv.paused ? ' (paused)' : '') : 'not received'));
  L.push('Relay configured: ' + (((S.meta && S.meta.iceServers) || []).some(s => [].concat(s.urls).some(u => /^turns?:/.test(u))) ? 'yes' : 'no'));
  L.push('Device: ' + navigator.userAgent);
  return L;
}
async function openCallReport() {
  const L = await callReport(), report = L.join('\n');
  const body = h(`<div><p class="muted" style="margin-bottom:10px">What this device sees of the call right now. Copy it and send it to the Telecare team if video is not working.</p><pre style="white-space:pre-wrap;font-size:12px;background:var(--surface-2);padding:12px;border-radius:10px;max-height:320px;overflow:auto">${esc(report)}</pre><div id="crAct" class="wrapflex" style="margin-top:10px"></div></div>`);
  body.querySelector('#crAct').append(btn('Copy report', 'btn-ghost btn-sm', async () => { try { await navigator.clipboard.writeText(report); toast('Report copied'); } catch { toast('Select the text above and copy it', true); } }, 'doc'),
    btn('Restart my camera', 'btn-ghost btn-sm', () => { closeModal(); const a = S.call && S.call.id; if (a) { cleanupCall(); render(); } }, 'video'));
  modal({ title: 'Video help', body, wide: true, actions: [{ label: 'Close', kind: 'btn-primary' }] });
}
/* the full check is also a page for signed-in users */
[PV, CV, AV, RV, OV].forEach(V => { V['camera-check'] = async () => { const w = wrap(pageHead('Help', 'Camera and connection check', 'Run this on the device you use for video visits.')); const c = card(null); c.append(h('<div class="card-body"></div>')); c.querySelector('.card-body').append(cameraCheckBody(true)); w.append(c); return w; }; });

/* ======================= LINKING WITH OTHER EHR SYSTEMS (HL7 FHIR R4) ======================= */
IC.link = '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>';
IC.download = '<path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/>';
async function downloadFile(url, fallbackName) {
  const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
  if (!r.ok) { let m = 'Could not download'; try { m = (await r.json()).error || m; } catch {} return toast(m, true); }
  const name = ((r.headers.get('content-disposition') || '').match(/filename="([^"]+)"/) || [])[1] || fallbackName;
  const blob = await r.blob(), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const KIND_LABEL = { condition: 'Conditions', allergy: 'Allergies', med: 'Medicines', immunization: 'Immunizations', vital: 'Vital signs', lab: 'Results (arrive as "to review")' };

/* doctor: bring records from another system into this chart */
async function openFhirImport(p) {
  let sources = [];
  try { sources = (await api('/fhir/sources')).systems; } catch {}
  const body = h(`<div>
    <p class="muted" style="margin-bottom:12px">Bring in records from another hospital, clinic or EHR that uses the international FHIR standard. You will see everything first and choose what to add to ${esc(p.name)}'s chart.</p>
    <div class="seg" role="tablist" style="margin-bottom:14px"><button type="button" class="on" data-m="file">From a FHIR file</button><button type="button" data-m="sys" ${sources.length ? '' : 'disabled title="The platform owner has not connected any systems for importing yet"'}>From a connected system</button></div>
    <div data-p="file"><div class="field"><label for="fx_file">FHIR file (.json)</label><input id="fx_file" type="file" accept=".json,application/json,application/fhir+json"></div>
      <div class="field"><label for="fx_src">Where it came from</label><input id="fx_src" type="text" placeholder="For example: Grenada General Hospital" maxlength="120"></div>
      <p class="small faint">Most EHRs (Epic MyChart, athenahealth, Cerner, OpenMRS) can export a patient's record as a FHIR file. Patients can also download one from their own portal.</p></div>
    <div data-p="sys" hidden><div class="field"><label for="fx_sys">System</label><select id="fx_sys">${sources.map(s => `<option value="${esc(s.id)}">${esc(s.name)}${s.organization ? ' (' + esc(s.organization) + ')' : ''}</option>`).join('')}</select></div>
      <div class="field"><label for="fx_rid">Patient's ID in that system</label><input id="fx_rid" type="text" maxlength="120" placeholder="Their FHIR patient ID"></div></div>
  </div>`);
  let mode = 'file';
  body.querySelectorAll('.seg button').forEach(b => b.onclick = () => { if (b.disabled) return; mode = b.dataset.m; body.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b)); body.querySelectorAll('[data-p]').forEach(x => x.hidden = x.dataset.p !== mode); });
  modal({ title: 'Import records', body, wide: true, actions: [{ label: 'Cancel' }, { label: 'Load records', kind: 'btn-primary', icon: 'upload', onClick: async el => {
    let payload;
    if (mode === 'file') {
      const f = $('#fx_file', el).files[0]; if (!f) { toast('Choose a FHIR file', true); return false; }
      if (f.size > 6 * 1024 * 1024) { toast('That file is over 6 MB. Ask for a smaller export (for example the last 5 years).', true); return false; }
      let json; try { json = JSON.parse(await f.text()); } catch { toast('That file is not FHIR JSON', true); return false; }
      payload = { bundle: json, sourceName: val(el, '#fx_src') || f.name.replace(/\.json$/i, '') };
    } else payload = { systemId: $('#fx_sys', el).value, remoteId: val(el, '#fx_rid') };
    let pv; try { pv = await api('/patients/' + p.id + '/fhir/preview', { body: payload }); } catch (e) { toast(e.message, true); return false; }
    setTimeout(() => showFhirPreview(p, pv), 0);
  } }] });
}
function showFhirPreview(p, pv) {
  const body = h('<div></div>');
  if (pv.mismatch && pv.person) body.append(h(`<div class="callout warn" style="margin-bottom:12px">${ic('alert', 18)}<div><b>Check this is the right person.</b> The records are for <b>${esc(pv.person.name || 'someone')}</b>${pv.person.dob ? ', born ' + esc(fmtDate(pv.person.dob)) : ''}. This chart is ${esc(p.name)}${p.dob ? ', born ' + esc(fmtDate(p.dob)) : ''}.</div></div>`));
  const skipped = Object.entries(pv.skipped || {});
  body.append(h(`<p class="muted" style="margin-bottom:10px">From <b>${esc(pv.source)}</b>. Items already in the chart are unticked.${skipped.length ? ' Left out: ' + skipped.map(([k, n]) => n + ' ' + k.toLowerCase()).join(', ') + '.' : ''}</p>`));
  if (!pv.items.length) body.append(emptyState('Nothing to import', 'The records had nothing Telecare can add (active conditions, allergies, current medicines, immunizations, vital signs or results).'));
  const groups = {};
  pv.items.forEach(i => (groups[i.kind] = groups[i.kind] || []).push(i));
  Object.keys(KIND_LABEL).filter(k => groups[k]).forEach(k => {
    const sec = h(`<div class="sec" style="margin-bottom:12px"><h4>${esc(KIND_LABEL[k])}</h4><div class="list"></div></div>`);
    groups[k].forEach(i => sec.querySelector('.list').append(h(`<label class="li" style="cursor:pointer;align-items:flex-start"><input type="checkbox" data-i="${esc(i.id)}" ${i.duplicate ? '' : 'checked'} style="margin-top:3px"><div class="main"><div class="t">${esc(i.label)}${i.duplicate ? ' <span class="pill neutral">Already in chart</span>' : ''}</div><div class="s">${esc(i.detail)}${i.when && i.kind !== 'immunization' ? ' · ' + esc(i.when) : ''}</div></div></label>`)));
    body.append(sec);
  });
  modal({ title: 'Review before adding', body, wide: true, actions: [{ label: 'Cancel' }, ...(pv.items.length ? [{ label: 'Add to chart', kind: 'btn-primary', icon: 'check', onClick: async el => {
    const items = [...el.querySelectorAll('input[data-i]:checked')].map(x => x.dataset.i);
    if (!items.length) { toast('Tick at least one item', true); return false; }
    try { const r = await api('/patients/' + p.id + '/fhir/import', { body: { previewId: pv.previewId, items } }); toast('Added ' + r.summary); render(); } catch (e) { toast(e.message, true); return false; }
  } }] : [])] });
}

/* owner: systems allowed to read Telecare records, and systems doctors can import from */
OV.connections = async () => {
  const { systems, fhirBase, tokenUrl } = await api('/owner/systems');
  const intro = card('How linking works', h(`<div class="card-body"><p class="muted">Telecare speaks <b>HL7 FHIR R4</b>, the standard used by Epic, Oracle Health (Cerner), athenahealth, OpenMRS and national health records.</p>
    <ul class="small" style="margin:10px 0 0 18px;line-height:1.7"><li><b>Sending records out:</b> a connected system reads Telecare records with its client ID and secret. It only sees patients who switched on sharing with it in Privacy & security. It can never change anything, and every read is logged and shown to the patient.</li>
    <li><b>Bringing records in:</b> add the other system's FHIR address and access token, and doctors can pull a patient's records into the chart. Doctors can also import a FHIR file.</li></ul>
    <div class="kv" style="margin-top:12px"><span>FHIR address</span><b class="mono small">${esc(fhirBase)}</b></div><div class="kv"><span>Token address</span><b class="mono small">${esc(tokenUrl)}</b></div></div>`));
  const list = card('Connected systems', null, btn('Connect a system', 'btn-primary btn-sm', () => systemDialog(), 'plus'));
  if (!systems.length) list.append(h('<div class="card-body"></div>')), list.lastElementChild.append(emptyState('No systems connected yet', 'Connect a hospital, clinic, lab or national record system to share and import records.'));
  else {
    const tw = h(`<div class="table-wrap"><table class="t"><thead><tr><th>System</th><th>Status</th><th>Patients sharing</th><th>Importing</th><th>Last used</th><th></th></tr></thead><tbody></tbody></table></div>`);
    systems.forEach(s => {
      const r = h(`<tr><td><b>${esc(s.name)}</b><div class="small faint">${esc(s.organization || '')}</div><div class="small faint mono">${esc(s.clientId)}</div></td>
        <td>${s.status === 'active' ? '<span class="pill good">Connected</span>' : '<span class="pill neutral">Disconnected</span>'}</td><td class="tnum">${s.sharingPatients}</td>
        <td>${s.importUrl ? '<span class="pill info">On</span>' : '<span class="faint">Off</span>'}</td><td class="small">${s.lastUsedAt ? fmtDT(s.lastUsedAt) : '<span class="faint">Never</span>'}</td><td class="num"><div class="wrapflex" style="justify-content:flex-end"></div></td></tr>`);
      const a = r.querySelector('.wrapflex');
      a.append(btn('Edit', 'btn-ghost btn-sm', () => systemDialog(s)), btn('Access log', 'btn-ghost btn-sm', () => systemLog(s), 'clock'),
        btn('New secret', 'btn-ghost btn-sm', async () => { if (!await confirmDialog('Issue a new secret for ' + s.name + '?', 'The old secret stops working at once. Give the new one to the system\'s administrator.', 'Issue new secret')) return; const x = await api('/owner/systems/' + s.id + '/secret', { method: 'POST' }); showSecret(s, x.clientSecret, fhirBase, tokenUrl); }),
        s.status === 'active' ? btn('Disconnect', 'btn-ghost btn-sm', async () => { if (!await confirmDialog('Disconnect ' + s.name + '?', 'It can no longer read any Telecare record and doctors cannot import from it. Patients\' sharing choices are kept in case you reconnect.', 'Disconnect', 'btn-danger')) return; await api('/owner/systems/' + s.id, { method: 'PATCH', body: { status: 'revoked' } }); toast('Disconnected'); render(); })
          : btn('Reconnect', 'btn-ghost btn-sm', async () => { await api('/owner/systems/' + s.id, { method: 'PATCH', body: { status: 'active' } }); toast('Reconnected'); render(); }));
      tw.querySelector('tbody').append(r);
    });
    list.append(tw);
  }
  intro.style.marginTop = '16px';
  return wrap(pageHead('Interoperability', 'Connected systems', 'Link Telecare with other EHR systems using HL7 FHIR R4. Patients decide who can read their records.'), list, intro);
};
function showSecret(s, secret, fhirBase, tokenUrl) {
  const b = h(`<div><div class="callout warn" style="margin-bottom:12px">${ic('shield', 18)}<div>Copy the secret now. It is shown only once. Send it to ${esc(s.name)}'s administrator through a secure channel, never by plain email.</div></div>
    <div class="kv"><span>Client ID</span><b class="mono">${esc(s.clientId)}</b></div><div class="kv"><span>Client secret</span><b class="mono" style="word-break:break-all">${esc(secret)}</b></div>
    <div class="kv"><span>FHIR address</span><b class="mono small">${esc(fhirBase)}</b></div><div class="kv"><span>Token address</span><b class="mono small">${esc(tokenUrl)}</b></div>
    <p class="small faint" style="margin-top:10px">They request a token with the OAuth 2.0 client credentials grant, then call the FHIR address with it. Details are at ${esc(fhirBase)}/metadata.</p></div>`);
  modal({ title: 'Credentials for ' + s.name, body: b, actions: [{ label: 'Copy secret', icon: 'doc', onClick: async () => { try { await navigator.clipboard.writeText(secret); toast('Secret copied'); } catch { toast('Select the secret and copy it', true); } return false; } }, { label: 'Done', kind: 'btn-primary' }] });
}
function systemDialog(s) {
  const b = h(`<form novalidate><div class="field"><label for="sy_n">System name</label><input id="sy_n" maxlength="100" placeholder="For example: Grenada General Hospital EHR" value="${esc(s ? s.name : '')}"></div>
    <div class="frow"><div class="field"><label for="sy_o">Organisation</label><input id="sy_o" maxlength="120" placeholder="Ministry of Health" value="${esc(s ? s.organization : '')}"></div>
    <div class="field"><label for="sy_c">Technical contact</label><input id="sy_c" maxlength="160" placeholder="Name and email" value="${esc(s ? s.contact : '')}"></div></div>
    <div class="field"><label for="sy_p">Why it needs access (shown to patients)</label><input id="sy_p" maxlength="300" placeholder="For example: so hospital doctors can see your Telecare visits" value="${esc(s ? s.purpose : '')}"></div>
    <h4 style="margin:16px 0 6px">Importing from this system (optional)</h4>
    <div class="field"><label for="sy_u">Its FHIR address</label><input id="sy_u" type="url" maxlength="300" placeholder="https://ehr.example.gd/fhir/R4" value="${esc(s ? s.importUrl : '')}"></div>
    <div class="field"><label for="sy_t">Access token it gave you${s && s.hasImportToken ? ' (saved; leave blank to keep it)' : ''}</label><input id="sy_t" type="password" autocomplete="off" maxlength="4000" placeholder="Bearer token for reading its records"></div></form>`);
  modal({ title: s ? 'Edit ' + s.name : 'Connect a system', body: b, wide: true, actions: [{ label: 'Cancel' }, { label: s ? 'Save' : 'Connect', kind: 'btn-primary', onClick: async el => {
    const data = { name: val(el, '#sy_n'), organization: val(el, '#sy_o'), contact: val(el, '#sy_c'), purpose: val(el, '#sy_p'), importUrl: val(el, '#sy_u'), importToken: $('#sy_t', el).value };
    try {
      if (s) { await api('/owner/systems/' + s.id, { method: 'PATCH', body: data }); toast('Saved'); render(); }
      else { const x = await api('/owner/systems', { body: data }); setTimeout(() => showSecret(x.system, x.clientSecret, x.fhirBase, x.tokenUrl), 0); render(); }
    } catch (e) { toast(e.message, true); return false; }
  } }] });
}
async function systemLog(s) {
  const { entries } = await api('/owner/systems/' + s.id + '/log');
  const b = entries.length ? h(`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>What</th><th>Record</th></tr></thead><tbody>${entries.map(e => `<tr><td class="small tnum">${fmtDT(e.at)}</td><td>${esc(e.action.replace(/ by .*$/, ''))}</td><td class="small">${esc(e.detail)}</td></tr>`).join('')}</tbody></table></div>`)
    : emptyState('No activity yet', 'Reads by this system will appear here.');
  modal({ title: 'Access log: ' + s.name, body: b, wide: true, actions: [{ label: 'Close', kind: 'btn-primary' }] });
}

/* patient: choose which systems can read your record, and download your record as a FHIR file */
async function connectedSystemsCard() {
  let systems = []; try { systems = (await api('/me/systems')).systems; } catch {}
  const c = card('Sharing with other health systems', null, btn('Download FHIR file', 'btn-ghost btn-sm', () => downloadFile('/api/patients/' + S.user.id + '/fhir', 'my-health-record-fhir.json'), 'download'));
  const b = h(`<div class="card-body"><p class="muted" style="margin-bottom:10px">Hospitals and clinics connected to Telecare can read your record only if you switch them on here. They can never change it, and every time they look it appears in the list below. The FHIR file is your full record in the format other doctors' systems can import.</p><div class="list"></div></div>`);
  const l = b.querySelector('.list');
  if (!systems.length) l.append(h('<p class="small faint">No other systems are connected to Telecare yet.</p>'));
  systems.forEach(s => {
    const r = h(`<label class="switch" style="padding:10px 0;border-top:1px solid var(--border)"><input type="checkbox" ${s.sharing ? 'checked' : ''} ${s.active ? '' : 'disabled'}><span class="sl"></span><span><b>${esc(s.name)}</b>${s.organization ? ' <span class="small faint">' + esc(s.organization) + '</span>' : ''}<br><span class="small muted">${esc(s.purpose || 'Can read your Telecare record')}${s.active ? '' : ' (disconnected)'}</span></span></label>`);
    const cb = r.querySelector('input');
    cb.onchange = async () => { try { await api('/me/systems/' + s.id, { body: { sharing: cb.checked } }); toast(cb.checked ? 'Sharing with ' + s.name + ' is on' : 'Stopped sharing with ' + s.name); } catch (e) { cb.checked = !cb.checked; toast(e.message, true); } };
    l.append(r);
  });
  c.append(b);
  return c;
}
