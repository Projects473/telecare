/*
 * Persistent store.
 *
 * Two storage modes, chosen automatically:
 *   - DATABASE_URL set  -> PostgreSQL (Neon, Supabase, Render Postgres, any Postgres 12+).
 *                          Data survives restarts, redeploys and free-plan sleep.
 *   - otherwise         -> a JSON file at data/db.json (or $DATA_DIR/db.json), for local use.
 *
 * The app keeps the working data in memory and writes it back after every change
 * (batched every few hundred milliseconds). In Postgres it is stored as one JSONB
 * document in the table telecare_state. That is reliable for a single server and a
 * pilot-sized practice; at larger scale, move to one table per record type.
 *
 * Security:
 *   - Encryption at rest: set DATA_ENCRYPTION_KEY and the whole store is sealed with
 *     AES-256-GCM before it touches disk or the database (HIPAA 164.312(a)(2)(iv)).
 *   - Integrity: GCM authenticates the data; the audit log is a SHA-256 hash chain, so
 *     any edit or deletion of an audit entry is detectable (164.312(b), 164.312(c)).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DATABASE_URL = process.env.DATABASE_URL || '';
const COLS = ['users', 'practices', 'pharmacies', 'referrals', 'sessions', 'tokens', 'appointments', 'prescriptions', 'callmsgs', 'threads', 'labs', 'refills', 'invoices',
  'documents', 'notifications', 'outbox', 'audit', 'systems', 'facilities', 'nursenotes', 'procedures', 'tickets', 'errors', 'proxies', 'feedback', 'letters', 'cases', 'stock', 'wards', 'admissions'];
const SCHEMA = 5;
const FILES_DIR = path.join(DATA_DIR, 'files');
const AUDIT_MAX = 50000;
const RAW_KEY = process.env.DATA_ENCRYPTION_KEY || '';
const KEY = RAW_KEY ? crypto.scryptSync(RAW_KEY, 'telecare-grenada/at-rest/v1', 32) : null;

/* ---------- encryption at rest ---------- */
function seal(obj) {
  if (!KEY) return obj;
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { enc: 'aes-256-gcm', v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: ct.toString('base64') };
}
function unseal(stored) {
  if (!stored || !stored.enc) return stored;
  if (!KEY) throw new Error('The stored data is encrypted. Set DATA_ENCRYPTION_KEY to the same value used when it was saved.');
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(stored.iv, 'base64'));
  d.setAuthTag(Buffer.from(stored.tag, 'base64'));
  try { return JSON.parse(Buffer.concat([d.update(Buffer.from(stored.data, 'base64')), d.final()]).toString('utf8')); }
  catch { throw new Error('Could not decrypt the stored data. DATA_ENCRYPTION_KEY is wrong, or the data was altered.'); }
}

/* ---------- tamper-evident audit chain ---------- */
const auditPayload = e => JSON.stringify([e.id, e.at, e.uid, e.action, e.detail, e.patientId || null, e.practiceId || null, e.pharmacy || null, e.flag || null]);
const auditHash = (prev, e) => crypto.createHash('sha256').update(prev + '|' + auditPayload(e)).digest('hex');
function chainAudit(list) {
  let prev = '';
  for (const e of list) { if (!e.hash) { e.prev = prev; e.hash = auditHash(prev, e); } prev = e.hash; }
}
function verifyAudit(list) {
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (i > 0 && e.prev !== list[i - 1].hash) return { ok: false, checked: list.length, brokenAt: i, at: e.at };
    if (e.hash !== auditHash(e.prev || '', e)) return { ok: false, checked: list.length, brokenAt: i, at: e.at };
  }
  return { ok: true, checked: list.length };
}

const id = p => p + '_' + crypto.randomBytes(6).toString('hex');
const mode = DATABASE_URL ? 'postgres' : 'file';
let db = null;
let pool = null;

/* DEMO_DATA=false (production): an empty database starts empty. The owner account comes from OWNER_EMAIL;
   doctors, pharmacies and patients register themselves. Otherwise the fictional demo practice is loaded. */
const DEMO = process.env.DEMO_DATA !== 'false';
const fresh = () => DEMO ? require('./seed')(id) : { version: SCHEMA };

