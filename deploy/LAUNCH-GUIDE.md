# Telecare Grenada: launch guide

How to take Telecare from the free beta to secure hosting for real patients. The beta stays where it is
(Render free plan, Neon free plan, LiveKit free account, Brevo) and keeps its made-up data. Production is built
separately, starts empty, and only ever holds real patients.

| Option | What it is | About per month |
|---|---|---|
| **A** | Render HIPAA workspace + Neon + LiveKit Cloud + Amazon SES | $1,075 |
| **A2** | As A, with LiveKit's free startup programme (if approved) | $575 |
| **B** | Everything on AWS, your own video server | $255 to $315 |
| **B2** | Everything on AWS, LiveKit Cloud for video | $660 to $695 |

Details and assumptions are in *Telecare-Grenada-Hosting-Costs.pdf*.

---

## Part 1. Before any option

1. **Buy the domain**, for example `telecaregrenada.com`. Any registrar works (Namecheap, GoDaddy, Cloudflare).
2. **Create an AWS account**, even for Option A, because email goes through Amazon SES under AWS's agreement.
   - Turn on two-step sign-in (MFA) for the main "root" login, then stop using it day to day.
   - In **IAM Identity Center**, create your own administrator user and sign in with that from now on.
   - In **Billing > Budgets**, create a monthly budget with an email alert (for example $400 for Option B).
3. **Accept AWS's HIPAA agreement**: AWS console > **AWS Artifact** > **Agreements** > *AWS Business Associate
   Addendum* > accept. It is free and covers every AWS service used here.
4. **Know the one-copy rule.** Telecare keeps its working data in memory and saves it to the database, so exactly
   one copy of the app may run. Both setups below run one copy, and the app now refuses to save (and shuts itself
   down) if a newer copy takes over the database. Never raise the number of instances; give the one copy more
   CPU and memory instead.
5. **Plan for the encryption key.** `DATA_ENCRYPTION_KEY` encrypts all patient data inside the database. Store a
   copy in a password manager (1Password, Bitwarden) the day you launch. If it is lost, the data cannot be read,
   by anyone, ever.

---

## Part 2. Options A and A2: Render, Neon, LiveKit Cloud, Amazon SES

### A1. Render: HIPAA workspace
1. Render dashboard > create a **new workspace** for production (keep the beta workspace as it is).
2. Upgrade it to the **Scale** plan, then **Workspace settings > HIPAA** > enable, and sign Render's BAA.
   Expect a 20% surcharge on usage in that workspace.

### A2. Neon: production database
1. Create a **new project** called `telecare-production`, region **AWS US East (N. Virginia)**.
2. Upgrade the organisation to the **Scale** plan. In organisation settings, enable **HIPAA** and accept the BAA,
   then enable HIPAA on the project.
3. **Connect** > copy the **pooled** connection string (`postgresql://...?sslmode=require`). Keep it for step A5.

