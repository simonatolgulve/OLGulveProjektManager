# OLGulve Disaster Recovery Runbook

## Overview
This runbook provides step-by-step procedures for recovering the OLGulve flooring management system from various disaster scenarios.

## Emergency Contacts

| Role | Contact | Phone | Email |
|------|---------|-------|--------|
| System Administrator | [Name] | [Phone] | admin@olgulve.no |
| Database Administrator | [Name] | [Phone] | dba@olgulve.no |
| DevOps Lead | [Name] | [Phone] | devops@olgulve.no |
| Emergency Escalation | [Name] | [Phone] | emergency@olgulve.no |

## Recovery Time Objectives (RTO) & Recovery Point Objectives (RPO)

| Component | RTO | RPO | Criticality |
|-----------|-----|-----|-------------|
| PostgreSQL Database | 30 minutes | 15 minutes | Critical |
| Application Services | 15 minutes | 1 hour | High |
| File Storage | 1 hour | 4 hours | Medium |
| Monitoring Systems | 2 hours | 24 hours | Low |

## Disaster Scenarios

### 1. Complete System Failure

#### Symptoms
- All services unresponsive
- No database connectivity
- Web application returns 5xx errors
- Monitoring alerts firing

#### Recovery Steps

**Step 1: Initial Assessment (5 minutes)**
```bash
# Check system status
systemctl status docker
docker ps -a
docker-compose ps

# Check disk space
df -h

# Check network connectivity
ping 8.8.8.8
```

**Step 2: Restore Infrastructure (10 minutes)**
```bash
cd /home/olgulve/OLGulveManager/OLGulveProjektManager

# Stop any running services
./stop-all-services.sh

# Clean up containers and volumes if corrupted
docker system prune -f
docker volume prune -f

# Start infrastructure services
docker-compose up -d postgres redis rabbitmq minio
```

**Step 3: Restore Database (15 minutes)**
```bash
# Find latest backup
ls -la /var/backups/olgulve/postgres/full/

# Restore database
./infrastructure/backup/postgresql-backup.sh restore \
  --backup-file /var/backups/olgulve/postgres/full/latest_backup.sql.gz.enc \
  --restore-db olgulve_db_restored

# Switch to restored database
# Update DATABASE_URL in environment files
```

**Step 4: Restore Files (10 minutes)**
```bash
# Restore file storage
./infrastructure/backup/file-backup.sh restore \
  --backup-file /var/backups/olgulve/files/full/latest_files_backup.tar.gz.enc \
  --restore-dir /tmp/olgulve_files_restore

# Copy restored files to appropriate locations
cp -r /tmp/olgulve_files_restore/uploads/* /app/uploads/
cp -r /tmp/olgulve_files_restore/documents/* /app/documents/
```

**Step 5: Start Application Services (5 minutes)**
```bash
# Start application services
docker-compose up -d api web ai-services

# Verify services are healthy
./infrastructure/deployment/zero-downtime-deploy.sh health --service api
./infrastructure/deployment/zero-downtime-deploy.sh health --service web
```

**Step 6: Verify Recovery**
```bash
# Test database connectivity
./apps/api/src/tools/test-db-connection.js

# Test API endpoints
curl -f http://localhost/api/health

# Test web application
curl -f http://localhost/

# Check monitoring
curl -f http://localhost:8080/nginx_status
```

### 2. Database Corruption

#### Symptoms
- PostgreSQL crashes repeatedly
- Database consistency errors
- Transaction rollback errors

#### Recovery Steps

**Step 1: Stop Application Services**
```bash
docker-compose stop api web ai-services
```

**Step 2: Assess Database Damage**
```bash
# Connect to PostgreSQL container
docker exec -it olgulve-postgres bash

# Check database integrity
pg_checksums -D /var/lib/postgresql/data

# Check for corruption
vacuumdb --all --analyze --verbose
```

**Step 3: Restore from Point-in-Time Recovery**
```bash
# Stop PostgreSQL
docker-compose stop postgres

# Backup corrupted data (for forensics)
cp -r /var/lib/docker/volumes/olgulve-postgres-data/_data /tmp/corrupted_postgres_$(date +%s)

# Restore from base backup
./infrastructure/backup/postgresql-backup.sh restore \
  --backup-file /var/backups/olgulve/postgres/base/base_20231201_120000.tar.gz

# Apply WAL files for point-in-time recovery
# (This would be done during the restore process)
```

