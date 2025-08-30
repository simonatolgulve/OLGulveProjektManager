# OLGulve Enterprise Disaster Recovery Runbook

## 🚨 Emergency Response Quick Reference

**For immediate emergencies, follow this order:**
1. **Assess** - Check system status
2. **Communicate** - Notify stakeholders 
3. **Execute** - Run recovery procedures
4. **Verify** - Test system functionality
5. **Document** - Record all actions taken

**Emergency Contacts:**
- On-call Engineer: +45-XXXX-XXXX
- Slack: #incidents
- Email: emergency@olgulve.dk

## Table of Contents

1. [System Overview](#system-overview)
2. [Recovery Objectives](#recovery-objectives)
3. [Backup System Architecture](#backup-system-architecture)
4. [Emergency Procedures](#emergency-procedures)
5. [Detailed Recovery Procedures](#detailed-recovery-procedures)
6. [Testing and Validation](#testing-and-validation)
7. [Post-Recovery Actions](#post-recovery-actions)
8. [Preventive Maintenance](#preventive-maintenance)

## System Overview

### Infrastructure Components
- **PostgreSQL Database**: Primary data store (Port 5433)
- **Redis Cache**: Session and cache data (Port 6380)  
- **MinIO Storage**: Document and file storage (Port 9002)
- **RabbitMQ**: Message queuing (Port 5673)
- **Web Application**: Next.js frontend (Port 3000)
- **API Server**: Node.js backend (Port 3333)
- **AI Services**: Python ML pipeline

### Backup Infrastructure Location
```
/home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/
├── postgresql-backup.sh       # Database backup script
├── minio-backup.sh            # Object storage backup  
├── redis-backup.sh            # Cache backup
├── file-backup.sh             # File system backup
├── backup-scheduler.sh        # Orchestration script
├── backup-monitor.sh          # Monitoring and alerting
└── backup-restore-procedures.sh  # Restore procedures
```

## Recovery Objectives

- **RTO (Recovery Time Objective)**: 15 minutes maximum
- **RPO (Recovery Point Objective)**: 5 minutes maximum
- **Availability Target**: 99.9% uptime
- **Data Loss Tolerance**: Less than 5 minutes of transactions

## Backup System Architecture

### Automated Backup Schedule
```bash
# Daily full backups at 2:00 AM
0 2 * * * /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/backup-scheduler.sh run-database-backup full

# Incremental backups every 6 hours
0 */6 * * * /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/backup-scheduler.sh run-database-backup incremental

# File backups daily at 3:00 AM  
0 3 * * * /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/backup-scheduler.sh run-file-backup full

# Continuous monitoring every 5 minutes
*/5 * * * * /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/backup-monitor.sh health-check
```

### Geographic Backup Storage
- **Primary**: Local disk storage
- **Secondary**: AWS S3 (configurable)
- **Cross-region**: EU-West-1 (configurable)
- **Retention**: 30 days for database, 90 days for files

## Emergency Procedures

### 🔥 Complete System Failure (Priority 1)

**Response Time: < 1 minute**

```bash
# 1. Quick system assessment
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup
./backup-monitor.sh health-check

# 2. Find latest backup
ls -la /var/backups/olgulve/postgres/full/ | tail -5
ls -la /var/backups/olgulve/minio/full/ | tail -5

# 3. Start recovery process
./backup-restore-procedures.sh full-system-restore --backup-date YYYYMMDD_HHMMSS

# 4. Verify system health
docker-compose ps
./backup-monitor.sh health-check
```

### ⚠️ Database Corruption (Priority 1)

```bash
# 1. Stop application servers immediately
docker stop olgulve-api olgulve-web

# 2. Assess database state
docker exec olgulve-postgres psql -U olgulve -c "SELECT version();"

# 3. Restore from latest backup
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup
LATEST_BACKUP=$(find /var/backups/olgulve/postgres/full -name "*.sql.gz*" -type f | sort | tail -1)
./postgresql-backup.sh restore --backup-file "$LATEST_BACKUP"

# 4. Restart services and verify
docker start olgulve-postgres olgulve-api olgulve-web
sleep 30
curl -f http://localhost:3333/api/health || echo "API health check failed"
```

### 📦 Storage System Failure (Priority 2)

```bash
# 1. Check MinIO status
docker exec olgulve-minio mc admin info local

# 2. Restore from backup
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup
LATEST_MINIO_BACKUP=$(find /var/backups/olgulve/minio/full -name "*.tar.gz*" -type f | sort | tail -1)
./minio-backup.sh restore --backup-file "$LATEST_MINIO_BACKUP"

# 3. Verify bucket integrity
./minio-backup.sh status
```

### 💾 Cache System Failure (Priority 3)

```bash
# 1. Check Redis status
docker exec olgulve-redis redis-cli ping

# 2. Restore Redis data
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup
LATEST_REDIS_BACKUP=$(find /var/backups/olgulve/redis/rdb -name "*.rdb*" -type f | sort | tail -1)
./redis-backup.sh restore-rdb --backup-file "$LATEST_REDIS_BACKUP"

# 3. Verify cache functionality
docker exec olgulve-redis redis-cli info stats
```

## Detailed Recovery Procedures

### PostgreSQL Point-in-Time Recovery (PITR)

```bash
# 1. Stop database
docker stop olgulve-postgres

# 2. Find recovery point
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup
./postgresql-backup.sh status

# 3. Restore to specific point in time
./postgresql-backup.sh restore-pitr --target-time "2025-01-18 14:30:00"

# 4. Verify data integrity
docker start olgulve-postgres
docker exec olgulve-postgres psql -U olgulve -c "SELECT COUNT(*) FROM projects;"
```

### Cross-Region Restore

```bash
# 1. Download from S3 if local backups unavailable
export AWS_PROFILE=olgulve-backup
aws s3 cp s3://olgulve-backups-eu-west-1/postgres/full/latest.sql.gz /tmp/

# 2. Restore from remote backup
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup
./postgresql-backup.sh restore --backup-file /tmp/latest.sql.gz

# 3. Restart replication
./minio-backup.sh setup-replication
```

### Application Recovery Sequence

```bash
# 1. Infrastructure layer (in order)
docker start olgulve-postgres
sleep 10
docker start olgulve-redis
sleep 5
docker start olgulve-rabbitmq
sleep 5
docker start olgulve-minio
sleep 10

# 2. Application layer
docker start olgulve-api
sleep 15
docker start olgulve-web
sleep 10

# 3. AI services
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services
docker-compose up -d
```

## Testing and Validation

### Monthly Disaster Recovery Test

```bash
#!/bin/bash
# Monthly DR test script

echo "=== OLGulve Monthly DR Test ==="
echo "Date: $(date)"
echo "Operator: $USER"

# 1. Create test backup
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup
./postgresql-backup.sh full-backup
./minio-backup.sh full-backup
./redis-backup.sh rdb-backup

# 2. Test restore procedures (non-destructive)
./backup-restore-procedures.sh test-restore --dry-run

# 3. Verify backup integrity
./backup-monitor.sh health-check

# 4. Test monitoring alerts
./backup-monitor.sh test-alerts

# 5. Document results
echo "DR Test completed at $(date)" >> /var/log/olgulve/dr-tests.log
```

### Backup Integrity Verification

```bash
# Daily integrity check
cd /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup

# Verify PostgreSQL backup
LATEST_PG_BACKUP=$(find /var/backups/olgulve/postgres/full -name "*.sql.gz*" -type f | sort | tail -1)
if [ -f "${LATEST_PG_BACKUP}.sha256" ]; then
    sha256sum -c "${LATEST_PG_BACKUP}.sha256" || echo "PostgreSQL backup checksum failed!"
fi

# Verify MinIO backup
LATEST_MINIO_BACKUP=$(find /var/backups/olgulve/minio/full -name "*.tar.gz*" -type f | sort | tail -1)
if [ -f "${LATEST_MINIO_BACKUP}.sha256" ]; then
    sha256sum -c "${LATEST_MINIO_BACKUP}.sha256" || echo "MinIO backup checksum failed!"
fi

# Test restore functionality (to test environment)
./backup-restore-procedures.sh test-restore-to-staging
```

### Performance Impact Assessment

```bash
# Monitor backup impact on production
echo "=== Backup Performance Impact ==="

# Before backup
docker exec olgulve-postgres psql -U olgulve -c "SELECT * FROM pg_stat_activity WHERE state = 'active';"

# During backup
./postgresql-backup.sh full-backup &
BACKUP_PID=$!

# Monitor system resources
while kill -0 $BACKUP_PID 2>/dev/null; do
    echo "CPU: $(top -bn1 | grep "Cpu(s)" | awk '{print $2}')"
    echo "Memory: $(free -h | grep Mem | awk '{print $3"/"$2}')"
    sleep 30
done

echo "Backup completed with minimal impact"
```

## Post-Recovery Actions

### System Health Validation Checklist

```bash
#!/bin/bash
# Post-recovery validation script

echo "=== Post-Recovery Validation ==="

# Database connectivity
if docker exec olgulve-postgres psql -U olgulve -c "SELECT 1;" >/dev/null 2>&1; then
    echo "✅ Database connectivity: OK"
else
    echo "❌ Database connectivity: FAILED"
fi

# API health
if curl -f -s http://localhost:3333/api/health >/dev/null 2>&1; then
    echo "✅ API health: OK"
else
    echo "❌ API health: FAILED"
fi

# Web application
if curl -f -s http://localhost:3000 >/dev/null 2>&1; then
    echo "✅ Web application: OK"
else
    echo "❌ Web application: FAILED"
fi

# MinIO storage
if docker exec olgulve-minio mc ls local >/dev/null 2>&1; then
    echo "✅ MinIO storage: OK"
else
    echo "❌ MinIO storage: FAILED"
fi

# Redis cache
if docker exec olgulve-redis redis-cli ping | grep -q PONG; then
    echo "✅ Redis cache: OK"
else
    echo "❌ Redis cache: FAILED"
fi

# Data consistency checks
docker exec olgulve-postgres psql -U olgulve -c "
    SELECT 
        'Users: ' || COUNT(*) FROM users UNION ALL
        SELECT 'Projects: ' || COUNT(*) FROM projects UNION ALL
        SELECT 'Documents: ' || COUNT(*) FROM documents;
"
```

### Communication Template

```markdown
## Recovery Complete Notification

**Incident**: Database corruption and system recovery
**Start Time**: 2025-01-18 14:30 UTC
**Resolution Time**: 2025-01-18 14:45 UTC  
**Total Downtime**: 15 minutes

**Services Restored**:
- ✅ Database (PostgreSQL)
- ✅ Web Application
- ✅ API Services  
- ✅ File Storage (MinIO)
- ✅ Cache (Redis)

**Data Recovery**:
- Recovery Point: 2025-01-18 14:25 UTC
- Data Loss: < 5 minutes
- Backup Used: /var/backups/olgulve/postgres/full/olgulve_full_20250118_142500.sql.gz

**Next Steps**:
- [ ] Monitor system for 2 hours
- [ ] Conduct post-incident review
- [ ] Update procedures based on lessons learned

**Contact**: emergency@olgulve.dk for any issues
```

## Preventive Maintenance

### Daily Automated Tasks

```bash
# /etc/cron.d/olgulve-backup-maintenance
# Daily backup health monitoring
0 6 * * * /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/backup-monitor.sh health-check

# Weekly cleanup of old backups  
0 2 * * 0 /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/postgresql-backup.sh cleanup
0 2 * * 0 /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/minio-backup.sh cleanup
0 2 * * 0 /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/redis-backup.sh cleanup

# Monthly disaster recovery test
0 3 1 * * /home/olgulve/OLGulveManager/OLGulveProjektManager/infrastructure/backup/dr-test-monthly.sh
```

### Monitoring Integration

```yaml
# prometheus.yml alerts
groups:
  - name: backup_alerts
    rules:
      - alert: BackupFailed
        expr: time() - backup_last_success_timestamp > 86400
        for: 0m
        labels:
          severity: critical
        annotations:
          summary: "Backup has not succeeded in 24 hours"
          
      - alert: BackupDiskSpaceLow
        expr: (backup_disk_free_bytes / backup_disk_total_bytes) < 0.15
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "Backup disk space is below 15%"
```

### Security Considerations

```bash
# Backup encryption setup
export ENCRYPTION_KEY="$(openssl rand -base64 32)"
echo "ENCRYPTION_KEY=$ENCRYPTION_KEY" >> /home/olgulve/OLGulveManager/OLGulveProjektManager/.env

# Set secure permissions
chmod 700 /var/backups/olgulve
chmod 600 /var/backups/olgulve/*/*.enc

# Rotate encryption keys quarterly
./backup-security.sh rotate-keys --backup-location /var/backups/olgulve
```

---

## Emergency Decision Tree

```
System Alert Received
├── Is data at risk?
│   ├── YES → Execute Recovery (Priority 1)
│   └── NO → Monitor and investigate
├── Is application down?
│   ├── YES → Quick restart → Still down? → Execute Recovery
│   └── NO → Performance issues? → Scale/optimize
└── Is backup failing?
    ├── YES → Fix backup → Test restore
    └── NO → Routine monitoring
```

**Remember**: When in doubt, prioritize data integrity over uptime. A controlled recovery is better than data corruption.

---

**Document Version**: 2.0  
**Last Updated**: January 18, 2025  
**Next Review**: February 18, 2025  
**Maintained By**: Infrastructure Team  
**Emergency Contact**: +45-XXXX-XXXX