### A3. LiveKit Cloud: production video
1. Create a **new project** for production (don't reuse the beta project).
2. Either upgrade to the **Scale** plan ($500 a month) or apply for the **startup programme**, and ask LiveKit for
   their BAA (LiveKit decides whether to approve it).
3. **Settings > API keys > Create key**. Copy the URL (`wss://...livekit.cloud`), API key and API secret.

### A4. Amazon SES: email
1. AWS console > **Amazon SES** > region **US East (N. Virginia)** > **Identities > Create identity** > *Domain* >
   your domain. Turn on **Easy DKIM** and a custom **MAIL FROM** domain (`mail.yourdomain`).
2. Add the DNS records SES shows (three DKIM CNAMEs, an MX and a TXT for MAIL FROM) at your domain's DNS. Also add
   a DMARC record: name `_dmarc`, type TXT, value `v=DMARC1; p=quarantine; rua=mailto:you@yourdomain`.
3. **Account dashboard > Request production access** (see "SES production access" in Part 4 for what to write).
4. **SMTP settings > Create SMTP credentials**. Copy the SMTP user name and password (shown once).

### A5. Deploy on Render
1. In the HIPAA workspace: **New > Blueprint** > repository `Projects473/telecare` > blueprint file
   `deploy/render/render.production.yaml`.
2. Fill in the values it asks for:
   - `DATABASE_URL`: Neon string from A2
   - `PUBLIC_URL`: `https://yourdomain`
   - `OWNER_EMAIL` and `OWNER_NAME`
   - `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`: from A3
   - `SMTP_USER` and `SMTP_PASS`: from A4
   - `MAIL_FROM`: `Telecare Grenada <no-reply@yourdomain>`
3. After it deploys: **Settings > Custom domains** > add your domain, and create the DNS records Render shows.
4. **Environment** > reveal `DATA_ENCRYPTION_KEY` > copy it into your password manager.

Then continue with Part 4.

---

## Part 3. Options B and B2: everything on AWS

Everything is described as code in `deploy/aws` (Terraform / OpenTofu), so it can be reviewed, repeated and
rebuilt. What gets created:
- **Network:** a private network for the app and database, with only the load balancer and video server reachable
  from the internet.
- **App:** one Telecare container behind an HTTPS load balancer with a web firewall.
- **Database:** PostgreSQL with a standby copy, 14 days of backups and verified encrypted connections.
- **Encryption and secrets:** encryption keys you control, and secrets in AWS Secrets Manager.
- **Security records:** an activity record kept six years, threat detection, and alarms emailed to you.
- **Video and email:** for B, your own LiveKit video server with automatic security updates; SES email.

### B1. On your computer (once)
- Install the **AWS CLI** and **OpenTofu** (or Terraform 1.6+).
- Sign in: `aws configure sso` (use your IAM Identity Center user from Part 1), then `aws sts get-caller-identity`
  to check.

### B2. A safe place for the Terraform state (once)
The state file holds secrets, so keep it in a private, encrypted bucket. Replace `CHANGE-ME` with something unique:
```
aws s3api create-bucket --bucket telecare-terraform-state-CHANGE-ME --region us-east-1
aws s3api put-bucket-versioning --bucket telecare-terraform-state-CHANGE-ME --versioning-configuration Status=Enabled
aws s3api put-bucket-encryption --bucket telecare-terraform-state-CHANGE-ME --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws s3api put-public-access-block --bucket telecare-terraform-state-CHANGE-ME --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```
Then in `deploy/aws/versions.tf`, uncomment the `backend "s3"` block and put in the bucket name.

### B3. Settings
```
cd deploy/aws
cp terraform.tfvars.example terraform.tfvars     # then edit it: domain, emails, video_mode
```
- **Option B:** `video_mode = "selfhost"`.
- **Option B2:** `video_mode = "cloud"` and your LiveKit Cloud URL. LiveKit Cloud must be on the Scale plan (or
  startup programme) with a signed BAA. Put the key and secret in your terminal, not in a file:

```
export TF_VAR_livekit_cloud_api_key=...
export TF_VAR_livekit_cloud_api_secret=...
```

### B4. Build it (two stages, because of DNS)
```
tofu init
tofu apply -target=aws_route53_zone.main          # creates your DNS zone first
tofu output name_servers
```
At your domain registrar, replace the name servers with the four shown. This can take a few minutes to a few hours.
Check with `dig NS yourdomain +short`. When it shows the AWS name servers:
```
tofu apply                                          # everything else (about 20 minutes)
tofu output -raw data_encryption_key               # copy into your password manager NOW
tofu output github_deploy_role_arn
```
The app shows as unhealthy until the first image is deployed in B5. That is expected.

### B5. Automatic deploys from GitHub
1. Make sure the repository contains `Dockerfile`, `.dockerignore` and `.github/workflows/deploy-aws.yml`. On a Mac,
   folders starting with a dot are hidden in Finder, so the easiest way to add the workflow is GitHub > **Add file >
   Create new file**, name it `.github/workflows/deploy-aws.yml`, and paste the file's contents.
2. GitHub > repository **Settings > Secrets and variables > Actions > Variables** > **New repository variable**:
   `AWS_DEPLOY_ROLE_ARN` = the value from `tofu output github_deploy_role_arn`.
3. **Actions** tab > **Deploy to AWS** > **Run workflow**. From now on, every change to `main` deploys by itself.
   Each deploy causes about a minute of "service unavailable" while the old copy stops and the new one starts, so
   deploy outside clinic hours.

### B6. Email and alarms
1. Request **SES production access** (Part 4).
2. Open the email from AWS Notifications and click **Confirm subscription**, or you won't receive alarms.

### B7. Check the video server (Option B)
- `https://livekit.yourdomain` should answer `OK` within about 10 minutes of B4 (it needs DNS to issue its
  certificate).
- Make a test call between two phones on **mobile data**, not Wi-Fi, to prove the relay works.
- To get a secure console on the server (no SSH needed): AWS console > **EC2 > Instances > telecare-video >
  Connect > Session Manager**. The setup log is in `/var/log/livekit-setup.log`.

Then continue with Part 4.

---

## Part 4. Every option: before opening to the public

1. **Owner account.** On first start, Telecare emails `OWNER_EMAIL` a one-time link to set the owner password.
   Set it, then turn on two-step sign-in in Profile.
2. **SES production access.** SES > Account dashboard > Request production access. Use case:
   *"Transactional email only for Telecare Grenada, a telemedicine service in Grenada: sign-in links, appointment
   reminders and notices that a new message or result is waiting. Emails contain no medical details. Recipients are
   registered users who signed up themselves; we process bounces and complaints and remove those addresses."*
3. **Smoke test** with two phones:
   - Register a doctor, approve them as owner, register a patient, book a visit, and make a video call (one phone
     on mobile data).
   - Send a message, upload a document, download the health file PDF, and receive the emails.
4. **Back-up test.**
   - Render/Neon: create a branch from a point in time.
   - AWS: restore a database snapshot to a new instance, then delete it.
5. **Penetration test** by an independent firm. Fix what they find.
6. **Legal review** under Grenada's Data Protection Act 2023: privacy notice, consent to storage in the United States,
   terms of use, and agreements with doctors and pharmacies.
7. **Clinical review** of the booking check-in and red-flag questions by a doctor.
8. **Tell beta testers** that beta accounts and data do not move to production; they register again.

## What the settings mean

| Setting | Production value | Why |
|---|---|---|
| `DEMO_DATA` | `false` | An empty database starts empty (no fictional practice) |
| `SAMPLE_DATA` | `false` | No made-up records for new accounts |
| `REQUIRE_CERTIFICATES` | `true` | Doctors and pharmacies must upload registration documents |
| `REQUIRE_MFA` | `staff` or `all` | Two-step sign-in for staff, or everyone |
| `NODE_ENV` | `production` | Forces HTTPS and strong secrets |
| `DATA_ENCRYPTION_KEY` | generated | Encrypts all data at rest. Back it up |