**Step 4: Restart Services**
```bash
docker-compose up -d postgres
# Wait for database to be ready
docker-compose up -d api web ai-services
```

### 3. File Storage Loss

#### Symptoms
- Unable to access uploaded files
- MinIO/file storage returns errors
- Document processing fails

#### Recovery Steps

**Step 1: Assess File Storage**
```bash
# Check MinIO status
docker logs olgulve-minio

# Check file system
df -h
ls -la /var/lib/docker/volumes/olgulve-minio-data/_data
```

**Step 2: Restore from Backup**
```bash
# Stop MinIO
docker-compose stop minio

# Find latest file backup
./infrastructure/backup/file-backup.sh status

# Restore files
./infrastructure/backup/file-backup.sh restore \
  --backup-file /var/backups/olgulve/files/full/olgulve_files_20231201_120000.tar.gz.enc

# Copy files to MinIO data directory
cp -r /tmp/olgulve_restore_*/uploads/* /var/lib/docker/volumes/olgulve-minio-data/_data/
```

**Step 3: Restart File Storage**
```bash
docker-compose up -d minio
```

### 4. Network Partition

#### Symptoms
- Services can't communicate
- Database connection timeouts
- Load balancer health checks failing

#### Recovery Steps

**Step 1: Diagnose Network Issues**
```bash
# Check Docker networks
docker network ls
docker network inspect olgulve-network

# Test connectivity between containers
docker exec olgulve-api ping postgres
docker exec olgulve-web ping api
```

**Step 2: Recreate Docker Networks**
```bash
# Stop all services
docker-compose down

# Remove and recreate networks
docker network rm olgulve-network frontend backend
docker network create olgulve-network
docker network create frontend
docker network create backend

# Restart services
docker-compose up -d
```

### 5. Load Balancer Failure

#### Symptoms
- External traffic cannot reach services
- 502/503 errors from load balancer
- Health checks failing

#### Recovery Steps

**Step 1: Check Load Balancer Status**
```bash
# Check HAProxy/NGINX status
docker logs olgulve-haproxy
docker logs olgulve-nginx

# Check configuration
docker exec olgulve-haproxy haproxy -c -f /usr/local/etc/haproxy/haproxy.cfg
```

**Step 2: Restart Load Balancer**
```bash
# Restart load balancer
docker-compose restart haproxy nginx

# Or use zero-downtime deployment
./infrastructure/deployment/zero-downtime-deploy.sh deploy --service nginx --strategy rolling
```

**Step 3: Failover to Backup Load Balancer**
```bash
# If primary load balancer fails, start backup instance
docker-compose -f docker-compose.loadbalancer.yml up -d haproxy-backup

# Update DNS to point to backup instance
# (This would be done through your DNS provider)
```

## Recovery Verification Checklist

### Database Recovery Verification
- [ ] Database is accessible
- [ ] All tables are present
- [ ] Data integrity checks pass
- [ ] Application can connect to database
- [ ] Recent transactions are present

```bash
# Verification commands
psql -h postgres -U olgulve -d olgulve_db -c "SELECT COUNT(*) FROM users;"
psql -h postgres -U olgulve -d olgulve_db -c "SELECT MAX(created_at) FROM projects;"
```

### Application Recovery Verification
- [ ] API health endpoint responds
- [ ] Web application loads
- [ ] User authentication works
- [ ] File uploads function
- [ ] Database operations succeed

```bash
# Verification commands
curl -f http://localhost/api/health
curl -f http://localhost/api/users/me -H "Authorization: Bearer $TOKEN"
curl -f -X POST http://localhost/api/documents/upload -F "file=@test.pdf"
```

### File Storage Recovery Verification
- [ ] MinIO is accessible
- [ ] Existing files can be downloaded
- [ ] New files can be uploaded
- [ ] Backup files are present

```bash
# Verification commands
curl -f http://localhost:9000/minio/health/ready
aws s3 ls s3://olgulve-file-backups/ --endpoint-url http://localhost:9000
```

## Post-Recovery Actions

### 1. Update Monitoring
```bash
# Restart monitoring stack
docker-compose -f docker-compose.monitoring.yml up -d

# Verify alerts are working
curl -f http://localhost:9090/api/v1/alerts
```