/* Bring older data up to the current schema WITHOUT wiping registered users. */
function migrate(d) {
  COLS.forEach(c => { if (!Array.isArray(d[c])) d[c] = []; });
  if ((d.version || 0) < 4) upgradeTo4(d);
  if ((d.version || 0) < 5) upgradeTo5(d);
  chainAudit(d.audit);
  d.version = SCHEMA;
  return d;
}
/* v3 -> v4: practices, care teams, pharmacy network. Registered users and records are kept. */
function upgradeTo4(d) {
  const clinicians = d.users.filter(u => u.role === 'clinician');
  clinicians.forEach(c => {
    if (!c.practiceId) { const p = { id: id('pr'), name: c.name.replace(/^Dr\.?\s*/, '') + ' Practice', ownerId: c.id, createdAt: Date.now() }; d.practices.push(p); c.practiceId = p.id; }
  });
  const firstPractice = clinicians[0] && clinicians[0].practiceId;
  d.users.filter(u => u.role === 'admin' && !u.practiceId).forEach(u => { u.practiceId = firstPractice; });
  d.users.filter(u => u.role === 'patient' && !u.primaryClinicianId).forEach(p => {
    const counts = {}; d.appointments.filter(a => a.patientId === p.id).forEach(a => { counts[a.clinicianId] = (counts[a.clinicianId] || 0) + 1; });
    p.primaryClinicianId = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || (clinicians[0] && clinicians[0].id);
  });
  d.prescriptions.forEach(r => {
    if (!r.status) r.status = 'sent';
    if (!r.orderId) r.orderId = 'ord_' + (r.appointmentId || r.id);
    if (!r.preferredPharmacy) r.preferredPharmacy = r.pharmacy || '';
    if (!Array.isArray(r.unavailableAt)) r.unavailableAt = [];
  });
  d.invoices.forEach(i => { if (!i.practiceId) { const a = d.appointments.find(x => x.id === i.appointmentId); const c = a && d.users.find(u => u.id === a.clinicianId); i.practiceId = c ? c.practiceId : firstPractice; } });
  if (!d.users.some(u => u.role === 'pharmacist')) fresh().users.filter(u => u.role === 'pharmacist' && !d.users.some(x => x.email === u.email)).forEach(u => d.users.push(u));
}

/* v4 -> v5: verified providers, pharmacy businesses, platform owner. Existing accounts stay active. */
function upgradeTo5(d) {
  const now = Date.now();
  d.practices.forEach(p => { if (!p.status) { p.status = 'approved'; p.approvedAt = now; } });
  d.users.forEach(u => { if (!u.status) u.status = 'active'; if (u.emailNotifications === undefined) u.emailNotifications = true; });
  // one pharmacy business per pharmacy name; the earliest pharmacist there becomes its manager
  d.users.filter(u => u.role === 'pharmacist' && !u.pharmacyId).sort((a, b) => a.createdAt - b.createdAt).forEach(u => {
    let ph = d.pharmacies.find(x => x.name === u.pharmacy);
    if (!ph) { ph = { id: id('ph'), name: u.pharmacy || 'Pharmacy', address: '', regNumber: '', ownerId: u.id, status: 'approved', createdAt: u.createdAt || now, approvedAt: now }; d.pharmacies.push(ph); }
    u.pharmacyId = ph.id; u.pharmacy = ph.name;
  });
  if (!d.users.some(u => u.role === 'owner')) {
    const seedOwner = fresh().users.find(u => u.role === 'owner');
    if (seedOwner && !d.users.some(x => x.email === seedOwner.email)) d.users.push(seedOwner);
  }
}

/* ---------------- encrypted file store (documents, profile photos) ----------------
   Files are kept OUT of the main record store so saves stay fast. Each file is sealed
   with AES-256-GCM using the same key, in Postgres (table telecare_files) or data/files/. */
