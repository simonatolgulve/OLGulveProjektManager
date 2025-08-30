# OLGulve Performance Testing Suite

Comprehensive performance testing suite for the OLGulve Project Manager system, designed to ensure production readiness and SLA compliance.

## Overview

This performance testing suite provides end-to-end testing capabilities for:
- API load testing and stress testing
- Frontend performance analysis (desktop and mobile)
- Database query optimization and connection pool monitoring
- Infrastructure scalability testing
- Real-time performance monitoring

## Target Performance Metrics (SLA)

### API Performance
- **P95 Response Time**: < 200ms
- **P99 Response Time**: < 500ms
- **Error Rate**: < 0.1%
- **Availability**: 99.9%
- **Throughput**: > 1000 requests/second

### Frontend Performance
- **First Contentful Paint (FCP)**: < 1.8s
- **Largest Contentful Paint (LCP)**: < 2.5s
- **Time to Interactive (TTI)**: < 3.5s
- **Cumulative Layout Shift (CLS)**: < 0.1
- **Performance Score**: > 90 (desktop), > 75 (mobile)

### Database Performance
- **Query Execution P95**: < 50ms
- **Connection Pool Wait**: < 100ms
- **Cache Hit Rate**: > 80%
- **Deadlock Rate**: < 0.01%

## Directory Structure

```
performance-tests/
├── k6/                     # k6 load testing scripts
│   ├── normal-load.js      # 100 concurrent users
│   ├── peak-load.js        # 500 concurrent users
│   ├── stress-test.js      # 1000+ concurrent users
│   ├── spike-test.js       # Sudden traffic surges
│   └── endurance-test.js   # 2+ hour sustained load
├── lighthouse/             # Frontend performance tests
│   ├── desktop-performance.js
│   └── mobile-performance.js
├── database/              # Database performance tools
│   ├── query-analyzer.js
│   └── connection-pool-monitor.js
├── jmeter/                # JMeter test plans
├── scripts/               # Utility scripts
│   └── generate-report.js # Comprehensive report generator
├── config/                # Test configuration
│   └── test-config.js
├── reports/               # Generated reports
└── package.json
```

## Installation

1. **Install dependencies:**
```bash
cd performance-tests
npm install
```

2. **Install k6 (for load testing):**
```bash
# Linux
curl https://github.com/grafana/k6/releases/download/v0.48.0/k6-v0.48.0-linux-amd64.tar.gz | tar xvz
sudo mv k6-v0.48.0-linux-amd64/k6 /usr/local/bin/

# macOS
brew install k6
```

3. **Install JMeter (optional):**
```bash
wget https://downloads.apache.org/jmeter/binaries/apache-jmeter-5.6.3.tgz
tar xzf apache-jmeter-5.6.3.tgz
```

## Configuration

Set environment variables in `.env`:
```env
# API Configuration
API_URL=http://localhost:3000
WEB_URL=http://localhost:3001

# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=olgulve_db
DB_USER=olgulve
DB_PASSWORD=changeme

# PgBouncer Configuration (if used)
PGBOUNCER_HOST=localhost
PGBOUNCER_PORT=6432

# Monitoring
GRAFANA_URL=http://localhost:3002
PROMETHEUS_URL=http://localhost:9091
```

## Running Tests

### Quick Start - Run All Tests
```bash
npm run test:all
```

### API Load Testing (k6)

**Normal Load (100 users):**
```bash
npm run k6:normal
# or
k6 run k6/normal-load.js
```

**Peak Load (500 users):**
```bash
npm run k6:peak
```

**Stress Test (1000+ users):**
```bash
npm run k6:stress
```

**Spike Test (sudden surge):**
```bash
npm run k6:spike
```

**Endurance Test (2+ hours):**
```bash
npm run k6:endurance
```

**Run all k6 tests:**
```bash
npm run k6:all
```

### Frontend Performance (Lighthouse)

**Desktop Performance:**
```bash
npm run lighthouse:desktop
```

**Mobile Performance (3G):**
```bash
npm run lighthouse:mobile
```

**Both Desktop and Mobile:**
```bash
npm run lighthouse:all
```

### Database Performance

**Query Analysis:**
```bash
npm run db:analyze
```

**Connection Pool Monitoring:**
```bash
npm run db:profile
```

### Generate Comprehensive Report

```bash
npm run report:generate
```

This will:
1. Collect all test results
2. Analyze performance metrics
3. Identify bottlenecks
4. Generate recommendations
5. Create HTML and JSON reports

## Test Scenarios

### 1. Normal Load Test
- **Users**: 100 concurrent
- **Duration**: 10 minutes
- **Scenario**: Typical daily usage patterns
- **Focus**: Response times, error rates

### 2. Peak Load Test
- **Users**: 500 concurrent
- **Duration**: 15 minutes
- **Scenario**: Peak business hours
- **Focus**: Caching efficiency, connection pooling

### 3. Stress Test
- **Users**: 1000-2000 concurrent
- **Duration**: 20 minutes
- **Scenario**: Push system to breaking point
- **Focus**: System limits, recovery capabilities

### 4. Spike Test
- **Users**: 100 → 2000 → 100
- **Duration**: 5 minutes spike
- **Scenario**: Sudden traffic surges
- **Focus**: Auto-scaling, graceful degradation

### 5. Endurance Test
- **Users**: 200 sustained
- **Duration**: 2+ hours
- **Scenario**: Extended operation
- **Focus**: Memory leaks, resource exhaustion

