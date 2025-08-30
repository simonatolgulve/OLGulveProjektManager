# Monitoring System Maintenance Runbook

## Overview
This runbook covers regular maintenance procedures for the OLGulve monitoring infrastructure including Prometheus, Grafana, ELK stack, and Jaeger.

**Maintenance Window**: Weekly Sunday 02:00-04:00 UTC
**Notification**: 48 hours advance notice
**Rollback Plan**: Full backup restoration available

## Pre-Maintenance Checklist

### 1. Backup All Monitoring Data
```bash
# Create maintenance backup directory
mkdir -p /tmp/monitoring-backup-$(date +%Y%m%d)
cd /tmp/monitoring-backup-$(date +%Y%m%d)

# Backup Grafana data
docker-compose exec grafana tar czf - /var/lib/grafana | cat > grafana-backup.tar.gz

# Backup Prometheus data
docker-compose exec prometheus tar czf - /prometheus | cat > prometheus-backup.tar.gz

# Backup Elasticsearch data
docker-compose exec elasticsearch tar czf - /usr/share/elasticsearch/data | cat > elasticsearch-backup.tar.gz

# Backup alertmanager configuration and data
docker-compose exec alertmanager tar czf - /alertmanager | cat > alertmanager-backup.tar.gz
```

### 2. Document Current System State
```bash
# Record current versions
docker-compose -f docker-compose.monitoring.yml images > current-versions.txt

# Record current metrics retention
curl -s "http://localhost:9090/api/v1/status/config" | jq '.data.yaml' > prometheus-config-current.yaml

# Record current dashboards
curl -s -H "Authorization: Bearer $GRAFANA_API_KEY" \
  "http://localhost:3001/api/search?query=&" > current-dashboards.json

# Check current storage usage
df -h /var/lib/docker/volumes/ >> storage-usage-before.txt
```

### 3. Verify Backup Systems
```bash
# Test alert delivery
curl -X POST http://localhost:9093/api/v1/alerts \
  -H "Content-Type: application/json" \
  -d '[{
    "labels": {
      "alertname": "MaintenanceTest",
      "severity": "info"
    },
    "annotations": {
      "summary": "Maintenance window test alert"
    }
  }]'

# Verify backup integrity
tar -tzf prometheus-backup.tar.gz | head -10
tar -tzf grafana-backup.tar.gz | head -10
```

## Maintenance Procedures

### 4. Prometheus Maintenance

#### Data Retention and Cleanup
```bash
# Check current data size
docker-compose exec prometheus du -sh /prometheus

# Clean up old data (if retention is working correctly)
docker-compose exec prometheus promtool tsdb analyze /prometheus

# Compact data blocks
docker-compose exec prometheus promtool tsdb create-blocks-from-rules \
  --url http://localhost:9090 \
  --start $(date -d '7 days ago' +%s) \
  --end $(date +%s) \
  /etc/prometheus/alert.rules.yml

# Restart Prometheus to apply configuration changes
docker-compose -f docker-compose.monitoring.yml restart prometheus
```

#### Configuration Update
```bash
# Validate new configuration
docker-compose exec prometheus promtool check config /etc/prometheus/prometheus.yml

# Reload configuration (if no restart needed)
curl -X POST http://localhost:9090/-/reload

# Verify targets after reload
curl -s http://localhost:9090/api/v1/targets | jq '.data.activeTargets[] | {job, health, lastScrape}'
```

### 5. Grafana Maintenance

#### Dashboard and Plugin Updates
```bash
# Update Grafana plugins
docker-compose exec grafana grafana-cli plugins list-remote
docker-compose exec grafana grafana-cli plugins update-all

# Backup dashboard definitions
mkdir -p ./grafana-dashboards-backup
curl -s -H "Authorization: Bearer $GRAFANA_API_KEY" \
  "http://localhost:3001/api/search?query=" | \
  jq -r '.[] | .uid' | \
  while read uid; do
    curl -s -H "Authorization: Bearer $GRAFANA_API_KEY" \
      "http://localhost:3001/api/dashboards/uid/$uid" > \
      "./grafana-dashboards-backup/$uid.json"
  done

# Import updated dashboard definitions
for dashboard in monitoring/grafana/dashboards/**/*.json; do
  curl -X POST \
    -H "Authorization: Bearer $GRAFANA_API_KEY" \
    -H "Content-Type: application/json" \
    -d @"$dashboard" \
    "http://localhost:3001/api/dashboards/db"
done
```

