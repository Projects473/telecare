# Telecare Grenada on AWS (Options B and B2).
# Everything here is on AWS's HIPAA-eligible services list and covered by the AWS Business Associate Addendum,
# which you accept once in the AWS console (AWS Artifact > Agreements) BEFORE any real patient data is stored.

terraform {
  required_version = ">= 1.6"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 5.80" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }

  # The Terraform state file contains secrets (database password, encryption key). Keep it in an encrypted,
  # private S3 bucket rather than on a laptop. Create the bucket once (see LAUNCH-GUIDE.md), then uncomment:
  # backend "s3" {
  #   bucket       = "telecare-terraform-state-CHANGE-ME"
  #   key          = "production/terraform.tfstate"
  #   region       = "us-east-1"
  #   encrypt      = true
  #   use_lockfile = true
  # }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { Project = var.project, Environment = "production", ManagedBy = "terraform", DataClass = "PHI" }
  }
}

data "aws_caller_identity" "me" {}
data "aws_availability_zones" "az" { state = "available" }
data "aws_partition" "p" {}

locals {
  name       = var.project
  azs        = slice(data.aws_availability_zones.az.names, 0, 2)
  app_host   = var.domain_name
  video_host = "livekit.${var.domain_name}"
  turn_host  = "turn.${var.domain_name}"
  selfhost   = var.video_mode == "selfhost"
}
