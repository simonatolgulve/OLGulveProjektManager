# OLGulve Production Deployment Guide

## Executive Summary

This guide provides comprehensive production deployment configuration for the OLGulve Project Manager system, including infrastructure as code, monitoring, security, and disaster recovery procedures.

## Infrastructure Components

### 1. Cloud Infrastructure (AWS/Terraform)
- **Location**: `/infrastructure/terraform/main.tf`
- **Features**:
  - Multi-AZ EKS cluster with auto-scaling
  - RDS Aurora PostgreSQL cluster (3 instances)
  - ElastiCache Redis cluster (3 nodes)
  - S3 buckets for documents, backups, and logs
  - CloudFront CDN for global content delivery
  - WAF for security protection
  - VPC with public/private subnets

### 2. Kubernetes Deployment
- **Location**: `/infrastructure/kubernetes/production-deployment.yaml`
- **Components**:
  - API Service (3 replicas, auto-scaling 3-10)
  - Web Application (3 replicas, auto-scaling 3-10)
  - AI Service (2 replicas, GPU-enabled nodes)
  - Horizontal Pod Autoscalers
  - Network Policies for security
  - Pod Disruption Budgets for high availability

### 3. Secrets Management (HashiCorp Vault)
- **Location**: `/infrastructure/secrets/vault-setup.sh`
- **Features**:
  - Encrypted secrets storage
  - Dynamic database credentials
  - PKI for internal certificates
  - Transit encryption for sensitive data
  - Kubernetes integration
  - Automated backup procedures

### 4. Monitoring Stack
- **Components**:
  - **Prometheus**: Metrics collection
  - **Grafana**: Visualization dashboards
  - **AlertManager**: Alert routing
  - **Jaeger**: Distributed tracing
  - **Victoria Metrics**: Long-term storage
  - **ELK Stack**: Centralized logging

### 5. Logging Infrastructure
- **Location**: `/infrastructure/monitoring/logging-stack.yaml`
- **Components**:
  - Elasticsearch cluster (3 nodes)
  - Logstash for log processing
  - Kibana for log visualization
  - Filebeat for log collection
  - Curator for index management

### 6. CI/CD Pipeline (GitHub Actions)
- **Location**: `/.github/workflows/production-deployment.yml`
- **Stages**:
  1. Code quality and security checks
  2. Unit and integration testing
  3. E2E testing with Playwright
  4. Docker image building and pushing
  5. Staging deployment
  6. Performance testing
  7. Production deployment (Blue-Green strategy)
  8. Post-deployment validation

### 7. Backup and Disaster Recovery
- **Location**: `/infrastructure/backup/backup-restore-procedures.sh`
- **Features**:
  - Automated daily, weekly, and monthly backups
  - Point-in-time recovery for PostgreSQL
  - Encrypted backups to S3
  - Cross-region replication
  - Complete disaster recovery procedures
  - Backup integrity verification

## Production Environment Variables

### Critical Secrets (Store in Vault)
```bash
# Database
DATABASE_URL
DB_PASSWORD

# Redis
REDIS_PASSWORD

# JWT/Auth
JWT_SECRET
NEXTAUTH_SECRET

# Object Storage
MINIO_ACCESS_KEY
MINIO_SECRET_KEY

# Monitoring
GRAFANA_ADMIN_PASSWORD

# External Services
OPENAI_API_KEY
SMTP_PASSWORD
SENTRY_DSN
```

## Pre-Deployment Checklist

### Infrastructure
- [ ] Terraform state backend configured
- [ ] VPC and networking setup complete
- [ ] EKS cluster provisioned
- [ ] RDS cluster with read replicas
- [ ] Redis cluster configured
- [ ] S3 buckets created with versioning
- [ ] CloudFront distribution active
- [ ] SSL certificates issued and validated
- [ ] DNS records configured

