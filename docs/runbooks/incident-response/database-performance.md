# Database Performance Issues - Incident Response Runbook

## Overview
This runbook addresses database performance degradation, slow queries, and connection pool exhaustion in the PostgreSQL database and database shards.

**Severity**: P2 (High) to P1 (Critical)
**Response Time**: 10-15 minutes
**Recovery Time Objective (RTO)**: 1 hour
**Recovery Point Objective (RPO)**: 5 minutes

## Alert Triggers
- Database response time > 2 seconds (95th percentile)
- Connection pool usage > 80%
- Long-running queries > 5 minutes
- Database CPU usage > 85%
- High number of deadlocks or lock waits

## Immediate Assessment (0-10 minutes)

### 1. Check Database Health Status
```bash
# Quick connection test
docker-compose exec postgres pg_isready -U olgulve -d olgulve_db

# Check current connections
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    count(*) as total_connections,
    count(*) FILTER (WHERE state = 'active') as active,
    count(*) FILTER (WHERE state = 'idle') as idle,
    count(*) FILTER (WHERE state = 'idle in transaction') as idle_in_tx
  FROM pg_stat_activity;"

# Check database load
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    numbackends,
    xact_commit,
    xact_rollback,
    deadlocks,
    temp_files,
    temp_bytes
  FROM pg_stat_database WHERE datname = 'olgulve_db';"
```

### 2. Identify Performance Bottlenecks

#### Long-Running Queries
```bash
# Find long-running queries
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    pid,
    now() - pg_stat_activity.query_start AS duration,
    query,
    state,
    usename,
    application_name
  FROM pg_stat_activity 
  WHERE pg_stat_activity.query_start < now() - interval '1 minute'
    AND state = 'active'
    AND query NOT LIKE '%pg_stat_activity%'
  ORDER BY duration DESC;"
```

#### Lock Analysis
```bash
# Check for blocking queries
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    blocked_locks.pid         AS blocked_pid,
    blocked_activity.usename  AS blocked_user,
    blocking_locks.pid        AS blocking_pid,
    blocking_activity.usename AS blocking_user,
    blocked_activity.query    AS blocked_statement,
    blocking_activity.query   AS current_statement_in_blocking_process
  FROM pg_catalog.pg_locks         blocked_locks
    JOIN pg_catalog.pg_stat_activity blocked_activity  ON blocked_activity.pid = blocked_locks.pid
    JOIN pg_catalog.pg_locks         blocking_locks 
        ON blocking_locks.locktype = blocked_locks.locktype
        AND blocking_locks.DATABASE IS NOT DISTINCT FROM blocked_locks.DATABASE
        AND blocking_locks.relation IS NOT DISTINCT FROM blocked_locks.relation
        AND blocking_locks.page IS NOT DISTINCT FROM blocked_locks.page
        AND blocking_locks.tuple IS NOT DISTINCT FROM blocked_locks.tuple
        AND blocking_locks.virtualxid IS NOT DISTINCT FROM blocked_locks.virtualxid
        AND blocking_locks.transactionid IS NOT DISTINCT FROM blocked_locks.transactionid
        AND blocking_locks.classid IS NOT DISTINCT FROM blocked_locks.classid
        AND blocking_locks.objid IS NOT DISTINCT FROM blocked_locks.objid
        AND blocking_locks.objsubid IS NOT DISTINCT FROM blocked_locks.objsubid
        AND blocking_locks.pid != blocked_locks.pid
    JOIN pg_catalog.pg_stat_activity blocking_activity ON blocking_activity.pid = blocking_locks.pid
  WHERE NOT blocked_locks.GRANTED;"
```

#### Resource Usage
```bash
# Check database size and table sizes
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    schemaname,
    tablename,
    pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) AS size,
    pg_size_pretty(pg_relation_size(schemaname||'.'||tablename)) AS table_size,
    pg_size_pretty(pg_indexes_size(schemaname||'.'||tablename)) AS index_size
  FROM pg_tables 
  WHERE schemaname NOT IN ('information_schema', 'pg_catalog')
  ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC
  LIMIT 10;"
```

## Immediate Recovery Actions

### 3. Emergency Query Termination
```bash
# Kill specific long-running query (replace <pid> with actual PID)
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT pg_terminate_backend(<pid>);"

# Kill all long-running queries (> 10 minutes)
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT pg_terminate_backend(pid)
  FROM pg_stat_activity 
  WHERE pg_stat_activity.query_start < now() - interval '10 minutes'
    AND state = 'active'
    AND query NOT LIKE '%pg_stat_activity%'
    AND usename != 'postgres';"
```

### 4. Connection Pool Management
```bash
# Check PgBouncer status
docker-compose exec pgbouncer psql -h localhost -p 6432 -U olgulve pgbouncer -c "
  SHOW POOLS;"

# Check PgBouncer configuration
docker-compose exec pgbouncer psql -h localhost -p 6432 -U olgulve pgbouncer -c "
  SHOW CONFIG;"

# Restart PgBouncer if needed
docker-compose restart pgbouncer
```

### 5. Database Resource Optimization

