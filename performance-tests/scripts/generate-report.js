const fs = require('fs').promises;
const path = require('path');
const chalk = require('chalk');

// Report sections
const REPORT_SECTIONS = {
  executive_summary: true,
  api_performance: true,
  frontend_performance: true,
  database_performance: true,
  infrastructure_metrics: true,
  bottleneck_analysis: true,
  optimization_recommendations: true,
  sla_compliance: true,
};

// Performance thresholds (SLA)
const SLA_THRESHOLDS = {
  api: {
    p95_response_time: 200,     // ms
    p99_response_time: 500,     // ms
    error_rate: 0.001,          // 0.1%
    availability: 99.9,         // %
  },
  frontend: {
    fcp: 2000,                  // First Contentful Paint (ms)
    lcp: 2500,                  // Largest Contentful Paint (ms)
    tti: 3500,                  // Time to Interactive (ms)
    cls: 0.1,                   // Cumulative Layout Shift
    performance_score: 90,      // Lighthouse score
  },
  database: {
    query_time_p95: 50,         // ms
    connection_pool_wait: 100,  // ms
    deadlock_rate: 0.0001,      // 0.01%
  },
  infrastructure: {
    cpu_usage: 70,              // %
    memory_usage: 80,           // %
    disk_io_wait: 10,           // %
  },
};

// Collect all test results
async function collectTestResults() {
  const reportsDir = path.join(__dirname, '../reports');
  const results = {
    k6: [],
    lighthouse: [],
    database: [],
    timestamp: new Date().toISOString(),
  };
  
  try {
    const files = await fs.readdir(reportsDir);
    
    for (const file of files) {
      if (file.endsWith('.json')) {
        const content = await fs.readFile(path.join(reportsDir, file), 'utf-8');
        const data = JSON.parse(content);
        
        // Categorize results by type
        if (file.includes('k6-') || file.includes('load-')) {
          results.k6.push(data);
        } else if (file.includes('lighthouse') || file.includes('desktop-') || file.includes('mobile-')) {
          results.lighthouse.push(data);
        } else if (file.includes('db-') || file.includes('connection-pool')) {
          results.database.push(data);
        }
      }
    }
  } catch (error) {
    console.error('Error collecting test results:', error);
  }
  
  return results;
}

// Analyze API performance
function analyzeAPIPerformance(k6Results) {
  const analysis = {
    summary: {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      avgResponseTime: 0,
      p95ResponseTime: 0,
      p99ResponseTime: 0,
      requestsPerSecond: 0,
    },
    endpoints: {},
    issues: [],
    slaCompliance: true,
  };
  
  // Aggregate metrics from all k6 tests
  if (k6Results.length > 0) {
    // Parse k6 results (this depends on k6 output format)
    // This is a simplified example
    k6Results.forEach(result => {
      if (result.metrics) {
        analysis.summary.totalRequests += result.metrics.http_reqs?.count || 0;
        analysis.summary.failedRequests += result.metrics.http_req_failed?.count || 0;
      }
    });
    
    analysis.summary.successfulRequests = analysis.summary.totalRequests - analysis.summary.failedRequests;
    
    // Check SLA compliance
    if (analysis.summary.p95ResponseTime > SLA_THRESHOLDS.api.p95_response_time) {
      analysis.slaCompliance = false;
      analysis.issues.push(`API p95 response time (${analysis.summary.p95ResponseTime}ms) exceeds SLA (${SLA_THRESHOLDS.api.p95_response_time}ms)`);
    }
    
    const errorRate = analysis.summary.failedRequests / analysis.summary.totalRequests;
    if (errorRate > SLA_THRESHOLDS.api.error_rate) {
      analysis.slaCompliance = false;
      analysis.issues.push(`API error rate (${(errorRate * 100).toFixed(3)}%) exceeds SLA (${SLA_THRESHOLDS.api.error_rate * 100}%)`);
    }
  }
  
  return analysis;
}