#### User and Permission Cleanup
```bash
# Check inactive users (if using database)
docker-compose exec grafana sqlite3 /var/lib/grafana/grafana.db \
  "SELECT id, login, email, last_seen_at FROM user WHERE last_seen_at < datetime('now', '-90 days');"

# Clean up old sessions
docker-compose exec grafana sqlite3 /var/lib/grafana/grafana.db \
  "DELETE FROM session WHERE created_at < datetime('now', '-30 days');"
```

### 6. ELK Stack Maintenance

#### Elasticsearch Index Management
```bash
# Check index sizes and health
curl -s "http://localhost:9200/_cat/indices?v&h=index,status,health,pri,rep,docs.count,store.size&s=store.size:desc"

# Clean up old indices (older than 30 days)
curl -s "http://localhost:9200/_cat/indices/olgulve-*" | \
  awk '{print $3}' | \
  grep -E "[0-9]{4}\.[0-9]{2}\.[0-9]{2}" | \
  while read index; do
    index_date=$(echo $index | grep -o '[0-9]\{4\}\.[0-9]\{2\}\.[0-9]\{2\}')
    if [[ $(date -d "$index_date" +%s) -lt $(date -d "30 days ago" +%s) ]]; then
      echo "Deleting old index: $index"
      curl -X DELETE "http://localhost:9200/$index"
    fi
  done

# Optimize remaining indices
curl -X POST "http://localhost:9200/_forcemerge?only_expunge_deletes=true&max_num_segments=1"

# Update index templates
curl -X PUT "http://localhost:9200/_template/olgulve-logs" \
  -H "Content-Type: application/json" \
  -d '{
    "index_patterns": ["olgulve-*"],
    "settings": {
      "number_of_shards": 1,
      "number_of_replicas": 0,
      "index.lifecycle.name": "olgulve-policy"
    }
  }'
```

#### Logstash Pipeline Optimization
```bash
# Check Logstash pipeline stats
curl -s "http://localhost:9600/_node/stats/pipelines" | jq '.'

# Restart Logstash with updated configuration
docker-compose -f docker-compose.monitoring.yml restart logstash

# Verify pipeline health
timeout 30 bash -c 'until curl -s http://localhost:9600; do sleep 2; done'
curl -s "http://localhost:9600/_node/health" | jq '.status'
```

### 7. Jaeger Maintenance

#### Storage Cleanup
```bash
# Clean up old traces (if using Elasticsearch storage)
curl -X POST "http://localhost:9200/jaeger-*/_delete_by_query" \
  -H "Content-Type: application/json" \
  -d '{
    "query": {
      "range": {
        "startTime": {
          "lt": "now-30d"
        }
      }
    }
  }'

# Restart Jaeger services
docker-compose -f docker-compose.monitoring.yml restart jaeger
```

### 8. Victoria Metrics Maintenance
```bash
# Check VictoriaMetrics storage
curl -s "http://localhost:8428/metrics" | grep vm_data

# Force merge data
curl -X POST "http://localhost:8428/internal/force_merge"

# Backup Victoria Metrics data
docker-compose exec victoriametrics tar czf - /storage | cat > victoriametrics-backup.tar.gz
```

## System Health Verification

### 9. Post-Maintenance Verification
```bash
# Check all monitoring services
services=("prometheus" "grafana" "alertmanager" "elasticsearch" "logstash" "kibana" "jaeger")
for service in "${services[@]}"; do
  echo "=== Checking $service ==="
  docker-compose -f docker-compose.monitoring.yml ps $service
  docker-compose -f docker-compose.monitoring.yml logs --tail=10 $service
done

# Verify data ingestion
curl -s "http://localhost:9090/api/v1/query?query=up" | jq '.data.result | length'

# Check dashboard loading
curl -s -H "Authorization: Bearer $GRAFANA_API_KEY" \
  "http://localhost:3001/api/dashboards/uid/system-overview"

# Verify log ingestion
curl -s "http://localhost:9200/olgulve-*/_search?size=1&sort=@timestamp:desc" | \
  jq '.hits.hits[0]._source.message'
```

