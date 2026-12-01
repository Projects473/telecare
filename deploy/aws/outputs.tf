output "app_url" {
  value = "https://${local.app_host}"
}

output "name_servers" {
  description = "Set these four name servers at the company where you bought the domain."
  value       = aws_route53_zone.main.name_servers
}

output "video_url" {
  value = local.livekit_url
}

output "ecr_repository" {
  value = aws_ecr_repository.app.repository_url
}

output "github_deploy_role_arn" {
  description = "Add this in GitHub: Settings > Secrets and variables > Actions > Variables, as AWS_DEPLOY_ROLE_ARN."
  value       = aws_iam_role.deploy.arn
}

output "database_endpoint" {
  value = aws_db_instance.main.address
}

output "secrets_name" {
  description = "Where the app's secrets live in AWS Secrets Manager."
  value       = aws_secretsmanager_secret.app.name
}

output "data_encryption_key" {
  description = "Back this up in a password manager NOW. Without it, the data cannot be read. Show it with: tofu output -raw data_encryption_key"
  value       = random_password.data_key.result
  sensitive   = true
}