## Performance Monitoring

### Real-time Monitoring
```bash
npm run monitor:start
```

This provides real-time metrics including:
- Current request rate
- Response time percentiles
- Active connections
- Memory and CPU usage
- Error rates

### Create Performance Baseline
```bash
npm run baseline:create
```

### Compare Against Baseline
```bash
npm run baseline:compare
```

## Understanding Results

### k6 Metrics
- **http_req_duration**: Response time distribution
- **http_req_failed**: Request failure rate
- **http_reqs**: Requests per second
- **vus**: Active virtual users
- **iterations**: Completed test iterations

### Lighthouse Scores
- **Performance**: Overall performance score (0-100)
- **FCP**: First Contentful Paint - when first content appears
- **LCP**: Largest Contentful Paint - when main content loads
- **TTI**: Time to Interactive - when page becomes fully interactive
- **CLS**: Cumulative Layout Shift - visual stability

### Database Metrics
- **Query Time**: Execution time for different query types
- **Connection Pool**: Active, idle, waiting connections
- **Cache Hit Rate**: Percentage of cached responses
- **Index Usage**: Whether queries use indexes effectively

## Report Interpretation

### HTML Report Sections

1. **Executive Summary**: Overall SLA compliance status
2. **API Performance**: Request metrics and error rates
3. **Frontend Performance**: Core Web Vitals for desktop/mobile
4. **Database Performance**: Query times and connection pool status
5. **Bottleneck Analysis**: Critical, major, and minor issues
6. **Recommendations**: Prioritized optimization suggestions
7. **SLA Compliance**: Detailed compliance matrix

### Performance Grades

- **✅ Green (Passed)**: Meeting all SLA requirements
- **🟡 Yellow (Warning)**: Close to SLA limits, optimization recommended
- **❌ Red (Failed)**: SLA violation, immediate action required

## Common Issues and Solutions

### High API Response Times
- **Issue**: P95 > 200ms
- **Solutions**:
  - Implement Redis caching
  - Optimize database queries
  - Add API response compression

### Poor Mobile Performance
- **Issue**: Mobile score < 75
- **Solutions**:
  - Implement code splitting
  - Optimize images (WebP, lazy loading)
  - Reduce JavaScript bundle size
  - Enable HTTP/2 push

### Database Connection Pool Exhaustion
- **Issue**: Connection wait times > 100ms
- **Solutions**:
  - Implement PgBouncer
  - Increase pool size
  - Optimize long-running queries
  - Add read replicas

### Memory Leaks (Endurance Test)
- **Issue**: Steady memory growth over time
- **Solutions**:
  - Profile Node.js heap
  - Fix event listener leaks
  - Implement proper cleanup
  - Add memory monitoring

## CI/CD Integration

### GitHub Actions Example
```yaml
name: Performance Tests
on:
  schedule:
    - cron: '0 2 * * *'  # Run daily at 2 AM
  pull_request:
    types: [opened, synchronize]

jobs:
  performance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
      - run: cd performance-tests && npm install
      - run: npm run k6:normal
      - run: npm run lighthouse:desktop
      - run: npm run db:analyze
      - run: npm run report:generate
      - uses: actions/upload-artifact@v2
        with:
          name: performance-reports
          path: performance-tests/reports/
```

### Performance Gates
Set up automated gates to prevent performance regressions:

```javascript
// performance-gate.js
const report = require('./reports/latest.json');

if (!report.overallCompliance) {
  console.error('Performance SLA violation detected!');
  process.exit(1);
}

if (report.apiAnalysis.summary.p95ResponseTime > 150) {
  console.warn('API response time approaching SLA limit');
}
```

## Optimization Recommendations Priority

### Immediate (< 1 day)
1. Add database indexes for slow queries
2. Enable gzip compression
3. Implement browser caching headers
4. Optimize images

### Short-term (1-5 days)
1. Implement Redis caching layer
2. Set up PgBouncer for connection pooling
3. Implement code splitting
4. Add CDN for static assets

### Long-term (> 5 days)
1. Implement microservices architecture
2. Add horizontal scaling capabilities
3. Implement GraphQL with DataLoader
4. Set up read replicas

## Troubleshooting

### k6 Tests Failing
```bash
# Check if API is running
curl http://localhost:3000/api/health

# Run with debug output
k6 run --http-debug k6/normal-load.js
```

### Lighthouse Tests Failing
```bash
# Check if Chrome is installed
google-chrome --version

# Run with visible browser
node lighthouse/desktop-performance.js --no-headless
```

### Database Tests Failing
```bash
# Check database connection
psql -h localhost -U olgulve -d olgulve_db -c "SELECT 1"

# Check pg_stat_statements extension
psql -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements"
```

## Best Practices

1. **Run tests regularly**: Daily automated tests catch regressions early
2. **Test in production-like environment**: Use similar hardware and network conditions
3. **Establish baselines**: Track performance over time
4. **Test after deployments**: Verify performance hasn't degraded
5. **Monitor real user metrics**: Complement synthetic tests with RUM
6. **Document changes**: Track what optimizations were applied and their impact

## Support

For questions or issues:
- Review test logs in `reports/` directory
- Check system logs: `docker logs olgulve-api`
- Contact the DevOps team

## License

Internal use only - OLGulve Project Manager

---

Last updated: December 2024