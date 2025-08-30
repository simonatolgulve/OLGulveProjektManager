const lighthouse = require('lighthouse');
const chromeLauncher = require('chrome-launcher');
const fs = require('fs').promises;
const path = require('path');

// Configuration
const BASE_URL = process.env.WEB_URL || 'http://localhost:3001';
const OUTPUT_DIR = path.join(__dirname, '../reports');

// Desktop configuration
const DESKTOP_CONFIG = {
  extends: 'lighthouse:default',
  settings: {
    formFactor: 'desktop',
    screenEmulation: {
      mobile: false,
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      disabled: false,
    },
    throttling: {
      rttMs: 40,
      throughputKbps: 10 * 1024,
      cpuSlowdownMultiplier: 1,
    },
    onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
  },
};

// Performance thresholds
const THRESHOLDS = {
  performance: 90,
  accessibility: 95,
  'best-practices': 90,
  seo: 90,
  fcp: 1800,      // First Contentful Paint
  lcp: 2500,      // Largest Contentful Paint
  tti: 3800,      // Time to Interactive
  si: 3400,       // Speed Index
  tbt: 200,       // Total Blocking Time
  cls: 0.1,       // Cumulative Layout Shift
};

// Pages to test
const PAGES = [
  { path: '/', name: 'Homepage' },
  { path: '/auth/signin', name: 'Sign In' },
  { path: '/dashboard', name: 'Dashboard', requiresAuth: true },
  { path: '/dashboard/projects', name: 'Projects', requiresAuth: true },
  { path: '/dashboard/sales-leads', name: 'Sales Leads', requiresAuth: true },
  { path: '/dashboard/estimation', name: 'Estimation', requiresAuth: true },
  { path: '/dashboard/financial-overview', name: 'Financial Overview', requiresAuth: true },
];

// Helper to launch Chrome
async function launchChrome() {
  return chromeLauncher.launch({
    chromeFlags: [
      '--headless',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
    ],
  });
}

// Helper to authenticate and get session
async function authenticate(chrome) {
  const options = {
    port: chrome.port,
    output: 'json',
  };
  
  // Navigate to login page
  const loginUrl = `${BASE_URL}/auth/signin`;
  await lighthouse(loginUrl, options);
  
  // Perform login (you might need to adjust this based on your auth flow)
  // This is a simplified example - you may need to use Puppeteer for complex auth
  const authCookie = {
    name: 'next-auth.session-token',
    value: 'test-session-token', // Replace with actual token
    domain: new URL(BASE_URL).hostname,
    path: '/',
    httpOnly: true,
    secure: false,
  };
  
  return authCookie;
}

// Run Lighthouse test for a single page
async function testPage(url, chrome, config = DESKTOP_CONFIG) {
  const options = {
    port: chrome.port,
    output: 'json',
    logLevel: 'error',
  };
  
  console.log(`Testing: ${url}`);
  const runnerResult = await lighthouse(url, options, config);
  
  return {
    url,
    scores: {
      performance: runnerResult.lhr.categories.performance.score * 100,
      accessibility: runnerResult.lhr.categories.accessibility.score * 100,
      'best-practices': runnerResult.lhr.categories['best-practices'].score * 100,
      seo: runnerResult.lhr.categories.seo.score * 100,
    },
    metrics: {
      fcp: runnerResult.lhr.audits['first-contentful-paint'].numericValue,
      lcp: runnerResult.lhr.audits['largest-contentful-paint'].numericValue,
      tti: runnerResult.lhr.audits['interactive'].numericValue,
      si: runnerResult.lhr.audits['speed-index'].numericValue,
      tbt: runnerResult.lhr.audits['total-blocking-time'].numericValue,
      cls: runnerResult.lhr.audits['cumulative-layout-shift'].numericValue,
    },
    opportunities: runnerResult.lhr.audits
      ? Object.entries(runnerResult.lhr.audits)
          .filter(([_, audit]) => audit.details && audit.details.type === 'opportunity')
          .map(([key, audit]) => ({
            id: key,
            title: audit.title,
            description: audit.description,
            savings: audit.details?.overallSavingsMs || 0,
          }))
          .sort((a, b) => b.savings - a.savings)
          .slice(0, 5)
      : [],
    diagnostics: runnerResult.lhr.audits
      ? Object.entries(runnerResult.lhr.audits)
          .filter(([_, audit]) => audit.details && audit.details.type === 'table' && audit.score !== null && audit.score < 0.9)
          .map(([key, audit]) => ({
            id: key,
            title: audit.title,
            description: audit.description,
            score: audit.score,
          }))
          .slice(0, 5)
      : [],
    report: runnerResult.lhr,
  };
}

