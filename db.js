/*
 * Minimal persistent store backed by a JSON file on disk.
 * Pure JS, no native modules, so it runs anywhere Node runs.
 * Data lives in data/db.json and survives restarts.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const id = (p) => p + '_' + crypto.randomBytes(6).toString('hex');

let db = {
  users: [],          // {id, role:'patient'|'clinician', email, name, passHash, ...profile}
  appointments: [],   // {id, patientId, clinicianId, reason, category, intake, summary, status, slot, createdAt, note, urgent}
  prescriptions: [],  // {id, appointmentId, patientId, name, directions, pharmacy, createdAt}
  messages: []        // {id, appointmentId, fromId, fromName, body, at}
};

function load() {
  try {
    if (fs.existsSync(DB_FILE)) {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      for (const k of ['users', 'appointments', 'prescriptions', 'messages']) if (!db[k]) db[k] = [];
    } else {
      seed();
      save();
    }
  } catch (e) {
    console.error('DB load failed, starting fresh:', e.message);
    seed();
  }
}

let saveTimer = null;
function save() {
  // debounced write
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    } catch (e) { console.error('DB save failed:', e.message); }
  }, 40);
}
function saveNow() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  } catch (e) { console.error('DB save failed:', e.message); }
}

/* ---- seed demo accounts & data (only on first run) ---- */
function seed() {
  const bcrypt = require('bcryptjs');
  const hash = (p) => bcrypt.hashSync(p, 10);
  db = { users: [], appointments: [], prescriptions: [], messages: [] };

  const clin = {
    id: id('u'), role: 'clinician', email: 'dr.shah@telecare.gd', name: 'Dr. Kunal Shah',
    passHash: hash('demo1234'), specialty: 'Family Medicine', createdAt: Date.now()
  };
  db.users.push(clin);

  const patients = [
    { email: 'jamila@demo.gd', name: 'Jamila Charles', age: 29, sex: 'F', phone: '(473) 415-0192',
      insurer: 'SGU / PALIG', conditions: ['Hypertension'], allergies: ['Penicillin'],
      meds: ['Amlodipine 5 mg daily'], vitals: { bp: '138/88', hr: '76', spo2: '98%' } },
    { email: 'marcus@demo.gd', name: 'Marcus Baptiste', age: 54, sex: 'M', phone: '(473) 420-7781',
      insurer: 'Grenlec / Sagicor', conditions: ['Type 2 diabetes', 'Hypertension'], allergies: ['None known'],
      meds: ['Metformin 1000 mg BID', 'Losartan 50 mg daily'], vitals: { bp: '146/90', hr: '82', spo2: '97%' } }
  ];
  const patIds = {};
  for (const p of patients) {
    const u = { id: id('u'), role: 'patient', passHash: hash('demo1234'), createdAt: Date.now(), ...p };
    db.users.push(u);
    patIds[p.email] = u.id;
  }

  db.appointments.push({
    id: id('a'), patientId: patIds['marcus@demo.gd'], clinicianId: clin.id,
    reason: 'Diabetes review, sugars running high', category: 'Refill / other',
    summary: '54 y/o M with T2DM and hypertension. Home glucose 11-13 mmol/L over 2 weeks. Requests medication review.',
    intake: {}, status: 'waiting', urgent: false, slot: 'Today 12:00 PM', note: '', createdAt: Date.now() - 36e5
  });
  db.appointments.push({
    id: id('a'), patientId: patIds['jamila@demo.gd'], clinicianId: clin.id,
    reason: 'Blood pressure check and refill', category: 'Refill / other',
    summary: '29 y/o F with hypertension on amlodipine. Occasional headaches. Needs refill and BP review.',
    intake: {}, status: 'waiting', urgent: false, slot: 'Today 12:20 PM', note: '', createdAt: Date.now() - 18e5
  });
}

/* ---- accessors ---- */
const api = {
  id,
  save, saveNow,
  users: () => db.users,
  findUser: (f) => db.users.find(f),
  userById: (uid) => db.users.find((u) => u.id === uid),
  userByEmail: (e) => db.users.find((u) => u.email.toLowerCase() === String(e).toLowerCase()),
  addUser: (u) => { db.users.push(u); save(); return u; },
  updateUser: (uid, patch) => { const u = api.userById(uid); if (u) Object.assign(u, patch); save(); return u; },

  appointments: () => db.appointments,
  apptById: (aid) => db.appointments.find((a) => a.id === aid),
  apptsForPatient: (pid) => db.appointments.filter((a) => a.patientId === pid),
  apptsForClinician: (cid) => db.appointments.filter((a) => a.clinicianId === cid),
  addAppt: (a) => { db.appointments.push(a); save(); return a; },
  updateAppt: (aid, patch) => { const a = api.apptById(aid); if (a) Object.assign(a, patch); save(); return a; },

  prescriptions: () => db.prescriptions,
  rxForAppt: (aid) => db.prescriptions.filter((r) => r.appointmentId === aid),
  addRx: (r) => { db.prescriptions.push(r); save(); return r; },
  removeRx: (rid) => { db.prescriptions = db.prescriptions.filter((r) => r.id !== rid); save(); },

  messages: () => db.messages,
  msgsForAppt: (aid) => db.messages.filter((m) => m.appointmentId === aid),
  addMsg: (m) => { db.messages.push(m); save(); return m; }
};

load();
module.exports = api;