### 2. Verify Backups
```bash
# Test backup systems
./infrastructure/backup/postgresql-backup.sh status
./infrastructure/backup/file-backup.sh status

# Schedule immediate backup
./infrastructure/backup/postgresql-backup.sh full-backup
./infrastructure/backup/file-backup.sh full-backup
```

### 3. Documentation and Communication
- [ ] Update incident log with recovery details
- [ ] Notify stakeholders of service restoration
- [ ] Schedule post-incident review
- [ ] Update runbook with lessons learned

### 4. Security Review
```bash
# Check for unauthorized access
grep -i "failed\|invalid\|unauthorized" /var/log/olgulve/*/
tail -100 /var/log/auth.log

# Verify SSL certificates
./ssl/generate-certs.sh verify

# Check firewall rules
iptables -L
```

## Common Issues and Solutions

### Issue: Database Won't Start After Recovery
**Symptoms:** PostgreSQL container exits immediately
**Solution:**
```bash
# Check PostgreSQL logs
docker logs olgulve-postgres

# Common fix: Reset permissions
docker exec olgulve-postgres chown -R postgres:postgres /var/lib/postgresql/data
docker-compose restart postgres
```

### Issue: File Permissions After Restore
**Symptoms:** Permission denied errors when accessing files
**Solution:**
```bash
# Fix file permissions
sudo chown -R 1000:1000 /app/uploads
sudo chown -R 1000:1000 /app/documents
sudo chmod -R 755 /app/uploads
sudo chmod -R 755 /app/documents
```

### Issue: SSL Certificate Problems
**Symptoms:** HTTPS not working, certificate errors
**Solution:**
```bash
# Regenerate certificates
./ssl/generate-certs.sh self-signed

# Or restore Let's Encrypt certificates
./ssl/generate-certs.sh letsencrypt --email admin@olgulve.no
```

### Issue: Cache Corruption
**Symptoms:** Application behaves unexpectedly, stale data
**Solution:**
```bash
# Flush Redis cache
docker exec olgulve-redis redis-cli FLUSHALL

# Restart application services
docker-compose restart api web
```

## Preventive Measures

### Regular Health Checks
```bash
#!/bin/bash
# Daily health check script
curl -f http://localhost/api/health || echo "API health check failed"
curl -f http://localhost/health || echo "Load balancer health check failed"
./infrastructure/backup/postgresql-backup.sh status
./infrastructure/backup/file-backup.sh status
```

### Backup Verification
```bash
#!/bin/bash
# Weekly backup verification
LATEST_BACKUP=$(ls -t /var/backups/olgulve/postgres/full/*.sql.gz.enc | head -1)
./infrastructure/backup/postgresql-backup.sh restore \
  --backup-file "$LATEST_BACKUP" \
  --restore-db olgulve_test_restore

# Test restored database
psql -h postgres -U olgulve -d olgulve_test_restore -c "SELECT 1;"
```

## Emergency Shutdown Procedures

### Graceful Shutdown
```bash
# Stop application services first
docker-compose stop web api ai-services

# Stop infrastructure services
docker-compose stop nginx haproxy redis rabbitmq

# Stop database last
docker-compose stop postgres

# Stop monitoring
docker-compose -f docker-compose.monitoring.yml stop
```

### Emergency Shutdown
```bash
# Immediate shutdown of all services
docker stop $(docker ps -q)

# If system is unresponsive
sudo systemctl stop docker
```

## Recovery Time Tracking

| Step | Expected Time | Actual Time | Notes |
|------|--------------|-------------|--------|
| Initial Assessment | 5 minutes | | |
| Infrastructure Restore | 10 minutes | | |
| Database Restore | 15 minutes | | |
| File Restore | 10 minutes | | |
| Service Start | 5 minutes | | |
| Verification | 10 minutes | | |
| **Total** | **55 minutes** | | |

## Contact Information During Recovery

### Internal Team
- Operations Center: ops@olgulve.no
- Technical Lead: tech-lead@olgulve.no
- Management: management@olgulve.no

### External Vendors
- Cloud Provider: [Support Contact]
- Backup Service: [Support Contact]
- Network Provider: [Support Contact]

---

**Last Updated:** $(date)
**Version:** 1.0
**Next Review:** $(date -d "+3 months")

**Recovery Success Criteria:**
- [ ] All services operational within RTO
- [ ] Data loss within acceptable RPO
- [ ] All critical functions verified
- [ ] Monitoring and alerting restored
- [ ] Incident documentation complete