function sealBuf(buf) {
  if (!KEY) return Buffer.concat([Buffer.from('P0'), buf]);
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([Buffer.from('E1'), iv, c.getAuthTag(), ct]);
}
function unsealBuf(b) {
  const tag = b.subarray(0, 2).toString();
  if (tag === 'P0') return b.subarray(2);
  if (tag !== 'E1') throw new Error('Unknown file format');
  if (!KEY) throw new Error('This file is encrypted. DATA_ENCRYPTION_KEY is missing.');
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(2, 14)); d.setAuthTag(b.subarray(14, 30));
  return Buffer.concat([d.update(b.subarray(30)), d.final()]);
}
const safeId = i => { if (!/^[a-z]+_[a-f0-9]{12}$/.test(i)) throw new Error('bad file id'); return i; };
async function putBlob(fid, buf) {
  const data = sealBuf(buf);
  if (mode === 'postgres') await pool.query('INSERT INTO telecare_files (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data', [safeId(fid), data]);
  else { fs.mkdirSync(FILES_DIR, { recursive: true }); fs.writeFileSync(path.join(FILES_DIR, safeId(fid)), data, { mode: 0o600 }); }
}
async function getBlob(fid) {
  let data = null;
  if (mode === 'postgres') { const r = await pool.query('SELECT data FROM telecare_files WHERE id = $1', [safeId(fid)]); data = r.rows[0] ? r.rows[0].data : null; }
  else { const f = path.join(FILES_DIR, safeId(fid)); if (fs.existsSync(f)) data = fs.readFileSync(f); }
  return data ? unsealBuf(data) : null;
}
async function delBlob(fid) {
  if (mode === 'postgres') await pool.query('DELETE FROM telecare_files WHERE id = $1', [safeId(fid)]);
  else { const f = path.join(FILES_DIR, safeId(fid)); if (fs.existsSync(f)) fs.unlinkSync(f); }
}

/* ---------------- file mode ---------------- */
function loadFile() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const d = unseal(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
      if (d.version !== SCHEMA) console.log('Upgrading data to schema v' + SCHEMA + ' (registered users kept).');
      return migrate(d);
    }
  } catch (e) {
    if (/DATA_ENCRYPTION_KEY|decrypt/.test(e.message)) throw e; // never silently replace encrypted data
    console.error('Could not read ' + DB_FILE + ', starting from demo data:', e.message);
  }
  return migrate(fresh());
}
function writeFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(seal(db)), { mode: 0o600 });
  fs.renameSync(tmp, DB_FILE); // atomic replace, so a crash mid-write cannot corrupt the file
}

