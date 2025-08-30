const lighthouse = require('lighthouse');
const chromeLauncher = require('chrome-launcher');
const fs = require('fs').promises;
const path = require('path');

// Configuration
const BASE_URL = process.env.WEB_URL || 'http://localhost:3001';
const OUTPUT_DIR = path.join(__dirname, '../reports');

// Mobile configuration (Moto G4 on 3G)
const MOBILE_CONFIG = {
  extends: 'lighthouse:default',
  settings: {
    formFactor: 'mobile',
    screenEmulation: {
      mobile: true,
      width: 360,
      height: 640,
      deviceScaleFactor: 2.625,
      disabled: false,
    },
    throttling: {
      rttMs: 150,                     // 3G Round Trip Time
      throughputKbps: 1.6 * 1024,     // 3G throughput
      cpuSlowdownMultiplier: 4,       // Mobile CPU slowdown
      requestLatencyMs: 562.5,
      downloadThroughputKbps: 1.6 * 1024,
      uploadThroughputKbps: 750,
    },
    emulatedUserAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Mobile Safari/537.36',
    onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo', 'pwa'],
  },
};

// Mobile-specific performance thresholds
const MOBILE_THRESHOLDS = {
  performance: 75,      // Lower threshold for mobile
  accessibility: 95,
  'best-practices': 85,
  seo: 90,
  pwa: 80,
  fcp: 3000,           // First Contentful Paint (3s on 3G)
  lcp: 4000,           // Largest Contentful Paint (4s on 3G)
  tti: 7000,           // Time to Interactive (7s on 3G)
  si: 4300,            // Speed Index
  tbt: 600,            // Total Blocking Time (higher for mobile)
  cls: 0.25,           // Cumulative Layout Shift (more tolerant for mobile)
  fid: 200,            // First Input Delay
};

// Mobile-specific pages to test
const MOBILE_PAGES = [
  { path: '/', name: 'Homepage', critical: true },
  { path: '/auth/signin', name: 'Sign In', critical: true },
  { path: '/dashboard', name: 'Dashboard', requiresAuth: true, critical: true },
  { path: '/dashboard/projects', name: 'Projects', requiresAuth: true },
  { path: '/dashboard/sales-leads', name: 'Sales Leads', requiresAuth: true },
  { path: '/dashboard/estimation', name: 'Estimation', requiresAuth: true },
];

// Helper to launch Chrome with mobile emulation
async function launchChrome() {
  return chromeLauncher.launch({
    chromeFlags: [
      '--headless',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--window-size=360,640',
      '--user-agent="Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36"',
    ],
  });
}

// Test touch interactions and mobile-specific features
async function testMobileFeatures(url, chrome) {
  const options = {
    port: chrome.port,
    output: 'json',
    logLevel: 'error',
  };
  
  // Custom mobile audits
  const customConfig = {
    ...MOBILE_CONFIG,
    passes: [
      {
        passName: 'defaultPass',
        gatherers: [
          'viewport-dimensions',
          'console-messages',
          'anchor-elements',
          'image-elements',
          'link-elements',
          'meta-tags',
          'script-elements',
          'iframe-elements',
        ],
      },
    ],
    audits: [
      'viewport',
      'font-size',
      'tap-targets',
      'button-name',
      'link-name',
      'image-aspect-ratio',
      'content-width',
    ],
  };
  
  const runnerResult = await lighthouse(url, options, MOBILE_CONFIG);
  
  // Extract mobile-specific metrics
  const mobileMetrics = {
    viewport: runnerResult.lhr.audits['viewport']?.score || 0,
    fontSize: runnerResult.lhr.audits['font-size']?.score || 0,
    tapTargets: runnerResult.lhr.audits['tap-targets']?.score || 0,
    contentWidth: runnerResult.lhr.audits['content-width']?.score || 0,
  };
  
  // Check for common mobile issues
  const mobileIssues = [];
  
  if (mobileMetrics.viewport < 1) {
    mobileIssues.push({
      issue: 'Viewport not configured',
      description: 'Page is missing viewport meta tag',
      severity: 'high',
    });
  }
  
  if (mobileMetrics.fontSize < 1) {
    mobileIssues.push({
      issue: 'Font size too small',
      description: 'Text is too small to read on mobile devices',
      severity: 'medium',
    });
  }
  
  if (mobileMetrics.tapTargets < 1) {
    mobileIssues.push({
      issue: 'Tap targets too small',
      description: 'Interactive elements are too small or too close together',
      severity: 'high',
    });
  }
  
  return {
    metrics: mobileMetrics,
    issues: mobileIssues,
    pwaScore: runnerResult.lhr.categories.pwa ? runnerResult.lhr.categories.pwa.score * 100 : 0,
  };
}

