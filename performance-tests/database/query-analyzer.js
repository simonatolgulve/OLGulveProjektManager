const { Client, Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');
const Table = require('cli-table3');
const chalk = require('chalk');

// Database configuration
const DB_CONFIG = {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'olgulve_db',
  user: process.env.DB_USER || 'olgulve',
  password: process.env.DB_PASSWORD || 'changeme',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

// Query performance thresholds (in ms)
const THRESHOLDS = {
  fast: 50,
  acceptable: 200,
  slow: 500,
  critical: 1000,
};

// Test queries categorized by type
const TEST_QUERIES = {
  simple: [
    {
      name: 'Select user by ID',
      query: 'SELECT * FROM "User" WHERE id = $1',
      params: [1],
    },
    {
      name: 'Select recent leads',
      query: 'SELECT * FROM "Lead" ORDER BY "createdAt" DESC LIMIT 10',
      params: [],
    },
    {
      name: 'Count total projects',
      query: 'SELECT COUNT(*) FROM "Project"',
      params: [],
    },
  ],
  
  joins: [
    {
      name: 'User with roles',
      query: `
        SELECT u.*, r.name as role_name, r.permissions
        FROM "User" u
        LEFT JOIN "Role" r ON u."roleId" = r.id
        WHERE u.id = $1
      `,
      params: [1],
    },
    {
      name: 'Project with lead and user',
      query: `
        SELECT p.*, l.name as lead_name, u.name as user_name
        FROM "Project" p
        LEFT JOIN "Lead" l ON p."leadId" = l.id
        LEFT JOIN "User" u ON p."assignedToId" = u.id
        WHERE p.id = $1
      `,
      params: [1],
    },
    {
      name: 'Estimation with all relations',
      query: `
        SELECT e.*, p.name as project_name, r.name as room_name, f.name as floor_code
        FROM "Estimate" e
        LEFT JOIN "Project" p ON e."projectId" = p.id
        LEFT JOIN "Room" r ON e."roomId" = r.id
        LEFT JOIN "FloorCode" f ON e."floorCodeId" = f.id
        WHERE e."projectId" = $1
      `,
      params: [1],
    },
  ],
  
  aggregations: [
    {
      name: 'Revenue by month',
      query: `
        SELECT 
          DATE_TRUNC('month', "createdAt") as month,
          COUNT(*) as project_count,
          SUM(budget) as total_budget,
          AVG(budget) as avg_budget
        FROM "Project"
        WHERE "createdAt" >= NOW() - INTERVAL '12 months'
        GROUP BY DATE_TRUNC('month', "createdAt")
        ORDER BY month DESC
      `,
      params: [],
    },
    {
      name: 'Lead conversion rates',
      query: `
        SELECT 
          status,
          COUNT(*) as count,
          AVG(EXTRACT(EPOCH FROM ("updatedAt" - "createdAt"))/86400) as avg_days_in_status
        FROM "Lead"
        GROUP BY status
      `,
      params: [],
    },
    {
      name: 'Project statistics by user',
      query: `
        SELECT 
          u.name,
          COUNT(p.id) as project_count,
          SUM(p.budget) as total_budget,
          AVG(p.budget) as avg_budget,
          COUNT(CASE WHEN p.status = 'COMPLETED' THEN 1 END) as completed_count
        FROM "User" u
        LEFT JOIN "Project" p ON u.id = p."assignedToId"
        GROUP BY u.id, u.name
        HAVING COUNT(p.id) > 0
        ORDER BY project_count DESC
      `,
      params: [],
    },
  ],
  
  complex: [
    {
      name: 'Dashboard statistics',
      query: `
        WITH lead_stats AS (
          SELECT 
            COUNT(*) as total_leads,
            COUNT(CASE WHEN status = 'NEW' THEN 1 END) as new_leads,
            COUNT(CASE WHEN "createdAt" >= NOW() - INTERVAL '7 days' THEN 1 END) as recent_leads
          FROM "Lead"
        ),
        project_stats AS (
          SELECT 
            COUNT(*) as total_projects,
            COUNT(CASE WHEN status = 'IN_PROGRESS' THEN 1 END) as active_projects,
            SUM(budget) as total_budget
          FROM "Project"
        ),
        user_stats AS (
          SELECT COUNT(*) as total_users FROM "User"
        )
        SELECT 
          ls.*, 
          ps.total_projects, ps.active_projects, ps.total_budget,
          us.total_users
        FROM lead_stats ls, project_stats ps, user_stats us
      `,
      params: [],
    },
    {
      name: 'Financial overview with CTEs',
      query: `
        WITH monthly_revenue AS (
          SELECT 
            DATE_TRUNC('month', "createdAt") as month,
            SUM(budget) as revenue
          FROM "Project"
          WHERE status IN ('IN_PROGRESS', 'COMPLETED')
          GROUP BY DATE_TRUNC('month', "createdAt")
        ),
        monthly_costs AS (
          SELECT 
            DATE_TRUNC('month', "createdAt") as month,
            SUM("totalCost") as costs
          FROM "Estimate"
          GROUP BY DATE_TRUNC('month', "createdAt")
        )
        SELECT 
          COALESCE(mr.month, mc.month) as month,
          COALESCE(mr.revenue, 0) as revenue,
          COALESCE(mc.costs, 0) as costs,
          COALESCE(mr.revenue, 0) - COALESCE(mc.costs, 0) as profit
        FROM monthly_revenue mr
        FULL OUTER JOIN monthly_costs mc ON mr.month = mc.month
        ORDER BY month DESC
        LIMIT 12
      `,
      params: [],
    },
    {
      name: 'Room specification calculations',
      query: `
        SELECT 
          r.id,
          r.name,
          r.area,
          rs.quantity,
          rs."unitPrice",
          rs."totalPrice",
          fc.name as floor_code,
          fc."pricePerUnit",
          (r.area * fc."pricePerUnit") as calculated_price
        FROM "Room" r
        LEFT JOIN "RoomSpecification" rs ON r.id = rs."roomId"
        LEFT JOIN "FloorCode" fc ON rs."floorCodeId" = fc.id
        WHERE r."projectId" = $1
        ORDER BY r.id
      `,
      params: [1],
    },
  ],
};

// Helper to execute and time a query
async function executeQuery(pool, queryObj) {
  const startTime = process.hrtime.bigint();
  let client;
  
  try {
    client = await pool.connect();
    const queryStartTime = process.hrtime.bigint();
    
    // Execute EXPLAIN ANALYZE for query plan
    const explainResult = await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${queryObj.query}`, queryObj.params);
    
    // Execute actual query
    const result = await client.query(queryObj.query, queryObj.params);
    
    const queryEndTime = process.hrtime.bigint();
    const duration = Number(queryEndTime - queryStartTime) / 1000000; // Convert to milliseconds
    
    // Parse execution plan
    const plan = explainResult.rows.map(row => row['QUERY PLAN']).join('\n');
    const executionTime = plan.match(/Execution Time: ([\d.]+) ms/);
    const planningTime = plan.match(/Planning Time: ([\d.]+) ms/);
    const bufferHits = plan.match(/Buffers: .*hits=(\d+)/);
    const bufferReads = plan.match(/Buffers: .*read=(\d+)/);
    
    return {
      name: queryObj.name,
      query: queryObj.query,
      duration,
      executionTime: executionTime ? parseFloat(executionTime[1]) : duration,
      planningTime: planningTime ? parseFloat(planningTime[1]) : 0,
      rowCount: result.rowCount,
      bufferHits: bufferHits ? parseInt(bufferHits[1]) : 0,
      bufferReads: bufferReads ? parseInt(bufferReads[1]) : 0,
      plan,
      hasIndexScan: plan.includes('Index Scan'),
      hasSeqScan: plan.includes('Seq Scan'),
      hasNestedLoop: plan.includes('Nested Loop'),
      hasHashJoin: plan.includes('Hash Join'),
      hasMergeJoin: plan.includes('Merge Join'),
    };
  } catch (error) {
    return {
      name: queryObj.name,
      query: queryObj.query,
      error: error.message,
    };
  } finally {
    if (client) {
      client.release();
    }
  }
}

// Analyze query performance
function analyzePerformance(result) {
  const analysis = {
    performance: 'unknown',
    issues: [],
    recommendations: [],
  };
  
  if (result.error) {
    analysis.performance = 'error';
    analysis.issues.push(`Query error: ${result.error}`);
    return analysis;
  }
  
  // Determine performance level
  if (result.executionTime < THRESHOLDS.fast) {
    analysis.performance = 'fast';
  } else if (result.executionTime < THRESHOLDS.acceptable) {
    analysis.performance = 'acceptable';
  } else if (result.executionTime < THRESHOLDS.slow) {
    analysis.performance = 'slow';
  } else if (result.executionTime < THRESHOLDS.critical) {
    analysis.performance = 'critical';
  } else {
    analysis.performance = 'unacceptable';
  }
  
  // Check for common issues
  if (result.hasSeqScan && result.rowCount > 1000) {
    analysis.issues.push('Sequential scan on large table');
    analysis.recommendations.push('Consider adding an index');
  }
  
  if (result.hasNestedLoop && result.rowCount > 100) {
    analysis.issues.push('Nested loop join on large result set');
    analysis.recommendations.push('Consider restructuring query or adding indexes');
  }
  
  if (result.bufferReads > result.bufferHits) {
    analysis.issues.push('High disk reads vs cache hits');
    analysis.recommendations.push('Increase shared_buffers or optimize query');
  }
  
  if (result.planningTime > result.executionTime * 0.5) {
    analysis.issues.push('Planning time is high relative to execution');
    analysis.recommendations.push('Consider simplifying query or updating statistics');
  }
  
  return analysis;
}

// Check for missing indexes
async function checkIndexes(pool) {
  const indexQuery = `
    SELECT 
      schemaname,
      tablename,
      indexname,
      indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
    ORDER BY tablename, indexname
  `;
  
  const result = await pool.query(indexQuery);
  
  // Group indexes by table
  const indexesByTable = {};
  result.rows.forEach(row => {
    if (!indexesByTable[row.tablename]) {
      indexesByTable[row.tablename] = [];
    }
    indexesByTable[row.tablename].push({
      name: row.indexname,
      definition: row.indexdef,
    });
  });
  
  return indexesByTable;
}

// Check table statistics
async function checkTableStats(pool) {
  const statsQuery = `
    SELECT 
      schemaname,
      tablename,
      n_live_tup as row_count,
      n_dead_tup as dead_rows,
      last_vacuum,
      last_autovacuum,
      last_analyze,
      last_autoanalyze
    FROM pg_stat_user_tables
    WHERE schemaname = 'public'
    ORDER BY n_live_tup DESC
  `;
  
  const result = await pool.query(statsQuery);
  return result.rows;
}

// Check slow queries from pg_stat_statements (if enabled)
async function checkSlowQueries(pool) {
  try {
    const slowQuery = `
      SELECT 
        query,
        calls,
        total_exec_time,
        mean_exec_time,
        stddev_exec_time,
        rows
      FROM pg_stat_statements
      WHERE mean_exec_time > 100
      ORDER BY mean_exec_time DESC
      LIMIT 10
    `;
    
    const result = await pool.query(slowQuery);
    return result.rows;
  } catch (error) {
    // pg_stat_statements might not be enabled
    return null;
  }
}

// Generate performance report
async function generateReport(results, indexes, stats, slowQueries) {
  const report = {
    timestamp: new Date().toISOString(),
    summary: {
      totalQueries: 0,
      fastQueries: 0,
      slowQueries: 0,
      criticalQueries: 0,
      errorCount: 0,
      avgExecutionTime: 0,
    },
    queryResults: [],
    recommendations: [],
    indexes,
    tableStats: stats,
    slowQueries,
  };
  
  // Process results
  let totalExecutionTime = 0;
  
  Object.entries(results).forEach(([category, queries]) => {
    queries.forEach(result => {
      const analysis = analyzePerformance(result);
      
      report.queryResults.push({
        category,
        ...result,
        analysis,
      });
      
      report.summary.totalQueries++;
      
      if (result.error) {
        report.summary.errorCount++;
      } else {
        totalExecutionTime += result.executionTime;
        
        switch (analysis.performance) {
          case 'fast':
          case 'acceptable':
            report.summary.fastQueries++;
            break;
          case 'slow':
            report.summary.slowQueries++;
            break;
          case 'critical':
          case 'unacceptable':
            report.summary.criticalQueries++;
            break;
        }
      }
      
      // Collect unique recommendations
      analysis.recommendations.forEach(rec => {
        if (!report.recommendations.includes(rec)) {
          report.recommendations.push(rec);
        }
      });
    });
  });
  
  report.summary.avgExecutionTime = totalExecutionTime / (report.summary.totalQueries - report.summary.errorCount);
  
  // Add table-specific recommendations
  stats.forEach(table => {
    if (table.dead_rows > table.row_count * 0.2) {
      report.recommendations.push(`Table ${table.tablename} needs vacuum (${table.dead_rows} dead rows)`);
    }
    
    const lastAnalyze = table.last_analyze || table.last_autoanalyze;
    if (!lastAnalyze || new Date() - new Date(lastAnalyze) > 7 * 24 * 60 * 60 * 1000) {
      report.recommendations.push(`Table ${table.tablename} needs ANALYZE (last: ${lastAnalyze || 'never'})`);
    }
  });
  
  return report;
}

// Print results to console
function printResults(report) {
  console.log(chalk.bold.blue('\n═══════════════════════════════════════════════════'));
  console.log(chalk.bold.blue('        DATABASE QUERY PERFORMANCE ANALYSIS        '));
  console.log(chalk.bold.blue('═══════════════════════════════════════════════════\n'));
  
  // Summary table
  const summaryTable = new Table({
    head: ['Metric', 'Value'],
    style: { head: ['cyan'] },
  });
  
  summaryTable.push(
    ['Total Queries', report.summary.totalQueries],
    ['Fast Queries', chalk.green(report.summary.fastQueries)],
    ['Slow Queries', chalk.yellow(report.summary.slowQueries)],
    ['Critical Queries', chalk.red(report.summary.criticalQueries)],
    ['Errors', report.summary.errorCount > 0 ? chalk.red(report.summary.errorCount) : '0'],
    ['Avg Execution Time', `${report.summary.avgExecutionTime.toFixed(2)}ms`],
  );
  
  console.log(summaryTable.toString());
  
  // Query results table
  console.log(chalk.bold.yellow('\n📊 Query Performance Results:'));
  
  const queryTable = new Table({
    head: ['Query', 'Execution Time', 'Rows', 'Performance', 'Issues'],
    style: { head: ['cyan'] },
    colWidths: [40, 15, 10, 15, 40],
    wordWrap: true,
  });
  
  report.queryResults.forEach(result => {
    if (result.error) {
      queryTable.push([
        result.name,
        'ERROR',
        '-',
        chalk.red('ERROR'),
        result.error,
      ]);
    } else {
      let perfColor;
      switch (result.analysis.performance) {
        case 'fast':
          perfColor = chalk.green;
          break;
        case 'acceptable':
          perfColor = chalk.blue;
          break;
        case 'slow':
          perfColor = chalk.yellow;
          break;
        default:
          perfColor = chalk.red;
      }
      
      queryTable.push([
        result.name,
        `${result.executionTime.toFixed(2)}ms`,
        result.rowCount,
        perfColor(result.analysis.performance.toUpperCase()),
        result.analysis.issues.join(', ') || 'None',
      ]);
    }
  });
  
  console.log(queryTable.toString());
  
  // Table statistics
  console.log(chalk.bold.yellow('\n📈 Table Statistics:'));
  
  const statsTable = new Table({
    head: ['Table', 'Rows', 'Dead Rows', 'Last Vacuum', 'Last Analyze'],
    style: { head: ['cyan'] },
  });
  
  report.tableStats.slice(0, 10).forEach(table => {
    statsTable.push([
      table.tablename,
      table.row_count,
      table.dead_rows > table.row_count * 0.1 ? chalk.yellow(table.dead_rows) : table.dead_rows,
      table.last_vacuum || table.last_autovacuum || 'Never',
      table.last_analyze || table.last_autoanalyze || 'Never',
    ]);
  });
  
  console.log(statsTable.toString());
  
  // Recommendations
  if (report.recommendations.length > 0) {
    console.log(chalk.bold.yellow('\n💡 Recommendations:'));
    report.recommendations.forEach((rec, i) => {
      console.log(chalk.white(`  ${i + 1}. ${rec}`));
    });
  }
  
  // Slow queries (if available)
  if (report.slowQueries && report.slowQueries.length > 0) {
    console.log(chalk.bold.red('\n⚠️  Top Slow Queries:'));
    const slowTable = new Table({
      head: ['Query', 'Calls', 'Avg Time', 'Total Time'],
      style: { head: ['cyan'] },
      colWidths: [50, 10, 15, 15],
      wordWrap: true,
    });
    
    report.slowQueries.forEach(query => {
      slowTable.push([
        query.query.substring(0, 100) + '...',
        query.calls,
        `${query.mean_exec_time.toFixed(2)}ms`,
        `${(query.total_exec_time / 1000).toFixed(2)}s`,
      ]);
    });
    
    console.log(slowTable.toString());
  }
}

// Main execution
async function main() {
  const pool = new Pool(DB_CONFIG);
  
  console.log(chalk.bold.cyan('Starting database query analysis...'));
  console.log(`Database: ${DB_CONFIG.database}@${DB_CONFIG.host}:${DB_CONFIG.port}`);
  
  try {
    // Test connection
    await pool.query('SELECT 1');
    console.log(chalk.green('✓ Database connected successfully\n'));
    
    // Run all test queries
    const results = {};
    
    for (const [category, queries] of Object.entries(TEST_QUERIES)) {
      console.log(chalk.cyan(`Testing ${category} queries...`));
      results[category] = [];
      
      for (const queryObj of queries) {
        process.stdout.write(`  - ${queryObj.name}...`);
        const result = await executeQuery(pool, queryObj);
        results[category].push(result);
        
        if (result.error) {
          console.log(chalk.red(' ✗'));
        } else if (result.executionTime < THRESHOLDS.acceptable) {
          console.log(chalk.green(' ✓'));
        } else {
          console.log(chalk.yellow(' ⚠'));
        }
      }
    }
    
    // Check indexes and statistics
    console.log(chalk.cyan('\nAnalyzing database structure...'));
    const indexes = await checkIndexes(pool);
    const stats = await checkTableStats(pool);
    const slowQueries = await checkSlowQueries(pool);
    
    // Generate report
    const report = await generateReport(results, indexes, stats, slowQueries);
    
    // Print results
    printResults(report);
    
    // Save JSON report
    const reportDir = path.join(__dirname, '../reports');
    await fs.mkdir(reportDir, { recursive: true });
    
    const reportPath = path.join(reportDir, `db-performance-${Date.now()}.json`);
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
    
    console.log(chalk.green(`\n✓ Report saved to: ${reportPath}`));
    
    // Exit with appropriate code
    process.exit(report.summary.criticalQueries > 0 ? 1 : 0);
    
  } catch (error) {
    console.error(chalk.red('\n✗ Analysis failed:'), error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}

module.exports = { executeQuery, analyzePerformance, checkIndexes, checkTableStats };