### 10. Performance Validation
```bash
# Test query performance
time curl -s "http://localhost:9090/api/v1/query?query=rate(http_requests_total[5m])" > /dev/null

# Check resource usage
docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}"

# Verify alert routing
curl -X POST "http://localhost:9093/api/v1/alerts" \
  -H "Content-Type: application/json" \
  -d '[{
    "labels": {
      "alertname": "MaintenanceComplete",
      "severity": "info"
    },
    "annotations": {
      "summary": "Monitoring maintenance completed successfully"
    }
  }]'
```

## Performance Optimization

### 11. Query Optimization
```bash
# Analyze slow queries in Prometheus
curl -s "http://localhost:9090/api/v1/status/tsdb" | jq '.data'

# Update recording rules for frequently used queries
# Edit monitoring/prometheus/recording.rules.yml
# Reload rules:
curl -X POST http://localhost:9090/-/reload
```

### 12. Storage Optimization
```bash
# Check and clean up Docker volumes
docker volume ls | grep -E "(prometheus|grafana|elasticsearch)" | wc -l
docker system prune -f --volumes

# Optimize filesystem
# (Run during maintenance window)
sudo fstrim -av
```

## Rollback Procedures

### 13. Emergency Rollback
```bash
# Stop current services
docker-compose -f docker-compose.monitoring.yml down

# Restore from backup
cd /tmp/monitoring-backup-$(date +%Y%m%d)
docker-compose exec prometheus tar xzf - < prometheus-backup.tar.gz
docker-compose exec grafana tar xzf - < grafana-backup.tar.gz
docker-compose exec elasticsearch tar xzf - < elasticsearch-backup.tar.gz

# Restart with previous configuration
git checkout HEAD~1 monitoring/
docker-compose -f docker-compose.monitoring.yml up -d
```

## Post-Maintenance Tasks

### 14. Documentation and Communication
```bash
# Generate maintenance report
cat > maintenance-report-$(date +%Y%m%d).md << EOF
# Monitoring System Maintenance Report

Date: $(date)
Duration: [Start] - [End]
Services Affected: Prometheus, Grafana, ELK Stack, Jaeger

## Changes Made:
- [ ] Data retention cleanup
- [ ] Configuration updates
- [ ] Plugin updates
- [ ] Index optimization
- [ ] Performance tuning

## Issues Encountered:
- None / [List any issues]

## Performance Impact:
- Before: [metrics]
- After: [metrics]

## Next Maintenance: $(date -d "+1 week")
EOF

# Update monitoring documentation
# Update alert runbooks if needed
# Schedule next maintenance window
```

### 15. Monitoring Health Dashboard Update
```bash
# Create/update maintenance dashboard
curl -X POST \
  -H "Authorization: Bearer $GRAFANA_API_KEY" \
  -H "Content-Type: application/json" \
  -d @monitoring/grafana/dashboards/maintenance-status.json \
  "http://localhost:3001/api/dashboards/db"
```

## Maintenance Schedule

### Weekly Tasks
- [ ] Clean up old indices and data
- [ ] Check system resource usage
- [ ] Verify backup integrity
- [ ] Update dashboard configurations

### Monthly Tasks  
- [ ] Review and update alert thresholds
- [ ] Analyze query performance and optimize
- [ ] Update monitoring components
- [ ] Review storage retention policies

### Quarterly Tasks
- [ ] Full system backup and restoration test
- [ ] Performance benchmarking
- [ ] Security patch updates
- [ ] Capacity planning review

## Emergency Contacts
- **Platform Team**: #platform-engineering
- **On-call Engineer**: Check PagerDuty rotation
- **Escalation**: [Platform Engineering Manager]

## Related Documentation
- [Monitoring Architecture](../architecture/monitoring.md)
- [Alert Response Procedures](../incident-response/)
- [Backup and Recovery](./backup-procedures.md)

---
**Last Updated**: 2024-08-23
**Owner**: Platform Engineering Team
**Review Cycle**: Monthly