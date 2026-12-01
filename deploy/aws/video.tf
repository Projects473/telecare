# Option B: your own LiveKit video server (open-source, the same software as LiveKit Cloud).
# One server with a fixed address, HTTPS and a built-in relay so calls work on mobile data and strict Wi-Fi.
# Not created when video_mode = "cloud" (Option B2).

data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

resource "aws_security_group" "video" {
  count       = local.selfhost ? 1 : 0
  name        = "${local.name}-video"
  description = "LiveKit video server"
  vpc_id      = aws_vpc.main.id
  ingress {
    description = "Certificates (HTTP challenge)"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "Signalling and relay over TLS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "Media over TCP"
    from_port   = 7881
    to_port     = 7881
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "Relay over UDP"
    from_port   = 3478
    to_port     = 3478
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "Media over UDP"
    from_port   = 50000
    to_port     = 60000
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_iam_role" "video" {
  count = local.selfhost ? 1 : 0
  name  = "${local.name}-video"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

# Session Manager gives you a secure console on the server with no SSH port open.
resource "aws_iam_role_policy_attachment" "video_ssm" {
  count      = local.selfhost ? 1 : 0
  role       = aws_iam_role.video[0].name
  policy_arn = "arn:${data.aws_partition.p.partition}:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy" "video_secret" {
  count = local.selfhost ? 1 : 0
  role  = aws_iam_role.video[0].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = [aws_secretsmanager_secret.livekit[0].arn] },
      { Effect = "Allow", Action = ["kms:Decrypt"], Resource = [aws_kms_key.main.arn] }
    ]
  })
}

resource "aws_iam_instance_profile" "video" {
  count = local.selfhost ? 1 : 0
  name  = "${local.name}-video"
  role  = aws_iam_role.video[0].name
}

resource "aws_eip" "video" {
  count  = local.selfhost ? 1 : 0
  domain = "vpc"
  tags   = { Name = "${local.name}-video" }
}

resource "aws_instance" "video" {
  count                  = local.selfhost ? 1 : 0
  ami                    = data.aws_ssm_parameter.al2023.value
  instance_type          = var.livekit_instance_type
  subnet_id              = aws_subnet.public[0].id
  vpc_security_group_ids = [aws_security_group.video[0].id]
  iam_instance_profile   = aws_iam_instance_profile.video[0].name
  monitoring             = true
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }
  root_block_device {
    volume_type = "gp3"
    volume_size = 20
    encrypted   = true
    kms_key_id  = aws_kms_key.main.arn
  }
  user_data = templatefile("${path.module}/livekit/user-data.sh.tftpl", {
    region     = var.region
    secret_arn = aws_secretsmanager_secret.livekit[0].arn
    video_host = local.video_host
    turn_host  = local.turn_host
  })
  tags = { Name = "${local.name}-video" }
  lifecycle {
    ignore_changes = [ami, user_data] # never rebuild the live video server by accident
  }
  depends_on = [aws_secretsmanager_secret_version.livekit]
}

resource "aws_eip_association" "video" {
  count         = local.selfhost ? 1 : 0
  instance_id   = aws_instance.video[0].id
  allocation_id = aws_eip.video[0].id
}

resource "aws_route53_record" "video" {
  for_each = local.selfhost ? toset([local.video_host, local.turn_host]) : toset([])
  zone_id  = aws_route53_zone.main.zone_id
  name     = each.value
  type     = "A"
  ttl      = 300
  records  = [aws_eip.video[0].public_ip]
}

# If the server's hardware fails, AWS moves it to healthy hardware automatically.
resource "aws_cloudwatch_metric_alarm" "video_recover" {
  count               = local.selfhost ? 1 : 0
  alarm_name          = "${local.name}-video-server-failed"
  alarm_description   = "Video server failed its health check; AWS is recovering it."
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed_System"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  dimensions          = { InstanceId = aws_instance.video[0].id }
  alarm_actions       = ["arn:${data.aws_partition.p.partition}:automate:${var.region}:ec2:recover", aws_sns_topic.alerts.arn]
}
