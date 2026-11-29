/*
 * Minimal persistent store backed by a JSON file on disk.
 * Pure JS (no native modules), so it runs anywhere Node runs.
 * Data lives in data/db.json (or $DATA_DIR/db.json) and survives restarts.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const COLS = ['users', 'appointments', 'prescriptions', 'callmsgs', 'threads', 'labs', 'refills', 'invoices', 'audit'];
const SCHEMA = 2;

const id = p => p + '_' + crypto.randomBytes(6).toString('hex');
let db = null;

function fresh() { return require('./seed')(id); }
function load() {
  try {
    if (fs.existsSync(DB_FILE)) {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (db.version !== SCHEMA) { console.log('Upgrading data to schema v' + SCHEMA + ' (demo data reset).'); db = fresh(); persist(); }
      COLS.forEach(c => { if (!Array.isArray(db[c])) db[c] = []; });
    } else { db = fresh(); persist(); }
  } catch (e) { console.error('DB load failed, starting fresh:', e.message); db = fresh(); }
}
function persist() {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(DB_FILE, JSON.stringify(db)); }
  catch (e) { console.error('DB save failed:', e.message); }
}
let timer = null;
function save() { clearTimeout(timer); timer = setTimeout(persist, 40); }

const api = {
  id, save,
  all: c => db[c],
  get: (c, i) => db[c].find(x => x.id === i),
  find: (c, f) => db[c].find(f),
  filter: (c, f) => db[c].filter(f),
  insert: (c, o) => { db[c].push(o); save(); return o; },
  update: (c, i, patch) => { const o = api.get(c, i); if (o) Object.assign(o, patch); save(); return o; },
  remove: (c, i) => { db[c] = db[c].filter(x => x.id !== i); save(); },
  userByEmail: e => db.users.find(u => u.email.toLowerCase() === String(e || '').trim().toLowerCase()),
  log: (uid, action, detail) => {
    db.audit.push({ id: id('ev'), at: Date.now(), uid, action, detail: detail || '' });
    if (db.audit.length > 1000) db.audit.splice(0, db.audit.length - 1000);
    save();
  }
};

load();
module.exports = api;
