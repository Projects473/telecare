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

## Booking a visit (patients)

1. **Who and what.** The visit can be for the patient or for someone in their care. For someone else, the patient enters their name, relationship, age (in months for babies) and sex. The patient then picks one of 11 concerns, describes it, and can add up to 4 photos.
2. **Check-in.** Questions on how long it has lasted and how bad it is, then red-flag questions for the chosen concern. Extra questions depend on age and sex: babies under 3 months, children, adults 65 and over, and possible pregnancy.
   - **Emergency answers:** booking stops and the patient is told to call 911.
   - **Urgent answers:** the visit is flagged "needs care today".
   - **Last questions:** allergies (common medicines and foods, or anything else) and current medicines.
3. **Doctor and time.** The patient chooses a video visit or a home visit. Telecare suggests a doctor for the concern, matching the specialty (and a paediatrician for children), then the soonest free time. The patient's preferred doctor is always shown beside the suggestion, and any doctor can be chosen.
   - **Only real working times are offered.** Patients see a doctor's times only inside that doctor's working hours, outside their break and never during their time off (see below).
   - **Home visits:** one hour each, inside the doctor's working hours, at an address the patient enters.
   - **Doctor settings:** each doctor turns home visits on or off and sets a call-out fee and coverage area in **My fees**.
4. **Review.** A summary of the booking, the fees and the estimated cost.

Allergies patients report for themselves are added to their record and marked "Reported by patient". Allergies reported for someone else stay with that visit only.

**Medical history.** In **My health**, patients record their blood type, illnesses, current medicines, allergies, family history, operations, smoking, alcohol and pregnancy. They can also upload past records. Doctors see this in the chart, and it is included in the FHIR record (blood type as LOINC 882-1, family history as FamilyMemberHistory).

## Diagnosis codes: ICD-9-CM, ICD-10 and ICD-11 (v5.35)

* **Stored in WHO ICD-10 (2019),** the version Grenada reports to WHO. All 12,246 WHO ICD-10 codes can be searched, not only the common list.
* **ICD-9-CM** (version 32, the final release): every ICD-10 code carries its ICD-9-CM equivalent from the CMS General Equivalence Mappings, marked "approx." where the match is not exact. Doctors can search in ICD-9-CM; the choice is saved as the matching ICD-10 code.
* **ICD-11 (WHO MMS):** switched on by adding WHO's official mapping tables to the `icd` folder: `10To11MapToOneCategory.txt` and `11To10MapToOneCategory.txt` (ICD-11 browser, Info tab, "ICD-10 / ICD-11 mapping tables"). Until then ICD-11 shows as "not switched on".
* **Each doctor chooses** the system they search and read in (Profile, Diagnosis codes, or the switch on the diagnosis picker). `ICD_SYSTEM` sets the default for everyone (9, 10 or 11; default 10).
* **FHIR export** sends each diagnosis in ICD-10, ICD-11 (when on) and ICD-9-CM (exact matches only). FHIR import accepts any of the three.
* Older Telecare codes R51.9 and M54.50 (US ICD-10-CM spellings) are read as WHO R51 and M54.5.

## Closed beta protection (v5.33)

* **Beta notice.** Everyone who signs up must tick that they agree to the *Telecare Beta: Confidentiality and Copyright Notice* (text in `beta.js`). The version, time, a hashed network address and the browser are kept with the account as proof. Invited staff agree on their first sign-in. To change the notice, edit `beta.js` and raise `TERMS.version`; everyone is asked to agree again.
* **Owner verification.** New patients wait on a "Thanks for signing up" screen until the owner approves them under **Beta sign-ups**. No doctor can see them and nothing is set up until then. Doctors and pharmacies are verified under **Applications**, as before. The owner can decline, revoke (signs them out everywhere) and restore. The beta is capped at `BETA_CAP` testers (default 100).
* **Welcome messages.** The first sign-in after approval shows a welcome window with the name used at sign-up. Every later sign-in shows "Welcome back, <name>". Accounts that existed before v5.33 get the welcome back only.
* **Product protection.** Faint watermark with the account's email, ID and date on every signed-in screen (and on print-outs); copyright notices on the sign-in page, in the app and in every code file; search engines blocked (`robots.txt`, `X-Robots-Tag`); bot checks on sign-up (hidden field, minimum time, no throwaway email addresses); at most `MAX_SESSIONS` devices signed in per account (default 3, the oldest is signed out); an email to the account holder on any sign-in from a new device; accounts making more than `USER_RATE_PER_MIN` requests a minute (default 240) are slowed down, logged and reported to the owner as possible scraping.
* **Suspend, revoke, restore (v5.34).** In **All users** (and on Beta sign-ups) the owner can suspend any account for 1, 7, 14 or 30 days or until restored, revoke it, or restore it. A reason is required, the person is signed out everywhere at once, told by email, and shown a suspended or revoked screen. Nothing is deleted. Suspended or revoked doctors disappear from booking lists. The owner cannot suspend their own account.
* **Settings:** `BETA_APPROVAL=off` lets patients in without approval, `BETA_TERMS_ALL=on` also asks existing accounts to agree to the notice, `WATERMARK=off` hides the watermark.