// Analyze frontend performance
function analyzeFrontendPerformance(lighthouseResults) {
  const analysis = {
    desktop: {
      averageScore: 0,
      metrics: {},
      issues: [],
    },
    mobile: {
      averageScore: 0,
      metrics: {},
      issues: [],
    },
    coreWebVitals: {
      lcp: { desktop: 0, mobile: 0 },
      fid: { desktop: 0, mobile: 0 },
      cls: { desktop: 0, mobile: 0 },
    },
    slaCompliance: true,
  };
  
  // Separate desktop and mobile results
  const desktopResults = lighthouseResults.filter(r => r.environment === 'desktop');
  const mobileResults = lighthouseResults.filter(r => r.environment === 'mobile');
  
  // Analyze desktop performance
  if (desktopResults.length > 0) {
    const latestDesktop = desktopResults[desktopResults.length - 1];
    if (latestDesktop.analysis) {
      analysis.desktop.averageScore = latestDesktop.analysis.summary?.averageScores?.performance || 0;
      analysis.desktop.metrics = latestDesktop.analysis.summary?.averageMetrics || {};
      
      // Check SLA compliance
      if (analysis.desktop.averageScore < SLA_THRESHOLDS.frontend.performance_score) {
        analysis.slaCompliance = false;
        analysis.desktop.issues.push(`Desktop performance score (${analysis.desktop.averageScore}) below SLA (${SLA_THRESHOLDS.frontend.performance_score})`);
      }
      
      if (analysis.desktop.metrics.lcp > SLA_THRESHOLDS.frontend.lcp) {
        analysis.desktop.issues.push(`Desktop LCP (${analysis.desktop.metrics.lcp}ms) exceeds SLA (${SLA_THRESHOLDS.frontend.lcp}ms)`);
      }
    }
  }
  
  // Analyze mobile performance
  if (mobileResults.length > 0) {
    const latestMobile = mobileResults[mobileResults.length - 1];
    if (latestMobile.analysis) {
      analysis.mobile.averageScore = latestMobile.analysis.summary?.averageScores?.performance || 0;
      analysis.mobile.metrics = latestMobile.analysis.summary?.averageMetrics || {};
      
      // Mobile has more lenient thresholds
      if (analysis.mobile.averageScore < 75) {
        analysis.mobile.issues.push(`Mobile performance score (${analysis.mobile.averageScore}) is low`);
      }
    }
  }
  
  return analysis;
}

// Analyze database performance
function analyzeDatabasePerformance(dbResults) {
  const analysis = {
    queryPerformance: {
      avgExecutionTime: 0,
      slowQueries: 0,
      criticalQueries: 0,
    },
    connectionPool: {
      optimal: true,
      issues: [],
    },
    indexes: {
      missing: [],
      unused: [],
    },
    slaCompliance: true,
  };
  
  // Find query analysis results
  const queryAnalysis = dbResults.find(r => r.summary?.avgExecutionTime !== undefined);
  if (queryAnalysis) {
    analysis.queryPerformance.avgExecutionTime = queryAnalysis.summary.avgExecutionTime;
    analysis.queryPerformance.slowQueries = queryAnalysis.summary.slowQueries || 0;
    analysis.queryPerformance.criticalQueries = queryAnalysis.summary.criticalQueries || 0;
    
    // Check SLA compliance
    if (analysis.queryPerformance.avgExecutionTime > SLA_THRESHOLDS.database.query_time_p95) {
      analysis.slaCompliance = false;
      analysis.connectionPool.issues.push(`Average query time (${analysis.queryPerformance.avgExecutionTime}ms) exceeds SLA (${SLA_THRESHOLDS.database.query_time_p95}ms)`);
    }
  }
  
  // Find connection pool analysis
  const poolAnalysis = dbResults.find(r => r.analysis?.connectionPooling !== undefined);
  if (poolAnalysis) {
    analysis.connectionPool.optimal = poolAnalysis.analysis.connectionPooling.optimal;
    analysis.connectionPool.issues = poolAnalysis.analysis.connectionPooling.issues || [];
  }
  
  return analysis;
}

