# OLGulve Infrastructure - Main Terraform Configuration
# Provider: AWS (primary), with multi-region support

terraform {
  required_version = ">= 1.5.0"
  
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.23"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.11"
    }
    vault = {
      source  = "hashicorp/vault"
      version = "~> 3.20"
    }
  }
  
  backend "s3" {
    bucket         = "olgulve-terraform-state"
    key            = "production/terraform.tfstate"
    region         = "eu-north-1"
    encrypt        = true
    dynamodb_table = "olgulve-terraform-locks"
  }
}

# ============================================================================
# PROVIDERS CONFIGURATION
# ============================================================================

provider "aws" {
  region = var.aws_region
  
  default_tags {
    tags = {
      Environment = var.environment
      Project     = "OLGulve"
      ManagedBy   = "Terraform"
      Owner       = "Infrastructure Team"
      CostCenter  = "Engineering"
    }
  }
}

provider "aws" {
  alias  = "replica"
  region = var.aws_replica_region
}

# ============================================================================
# NETWORKING
# ============================================================================

module "vpc" {
  source = "./modules/vpc"
  
  cidr_block           = var.vpc_cidr
  availability_zones   = var.availability_zones
  public_subnet_cidrs  = var.public_subnet_cidrs
  private_subnet_cidrs = var.private_subnet_cidrs
  enable_nat_gateway   = true
  enable_vpn_gateway   = true
  enable_flow_logs     = true
  
  tags = {
    Name = "${var.project_name}-vpc-${var.environment}"
  }
}

# ============================================================================
# EKS CLUSTER
# ============================================================================

module "eks" {
  source = "./modules/eks"
  
  cluster_name    = "${var.project_name}-cluster-${var.environment}"
  cluster_version = var.kubernetes_version
  vpc_id          = module.vpc.vpc_id
  subnet_ids      = module.vpc.private_subnet_ids
  
  node_groups = {
    general = {
      instance_types = ["t3.xlarge"]
      min_size       = 3
      max_size       = 10
      desired_size   = 5
      
      labels = {
        role = "general"
      }
      
      taints = []
    }
    
    compute = {
      instance_types = ["c5.2xlarge"]
      min_size       = 2
      max_size       = 8
      desired_size   = 3
      
      labels = {
        role = "compute"
      }
      
      taints = [{
        key    = "compute"
        value  = "true"
        effect = "NoSchedule"
      }]
    }
    
    gpu = {
      instance_types = ["g4dn.xlarge"]
      min_size       = 0
      max_size       = 3
      desired_size   = 1
      
      labels = {
        role = "gpu"
      }
      
      taints = [{
        key    = "nvidia.com/gpu"
        value  = "true"
        effect = "NoSchedule"
      }]
    }
  }
  
  enable_cluster_autoscaler = true
  enable_metrics_server     = true
  enable_cert_manager       = true
  enable_ingress_nginx      = true
}

# ============================================================================
# RDS DATABASE CLUSTER
# ============================================================================

module "rds" {
  source = "./modules/rds"
  
  identifier     = "${var.project_name}-db-${var.environment}"
  engine         = "aurora-postgresql"
  engine_version = "15.3"
  
  master_username = var.db_master_username
  master_password = random_password.db_password.result
  
  instance_class        = "db.r6g.xlarge"
  instances             = 3
  backup_retention_days = 30
  
  vpc_id                = module.vpc.vpc_id
  subnet_ids            = module.vpc.private_subnet_ids
  allowed_security_groups = [module.eks.cluster_security_group_id]
  
  enable_performance_insights = true
  enable_enhanced_monitoring  = true
  enable_auto_minor_version_upgrade = true
  
  preferred_backup_window      = "02:00-04:00"
  preferred_maintenance_window = "sun:04:00-sun:06:00"
}

# ============================================================================
# ELASTICACHE REDIS CLUSTER
# ============================================================================

module "redis" {
  source = "./modules/elasticache"
  
  cluster_id           = "${var.project_name}-redis-${var.environment}"
  engine_version       = "7.0"
  node_type            = "cache.r6g.xlarge"
  num_cache_nodes      = 3
  parameter_group_name = "default.redis7.cluster.on"
  
  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnet_ids
  
