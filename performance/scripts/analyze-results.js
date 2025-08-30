#!/usr/bin/env node

// Performance Test Results Analyzer
const fs = require('fs');
const path = require('path');

class PerformanceAnalyzer {
  constructor(resultsPath) {
    this.resultsPath = resultsPath || 'performance/reports/summary.json';
    this.thresholds = {
      p95: 500, // 95th percentile should be under 500ms
      p99: 1000, // 99th percentile should be under 1000ms
      errorRate: 0.01, // Error rate should be under 1%
      minThroughput: 100, // Minimum 100 requests per second
    };
  }

  analyze() {
    try {
      const summary = JSON.parse(fs.readFileSync(this.resultsPath, 'utf8'));
      const analysis = this.performAnalysis(summary);
      this.generateReport(analysis);
      
      // Exit with error if thresholds are not met
      if (!analysis.passed) {
        console.error('❌ Performance tests failed to meet thresholds');
        process.exit(1);
      }
      
      console.log('✅ Performance tests passed all thresholds');
      return analysis;
    } catch (error) {
      console.error('Failed to analyze results:', error);
      process.exit(1);
    }
  }

  performAnalysis(summary) {
    const metrics = summary.metrics;
    const analysis = {
      timestamp: new Date().toISOString(),
      passed: true,
      metrics: {},
      violations: [],
      recommendations: []
    };

    // Analyze response times
    const p95 = metrics.http_req_duration.values['p(95)'];
    const p99 = metrics.http_req_duration.values['p(99)'];
    
    analysis.metrics.responseTime = {
      avg: metrics.http_req_duration.values.avg,
      median: metrics.http_req_duration.values.med,
      p95: p95,
      p99: p99,
      min: metrics.http_req_duration.values.min,
      max: metrics.http_req_duration.values.max
    };

    if (p95 > this.thresholds.p95) {
      analysis.passed = false;
      analysis.violations.push({
        metric: 'p95 Response Time',
        threshold: this.thresholds.p95,
        actual: p95,
        severity: 'HIGH'
      });
      analysis.recommendations.push('Optimize slow endpoints and implement caching');
    }

    if (p99 > this.thresholds.p99) {
      analysis.passed = false;
      analysis.violations.push({
        metric: 'p99 Response Time',
        threshold: this.thresholds.p99,
        actual: p99,
        severity: 'MEDIUM'
      });
    }

    // Analyze error rate
    const errorRate = metrics.http_req_failed ? metrics.http_req_failed.values.rate : 0;
    analysis.metrics.errorRate = errorRate;

    if (errorRate > this.thresholds.errorRate) {
      analysis.passed = false;
      analysis.violations.push({
        metric: 'Error Rate',
        threshold: this.thresholds.errorRate,
        actual: errorRate,
        severity: 'CRITICAL'
      });
      analysis.recommendations.push('Investigate and fix failing requests');
    }

    // Analyze throughput
    const throughput = metrics.http_reqs.values.rate;
    analysis.metrics.throughput = throughput;

    if (throughput < this.thresholds.minThroughput) {
      analysis.passed = false;
      analysis.violations.push({
        metric: 'Throughput',
        threshold: this.thresholds.minThroughput,
        actual: throughput,
        severity: 'HIGH'
      });
      analysis.recommendations.push('Scale infrastructure or optimize request handling');
    }

    // Analyze data transfer
    if (metrics.http_req_sending) {
      analysis.metrics.dataTransfer = {
        sent: metrics.http_req_sending.values.avg,
        received: metrics.http_req_receiving ? metrics.http_req_receiving.values.avg : 0
      };
    }

    // Analyze virtual users
    if (metrics.vus) {
      analysis.metrics.virtualUsers = {
        max: metrics.vus.values.max,
        min: metrics.vus.values.min
      };
    }

    // Generate optimization recommendations
    this.generateOptimizationRecommendations(analysis, metrics);

    return analysis;
  }