## Demo accounts for Kensuke (partner review)

Four accounts are added the first time this version starts (never twice, never overwritten): a doctor with his own practice (Kensuke Demo Practice), a patient of that doctor, a pharmacy (Kensuke Demo Pharmacy) and a platform admin with the owner role. All four share one password, given to the owner separately; only its hash is in the code. The admin account must choose a new password at first sign-in. To remove them, disable the four accounts from the owner console.

## Doctor working hours and time off

Each doctor sets their own availability in **Hours & time off** (Practice menu):

- **Weekly hours:** for each day, whether they work, a start and end time, and an optional break (for example lunch). "Copy Monday to Tuesday to Friday" fills a standard week in one click. Until a doctor saves hours, the default is every day, 9 am to 8 pm.
- **Time off:** block whole days or a date range (vacation, a conference, a sick day), or part of a single day (for example 2 pm to 4 pm). An optional note, such as "Vacation", is seen only by the doctor and their front desk; patients just see that the doctor is unavailable. Time off can be removed at any time to reopen bookings.
- **Booked visits are never cancelled automatically.** If new hours or time off would cover visits already booked, the doctor sees a list of them and confirms. The front desk is then notified (in the app and by email) to move or cancel those visits.

The rules are enforced on the server, so a booking or a reschedule outside a doctor's hours, during their break or during time off is refused even if someone bypasses the app. The front-desk scheduling board shows each doctor's hours, with breaks, days off and time off shaded, and the doctor's own schedule shows a banner on days they have blocked off. All times are Grenada time (AST, UTC-4).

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
| `DEMO_DATA` | production | `false` makes an empty database start empty instead of loading the fictional demo practice. Always `false` in production |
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

## Linking with other EHR systems (HL7 FHIR R4)

Telecare speaks **HL7 FHIR R4 (4.0.1)**, the standard used by Epic, Oracle Health (Cerner),
athenahealth, OpenMRS and national health record systems. Linking works both ways.

**Sending records out.** The owner opens **Connected systems** and connects a system. Telecare shows
a client ID and secret once; give them to that system's administrator through a secure channel.
The system gets a one-hour token with the OAuth 2.0 client credentials grant, then reads the FHIR API.

| Address | What it is |
|---|---|
| `/fhir/R4/metadata` | CapabilityStatement (public) |
| `/fhir/R4/auth/token` | Token endpoint (`client_secret_basic` or `client_secret_post`) |
| `/fhir/R4/Patient`, `/Patient/[id]`, `/Patient/[id]/$everything` | Search by `identifier` (MRN), `name`, `family`, `given`, `birthdate`, `gender` |
| `/fhir/R4/[Type]?patient=[id]` | Encounter, Condition, AllergyIntolerance, MedicationStatement, MedicationRequest, Immunization, Observation (`category=vital-signs` or `laboratory`), DiagnosticReport |
| `/fhir/R4/Practitioner` | Doctors who treat a sharing patient |

- **Consent first:** a system sees only patients who switched on sharing with it in **Privacy & security**, and patients can switch it off at any time.
- **Read only:** the API can't change anything.
- **Reviewed results only:** lab results leave Telecare only after the doctor has reviewed and released them.
- **Logged:** every read is written to the audit log and appears in the patient's "Who has accessed your record".
- **Coding:** conditions use ICD-10; vital signs and lab results use LOINC with UCUM units; vaccines use CVX where known.

**Bringing records in.** A doctor on the care team opens a chart and clicks **Import records**. The records can come from either:

- **A FHIR file:** a Bundle or a single resource in JSON, for example a MyChart or athenahealth export, or the patient's own download.
- **A connected system:** the owner has saved that system's FHIR address and access token.

The doctor previews everything and ticks what to add. How the import behaves:

- **Duplicates:** items already in the chart start unticked.
- **Skipped records:** resolved conditions and past medicines are left out.
- **Units:** pounds and mg/dL are converted.
- **Wrong patient:** a warning appears if the name or date of birth doesn't match the chart.
- **Labels:** imported entries are labelled with their source.
- **Results:** imported results arrive as "to review", so the doctor releases them to the patient like any other result.

**Patients' own copy.** Patients can download their whole record as a FHIR file from **Privacy & security**, and take it to any provider.

Before connecting a real system, sign a data-sharing agreement (and a BAA where HIPAA applies) with its owner.

## Going live

See [deploy/LAUNCH-GUIDE.md](deploy/LAUNCH-GUIDE.md) for production hosting (Render HIPAA workspace, or everything on
AWS) and [deploy/RUNBOOK.md](deploy/RUNBOOK.md) for running it. Only **one copy** of the app may run against a database:
the working data lives in memory, so a second copy would overwrite the first. A copy that finds a newer copy has taken
over the database stops saving and shuts down.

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