  snapshot_retention_limit = 7
  snapshot_window          = "03:00-05:00"
  
  transit_encryption_enabled = true
  auth_token                 = random_password.redis_password.result
  
  automatic_failover_enabled = true
  multi_az_enabled           = true
}

# ============================================================================
# S3 BUCKETS
# ============================================================================

module "s3" {
  source = "./modules/s3"
  
  buckets = {
    documents = {
      name = "${var.project_name}-documents-${var.environment}"
      versioning = true
      lifecycle_rules = [
        {
          id     = "archive-old-documents"
          status = "Enabled"
          transition = {
            days          = 90
            storage_class = "GLACIER"
          }
        }
      ]
    }
    
    backups = {
      name = "${var.project_name}-backups-${var.environment}"
      versioning = true
      lifecycle_rules = [
        {
          id     = "delete-old-backups"
          status = "Enabled"
          expiration = {
            days = 90
          }
        }
      ]
    }
    
    logs = {
      name = "${var.project_name}-logs-${var.environment}"
      versioning = false
      lifecycle_rules = [
        {
          id     = "compress-old-logs"
          status = "Enabled"
          transition = {
            days          = 30
            storage_class = "GLACIER"
          }
        }
      ]
    }
    
    static = {
      name = "${var.project_name}-static-${var.environment}"
      versioning = true
      website = {
        index_document = "index.html"
        error_document = "error.html"
      }
    }
  }
  
  enable_encryption = true
  enable_logging    = true
  enable_cors       = true
}

# ============================================================================
# CLOUDFRONT CDN
# ============================================================================

module "cloudfront" {
  source = "./modules/cloudfront"
  
  domain_name     = var.domain_name
  certificate_arn = module.acm.certificate_arn
  
  origins = {
    s3_static = {
      domain_name = module.s3.buckets["static"].bucket_regional_domain_name
      origin_id   = "S3-static"
    }
    
    api = {
      domain_name = "api.${var.domain_name}"
      origin_id   = "API"
      custom_origin_config = {
        http_port              = 80
        https_port             = 443
        origin_protocol_policy = "https-only"
      }
    }
  }
  
  default_cache_behavior = {
    allowed_methods = ["GET", "HEAD", "OPTIONS"]
    cached_methods  = ["GET", "HEAD"]
    compress        = true
    default_ttl     = 86400
    max_ttl         = 31536000
  }
  
  price_class = "PriceClass_100"
  
  geo_restriction = {
    restriction_type = "none"
  }
}

# ============================================================================
# ROUTE53 DNS
# ============================================================================

module "route53" {
  source = "./modules/route53"
  
  domain_name = var.domain_name
  
  records = {
    "app" = {
      type = "A"
      alias = {
        name                   = module.alb.dns_name
        zone_id                = module.alb.zone_id
        evaluate_target_health = true
      }
    }
    
    "api" = {
      type = "A"
      alias = {
        name                   = module.alb.dns_name
        zone_id                = module.alb.zone_id
        evaluate_target_health = true
      }
    }
    
    "cdn" = {
      type = "A"
      alias = {
        name                   = module.cloudfront.distribution_domain_name
        zone_id                = module.cloudfront.distribution_zone_id
        evaluate_target_health = false
      }
    }
  }
}

# ============================================================================
# APPLICATION LOAD BALANCER
# ============================================================================

module "alb" {
  source = "./modules/alb"
  
  name               = "${var.project_name}-alb-${var.environment}"
  vpc_id             = module.vpc.vpc_id
  subnet_ids         = module.vpc.public_subnet_ids
  certificate_arn    = module.acm.certificate_arn
  
  target_groups = {
    api = {
      port     = 3333
      protocol = "HTTP"
      health_check = {
        path                = "/health"
        healthy_threshold   = 2
        unhealthy_threshold = 3
        timeout             = 5
        interval            = 30
      }
    }
    
    web = {
      port     = 3000
      protocol = "HTTP"
      health_check = {
        path                = "/api/health"
        healthy_threshold   = 2
        unhealthy_threshold = 3
        timeout             = 5
        interval            = 30
      }
    }
  }
  
