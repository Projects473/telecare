# Telecare Grenada: Telemedicine Platform (v5)

A telemedicine platform in the style of Epic MyChart (patients) and athenahealth (doctors and
practices), with a shared e-prescription network for pharmacies and an owner console for the
platform operator. Node.js and Express, PostgreSQL or a local file for storage, video visits through LiveKit or Daily (or built-in WebRTC).

## Who uses it

| Role | What they do |
|---|---|
| **Platform owner** | Reviews doctor and pharmacy applications, checks certificates with the councils, approves, sends back, revokes and restores access. Sees platform-wide numbers, system health, every email sent and the full activity log. Cannot open patient records. |
| **Doctor** | Registers with a council number and a medical practice certificate, then waits for approval. Once approved: schedule, inbox, charts, video visits, e-prescribing, labs, **patient files** (open, print, share read-only or refer), **own fee schedule**, and invites or removes their own front-desk staff. |
| **Front desk** | Invited by their doctor. Scheduling, registration, insurance and ID documents, billing and claims for that practice only. No clinical data. |
| **Pharmacy (manager)** | Registers the pharmacy with its registration number and proof of registration, then waits for approval. Once approved: receives every e-prescription in the network, dispenses, and invites or removes the pharmacists who work there. |
| **Pharmacist** | Invited by their pharmacy. Sees prescriptions and allergies only. |
| **Patient** | Registers without certification and picks a doctor (with the doctor's consultation fee shown). Books and joins video visits, messages, results, refills, billing, **uploads insurance cards, ID and records**, and has a **health file** with their full history. |

Every user can add a **profile photo**. A patient's photo is visible only to the patient and
their care team. Patients can never see other patients.

## Notifications

Every workflow (bookings, reschedules, cancellations, check-ins, messages, results, refills,
prescriptions sent and dispensed, referrals and file shares, emergency access, statements,
payments, approvals, staff invitations, password changes) creates:

1. an in-app notification (bell in the header, live pop-up), and
2. an email to the person's registered address.

Emails never contain diagnoses, results, medicines or message text. They say what happened and
ask the person to sign in. Users can switch off non-security emails in **Profile**.

Without email settings, emails are recorded in the owner's **Email log** but not delivered.

## Run it locally

Requires Node.js 18 or newer.

```bash
npm install
npm start
```

Open http://localhost:4000. The first start creates a demo practice with fictional people.
Demo sign-ins are kept out of the app and this README; ask the platform owner for them.
To reset to the demo data, stop the server and delete the `data/` folder.

## Deploy on Render

1. Push this folder to GitHub (everything except `node_modules/` and `data/`).
2. In Render, create a **Web Service** from the repo (or **New + → Blueprint**, which reads `render.yaml`).
   Build `npm install`, start `npm start`.
3. Add the environment variables below in **Environment**, then save. Render redeploys.

| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | yes | `production`: forces HTTPS and required secrets |
| `JWT_SECRET` | yes | Any long random value |
| `DATA_ENCRYPTION_KEY` | yes | Encrypts all data at rest (AES-256-GCM). **Keep a copy in a password manager. If it is lost, the data cannot be read.** |
| `DATABASE_URL` | yes, to keep data | PostgreSQL connection string (Neon, Supabase, Render Postgres). **Without it, every account registered on the live site is lost when Render restarts or redeploys.** |
| `OWNER_EMAIL`, `OWNER_NAME` | recommended | Creates the real owner account on first start and emails (or logs) a one-time link to set its password |
| `BREVO_API_KEY`, `MAIL_FROM` | for email (free plan) | Brevo's email API. Use this on Render's free plan, which blocks outgoing SMTP. `MAIL_FROM` must be a sender verified in Brevo, e.g. `Telecare Grenada <gregghosten@gmail.com>` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | for email (paid hosting) | Any SMTP provider: Google Workspace (app password), Microsoft 365, Zoho, Brevo, Resend, Postmark, Mailgun. Port 587 (STARTTLS) or 465. `MAIL_FROM` e.g. `Telecare Grenada <no-reply@yourdomain.gd>` |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | recommended for video | LiveKit Cloud (free Build plan, no card, 5,000 minutes a month). From cloud.livekit.io → your project → Settings → API keys. Telecare keeps its own call screen and LiveKit carries the video, relaying it on mobile data and strict networks. Each visit is its own room and only that visit's patient and doctor get a 3-hour pass. Takes priority over Daily |
| `DAILY_API_KEY` | recommended for video | Daily (daily.co) video visits. Each appointment gets its own private room, only that visit's patient and doctor can enter, and rooms expire 3 hours after opening. Without it, Telecare's own WebRTC video is used. For real patients, Daily's HIPAA add-on (BAA) is required |
| `TURN_CREDENTIALS_URL` | for video on mobile data | A Metered TURN credentials URL, `https://YOURAPP.metered.live/api/v1/turn/credentials?apiKey=KEY` (free account, 20 GB a month). Lets calls connect when either side is on mobile data or a strict network |
| `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | optional | Any fixed TURN server instead. For real patients, use a relay under a BAA |
| `REQUIRE_CERTIFICATES` | at launch | `true` makes the council or pharmacy registration number and certificate upload required. Leave unset during the beta (they are optional) |
| `SAMPLE_DATA` | optional | Beta: new patients, and doctors and pharmacies when approved, get made-up sample data so their dashboards are not empty (existing empty accounts get it once at startup). Set to `false` to turn off |
| `REQUIRE_MFA` | optional | `off`, `staff` or `all`. Use `staff` for any pilot |
| `PUBLIC_URL` | optional | Your public address, used in email links. Render's address is used automatically |
| `SESSION_IDLE_MINUTES` | optional | Automatic sign-out (default 15) |

### Keeping registered users (PostgreSQL)

Render's free disk is temporary. Set `DATABASE_URL` and everything (accounts, records,
uploaded documents and photos) is stored in PostgreSQL instead.

1. At https://neon.com create a project in the region nearest your Render service.
2. **Connect** → copy the connection string (`postgresql://…?sslmode=require`).
3. Render → your service → **Environment** → **Add from .env** → paste one line:
   `DATABASE_URL=postgresql://…` → **Save**. (Rows with an empty value are dropped by Render, so paste the key and value together.)
4. Check `https://<your-app>.onrender.com/api/health` shows `"storage":"postgres"`. The owner
   dashboard's **System health** card also turns green.

Keep the connection string secret: only in Render, never in GitHub or chat.

## Verifying doctors and pharmacies

1. A doctor registers with their Grenada Medical and Dental Council number and uploads a
   practice certificate. A pharmacy registers with its registration number and uploads proof.
2. They land on a **waiting screen** where they can upload more documents. Nothing else is available.
3. The owner is notified and opens **Applications**, views the document, checks it with the
   council, ticks the confirmation and approves, or sends it back with a note.
4. The applicant is emailed. Approved accounts get full access; sent-back accounts see the note
   and can resubmit.
5. The owner can **revoke** access at any time (the doctor or pharmacy and all their staff are
   signed out at once) and **restore** it later. Patients' records are never deleted.

## Project layout

```
telecare-platform/
├── server.js       API, access control, verification, notifications, files, WebSockets, video signalling
├── mailer.js       privacy-safe email (Brevo API or SMTP)
├── video.js        video providers: LiveKit access passes, Daily rooms and tokens
├── security.js     passwords, two-step verification, rate limits, security headers
├── db.js           storage (PostgreSQL or file), encryption at rest, encrypted file store, audit hash chain
├── seed.js         fictional demo data
├── reference.js    visit codes, ICD-10, lab panels, insurers
├── SECURITY.md     HIPAA safeguard mapping and go-live checklist
├── render.yaml     Render blueprint
└── public/
    ├── index.html, styles.css
    ├── app.js      patient portal, clinician workspace, front desk, pharmacy, video
    ├── portal.js   sign-in and registration, verification, owner console, profiles, documents, files, fees, staff
    └── manifest.webmanifest, sw.js, icons/   installable app
```

## Before real patients

See [SECURITY.md](SECURITY.md). In short: Business Associate Agreements with every host
(Render and Neon need paid plans for HIPAA), a TURN relay, an email provider under a BAA,
a risk analysis, written policies and training, Grenada Data Protection Act 2023 review, and an
independent security test. **Never put real patient data on the free demo deployment.**