// Analyze results and check thresholds
function analyzeResults(results) {
  const analysis = {
    passed: true,
    failures: [],
    warnings: [],
    summary: {},
  };
  
  results.forEach(result => {
    // Check score thresholds
    Object.entries(result.scores).forEach(([category, score]) => {
      if (score < THRESHOLDS[category]) {
        analysis.failures.push({
          page: result.url,
          category,
          score,
          threshold: THRESHOLDS[category],
        });
        analysis.passed = false;
      }
    });
    
    // Check metric thresholds
    Object.entries(result.metrics).forEach(([metric, value]) => {
      if (THRESHOLDS[metric]) {
        if (metric === 'cls' && value > THRESHOLDS[metric]) {
          analysis.failures.push({
            page: result.url,
            metric,
            value,
            threshold: THRESHOLDS[metric],
          });
          analysis.passed = false;
        } else if (metric !== 'cls' && value > THRESHOLDS[metric]) {
          analysis.warnings.push({
            page: result.url,
            metric,
            value,
            threshold: THRESHOLDS[metric],
          });
        }
      }
    });
  });
  
  // Calculate summary statistics
  const avgScores = {};
  const avgMetrics = {};
  
  ['performance', 'accessibility', 'best-practices', 'seo'].forEach(category => {
    avgScores[category] = results.reduce((sum, r) => sum + r.scores[category], 0) / results.length;
  });
  
  ['fcp', 'lcp', 'tti', 'si', 'tbt', 'cls'].forEach(metric => {
    avgMetrics[metric] = results.reduce((sum, r) => sum + r.metrics[metric], 0) / results.length;
  });
  
  analysis.summary = {
    averageScores: avgScores,
    averageMetrics: avgMetrics,
    totalPages: results.length,
    failedPages: analysis.failures.length,
    warningCount: analysis.warnings.length,
  };
  
  return analysis;
}

