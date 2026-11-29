# Telecare Grenada: Telemedicine Platform (v2)

A working, full-stack telemedicine application that combines a **patient portal** in
the style of Epic MyChart with a **practice workspace** in the style of athenahealth.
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

## Practice workspace (athenahealth-style)

- **Dashboard**: today's visits, checked-in patients, inbox counts, 30-day charges, visit volume chart, recent activity
- **Schedule**: day view with check-in, video and start-visit actions; book appointments for any patient
- **Clinical inbox**: patient messages (with AI reply draft), refill requests (approve or deny with allergy and medication context), lab results to review and release (with AI patient comment draft)
- **Patients**: searchable panel with next visit, last visit and balance
- **Chart**: banner with allergies, editable problem list, medications, allergies and immunizations; vitals trends; visits; labs (order, receive, review, release); messages; billing
- **Encounter**: pre-visit AI summary, SOAP note with AI draft and autosave, lab orders, e-prescribing with allergy alerts, E/M coding (99212 to 99215 with telehealth modifier 95) and ICD-10 diagnoses suggested from the chart, **sign and complete** which locks the note, sends the After Visit Summary and creates the invoice and insurance claim
- **Billing and claims**: charges, collections, insurance and patient A/R, charges by visit level, claim status, post payment, deny and resubmit
- **Activity log**: every sign-in, chart access and clinical action
- **Video visit**: WebRTC video with in-call chat, shared by both portals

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
| Clinician | `dr.shah@telecare.gd` |
| Patient   | `marcus@demo.gd` (diabetes and hypertension) |
| Patient   | `jamila@demo.gd` (hypertension) |
| Patient   | `ruth@demo.gd` (eczema) |
| Patient   | `denzil@demo.gd` |

New clinician accounts need the staff code `TELECARE-STAFF` (set `STAFF_CODE` to change it).
To reset to the demo data, stop the server and delete `data/db.json`.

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
    ├── styles.css  design system (light and dark)
    └── app.js      both portals and video
```
