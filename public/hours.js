/*! Telecare © 2026 Savvy Tech (Greg Hosten), Grenada. All rights reserved. Confidential and proprietary; closed beta.
    Copying, redistribution, reverse engineering or reuse of any part of this code is prohibited. */
/* Telecare Grenada: doctors set their own working hours and block off time (vacation, conferences, sick days).
   Patients and the front desk only see times inside these hours. Rules match schedule.js on the server. */
(function navHours() {
  const i = NAV.clinician.findIndex(n => n.r === 'fees');
  NAV.clinician.splice(i >= 0 ? i + 1 : NAV.clinician.length, 0, { r: 'hours', l: 'Hours & time off', i: 'clock' });
})();

const toHHMM = m => m == null || m === '' ? '' : typeof m === 'string' ? m : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const offWhen = o => {
  const same = o.from === (o.to || o.from), d = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (o.fromMin != null) return d(o.from) + ', ' + hm(o.fromMin) + ' to ' + hm(o.toMin);
  return same ? d(o.from) + ' (all day)' : d(o.from) + ' to ' + d(o.to);
};

/* the doctor confirms before keeping booked visits that now fall outside their availability */
function conflictDialog(title, conflicts, okLabel) {
  return new Promise(res => {
    const body = h(`<div><p>${conflicts.length} booked visit${conflicts.length === 1 ? '' : 's'} fall${conflicts.length === 1 ? 's' : ''} in this time. ${okLabel === 'Save anyway' ? 'Saving' : 'Blocking the time'} does not cancel ${conflicts.length === 1 ? 'it' : 'them'}: your front desk is told to move or cancel ${conflicts.length === 1 ? 'it' : 'them'}, or you can do it from your schedule.</p>
      <div class="list" style="margin-top:12px">${conflicts.map(c => `<div class="li"><div class="main"><div class="t">${esc(c.patientName)}</div><div class="sub">${esc(fmtDT(c.start))} · ${esc(c.visitType || '')} · ${esc(c.reason || '')}</div></div></div>`).join('')}</div></div>`);
    modal({ title, body, actions: [{ label: 'Go back', onClick: () => res(false) }, { label: okLabel, kind: 'btn-primary', onClick: () => res(true) }] });
    S.modal.addEventListener('remove', () => res(false));
  });
}
/* send, and if visits are in the way ask once, then send again with force */
async function saveWithConflicts(path, method, body, title, okLabel) {
  try { return await api(path, { method, body }); }
  catch (e) {
    if (e.status !== 409) throw e;
    const r = e.data || {};
    if (r.code !== 'conflicts' || !(r.conflicts || []).length) throw e;
    if (!await conflictDialog(title, r.conflicts, okLabel)) return null;
    return api(path, { method, body: { ...body, force: true } });
  }
}

