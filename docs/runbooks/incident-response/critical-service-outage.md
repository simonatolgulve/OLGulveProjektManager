# Critical Service Outage - Incident Response Runbook

## Overview
This runbook provides step-by-step procedures for responding to critical service outages in the OLGulve platform.

**Severity**: P1 (Critical)
**Response Time**: Immediate (< 5 minutes)
**Recovery Time Objective (RTO)**: 30 minutes
**Recovery Point Objective (RPO)**: 15 minutes

## Alert Triggers
- API service returning 5xx errors for > 2 minutes
- Database connection failures
- Redis cluster unavailable
- Multiple health check failures
- User-reported complete service unavailability

## Immediate Response (0-5 minutes)

### 1. Acknowledge and Assess
```bash
# Check alert details in monitoring dashboard
open http://localhost:3001  # Grafana
open http://localhost:9090  # Prometheus

# Quick system status check
docker ps -a | grep -E "(api|web|postgres|redis|rabbitmq)"
docker-compose logs --tail=50 --follow
```

### 2. Determine Impact Scope
```bash
# Check service health endpoints
curl -s http://localhost:3000/health | jq '.'
curl -s http://localhost:3000/api/health | jq '.'

# Check external connectivity
curl -I https://api.olgulve.dk/health
```

### 3. Notify Stakeholders
- Post in #incidents Slack channel
- Update status page if available
- Notify on-call manager if P1 severity

## Investigation Phase (5-15 minutes)

### 4. Check Infrastructure Components

#### Database Health
```bash
# Check PostgreSQL status
docker-compose exec postgres pg_isready -U olgulve -d olgulve_db

# Check database connections
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT application_name, state, count(*) 
  FROM pg_stat_activity 
  WHERE state = 'active' 
  GROUP BY application_name, state;"

# Check for long-running queries
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT pid, now() - pg_stat_activity.query_start AS duration, query 
  FROM pg_stat_activity 
  WHERE (now() - pg_stat_activity.query_start) > interval '5 minutes';"
```

#### Redis Cluster Health
```bash
# Check Redis cluster status
redis-cli -h localhost -p 7001 cluster nodes
redis-cli -h localhost -p 7001 cluster info

# Check individual nodes
for port in 7001 7002 7003 7004 7005 7006; do
  echo "=== Redis Node $port ==="
  redis-cli -h localhost -p $port ping || echo "Node $port is DOWN"
done

# Check Redis memory usage
redis-cli -h localhost -p 7001 info memory | grep -E "(used_memory|maxmemory)"
```

#### Application Services
```bash
# Check API service logs
docker-compose logs api --tail=100

# Check container resource usage
docker stats --no-stream

# Check disk space
df -h
```

### 5. Check Recent Changes
```bash
# Check recent deployments
git log --oneline -10
docker images --format "table {{.Repository}}\t{{.Tag}}\t{{.CreatedAt}}"

# Check recent configuration changes
ls -la /etc/nginx/conf.d/
ls -la monitoring/
```

## Recovery Actions

### 6. Quick Recovery Attempts

#### Option A: Service Restart
```bash
# Restart specific service
docker-compose restart api

# Or restart all services (if safe)
docker-compose restart

# Verify recovery
curl -s http://localhost:3000/health | jq '.status'
```

#### Option B: Database Recovery
```bash
# If database issues detected
docker-compose restart postgres pgbouncer

# Check database startup
docker-compose logs postgres -f

# Verify database connectivity
docker-compose exec postgres pg_isready -U olgulve
```

#### Option C: Redis Recovery
```bash
# Restart Redis cluster
docker-compose -f redis-cluster.yml restart

# Verify cluster formation
redis-cli -h localhost -p 7001 cluster nodes
```

### 7. Advanced Recovery (if quick fixes fail)

#### Database Recovery
```bash
# Check database corruption
docker-compose exec postgres pg_checksums -D /var/lib/postgresql/data

# Restore from backup (if needed)
cd apps/api
npm run db:restore:latest

# Check database integrity
npm run db:verify
```

#### Redis Recovery
```bash
# Recreate Redis cluster
docker-compose -f redis-cluster.yml down
docker volume prune -f
docker-compose -f redis-cluster.yml up -d
./scripts/init-redis-cluster.sh
```

### 8. Application Recovery
```bash
# Rebuild and restart services
docker-compose build api web
docker-compose up -d --force-recreate api web

# Clear application caches
curl -X POST http://localhost:3000/api/cache/clear

# Run health verification
npm run test:health
```

## Verification Phase (15-30 minutes)

### 9. Verify Service Restoration
```bash
# Check all health endpoints
for service in health api/health bff/health; do
  echo "=== Testing /$service ==="
  curl -s "http://localhost:3000/$service" | jq '.status'
done

# Test critical user journeys
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@olgulve.dk","password":"test123"}'

# Check monitoring dashboards
open http://localhost:3001/d/system-overview
```

### 10. Performance Verification
```bash
# Run load test to verify performance
npx autocannon -c 10 -d 30s http://localhost:3000/health

# Check error rates in Grafana
# Check response times in Grafana
# Verify all alerts are cleared
```

## Post-Incident Activities

### 11. Document and Communicate
```bash
# Gather incident data
echo "Incident Start: $(date)" > incident-$(date +%Y%m%d-%H%M).log
docker-compose logs --since="30m" >> incident-$(date +%Y%m%d-%H%M).log

# Update stakeholders
# - Slack #incidents channel
# - Status page resolution
# - Incident management system
```

### 12. Create Follow-up Tasks
- [ ] Schedule post-incident review meeting
- [ ] Document timeline and actions taken
- [ ] Identify root cause analysis tasks
- [ ] Create preventive measures backlog items
- [ ] Update monitoring/alerting if gaps identified

## Escalation Paths

### Level 1: On-call Engineer
- Initial response and basic troubleshooting
- Can restart services and basic recovery

### Level 2: Senior Engineer/Team Lead
- Advanced troubleshooting
- Database recovery operations
- Infrastructure changes

### Level 3: Engineering Manager/CTO
- Major outage communication
- Business impact decisions
- Resource allocation for recovery

## Contact Information
- **Slack**: #incidents, #engineering
- **On-call rotation**: Check PagerDuty/Opsgenie
- **Management escalation**: [Engineering Manager], [CTO]

## Prevention Checklist
- [ ] Review and update monitoring thresholds
- [ ] Check backup and recovery procedures
- [ ] Validate disaster recovery plan
- [ ] Update documentation gaps identified
- [ ] Schedule infrastructure maintenance windows
- [ ] Review capacity planning metrics

## Related Runbooks
- [Database Performance Issues](./database-performance.md)
- [Redis Cluster Maintenance](../maintenance/redis-cluster.md)
- [Application Deployment Issues](./deployment-issues.md)
- [Network Connectivity Problems](./network-issues.md)

---
**Last Updated**: 2024-08-23
**Owner**: Platform Engineering Team
**Review Cycle**: Monthly