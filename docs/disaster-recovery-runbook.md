# Disaster Recovery and Retry Mechanisms - Operational Runbook

## Overview

This runbook provides comprehensive procedures for disaster recovery, backup management, and retry queue operations for the OLGulve Project Manager system.

## Table of Contents

1. [System Architecture](#system-architecture)
2. [Backup Procedures](#backup-procedures)
3. [Disaster Recovery Procedures](#disaster-recovery-procedures)
4. [Retry Queue Management](#retry-queue-management)
5. [Monitoring and Alerting](#monitoring-and-alerting)
6. [Emergency Procedures](#emergency-procedures)
7. [Preventive Maintenance](#preventive-maintenance)
8. [Troubleshooting Guide](#troubleshooting-guide)

## System Architecture

### Components Overview

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   PostgreSQL    │    │    RabbitMQ     │    │      Redis      │
│   (Database)    │    │   (Messaging)   │    │    (Cache)      │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │                       │
         └───────────────────────┼───────────────────────┘
                                 │
         ┌─────────────────────────────────────────────────┐
         │              OLGulve API                        │
         │  ┌─────────────────┐  ┌─────────────────────┐  │
         │  │ Disaster Recovery│  │   Retry Queue       │  │
         │  │    Service      │  │    Service          │  │
         │  └─────────────────┘  └─────────────────────┘  │
         └─────────────────────────────────────────────────┘
                                 │
         ┌─────────────────────────────────────────────────┐
         │           Monitoring Stack                      │
         │ Prometheus │ Grafana │ AlertManager │ Loki     │
         └─────────────────────────────────────────────────┘
```

### Recovery Objectives

- **RTO (Recovery Time Objective)**: 15 minutes
- **RPO (Recovery Point Objective)**: 5 minutes
- **Availability Target**: 99.9%

## Backup Procedures

### Automated Backup Schedule

```bash
# Full backup - Daily at 2:00 AM
0 2 * * * /usr/local/bin/backup-system full

# Incremental backup - Every 6 hours
0 */6 * * * /usr/local/bin/backup-system incremental

# Backup verification - Daily at 4:00 AM
0 4 * * * /usr/local/bin/backup-system verify
```

### Manual Backup Commands

#### Full System Backup
```bash
# Via API
curl -X POST http://localhost:3000/api/disaster-recovery/backup/full \
  -H "Authorization: Bearer $API_TOKEN"

# Via backup script
node apps/api/scripts/backup-system.ts full

# Via Docker
docker exec olgulve-backup-manager npm run backup:full
```

#### Component-Specific Backups

**PostgreSQL**
```bash
# Manual database backup
pg_dump -h localhost -p 5432 -U olgulve -d olgulve_db > backup_$(date +%Y%m%d_%H%M%S).sql

# With Docker
docker exec olgulve-postgres pg_dump -U olgulve olgulve_db > backup_$(date +%Y%m%d_%H%M%S).sql
```

**Redis**
```bash
# Trigger Redis save
redis-cli BGSAVE

# Copy dump file
cp /var/lib/redis/dump.rdb redis_backup_$(date +%Y%m%d_%H%M%S).rdb
```

**MinIO**
```bash
# Backup MinIO data
mc mirror minio/olgulve-bucket /backups/minio/$(date +%Y%m%d_%H%M%S)/
```

**RabbitMQ**
```bash
# Export definitions
curl -u admin:changeme http://localhost:15672/api/definitions > rabbitmq_backup_$(date +%Y%m%d_%H%M%S).json
```

### Backup Verification

```bash
# Verify backup integrity
curl -X POST http://localhost:3000/api/disaster-recovery/backup/verify \
  -H "Content-Type: application/json" \
  -d '{"backupTimestamp": "2025-01-18T02-00-00-000Z"}'

# List available backups
curl http://localhost:3000/api/disaster-recovery/backups
```

## Disaster Recovery Procedures

### Recovery Scenarios

#### Scenario 1: Complete System Failure

**Step 1: Assess the Situation**
```bash
# Check system status
curl http://localhost:3000/api/disaster-recovery/status

# Check monitoring dashboard
open http://localhost:3001 # Grafana
```

**Step 2: Identify Latest Backup**
```bash
# List recent backups
ls -la /backups/ | head -10

# Verify backup integrity
curl -X POST http://localhost:3000/api/disaster-recovery/backup/verify \
  -d '{"backupTimestamp": "LATEST_TIMESTAMP"}'
```

**Step 3: Initiate Recovery**
```bash
# Start recovery process (DRILL MODE for testing)
curl -X POST http://localhost:3000/api/disaster-recovery/restore \
  -H "Content-Type: application/json" \
  -d '{
    "backupTimestamp": "2025-01-18T02-00-00-000Z",
    "drillMode": true
  }'

# For PRODUCTION recovery (use with extreme caution)
curl -X POST http://localhost:3000/api/disaster-recovery/restore \
  -H "Content-Type: application/json" \
  -d '{
    "backupTimestamp": "2025-01-18T02-00-00-000Z",
    "drillMode": false
  }'
```

#### Scenario 2: Database Corruption

**Step 1: Stop Application**
```bash
docker stop olgulve-api
```

**Step 2: Restore Database**
```bash
# Drop existing database (CAUTION!)
docker exec olgulve-postgres psql -U olgulve -c "DROP DATABASE olgulve_db;"
docker exec olgulve-postgres psql -U olgulve -c "CREATE DATABASE olgulve_db;"

# Restore from backup
cat /backups/backup-TIMESTAMP/postgres-backup.sql | \
  docker exec -i olgulve-postgres psql -U olgulve -d olgulve_db
```

**Step 3: Restart and Verify**
```bash
docker start olgulve-api

# Verify application health
curl http://localhost:3000/api/health
```

#### Scenario 3: Queue System Failure

**Step 1: Assess Queue Health**
```bash
# Check queue metrics
curl http://localhost:3000/api/disaster-recovery/queues/metrics

# Check RabbitMQ status
docker exec olgulve-rabbitmq rabbitmq-diagnostics status
```

**Step 2: Drain Failed Queues**
```bash
# Get failed messages
curl http://localhost:3000/api/disaster-recovery/rabbitmq/failed-messages

# Drain problematic queue
curl -X POST http://localhost:3000/api/disaster-recovery/queues/drain \
  -d '{"queueName": "QUEUE_NAME"}'
```

**Step 3: Restore Queue Definitions**
```bash
# Restore RabbitMQ definitions
curl -u admin:changeme -X POST http://localhost:15672/api/definitions \
  -H "Content-Type: application/json" \
  -d @/backups/backup-TIMESTAMP/rabbitmq-backup.json
```

### Recovery Testing (Drill Mode)

**Monthly Disaster Recovery Drill**
```bash
# Run automated drill
curl -X POST http://localhost:3000/api/disaster-recovery/drill

# Check drill results
curl http://localhost:3000/api/disaster-recovery/alerts?resolved=false
```

## Retry Queue Management

### Failed Job Management

#### View Failed Jobs
```bash
# Get failed jobs with filters
curl "http://localhost:3000/api/disaster-recovery/failed-jobs?queueName=document-processing&limit=20"

# Get job details
curl http://localhost:3000/api/disaster-recovery/failed-jobs/JOB_ID
```

#### Retry Failed Jobs

**Single Job Retry**
```bash
curl -X POST http://localhost:3000/api/disaster-recovery/failed-jobs/JOB_ID/retry \
  -H "Content-Type: application/json" \
  -d '{
    "retryPolicy": {
      "maxAttempts": 5,
      "backoffType": "exponential",
      "baseDelay": 10000
    }
  }'
```

**Batch Retry**
```bash
curl -X POST http://localhost:3000/api/disaster-recovery/failed-jobs/batch-retry \
  -H "Content-Type: application/json" \
  -d '{
    "jobIds": ["job1", "job2", "job3"],
    "retryPolicy": {
      "maxAttempts": 3,
      "backoffType": "exponential"
    }
  }'
```

### RabbitMQ Dead Letter Queue

#### Monitor Dead Letter Queue
```bash
# Check DLQ status
curl http://localhost:3000/api/disaster-recovery/rabbitmq/failed-messages

# RabbitMQ Management UI
open http://localhost:15672
```

#### Retry from Dead Letter Queue
```bash
curl -X POST http://localhost:3000/api/disaster-recovery/rabbitmq/failed-messages/MESSAGE_ID/retry \
  -H "Content-Type: application/json" \
  -d '{"targetQueue": "original-queue-name"}'
```

## Monitoring and Alerting

### Dashboard Access

- **Grafana Dashboard**: http://localhost:3001
  - Username: admin
  - Password: changeme (change in production)

- **Prometheus**: http://localhost:9090
- **AlertManager**: http://localhost:9093
- **RabbitMQ Management**: http://localhost:15672

### Key Metrics to Monitor

#### System Health
- CPU usage > 80%
- Memory usage > 85%
- Disk usage > 85%
- Network connectivity

#### Application Health
- API response time > 2s
- Error rate > 5%
- Queue processing backlog
- Failed job accumulation

#### Backup Health
- Last successful backup age
- Backup size anomalies
- Backup duration
- DR drill success rate

### Alert Management

#### Acknowledge Alert
```bash
curl -X POST http://localhost:3000/api/disaster-recovery/alerts/ALERT_ID/acknowledge \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "admin",
    "note": "Investigating issue"
  }'
```

#### Resolve Alert
```bash
curl -X POST http://localhost:3000/api/disaster-recovery/alerts/ALERT_ID/resolve \
  -H "Content-Type: application/json" \
  -d '{"userId": "admin"}'
```

## Emergency Procedures

### System Degradation Response

**Level 1: Warning (Response < 5 minutes)**
1. Check monitoring dashboards
2. Acknowledge alerts
3. Assess if manual intervention is needed
4. Document findings

**Level 2: Critical (Response < 2 minutes)**
1. Immediately check system health
2. Identify failing components
3. Attempt automatic recovery
4. Escalate if needed
5. Prepare for manual recovery

**Level 3: Disaster (Response < 1 minute)**
1. Activate disaster recovery plan
2. Notify stakeholders
3. Begin recovery procedures
4. Document all actions
5. Conduct post-incident review

### Emergency Contacts

```yaml
Primary Oncall: +45-XXXX-XXXX
Secondary Oncall: +45-YYYY-YYYY
Infrastructure Team: infrastructure@olgulve.dk
Management: management@olgulve.dk

Slack Channels:
  - #incidents
  - #infrastructure
  - #alerts
```

### Communication Templates

**Incident Declaration**
```
🚨 INCIDENT DECLARED 🚨
Time: [TIME]
Severity: [CRITICAL/HIGH/MEDIUM]
Description: [BRIEF_DESCRIPTION]
Impact: [USER_IMPACT]
ETA: [ESTIMATED_RESOLUTION]
Updates: Every 15 minutes in #incidents
```

**Resolution Notice**
```
✅ INCIDENT RESOLVED ✅
Time: [TIME]
Duration: [DURATION]
Root Cause: [BRIEF_CAUSE]
Actions Taken: [SUMMARY]
Post-mortem: [DATE/TIME]
```

## Preventive Maintenance

### Daily Tasks
- [ ] Check backup completion
- [ ] Review monitoring alerts
- [ ] Verify system health metrics
- [ ] Check disk space utilization

### Weekly Tasks
- [ ] Review failed job patterns
- [ ] Analyze performance trends
- [ ] Update documentation
- [ ] Clean up old backups

### Monthly Tasks
- [ ] Run disaster recovery drill
- [ ] Review and update procedures
- [ ] Performance optimization review
- [ ] Security audit of DR systems

### Quarterly Tasks
- [ ] Full DR procedure review
- [ ] Update emergency contacts
- [ ] Review retention policies
- [ ] Conduct tabletop exercises

## Troubleshooting Guide

### Common Issues

#### Backup Failures

**Issue**: Backup taking too long
```bash
# Check backup process
ps aux | grep backup
docker logs olgulve-backup-manager

# Check disk I/O
iostat -x 1

# Solution: Schedule during low-traffic hours
```

**Issue**: Backup size anomaly
```bash
# Compare with previous backups
ls -lah /backups/backup-*/

# Check for data growth
du -sh /var/lib/postgresql/data
du -sh /var/lib/redis
du -sh /var/lib/minio

# Solution: Investigate unexpected data growth
```

#### Queue Processing Issues

**Issue**: Messages stuck in dead letter queue
```bash
# Investigate message patterns
curl http://localhost:3000/api/disaster-recovery/rabbitmq/failed-messages

# Check application logs
docker logs olgulve-api | grep ERROR

# Solution: Fix application logic and retry messages
```

**Issue**: High retry rate
```bash
# Analyze retry patterns
curl http://localhost:3000/api/disaster-recovery/failed-jobs?errorType=timeout

# Check resource utilization
curl http://localhost:3000/api/disaster-recovery/metrics

# Solution: Optimize retry policies or increase resources
```

#### Monitoring Issues

**Issue**: Prometheus not scraping targets
```bash
# Check Prometheus targets
curl http://localhost:9090/api/v1/targets

# Verify network connectivity
docker exec olgulve-prometheus ping redis-exporter

# Solution: Fix network configuration or exporter settings
```

**Issue**: Grafana dashboard not loading
```bash
# Check Grafana logs
docker logs olgulve-grafana

# Verify data source
curl http://localhost:3001/api/datasources

# Solution: Reconfigure data source or restart service
```

### Performance Optimization

#### Database Performance
```sql
-- Check slow queries
SELECT query, mean_time, calls 
FROM pg_stat_statements 
ORDER BY mean_time DESC 
LIMIT 10;

-- Check index usage
SELECT schemaname, tablename, attname, n_distinct, correlation 
FROM pg_stats 
WHERE tablename = 'your_table';
```

#### Queue Performance
```bash
# Monitor queue throughput
watch -n 5 'curl -s http://localhost:3000/api/disaster-recovery/queues/metrics | jq .'

# Check processing times
docker logs olgulve-api | grep "Job completed" | tail -20
```

#### Cache Performance
```bash
# Check Redis hit rate
redis-cli info stats | grep hit

# Monitor cache size
redis-cli memory usage
```

## Maintenance Windows

### Scheduled Maintenance Process

1. **Planning Phase** (1 week before)
   - [ ] Schedule maintenance window
   - [ ] Notify stakeholders
   - [ ] Prepare rollback plan
   - [ ] Update procedures

2. **Pre-maintenance** (1 hour before)
   - [ ] Create fresh backup
   - [ ] Verify backup integrity
   - [ ] Set up monitoring
   - [ ] Prepare communication

3. **Maintenance Window**
   - [ ] Execute planned changes
   - [ ] Monitor system health
   - [ ] Test functionality
   - [ ] Document any issues

4. **Post-maintenance**
   - [ ] Verify all systems operational
   - [ ] Run health checks
   - [ ] Notify completion
   - [ ] Document lessons learned

## Recovery Validation Checklist

After any recovery operation, verify:

### Application Layer
- [ ] API endpoints responding
- [ ] Authentication working
- [ ] Database connections established
- [ ] Queue processing resumed
- [ ] File uploads working

### Data Layer
- [ ] Database integrity check
- [ ] Recent data available
- [ ] No data corruption
- [ ] Relationships intact
- [ ] Indexes functioning

### Infrastructure Layer
- [ ] All containers running
- [ ] Network connectivity
- [ ] Storage accessible
- [ ] Monitoring active
- [ ] Backups resuming

### User Experience
- [ ] Login functionality
- [ ] Core features available
- [ ] Performance acceptable
- [ ] No error messages
- [ ] Data consistency

---

## Contact Information

**Primary Support**: support@olgulve.dk
**Emergency Hotline**: +45-XXXX-XXXX
**Documentation**: https://docs.olgulve.dk

**Last Updated**: January 18, 2025
**Review Date**: February 18, 2025
**Version**: 1.0