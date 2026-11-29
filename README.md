# Telecare Grenada — Telemedicine Platform

A working, full-stack telemedicine application: real user accounts, a persistent
database, a backend API, live updates, and peer-to-peer **video consultations**.

This is a real application you run on your own machine or server, not a mock-up.

---

## What it does

**Patients can**
- Register and sign in
- Book a visit through a guided, AI-style symptom check-in (with emergency red-flag detection)
- See their appointments
- Join a secure video consultation with their doctor

**Clinicians can**
- Sign in to a console with a **live queue** that updates in real time
- Open a patient's record (conditions, allergies, vitals, medications, AI pre-visit summary)
- Write a visit note (SOAP) with an AI-draft helper, and save it
- Add and send prescriptions
- Mark a visit in progress / completed
- Start a **video consultation** with the patient, with in-call chat

**Under the hood**
- Node.js + Express REST API
- Password hashing (bcrypt) and signed-cookie sessions (JWT)
- A persistent JSON-file database (`data/db.json`) — survives restarts
- WebSocket server for the live queue, in-call chat, and WebRTC signaling
- Real WebRTC peer-to-peer video between patient and clinician

---

## Requirements

- **Node.js 18 or newer** (check with `node --version`)

That's it. No database server, no build step, no native modules to compile.

---

## Run it

```bash
# 1. install dependencies (first time only)
npm install

# 2. start the server
npm start
```

Then open **http://localhost:4000** in your browser.

### Demo logins (password: `demo1234`)

| Role      | Email                 |
|-----------|-----------------------|
| Clinician | `dr.shah@telecare.gd` |
| Patient   | `marcus@demo.gd`      |
| Patient   | `jamila@demo.gd`      |

Or click **Register** to create your own patient or clinician account.

---

## Try a full consultation

1. Open **two** browser windows (a normal one and a private/incognito one, so
   they have separate logins).
2. In window A, sign in as the **clinician** (`dr.shah@telecare.gd`).
3. In window B, sign in as a **patient** (`marcus@demo.gd`) — or register a new
   patient and book a visit. The new booking appears in the clinician's queue instantly.
4. Clinician: open the patient from the queue → **Start video consultation**.
5. Patient: tap the appointment → the video call connects between the two windows.
6. Allow camera and microphone when the browser asks.

---

## Notes on going to production

This is a complete, working application, and a solid foundation. Before using it
with real patients there are additional, non-trivial steps that any telemedicine
service needs:

- **HTTPS.** Browsers only allow camera/microphone on `https://` (or `localhost`).
  For use across devices, serve it behind HTTPS (e.g. a reverse proxy with a TLS
  certificate, or a tunnel such as ngrok/Cloudflare Tunnel for testing).
- **A TURN server.** WebRTC connects directly peer-to-peer. On the same machine or
  LAN this works out of the box; across the public internet, some networks need a
  TURN relay (e.g. coturn) in addition to the STUN server already configured.
- **A production database.** The JSON-file store is perfect for a demo or a small
  pilot. For scale, move to PostgreSQL or similar.
- **Compliance.** A real health service must handle data protection (in Grenada,
  the Data Protection Act 2023), consent, audit logging, and, where AI services
  are used, an appropriate agreement (e.g. a HIPAA Business Associate Agreement).
- **Clinician licensing, identity verification, and payments.**

I can help build out any of these when you're ready.

---

## Project layout

```
telecare-platform/
├── server.js        # Express API + WebSocket (auth, appointments, signaling)
├── db.js            # persistent JSON-file store + demo seed data
├── package.json
├── data/
│   └── db.json      # created on first run; your data lives here
└── public/
    ├── index.html   # app shell
    ├── styles.css   # design system (light + dark)
    └── app.js       # single-page app: auth, portals, WebRTC video
```

To reset all data back to the demo seed, stop the server and delete `data/db.json`.

---

Telecare Grenada — bringing health to your home.

---

## Deploy from GitHub (Render, free)

1. Create a new GitHub repository (e.g. `telecare-platform`) and upload the contents
   of this folder (everything except `node_modules/`).
2. Sign in at https://render.com with your GitHub account.
3. Click **New + → Blueprint**, pick your repo. Render reads `render.yaml` and sets
   everything up (build `npm install`, start `npm start`, a generated `JWT_SECRET`).
   (Or **New + → Web Service**, pick the repo, Runtime Node, Build `npm install`,
   Start `npm start`, Instance type Free.)
4. Wait for the build to finish. Your platform is live at
   `https://telecare-grenada.onrender.com` (or similar), over HTTPS, so camera and
   video work in the browser.
5. Every time you push to GitHub, Render redeploys automatically.

Free-plan notes: the service sleeps after ~15 minutes idle (first visit after that
takes ~30-60 seconds to wake), and its disk is temporary, so data resets to the demo
seed on each redeploy or restart. For permanent data, add a Render persistent disk
(paid) or move to a hosted database.
