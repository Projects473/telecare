# Telecare Grenada: Security and Privacy

This document maps the platform's controls to the **HIPAA Security Rule technical safeguards**
(45 CFR 164.312) and explains the access model. It also lists, honestly, what software cannot do
on its own. HIPAA compliance is a property of an *organisation* (its agreements, policies, training
and risk management), not of code alone. In Grenada, the Data Protection Act, 2023 also applies.

> **Do not put real patient information into the free demo deployment.** The free tiers of Render and
> Neon are not covered by a Business Associate Agreement (BAA). See "Before real patients" below.

---

## Who can see what (minimum necessary)

| Role | Can see | Cannot see |
|---|---|---|
| **Patient** | Their own record, visits, released results, prescriptions and pharmacy status, messages, bills, and **who opened their record** | Anyone else |
| **Doctor** | Patients on their **care team** only: their own patients plus patients **referred** to them (or opened with logged **emergency access**, 24 h) | Other doctors' patients, other practices' staff, billing of other practices |
| **Front desk** | Demographics, scheduling and billing for patients of **their own practice** | Clinical notes, diagnoses, results, messages, prescriptions, video rooms, other practices |
| **Pharmacist** | Every e-prescription in the network, with only what dispensing needs: patient name, DOB, sex, MRN, phone, allergies, prescriber | Charts, notes, diagnoses, results, messages, bills |
| **Doctor with a read-only file share** | That one patient's file (history, visits, results, prescriptions, documents) until the share expires (7 to 90 days) | Editing, prescribing, messaging the patient |
| **Platform owner** | Provider applications and their certificates, platform totals, email log, activity log | Any patient record, document or photo |
| **Doctor or pharmacy waiting for verification** | Their own application and uploaded certificates | Everything else |

* Each doctor runs a **practice**. Front-desk accounts are created **only by that practice's doctor**, belong to that practice, and are invisible to every other practice. Front-desk accounts cannot be self-registered.
* A patient's **care team** is their primary doctor plus active referrals. Referrals can be ended by the referring doctor, the referred doctor or the primary doctor, and access stops immediately.
* **All prescriptions go to the whole pharmacy network.** When one pharmacy dispenses an item it is checked off for every pharmacy, and a second dispense is refused. Pharmacies can flag "out of stock here" so others know to fill it.
* **Doctors and pharmacies are verified before access.** They upload a medical practice certificate or proof of pharmacy registration; the owner checks it with the council and must confirm that check before approving. Until then every other endpoint returns "waiting for verification". Revoking a doctor or pharmacy signs out them and all their staff immediately.
* **Staff are invited, not self-registered.** A doctor invites their front desk; a pharmacy manager invites their pharmacists. Invitations and password resets are single-use links (stored only as SHA-256 hashes) that expire after 7 days and 1 hour respectively. Only the organisation's owner can revoke or restore staff.
* **Uploaded documents and photos** are checked by their file signature (PDF, JPG, PNG, WEBP, HEIC only), size-limited, encrypted with the same AES-256-GCM key, and served only to people allowed to see them. Front desk sees only insurance cards and ID. Every view by someone other than the owner is audited and shown in the patient's access history.
* **Email is minimum necessary**: notifications say what happened and ask the person to sign in. No diagnoses, results, medicines or message text are ever emailed, and sign-in links are removed from the owner's email log.
* Every endpoint enforces these rules on the server. Hiding a button is never the control.

## Technical safeguards (164.312)

| Requirement | How the platform meets it |
|---|---|
| **(a)(2)(i) Unique user identification** | Every person has their own account; no shared logins. Every action is attributed to a user ID in the audit log. |
| **(a)(2)(ii) Emergency access procedure** | "Break-glass" access: a doctor enters the exact MRN and date of birth plus a clinical reason. It lasts 24 hours, is flagged in the audit log, alerts the patient's own doctor, and is shown to the patient. |
| **(a)(2)(iii) Automatic logoff** | Sessions end after **15 minutes** of inactivity (warning at 14) and after **12 hours** regardless. Background live updates do not count as activity. Session cookies are cleared when the browser closes. Signing out revokes the session on the server. |
| **(a)(2)(iv) Encryption and decryption** | With `DATA_ENCRYPTION_KEY` set, the whole data store is sealed with **AES-256-GCM** before it is written to disk or the database. The server refuses to start with the wrong key rather than overwrite data. Local data files are written with owner-only permissions. |
| **(b) Audit controls** | Append-only log of sign-ins, failed sign-ins, lockouts, chart and record access, every clinical, scheduling, billing and dispensing action, referrals, emergency access, and **denied access attempts**. Each practice sees its own trail, each pharmacy its own, each patient who accessed their record. |
| **(c)(1) Integrity** | GCM authenticates the stored data (any tampering fails decryption). The audit log is a **SHA-256 hash chain**: editing or deleting any entry is detected and shown on the Activity page. Signed visit notes are locked. |
| **(d) Person or entity authentication** | Passwords: at least 12 characters with a letter and a number, common and personal passwords blocked, hashed with **bcrypt (cost 12)**. **Account lockout** after 5 failures (15 min) plus per-network rate limits. Optional or required **two-step verification (TOTP)** with replay protection. Staff and invited patients set their own password through a one-time link. Doctors and pharmacies are approved by the owner after certificate checks. Password changes, resets, lockouts and two-step changes are emailed to the account holder. |
| **(e) Transmission security** | HTTPS enforced in production (HTTP redirects), **HSTS**, secure, HttpOnly, SameSite=Strict cookies, secure WebSockets (wss), origin checks on every change and on WebSocket connections. Video is peer-to-peer WebRTC (DTLS-SRTP encrypted). |