  generateOptimizationRecommendations(analysis, metrics) {
    // Check for specific patterns
    if (analysis.metrics.responseTime.max > 5000) {
      analysis.recommendations.push('Implement request timeout and circuit breakers for slow endpoints');
    }

    if (analysis.metrics.responseTime.p95 > analysis.metrics.responseTime.median * 3) {
      analysis.recommendations.push('High variance in response times - investigate outliers');
    }

    if (metrics.http_req_blocked && metrics.http_req_blocked.values.avg > 10) {
      analysis.recommendations.push('High connection blocking time - consider connection pooling');
    }

    if (metrics.http_req_waiting && metrics.http_req_waiting.values.avg > analysis.metrics.responseTime.avg * 0.8) {
      analysis.recommendations.push('Server processing time is high - optimize backend logic');
    }

    // Endpoint-specific recommendations
    if (metrics['http_req_duration{endpoint:auth}']) {
      const authP95 = metrics['http_req_duration{endpoint:auth}'].values['p(95)'];
      if (authP95 > 200) {
        analysis.recommendations.push('Authentication endpoint is slow - consider caching auth tokens');
      }
    }

    if (metrics['http_req_duration{endpoint:documents}']) {
      const docsP95 = metrics['http_req_duration{endpoint:documents}'].values['p(95)'];
      if (docsP95 > 600) {
        analysis.recommendations.push('Document processing is slow - implement async processing');
      }
    }
  }

  generateReport(analysis) {
    const reportPath = 'performance/reports/analysis.json';
    fs.writeFileSync(reportPath, JSON.stringify(analysis, null, 2));

    // Generate HTML report
    const htmlReport = this.generateHtmlReport(analysis);
    fs.writeFileSync('performance/reports/analysis.html', htmlReport);

    // Generate markdown report for CI
    const markdownReport = this.generateMarkdownReport(analysis);
    fs.writeFileSync('performance/reports/analysis.md', markdownReport);

    console.log('Analysis reports generated:');
    console.log('  - JSON: ' + reportPath);
    console.log('  - HTML: performance/reports/analysis.html');
    console.log('  - Markdown: performance/reports/analysis.md');
  }

