# Telecare Grenada: operations runbook

Routine work to keep production healthy and secure. "AWS" steps apply to Options B and B2; "Render" steps to A and A2.

## Routine

| How often | Task |
|---|---|
| Daily | Read any alarm emails. On AWS, check GuardDuty findings (none is normal) |
| Weekly | Look at the owner dashboard: System health, Email log, failed sign-ins |
| Monthly | Check the AWS bill against the budget. Run `npm audit --omit=dev` and update packages if needed. Check LiveKit, Render and Neon notices |
| Every 3 months | Test a database restore. Review who has owner and staff access. Rotate the SES SMTP password |
| Every year | Penetration test. Review this runbook and the risk analysis |

## Deploying updates

- **Render:** upload to GitHub as now; Render deploys by itself.
- **AWS:** upload to GitHub; the *Deploy to AWS* workflow builds and deploys. Expect about a minute of downtime.
  Prefer evenings or Sundays.

## Rolling back a bad update

- **Render:** service > **Events** > pick the last good deploy > **Rollback**.
- **AWS:** ECS rolls back by itself if the new version fails its health checks. To go back by hand, find the last
  good image tag (the first 12 characters of the commit) in **ECR > telecare**, then:
  ```
  REG=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-east-1.amazonaws.com
  aws ecr batch-get-image --repository-name telecare --image-ids imageTag=GOODTAG --query 'images[0].imageManifest' --output text > m.json
  aws ecr put-image --repository-name telecare --image-tag prod --image-manifest file://m.json
  aws ecs update-service --cluster telecare --service telecare --force-new-deployment
  ```

## Restoring the database

**AWS** (backups every day for 14 days, restorable to any minute):
1. RDS > **telecare-db** > **Actions > Restore to point in time** > choose the time > name `telecare-db-restore`,
   with the same subnet group, security group `telecare-db` and parameter group.
2. Update the `DATABASE_URL` host in Secrets Manager (`telecare/app`) to the new endpoint.
3. Force a new deployment:
   ```
   aws ecs update-service --cluster telecare --service telecare --force-new-deployment
   ```
4. Once verified, rename or replace the old instance, and bring it back under Terraform with `tofu import` or by
   re-applying.

**Neon:** Branches > create a branch from a point in time > use its connection string as `DATABASE_URL`.

The `DATA_ENCRYPTION_KEY` must be the same one that was in use when the backup was taken.

## Rotating secrets

| Secret | How | Effect |
|---|---|---|
| SES SMTP password | AWS: `tofu apply -replace=aws_iam_access_key.smtp`. Render: create new SMTP credentials and update `SMTP_PASS` | None |
| LiveKit key | B: `tofu apply -replace=random_password.livekit_secret`, then restart the video server (below) and redeploy the app. A/B2: new key in LiveKit, update the app settings | Calls in progress drop |
| `JWT_SECRET` | Generate a new value and redeploy | Everyone is signed out |
| `DATA_ENCRYPTION_KEY` | **Do not change.** Changing it makes existing data unreadable | |

## Video server (Option B)

Connect with **EC2 > telecare-video > Connect > Session Manager**, then:
```
cd /opt/livekit
sudo docker compose ps                         # all three should be "running"
sudo docker compose logs --tail 100 livekit
sudo docker compose pull && sudo docker compose up -d     # update LiveKit, Caddy and Redis
```
Operating-system security updates install automatically every day. If AWS reports a hardware fault, the
server is moved and restarted automatically. To change the LiveKit version, edit the image tag in
`docker-compose.yaml`, then pull and restart.

## If you suspect a breach

1. **Contain:** disable affected accounts in the owner console. On AWS, rotate the suspected secrets (above).
   If the app itself is compromised, set the ECS service to 0 tasks:
   ```
   aws ecs update-service --cluster telecare --service telecare --desired-count 0
   ```
2. **Preserve evidence:** do not delete logs or instances. CloudTrail (six years), VPC flow logs, application logs
   and Telecare's own audit log all record what happened.
3. **Assess:** what data, how many people, from when. The Telecare activity log shows who opened which record.
4. **Notify:** take legal advice promptly.
   - The Grenada Data Protection Act 2023 has an Information Commission.
   - HIPAA requires notifying affected people without unreasonable delay and within 60 days, where it applies.
   - Each provider's BAA has its own notification terms.
5. **Recover and learn:** fix the cause, restore from backup if needed, and write up what happened and what changed.

## Limits to know

- **One copy of the app.** This is by design (see the launch guide). For more capacity, give it more CPU and memory:
  - AWS: `app_cpu` and `app_memory` in `terraform.tfvars`.
  - Render: a larger instance type.
- **Data size.** The app keeps all working data in memory. For many thousands of patients, plan to move the data
  layer to one database table per record type before memory becomes a limit (watch memory in CloudWatch or Render
  metrics).
