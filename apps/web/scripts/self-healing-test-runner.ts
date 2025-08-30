#!/usr/bin/env node

import { execSync, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import AutoFixSystem from './auto-fix-system';

interface TestRun {
  timestamp: string;
  duration: number;
  passed: number;
  failed: number;
  errors: string[];
  fixes_applied: number;
  status: 'passed' | 'failed' | 'fixed_and_passed' | 'failed_after_fixes';
}

class SelfHealingTestRunner {
  private projectRoot: string;
  private autoFixer: AutoFixSystem;
  private testHistory: TestRun[] = [];
  private maxFixAttempts = 3;
  private isRunning = false;
  private watchMode = false;

  constructor() {
    this.projectRoot = path.resolve(process.cwd());
    this.autoFixer = new AutoFixSystem();
    this.loadTestHistory();
  }

  // Main test runner with auto-fixing
  async runTests(options: {
    watch?: boolean;
    maxRetries?: number;
    fixAttempts?: number;
    specific?: string;
  } = {}): Promise<TestRun> {
    this.watchMode = options.watch || false;
    this.maxFixAttempts = options.fixAttempts || 3;

    console.log('🧪 Starting self-healing test runner...');
    console.log(`📍 Project: ${this.projectRoot}`);
    console.log(`🔧 Max fix attempts: ${this.maxFixAttempts}`);
    console.log(`👀 Watch mode: ${this.watchMode ? 'enabled' : 'disabled'}`);

    if (this.watchMode) {
      return this.runWatchMode();
    } else {
      return this.runSingleTest(options.specific);
    }
  }

  // Run tests in watch mode with continuous healing
  private async runWatchMode(): Promise<TestRun> {
    console.log('🔄 Starting watch mode...');
    this.isRunning = true;

    // Watch for file changes
    const chokidar = require('chokidar');
    const watcher = chokidar.watch([
      'app/**/*.{ts,tsx,js,jsx}',
      'components/**/*.{ts,tsx,js,jsx}',
      '__tests__/**/*.{ts,tsx,js,jsx}',
      'lib/**/*.{ts,tsx,js,jsx}'
    ], {
      ignored: /node_modules/,
      persistent: true,
      ignoreInitial: false
    });

    let testTimeout: NodeJS.Timeout;

    watcher.on('change', (filePath: string) => {
      console.log(`📝 File changed: ${filePath}`);
      
      // Debounce test runs
      clearTimeout(testTimeout);
      testTimeout = setTimeout(async () => {
        console.log('🔄 Running tests due to file change...');
        await this.runSingleTest();
      }, 1000);
    });

    // Run initial test
    const initialResult = await this.runSingleTest();

    // Keep the process alive in watch mode
    process.on('SIGINT', () => {
      console.log('\n👋 Stopping watch mode...');
      watcher.close();
      this.isRunning = false;
      process.exit(0);
    });

    return initialResult;
  }

  // Run a single test cycle with healing
  private async runSingleTest(specificTest?: string): Promise<TestRun> {
    const startTime = Date.now();
    let fixAttempts = 0;
    let lastResult: TestRun = {
      timestamp: new Date().toISOString(),
      duration: 0,
      passed: 0,
      failed: 0,
      errors: [],
      fixes_applied: 0,
      status: 'failed'
    };

    while (fixAttempts < this.maxFixAttempts) {
      console.log(`\n🧪 Test attempt ${fixAttempts + 1}/${this.maxFixAttempts}`);

      try {
        // Ensure services are running
        await this.ensureServicesRunning();

        // Run Playwright tests
        const testResult = await this.executePlaywrightTests(specificTest);
        
        lastResult = {
          timestamp: new Date().toISOString(),
          duration: Date.now() - startTime,
          passed: testResult.passed,
          failed: testResult.failed,
          errors: testResult.errors,
          fixes_applied: fixAttempts,
          status: testResult.passed > 0 && testResult.failed === 0 
            ? (fixAttempts > 0 ? 'fixed_and_passed' : 'passed')
            : 'failed'
        };

        // If tests pass, we're done
        if (testResult.failed === 0) {
          console.log('✅ All tests passed!');
          break;
        }

        // If tests failed, try to auto-fix
        if (fixAttempts < this.maxFixAttempts - 1) {
          console.log(`\n🔧 ${testResult.failed} tests failed. Attempting auto-fix...`);
          
          const errorOutput = testResult.errors.join('\n');
          await this.autoFixer.runAutoFixes(errorOutput);
          
          // Wait a bit for fixes to take effect
          await this.sleep(2000);
          
          // Rebuild if needed
          await this.rebuildIfNeeded();
        }

      } catch (error) {
        console.error('❌ Test execution failed:', error);
        lastResult.errors.push(error.message);
      }

      fixAttempts++;
    }

    // Update final status
    if (lastResult.failed > 0) {
      lastResult.status = fixAttempts > 1 ? 'failed_after_fixes' : 'failed';
    }

    // Save test history
    this.testHistory.push(lastResult);
    this.saveTestHistory();

    // Generate report
    this.generateReport(lastResult);

    return lastResult;
  }

  // Execute Playwright tests
  private async executePlaywrightTests(specificTest?: string): Promise<{
    passed: number;
    failed: number;
    errors: string[];
  }> {
    try {
      const testCommand = specificTest 
        ? `npx playwright test ${specificTest}`
        : 'npx playwright test __tests__/e2e/comprehensive.e2e.ts';

      console.log(`🚀 Running: ${testCommand}`);

      const output = execSync(testCommand, {
        cwd: this.projectRoot,
        encoding: 'utf-8',
        stdio: 'pipe'
      });

      // Parse Playwright output
      const passedMatch = output.match(/(\d+) passed/);
      const failedMatch = output.match(/(\d+) failed/);
      
      const passed = passedMatch ? parseInt(passedMatch[1]) : 0;
      const failed = failedMatch ? parseInt(failedMatch[1]) : 0;

      return {
        passed,
        failed,
        errors: failed > 0 ? [output] : []
      };

    } catch (error) {
      // Playwright failed to run or tests failed
      const output = error.stdout || error.message;
      
      // Try to parse results even from error output
      const passedMatch = output.match(/(\d+) passed/);
      const failedMatch = output.match(/(\d+) failed/);
      
      const passed = passedMatch ? parseInt(passedMatch[1]) : 0;
      const failed = failedMatch ? parseInt(failedMatch[1]) : (passedMatch ? 0 : 1);

      return {
        passed,
        failed,
        errors: [output]
      };
    }
  }

  // Ensure required services are running
  private async ensureServicesRunning(): Promise<void> {
    console.log('🔍 Checking required services...');

    const services = [
      { name: 'Frontend', url: 'http://localhost:3000', port: 3000 },
      { name: 'API', url: 'http://localhost:3001', port: 3333 }
    ];

    for (const service of services) {
      try {
        const response = await fetch(service.url);
        if (!response.ok) {
          throw new Error(`Service returned ${response.status}`);
        }
        console.log(`✅ ${service.name} is running`);
      } catch (error) {
        console.log(`❌ ${service.name} is not responding, attempting to start...`);
        await this.startService(service.name.toLowerCase(), service.port);
      }
    }
  }

  // Start a specific service
  private async startService(serviceName: string, port: number): Promise<void> {
    try {
      if (serviceName === 'frontend') {
        console.log('🚀 Starting frontend service...');
        const child = spawn('npm', ['run', 'dev'], {
          cwd: this.projectRoot,
          stdio: 'pipe',
          detached: true
        });
        
        child.unref(); // Allow process to continue without waiting
        
        // Wait for service to be ready
        await this.waitForService(`http://localhost:${port}`, 30000);
        
      } else if (serviceName === 'api') {
        console.log('🚀 Starting API service...');
        const child = spawn('npm', ['run', 'dev'], {
          cwd: path.join(this.projectRoot, '../api'),
          stdio: 'pipe',
          detached: true
        });
        
        child.unref();
        await this.waitForService(`http://localhost:${port}`, 30000);
      }
    } catch (error) {
      console.error(`❌ Failed to start ${serviceName}:`, error);
    }
  }

  // Wait for a service to become available
  private async waitForService(url: string, timeout: number): Promise<void> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      try {
        const response = await fetch(url);
        if (response.ok) {
          return;
        }
      } catch (error) {
        // Service not ready yet
      }
      
      await this.sleep(1000);
    }
    
    throw new Error(`Service at ${url} did not become available within ${timeout}ms`);
  }

  // Rebuild project if needed
  private async rebuildIfNeeded(): Promise<void> {
    try {
      console.log('🔨 Checking if rebuild is needed...');
      
      // Check for TypeScript errors
      const tscOutput = execSync('npx tsc --noEmit', {
        cwd: this.projectRoot,
        encoding: 'utf-8',
        stdio: 'pipe'
      });
      
      console.log('✅ TypeScript compilation successful');
      
    } catch (error) {
      console.log('⚠️ TypeScript errors found, but continuing...');
    }
  }

  // Generate test report
  private generateReport(result: TestRun): void {
    console.log('\n📊 Test Run Summary:');
    console.log('='.repeat(50));
    console.log(`🕒 Duration: ${result.duration}ms`);
    console.log(`✅ Passed: ${result.passed}`);
    console.log(`❌ Failed: ${result.failed}`);
    console.log(`🔧 Fixes Applied: ${result.fixes_applied}`);
    console.log(`📈 Status: ${result.status.toUpperCase()}`);
    
    if (result.errors.length > 0) {
      console.log('\n🚨 Errors:');
      result.errors.forEach(error => {
        console.log(error.substring(0, 200) + '...');
      });
    }

    // Generate HTML report
    this.generateHtmlReport(result);
  }

  // Generate HTML test report
  private generateHtmlReport(result: TestRun): void {
    const reportHtml = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Self-Healing Test Report</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        .header { text-align: center; margin-bottom: 30px; }
        .status { padding: 10px 20px; border-radius: 20px; color: white; display: inline-block; }
        .passed { background: #22c55e; }
        .failed { background: #ef4444; }
        .fixed_and_passed { background: #f59e0b; }
        .failed_after_fixes { background: #dc2626; }
        .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin: 20px 0; }
        .stat { text-align: center; padding: 20px; background: #f8fafc; border-radius: 8px; }
        .stat-number { font-size: 2em; font-weight: bold; color: #1f2937; }
        .stat-label { color: #6b7280; margin-top: 5px; }
        .history { margin-top: 30px; }
        .history-item { padding: 10px; border-left: 4px solid #e5e7eb; margin-bottom: 10px; background: #f9fafb; }
        .error-log { background: #fef2f2; padding: 15px; border-radius: 6px; margin-top: 20px; max-height: 300px; overflow-y: auto; }
        pre { white-space: pre-wrap; font-size: 12px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🧪 Self-Healing Test Report</h1>
            <span class="status ${result.status}">${result.status.replace('_', ' ').toUpperCase()}</span>
            <p>Generated: ${result.timestamp}</p>
        </div>

        <div class="stats">
            <div class="stat">
                <div class="stat-number">${result.passed}</div>
                <div class="stat-label">Tests Passed</div>
            </div>
            <div class="stat">
                <div class="stat-number">${result.failed}</div>
                <div class="stat-label">Tests Failed</div>
            </div>
            <div class="stat">
                <div class="stat-number">${result.fixes_applied}</div>
                <div class="stat-label">Auto-Fixes Applied</div>
            </div>
            <div class="stat">
                <div class="stat-number">${result.duration}ms</div>
                <div class="stat-label">Duration</div>
            </div>
        </div>

        ${result.errors.length > 0 ? `
        <div class="error-log">
            <h3>🚨 Error Details</h3>
            <pre>${result.errors.join('\n\n---\n\n')}</pre>
        </div>
        ` : ''}

        <div class="history">
            <h3>📈 Recent Test History</h3>
            ${this.testHistory.slice(-10).reverse().map(run => `
            <div class="history-item">
                <strong>${run.timestamp}</strong> - 
                <span class="status ${run.status}" style="padding: 2px 8px; font-size: 12px;">
                    ${run.status.replace('_', ' ')}
                </span>
                - ${run.passed} passed, ${run.failed} failed, ${run.fixes_applied} fixes
            </div>
            `).join('')}
        </div>
    </div>
</body>
</html>`;

    const reportPath = path.join(this.projectRoot, 'test-report.html');
    fs.writeFileSync(reportPath, reportHtml);
    console.log(`📄 HTML report saved to: ${reportPath}`);
  }

  // Load test history from disk
  private loadTestHistory(): void {
    const historyPath = path.join(this.projectRoot, 'test-history.json');
    if (fs.existsSync(historyPath)) {
      try {
        this.testHistory = JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
      } catch (error) {
        console.log('⚠️ Could not load test history, starting fresh');
        this.testHistory = [];
      }
    }
  }

  // Save test history to disk
  private saveTestHistory(): void {
    const historyPath = path.join(this.projectRoot, 'test-history.json');
    // Keep only last 100 runs
    const limitedHistory = this.testHistory.slice(-100);
    fs.writeFileSync(historyPath, JSON.stringify(limitedHistory, null, 2));
  }

  // Utility function for delays
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // CLI interface
  static async main(): Promise<void> {
    const args = process.argv.slice(2);
    const runner = new SelfHealingTestRunner();

    const options: any = {
      watch: args.includes('--watch'),
      maxRetries: parseInt(args.find(arg => arg.startsWith('--retries='))?.split('=')[1] || '3'),
      fixAttempts: parseInt(args.find(arg => arg.startsWith('--fixes='))?.split('=')[1] || '3'),
      specific: args.find(arg => arg.startsWith('--test='))?.split('=')[1]
    };

    if (args.includes('--help')) {
      console.log(`
🧪 Self-Healing Test Runner

Usage: npm run test:self-healing [options]

Options:
  --watch          Run in watch mode (continuous testing)
  --retries=N      Maximum test retries (default: 3)
  --fixes=N        Maximum fix attempts (default: 3)
  --test=FILE      Run specific test file
  --help           Show this help

Examples:
  npm run test:self-healing --watch
  npm run test:self-healing --test=comprehensive.e2e.ts --fixes=5
      `);
      return;
    }

    try {
      const result = await runner.runTests(options);
      process.exit(result.failed === 0 ? 0 : 1);
    } catch (error) {
      console.error('💥 Test runner crashed:', error);
      process.exit(1);
    }
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  SelfHealingTestRunner.main();
}

export default SelfHealingTestRunner;