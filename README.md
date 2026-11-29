# Telecare Grenada: Telemedicine Platform (v4)

A working, full-stack telemedicine application with four connected workspaces: a
**patient portal** in the style of Epic MyChart, a **clinician workspace** in the style of
athenahealth, a **front-desk console** for scheduling, registration and billing, and a shared
**pharmacy network** that receives every e-prescription automatically.
Each doctor runs a separate practice; doctors only see their own patients and patients
referred to them. Security controls follow the HIPAA Security Rule technical safeguards; see
**[SECURITY.md](SECURITY.md)**. It installs on phones like a native app.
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
- **Privacy & security**: password, two-step verification, a list of everyone who opened your record, and a download of your full record

## Front desk / admin console

- **Dashboard**: today's appointments, patients waiting to check in, bookings ahead, patient balances, per-clinician capacity, quick actions
- **Scheduling board**: one column per clinician, half-hour slots from noon to 8 pm; click any open slot to book; check in, reschedule (time or clinician) and cancel from the board
- **Book appointment**: choose patient, clinician, visit type (video, in-person, phone), length, time and a note for the clinician. The booking appears on the clinician's schedule **instantly**, with a live notification and a "Booked by (front desk)" tag
- **Patient registration**: creates the patient's portal account and a temporary password to hand over
- **Patients**: demographics, insurance and policy number, appointment history, statements
- **Billing and claims**: record front-desk payments (cash, card, transfer, cheque), post insurer payments, deny and resubmit claims
- **Practice**: front-desk staff belong to one doctor's practice and only see that practice's patients, schedule and billing
- **Privacy**: front-desk accounts see scheduling and billing only. Clinical notes, results, messages, medications and video rooms are blocked at the API (minimum necessary access)

## Pharmacy network

- **Prescription queue**: every prescription from every doctor arrives instantly, grouped by order, with patient identity, allergies and prescriber
- **Dispense** an item after confirming the patient's name and date of birth; it is **checked off for every pharmacy**, and a second pharmacy cannot dispense it again
- **Partly filled orders**: if one pharmacy has only some medicines, the rest stay open for any other pharmacy, and "out of stock here" flags are visible to all
- **Undo** within 30 minutes for corrections (logged), live notifications, dispensing log
- Patients see where each prescription was dispensed; doctors see the status on the chart

## Clinician workspace (athenahealth-style)

- **Dashboard**: today's visits, checked-in patients, inbox counts, 30-day charges, visit volume chart, recent activity
- **Schedule**: day view with check-in, video and start-visit actions; book appointments for any patient
- **Clinical inbox**: patient messages (with AI reply draft), refill requests (approve or deny with allergy and medication context), lab results to review and release (with AI patient comment draft)
- **Patients**: only patients on your care team (yours, referred to you, or emergency access), with next visit, last visit and balance
- **Referrals**: refer a patient to another doctor from the chart's Care team tab; access starts immediately and ends when the referral ends
- **Emergency access**: break-glass chart access by exact MRN and date of birth plus a reason; lasts 24 hours, flagged, and the patient's doctor is alerted
- **My practice**: the doctor creates, disables and resets their own front-desk accounts
- **Chart**: banner with allergies, editable problem list, medications, allergies and immunizations; vitals trends; visits; labs (order, receive, review, release); messages; billing
- **Encounter**: pre-visit AI summary, SOAP note with AI draft and autosave, lab orders, e-prescribing with allergy alerts, E/M coding (99212 to 99215 with telehealth modifier 95) and ICD-10 diagnoses suggested from the chart, **sign and complete** which locks the note, sends the After Visit Summary and creates the invoice and insurance claim
- **Billing and claims**: charges, collections, insurance and patient A/R, charges by visit level, claim status, post payment, deny and resubmit
- **Activity log**: every sign-in, chart access and clinical action for your practice, with a tamper check on the log
- **Video visit**: WebRTC video with in-call chat, shared by both portals

## Mobile app

On a phone the platform switches to an app layout: a bottom tab bar with a **More** sheet,
dialogs as bottom sheets, tables that turn into cards, larger touch targets and safe-area
support for notched phones. It is a Progressive Web App: open the site and choose
**Add to Home Screen** (iPhone: Share menu; Android: browser menu or install prompt) to get
the Telecare icon and a full-screen app. Favicons and app icons are in `public/icons/`.

**Under the hood:** Node.js and Express, server-side sessions with automatic logoff, bcrypt
password hashing, two-step verification (TOTP), AES-256-GCM encryption at rest, a hash-chained
audit log, PostgreSQL or a JSON file for storage, WebSockets for live refresh and WebRTC
signaling. No build step and no native modules.

---

## Run it locally

Requires **Node.js 18 or newer**.

```bash
npm install
npm start
```

Open **http://localhost:4000**.

### Demo logins (password `Telecare#2026`)

| Role | Email | Notes |
|---|---|---|
| Doctor | `dr.shah@telecare.gd` | Shah Family Medicine: Marcus, Jamila, Ruth |
| Doctor | `dr.mitchell@telecare.gd` | Mitchell Internal Medicine: Denzil, plus Marcus by referral |
| Front desk | `admin@telecare.gd` | Nadia Joseph, Dr. Shah's practice only |
| Front desk | `admin.mitchell@telecare.gd` | Trevor Charles, Dr. Mitchell's practice only |
| Pharmacy | `pharmacy@telecare.gd` | Kezia Paul, St. George's Town Pharmacy |
| Pharmacy | `pharmacy2@telecare.gd` | Andre Lewis, Grand Anse Pharmacy |
| Patient | `marcus@demo.gd`, `jamila@demo.gd`, `ruth@demo.gd`, `denzil@demo.gd` | |

