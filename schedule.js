/*
 * Doctor working hours and time off.
 *
 * Each doctor sets:
 *   - weekly hours: for each day of the week, whether they work, from and to (minutes after midnight),
 *     and an optional break (e.g. lunch);
 *   - time off: whole days or date ranges (vacation, conference, sick day), or part of a single day.
 * Patients and the front desk can only book times inside the doctor's hours and outside their time off.
 * All times are Grenada time (Atlantic Standard Time, UTC-4, no daylight saving).
 * The same rules run in the browser (public/hours.js) so only bookable times are shown.
 */
const GD_OFFSET = 4 * 36e5;   // Grenada is UTC-4 all year
const DAY = 864e5;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* until a doctor sets their own hours: every day, 9 am to 8 pm (covers the beta's earlier video and home visit times) */
const DEFAULT_HOURS = () => ({ days: DAY_NAMES.map(() => ({ on: true, from: 9 * 60, to: 20 * 60, breakFrom: null, breakTo: null })), set: false });

const hoursOf = c => {
  const h = c && c.hours;
  if (!h || !Array.isArray(h.days) || h.days.length !== 7) return DEFAULT_HOURS();
  return h;
};
const timeOffOf = c => (c && Array.isArray(c.timeOff) ? c.timeOff : []);

/* Grenada calendar parts of a timestamp */
function gdParts(t) {
  const d = new Date(t - GD_OFFSET);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
/* 'YYYY-MM-DD' + minutes (Grenada) -> timestamp */
function gdTime(iso, min = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) + GD_OFFSET + min * 6e4;
}
/* a time-off entry as a [start, end) interval */
const offInterval = o => ({ start: gdTime(o.from, o.fromMin == null ? 0 : o.fromMin), end: gdTime(o.to || o.from, o.toMin == null ? 1440 : o.toMin) });

/* why a doctor cannot see a patient at [start, start + minutes); null when they can */
function unavailableReason(c, start, minutes) {
  const end = start + minutes * 6e4;
  const off = timeOffOf(c).map(offInterval).find(o => start < o.end && o.start < end);
  if (off) return 'away';
  const p = gdParts(start), q = gdParts(end - 1);
  if (p.y !== q.y || p.m !== q.m || p.d !== q.d) return 'hours';   // visits do not run past midnight
  const day = hoursOf(c).days[p.dow];
  if (!day || !day.on) return 'day';
  const s = p.min, e = s + minutes;
  if (s < day.from || e > day.to) return 'hours';
  if (day.breakFrom != null && day.breakTo != null && s < day.breakTo && day.breakFrom < e) return 'break';
  return null;
}
function unavailableMessage(c, start, minutes) {
  const r = unavailableReason(c, start, minutes);
  if (!r) return null;
  const who = c.name || 'This doctor';
  if (r === 'away') return who + ' is away at that time. Please choose another day or doctor.';
  if (r === 'day') return who + ' does not work on ' + DAY_NAMES[gdParts(start).dow] + 's. Please choose another day.';
  if (r === 'break') return who + ' is on a break at that time. Please choose another time.';
  return 'That time is outside ' + who + '\'s working hours. Please choose another time.';
}

/* ---------- validation of what a doctor submits ---------- */
const minOf = v => {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 1440 ? v : NaN;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v));
  if (!m) return NaN;
  const n = +m[1] * 60 + +m[2];
  return +m[2] < 60 && n <= 1440 ? n : NaN;
};
function cleanHours(input) {
  const days = Array.isArray(input && input.days) ? input.days : null;
  if (!days || days.length !== 7) return { error: 'Send hours for all seven days' };
  const out = [];
  for (let i = 0; i < 7; i++) {
    const d = days[i] || {};
    if (!d.on) { out.push({ on: false, from: 9 * 60, to: 17 * 60, breakFrom: null, breakTo: null }); continue; }
    const from = minOf(d.from), to = minOf(d.to), bf = minOf(d.breakFrom), bt = minOf(d.breakTo);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from === null || to === null) return { error: DAY_NAMES[i] + ': enter a start and end time' };
    if (to - from < 30) return { error: DAY_NAMES[i] + ': the end time must be at least 30 minutes after the start' };
    if (Number.isNaN(bf) || Number.isNaN(bt)) return { error: DAY_NAMES[i] + ': check the break times' };
    if ((bf === null) !== (bt === null)) return { error: DAY_NAMES[i] + ': enter both a start and end for the break, or leave both empty' };
    if (bf !== null && (bt <= bf || bf <= from || bt >= to)) return { error: DAY_NAMES[i] + ': the break must fall inside working hours' };
    out.push({ on: true, from, to, breakFrom: bf, breakTo: bt });
  }
  if (!out.some(d => d.on)) return { error: 'Choose at least one working day. To stop bookings for a while, add time off instead.' };
  return { hours: { days: out, set: true, updatedAt: Date.now() } };
}
function cleanTimeOff(b, now = Date.now()) {
  const from = String((b && b.from) || ''), to = String((b && b.to) || from);
  if (!Number.isFinite(gdTime(from)) || !Number.isFinite(gdTime(to))) return { error: 'Choose the dates you will be away' };
  if (gdTime(to) < gdTime(from)) return { error: 'The last day cannot be before the first day' };
  if (gdTime(to) - gdTime(from) > 366 * DAY) return { error: 'Time off can be at most one year at a time' };
  let fromMin = null, toMin = null;
  if (b.partial) {
    if (to !== from) return { error: 'Part-day time off must be on a single day' };
    fromMin = minOf(b.fromTime); toMin = minOf(b.toTime);
    if (!Number.isFinite(fromMin) || !Number.isFinite(toMin) || fromMin === null || toMin === null || toMin <= fromMin) return { error: 'Enter a start and end time for the part of the day you are away' };
  }
  const entry = { from, to, fromMin, toMin, reason: String(b.reason || '').trim().slice(0, 120) };
  if (offInterval(entry).end <= now) return { error: 'That time has already passed' };
  return { entry };
}

/* what booking screens need: hours, and time off as plain intervals (reasons stay private to the doctor and their practice) */
const publicSchedule = (c, withReasons) => ({
  hours: hoursOf(c).days,
  off: timeOffOf(c).map(o => ({ ...offInterval(o), ...(withReasons ? { id: o.id, reason: o.reason } : {}) })).filter(o => o.end > Date.now())
});

module.exports = { DAY_NAMES, DEFAULT_HOURS, hoursOf, timeOffOf, gdParts, gdTime, offInterval, unavailableReason, unavailableMessage, cleanHours, cleanTimeOff, publicSchedule };
