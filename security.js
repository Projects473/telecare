/*
 * Security primitives for Telecare Grenada.
 * Maps to the HIPAA Security Rule technical safeguards (45 CFR 164.312):
 *   (a) access control: unique user IDs, automatic logoff, emergency access, encryption
 *   (b) audit controls        (c) integrity        (d) person or entity authentication
 *   (e) transmission security
 */
const crypto = require('crypto');

/* ---------------- passwords (164.312(d)) ---------------- */
const COMMON = new Set(['password', 'password1', 'password123', '123456789012', 'qwertyuiop12', 'telecare', 'telecare123', 'grenada123', 'letmein12345', 'welcome12345', 'iloveyou1234', 'admin1234567', 'changeme1234']);
function passwordProblem(pw, user = {}) {
  pw = String(pw || '');
  if (pw.length < 12) return 'Use at least 12 characters';
  if (pw.length > 128) return 'Use 128 characters or fewer';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Include at least one letter and one number';
  const low = pw.toLowerCase();
  if (COMMON.has(low)) return 'That password is too common';
  const local = String(user.email || '').split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return 'Do not include your email address in your password';
  const first = String(user.name || '').split(/\s+/).filter(w => w.length >= 4 && !/^dr\.?$/i.test(w));
  if (first.some(w => low.includes(w.toLowerCase()))) return 'Do not include your name in your password';
  if (/^(.)\1+$/.test(pw)) return 'That password is too simple';
  return null;
}
/* Temporary passwords: 16 characters from an unambiguous alphabet, cryptographically random. */
function tempPassword() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const b = crypto.randomBytes(16);
  let s = ''; for (const x of b) s += A[x % A.length];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12, 16) + '7';
}

/* ---------------- sessions (164.312(a)(2)(iii) automatic logoff) ---------------- */
const newToken = () => crypto.randomBytes(32).toString('base64url');
const hashToken = t => crypto.createHash('sha256').update(String(t)).digest('hex');

/* ---------------- TOTP two-step verification (RFC 6238) ---------------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32dec(s) {
  s = String(s).replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
  let bits = 0, val = 0; const out = [];
  for (const c of s) { const i = B32.indexOf(c); if (i < 0) continue; val = ((val << 5) | i) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function hotp(key, counter) {
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(b).digest();
  const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
}
const newTotpSecret = () => b32enc(crypto.randomBytes(20));
const totpNow = (secret, t = Date.now()) => hotp(b32dec(secret), Math.floor(t / 30000));
/* Returns the matched time step (to block replay) or 0. Accepts one step of clock drift. */
function totpVerify(secret, code, lastStep = 0) {
  code = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return 0;
  const key = b32dec(secret), step = Math.floor(Date.now() / 30000);
  for (const w of [0, -1, 1]) {
    const s = step + w;
    if (s <= lastStep) continue;
    if (crypto.timingSafeEqual(Buffer.from(hotp(key, s)), Buffer.from(code))) return s;
  }
  return 0;
}

/* ---------------- simple in-memory rate limiter ---------------- */
function limiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, windowMs).unref();
  return key => {
    const now = Date.now(); let h = hits.get(key);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    h.n++;
    return h.n <= max ? 0 : Math.ceil((h.reset - now) / 1000);
  };
}

/* ---------------- HTTP security headers (164.312(e) transmission security) ---------------- */
let videoOrigin = () => null;   // set by server.js when Daily video is on, so its call window may load and use the camera
let videoConnect = () => [];
function setVideoOrigin(fn, connect) { videoOrigin = fn; if (connect) videoConnect = connect; }
function headers(req, res, next) {
  const vo = videoOrigin();
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "media-src 'self' blob: mediastream:",
    "connect-src 'self' ws: wss: " + videoConnect().filter(x => /^https?:/.test(x)).join(' '), "frame-ancestors 'none'", "frame-src " + (vo ? vo : "'none'"), "base-uri 'self'", "form-action 'self'", "object-src 'none'", "worker-src 'self'"
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', vo ? `camera=(self "${vo}"), microphone=(self "${vo}"), display-capture=(self "${vo}"), autoplay=(self "${vo}"), fullscreen=(self "${vo}"), geolocation=(), payment=(), usb=()` : 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (req.path.startsWith('/api')) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Pragma', 'no-cache'); }
  next();
}

module.exports = { setVideoOrigin, passwordProblem, tempPassword, newToken, hashToken, newTotpSecret, totpNow, totpVerify, limiter, headers };
