# Deploying Telecare Grenada to production

| File | For |
|---|---|
| `LAUNCH-GUIDE.md` | Step-by-step launch for every option (start here) |
| `RUNBOOK.md` | Running production: updates, rollbacks, restores, secrets, incidents |
| `render/render.production.yaml` | Options A and A2: Render HIPAA workspace blueprint |
| `aws/` | Options B and B2: the whole AWS setup as Terraform / OpenTofu code |
| `aws/livekit/user-data.sh.tftpl` | Option B: sets up the self-hosted LiveKit video server |
| `../Dockerfile`, `../.github/workflows/deploy-aws.yml` | Options B and B2: container image and automatic deploys |

The beta keeps running from `render.yaml` at the top of the repository.
