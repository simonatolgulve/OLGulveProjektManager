#!/usr/bin/env node
/**
 * Comprehensive Test Runner Script
 * Runs all test suites with proper reporting and CI/CD integration
 */

const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

class TestRunner {
  constructor() {
    this.testResults = {
      unit: { passed: 0, failed: 0, duration: 0 },
      integration: { passed: 0, failed: 0, duration: 0 },
      e2e: { passed: 0, failed: 0, duration: 0 },
      performance: { passed: 0, failed: 0, duration: 0 },
      security: { passed: 0, failed: 0, duration: 0 },
      accessibility: { passed: 0, failed: 0, duration: 0 }
    };
    
    this.coverageThresholds = {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80
    };
    
    this.isCI = process.env.CI === 'true';
    this.verbose = process.argv.includes('--verbose') || process.env.VERBOSE === 'true';
    this.suite = this.getSuiteFromArgs();
  }

  getSuiteFromArgs() {
    const suiteArg = process.argv.find(arg => arg.startsWith('--suite='));
    return suiteArg ? suiteArg.split('=')[1] : 'all';
  }

  log(message, level = 'info') {
    const timestamp = new Date().toISOString();
    const prefix = level === 'error' ? '❌' : level === 'warn' ? '⚠️' : level === 'success' ? '✅' : 'ℹ️';
    console.log(`${prefix} [${timestamp}] ${message}`);
  }