/* ---------------- postgres mode ---------------- */
function makePool() {
  const { Pool } = require('pg');
  const local = /@(localhost|127\.0\.0\.1)(:|\/)/.test(DATABASE_URL) || /sslmode=disable/.test(DATABASE_URL);
  return new Pool({ connectionString: DATABASE_URL, ssl: local ? false : { rejectUnauthorized: false }, max: 3 });
}
async function loadPg() {
  pool = makePool();
  await pool.query(`CREATE TABLE IF NOT EXISTS telecare_state (
    id INT PRIMARY KEY, version INT NOT NULL, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS telecare_files (id TEXT PRIMARY KEY, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const r = await pool.query('SELECT version, data FROM telecare_state WHERE id = 1');
  if (r.rows.length) {
    if (r.rows[0].version !== SCHEMA) console.log('Upgrading database to schema v' + SCHEMA + ' (registered users kept).');
    return migrate(unseal(r.rows[0].data));
  }
  console.log(DEMO ? 'Empty database: loading demo practice data.' : 'Empty database: starting empty (DEMO_DATA=false).');
  return migrate(fresh());
}
/* Only ONE copy of Telecare may write the database: the working data lives in memory, so two copies would
   overwrite each other. The copy that started most recently takes ownership; an older copy that finds it has
   lost ownership (for example during a deploy, when the new copy starts before the old one stops) stops
   saving and shuts down, so it can never overwrite the newer copy's data. */
const INSTANCE = crypto.randomBytes(9).toString('hex');
let fenced = false;
async function claimPg() {
  await pool.query(`CREATE TABLE IF NOT EXISTS telecare_state (id INT PRIMARY KEY, version INT NOT NULL, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await pool.query('ALTER TABLE telecare_state ADD COLUMN IF NOT EXISTS owner TEXT');
  await pool.query('UPDATE telecare_state SET owner = $1 WHERE id = 1', [INSTANCE]);
}
async function writePg() {
  if (fenced) return;
  const data = JSON.stringify(seal(db));
  const r = await pool.query('UPDATE telecare_state SET version = $1, data = $2, updated_at = now() WHERE id = 1 AND owner = $3', [SCHEMA, data, INSTANCE]);
  if (r.rowCount) return;
  const ins = await pool.query(`INSERT INTO telecare_state (id, version, data, updated_at, owner) VALUES (1, $1, $2, now(), $3) ON CONFLICT (id) DO NOTHING`, [SCHEMA, data, INSTANCE]);
  if (ins.rowCount) return;
  fenced = true;   // another, newer copy owns the data now
  console.error('Another copy of Telecare has taken over the database. This copy will stop saving and shut down so it cannot overwrite newer data.');
  setTimeout(() => process.exit(0), 1500).unref();
}

/* ---------------- write queue (never two writes at once, never a lost change) ---------------- */
let timer = null, writing = null, again = false;
async function persist() {
  if (writing) { again = true; return writing; }
  writing = (async () => {
    do {
      again = false;
      try { mode === 'postgres' ? await writePg() : writeFile(); }
      catch (e) { console.error('Save failed (' + mode + '):', e.message); }
    } while (again);
  })();
  try { await writing; } finally { writing = null; }
}
function save() { clearTimeout(timer); timer = setTimeout(persist, mode === 'postgres' ? 250 : 60); }
async function flush() { clearTimeout(timer); await persist(); }

const ready = (async () => {
  if (process.env.RESET_DEMO === 'true') { console.log('RESET_DEMO=true: starting from demo data.'); db = migrate(fresh()); }
  else db = mode === 'postgres' ? await loadPg() : loadFile();
  if (mode === 'postgres' && !pool) pool = makePool();
  if (mode === 'postgres') await claimPg();
  // demo files bundled with fresh seed data (sample certificates)
  if (db._blobs) { for (const b of db._blobs) await putBlob(b.id, b.data); delete db._blobs; }
  await persist();
  console.log('  Storage: ' + (mode === 'postgres' ? 'PostgreSQL (DATABASE_URL)' : DB_FILE) + (KEY ? ', encrypted at rest (AES-256-GCM)' : ', NOT encrypted (set DATA_ENCRYPTION_KEY)'));
})();

const api = {
  id, save, flush, ready, mode, encrypted: !!KEY, putBlob, getBlob, delBlob, isFenced: () => fenced, demo: DEMO,
  verifyAudit: () => verifyAudit(db.audit),
  all: c => db[c],
  get: (c, i) => db[c].find(x => x.id === i),
  find: (c, f) => db[c].find(f),
  filter: (c, f) => db[c].filter(f),
  insert: (c, o) => { db[c].push(o); save(); return o; },
  update: (c, i, patch) => { const o = api.get(c, i); if (o) Object.assign(o, patch); save(); return o; },
  remove: (c, i) => { db[c] = db[c].filter(x => x.id !== i); save(); },
  userByEmail: e => { const k = String(e || '').trim().toLowerCase(); return k ? db.users.find(u => (u.email || '').toLowerCase() === k) : undefined; },
  /* Append-only, hash-chained audit entry. meta: { patientId, practiceId, pharmacy, flag } */
  log: (uid, action, detail, meta = {}) => {
    const prev = db.audit.length ? db.audit[db.audit.length - 1].hash : '';
    const e = { id: id('ev'), at: Date.now(), uid: uid || null, action, detail: detail || '' };
    ['patientId', 'practiceId', 'pharmacy', 'flag'].forEach(k => { if (meta[k]) e[k] = meta[k]; });
    e.prev = prev; e.hash = auditHash(prev, e);
    db.audit.push(e);
    if (db.audit.length > AUDIT_MAX) db.audit.splice(0, db.audit.length - AUDIT_MAX); // oldest entries roll off; export before that for 6-year retention
    save();
    return e;
  },
  close: async () => { await flush(); if (pool) await pool.end(); }
};
module.exports = api;