// Identify bottlenecks
function identifyBottlenecks(apiAnalysis, frontendAnalysis, dbAnalysis) {
  const bottlenecks = {
    critical: [],
    major: [],
    minor: [],
  };
  
  // API bottlenecks
  if (!apiAnalysis.slaCompliance) {
    bottlenecks.critical.push({
      component: 'API',
      description: 'API performance not meeting SLA requirements',
      impact: 'High',
      issues: apiAnalysis.issues,
    });
  }
  
  // Frontend bottlenecks
  if (!frontendAnalysis.slaCompliance) {
    bottlenecks.critical.push({
      component: 'Frontend',
      description: 'Frontend performance not meeting SLA requirements',
      impact: 'High',
      issues: [...frontendAnalysis.desktop.issues, ...frontendAnalysis.mobile.issues],
    });
  }
  
  // Database bottlenecks
  if (!dbAnalysis.slaCompliance) {
    bottlenecks.critical.push({
      component: 'Database',
      description: 'Database performance not meeting SLA requirements',
      impact: 'High',
      issues: dbAnalysis.connectionPool.issues,
    });
  }
  
  if (dbAnalysis.queryPerformance.criticalQueries > 0) {
    bottlenecks.major.push({
      component: 'Database',
      description: `${dbAnalysis.queryPerformance.criticalQueries} critical slow queries identified`,
      impact: 'Medium',
      recommendation: 'Optimize queries and consider adding indexes',
    });
  }
  
  if (frontendAnalysis.mobile.averageScore < 50) {
    bottlenecks.major.push({
      component: 'Mobile Frontend',
      description: 'Poor mobile performance',
      impact: 'Medium',
      recommendation: 'Optimize bundle size and implement lazy loading',
    });
  }
  
  return bottlenecks;
}

// Generate optimization recommendations
function generateRecommendations(apiAnalysis, frontendAnalysis, dbAnalysis, bottlenecks) {
  const recommendations = {
    immediate: [],
    shortTerm: [],
    longTerm: [],
  };
  
  // Immediate recommendations (can be done in < 1 day)
  if (dbAnalysis.queryPerformance.criticalQueries > 0) {
    recommendations.immediate.push({
      action: 'Add database indexes',
      description: 'Create indexes for slow queries identified in analysis',
      expectedImprovement: '50-80% query time reduction',
      effort: 'Low',
    });
  }
  
  if (frontendAnalysis.desktop.metrics.lcp > 3000) {
    recommendations.immediate.push({
      action: 'Optimize images',
      description: 'Implement lazy loading and use next-gen image formats',
      expectedImprovement: '20-30% LCP reduction',
      effort: 'Low',
    });
  }
  
  // Short-term recommendations (1-5 days)
  if (!dbAnalysis.connectionPool.optimal) {
    recommendations.shortTerm.push({
      action: 'Implement PgBouncer',
      description: 'Set up connection pooling with PgBouncer',
      expectedImprovement: '40% reduction in connection overhead',
      effort: 'Medium',
    });
  }
  
  if (frontendAnalysis.mobile.averageScore < 75) {
    recommendations.shortTerm.push({
      action: 'Implement code splitting',
      description: 'Split JavaScript bundles and implement dynamic imports',
      expectedImprovement: '30-40% TTI improvement',
      effort: 'Medium',
    });
  }
  
  if (apiAnalysis.summary.p95ResponseTime > 300) {
    recommendations.shortTerm.push({
      action: 'Implement Redis caching',
      description: 'Cache frequently accessed data and API responses',
      expectedImprovement: '60% response time reduction for cached endpoints',
      effort: 'Medium',
    });
  }
  
  // Long-term recommendations (> 5 days)
  if (bottlenecks.critical.length > 2) {
    recommendations.longTerm.push({
      action: 'Implement CDN',
      description: 'Deploy static assets to CDN for global distribution',
      expectedImprovement: '50% reduction in asset load times',
      effort: 'High',
    });
    
    recommendations.longTerm.push({
      action: 'Implement microservices architecture',
      description: 'Split monolithic API into microservices for better scaling',
      expectedImprovement: 'Improved scalability and maintainability',
      effort: 'Very High',
    });
  }
  
  return recommendations;
}