#### Vacuum and Analyze
```bash
# Run VACUUM ANALYZE on heavily used tables
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  VACUUM ANALYZE users;
  VACUUM ANALYZE projects;
  VACUUM ANALYZE documents;
  VACUUM ANALYZE estimates;"

# Check for tables needing vacuum
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    schemaname,
    tablename,
    n_dead_tup,
    n_live_tup,
    round(n_dead_tup::float / (n_live_tup + n_dead_tup) * 100, 2) AS dead_ratio
  FROM pg_stat_user_tables 
  WHERE n_dead_tup > 1000
  ORDER BY dead_ratio DESC;"
```

#### Index Analysis
```bash
# Find missing indexes for slow queries
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    schemaname,
    tablename,
    seq_scan,
    seq_tup_read,
    seq_tup_read / seq_scan AS avg_seq_read
  FROM pg_stat_user_tables 
  WHERE seq_scan > 0
  ORDER BY seq_tup_read DESC
  LIMIT 10;"

# Check index usage
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT 
    schemaname,
    tablename,
    indexname,
    idx_tup_read,
    idx_tup_fetch,
    idx_tup_read / GREATEST(idx_tup_fetch, 1) AS read_fetch_ratio
  FROM pg_stat_user_indexes 
  ORDER BY idx_tup_read DESC
  LIMIT 15;"
```

## Shard-Specific Operations

### 6. Database Shard Health Check
```bash
# Check shard distribution balance
cd apps/api
npm run db:shard:status

# Check cross-shard query patterns
npm run db:shard:analyze-queries

# Monitor shard performance
npm run db:shard:performance-report
```

### 7. Shard Rebalancing (if needed)
```bash
# Only perform during maintenance window
npm run db:shard:rebalance --dry-run
# If dry-run looks good:
# npm run db:shard:rebalance --execute
```

## Configuration Optimization

### 8. PostgreSQL Configuration Tuning
```bash
# Check current configuration
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  SELECT name, setting, unit, source 
  FROM pg_settings 
  WHERE name IN (
    'shared_buffers',
    'work_mem',
    'maintenance_work_mem',
    'effective_cache_size',
    'max_connections',
    'checkpoint_completion_target'
  );"

# Apply performance tuning (requires restart)
# Edit postgresql.conf or use environment variables
```

### 9. Connection Pool Tuning
```bash
# Check current pool configuration
docker-compose exec pgbouncer cat /etc/pgbouncer/pgbouncer.ini | grep -E "(pool_mode|max_client_conn|default_pool_size)"

# Adjust pool settings if needed (requires restart)
# pool_mode = transaction
# max_client_conn = 300
# default_pool_size = 50
```

## Monitoring and Verification

### 10. Performance Verification
```bash
# Run performance test
cd apps/api
npm run test:performance:database

# Check response times
curl -s "http://localhost:3000/health" | jq '.checks.database.responseTime'

# Monitor ongoing performance
watch "curl -s http://localhost:3000/health | jq '.checks.database'"
```

### 11. Set Up Enhanced Monitoring
```bash
# Enable slow query logging
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  ALTER SYSTEM SET log_min_duration_statement = 1000;  -- Log queries > 1 second
  SELECT pg_reload_conf();"

# Enable connection logging
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  ALTER SYSTEM SET log_connections = on;
  ALTER SYSTEM SET log_disconnections = on;
  SELECT pg_reload_conf();"
```

## Common Performance Issues and Solutions

### High CPU Usage
- **Cause**: Inefficient queries, missing indexes
- **Solution**: Analyze slow queries, add indexes, optimize query plans

### Memory Issues
- **Cause**: Large result sets, insufficient shared_buffers
- **Solution**: Increase shared_buffers, optimize queries, add pagination

### Connection Pool Exhaustion
- **Cause**: Connection leaks, insufficient pool size
- **Solution**: Fix connection leaks in application, increase pool size

### Lock Contention
- **Cause**: Long transactions, inefficient locking
- **Solution**: Shorten transaction time, use appropriate isolation levels

## Prevention Measures

### 12. Implement Monitoring
```bash
# Set up query performance monitoring
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
  ALTER SYSTEM SET shared_preload_libraries = 'pg_stat_statements';
  -- Requires restart to take effect"
```

### 13. Regular Maintenance
```bash
# Schedule regular VACUUM and ANALYZE
# Add to cron job:
# 0 2 * * * docker-compose exec postgres vacuumdb -U olgulve -d olgulve_db --analyze --verbose

# Regular statistics update
docker-compose exec postgres psql -U olgulve -d olgulve_db -c "
  ANALYZE;"
```

## Escalation Criteria

### Escalate to Database Specialist if:
- Query performance doesn't improve after index optimization
- Persistent lock contention issues
- Need to modify database schema or constraints
- Considering database upgrade or migration

### Escalate to Infrastructure Team if:
- Hardware resource constraints (CPU, memory, storage)
- Network-related database connectivity issues
- Need to scale database infrastructure

## Recovery Verification Checklist
- [ ] Database connection test passes
- [ ] No long-running queries (> 5 minutes)
- [ ] Connection pool usage < 70%
- [ ] Database response time < 1 second (95th percentile)
- [ ] Application error rates normal
- [ ] All health checks passing
- [ ] Monitoring alerts cleared

## Related Documentation
- [Database Sharding Guide](../../sharding/ARCHITECTURE.md)
- [PostgreSQL Configuration](../maintenance/postgresql-maintenance.md)
- [Connection Pool Optimization](../maintenance/pgbouncer-tuning.md)

---
**Last Updated**: 2024-08-23
**Owner**: Database Engineering Team
**Review Cycle**: Monthly