### Security
- [ ] Vault initialized and unsealed
- [ ] All secrets migrated to Vault
- [ ] Network policies applied
- [ ] WAF rules configured
- [ ] Security groups reviewed
- [ ] IAM roles and policies defined
- [ ] Container images scanned
- [ ] GDPR compliance verified

### Monitoring
- [ ] Prometheus scraping all services
- [ ] Grafana dashboards created
- [ ] Alert rules configured
- [ ] Log aggregation working
- [ ] Distributed tracing enabled
- [ ] SLO/SLA targets defined
- [ ] Runbooks documented

### Backup
- [ ] Backup scripts tested
- [ ] S3 lifecycle policies configured
- [ ] Point-in-time recovery tested
- [ ] Disaster recovery plan documented
- [ ] Recovery time objective (RTO) validated
- [ ] Recovery point objective (RPO) validated

### Application
- [ ] Database migrations completed
- [ ] Health checks passing
- [ ] Feature flags configured
- [ ] Rate limiting enabled
- [ ] Cache warming completed
- [ ] CDN cache headers optimized

## Deployment Process

### 1. Initial Setup
```bash
# Configure AWS credentials
aws configure --profile olgulve-prod

# Initialize Terraform
cd infrastructure/terraform
terraform init
terraform plan -out=tfplan
terraform apply tfplan

# Setup Vault
cd ../secrets
./vault-setup.sh

# Configure kubectl
aws eks update-kubeconfig --name olgulve-production-cluster
```

### 2. Deploy Applications
```bash
# Apply Kubernetes manifests
kubectl apply -f infrastructure/kubernetes/production-deployment.yaml

# Deploy with Helm
helm install olgulve ./helm \
  --namespace olgulve-production \
  --values helm/values/production.yaml

# Verify deployment
kubectl get pods -n olgulve-production
kubectl get ingress -n olgulve-production
```

### 3. Configure Monitoring
```bash
# Deploy monitoring stack
kubectl apply -f infrastructure/monitoring/logging-stack.yaml
helm install prometheus prometheus-community/kube-prometheus-stack
helm install loki grafana/loki-stack

# Import Grafana dashboards
./scripts/import-dashboards.sh
```

### 4. Setup Backups
```bash
# Configure backup cron jobs
kubectl apply -f infrastructure/backup/backup-cronjob.yaml

# Test backup script
./infrastructure/backup/backup-restore-procedures.sh backup

# Verify backup in S3
aws s3 ls s3://olgulve-backups-prod/
```

## Monitoring and Alerting

### Key Metrics to Monitor
- **Application**: Response time, error rate, throughput
- **Database**: Connection pool, query performance, replication lag
- **Infrastructure**: CPU, memory, disk usage, network I/O
- **Business**: Active users, API usage, document processing rate

### Alert Thresholds
```yaml
Critical:
  - Error rate > 1%
  - P95 latency > 1000ms
  - Database connections > 80%
  - Disk usage > 90%
  - Pod restarts > 5 in 10 minutes

Warning:
  - Error rate > 0.5%
  - P95 latency > 500ms
  - CPU usage > 70%
  - Memory usage > 80%
  - Certificate expiry < 30 days
```

### Dashboard URLs
- Grafana: https://monitoring.olgulve.no
- Kibana: https://logs.olgulve.no
- Jaeger: https://tracing.olgulve.no
- Prometheus: https://metrics.olgulve.no

## Disaster Recovery Procedures

### RTO/RPO Targets
- **RTO (Recovery Time Objective)**: 4 hours
- **RPO (Recovery Point Objective)**: 1 hour

### Recovery Steps
1. **Assess damage scope**
2. **Initiate communication plan**
3. **Execute recovery script**:
   ```bash
   ./infrastructure/backup/backup-restore-procedures.sh disaster-recovery
   ```
4. **Validate system functionality**
5. **Update DNS if needed**
6. **Notify stakeholders**

## Maintenance Procedures