Doctors register with the licence verification code `TELECARE-STAFF` and pharmacies with
`TELECARE-PHARMACY` (change both with `STAFF_CODE` and `PHARMACY_CODE`). Front-desk accounts
cannot self-register: the practice doctor creates them under **My practice**. New passwords need
at least 12 characters with a letter and a number. To reset to the demo data, stop the server
and delete `data/db.json`.

## Try front desk to clinician

1. Window A: sign in as `admin@telecare.gd`. Window B: sign in as `dr.shah@telecare.gd`.
2. Admin: **Scheduling**, click an open slot under Dr. Kunal Shah, choose a patient (or register a new one), add a reason, **Book and notify clinician**.
3. Clinician: a notification appears and the visit is already on **Schedule**, tagged as booked by the front desk.
4. Admin: **Check in** the patient on the board; the clinician is told the patient is ready.

## Try a prescription across pharmacies

1. Sign in as `dr.shah@telecare.gd` in one window and `pharmacy@telecare.gd` and `pharmacy2@telecare.gd` in two others.
2. Doctor: **Schedule**, **Start visit**, add a prescription, **Send to pharmacies**. Both pharmacies get it instantly.
3. Pharmacy 1: **Dispense** one item. Pharmacy 2 sees it checked off, and cannot dispense it again.
4. Patient (`marcus@demo.gd`, **My health**, **Medications**) sees where it was dispensed.

## Try privacy between practices

* `dr.mitchell@telecare.gd` sees Denzil and (by referral) Marcus, but not Jamila or Ruth.
* `admin.mitchell@telecare.gd` cannot see Dr. Shah's patients or staff.
* As Dr. Shah, open Ruth, **Care team**, refer her to Dr. Mitchell: Dr. Mitchell gains access. End it: access stops.
* As a patient, open **Privacy & security** to see everyone who accessed the record.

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
3. **New + → Blueprint**, pick the repo. Render reads `render.yaml` and generates the secrets (`JWT_SECRET`, `DATA_ENCRYPTION_KEY`, verification codes). **Copy `DATA_ENCRYPTION_KEY` from Render's Environment tab into a password manager: without it the data cannot be decrypted.**
4. When the build finishes the platform is live on an `https://…onrender.com` address, so camera and video work.
5. Every push to GitHub redeploys automatically.

Free plan: the service sleeps after about 15 minutes idle (first load then takes up to a
minute), and its disk is temporary. To keep registered users and records, connect a free
Postgres database (see **Permanent storage** below).

---


## Permanent storage (PostgreSQL)

Without a database, the platform saves to `data/db.json`. That works locally, but on
Render's free plan the disk is wiped on every redeploy, restart or sleep, so registered
users disappear. Set a `DATABASE_URL` and everything is stored in PostgreSQL instead.
No other change is needed.

**Recommended: Neon (free, does not expire)**

1. Sign up at https://neon.com and create a project (for example `telecare`). Pick the
   region closest to your Render service (for example AWS US East).
2. On the project dashboard click **Connect** and copy the connection string. It looks like
   `postgresql://user:password@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require`
3. In Render, open your web service, then **Environment**, then **Add Environment Variable**:
   key `DATABASE_URL`, value the string from step 2. Save. Render redeploys automatically.
   (If you deploy with the Blueprint, Render asks for `DATABASE_URL` during setup.)
4. Check it worked: open `https://<your-app>.onrender.com/api/health`. It should show
   `{"ok":true,"storage":"postgres"}`. The Render log also prints `Storage: PostgreSQL`.

On first start the app creates its table (`telecare_state`) and loads the demo practice.
From then on, registrations, bookings, notes and payments survive restarts and redeploys.

Notes
- Neon's free plan includes 1 GB per project and pauses the database after 5 idle minutes;
  the first request after a pause takes a moment longer.
- Render's own free Postgres also works, but it is deleted 30 days after creation unless
  you upgrade, so use it only for short trials. Supabase or any Postgres 12+ also works.
- Keep the connection string secret. Never commit it to GitHub; it belongs only in Render's
  Environment settings.
- To start over with clean demo data, set `RESET_DEMO=true` for one deploy, then remove it.
- Locally you can test with Postgres too: `DATABASE_URL=postgres://user@localhost:5432/telecare npm start`

## Before real patients

The technical safeguards are built in (see [SECURITY.md](SECURITY.md)). A live clinical service
still needs what software cannot provide on its own: Business Associate Agreements with the
hosting providers (Render and Neon both require paid Scale plans for HIPAA), a risk analysis,
written policies and training, a TURN relay for video, real lab, pharmacy and payer
integrations, licence verification against the official registers, Grenada Data Protection
Act 2023 review, and a clinical safety review of every AI feature. The AI helpers in this build
are rule-based drafts that a clinician must review. **Never use real patient data on the free
demo deployment.**

## Project layout

```
telecare-platform/
├── server.js       API, access control, sessions, pharmacy network, WebSockets, WebRTC signaling
├── security.js     passwords, sessions, two-step verification, rate limits, security headers
├── db.js           storage (PostgreSQL or JSON file), encryption at rest, audit hash chain
├── SECURITY.md     HIPAA safeguard mapping and go-live checklist
├── seed.js         demo practices, staff, pharmacists, patients, visits, prescriptions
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
