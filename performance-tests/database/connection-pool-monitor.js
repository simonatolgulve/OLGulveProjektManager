const { Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');
const chalk = require('chalk');
const Table = require('cli-table3');

// Database configuration
const DB_CONFIG = {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'olgulve_db',
  user: process.env.DB_USER || 'olgulve',
  password: process.env.DB_PASSWORD || 'changeme',
  max: 25,                      // Maximum pool size
  min: 5,                       // Minimum pool size
  idleTimeoutMillis: 30000,    // Close idle clients after 30 seconds
  connectionTimeoutMillis: 2000, // Timeout for new connections
  maxUses: 7500,                // Close connections after this many uses
};

// PgBouncer configuration (if using PgBouncer)
const PGBOUNCER_CONFIG = {
  host: process.env.PGBOUNCER_HOST || 'localhost',
  port: process.env.PGBOUNCER_PORT || 6432,
  database: process.env.DB_NAME || 'olgulve_db',
  user: process.env.DB_USER || 'olgulve',
  password: process.env.DB_PASSWORD || 'changeme',
};

// Monitoring configuration
const MONITOR_CONFIG = {
  testDuration: 60000,          // Test for 60 seconds
  sampleInterval: 1000,         // Sample every second
  concurrentClients: [10, 25, 50, 100], // Test with different client counts
  queryTypes: ['simple', 'complex', 'transaction'],
};

// Metrics collection
class MetricsCollector {
  constructor() {
    this.metrics = {
      connections: [],
      queries: [],
      errors: [],
      poolStats: [],
      timestamps: [],
    };
    this.startTime = Date.now();
  }
  
  addConnectionMetric(metric) {
    this.metrics.connections.push({
      timestamp: Date.now() - this.startTime,
      ...metric,
    });
  }
  
  addQueryMetric(metric) {
    this.metrics.queries.push({
      timestamp: Date.now() - this.startTime,
      ...metric,
    });
  }
  
  addError(error) {
    this.metrics.errors.push({
      timestamp: Date.now() - this.startTime,
      error: error.message,
      code: error.code,
    });
  }
  
  addPoolStats(stats) {
    this.metrics.poolStats.push({
      timestamp: Date.now() - this.startTime,
      ...stats,
    });
  }
  
  getReport() {
    const totalQueries = this.metrics.queries.length;
    const successfulQueries = this.metrics.queries.filter(q => !q.error).length;
    const avgQueryTime = this.metrics.queries.reduce((sum, q) => sum + (q.duration || 0), 0) / totalQueries;
    const maxQueryTime = Math.max(...this.metrics.queries.map(q => q.duration || 0));
    const minQueryTime = Math.min(...this.metrics.queries.filter(q => q.duration).map(q => q.duration));
    
    const totalConnections = this.metrics.connections.length;
    const avgConnectionTime = this.metrics.connections.reduce((sum, c) => sum + (c.duration || 0), 0) / totalConnections;
    const connectionErrors = this.metrics.connections.filter(c => c.error).length;
    
    return {
      summary: {
        testDuration: Date.now() - this.startTime,
        totalQueries,
        successfulQueries,
        querySuccessRate: (successfulQueries / totalQueries) * 100,
        avgQueryTime,
        maxQueryTime,
        minQueryTime,
        totalConnections,
        avgConnectionTime,
        connectionErrors,
        totalErrors: this.metrics.errors.length,
      },
      metrics: this.metrics,
    };
  }
}

// Simulate different query types
async function executeTestQuery(client, queryType) {
  const startTime = Date.now();
  
  try {
    let result;
    
    switch (queryType) {
      case 'simple':
        result = await client.query('SELECT NOW(), pg_backend_pid()');
        break;
        
      case 'complex':
        result = await client.query(`
          SELECT 
            COUNT(*) as count,
            MAX("createdAt") as latest,
            MIN("createdAt") as earliest
          FROM "Lead"
          WHERE "createdAt" >= NOW() - INTERVAL '30 days'
        `);
        break;
        
      case 'transaction':
        await client.query('BEGIN');
        await client.query('SELECT * FROM "User" WHERE id = 1 FOR UPDATE');
        await client.query('UPDATE "User" SET "lastLogin" = NOW() WHERE id = 1');
        await client.query('COMMIT');
        result = { rowCount: 1 };
        break;
        
      default:
        result = await client.query('SELECT 1');
    }
    
    const duration = Date.now() - startTime;
    return { success: true, duration, rowCount: result.rowCount };
    
  } catch (error) {
    const duration = Date.now() - startTime;
    return { success: false, duration, error: error.message };
  }
}

// Test connection acquisition and release
async function testConnectionPool(pool, collector, concurrentClients, duration) {
  const endTime = Date.now() + duration;
  const clients = [];
  
  console.log(chalk.cyan(`Testing with ${concurrentClients} concurrent clients...`));
  
  // Create worker function for each client
  const clientWorker = async (clientId) => {
    while (Date.now() < endTime) {
      const connectionStart = Date.now();
      let client;
      
      try {
        // Acquire connection
        client = await pool.connect();
        const connectionTime = Date.now() - connectionStart;
        
        collector.addConnectionMetric({
          clientId,
          duration: connectionTime,
          success: true,
        });
        
        // Execute random query
        const queryType = MONITOR_CONFIG.queryTypes[Math.floor(Math.random() * MONITOR_CONFIG.queryTypes.length)];
        const queryResult = await executeTestQuery(client, queryType);
        
        collector.addQueryMetric({
          clientId,
          queryType,
          ...queryResult,
        });
        
        // Simulate think time
        await new Promise(resolve => setTimeout(resolve, Math.random() * 100));
        
      } catch (error) {
        collector.addConnectionMetric({
          clientId,
          duration: Date.now() - connectionStart,
          success: false,
          error: error.message,
        });
        collector.addError(error);
        
      } finally {
        if (client) {
          client.release();
        }
      }
      
      // Small delay between iterations
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  };
  
  // Start all client workers
  for (let i = 0; i < concurrentClients; i++) {
    clients.push(clientWorker(i));
  }
  
  // Monitor pool statistics
  const statsInterval = setInterval(async () => {
    try {
      const stats = {
        totalCount: pool.totalCount,
        idleCount: pool.idleCount,
        waitingCount: pool.waitingCount,
      };
      collector.addPoolStats(stats);
      
      // Log current status
      process.stdout.write(
        `\r  Connections: Total=${stats.totalCount} Idle=${stats.idleCount} Waiting=${stats.waitingCount}  `
      );
    } catch (error) {
      // Pool might be closed
    }
  }, MONITOR_CONFIG.sampleInterval);
  
  // Wait for all clients to finish
  await Promise.all(clients);
  clearInterval(statsInterval);
  console.log(); // New line after status updates
}

// Check database connection limits
async function checkDatabaseLimits(pool) {
  const queries = {
    maxConnections: `SHOW max_connections`,
    currentConnections: `
      SELECT COUNT(*) as count 
      FROM pg_stat_activity 
      WHERE state != 'idle'
    `,
    connectionsByState: `
      SELECT state, COUNT(*) as count 
      FROM pg_stat_activity 
      GROUP BY state
    `,
    connectionsByDatabase: `
      SELECT datname, COUNT(*) as count 
      FROM pg_stat_activity 
      GROUP BY datname
      ORDER BY count DESC
    `,
    longRunningQueries: `
      SELECT 
        pid,
        now() - pg_stat_activity.query_start AS duration,
        query,
        state
      FROM pg_stat_activity
      WHERE (now() - pg_stat_activity.query_start) > interval '5 seconds'
        AND state != 'idle'
      ORDER BY duration DESC
    `,
    lockedQueries: `
      SELECT 
        blocked_locks.pid AS blocked_pid,
        blocked_activity.usename AS blocked_user,
        blocking_locks.pid AS blocking_pid,
        blocking_activity.usename AS blocking_user,
        blocked_activity.query AS blocked_statement,
        blocking_activity.query AS blocking_statement
      FROM pg_catalog.pg_locks blocked_locks
      JOIN pg_catalog.pg_stat_activity blocked_activity ON blocked_activity.pid = blocked_locks.pid
      JOIN pg_catalog.pg_locks blocking_locks 
        ON blocking_locks.locktype = blocked_locks.locktype
        AND blocking_locks.database IS NOT DISTINCT FROM blocked_locks.database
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
      WHERE NOT blocked_locks.granted
    `,
  };
  
  const results = {};
  
  for (const [name, query] of Object.entries(queries)) {
    try {
      const result = await pool.query(query);
      results[name] = result.rows;
    } catch (error) {
      results[name] = { error: error.message };
    }
  }
  
  return results;
}

// Test PgBouncer if available
async function testPgBouncer() {
  const pool = new Pool(PGBOUNCER_CONFIG);
  
  try {
    // Test connection through PgBouncer
    const result = await pool.query('SELECT 1');
    
    // Get PgBouncer stats (requires admin access)
    const stats = {};
    
    try {
      const showPools = await pool.query('SHOW POOLS');
      stats.pools = showPools.rows;
    } catch (e) {
      // Might not have admin access
    }
    
    try {
      const showStats = await pool.query('SHOW STATS');
      stats.stats = showStats.rows;
    } catch (e) {
      // Might not have admin access
    }
    
    return {
      available: true,
      stats,
    };
    
  } catch (error) {
    return {
      available: false,
      error: error.message,
    };
  } finally {
    await pool.end();
  }
}

// Generate analysis report
function analyzeResults(testResults, dbLimits, pgBouncerInfo) {
  const analysis = {
    connectionPooling: {
      optimal: true,
      issues: [],
      recommendations: [],
    },
    performance: {
      acceptable: true,
      bottlenecks: [],
    },
    configuration: {
      suggestions: [],
    },
  };
  
  // Analyze each test scenario
  testResults.forEach(result => {
    const { summary } = result.report;
    
    // Check connection errors
    if (summary.connectionErrors > 0) {
      analysis.connectionPooling.optimal = false;
      analysis.connectionPooling.issues.push(
        `${summary.connectionErrors} connection errors with ${result.concurrentClients} clients`
      );
    }
    
    // Check query performance
    if (summary.avgQueryTime > 100) {
      analysis.performance.acceptable = false;
      analysis.performance.bottlenecks.push(
        `High average query time (${summary.avgQueryTime.toFixed(2)}ms) with ${result.concurrentClients} clients`
      );
    }
    
    // Check success rate
    if (summary.querySuccessRate < 99) {
      analysis.performance.acceptable = false;
      analysis.performance.bottlenecks.push(
        `Low query success rate (${summary.querySuccessRate.toFixed(2)}%) with ${result.concurrentClients} clients`
      );
    }
    
    // Check pool saturation
    const maxWaiting = Math.max(...result.report.metrics.poolStats.map(s => s.waitingCount));
    if (maxWaiting > 5) {
      analysis.connectionPooling.issues.push(
        `High connection wait queue (${maxWaiting}) with ${result.concurrentClients} clients`
      );
      analysis.connectionPooling.recommendations.push(
        'Consider increasing pool size or using PgBouncer'
      );
    }
  });
  
  // Analyze database limits
  if (dbLimits.maxConnections && dbLimits.maxConnections[0]) {
    const maxConn = parseInt(dbLimits.maxConnections[0].max_connections);
    if (maxConn < 200) {
      analysis.configuration.suggestions.push(
        `Database max_connections is low (${maxConn}), consider increasing it`
      );
    }
  }
  
  if (dbLimits.longRunningQueries && dbLimits.longRunningQueries.length > 0) {
    analysis.performance.bottlenecks.push(
      `${dbLimits.longRunningQueries.length} long-running queries detected`
    );
  }
  
  if (dbLimits.lockedQueries && dbLimits.lockedQueries.length > 0) {
    analysis.performance.bottlenecks.push(
      `${dbLimits.lockedQueries.length} locked queries detected`
    );
  }
  
  // PgBouncer recommendations
  if (!pgBouncerInfo.available) {
    analysis.connectionPooling.recommendations.push(
      'Consider implementing PgBouncer for connection pooling'
    );
  }
  
  return analysis;
}

// Print results to console
function printResults(testResults, dbLimits, pgBouncerInfo, analysis) {
  console.log(chalk.bold.blue('\n═══════════════════════════════════════════════════'));
  console.log(chalk.bold.blue('      CONNECTION POOL PERFORMANCE ANALYSIS         '));
  console.log(chalk.bold.blue('═══════════════════════════════════════════════════\n'));
  
  // Test results table
  const resultsTable = new Table({
    head: ['Concurrent Clients', 'Total Queries', 'Success Rate', 'Avg Query Time', 'Max Query Time', 'Connection Errors'],
    style: { head: ['cyan'] },
  });
  
  testResults.forEach(result => {
    const { summary } = result.report;
    resultsTable.push([
      result.concurrentClients,
      summary.totalQueries,
      `${summary.querySuccessRate.toFixed(2)}%`,
      `${summary.avgQueryTime.toFixed(2)}ms`,
      `${summary.maxQueryTime.toFixed(2)}ms`,
      summary.connectionErrors > 0 ? chalk.red(summary.connectionErrors) : '0',
    ]);
  });
  
  console.log(chalk.bold.yellow('📊 Load Test Results:'));
  console.log(resultsTable.toString());
  
  // Database connection stats
  if (dbLimits.connectionsByState) {
    console.log(chalk.bold.yellow('\n🔌 Current Database Connections:'));
    const connTable = new Table({
      head: ['State', 'Count'],
      style: { head: ['cyan'] },
    });
    
    dbLimits.connectionsByState.forEach(row => {
      connTable.push([row.state || 'null', row.count]);
    });
    
    console.log(connTable.toString());
  }
  
  // PgBouncer status
  console.log(chalk.bold.yellow('\n🔄 PgBouncer Status:'));
  if (pgBouncerInfo.available) {
    console.log(chalk.green('  ✓ PgBouncer is available'));
    if (pgBouncerInfo.stats.pools) {
      const poolTable = new Table({
        head: ['Database', 'CL Active', 'CL Waiting', 'SV Active', 'SV Idle'],
        style: { head: ['cyan'] },
      });
      
      pgBouncerInfo.stats.pools.forEach(pool => {
        poolTable.push([
          pool.database,
          pool.cl_active,
          pool.cl_waiting,
          pool.sv_active,
          pool.sv_idle,
        ]);
      });
      
      console.log(poolTable.toString());
    }
  } else {
    console.log(chalk.yellow('  ⚠ PgBouncer not available or not accessible'));
  }
  
  // Analysis summary
  console.log(chalk.bold.yellow('\n💡 Analysis Summary:'));
  
  if (analysis.connectionPooling.optimal) {
    console.log(chalk.green('  ✓ Connection pooling is performing well'));
  } else {
    console.log(chalk.red('  ✗ Connection pooling issues detected:'));
    analysis.connectionPooling.issues.forEach(issue => {
      console.log(chalk.yellow(`    - ${issue}`));
    });
  }
  
  if (analysis.performance.acceptable) {
    console.log(chalk.green('  ✓ Query performance is acceptable'));
  } else {
    console.log(chalk.red('  ✗ Performance bottlenecks detected:'));
    analysis.performance.bottlenecks.forEach(bottleneck => {
      console.log(chalk.yellow(`    - ${bottleneck}`));
    });
  }
  
  // Recommendations
  const allRecommendations = [
    ...analysis.connectionPooling.recommendations,
    ...analysis.configuration.suggestions,
  ];
  
  if (allRecommendations.length > 0) {
    console.log(chalk.bold.yellow('\n🔧 Recommendations:'));
    allRecommendations.forEach((rec, i) => {
      console.log(chalk.white(`  ${i + 1}. ${rec}`));
    });
  }
}

// Main execution
async function main() {
  console.log(chalk.bold.cyan('Starting connection pool performance monitoring...'));
  console.log(`Database: ${DB_CONFIG.database}@${DB_CONFIG.host}:${DB_CONFIG.port}`);
  console.log(`Pool Configuration: min=${DB_CONFIG.min}, max=${DB_CONFIG.max}`);
  
  const testResults = [];
  
  try {
    // Check initial database limits
    console.log(chalk.cyan('\nChecking database configuration...'));
    const pool = new Pool(DB_CONFIG);
    const dbLimits = await checkDatabaseLimits(pool);
    
    // Test PgBouncer
    console.log(chalk.cyan('Checking PgBouncer...'));
    const pgBouncerInfo = await testPgBouncer();
    
    // Run tests with different concurrent client counts
    for (const concurrentClients of MONITOR_CONFIG.concurrentClients) {
      const collector = new MetricsCollector();
      
      await testConnectionPool(
        pool,
        collector,
        concurrentClients,
        MONITOR_CONFIG.testDuration / MONITOR_CONFIG.concurrentClients.length
      );
      
      const report = collector.getReport();
      testResults.push({
        concurrentClients,
        report,
      });
    }
    
    // Close pool
    await pool.end();
    
    // Analyze results
    const analysis = analyzeResults(testResults, dbLimits, pgBouncerInfo);
    
    // Print results
    printResults(testResults, dbLimits, pgBouncerInfo, analysis);
    
    // Save detailed report
    const reportDir = path.join(__dirname, '../reports');
    await fs.mkdir(reportDir, { recursive: true });
    
    const fullReport = {
      timestamp: new Date().toISOString(),
      configuration: DB_CONFIG,
      testResults,
      dbLimits,
      pgBouncerInfo,
      analysis,
    };
    
    const reportPath = path.join(reportDir, `connection-pool-${Date.now()}.json`);
    await fs.writeFile(reportPath, JSON.stringify(fullReport, null, 2));
    
    console.log(chalk.green(`\n✓ Detailed report saved to: ${reportPath}`));
    
    // Exit with appropriate code
    const hasIssues = !analysis.connectionPooling.optimal || !analysis.performance.acceptable;
    process.exit(hasIssues ? 1 : 0);
    
  } catch (error) {
    console.error(chalk.red('\n✗ Monitoring failed:'), error.message);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}

module.exports = { MetricsCollector, testConnectionPool, checkDatabaseLimits };