  listeners = {
    http = {
      port     = 80
      protocol = "HTTP"
      default_action = {
        type = "redirect"
        redirect = {
          port        = "443"
          protocol    = "HTTPS"
          status_code = "HTTP_301"
        }
      }
    }
    
    https = {
      port            = 443
      protocol        = "HTTPS"
      certificate_arn = module.acm.certificate_arn
      
      rules = [
        {
          priority = 100
          conditions = [{
            host_headers = ["api.${var.domain_name}"]
          }]
          actions = [{
            type             = "forward"
            target_group_arn = module.alb.target_groups["api"].arn
          }]
        },
        {
          priority = 200
          conditions = [{
            host_headers = ["app.${var.domain_name}"]
          }]
          actions = [{
            type             = "forward"
            target_group_arn = module.alb.target_groups["web"].arn
          }]
        }
      ]
    }
  }
}

# ============================================================================
# WAF (Web Application Firewall)
# ============================================================================

module "waf" {
  source = "./modules/waf"
  
  name = "${var.project_name}-waf-${var.environment}"
  
  scope = "CLOUDFRONT"
  
  rules = {
    rate_limit = {
      priority = 1
      statement = {
        rate_based_statement = {
          limit              = 2000
          aggregate_key_type = "IP"
        }
      }
      action = "block"
    }
    
    geo_blocking = {
      priority = 2
      statement = {
        geo_match_statement = {
          country_codes = var.blocked_countries
        }
      }
      action = "block"
    }
    
    sql_injection = {
      priority = 3
      statement = {
        managed_rule_group_statement = {
          vendor_name = "AWS"
          name        = "AWSManagedRulesSQLiRuleSet"
        }
      }
      action = "block"
    }
    
    xss = {
      priority = 4
      statement = {
        managed_rule_group_statement = {
          vendor_name = "AWS"
          name        = "AWSManagedRulesKnownBadInputsRuleSet"
        }
      }
      action = "block"
    }
  }
}

# ============================================================================
# SECRETS MANAGEMENT - AWS SECRETS MANAGER
# ============================================================================

resource "aws_secretsmanager_secret" "app_secrets" {
  name = "${var.project_name}-secrets-${var.environment}"
  
  rotation_rules {
    automatically_after_days = 30
  }
}

resource "aws_secretsmanager_secret_version" "app_secrets" {
  secret_id = aws_secretsmanager_secret.app_secrets.id
  
  secret_string = jsonencode({
    database_password    = random_password.db_password.result
    redis_password       = random_password.redis_password.result
    jwt_secret           = random_password.jwt_secret.result
    nextauth_secret      = random_password.nextauth_secret.result
    minio_access_key     = random_password.minio_access_key.result
    minio_secret_key     = random_password.minio_secret_key.result
    grafana_admin_password = random_password.grafana_password.result
  })
}

# ============================================================================
# AUTO SCALING
# ============================================================================

resource "aws_autoscaling_policy" "scale_up" {
  name                   = "${var.project_name}-scale-up-${var.environment}"
  scaling_adjustment     = 2
  adjustment_type        = "ChangeInCapacity"
  cooldown               = 300
  autoscaling_group_name = module.eks.node_groups["general"].asg_name
}

resource "aws_autoscaling_policy" "scale_down" {
  name                   = "${var.project_name}-scale-down-${var.environment}"
  scaling_adjustment     = -1
  adjustment_type        = "ChangeInCapacity"
  cooldown               = 600
  autoscaling_group_name = module.eks.node_groups["general"].asg_name
}

# ============================================================================
# CLOUDWATCH ALARMS
# ============================================================================

module "cloudwatch_alarms" {
  source = "./modules/cloudwatch"
  