### Closed beta controls (v5.33)
* Every self sign-up accepts the beta confidentiality and copyright notice (versioned, with proof of acceptance) and waits for owner approval before any access.
* Account watermark on every screen, concurrent-device limit, new-device sign-in alerts, per-account request limits with scraping alerts, sign-up bot checks, and search-engine blocking.

### Additional hardening
* **Content Security Policy** (no inline or third-party scripts), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, restrictive `Permissions-Policy`.
* **CSRF protection**: SameSite=Strict cookie plus same-origin checks on all state-changing requests.
* API responses are `Cache-Control: no-store`; the offline cache never stores API data.
* Request size limits, input length limits, generic error messages (no stack traces or data in errors), no patient data written to server logs.
* Unknown-email sign-ins take the same time as real ones (no account discovery by timing).
* Patients can **download their full record** (right of access) and see an **access history**.

## Configuration

| Variable | Purpose |
|---|---|
| `DATA_ENCRYPTION_KEY` | Turns on encryption at rest. Long random value. **If you lose it, the data cannot be recovered.** Store it in a password manager. |
| `JWT_SECRET` | Signs short-lived sign-in challenges. Required in production. |
| `REQUIRE_MFA` | `off` (default), `staff` (doctors, front desk, pharmacists must use two-step), or `all`. Use `staff` or `all` for any pilot. |
| `DATABASE_URL` | PostgreSQL storage. Required to keep data on hosts with temporary disks. |
| `OWNER_EMAIL`, `OWNER_NAME` | Creates the real owner account with a one-time set-password link. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email delivery (TLS 1.2+ enforced). Use a provider that signs a BAA for live use. |
| `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | Video relay for mobile networks. |
| `SESSION_IDLE_MINUTES` | Automatic logoff period (default 15). |
| `NODE_ENV=production` | Enforces HTTPS redirects and required secrets. |

## Before real patients (what code cannot do)

1. **Business Associate Agreements** with every vendor that stores or transmits patient data:
   * Render: HIPAA-enabled workspace, which requires the **Scale or Enterprise plan** (about 20% extra on usage; free instances are not allowed).
   * Neon: **HIPAA support on the Scale plan**, with the BAA accepted in organisation settings.
   * A TURN relay for video, any email or SMS provider, and any AI service, all under BAAs.
2. **Risk analysis and risk management plan** (164.308(a)(1)), with a named **security officer** and **privacy officer**.
3. **Written policies**: access approval and removal, sanctions, incident response and **breach notification**, contingency and backups, device and media controls, and audit-log review.
4. **Workforce training** before anyone touches patient data.
5. **Backups and disaster recovery** tested regularly (for example Neon point-in-time restore).
6. **Retention**: export the audit log regularly. HIPAA documentation must be kept for 6 years; the in-app log keeps the most recent 50,000 events.
7. **Independent penetration test** and code review before go-live.
8. **Licensing**: write down the verification procedure (who checks, how, how often licences are re-checked) and, when available, connect to the Grenada Medical and Dental Council and pharmacy registers directly.
11. **Demo accounts**: on any deployment that will hold real data, change or disable every demo account (or remove the demo seed from `seed.js`), and create the real owner with `OWNER_EMAIL`.
9. **Grenada Data Protection Act, 2023**: confirm registration, lawful basis, cross-border transfer rules (the hosting is outside Grenada) and data-subject rights with legal counsel.
10. **Production database design**: move from the single encrypted document to per-record tables with row-level security once volumes grow.

The demo uses shared, published passwords and fictional data. That is appropriate for a demonstration and never for real care.