// Generate HTML report
async function generateHTMLReport(fullReport) {
  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>OLGulve Performance Test Report</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { 
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; 
      line-height: 1.6; 
      color: #333; 
      background: #f5f5f5;
    }
    .container { max-width: 1400px; margin: 0 auto; padding: 20px; }
    
    /* Header Styles */
    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 40px;
      border-radius: 12px;
      margin-bottom: 30px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.1);
    }
    .header h1 { font-size: 2.5em; margin-bottom: 10px; }
    .header p { opacity: 0.9; }
    
    /* Card Styles */
    .card {
      background: white;
      padding: 25px;
      border-radius: 8px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.08);
      margin-bottom: 25px;
    }
    .card h2 {
      color: #2c3e50;
      margin-bottom: 20px;
      padding-bottom: 10px;
      border-bottom: 2px solid #ecf0f1;
    }
    .card h3 {
      color: #34495e;
      margin: 20px 0 15px;
    }
    
    /* Status Badges */
    .status {
      display: inline-block;
      padding: 6px 12px;
      border-radius: 20px;
      font-weight: 600;
      font-size: 0.9em;
    }
    .status.passed { background: #d4edda; color: #155724; }
    .status.failed { background: #f8d7da; color: #721c24; }
    .status.warning { background: #fff3cd; color: #856404; }
    
    /* Metrics Grid */
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 20px;
      margin: 25px 0;
    }
    .metric-card {
      background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
      padding: 20px;
      border-radius: 8px;
      text-align: center;
    }
    .metric-value {
      font-size: 2em;
      font-weight: bold;
      color: #2c3e50;
      margin: 10px 0;
    }
    .metric-label {
      color: #7f8c8d;
      font-size: 0.9em;
      text-transform: uppercase;
      letter-spacing: 1px;
    }
    
    /* Tables */
    .table {
      width: 100%;
      border-collapse: collapse;
      margin: 20px 0;
    }
    .table th, .table td {
      padding: 12px;
      text-align: left;
      border-bottom: 1px solid #ecf0f1;
    }
    .table th {
      background: #f8f9fa;
      font-weight: 600;
      color: #2c3e50;
    }
    .table tr:hover { background: #f8f9fa; }
    
    /* Bottleneck Styles */
    .bottleneck {
      padding: 15px;
      margin: 10px 0;
      border-radius: 6px;
      border-left: 4px solid;
    }
    .bottleneck.critical {
      background: #f8d7da;
      border-color: #e74c3c;
    }
    .bottleneck.major {
      background: #fff3cd;
      border-color: #f39c12;
    }
    .bottleneck.minor {
      background: #d1ecf1;
      border-color: #3498db;
    }
    
    /* Recommendations */
    .recommendation {
      background: #e8f5e9;
      padding: 15px;
      margin: 10px 0;
      border-radius: 6px;
      border-left: 4px solid #4caf50;
    }
    .recommendation h4 {
      color: #2e7d32;
      margin-bottom: 10px;
    }
    
    /* Charts */
    .chart-container {
      height: 300px;
      margin: 20px 0;
    }
    
    /* Summary Box */
    .summary-box {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 20px;
      border-radius: 8px;
      margin: 20px 0;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
      margin-top: 15px;
    }
    .summary-item {
      text-align: center;
    }
    .summary-value {
      font-size: 1.8em;
      font-weight: bold;
    }
    .summary-label {
      opacity: 0.9;
      font-size: 0.9em;
    }
    
    /* Print Styles */
    @media print {
      .card { page-break-inside: avoid; }
      .header { background: #667eea; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🚀 OLGulve Performance Test Report</h1>
      <p>Generated: ${new Date().toLocaleString()}</p>
      <p>Environment: Production</p>
    </div>
    
    <!-- Executive Summary -->
    <div class="card">
      <h2>📊 Executive Summary</h2>
      <div class="summary-box">
        <h3>Overall Performance Status</h3>
        <div class="summary-grid">
          <div class="summary-item">
            <div class="summary-value">${fullReport.overallCompliance ? '✅' : '❌'}</div>
            <div class="summary-label">SLA Compliance</div>
          </div>
          <div class="summary-item">
            <div class="summary-value">${fullReport.apiAnalysis.summary.avgResponseTime.toFixed(0)}ms</div>
            <div class="summary-label">Avg API Response</div>
          </div>
          <div class="summary-item">
            <div class="summary-value">${fullReport.frontendAnalysis.desktop.averageScore.toFixed(0)}</div>
            <div class="summary-label">Desktop Score</div>
          </div>
          <div class="summary-item">
            <div class="summary-value">${fullReport.dbAnalysis.queryPerformance.avgExecutionTime.toFixed(0)}ms</div>
            <div class="summary-label">Avg Query Time</div>
          </div>
        </div>
      </div>
      
      <h3>Key Findings</h3>
      <ul style="margin-left: 20px;">
        ${fullReport.bottlenecks.critical.map(b => `<li style="color: #e74c3c;">🔴 ${b.description}</li>`).join('')}
        ${fullReport.bottlenecks.major.map(b => `<li style="color: #f39c12;">🟡 ${b.description}</li>`).join('')}
        ${fullReport.bottlenecks.critical.length === 0 && fullReport.bottlenecks.major.length === 0 ? '<li style="color: #27ae60;">✅ All systems performing within acceptable parameters</li>' : ''}
      </ul>
    </div>
    
    <!-- API Performance -->
    <div class="card">
      <h2>🔌 API Performance</h2>
      <span class="status ${fullReport.apiAnalysis.slaCompliance ? 'passed' : 'failed'}">
        ${fullReport.apiAnalysis.slaCompliance ? 'SLA COMPLIANT' : 'SLA VIOLATION'}
      </span>
      
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">Total Requests</div>
          <div class="metric-value">${fullReport.apiAnalysis.summary.totalRequests.toLocaleString()}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Success Rate</div>
          <div class="metric-value">${((fullReport.apiAnalysis.summary.successfulRequests / fullReport.apiAnalysis.summary.totalRequests) * 100).toFixed(2)}%</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">P95 Response Time</div>
          <div class="metric-value">${fullReport.apiAnalysis.summary.p95ResponseTime}ms</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Requests/Second</div>
          <div class="metric-value">${fullReport.apiAnalysis.summary.requestsPerSecond.toFixed(0)}</div>
        </div>
      </div>
      
      ${fullReport.apiAnalysis.issues.length > 0 ? `
        <h3>Issues Detected</h3>
        <ul style="color: #e74c3c;">
          ${fullReport.apiAnalysis.issues.map(issue => `<li>${issue}</li>`).join('')}
        </ul>
      ` : ''}
    </div>
    
    <!-- Frontend Performance -->
    <div class="card">
      <h2>🖥️ Frontend Performance</h2>
      
      <h3>Desktop Performance</h3>
      <span class="status ${fullReport.frontendAnalysis.desktop.averageScore >= 90 ? 'passed' : fullReport.frontendAnalysis.desktop.averageScore >= 50 ? 'warning' : 'failed'}">
        Score: ${fullReport.frontendAnalysis.desktop.averageScore.toFixed(0)}/100
      </span>
      
      <table class="table">
        <tr>
          <th>Metric</th>
          <th>Value</th>
          <th>Target</th>
          <th>Status</th>
        </tr>
        <tr>
          <td>First Contentful Paint</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.fcp?.toFixed(0) || 'N/A'}ms</td>
          <td>${SLA_THRESHOLDS.frontend.fcp}ms</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.fcp <= SLA_THRESHOLDS.frontend.fcp ? '✅' : '❌'}</td>
        </tr>
        <tr>
          <td>Largest Contentful Paint</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.lcp?.toFixed(0) || 'N/A'}ms</td>
          <td>${SLA_THRESHOLDS.frontend.lcp}ms</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.lcp <= SLA_THRESHOLDS.frontend.lcp ? '✅' : '❌'}</td>
        </tr>
        <tr>
          <td>Time to Interactive</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.tti?.toFixed(0) || 'N/A'}ms</td>
          <td>${SLA_THRESHOLDS.frontend.tti}ms</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.tti <= SLA_THRESHOLDS.frontend.tti ? '✅' : '❌'}</td>
        </tr>
        <tr>
          <td>Cumulative Layout Shift</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.cls?.toFixed(3) || 'N/A'}</td>
          <td>${SLA_THRESHOLDS.frontend.cls}</td>
          <td>${fullReport.frontendAnalysis.desktop.metrics.cls <= SLA_THRESHOLDS.frontend.cls ? '✅' : '❌'}</td>
        </tr>
      </table>
      
      <h3>Mobile Performance</h3>
      <span class="status ${fullReport.frontendAnalysis.mobile.averageScore >= 75 ? 'passed' : fullReport.frontendAnalysis.mobile.averageScore >= 50 ? 'warning' : 'failed'}">
        Score: ${fullReport.frontendAnalysis.mobile.averageScore.toFixed(0)}/100
      </span>
      <p style="margin-top: 10px;">Mobile LCP: ${(fullReport.frontendAnalysis.mobile.metrics.lcp / 1000).toFixed(1)}s on 3G</p>
      <p>Mobile TTI: ${(fullReport.frontendAnalysis.mobile.metrics.tti / 1000).toFixed(1)}s on 3G</p>
    </div>
    
    <!-- Database Performance -->
    <div class="card">
      <h2>🗄️ Database Performance</h2>
      <span class="status ${fullReport.dbAnalysis.slaCompliance ? 'passed' : 'failed'}">
        ${fullReport.dbAnalysis.slaCompliance ? 'OPTIMAL' : 'NEEDS OPTIMIZATION'}
      </span>
      
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">Avg Query Time</div>
          <div class="metric-value">${fullReport.dbAnalysis.queryPerformance.avgExecutionTime.toFixed(0)}ms</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Slow Queries</div>
          <div class="metric-value">${fullReport.dbAnalysis.queryPerformance.slowQueries}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Critical Queries</div>
          <div class="metric-value">${fullReport.dbAnalysis.queryPerformance.criticalQueries}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Connection Pool</div>
          <div class="metric-value">${fullReport.dbAnalysis.connectionPool.optimal ? '✅' : '⚠️'}</div>
        </div>
      </div>
      
      ${fullReport.dbAnalysis.connectionPool.issues.length > 0 ? `
        <h3>Connection Pool Issues</h3>
        <ul style="color: #e67e22;">
          ${fullReport.dbAnalysis.connectionPool.issues.map(issue => `<li>${issue}</li>`).join('')}
        </ul>
      ` : ''}
    </div>
    
    <!-- Bottleneck Analysis -->
    <div class="card">
      <h2>🔍 Bottleneck Analysis</h2>
      
      ${fullReport.bottlenecks.critical.length > 0 ? `
        <h3 style="color: #e74c3c;">Critical Bottlenecks</h3>
        ${fullReport.bottlenecks.critical.map(b => `
          <div class="bottleneck critical">
            <strong>${b.component}</strong>: ${b.description}
            <br><small>Impact: ${b.impact}</small>
            ${b.issues ? `<ul>${b.issues.map(i => `<li>${i}</li>`).join('')}</ul>` : ''}
          </div>
        `).join('')}
      ` : ''}
      
      ${fullReport.bottlenecks.major.length > 0 ? `
        <h3 style="color: #f39c12;">Major Bottlenecks</h3>
        ${fullReport.bottlenecks.major.map(b => `
          <div class="bottleneck major">
            <strong>${b.component}</strong>: ${b.description}
            <br><small>Impact: ${b.impact}</small>
            ${b.recommendation ? `<br>Recommendation: ${b.recommendation}` : ''}
          </div>
        `).join('')}
      ` : ''}
      
      ${fullReport.bottlenecks.critical.length === 0 && fullReport.bottlenecks.major.length === 0 ? 
        '<p style="color: #27ae60;">✅ No significant bottlenecks detected</p>' : ''}
    </div>
    
    <!-- Optimization Recommendations -->
    <div class="card">
      <h2>💡 Optimization Recommendations</h2>
      
      ${fullReport.recommendations.immediate.length > 0 ? `
        <h3>Immediate Actions (< 1 day)</h3>
        ${fullReport.recommendations.immediate.map(rec => `
          <div class="recommendation">
            <h4>${rec.action}</h4>
            <p>${rec.description}</p>
            <p><strong>Expected Improvement:</strong> ${rec.expectedImprovement}</p>
            <p><strong>Effort:</strong> ${rec.effort}</p>
          </div>
        `).join('')}
      ` : ''}
      
      ${fullReport.recommendations.shortTerm.length > 0 ? `
        <h3>Short-term Actions (1-5 days)</h3>
        ${fullReport.recommendations.shortTerm.map(rec => `
          <div class="recommendation">
            <h4>${rec.action}</h4>
            <p>${rec.description}</p>
            <p><strong>Expected Improvement:</strong> ${rec.expectedImprovement}</p>
            <p><strong>Effort:</strong> ${rec.effort}</p>
          </div>
        `).join('')}
      ` : ''}
      
      ${fullReport.recommendations.longTerm.length > 0 ? `
        <h3>Long-term Actions (> 5 days)</h3>
        ${fullReport.recommendations.longTerm.map(rec => `
          <div class="recommendation">
            <h4>${rec.action}</h4>
            <p>${rec.description}</p>
            <p><strong>Expected Improvement:</strong> ${rec.expectedImprovement}</p>
            <p><strong>Effort:</strong> ${rec.effort}</p>
          </div>
        `).join('')}
      ` : ''}
    </div>
    
    <!-- SLA Compliance Summary -->
    <div class="card">
      <h2>📋 SLA Compliance Summary</h2>
      <table class="table">
        <tr>
          <th>Component</th>
          <th>Metric</th>
          <th>Current</th>
          <th>Target</th>
          <th>Status</th>
        </tr>
        <tr>
          <td>API</td>
          <td>P95 Response Time</td>
          <td>${fullReport.apiAnalysis.summary.p95ResponseTime}ms</td>
          <td>${SLA_THRESHOLDS.api.p95_response_time}ms</td>
          <td>${fullReport.apiAnalysis.summary.p95ResponseTime <= SLA_THRESHOLDS.api.p95_response_time ? '✅' : '❌'}</td>
        </tr>
        <tr>
          <td>API</td>
          <td>Error Rate</td>
          <td>${((fullReport.apiAnalysis.summary.failedRequests / fullReport.apiAnalysis.summary.totalRequests) * 100).toFixed(3)}%</td>
          <td>${SLA_THRESHOLDS.api.error_rate * 100}%</td>
          <td>${(fullReport.apiAnalysis.summary.failedRequests / fullReport.apiAnalysis.summary.totalRequests) <= SLA_THRESHOLDS.api.error_rate ? '✅' : '❌'}</td>
        </tr>
        <tr>
          <td>Frontend</td>
          <td>Performance Score</td>
          <td>${fullReport.frontendAnalysis.desktop.averageScore.toFixed(0)}</td>
          <td>${SLA_THRESHOLDS.frontend.performance_score}</td>
          <td>${fullReport.frontendAnalysis.desktop.averageScore >= SLA_THRESHOLDS.frontend.performance_score ? '✅' : '❌'}</td>
        </tr>
        <tr>
          <td>Database</td>
          <td>Query Time P95</td>
          <td>${fullReport.dbAnalysis.queryPerformance.avgExecutionTime.toFixed(0)}ms</td>
          <td>${SLA_THRESHOLDS.database.query_time_p95}ms</td>
          <td>${fullReport.dbAnalysis.queryPerformance.avgExecutionTime <= SLA_THRESHOLDS.database.query_time_p95 ? '✅' : '❌'}</td>
        </tr>
      </table>
    </div>
    
    <!-- Footer -->
    <div style="text-align: center; padding: 20px; color: #7f8c8d;">
      <p>Report generated by OLGulve Performance Testing Suite</p>
      <p>For questions or concerns, contact the DevOps team</p>
    </div>
  </div>