  alarms = {
    high_cpu = {
      metric_name         = "CPUUtilization"
      namespace           = "AWS/EC2"
      statistic           = "Average"
      period              = 300
      evaluation_periods  = 2
      threshold           = 80
      comparison_operator = "GreaterThanThreshold"
      alarm_actions       = [aws_autoscaling_policy.scale_up.arn]
    }
    
    low_cpu = {
      metric_name         = "CPUUtilization"
      namespace           = "AWS/EC2"
      statistic           = "Average"
      period              = 300
      evaluation_periods  = 2
      threshold           = 20
      comparison_operator = "LessThanThreshold"
      alarm_actions       = [aws_autoscaling_policy.scale_down.arn]
    }
    
    database_connections = {
      metric_name         = "DatabaseConnections"
      namespace           = "AWS/RDS"
      statistic           = "Average"
      period              = 300
      evaluation_periods  = 1
      threshold           = 80
      comparison_operator = "GreaterThanThreshold"
    }
    
    error_rate = {
      metric_name         = "4xxError"
      namespace           = "AWS/ApplicationELB"
      statistic           = "Sum"
      period              = 60
      evaluation_periods  = 2
      threshold           = 10
      comparison_operator = "GreaterThanThreshold"
    }
  }
  
  sns_topic_arn = aws_sns_topic.alerts.arn
}

# ============================================================================
# SNS NOTIFICATIONS
# ============================================================================

resource "aws_sns_topic" "alerts" {
  name = "${var.project_name}-alerts-${var.environment}"
  
  kms_master_key_id = "alias/aws/sns"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_sns_topic_subscription" "slack" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "https"
  endpoint  = var.slack_webhook_url
}

# ============================================================================
# BACKUP CONFIGURATION
# ============================================================================

resource "aws_backup_plan" "main" {
  name = "${var.project_name}-backup-plan-${var.environment}"
  
  rule {
    rule_name         = "daily_backups"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 2 * * ? *)"
    start_window      = 60
    completion_window = 120
    
    lifecycle {
      delete_after = 30
      cold_storage_after = 7
    }
  }
  
  rule {
    rule_name         = "weekly_backups"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 3 ? * 1 *)"
    start_window      = 60
    completion_window = 180
    
    lifecycle {
      delete_after = 90
      cold_storage_after = 30
    }
  }
  
  rule {
    rule_name         = "monthly_backups"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 4 1 * ? *)"
    start_window      = 60
    completion_window = 240
    
    lifecycle {
      delete_after = 365
      cold_storage_after = 90
    }
  }
}

resource "aws_backup_vault" "main" {
  name        = "${var.project_name}-backup-vault-${var.environment}"
  kms_key_arn = aws_kms_key.backup.arn
}

# ============================================================================
# KMS ENCRYPTION KEYS
# ============================================================================

resource "aws_kms_key" "backup" {
  description             = "KMS key for backup encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true
}

resource "aws_kms_key" "database" {
  description             = "KMS key for database encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true
}

resource "aws_kms_key" "s3" {
  description             = "KMS key for S3 encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true
}

# ============================================================================
# RANDOM PASSWORDS
# ============================================================================

resource "random_password" "db_password" {
  length  = 32
  special = true
}

resource "random_password" "redis_password" {
  length  = 32
  special = true
}

resource "random_password" "jwt_secret" {
  length  = 64
  special = true
}

resource "random_password" "nextauth_secret" {
  length  = 64
  special = true
}

resource "random_password" "minio_access_key" {
  length  = 20
  special = false
}

resource "random_password" "minio_secret_key" {
  length  = 40
  special = true
}

resource "random_password" "grafana_password" {
  length  = 24
  special = true
}

# ============================================================================
# OUTPUTS
# ============================================================================

output "cluster_endpoint" {
  description = "EKS cluster endpoint"
  value       = module.eks.cluster_endpoint
  sensitive   = true
}

output "database_endpoint" {
  description = "RDS cluster endpoint"
  value       = module.rds.cluster_endpoint
  sensitive   = true
}

output "redis_endpoint" {
  description = "ElastiCache Redis endpoint"
  value       = module.redis.primary_endpoint
  sensitive   = true
}

output "load_balancer_dns" {
  description = "ALB DNS name"
  value       = module.alb.dns_name
}

output "cloudfront_domain" {
  description = "CloudFront distribution domain"
  value       = module.cloudfront.distribution_domain_name
}

output "s3_buckets" {
  description = "S3 bucket names"
  value       = module.s3.bucket_names
}