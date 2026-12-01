variable "region" {
  description = "AWS region. us-east-1 (N. Virginia) is the closest major region to Grenada."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Short name used for AWS resources."
  type        = string
  default     = "telecare"
}

variable "domain_name" {
  description = "Your domain, e.g. telecaregrenada.com. The app is served at https://<domain>; video at livekit.<domain>."
  type        = string
}

variable "owner_email" {
  description = "Platform owner's email. On first start Telecare creates the owner account and emails a set-password link."
  type        = string
}

variable "owner_name" {
  type    = string
  default = "Platform Owner"
}

variable "alert_email" {
  description = "Where alarms are emailed (site down, errors, database disk filling, video server failure). Confirm the subscription email AWS sends."
  type        = string
}

variable "github_repo" {
  description = "GitHub repository allowed to deploy, as owner/name."
  type        = string
  default     = "Projects473/telecare"
}

variable "github_branch" {
  type    = string
  default = "main"
}

variable "video_mode" {
  description = "selfhost = run your own LiveKit server on AWS (Option B). cloud = use LiveKit Cloud (Option B2)."
  type        = string
  default     = "selfhost"
  validation {
    condition     = contains(["selfhost", "cloud"], var.video_mode)
    error_message = "video_mode must be \"selfhost\" or \"cloud\"."
  }
}

variable "livekit_cloud_url" {
  description = "Option B2 only: your LiveKit Cloud project URL, e.g. wss://telecare-xxxx.livekit.cloud"
  type        = string
  default     = ""
}

variable "livekit_cloud_api_key" {
  description = "Option B2 only: LiveKit Cloud API key."
  type        = string
  default     = ""
  sensitive   = true
}

variable "livekit_cloud_api_secret" {
  description = "Option B2 only: LiveKit Cloud API secret. Set it as TF_VAR_livekit_cloud_api_secret, never in a file."
  type        = string
  default     = ""
  sensitive   = true
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.small"
}

variable "db_multi_az" {
  description = "Keep a standby copy of the database in a second data centre. Strongly recommended for patient data."
  type        = bool
  default     = true
}

variable "db_backup_days" {
  type    = number
  default = 14
}

variable "app_cpu" {
  type    = number
  default = 512
}

variable "app_memory" {
  type    = number
  default = 1024
}

variable "livekit_instance_type" {
  description = "Video server size. c6i.large handles roughly 20 to 40 simultaneous two-person visits."
  type        = string
  default     = "c6i.large"
}

variable "use_nat_gateway" {
  description = "true = app servers in private subnets with no public address (most secure, about $35 a month). false = public subnets locked down by security groups."
  type        = bool
  default     = true
}

variable "require_mfa" {
  description = "Two-step sign-in: off, staff or all. Use staff (or all) for real patients."
  type        = string
  default     = "staff"
}
