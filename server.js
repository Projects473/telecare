/*
 * Telecare Grenada — telemedicine platform server.
 * Express REST API + JWT cookie auth + WebSocket (live queue, chat, WebRTC signaling).
 */
const path = require('path');
const http = require('http');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { WebSocketServer } = require('ws');
const db = require('./db');

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'telecare-dev-secret-change-me';
const app = express();
app.set('trust proxy', 1); // so req.secure is correct behind Render/Heroku-style HTTPS proxies
app.use(express.json());
app.use(cookieParser());

/* ---------- auth helpers ---------- */
function sign(user) { return jwt.sign({ uid: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' }); }
function setAuthCookie(res, token, req) {
  // Secure cookie on HTTPS (live site); plain on http://localhost so local dev still works.
  res.cookie('tc_token', token, { httpOnly: true, sameSite: 'lax', secure: !!(req && req.secure), maxAge: 7 * 864e5 });
}
function publicUser(u) {
  if (!u) return null;
  const { passHash, ...rest } = u;
  return rest;
}
function auth(req, res, next) {
  const token = req.cookies.tc_token;
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  try {
    const p = jwt.verify(token, JWT_SECRET);
    req.user = db.userById(p.uid);
    if (!req.user) return res.status(401).json({ error: 'Account not found' });
    next();
  } catch (e) { return res.status(401).json({ error: 'Session expired' }); }
}
function requireRole(role) {
  return (req, res, next) => (req.user.role === role ? next() : res.status(403).json({ error: 'Forbidden' }));
}

/* ---------- auth routes ---------- */
app.post('/api/register', (req, res) => {
  const { email, password, name, role } = req.body || {};
  if (!email || !password || !name) return res.status(400).json({ error: 'Name, email and password are required' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (db.userByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });
  const r = role === 'clinician' ? 'clinician' : 'patient';
  const user = {
    id: db.id('u'), role: r, email: String(email).trim(), name: String(name).trim(),
    passHash: bcrypt.hashSync(password, 10), createdAt: Date.now()
  };
  if (r === 'patient') Object.assign(user, { conditions: [], allergies: ['None known'], meds: [], vitals: { bp: '—', hr: '—', spo2: '—' }, insurer: req.body.insurer || 'Self-pay' });
  else user.specialty = req.body.specialty || 'General Practice';
  db.addUser(user);
  setAuthCookie(res, sign(user), req);
  res.json({ user: publicUser(user) });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.userByEmail(email || '');
  if (!user || !bcrypt.compareSync(password || '', user.passHash))
    return res.status(401).json({ error: 'Incorrect email or password' });
  setAuthCookie(res, sign(user), req);
  res.json({ user: publicUser(user) });
});

app.post('/api/logout', (req, res) => { res.clearCookie('tc_token'); res.json({ ok: true }); });
app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

/* ---------- directory ---------- */
app.get('/api/clinicians', auth, (req, res) => {
  res.json({ clinicians: db.users().filter((u) => u.role === 'clinician').map(publicUser) });
});

/* ---------- appointments ---------- */
function apptView(a) {
  const patient = publicUser(db.userById(a.patientId));
  const clinician = publicUser(db.userById(a.clinicianId));
  return { ...a, patient, clinician, prescriptions: db.rxForAppt(a.id) };
}

app.get('/api/appointments', auth, (req, res) => {
  const list = req.user.role === 'clinician'
    ? db.apptsForClinician(req.user.id)
    : db.apptsForPatient(req.user.id);
  res.json({ appointments: list.sort((x, y) => y.createdAt - x.createdAt).map(apptView) });
});

app.get('/api/appointments/:id', auth, (req, res) => {
  const a = db.apptById(req.params.id);
  if (!a) return res.status(404).json({ error: 'Appointment not found' });
  if (req.user.role === 'patient' && a.patientId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  res.json({ appointment: apptView(a) });
});

app.post('/api/appointments', auth, requireRole('patient'), (req, res) => {
  const { reason, category, intake, summary, slot, urgent, clinicianId } = req.body || {};
  const clin = clinicianId ? db.userById(clinicianId) : db.users().find((u) => u.role === 'clinician');
  if (!clin) return res.status(400).json({ error: 'No clinician available' });
  const a = db.addAppt({
    id: db.id('a'), patientId: req.user.id, clinicianId: clin.id,
    reason: reason || 'Consultation', category: category || 'General',
    intake: intake || {}, summary: summary || '', slot: slot || 'Next available',
    urgent: !!urgent, status: 'waiting', note: '', createdAt: Date.now()
  });
  broadcastToUser(clin.id, { type: 'queue_update' });
  res.json({ appointment: apptView(a) });
});

app.patch('/api/appointments/:id', auth, (req, res) => {
  const a = db.apptById(req.params.id);
  if (!a) return res.status(404).json({ error: 'Appointment not found' });
  const isOwnerPatient = req.user.role === 'patient' && a.patientId === req.user.id;
  const isClinician = req.user.role === 'clinician' && a.clinicianId === req.user.id;
  if (!isOwnerPatient && !isClinician) return res.status(403).json({ error: 'Forbidden' });
  const patch = {};
  if (isClinician) {
    if (typeof req.body.note === 'string') patch.note = req.body.note;
    if (['waiting', 'in_progress', 'done'].includes(req.body.status)) patch.status = req.body.status;
  }
  if (req.body.status === 'cancelled' && (isOwnerPatient || isClinician)) patch.status = 'cancelled';
  db.updateAppt(a.id, patch);
  broadcastToUser(a.patientId, { type: 'appt_update', id: a.id });
  broadcastToUser(a.clinicianId, { type: 'queue_update' });
  res.json({ appointment: apptView(db.apptById(a.id)) });
});

/* ---------- patient record (clinician view) ---------- */
app.get('/api/patients/:id', auth, requireRole('clinician'), (req, res) => {
  const p = db.userById(req.params.id);
  if (!p || p.role !== 'patient') return res.status(404).json({ error: 'Patient not found' });
  res.json({ patient: publicUser(p) });
});

/* ---------- prescriptions ---------- */
app.post('/api/appointments/:id/prescriptions', auth, requireRole('clinician'), (req, res) => {
  const a = db.apptById(req.params.id);
  if (!a || a.clinicianId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  const { name, directions, pharmacy } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Medication name required' });
  const rx = db.addRx({
    id: db.id('rx'), appointmentId: a.id, patientId: a.patientId,
    name: String(name).trim(), directions: directions || 'as directed',
    pharmacy: pharmacy || "Patient's pharmacy", createdAt: Date.now()
  });
  broadcastToUser(a.patientId, { type: 'appt_update', id: a.id });
  res.json({ prescription: rx });
});

app.delete('/api/prescriptions/:id', auth, requireRole('clinician'), (req, res) => {
  db.removeRx(req.params.id); res.json({ ok: true });
});

/* ---------- messages (persisted chat history) ---------- */
app.get('/api/appointments/:id/messages', auth, (req, res) => {
  const a = db.apptById(req.params.id);
  if (!a) return res.status(404).json({ error: 'Not found' });
  if (req.user.role === 'patient' && a.patientId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  res.json({ messages: db.msgsForAppt(a.id) });
});

/* ---------- static frontend ---------- */
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

/* ---------- HTTP + WebSocket ---------- */
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// uid -> Set<ws>
const sockets = new Map();
function broadcastToUser(uid, payload) {
  const set = sockets.get(uid);
  if (!set) return;
  const msg = JSON.stringify(payload);
  for (const ws of set) { try { if (ws.readyState === 1) ws.send(msg); } catch {} }
}
// appointment room -> Set<ws> for call signaling
const rooms = new Map();

function wsUser(req) {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/tc_token=([^;]+)/);
  if (!m) return null;
  try { const p = jwt.verify(decodeURIComponent(m[1]), JWT_SECRET); return db.userById(p.uid); }
  catch { return null; }
}

wss.on('connection', (ws, req) => {
  const user = wsUser(req);
  if (!user) { ws.close(4001, 'unauthorized'); return; }
  ws.uid = user.id; ws.room = null;
  if (!sockets.has(user.id)) sockets.set(user.id, new Set());
  sockets.get(user.id).add(ws);
  ws.send(JSON.stringify({ type: 'hello', uid: user.id }));

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    // join an appointment call room
    if (m.type === 'join') {
      const a = db.apptById(m.appointmentId);
      if (!a) return;
      if (user.role === 'patient' && a.patientId !== user.id) return;
      if (user.role === 'clinician' && a.clinicianId !== user.id) return;
      ws.room = a.id;
      if (!rooms.has(a.id)) rooms.set(a.id, new Set());
      rooms.get(a.id).add(ws);
      // tell others in the room someone joined (triggers WebRTC offer)
      for (const peer of rooms.get(a.id)) if (peer !== ws && peer.readyState === 1)
        peer.send(JSON.stringify({ type: 'peer_joined', role: user.role, name: user.name }));
      return;
    }
    // relay WebRTC signaling (offer/answer/ice) + chat to the other peer(s) in the room
    if (['offer', 'answer', 'ice', 'chat', 'hangup'].includes(m.type) && ws.room) {
      if (m.type === 'chat') {
        const a = db.apptById(ws.room);
        if (a) db.addMsg({ id: db.id('m'), appointmentId: a.id, fromId: user.id, fromName: user.name, body: String(m.body || '').slice(0, 2000), at: Date.now() });
      }
      const set = rooms.get(ws.room);
      if (!set) return;
      const out = JSON.stringify({ ...m, fromRole: user.role, fromName: user.name });
      for (const peer of set) if (peer !== ws && peer.readyState === 1) peer.send(out);
    }
  });

  ws.on('close', () => {
    const set = sockets.get(user.id); if (set) { set.delete(ws); if (!set.size) sockets.delete(user.id); }
    if (ws.room && rooms.has(ws.room)) {
      const r = rooms.get(ws.room);
      r.delete(ws);
      for (const peer of r) if (peer.readyState === 1) peer.send(JSON.stringify({ type: 'peer_left' }));
      if (!r.size) rooms.delete(ws.room);
    }
  });
});

server.listen(PORT, () => {
  console.log(`\n  Telecare Grenada platform running:  http://localhost:${PORT}\n`);
  console.log('  Demo logins (password: demo1234):');
  console.log('    Clinician : dr.shah@telecare.gd');
  console.log('    Patient   : marcus@demo.gd   or   jamila@demo.gd\n');
});