## Hospital network

A hospital signs in on the normal sign-in screen (there is no separate hospital tab). Its accounts belong to one
hospital organisation, and each role sees something different. The server enforces this, not just the menus:
hospital administrators, nurses and IT staff can only reach their own endpoints, and hospital admissions staff
can only reach booking endpoints.

| Role | Sees and does | Never sees |
|---|---|---|
| Hospital administrator | Network overview; facilities and the tests each offers; partner facilities; adds doctors, nurses, pharmacists, admissions and IT staff; roles, facilities, disable, reset links; staff activity | Patient records (activity hides patient details) |
| Doctor | The normal doctor workspace; nurses' notes; orders tests, scans and procedures; writes reports | Other hospitals' patients |
| Nurse | Schedule and check-in; nursing chart; the full medical record and its PDF (read only); vitals; nursing notes; tests and scans list, completes dialysis, blood test and therapy sessions | Billing |
| Pharmacist (government pharmacy) | Every prescription from the hospital's doctors (and only those); those patients' full medical record (read only) | Private doctors' prescriptions |
| Admissions | Appointments, check-in, registration, booking tests and scans (including from outside referrals) | Medical records, results, documents, billing |
| IT support | System status; staff accounts (unlock, reset two-step, sign out, reset links); sign-in log; connected systems; errors the app recorded; problem reports to the platform owner | Any patient information |

**Prescriptions.** A hospital doctor's prescriptions go to the hospital's government pharmacy only. Private doctors'
prescriptions go to the private pharmacy network as before; the government pharmacy is not offered to them.

**Tests, scans and procedures** (`procedures.js`): X-ray, ultrasound, CT, MRI, mammogram, ECG, echocardiogram,
stress test, blood tests, haemodialysis, endoscopy and physiotherapy. Any doctor can order one at a facility
that offers it; the patient or the hospital's admissions team picks a free time (dialysis and physiotherapy can
be booked as a series); a doctor writes the report for scans, heart tests and procedures; the ordering doctor and
the patient are told. Results and images appear in the health file and its PDF.

**Problem reports.** Hospital IT staff report bugs to the platform owner (Owner console > Problem reports, with
email). The app also records its own errors (browser and server, never record contents) for IT and the owner.

On the beta (`DEMO_DATA` not `false`) a demo network is added at start-up: 4 hospitals, 6 district health centres,
29 medical stations, a partner, 14 doctors across 14 specialties, nurses, a government pharmacy and pharmacist,
admissions, IT, demo bookings and five synthetic scan images (`demo-scans/`, clearly marked as demo images, not
real patients). Demo hospital accounts use `@ghn.telecare.gd` addresses, never receive email, and share one
password given to the owner separately (only its hash is in the code). Production (`DEMO_DATA=false`) starts with
no hospital.

## Project layout

```
telecare-platform/
├── schedule.js     doctor working hours and time off (booking rules)
├── server.js       API, access control, verification, notifications, files, WebSockets, video signalling
├── mailer.js       privacy-safe email (Brevo API or SMTP)
├── video.js        video providers: LiveKit access passes, Daily rooms and tokens
├── procedures.js   tests, scans and procedures: catalogue, free times, orders, reports
├── demo-scans/     synthetic demo scan images for the beta (not real patients)
├── hospital.js     hospital network: administrator, nurses, IT support, facilities and partners
├── fhir.js         HL7 FHIR R4: API for connected systems, patient consent, import into charts
├── filepdf.js      the health file as a PDF
├── Dockerfile      container image for AWS
├── deploy/         production launch guide, runbook, Render and AWS (Terraform) setups
├── security.js     passwords, two-step verification, rate limits, security headers
├── db.js           storage (PostgreSQL or file), encryption at rest, encrypted file store, audit hash chain
├── seed.js         fictional demo data
├── reference.js    visit codes, ICD-10, lab panels, insurers
├── SECURITY.md     HIPAA safeguard mapping and go-live checklist
├── render.yaml     Render blueprint
└── public/
    ├── index.html, styles.css
    ├── app.js      patient portal, clinician workspace, front desk, pharmacy, video
    ├── hospital.js hospital administrator, nurse, admissions and IT support workspaces
    ├── care.js     tests and scans, full record for nurses and the government pharmacy, problem reports
    ├── hours.js    doctor working hours and time off page
    ├── portal.js   sign-in and registration, verification, owner console, profiles, documents, files, fees, staff
    └── manifest.webmanifest, sw.js, icons/   installable app
```

## Before real patients

See [SECURITY.md](SECURITY.md). In short: Business Associate Agreements with every host
(Render and Neon need paid plans for HIPAA), a TURN relay, an email provider under a BAA,
a risk analysis, written policies and training, Grenada Data Protection Act 2023 review, and an
independent security test. **Never put real patient data on the free demo deployment.**
