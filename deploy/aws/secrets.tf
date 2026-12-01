# Encryption keys you control, and the app's secrets. Secrets are generated here, stored in AWS Secrets Manager,
# and handed to the app at start-up. They never appear in GitHub.

resource "aws_kms_key" "main" {
  description             = "Telecare: encrypts the database, secrets and logs"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Account", Effect = "Allow", Principal = { AWS = "arn:${data.aws_partition.p.partition}:iam::${data.aws_caller_identity.me.account_id}:root" }, Action = "kms:*", Resource = "*" },
      { Sid    = "Logs", Effect = "Allow", Principal = { Service = "logs.${var.region}.amazonaws.com" },
        Action = ["kms:Encrypt*", "kms:Decrypt*", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:Describe*"], Resource = "*",
      Condition = { ArnLike = { "kms:EncryptionContext:aws:logs:arn" = "arn:${data.aws_partition.p.partition}:logs:${var.region}:${data.aws_caller_identity.me.account_id}:*" } } }
    ]
  })
}

resource "aws_kms_alias" "main" {
  name          = "alias/${local.name}"
  target_key_id = aws_kms_key.main.key_id
}

resource "random_password" "jwt" {
  length  = 64
  special = false
}

# Encrypts all data at rest inside the database. If it is lost, the data cannot be read. Back it up (see the guide).
resource "random_password" "data_key" {
  length  = 64
  special = false
}

resource "random_password" "db" {
  length  = 40
  special = false
}

resource "random_string" "livekit_key" {
  length  = 14
  special = false
  upper   = true
}

resource "random_password" "livekit_secret" {
  length  = 48
  special = false
}

locals {
  livekit_url    = local.selfhost ? "wss://${local.video_host}" : var.livekit_cloud_url
  livekit_key    = local.selfhost ? "API${random_string.livekit_key.result}" : var.livekit_cloud_api_key
  livekit_secret = local.selfhost ? random_password.livekit_secret.result : var.livekit_cloud_api_secret
  database_url   = "postgresql://telecare:${random_password.db.result}@${aws_db_instance.main.address}:5432/telecare?sslmode=verify-full&sslrootcert=/app/rds-ca.pem"
}

resource "aws_secretsmanager_secret" "app" {
  name                    = "${local.name}/app"
  description             = "Telecare app secrets"
  kms_key_id              = aws_kms_key.main.arn
  recovery_window_in_days = 30
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id
  secret_string = jsonencode({
    JWT_SECRET          = random_password.jwt.result
    DATA_ENCRYPTION_KEY = random_password.data_key.result
    DATABASE_URL        = local.database_url
    LIVEKIT_API_KEY     = local.livekit_key
    LIVEKIT_API_SECRET  = local.livekit_secret
    SMTP_USER           = aws_iam_access_key.smtp.id
    SMTP_PASS           = aws_iam_access_key.smtp.ses_smtp_password_v4
  })
}

# The video server only gets its own two values, nothing else.
resource "aws_secretsmanager_secret" "livekit" {
  count                   = local.selfhost ? 1 : 0
  name                    = "${local.name}/livekit"
  kms_key_id              = aws_kms_key.main.arn
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "livekit" {
  count         = local.selfhost ? 1 : 0
  secret_id     = aws_secretsmanager_secret.livekit[0].id
  secret_string = jsonencode({ key = local.livekit_key, secret = local.livekit_secret })
}
