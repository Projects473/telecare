# Telecare Grenada: Telemedicine Platform (v3)

A working, full-stack telemedicine application with three connected workspaces: a
**patient portal** in the style of Epic MyChart, a **clinician workspace** in the style of
athenahealth, and a **front-desk admin console** for scheduling, registration and billing.
It installs on phones like a native app.
Real accounts, a persistent database, a REST API, live updates over WebSockets, and
peer-to-peer **video visits**.

---

## Patient portal (MyChart-style)

- **Home**: next visit, a to-do list (check in, unread messages, new results, balance due, pending refills), recent results, health snapshot with a blood pressure trend, care team
- **Schedule a visit**: guided AI check-in with emergency red-flag detection, real open time slots, cost estimate based on insurance
- **eCheck-in**: confirm phone, insurance, medications and allergies, telehealth consent
- **Visits**: upcoming visits (check in, join video, cancel) and past visits with the full **After Visit Summary**
- **Messages**: secure threads with the care team
- **Test results**: results released by the doctor, with standard ranges, range bars, flags and the doctor's note
- **My health**: problem list, allergies, immunizations, medications with **refill requests**, home readings (blood pressure, glucose, weight) with trend charts
- **Billing**: statements with insurer and patient portions, online payment (demo, no card taken)
- **Profile**: contact and insurance details

## Front desk / admin console

- **Dashboard**: today's appointments, patients waiting to check in, bookings ahead, patient balances, per-clinician capacity, quick actions
- **Scheduling board**: one column per clinician, half-hour slots from noon to 8 pm; click any open slot to book; check in, reschedule (time or clinician) and cancel from the board
- **Book appointment**: choose patient, clinician, visit type (video, in-person, phone), length, time and a note for the clinician. The booking appears on the clinician's schedule **instantly**, with a live notification and a "Booked by (front desk)" tag
- **Patient registration**: creates the patient's portal account and a temporary password to hand over
- **Patients**: demographics, insurance and policy number, appointment history, statements
- **Billing and claims**: record front-desk payments (cash, card, transfer, cheque), post insurer payments, deny and resubmit claims
- **Staff**: add clinician or front-desk accounts
- **Privacy**: front-desk accounts see scheduling and billing only. Clinical notes, results, messages, medications and video rooms are blocked at the API (minimum necessary access)

## Clinician workspace (athenahealth-style)

- **Dashboard**: today's visits, checked-in patients, inbox counts, 30-day charges, visit volume chart, recent activity
- **Schedule**: day view with check-in, video and start-visit actions; book appointments for any patient
- **Clinical inbox**: patient messages (with AI reply draft), refill requests (approve or deny with allergy and medication context), lab results to review and release (with AI patient comment draft)
- **Patients**: searchable panel with next visit, last visit and balance
- **Chart**: banner with allergies, editable problem list, medications, allergies and immunizations; vitals trends; visits; labs (order, receive, review, release); messages; billing
- **Encounter**: pre-visit AI summary, SOAP note with AI draft and autosave, lab orders, e-prescribing with allergy alerts, E/M coding (99212 to 99215 with telehealth modifier 95) and ICD-10 diagnoses suggested from the chart, **sign and complete** which locks the note, sends the After Visit Summary and creates the invoice and insurance claim
- **Billing and claims**: charges, collections, insurance and patient A/R, charges by visit level, claim status, post payment, deny and resubmit
- **Activity log**: every sign-in, chart access and clinical action
- **Video visit**: WebRTC video with in-call chat, shared by both portals

## Mobile app

On a phone the platform switches to an app layout: a bottom tab bar with a **More** sheet,
dialogs as bottom sheets, tables that turn into cards, larger touch targets and safe-area
support for notched phones. It is a Progressive Web App: open the site and choose
**Add to Home Screen** (iPhone: Share menu; Android: browser menu or install prompt) to get
the Telecare icon and a full-screen app. Favicons and app icons are in `public/icons/`.

**Under the hood:** Node.js and Express, bcrypt password hashing, JWT session cookie,
a JSON-file database (`data/db.json`), WebSockets for live refresh and WebRTC
signaling. No build step and no native modules.