  generateHtmlReport(analysis) {
    const statusColor = analysis.passed ? '#4CAF50' : '#f44336';
    const statusText = analysis.passed ? 'PASSED' : 'FAILED';

    return `
<!DOCTYPE html>
<html>
<head>
    <title>Performance Analysis Report</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
            margin: 0;
            padding: 20px;
            background: #f5f5f5;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            padding: 30px;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        h1 {
            color: #333;
            border-bottom: 3px solid ${statusColor};
            padding-bottom: 10px;
        }
        .status {
            display: inline-block;
            padding: 8px 16px;
            background: ${statusColor};
            color: white;
            border-radius: 4px;
            font-weight: bold;
        }
        .metrics-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 20px;
            margin: 30px 0;
        }
        .metric-card {
            background: #f8f9fa;
            padding: 20px;
            border-radius: 6px;
            border-left: 4px solid #2196F3;
        }
        .metric-value {
            font-size: 32px;
            font-weight: bold;
            color: #333;
        }
        .metric-label {
            color: #666;
            margin-top: 5px;
        }
        .violations {
            background: #ffebee;
            padding: 20px;
            border-radius: 6px;
            margin: 20px 0;
        }
        .violation {
            padding: 10px;
            margin: 10px 0;
            background: white;
            border-left: 4px solid #f44336;
        }
        .recommendations {
            background: #e3f2fd;
            padding: 20px;
            border-radius: 6px;
            margin: 20px 0;
        }
        .recommendation {
            padding: 10px;
            margin: 10px 0;
            background: white;
            border-left: 4px solid #2196F3;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin: 20px 0;
        }
        th, td {
            padding: 12px;
            text-align: left;
            border-bottom: 1px solid #ddd;
        }
        th {
            background: #f5f5f5;
            font-weight: 600;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Performance Analysis Report</h1>
        <p>Generated: ${analysis.timestamp}</p>
        <p><span class="status">${statusText}</span></p>
        
        <div class="metrics-grid">
            <div class="metric-card">
                <div class="metric-value">${analysis.metrics.responseTime.p95.toFixed(0)}ms</div>
                <div class="metric-label">P95 Response Time</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${analysis.metrics.responseTime.p99.toFixed(0)}ms</div>
                <div class="metric-label">P99 Response Time</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${(analysis.metrics.errorRate * 100).toFixed(2)}%</div>
                <div class="metric-label">Error Rate</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${analysis.metrics.throughput.toFixed(0)}/s</div>
                <div class="metric-label">Throughput</div>
            </div>
        </div>

        <h2>Response Time Distribution</h2>
        <table>
            <tr>
                <th>Metric</th>
                <th>Value (ms)</th>
            </tr>
            <tr>
                <td>Minimum</td>
                <td>${analysis.metrics.responseTime.min.toFixed(2)}</td>
            </tr>
            <tr>
                <td>Median (p50)</td>
                <td>${analysis.metrics.responseTime.median.toFixed(2)}</td>
            </tr>
            <tr>
                <td>Average</td>
                <td>${analysis.metrics.responseTime.avg.toFixed(2)}</td>
            </tr>
            <tr>
                <td>95th Percentile</td>
                <td>${analysis.metrics.responseTime.p95.toFixed(2)}</td>
            </tr>
            <tr>
                <td>99th Percentile</td>
                <td>${analysis.metrics.responseTime.p99.toFixed(2)}</td>
            </tr>
            <tr>
                <td>Maximum</td>
                <td>${analysis.metrics.responseTime.max.toFixed(2)}</td>
            </tr>
        </table>

        ${analysis.violations.length > 0 ? `
        <div class="violations">
            <h2>⚠️ Threshold Violations</h2>
            ${analysis.violations.map(v => `
            <div class="violation">
                <strong>${v.metric}:</strong> ${v.actual.toFixed(2)} (threshold: ${v.threshold})
                <span style="color: #f44336; font-weight: bold; float: right;">${v.severity}</span>
            </div>
            `).join('')}
        </div>
        ` : ''}

        ${analysis.recommendations.length > 0 ? `
        <div class="recommendations">
            <h2>💡 Optimization Recommendations</h2>
            ${analysis.recommendations.map(r => `
            <div class="recommendation">${r}</div>
            `).join('')}
        </div>
        ` : ''}
    </div>
</body>
</html>
    `;
  }

  generateMarkdownReport(analysis) {
    const statusEmoji = analysis.passed ? '✅' : '❌';
    const statusText = analysis.passed ? 'PASSED' : 'FAILED';

    let report = `# Performance Analysis Report

**Status:** ${statusEmoji} ${statusText}  
**Generated:** ${analysis.timestamp}

## Key Metrics

| Metric | Value |
|--------|-------|
| P95 Response Time | ${analysis.metrics.responseTime.p95.toFixed(0)}ms |
| P99 Response Time | ${analysis.metrics.responseTime.p99.toFixed(0)}ms |
| Error Rate | ${(analysis.metrics.errorRate * 100).toFixed(2)}% |
| Throughput | ${analysis.metrics.throughput.toFixed(0)} req/s |
| Avg Response Time | ${analysis.metrics.responseTime.avg.toFixed(0)}ms |
`;

    if (analysis.violations.length > 0) {
      report += `
## ⚠️ Threshold Violations

| Metric | Threshold | Actual | Severity |
|--------|-----------|--------|----------|
`;
      analysis.violations.forEach(v => {
        report += `| ${v.metric} | ${v.threshold} | ${v.actual.toFixed(2)} | ${v.severity} |\n`;
      });
    }

    if (analysis.recommendations.length > 0) {
      report += `
## 💡 Optimization Recommendations

`;
      analysis.recommendations.forEach(r => {
        report += `- ${r}\n`;
      });
    }

    return report;
  }
}

// Run analyzer if executed directly
if (require.main === module) {
  const analyzer = new PerformanceAnalyzer();
  analyzer.analyze();
}

module.exports = PerformanceAnalyzer;