  async runCommand(command, options = {}) {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      
      if (this.verbose) {
        this.log(`Running: ${command}`);
      }
      
      const child = spawn('npm', ['run', command], {
        stdio: this.verbose ? 'inherit' : 'pipe',
        shell: true,
        ...options
      });
      
      let output = '';
      let errorOutput = '';
      
      if (child.stdout) {
        child.stdout.on('data', (data) => {
          output += data.toString();
        });
      }
      
      if (child.stderr) {
        child.stderr.on('data', (data) => {
          errorOutput += data.toString();
        });
      }
      
      child.on('close', (code) => {
        const duration = Date.now() - startTime;
        
        if (code === 0) {
          resolve({ output, duration, exitCode: code });
        } else {
          reject({ 
            error: errorOutput || output, 
            duration, 
            exitCode: code 
          });
        }
      });
    });
  }

  parseJestResults(output) {
    const results = { passed: 0, failed: 0, duration: 0 };
    
    // Parse Jest output for test results
    const testSummaryMatch = output.match(/Tests:\s+(\d+)\s+failed,\s+(\d+)\s+passed/);
    if (testSummaryMatch) {
      results.failed = parseInt(testSummaryMatch[1]);
      results.passed = parseInt(testSummaryMatch[2]);
    } else {
      const passedMatch = output.match(/(\d+)\s+passed/);
      if (passedMatch) {
        results.passed = parseInt(passedMatch[1]);
      }
    }
    
    const timeMatch = output.match(/Time:\s+(\d+\.?\d*)\s*s/);
    if (timeMatch) {
      results.duration = parseFloat(timeMatch[1]) * 1000;
    }
    
    return results;
  }

  parsePlaywrightResults(output) {
    const results = { passed: 0, failed: 0, duration: 0 };
    
    // Parse Playwright output
    const passedMatch = output.match(/(\d+)\s+passed/);
    const failedMatch = output.match(/(\d+)\s+failed/);
    
    if (passedMatch) results.passed = parseInt(passedMatch[1]);
    if (failedMatch) results.failed = parseInt(failedMatch[1]);
    
    return results;
  }

  async runUnitTests() {
    this.log('Running unit tests...');
    
    try {
      const result = await this.runCommand('test:unit', {
        env: { ...process.env, NODE_ENV: 'test' }
      });
      
      this.testResults.unit = this.parseJestResults(result.output);
      this.testResults.unit.duration = result.duration;
      
      this.log(`Unit tests completed: ${this.testResults.unit.passed} passed, ${this.testResults.unit.failed} failed`, 'success');
      return true;
    } catch (error) {
      this.testResults.unit = this.parseJestResults(error.error);
      this.testResults.unit.duration = error.duration;
      
      this.log(`Unit tests failed: ${error.error}`, 'error');
      return false;
    }
  }

  async runIntegrationTests() {
    this.log('Running integration tests...');
    
    try {
      const result = await this.runCommand('test:integration', {
        env: { ...process.env, NODE_ENV: 'test' }
      });
      
      this.testResults.integration = this.parseJestResults(result.output);
      this.testResults.integration.duration = result.duration;
      
      this.log(`Integration tests completed: ${this.testResults.integration.passed} passed, ${this.testResults.integration.failed} failed`, 'success');
      return true;
    } catch (error) {
      this.testResults.integration = this.parseJestResults(error.error);
      this.testResults.integration.duration = error.duration;
      
      this.log(`Integration tests failed: ${error.error}`, 'error');
      return false;
    }
  }

  async runE2ETests() {
    this.log('Running E2E tests...');
    
    try {
      const result = await this.runCommand('test:e2e', {
        env: { ...process.env, CI: this.isCI }
      });
      
      this.testResults.e2e = this.parsePlaywrightResults(result.output);
      this.testResults.e2e.duration = result.duration;
      
      this.log(`E2E tests completed: ${this.testResults.e2e.passed} passed, ${this.testResults.e2e.failed} failed`, 'success');
      return true;
    } catch (error) {
      this.testResults.e2e = this.parsePlaywrightResults(error.error);
      this.testResults.e2e.duration = error.duration;
      
      this.log(`E2E tests failed: ${error.error}`, 'error');
      return false;
    }
  }

  async runPerformanceTests() {
    this.log('Running performance tests...');
    
    try {
      const result = await this.runCommand('test:performance');
      
      this.testResults.performance = this.parsePlaywrightResults(result.output);
      this.testResults.performance.duration = result.duration;
      
      this.log(`Performance tests completed: ${this.testResults.performance.passed} passed, ${this.testResults.performance.failed} failed`, 'success');
      return true;
    } catch (error) {
      this.testResults.performance = this.parsePlaywrightResults(error.error);
      this.testResults.performance.duration = error.duration;
      
      this.log(`Performance tests failed: ${error.error}`, 'error');
      return false;
    }
  }

  async runSecurityTests() {
    this.log('Running security tests...');
    
    try {
      const result = await this.runCommand('test:security');
      
      this.testResults.security = this.parsePlaywrightResults(result.output);
      this.testResults.security.duration = result.duration;
      
      this.log(`Security tests completed: ${this.testResults.security.passed} passed, ${this.testResults.security.failed} failed`, 'success');
      return true;
    } catch (error) {
      this.testResults.security = this.parsePlaywrightResults(error.error);
      this.testResults.security.duration = error.duration;
      
      this.log(`Security tests failed: ${error.error}`, 'error');
      return false;
    }
  }

  async runAccessibilityTests() {
    this.log('Running accessibility tests...');
    
    try {
      const result = await this.runCommand('test:accessibility');
      
      this.testResults.accessibility = this.parsePlaywrightResults(result.output);
      this.testResults.accessibility.duration = result.duration;
      
      this.log(`Accessibility tests completed: ${this.testResults.accessibility.passed} passed, ${this.testResults.accessibility.failed} failed`, 'success');
      return true;
    } catch (error) {
      this.testResults.accessibility = this.parsePlaywrightResults(error.error);
      this.testResults.accessibility.duration = error.duration;
      
      this.log(`Accessibility tests failed: ${error.error}`, 'error');
      return false;
    }
  }

  async checkCoverage() {
    this.log('Checking test coverage...');
    
    try {
      const result = await this.runCommand('test:coverage');
      
      // Parse coverage from Jest output
      const coverageMatch = result.output.match(/All files\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)/);
      
      if (coverageMatch) {
        const coverage = {
          statements: parseFloat(coverageMatch[1]),
          branches: parseFloat(coverageMatch[2]),
          functions: parseFloat(coverageMatch[3]),
          lines: parseFloat(coverageMatch[4])
        };
        
        const failedThresholds = [];
        
        Object.keys(this.coverageThresholds).forEach(key => {
          if (coverage[key] < this.coverageThresholds[key]) {
            failedThresholds.push(`${key}: ${coverage[key]}% (required: ${this.coverageThresholds[key]}%)`);
          }
        });
        
        if (failedThresholds.length > 0) {
          this.log(`Coverage thresholds not met: ${failedThresholds.join(', ')}`, 'error');
          return false;
        }
        
        this.log(`Coverage thresholds met: ${JSON.stringify(coverage)}`, 'success');
        return true;
      }
      
      return true;
    } catch (error) {
      this.log(`Coverage check failed: ${error.error}`, 'error');
      return false;
    }
  }

  async generateReports() {
    this.log('Generating test reports...');
    
    const report = {
      timestamp: new Date().toISOString(),
      summary: {
        totalPassed: Object.values(this.testResults).reduce((sum, result) => sum + result.passed, 0),
        totalFailed: Object.values(this.testResults).reduce((sum, result) => sum + result.failed, 0),
        totalDuration: Object.values(this.testResults).reduce((sum, result) => sum + result.duration, 0)
      },
      details: this.testResults,
      environment: {
        node: process.version,
        platform: process.platform,
        ci: this.isCI
      }
    };
    
    // Write JSON report
    const reportPath = path.join(__dirname, '../test-results/test-report.json');
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    
    // Write HTML report
    const htmlReport = this.generateHTMLReport(report);
    fs.writeFileSync(path.join(__dirname, '../test-results/test-report.html'), htmlReport);
    
    // Write CI-friendly output
    if (this.isCI) {
      this.generateCIOutput(report);
    }
    
    this.log(`Reports generated in test-results/`, 'success');
  }

  generateHTMLReport(report) {
    return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Test Report - OL Gulve</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .summary { background: #f5f5f5; padding: 20px; border-radius: 8px; margin-bottom: 20px; }
        .test-suite { margin: 20px 0; padding: 15px; border: 1px solid #ddd; border-radius: 5px; }
        .passed { color: #28a745; }
        .failed { color: #dc3545; }
        .duration { color: #6c757d; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 8px; text-align: left; border-bottom: 1px solid #ddd; }
        th { background-color: #f8f9fa; }
      </style>
    </head>
    <body>
      <h1>Test Report</h1>
      <div class="summary">
        <h2>Summary</h2>
        <p><strong>Total Tests:</strong> ${report.summary.totalPassed + report.summary.totalFailed}</p>
        <p><strong>Passed:</strong> <span class="passed">${report.summary.totalPassed}</span></p>
        <p><strong>Failed:</strong> <span class="failed">${report.summary.totalFailed}</span></p>
        <p><strong>Duration:</strong> <span class="duration">${(report.summary.totalDuration / 1000).toFixed(2)}s</span></p>
        <p><strong>Generated:</strong> ${report.timestamp}</p>
      </div>
      
      <h2>Test Suites</h2>
      <table>
        <thead>
          <tr>
            <th>Suite</th>
            <th>Passed</th>
            <th>Failed</th>
            <th>Duration</th>
          </tr>
        </thead>
        <tbody>
          ${Object.entries(report.details).map(([suite, results]) => `
            <tr>
              <td>${suite}</td>
              <td class="passed">${results.passed}</td>
              <td class="failed">${results.failed}</td>
              <td class="duration">${(results.duration / 1000).toFixed(2)}s</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </body>
    </html>
    `;
  }

  generateCIOutput(report) {
    // GitHub Actions compatible output
    if (process.env.GITHUB_ACTIONS) {
      console.log(`::set-output name=total-tests::${report.summary.totalPassed + report.summary.totalFailed}`);
      console.log(`::set-output name=passed-tests::${report.summary.totalPassed}`);
      console.log(`::set-output name=failed-tests::${report.summary.totalFailed}`);
      console.log(`::set-output name=duration::${report.summary.totalDuration}`);
      
      if (report.summary.totalFailed > 0) {
        console.log(`::error::${report.summary.totalFailed} tests failed`);
      }
    }
    
    // Generic CI output
    console.log('\n=== CI SUMMARY ===');
    console.log(`TOTAL_TESTS=${report.summary.totalPassed + report.summary.totalFailed}`);
    console.log(`PASSED_TESTS=${report.summary.totalPassed}`);
    console.log(`FAILED_TESTS=${report.summary.totalFailed}`);
    console.log(`DURATION_MS=${report.summary.totalDuration}`);
    console.log(`SUCCESS=${report.summary.totalFailed === 0 ? 'true' : 'false'}`);
  }

  async run() {
    this.log('Starting comprehensive test suite...');
    
    const startTime = Date.now();
    let allPassed = true;
    
    try {
      // Run test suites based on --suite parameter
      if (this.suite === 'all' || this.suite === 'unit') {
        const unitPassed = await this.runUnitTests();
        allPassed = allPassed && unitPassed;
      }
      
      if (this.suite === 'all' || this.suite === 'integration') {
        const integrationPassed = await this.runIntegrationTests();
        allPassed = allPassed && integrationPassed;
      }
      
      if (this.suite === 'all' || this.suite === 'e2e') {
        const e2ePassed = await this.runE2ETests();
        allPassed = allPassed && e2ePassed;
      }
      
      if (this.suite === 'all' || this.suite === 'performance') {
        const perfPassed = await this.runPerformanceTests();
        allPassed = allPassed && perfPassed;
      }
      
      if (this.suite === 'all' || this.suite === 'security') {
        const securityPassed = await this.runSecurityTests();
        allPassed = allPassed && securityPassed;
      }
      
      if (this.suite === 'all' || this.suite === 'accessibility') {
        const a11yPassed = await this.runAccessibilityTests();
        allPassed = allPassed && a11yPassed;
      }
      
      // Check coverage for unit and integration tests
      if (this.suite === 'all' || this.suite === 'coverage') {
        const coveragePassed = await this.checkCoverage();
        allPassed = allPassed && coveragePassed;
      }
      
      // Generate reports
      await this.generateReports();
      
      const totalTime = Date.now() - startTime;
      
      if (allPassed) {
        this.log(`All tests passed! ✨ (${(totalTime / 1000).toFixed(2)}s)`, 'success');
        process.exit(0);
      } else {
        this.log(`Some tests failed! ❌ (${(totalTime / 1000).toFixed(2)}s)`, 'error');
        process.exit(1);
      }
      
    } catch (error) {
      this.log(`Test runner failed: ${error.message}`, 'error');
      process.exit(1);
    }
  }
}

// Run the test suite
if (require.main === module) {
  const runner = new TestRunner();
  runner.run().catch(error => {
    console.error('Test runner crashed:', error);
    process.exit(1);
  });
}

module.exports = TestRunner;