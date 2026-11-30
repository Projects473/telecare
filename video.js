/*
 * Video visits through Daily (daily.co): Daily Prebuilt runs inside Telecare's call page.
 * Set DAILY_API_KEY to turn it on; without it, Telecare's own WebRTC video is used.
 * Each appointment gets one private room; only that appointment's patient and doctor get a meeting token,
 * and rooms expire a few hours after they are opened. Before real patients, Daily's HIPAA add-on (BAA) is required.
 */
const crypto = require('crypto');
const KEY = process.env.DAILY_API_KEY || '';
const BASE = (process.env.DAILY_API_BASE || 'https://api.daily.co/v1').replace(/\/$/, '');
const SALT = process.env.JWT_SECRET || 'telecare';
let origin = process.env.DAILY_DOMAIN ? 'https://' + process.env.DAILY_DOMAIN.replace(/^https?:\/\//, '').replace(/\.daily\.co.*$/, '') + '.daily.co' : null;

async function call(method, path, body) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(BASE + path, { method, signal: ctl.signal, headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error('Daily ' + r.status + ': ' + (j.info || j.error || '')); e.status = r.status; throw e; }
    return j;
  } finally { clearTimeout(t); }
}
async function init() {
  if (!KEY) return;
  try { const d = await call('GET', '/'); if (d && d.domain_name) origin = 'https://' + d.domain_name + '.daily.co'; console.log('  Video: Daily (' + (origin || 'domain unknown') + ')'); }
  catch (e) { console.error('  Video: Daily is set but not reachable:', e.message); setTimeout(init, 60000).unref(); }
}
/* the room for an appointment, and a token for this person */
async function joinInfo(appointmentId, { userId, name, isDoctor }) {
  const room = 'tg-' + crypto.createHmac('sha256', SALT).update(String(appointmentId)).digest('hex').slice(0, 20);
  const exp = Math.floor(Date.now() / 1000) + 3 * 3600;
  const props = { exp, eject_at_room_exp: true, max_participants: 4, enable_chat: false, enable_prejoin_ui: true, enable_people_ui: false, enable_screenshare: true, enable_knocking: false, lang: 'en' };
  let r;
  try { r = await call('GET', '/rooms/' + room); r = await call('POST', '/rooms/' + room, { properties: props }); }
  catch (e) { if (e.status !== 404) throw e; r = await call('POST', '/rooms', { name: room, privacy: 'private', properties: props }); }
  if (r && r.url && !origin) origin = new URL(r.url).origin;
  const t = await call('POST', '/meeting-tokens', { properties: { room_name: room, user_name: name, user_id: String(userId).slice(-24), exp, is_owner: !!isDoctor, enable_recording: false } });
  return { url: r.url, token: t.token };
}
module.exports = { enabled: !!KEY, init, joinInfo, origin: () => origin };
