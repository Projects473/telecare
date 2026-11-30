/*
 * Video visits. Providers, in order of preference:
 *  - LiveKit Cloud (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET): free plan without a card; Telecare's own call screen,
 *    LiveKit carries the audio and video and relays it when networks block direct connections.
 *  - Daily (DAILY_API_KEY): Daily Prebuilt runs inside Telecare's call page.
 *  - otherwise Telecare's own WebRTC video.
 * Each appointment gets one private room; only that appointment's patient and doctor get a meeting token,
 * and rooms expire a few hours after they are opened. Before real patients, Daily's HIPAA add-on (BAA) is required.
 */
const crypto = require('crypto');
const LK_URL = (process.env.LIVEKIT_URL || '').trim().replace(/^https:/, 'wss:').replace(/\/$/, '');
const LK_KEY = (process.env.LIVEKIT_API_KEY || '').trim(), LK_SECRET = (process.env.LIVEKIT_API_SECRET || '').trim();
const LIVEKIT = !!(LK_URL && LK_KEY && LK_SECRET);
const KEY = LIVEKIT ? '' : (process.env.DAILY_API_KEY || '');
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
const b64u = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const roomFor = id => 'tg-' + crypto.createHmac('sha256', SALT).update(String(id)).digest('hex').slice(0, 20);
/* LiveKit access token (a JWT signed with the API secret), valid for one room for 3 hours */
function livekitJoin(appointmentId, { userId, name }) {
  const now = Math.floor(Date.now() / 1000), room = roomFor(appointmentId);
  const head = b64u({ alg: 'HS256', typ: 'JWT' });
  const body = b64u({ iss: LK_KEY, sub: String(userId).slice(-24), name, nbf: now - 10, exp: now + 3 * 3600, jti: crypto.randomBytes(8).toString('hex'),
    video: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false } });
  const sig = crypto.createHmac('sha256', LK_SECRET).update(head + '.' + body).digest('base64url');
  return { provider: 'livekit', url: LK_URL, token: head + '.' + body + '.' + sig, room };
}
async function init() {
  if (LIVEKIT) { console.log('  Video: LiveKit (' + LK_URL.replace(/^wss:\/\//, '') + ')'); return; }
  if (!KEY) return;
  try { const d = await call('GET', '/'); if (d && d.domain_name) origin = 'https://' + d.domain_name + '.daily.co'; console.log('  Video: Daily (' + (origin || 'domain unknown') + ')'); }
  catch (e) { console.error('  Video: Daily is set but not reachable:', e.message); setTimeout(init, 60000).unref(); }
}
/* the room for an appointment, and a token for this person */
async function joinInfo(appointmentId, { userId, name, isDoctor }) {
  if (LIVEKIT) return livekitJoin(appointmentId, { userId, name });
  const room = roomFor(appointmentId);
  const exp = Math.floor(Date.now() / 1000) + 3 * 3600;
  const props = { exp, eject_at_room_exp: true, max_participants: 4, enable_chat: false, enable_prejoin_ui: true, enable_people_ui: false, enable_screenshare: true, enable_knocking: false, lang: 'en' };
  let r;
  try { r = await call('GET', '/rooms/' + room); r = await call('POST', '/rooms/' + room, { properties: props }); }
  catch (e) { if (e.status !== 404) throw e; r = await call('POST', '/rooms', { name: room, privacy: 'private', properties: props }); }
  if (r && r.url && !origin) origin = new URL(r.url).origin;
  const t = await call('POST', '/meeting-tokens', { properties: { room_name: room, user_name: name, user_id: String(userId).slice(-24), exp, is_owner: !!isDoctor, enable_recording: false } });
  return { provider: 'daily', url: r.url, token: t.token };
}
const lkHttps = LIVEKIT ? LK_URL.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:') : null;
module.exports = { enabled: LIVEKIT || !!KEY, provider: LIVEKIT ? 'livekit' : KEY ? 'daily' : 'webrtc', init, joinInfo,
  origin: () => (LIVEKIT ? null : origin),                                     // a site allowed to run inside Telecare (Daily's call window)
  connect: () => (LIVEKIT ? [LK_URL, lkHttps, 'https://*.livekit.cloud', 'wss://*.livekit.cloud'] : []) };
