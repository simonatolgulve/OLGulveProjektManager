# Redis Caching Layer Implementation

## Overview
This document outlines the comprehensive Redis caching layer implementation for the OLGulve Project Manager, providing high-performance caching with monitoring, metrics, and automatic cache warming.

## Architecture

### 1. Redis Cluster Configuration
- **6-node Redis cluster** with 3 masters and 3 replicas for high availability
- **3 Sentinel nodes** for automatic failover
- **Redis Insight** for visual monitoring and management
- Configuration files in `redis-cluster/config/`
- Docker Compose setup in `redis-cluster.yml`

### 2. Core Components

#### Redis Connection Pool (`apps/api/src/lib/redis-cluster.ts`)
- Automatic cluster discovery and connection management
- Fallback to single Redis instance if cluster unavailable
- Connection pooling with optimized settings
- Graceful degradation in development mode
- Built-in metrics collection (hits, misses, response times)

#### Cache Services

1. **Session Cache** (`apps/api/src/services/session-cache.ts`)
   - User session management with 15-minute TTL
   - Authentication token storage
   - Active user tracking
   - Session statistics and cleanup

2. **Query Cache** (`apps/api/src/services/query-cache.ts`)
   - Database query result caching with 5-minute default TTL
   - Model-specific TTL configurations
   - Tag-based cache invalidation
   - Slow query detection and logging
   - Cache hit ratio tracking

3. **AI Cache** (`apps/api/src/services/ai-cache.ts`)
   - AI processing result storage with 1-hour TTL
   - Processing queue management
   - Model performance metrics
   - Document processing status tracking

4. **Document Cache** (`apps/api/src/services/document-cache.ts`)
   - Document metadata caching with 30-minute TTL
   - Hot document detection
   - Access pattern analysis
   - Related document prefetching

#### Cache Monitoring (`apps/api/src/services/cache-monitor.ts`)
- Real-time cache metrics collection
- Health status monitoring with alerts
- Performance snapshots (hourly)
- Historical metrics tracking
- Configurable thresholds for alerts

#### Cache Warmer (`apps/api/src/services/cache-warmer.ts`)
- Automatic cache warming on startup
- Scheduled warming (hourly by default)
- Strategy-based warming:
  - Top queries
  - Recent documents
  - Pricebook data
  - User profiles
  - Project metadata
- Selective entity warming

## TTL Strategy

| Cache Type | TTL | Use Case |
|------------|-----|----------|
| Session Data | 15 minutes | User authentication and preferences |
| User Queries | 5 minutes | Database query results |
| AI Results | 1 hour | Processing outputs from AI models |
| Document Metadata | 30 minutes | File information and access patterns |
| Pricebook | 1 hour | Rarely changing price data |
| Project Data | 5 minutes | Frequently updated project info |
| Estimation Data | 1-2 minutes | Highly dynamic calculation data |

## Cache Invalidation

### Automatic Invalidation
- TTL-based expiration
- LRU eviction when memory limit reached
- Tag-based invalidation for related data

### Manual Invalidation
- API endpoints for cache clearing
- Pattern-based deletion
- Model-specific invalidation

## Monitoring & Metrics

### Key Metrics Tracked
- **Hit/Miss Ratio**: Overall and per-service
- **Response Times**: Average and P95 latency
- **Memory Usage**: Current usage and trends
- **Eviction Rate**: Keys evicted due to memory pressure
- **Error Rate**: Failed cache operations

### Health Monitoring
- Automatic health checks every minute
- Alert generation for:
  - Low hit rate (<70%)
  - High response time (>50ms)
  - High error rate (>5%)
  - Memory pressure (>90%)
  - High eviction rate (>10%)

## API Endpoints

### Statistics & Monitoring
- `GET /api/cache/stats` - Overall cache statistics
- `GET /api/cache/metrics` - Historical metrics
- `GET /api/cache/health` - Health status
- `GET /api/cache/alerts` - Recent alerts
- `GET /api/cache/report` - Performance report