</body>
</html>
  `;
  
  const reportPath = path.join(__dirname, '../reports', `performance-report-${Date.now()}.html`);
  await fs.writeFile(reportPath, html);
  
  return reportPath;
}

// Main execution
async function main() {
  console.log(chalk.bold.blue('═══════════════════════════════════════════════════'));
  console.log(chalk.bold.blue('     COMPREHENSIVE PERFORMANCE ANALYSIS REPORT      '));
  console.log(chalk.bold.blue('═══════════════════════════════════════════════════'));
  
  try {
    // Collect all test results
    console.log(chalk.cyan('\n📊 Collecting test results...'));
    const testResults = await collectTestResults();
    
    // Analyze results
    console.log(chalk.cyan('🔍 Analyzing performance data...'));
    const apiAnalysis = analyzeAPIPerformance(testResults.k6);
    const frontendAnalysis = analyzeFrontendPerformance(testResults.lighthouse);
    const dbAnalysis = analyzeDatabasePerformance(testResults.database);
    
    // Identify bottlenecks
    console.log(chalk.cyan('🎯 Identifying bottlenecks...'));
    const bottlenecks = identifyBottlenecks(apiAnalysis, frontendAnalysis, dbAnalysis);
    
    // Generate recommendations
    console.log(chalk.cyan('💡 Generating optimization recommendations...'));
    const recommendations = generateRecommendations(apiAnalysis, frontendAnalysis, dbAnalysis, bottlenecks);
    
    // Check overall SLA compliance
    const overallCompliance = apiAnalysis.slaCompliance && 
                             frontendAnalysis.slaCompliance && 
                             dbAnalysis.slaCompliance;
    
    // Create full report
    const fullReport = {
      timestamp: testResults.timestamp,
      overallCompliance,
      apiAnalysis,
      frontendAnalysis,
      dbAnalysis,
      bottlenecks,
      recommendations,
      rawData: testResults,
    };
    
    // Generate HTML report
    console.log(chalk.cyan('📝 Generating HTML report...'));
    const htmlReportPath = await generateHTMLReport(fullReport);
    
    // Save JSON report
    const jsonReportPath = path.join(__dirname, '../reports', `performance-report-${Date.now()}.json`);
    await fs.writeFile(jsonReportPath, JSON.stringify(fullReport, null, 2));
    
    // Print summary to console
    console.log(chalk.bold.yellow('\n📈 PERFORMANCE TEST SUMMARY'));
    console.log('═'.repeat(50));
    
    console.log(chalk.bold('\n🎯 Overall SLA Compliance:'), overallCompliance ? chalk.green('PASSED ✅') : chalk.red('FAILED ❌'));
    
    console.log(chalk.bold('\n📊 Component Status:'));
    console.log(`  API Performance: ${apiAnalysis.slaCompliance ? chalk.green('✅') : chalk.red('❌')}`);
    console.log(`  Frontend Performance: ${frontendAnalysis.slaCompliance ? chalk.green('✅') : chalk.red('❌')}`);
    console.log(`  Database Performance: ${dbAnalysis.slaCompliance ? chalk.green('✅') : chalk.red('❌')}`);
    
    console.log(chalk.bold('\n🔍 Bottlenecks Found:'));
    console.log(`  Critical: ${chalk.red(bottlenecks.critical.length)}`);
    console.log(`  Major: ${chalk.yellow(bottlenecks.major.length)}`);
    console.log(`  Minor: ${chalk.blue(bottlenecks.minor.length)}`);
    
    console.log(chalk.bold('\n💡 Recommendations:'));
    console.log(`  Immediate: ${recommendations.immediate.length}`);
    console.log(`  Short-term: ${recommendations.shortTerm.length}`);
    console.log(`  Long-term: ${recommendations.longTerm.length}`);
    
    console.log(chalk.bold('\n📁 Reports Generated:'));
    console.log(chalk.green(`  HTML: ${htmlReportPath}`));
    console.log(chalk.green(`  JSON: ${jsonReportPath}`));
    
    console.log(chalk.bold.blue('\n═══════════════════════════════════════════════════'));
    console.log(chalk.bold.green('✅ Performance analysis complete!'));
    
    // Exit with appropriate code
    process.exit(overallCompliance ? 0 : 1);
    
  } catch (error) {
    console.error(chalk.red('\n❌ Report generation failed:'), error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}

module.exports = {
  collectTestResults,
  analyzeAPIPerformance,
  analyzeFrontendPerformance,
  analyzeDatabasePerformance,
  identifyBottlenecks,
  generateRecommendations,
};