CV.hours = async () => {
  const data = await api('/hours');
  const days = data.hours.days.map(d => ({ ...d })), names = data.dayNames;
  const order = [1, 2, 3, 4, 5, 6, 0];   // Monday first

  /* ---------- weekly hours ---------- */
  const wk = h(`<div class="card"><div class="card-head"><h3>Weekly hours</h3><span class="small muted">Grenada time (AST)</span></div><div class="card-body"><div class="hours-grid"></div>
    <div class="wrapflex" style="margin-top:16px;gap:10px"><button type="button" class="btn btn-ghost btn-sm" id="hr_copy">Copy Monday to Tuesday to Friday</button></div>
    <div class="row" style="gap:10px;margin-top:18px"><button type="button" class="btn btn-primary" id="hr_save">Save hours</button><span class="small muted">${data.hours.set ? 'Last updated ' + fmtDT(data.hours.updatedAt) : 'You have not set your hours yet. Until you do, patients can book you every day from 9 am to 8 pm.'}</span></div></div></div>`);
  const grid = wk.querySelector('.hours-grid');
  const draw = () => {
    grid.innerHTML = '';
    order.forEach(i => {
      const d = days[i];
      const dn = h(`<label class="switch dn"><input type="checkbox" ${d.on ? 'checked' : ''} aria-label="Work on ${names[i]}"><span class="sl"></span><span>${names[i]}</span></label>`);
      const tr = h(`<div class="tr ${d.on ? '' : 'offday'}">
        <div class="hr-line"><span class="lab">Hours</span><input type="time" step="1800" value="${toHHMM(d.from)}" aria-label="${names[i]} start"><span class="muted small">to</span><input type="time" step="1800" value="${toHHMM(d.to)}" aria-label="${names[i]} end">${d.on ? '' : '<span class="pill neutral">Not working</span>'}</div>
        <div class="hr-line"><span class="lab">Break</span><input type="time" step="900" value="${toHHMM(d.breakFrom)}" aria-label="${names[i]} break start"><span class="muted small">to</span><input type="time" step="900" value="${toHHMM(d.breakTo)}" aria-label="${names[i]} break end"><span class="small faint">optional</span></div></div>`);
      dn.querySelector('input').onchange = e => { read(); days[i].on = e.target.checked; draw(); };
      tr.dataset.i = i;
      grid.append(dn, tr);
    });
  };
  const read = () => grid.querySelectorAll('.tr').forEach(tr => {
    const i = +tr.dataset.i, t = tr.querySelectorAll('input[type=time]');
    Object.assign(days[i], { from: t[0].value, to: t[1].value, breakFrom: t[2].value || null, breakTo: t[3].value || null });
  });
  draw();
  wk.querySelector('#hr_copy').onclick = () => { read(); [2, 3, 4, 5].forEach(i => { days[i] = { ...days[1] }; }); draw(); toast('Monday\'s hours copied to Tuesday to Friday'); };
  wk.querySelector('#hr_save').onclick = async () => {
    read();
    try {
      const r = await saveWithConflicts('/hours', 'PUT', { days }, 'Visits outside your new hours', 'Save anyway');
      if (!r) return;
      toast(r.conflicts && r.conflicts.length ? 'Hours saved. Your front desk was asked to move ' + r.conflicts.length + ' visit' + (r.conflicts.length === 1 ? '' : 's') + '.' : 'Hours saved. Patients now see your new times.');
      render();
    } catch (e) { toast(e.message, true); }
  };

  /* ---------- time off ---------- */
  const today = isoDate(new Date());
  const to = h(`<div class="card"><div class="card-head"><h3>Time off</h3><span class="small muted">Vacation, conferences, sick days</span></div><div class="card-body">
    <div class="frow"><div class="field" style="margin:0"><label for="to_from">First day</label><input id="to_from" type="date" min="${today}" value="${today}"></div>
      <div class="field" style="margin:0"><label for="to_to">Last day</label><input id="to_to" type="date" min="${today}" value="${today}"></div></div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="to_part"> Only part of the day</label>
    <div class="frow" id="to_times" hidden style="margin-top:8px"><div class="field" style="margin:0"><label for="to_ft">From</label><input id="to_ft" type="time" step="900" value="12:00"></div>
      <div class="field" style="margin:0"><label for="to_tt">To</label><input id="to_tt" type="time" step="900" value="17:00"></div></div>
    <div class="field" style="margin-top:12px"><label for="to_reason">Note (optional, seen only by you and your front desk)</label><input id="to_reason" type="text" maxlength="120" placeholder="e.g. Vacation, CME conference"></div>
    <button type="button" class="btn btn-primary" id="to_add">${ic('plus', 16)} Block off this time</button>
    <h4 style="margin:22px 0 8px">Coming up</h4><div class="list" id="to_list"></div></div></div>`);
  const fromEl = to.querySelector('#to_from'), toEl = to.querySelector('#to_to'), part = to.querySelector('#to_part');
  fromEl.onchange = () => { toEl.min = fromEl.value; if (toEl.value < fromEl.value || part.checked) toEl.value = fromEl.value; };
  part.onchange = () => { to.querySelector('#to_times').hidden = !part.checked; toEl.disabled = part.checked; if (part.checked) toEl.value = fromEl.value; };
  to.querySelector('#to_add').onclick = async () => {
    const body = { from: fromEl.value, to: part.checked ? fromEl.value : toEl.value, partial: part.checked, fromTime: val(to, '#to_ft'), toTime: val(to, '#to_tt'), reason: val(to, '#to_reason') };
    try {
      const r = await saveWithConflicts('/timeoff', 'POST', body, 'Visits during this time off', 'Block anyway');
      if (!r) return;
      toast(r.conflicts && r.conflicts.length ? 'Time blocked. Your front desk was asked to move ' + r.conflicts.length + ' visit' + (r.conflicts.length === 1 ? '' : 's') + '.' : 'Time blocked. Patients cannot book you then.');
      render();
    } catch (e) { toast(e.message, true); }
  };
  const list = to.querySelector('#to_list'), upcoming = data.timeOff.filter(o => o.end > Date.now());
  upcoming.forEach(o => {
    const r = h(`<div class="li"><span class="avatar" style="background:var(--warn-soft);color:var(--warn)">${ic('cal', 16)}</span><div class="main"><div class="t">${esc(offWhen(o))}</div><div class="sub">${o.start <= Date.now() ? 'Happening now' : 'Starts in ' + (d => d <= 1 ? 'a day or less' : d + ' days')(Math.ceil((o.start - Date.now()) / 864e5))}${o.reason ? ' · ' + esc(o.reason) : ''}</div></div><div class="acts"></div></div>`);
    r.querySelector('.acts').append(btn('Remove', 'btn-ghost btn-sm', async () => {
      if (!await confirmDialog('Remove this time off?', 'Patients will be able to book you again on ' + offWhen(o) + '.', 'Remove')) return;
      try { await api('/timeoff/' + o.id, { method: 'DELETE' }); toast('Time off removed'); render(); } catch (e) { toast(e.message, true); }
    }));
    list.append(r);
  });
  if (!upcoming.length) list.append(emptyState('No time off booked', 'Block off days here before you travel or take leave.'));

  const g = h('<div class="grid g-main"><div class="stack"></div><div class="stack"></div></div>');
  g.children[0].append(wk); g.children[1].append(to);
  return wrap(pageHead('Practice', 'Hours and time off', 'Set when you see patients. Patients and your front desk can only book you inside these hours, and never during time off.'), g);
};