### Service-Specific Stats
- `GET /api/cache/sessions/stats` - Session cache stats
- `GET /api/cache/queries/stats` - Query cache stats
- `GET /api/cache/ai/stats` - AI cache stats
- `GET /api/cache/documents/stats` - Document cache stats

### Management
- `POST /api/cache/warm` - Trigger cache warming
- `POST /api/cache/warm/:entityType/:entityId` - Warm specific entity
- `DELETE /api/cache/invalidate` - Invalidate by pattern/tags
- `DELETE /api/cache/clear-all` - Clear all cache (admin only)
- `POST /api/cache/reset-metrics` - Reset metrics counters

## Error Handling

### Graceful Degradation
- Fallback to database queries if cache unavailable
- Non-blocking cache operations
- Automatic retry with exponential backoff
- Circuit breaker pattern for failed Redis connections

### Monitoring & Alerting
- Error logging with context
- Metric tracking for failures
- Alert generation for persistent issues
- Health endpoint for external monitoring

## Performance Optimizations

### Connection Pooling
- Lazy connection initialization
- Keep-alive for persistent connections
- Connection timeout: 10 seconds
- Command timeout: 5 seconds

### Data Structures
- Hash maps for complex objects
- Sets for unique collections
- Sorted sets for time-series data
- Lists for queues and recent items

### Pipeline Operations
- Batch operations for multiple keys
- Transaction support for atomic updates
- Lua scripting for complex operations

## Usage Examples

### Makefile Commands
```bash
# Redis Cluster Management
make redis-cluster-up      # Start cluster
make redis-cluster-init    # Initialize cluster
make redis-cluster-status  # Check status
make redis-cluster-down    # Stop cluster

# Cache Operations
make cache-stats          # View statistics
make cache-warm           # Warm cache
make cache-report         # Generate report
```

### Environment Variables
```env
# Redis Cluster Configuration
REDIS_CLUSTER_NODES=localhost:7001,localhost:7002,localhost:7003,localhost:7004,localhost:7005,localhost:7006
REDIS_PASSWORD=changeme

# Cache Configuration
CACHE_WARMUP_ENABLED=true
CACHE_WARMUP_ON_STARTUP=true
CACHE_WARMUP_INTERVAL=3600000  # 1 hour in milliseconds
```

## Benefits

### Performance Improvements
- **Reduced database load**: 70%+ cache hit ratio
- **Faster response times**: <50ms average for cached queries
- **Improved scalability**: Handle more concurrent users
- **Better user experience**: Instant data retrieval for hot content

### Operational Benefits
- **Real-time monitoring**: Track cache performance
- **Automatic optimization**: Cache warming and eviction
- **Easy maintenance**: API endpoints for management
- **High availability**: Cluster with automatic failover

## Future Enhancements

1. **Geo-distributed caching** for multi-region deployments
2. **Machine learning** for predictive cache warming
3. **GraphQL query caching** with automatic invalidation
4. **Real-time cache analytics** dashboard
5. **Cost optimization** through intelligent TTL adjustment

## Troubleshooting

### Common Issues

1. **Low Hit Rate**
   - Review TTL settings
   - Check cache warming configuration
   - Analyze query patterns

2. **High Memory Usage**
   - Adjust eviction policy
   - Review data structure usage
   - Consider increasing memory limit

3. **Connection Issues**
   - Check Redis cluster status
   - Verify network connectivity
   - Review firewall rules

### Debug Commands
```bash
# Check cluster health
docker-compose -f redis-cluster.yml exec redis-node-1 redis-cli cluster info

# Monitor real-time operations
docker-compose -f redis-cluster.yml exec redis-node-1 redis-cli monitor

# Check memory usage
docker-compose -f redis-cluster.yml exec redis-node-1 redis-cli info memory
```

## Conclusion

The Redis caching layer provides a robust, scalable, and performant caching solution with comprehensive monitoring and management capabilities. It significantly improves application performance while maintaining data consistency and reliability.