---

## Run it locally

Requires **Node.js 18 or newer**.

```bash
npm install
npm start
```

Open **http://localhost:4000**.

### Demo logins (password `demo1234`)

| Role      | Email                 |
|-----------|-----------------------|
| Clinician | `dr.shah@telecare.gd` (Family Medicine) |
| Clinician | `dr.mitchell@telecare.gd` (Internal Medicine) |
| Front desk | `admin@telecare.gd` (Nadia Joseph, Practice Administrator) |
| Patient   | `marcus@demo.gd` (diabetes and hypertension) |
| Patient   | `jamila@demo.gd` (hypertension) |
| Patient   | `ruth@demo.gd` (eczema) |
| Patient   | `denzil@demo.gd` |

Self-registered clinician accounts need the staff code `TELECARE-STAFF`, front-desk accounts the code `TELECARE-ADMIN` (set `STAFF_CODE` / `ADMIN_CODE` to change them). Admins can also create staff accounts from the Staff page.
To reset to the demo data, stop the server and delete `data/db.json`.

## Try front desk to clinician

1. Window A: sign in as `admin@telecare.gd`. Window B: sign in as `dr.shah@telecare.gd`.
2. Admin: **Scheduling**, click an open slot under Dr. Kunal Shah, choose a patient (or register a new one), add a reason, **Book and notify clinician**.
3. Clinician: a notification appears and the visit is already on **Schedule**, tagged as booked by the front desk.
4. Admin: **Check in** the patient on the board; the clinician is told the patient is ready.

## Try a full visit

1. Open two browser windows (one normal, one private) so they hold separate logins.
2. Window A: sign in as `dr.shah@telecare.gd`. Window B: sign in as `marcus@demo.gd`.
3. Patient: **Schedule a visit**, answer the check-in, pick a time, confirm, then **Check in**.
4. Clinician: the visit appears on the schedule instantly. Click **Start visit**, then **Start video**.
5. Patient: **Join video visit**. Allow camera and microphone.
6. Clinician: back on the visit note, use **AI draft**, add a prescription, review the codes, **Sign and complete visit**.
7. Patient: the After Visit Summary appears under Visits and the statement under Billing.

---

## Deploy from GitHub (Render, free)

1. Create a GitHub repository and upload this folder (everything except `node_modules/`).
2. Sign in at https://render.com with GitHub.
3. **New + → Blueprint**, pick the repo. Render reads `render.yaml` (build `npm install`, start `npm start`, generated `JWT_SECRET`).
4. When the build finishes the platform is live on an `https://…onrender.com` address, so camera and video work.
5. Every push to GitHub redeploys automatically.

Free plan: the service sleeps after about 15 minutes idle (first load then takes 30 to 60
seconds), and the disk is temporary, so data resets to the demo seed on each restart.
Add a persistent disk (paid) or a hosted database for permanent data.

---

## Before real patients

This is a complete working application and a strong foundation. A live clinical
service still needs: a TURN relay for video across restrictive networks; PostgreSQL or
similar in place of the JSON file; compliance with Grenada's Data Protection Act 2023
(and a Business Associate Agreement with any AI vendor); real lab, pharmacy and payer
integrations (HL7 FHIR, e-prescribing, card payments); clinician licensing and identity
verification; and a clinical safety review of every AI feature. The AI helpers in this
build are rule-based drafts that a clinician must review.

## Project layout

```
telecare-platform/
├── server.js       API, auth, WebSockets, WebRTC signaling
├── db.js           JSON-file store
├── seed.js         demo patients, visits, labs, messages, invoices
├── reference.js    E/M and ICD-10 codes, lab panels and ranges, pharmacies, insurers
├── render.yaml     Render deploy blueprint
└── public/
    ├── index.html  app shell
    ├── styles.css  design system (light and dark, mobile app layer)
    ├── app.js      patient portal, clinician workspace, admin console, video
    ├── manifest.webmanifest + sw.js   installable app (PWA)
    ├── favicon.ico
    └── icons/      favicons and home-screen icons
```