### Rolling Updates
```bash
# Update deployment
kubectl set image deployment/olgulve-api \
  api=ghcr.io/olgulve/olgulveprojektmanager-api:v1.2.0 \
  -n olgulve-production

# Watch rollout
kubectl rollout status deployment/olgulve-api -n olgulve-production
```

### Database Maintenance
```bash
# Create maintenance window
aws rds modify-db-cluster \
  --db-cluster-identifier olgulve-production \
  --preferred-maintenance-window "sun:04:00-sun:06:00"

# Manual vacuum
kubectl exec -it postgres-0 -- psql -U olgulve -c "VACUUM ANALYZE;"
```

### Certificate Renewal
```bash
# Check certificate expiry
openssl x509 -in /etc/letsencrypt/live/olgulve.no/cert.pem -noout -dates

# Force renewal
certbot renew --force-renewal
```

## Performance Optimization

### CDN Configuration
- Cache static assets for 1 year
- Use WebP/AVIF for images
- Enable Brotli compression
- Implement resource hints (preload, prefetch)

### Database Optimization
- Connection pooling via PgBouncer
- Read replicas for queries
- Proper indexing strategy
- Query optimization with EXPLAIN ANALYZE

### Application Optimization
- Horizontal scaling with HPA
- Redis caching strategy
- Async job processing
- GraphQL query batching

## Security Best Practices

### Network Security
- All traffic encrypted with TLS 1.3
- Network policies for pod-to-pod communication
- Private subnets for databases
- VPN access for administration

### Application Security
- JWT tokens with short expiry
- Rate limiting per IP/user
- Input validation and sanitization
- SQL injection prevention
- XSS protection headers

### Compliance
- GDPR data encryption
- Audit logging enabled
- Regular security scanning
- Penetration testing quarterly
- Compliance reports monthly

## Troubleshooting Guide

### Common Issues

#### High Memory Usage
```bash
# Check memory usage
kubectl top pods -n olgulve-production

# Restart pod if needed
kubectl delete pod <pod-name> -n olgulve-production
```

#### Database Connection Issues
```bash
# Check connection pool
kubectl exec -it pgbouncer-0 -- psql -U pgbouncer -c "SHOW POOLS;"

# Reset connections
kubectl exec -it pgbouncer-0 -- psql -U pgbouncer -c "RELOAD;"
```

#### Slow Response Times
```bash
# Check service metrics
curl -s http://localhost:9090/metrics | grep http_request_duration

# Enable debug logging
kubectl set env deployment/olgulve-api LOG_LEVEL=debug -n olgulve-production
```

## Contact Information

### Escalation Matrix
1. **Level 1**: On-call engineer
2. **Level 2**: Team lead
3. **Level 3**: Infrastructure architect
4. **Level 4**: CTO

### External Support
- **AWS Support**: Premium support ticket
- **GitHub Support**: Enterprise support
- **Monitoring Vendor**: 24/7 hotline

## Appendix

### Useful Commands
```bash
# Get all pods status
kubectl get pods -n olgulve-production -o wide

# Check logs
kubectl logs -f deployment/olgulve-api -n olgulve-production

# Database connection
kubectl exec -it postgres-0 -- psql -U olgulve

# Redis CLI
kubectl exec -it redis-0 -- redis-cli

# Port forwarding for debugging
kubectl port-forward service/olgulve-api 3333:3333 -n olgulve-production

# Backup status
aws s3 ls s3://olgulve-backups-prod/ --recursive --human-readable --summarize
```

### References
- [Kubernetes Documentation](https://kubernetes.io/docs/)
- [AWS EKS Best Practices](https://aws.github.io/aws-eks-best-practices/)
- [Terraform Documentation](https://www.terraform.io/docs/)
- [Vault Documentation](https://www.vaultproject.io/docs)
- [Prometheus Operator](https://prometheus-operator.dev/)

---

## Version History
- v1.0.0 - Initial production deployment (2025-08-26)

## License
Copyright © 2025 OLGulve. All rights reserved.