// Run comprehensive mobile test
async function testMobilePage(url, chrome) {
  const options = {
    port: chrome.port,
    output: 'json',
    logLevel: 'error',
  };
  
  console.log(`Testing mobile performance: ${url}`);
  const runnerResult = await lighthouse(url, options, MOBILE_CONFIG);
  
  // Get mobile features
  const mobileFeatures = await testMobileFeatures(url, chrome);
  
  return {
    url,
    scores: {
      performance: runnerResult.lhr.categories.performance.score * 100,
      accessibility: runnerResult.lhr.categories.accessibility.score * 100,
      'best-practices': runnerResult.lhr.categories['best-practices'].score * 100,
      seo: runnerResult.lhr.categories.seo.score * 100,
      pwa: runnerResult.lhr.categories.pwa ? runnerResult.lhr.categories.pwa.score * 100 : 0,
    },
    metrics: {
      fcp: runnerResult.lhr.audits['first-contentful-paint'].numericValue,
      lcp: runnerResult.lhr.audits['largest-contentful-paint'].numericValue,
      tti: runnerResult.lhr.audits['interactive'].numericValue,
      si: runnerResult.lhr.audits['speed-index'].numericValue,
      tbt: runnerResult.lhr.audits['total-blocking-time'].numericValue,
      cls: runnerResult.lhr.audits['cumulative-layout-shift'].numericValue,
      fid: runnerResult.lhr.audits['max-potential-fid'] ? runnerResult.lhr.audits['max-potential-fid'].numericValue : 0,
    },
    mobileSpecific: mobileFeatures,
    networkRequests: runnerResult.lhr.audits['network-requests'].details?.items?.length || 0,
    totalByteWeight: runnerResult.lhr.audits['total-byte-weight'].numericValue || 0,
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
    report: runnerResult.lhr,
  };
}

// Analyze mobile-specific results
function analyzeMobileResults(results) {
  const analysis = {
    passed: true,
    failures: [],
    warnings: [],
    mobileIssues: [],
    summary: {},
  };
  
  results.forEach(result => {
    // Check score thresholds
    Object.entries(result.scores).forEach(([category, score]) => {
      if (MOBILE_THRESHOLDS[category] && score < MOBILE_THRESHOLDS[category]) {
        analysis.failures.push({
          page: result.url,
          category,
          score,
          threshold: MOBILE_THRESHOLDS[category],
        });
        analysis.passed = false;
      }
    });
    
    // Check metric thresholds
    Object.entries(result.metrics).forEach(([metric, value]) => {
      if (MOBILE_THRESHOLDS[metric]) {
        if (metric === 'cls' && value > MOBILE_THRESHOLDS[metric]) {
          analysis.warnings.push({
            page: result.url,
            metric,
            value,
            threshold: MOBILE_THRESHOLDS[metric],
          });
        } else if (metric !== 'cls' && value > MOBILE_THRESHOLDS[metric]) {
          analysis.warnings.push({
            page: result.url,
            metric,
            value,
            threshold: MOBILE_THRESHOLDS[metric],
          });
        }
      }
    });
    
    // Collect mobile-specific issues
    if (result.mobileSpecific && result.mobileSpecific.issues) {
      result.mobileSpecific.issues.forEach(issue => {
        analysis.mobileIssues.push({
          page: result.url,
          ...issue,
        });
      });
    }
    
    // Check data usage (important for mobile)
    const mbSize = result.totalByteWeight / (1024 * 1024);
    if (mbSize > 2) {
      analysis.warnings.push({
        page: result.url,
        issue: 'High data usage',
        value: `${mbSize.toFixed(2)}MB`,
        recommendation: 'Consider optimizing images and assets for mobile',
      });
    }
  });
  
  // Calculate summary statistics
  const avgScores = {};
  const avgMetrics = {};
  
  ['performance', 'accessibility', 'best-practices', 'seo', 'pwa'].forEach(category => {
    const scores = results.map(r => r.scores[category]).filter(s => s !== undefined);
    if (scores.length > 0) {
      avgScores[category] = scores.reduce((sum, s) => sum + s, 0) / scores.length;
    }
  });
  
  ['fcp', 'lcp', 'tti', 'si', 'tbt', 'cls'].forEach(metric => {
    avgMetrics[metric] = results.reduce((sum, r) => sum + r.metrics[metric], 0) / results.length;
  });
  
  // Calculate average data usage
  const avgDataUsage = results.reduce((sum, r) => sum + r.totalByteWeight, 0) / results.length / (1024 * 1024);
  
  analysis.summary = {
    averageScores: avgScores,
    averageMetrics: avgMetrics,
    averageDataUsage: avgDataUsage,
    totalPages: results.length,
    failedPages: analysis.failures.length,
    warningCount: analysis.warnings.length,
    mobileIssueCount: analysis.mobileIssues.length,
  };
  
  return analysis;
}