// Generate HTML report
async function generateHTMLReport(results, analysis) {
  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Desktop Performance Test Report</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; background: #f5f5f5; }
    .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
    h1 { color: #2c3e50; margin-bottom: 30px; }
    h2 { color: #34495e; margin: 20px 0; }
    h3 { color: #7f8c8d; margin: 15px 0; }
    .summary { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 30px; }
    .status { display: inline-block; padding: 5px 15px; border-radius: 20px; color: white; font-weight: bold; }
    .status.passed { background: #27ae60; }
    .status.failed { background: #e74c3c; }
    .metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin: 20px 0; }
    .metric-card { background: white; padding: 15px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .metric-value { font-size: 24px; font-weight: bold; color: #2c3e50; }
    .metric-label { color: #7f8c8d; font-size: 14px; }
    .page-result { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 20px; }
    .scores { display: flex; gap: 20px; margin: 15px 0; }
    .score { text-align: center; }
    .score-circle { width: 60px; height: 60px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; color: white; }
    .score-circle.good { background: #27ae60; }
    .score-circle.warning { background: #f39c12; }
    .score-circle.poor { background: #e74c3c; }
    .opportunities { margin-top: 15px; }
    .opportunity { padding: 10px; background: #f8f9fa; border-left: 3px solid #3498db; margin: 10px 0; }
    .table { width: 100%; border-collapse: collapse; margin: 15px 0; }
    .table th, .table td { padding: 10px; text-align: left; border-bottom: 1px solid #ddd; }
    .table th { background: #f8f9fa; font-weight: 600; }
    .warning { background: #fff3cd; color: #856404; padding: 10px; border-radius: 4px; margin: 10px 0; }
    .error { background: #f8d7da; color: #721c24; padding: 10px; border-radius: 4px; margin: 10px 0; }
  </style>
</head>
<body>
  <div class="container">
    <h1>🚀 Desktop Performance Test Report</h1>
    <p>Generated: ${new Date().toLocaleString()}</p>
    
    <div class="summary">
      <h2>Summary</h2>
      <p><span class="status ${analysis.passed ? 'passed' : 'failed'}">${analysis.passed ? 'PASSED' : 'FAILED'}</span></p>
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-value">${analysis.summary.averageScores.performance.toFixed(0)}</div>
          <div class="metric-label">Avg Performance Score</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${analysis.summary.averageMetrics.lcp.toFixed(0)}ms</div>
          <div class="metric-label">Avg LCP</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${analysis.summary.averageMetrics.tti.toFixed(0)}ms</div>
          <div class="metric-label">Avg TTI</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${analysis.summary.averageMetrics.cls.toFixed(3)}</div>
          <div class="metric-label">Avg CLS</div>
        </div>
      </div>
    </div>
    
    ${analysis.failures.length > 0 ? `
      <div class="error">
        <h3>❌ Failures</h3>
        <ul>
          ${analysis.failures.map(f => `<li>${f.page}: ${f.category || f.metric} = ${f.score || f.value} (threshold: ${f.threshold})</li>`).join('')}
        </ul>
      </div>
    ` : ''}
    
    ${analysis.warnings.length > 0 ? `
      <div class="warning">
        <h3>⚠️ Warnings</h3>
        <ul>
          ${analysis.warnings.map(w => `<li>${w.page}: ${w.metric} = ${w.value}ms (threshold: ${w.threshold}ms)</li>`).join('')}
        </ul>
      </div>
    ` : ''}
    
    <h2>Detailed Results</h2>
    ${results.map(result => `
      <div class="page-result">
        <h3>${result.url}</h3>
        <div class="scores">
          ${Object.entries(result.scores).map(([category, score]) => `
            <div class="score">
              <div class="score-circle ${score >= 90 ? 'good' : score >= 50 ? 'warning' : 'poor'}">${Math.round(score)}</div>
              <div class="metric-label">${category}</div>
            </div>
          `).join('')}
        </div>
        
        <h4>Core Web Vitals</h4>
        <table class="table">
          <tr>
            <th>Metric</th>
            <th>Value</th>
            <th>Status</th>
          </tr>
          <tr>
            <td>First Contentful Paint (FCP)</td>
            <td>${result.metrics.fcp.toFixed(0)}ms</td>
            <td>${result.metrics.fcp <= THRESHOLDS.fcp ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Largest Contentful Paint (LCP)</td>
            <td>${result.metrics.lcp.toFixed(0)}ms</td>
            <td>${result.metrics.lcp <= THRESHOLDS.lcp ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Time to Interactive (TTI)</td>
            <td>${result.metrics.tti.toFixed(0)}ms</td>
            <td>${result.metrics.tti <= THRESHOLDS.tti ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Total Blocking Time (TBT)</td>
            <td>${result.metrics.tbt.toFixed(0)}ms</td>
            <td>${result.metrics.tbt <= THRESHOLDS.tbt ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Cumulative Layout Shift (CLS)</td>
            <td>${result.metrics.cls.toFixed(3)}</td>
            <td>${result.metrics.cls <= THRESHOLDS.cls ? '✅' : '❌'}</td>
          </tr>
        </table>
        
        ${result.opportunities.length > 0 ? `
          <div class="opportunities">
            <h4>Top Optimization Opportunities</h4>
            ${result.opportunities.map(opp => `
              <div class="opportunity">
                <strong>${opp.title}</strong> - Potential savings: ${opp.savings.toFixed(0)}ms
                <br><small>${opp.description}</small>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `).join('')}
  </div>
</body>
</html>
  `;
  
  const reportPath = path.join(OUTPUT_DIR, `desktop-performance-${Date.now()}.html`);
  await fs.writeFile(reportPath, html);
  console.log(`HTML report saved to: ${reportPath}`);
  
  return reportPath;
}

// Main execution
async function main() {
  console.log('Starting Desktop Performance Tests...');
  console.log(`Testing URL: ${BASE_URL}`);
  console.log('=' .repeat(50));
  
  let chrome;
  const results = [];
  
  try {
    // Ensure output directory exists
    await fs.mkdir(OUTPUT_DIR, { recursive: true });
    
    // Launch Chrome
    chrome = await launchChrome();
    console.log('Chrome launched successfully');
    
    // Test each page
    for (const page of PAGES) {
      const url = `${BASE_URL}${page.path}`;
      
      try {
        const result = await testPage(url, chrome);
        results.push(result);
        
        console.log(`✓ ${page.name}: Performance=${result.scores.performance.toFixed(0)}, LCP=${result.metrics.lcp.toFixed(0)}ms`);
      } catch (error) {
        console.error(`✗ Failed to test ${page.name}: ${error.message}`);
      }
      
      // Small delay between tests
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    
    console.log('=' .repeat(50));
    
    // Analyze results
    const analysis = analyzeResults(results);
    
    // Generate reports
    const htmlReport = await generateHTMLReport(results, analysis);
    
    // Save JSON report
    const jsonReport = {
      timestamp: new Date().toISOString(),
      environment: 'desktop',
      baseUrl: BASE_URL,
      results,
      analysis,
    };
    
    const jsonPath = path.join(OUTPUT_DIR, `desktop-performance-${Date.now()}.json`);
    await fs.writeFile(jsonPath, JSON.stringify(jsonReport, null, 2));
    console.log(`JSON report saved to: ${jsonPath}`);
    
    // Print summary
    console.log('\nTest Summary:');
    console.log(`Status: ${analysis.passed ? 'PASSED ✅' : 'FAILED ❌'}`);
    console.log(`Average Performance Score: ${analysis.summary.averageScores.performance.toFixed(0)}`);
    console.log(`Average LCP: ${analysis.summary.averageMetrics.lcp.toFixed(0)}ms`);
    console.log(`Average TTI: ${analysis.summary.averageMetrics.tti.toFixed(0)}ms`);
    console.log(`Failed Checks: ${analysis.failures.length}`);
    console.log(`Warnings: ${analysis.warnings.length}`);
    
    process.exit(analysis.passed ? 0 : 1);
    
  } catch (error) {
    console.error('Test failed:', error);
    process.exit(1);
  } finally {
    if (chrome) {
      await chrome.kill();
    }
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}

module.exports = { testPage, analyzeResults, DESKTOP_CONFIG, THRESHOLDS };