// Generate mobile-specific HTML report
async function generateMobileHTMLReport(results, analysis) {
  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mobile Performance Test Report</title>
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
    .scores { display: flex; gap: 20px; margin: 15px 0; flex-wrap: wrap; }
    .score { text-align: center; }
    .score-circle { width: 60px; height: 60px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; color: white; }
    .score-circle.good { background: #27ae60; }
    .score-circle.warning { background: #f39c12; }
    .score-circle.poor { background: #e74c3c; }
    .mobile-badge { background: #3498db; color: white; padding: 3px 8px; border-radius: 4px; font-size: 12px; margin-left: 10px; }
    .data-usage { background: #ecf0f1; padding: 10px; border-radius: 4px; margin: 10px 0; }
    .mobile-issues { background: #fff3cd; padding: 15px; border-radius: 4px; margin: 15px 0; }
    .table { width: 100%; border-collapse: collapse; margin: 15px 0; }
    .table th, .table td { padding: 10px; text-align: left; border-bottom: 1px solid #ddd; }
    .table th { background: #f8f9fa; font-weight: 600; }
    .warning { background: #fff3cd; color: #856404; padding: 10px; border-radius: 4px; margin: 10px 0; }
    .error { background: #f8d7da; color: #721c24; padding: 10px; border-radius: 4px; margin: 10px 0; }
    .network-info { display: flex; gap: 20px; margin: 10px 0; }
    .network-stat { background: #f8f9fa; padding: 8px 12px; border-radius: 4px; }
  </style>
</head>
<body>
  <div class="container">
    <h1>📱 Mobile Performance Test Report <span class="mobile-badge">3G Network</span></h1>
    <p>Generated: ${new Date().toLocaleString()}</p>
    <p>Device: Moto G4 emulation on 3G network</p>
    
    <div class="summary">
      <h2>Summary</h2>
      <p><span class="status ${analysis.passed ? 'passed' : 'failed'}">${analysis.passed ? 'PASSED' : 'FAILED'}</span></p>
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-value">${analysis.summary.averageScores.performance.toFixed(0)}</div>
          <div class="metric-label">Avg Performance Score</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${(analysis.summary.averageMetrics.lcp / 1000).toFixed(1)}s</div>
          <div class="metric-label">Avg LCP (3G)</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${(analysis.summary.averageMetrics.tti / 1000).toFixed(1)}s</div>
          <div class="metric-label">Avg TTI (3G)</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${analysis.summary.averageDataUsage.toFixed(1)}MB</div>
          <div class="metric-label">Avg Page Size</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${analysis.summary.averageScores.pwa ? analysis.summary.averageScores.pwa.toFixed(0) : 'N/A'}</div>
          <div class="metric-label">Avg PWA Score</div>
        </div>
      </div>
    </div>
    
    ${analysis.mobileIssues.length > 0 ? `
      <div class="mobile-issues">
        <h3>📱 Mobile-Specific Issues</h3>
        <ul>
          ${analysis.mobileIssues.map(issue => `
            <li><strong>${issue.page}</strong>: ${issue.issue} - ${issue.description} (${issue.severity})</li>
          `).join('')}
        </ul>
      </div>
    ` : ''}
    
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
          ${analysis.warnings.map(w => `
            <li>${w.page}: ${w.metric || w.issue} = ${w.value}${w.metric ? 'ms' : ''} ${w.recommendation ? `- ${w.recommendation}` : ''}</li>
          `).join('')}
        </ul>
      </div>
    ` : ''}
    
    <h2>Detailed Mobile Results</h2>
    ${results.map(result => `
      <div class="page-result">
        <h3>${result.url}</h3>
        
        <div class="network-info">
          <div class="network-stat">📊 ${result.networkRequests} requests</div>
          <div class="network-stat">📦 ${(result.totalByteWeight / (1024 * 1024)).toFixed(2)}MB transferred</div>
        </div>
        
        <div class="scores">
          ${Object.entries(result.scores).map(([category, score]) => `
            <div class="score">
              <div class="score-circle ${score >= 75 ? 'good' : score >= 50 ? 'warning' : 'poor'}">${Math.round(score)}</div>
              <div class="metric-label">${category}</div>
            </div>
          `).join('')}
        </div>
        
        <h4>Mobile Performance Metrics (3G)</h4>
        <table class="table">
          <tr>
            <th>Metric</th>
            <th>Value</th>
            <th>Status</th>
          </tr>
          <tr>
            <td>First Contentful Paint (FCP)</td>
            <td>${(result.metrics.fcp / 1000).toFixed(1)}s</td>
            <td>${result.metrics.fcp <= MOBILE_THRESHOLDS.fcp ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Largest Contentful Paint (LCP)</td>
            <td>${(result.metrics.lcp / 1000).toFixed(1)}s</td>
            <td>${result.metrics.lcp <= MOBILE_THRESHOLDS.lcp ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Time to Interactive (TTI)</td>
            <td>${(result.metrics.tti / 1000).toFixed(1)}s</td>
            <td>${result.metrics.tti <= MOBILE_THRESHOLDS.tti ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Total Blocking Time (TBT)</td>
            <td>${result.metrics.tbt.toFixed(0)}ms</td>
            <td>${result.metrics.tbt <= MOBILE_THRESHOLDS.tbt ? '✅' : '⚠️'}</td>
          </tr>
          <tr>
            <td>Cumulative Layout Shift (CLS)</td>
            <td>${result.metrics.cls.toFixed(3)}</td>
            <td>${result.metrics.cls <= MOBILE_THRESHOLDS.cls ? '✅' : '❌'}</td>
          </tr>
          <tr>
            <td>Max Potential FID</td>
            <td>${result.metrics.fid.toFixed(0)}ms</td>
            <td>${result.metrics.fid <= MOBILE_THRESHOLDS.fid ? '✅' : '⚠️'}</td>
          </tr>
        </table>
        
        <h4>Mobile Usability</h4>
        <table class="table">
          <tr>
            <th>Check</th>
            <th>Score</th>
          </tr>
          <tr>
            <td>Viewport Configuration</td>
            <td>${result.mobileSpecific.metrics.viewport === 1 ? '✅ Properly configured' : '❌ Issues found'}</td>
          </tr>
          <tr>
            <td>Font Size</td>
            <td>${result.mobileSpecific.metrics.fontSize === 1 ? '✅ Readable' : '⚠️ Too small'}</td>
          </tr>
          <tr>
            <td>Tap Targets</td>
            <td>${result.mobileSpecific.metrics.tapTargets === 1 ? '✅ Appropriately sized' : '❌ Too small'}</td>
          </tr>
          <tr>
            <td>Content Width</td>
            <td>${result.mobileSpecific.metrics.contentWidth === 1 ? '✅ Fits viewport' : '❌ Requires horizontal scroll'}</td>
          </tr>
        </table>
        
        ${result.opportunities.length > 0 ? `
          <h4>Mobile Optimization Opportunities</h4>
          ${result.opportunities.map(opp => `
            <div style="padding: 10px; background: #f8f9fa; margin: 5px 0; border-left: 3px solid #3498db;">
              <strong>${opp.title}</strong> - Potential savings: ${(opp.savings / 1000).toFixed(1)}s
              <br><small>${opp.description}</small>
            </div>
          `).join('')}
        ` : ''}
      </div>
    `).join('')}
  </div>
</body>
</html>
  `;
  
  const reportPath = path.join(OUTPUT_DIR, `mobile-performance-${Date.now()}.html`);
  await fs.writeFile(reportPath, html);
  console.log(`Mobile HTML report saved to: ${reportPath}`);
  
  return reportPath;
}

// Main execution
async function main() {
  console.log('Starting Mobile Performance Tests (3G Network)...');
  console.log(`Testing URL: ${BASE_URL}`);
  console.log('Device: Moto G4 emulation');
  console.log('Network: 3G (1.6 Mbps)');
  console.log('=' .repeat(50));
  
  let chrome;
  const results = [];
  
  try {
    // Ensure output directory exists
    await fs.mkdir(OUTPUT_DIR, { recursive: true });
    
    // Launch Chrome
    chrome = await launchChrome();
    console.log('Chrome launched with mobile emulation');
    
    // Test each page
    for (const page of MOBILE_PAGES) {
      const url = `${BASE_URL}${page.path}`;
      
      try {
        const result = await testMobilePage(url, chrome);
        results.push(result);
        
        const icon = result.scores.performance >= 75 ? '✓' : '⚠';
        console.log(`${icon} ${page.name}: Performance=${result.scores.performance.toFixed(0)}, LCP=${(result.metrics.lcp/1000).toFixed(1)}s, Size=${(result.totalByteWeight/(1024*1024)).toFixed(2)}MB`);
        
        if (page.critical && result.scores.performance < 50) {
          console.warn(`  ⚠️  Critical page performing poorly on mobile!`);
        }
      } catch (error) {
        console.error(`✗ Failed to test ${page.name}: ${error.message}`);
      }
      
      // Longer delay between tests for mobile
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    
    console.log('=' .repeat(50));
    
    // Analyze results
    const analysis = analyzeMobileResults(results);
    
    // Generate reports
    const htmlReport = await generateMobileHTMLReport(results, analysis);
    
    // Save JSON report
    const jsonReport = {
      timestamp: new Date().toISOString(),
      environment: 'mobile',
      device: 'Moto G4',
      network: '3G',
      baseUrl: BASE_URL,
      results,
      analysis,
    };
    
    const jsonPath = path.join(OUTPUT_DIR, `mobile-performance-${Date.now()}.json`);
    await fs.writeFile(jsonPath, JSON.stringify(jsonReport, null, 2));
    console.log(`JSON report saved to: ${jsonPath}`);
    
    // Print summary
    console.log('\nMobile Test Summary:');
    console.log(`Status: ${analysis.passed ? 'PASSED ✅' : 'FAILED ❌'}`);
    console.log(`Average Performance Score: ${analysis.summary.averageScores.performance.toFixed(0)}`);
    console.log(`Average PWA Score: ${analysis.summary.averageScores.pwa ? analysis.summary.averageScores.pwa.toFixed(0) : 'N/A'}`);
    console.log(`Average LCP (3G): ${(analysis.summary.averageMetrics.lcp / 1000).toFixed(1)}s`);
    console.log(`Average TTI (3G): ${(analysis.summary.averageMetrics.tti / 1000).toFixed(1)}s`);
    console.log(`Average Page Size: ${analysis.summary.averageDataUsage.toFixed(2)}MB`);
    console.log(`Mobile Issues: ${analysis.mobileIssues.length}`);
    console.log(`Failed Checks: ${analysis.failures.length}`);
    console.log(`Warnings: ${analysis.warnings.length}`);
    
    // Mobile-specific recommendations
    if (analysis.summary.averageDataUsage > 2) {
      console.log('\n📱 Mobile Recommendations:');
      console.log('- Consider implementing lazy loading for images');
      console.log('- Optimize images with next-gen formats (WebP, AVIF)');
      console.log('- Enable text compression (gzip/brotli)');
    }
    
    if (analysis.summary.averageMetrics.tti > 5000) {
      console.log('- Reduce JavaScript bundle size');
      console.log('- Implement code splitting');
      console.log('- Consider server-side rendering for critical content');
    }
    
    process.exit(analysis.passed ? 0 : 1);
    
  } catch (error) {
    console.error('Mobile test failed:', error);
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

module.exports = { testMobilePage, analyzeMobileResults, MOBILE_CONFIG, MOBILE_THRESHOLDS };