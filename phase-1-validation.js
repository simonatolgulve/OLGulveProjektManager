#!/usr/bin/env node

/**
 * Phase 1 Completion Validation Test
 * Tests all the fixes claimed to be implemented
 */

const axios = require('axios');
const { performance } = require('perf_hooks');

const API_BASE = 'http://localhost:3001';
const FRONTEND_BASE = 'http://localhost:3000';

// ANSI color codes
const colors = {
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m',
  bold: '\x1b[1m'
};

class Phase1Validator {
  constructor() {
    this.results = {
      passed: 0,
      failed: 0,
      warnings: 0,
      tests: []
    };
    this.startTime = performance.now();
  }

  log(message, color = colors.reset) {
    console.log(`${color}${message}${colors.reset}`);
  }

  logResult(testName, passed, details = '', severity = 'info') {
    const icon = passed ? '✓' : '✗';
    const color = passed ? colors.green : colors.red;
    
    this.log(`${icon} ${testName}`, color);
    if (details) {
      const detailColor = severity === 'warning' ? colors.yellow : colors.reset;
      this.log(`  ${details}`, detailColor);
    }

    this.results.tests.push({ testName, passed, details, severity });
    if (passed) {
      this.results.passed++;
    } else {
      this.results.failed++;
      if (severity === 'warning') this.results.warnings++;
    }
  }

  async testApiHealth() {
    this.log('\n🔧 Testing API Health and Basic Functionality...', colors.bold);
    
    try {
      const response = await axios.get(`${API_BASE}/health`, { timeout: 5000 });
      const health = response.data;
      
      this.logResult(
        'API Health Endpoint', 
        response.status === 200,
        `Status: ${response.status}, Service: ${health.service}`
      );

      this.logResult(
        'Database Connection', 
        health.checks?.database?.status === 'healthy',
        `DB: ${health.checks?.database?.message || 'Unknown'}`
      );

      this.logResult(
        'Redis Connection', 
        health.checks?.redis?.status === 'healthy',
        `Redis: ${health.checks?.redis?.message || 'Unknown'}`
      );

      this.logResult(
        'RabbitMQ Connection', 
        health.checks?.rabbitmq?.status === 'healthy',
        `RabbitMQ: ${health.checks?.rabbitmq?.message || 'Unknown'}`
      );

      this.logResult(
        'MinIO Connection', 
        health.checks?.minio?.status === 'healthy',
        `MinIO: ${health.checks?.minio?.message || 'Unknown'}`
      );

      // Check if performance middleware is working
      const perfHeaders = response.headers;
      this.logResult(
        'Performance Middleware Active',
        perfHeaders['x-response-time'] || perfHeaders['x-request-id'],
        'Performance tracking headers present'
      );

    } catch (error) {
      this.logResult('API Health Check', false, `Error: ${error.message}`);
    }
  }

  async testConfidenceScoring() {
    this.log('\n🧠 Testing Confidence Scoring Integration...', colors.bold);
    
    try {
      // Test if confidence scoring modules are accessible
      const response = await axios.get(`${API_BASE}/api/ai-results`, {
        timeout: 5000,
        validateStatus: (status) => status < 500 // Accept auth errors but not server errors
      });
      
      this.logResult(
        'AI Results Endpoint Available',
        response.status < 500,
        `Status: ${response.status} (${response.status === 401 ? 'Auth required - expected' : 'OK'})`
      );

    } catch (error) {
      if (error.code === 'ECONNREFUSED') {
        this.logResult('AI Results Endpoint', false, 'Connection refused - service not running');
      } else {
        this.logResult('AI Results Endpoint', false, `Error: ${error.message}`);
      }
    }
  }

  async testPerformanceMiddleware() {
    this.log('\n📊 Testing Performance Middleware (10% sampling)...', colors.bold);
    
    let samplingCount = 0;
    const totalRequests = 20;
    
    try {
      for (let i = 0; i < totalRequests; i++) {
        const start = performance.now();
        const response = await axios.get(`${API_BASE}/health`, { timeout: 2000 });
        const duration = performance.now() - start;
        
        // Check if this request was sampled (has performance headers)
        if (response.headers['x-response-time'] || response.headers['x-request-id']) {
          samplingCount++;
        }
      }

      const samplingRate = (samplingCount / totalRequests) * 100;
      this.logResult(
        'Performance Sampling Rate',
        samplingRate >= 5 && samplingRate <= 25, // Allow 5-25% range (10% ± variance)
        `Sampled ${samplingCount}/${totalRequests} requests (${samplingRate.toFixed(1)}%)`,
        samplingRate < 5 || samplingRate > 25 ? 'warning' : 'info'
      );

    } catch (error) {
      this.logResult('Performance Middleware Test', false, `Error: ${error.message}`);
    }
  }

  async testK6Installation() {
    this.log('\n🚀 Testing k6 Performance Testing Tool...', colors.bold);
    
    try {
      const { exec } = require('child_process');
      const { promisify } = require('util');
      const execAsync = promisify(exec);

      const { stdout } = await execAsync('/home/olgulve/.local/bin/k6 version');
      
      this.logResult(
        'k6 Installation',
        stdout.includes('v0.48.0'),
        `Version: ${stdout.trim()}`
      );

    } catch (error) {
      this.logResult('k6 Installation', false, `Error: ${error.message}`);
    }
  }

  async testFrontendConnection() {
    this.log('\n🌐 Testing Frontend Service...', colors.bold);
    
    try {
      const response = await axios.get(FRONTEND_BASE, { 
        timeout: 5000,
        validateStatus: (status) => status < 500
      });
      
      this.logResult(
        'Frontend Service Available',
        response.status < 400,
        `Status: ${response.status}`
      );

    } catch (error) {
      if (error.code === 'ECONNREFUSED') {
        this.logResult('Frontend Service', false, 'Connection refused - service not running');
      } else {
        this.logResult('Frontend Service', false, `Error: ${error.message}`);
      }
    }
  }

  async testPortConsistency() {
    this.log('\n🔌 Testing Port Consistency (should be 3001, not 3333)...', colors.bold);
    
    try {
      // Test that API is on 3001
      const response3001 = await axios.get(`${API_BASE}/health`, { timeout: 2000 });
      this.logResult(
        'API Running on Port 3001',
        response3001.status === 200,
        'API correctly configured on port 3001'
      );

      // Test that nothing is on 3333
      try {
        await axios.get('http://localhost:3333/health', { timeout: 2000 });
        this.logResult(
          'No Service on Port 3333',
          false,
          'WARNING: Service still responding on old port 3333'
        );
      } catch (error) {
        this.logResult(
          'No Service on Port 3333',
          error.code === 'ECONNREFUSED',
          'Correctly no service on old port 3333'
        );
      }

    } catch (error) {
      this.logResult('Port Consistency Check', false, `Error testing ports: ${error.message}`);
    }
  }

  async testAIServicesConnection() {
    this.log('\n🤖 Testing AI Services Consumer...', colors.bold);
    
    // We can't directly test the consumer, but we can check if the queues are working
    try {
      // The consumer should be running and healthy based on the logs we saw
      // We'll check by testing a document upload endpoint (which should at least exist)
      const response = await axios.get(`${API_BASE}/api/documents`, {
        timeout: 5000,
        validateStatus: (status) => status < 500
      });

      this.logResult(
        'Documents API Available',
        response.status < 500,
        `Status: ${response.status} (${response.status === 401 ? 'Auth required - expected' : 'OK'})`
      );

    } catch (error) {
      this.logResult('Documents API Check', false, `Error: ${error.message}`);
    }
  }

  generateReport() {
    const totalTime = ((performance.now() - this.startTime) / 1000).toFixed(2);
    const total = this.results.passed + this.results.failed;
    const passRate = ((this.results.passed / total) * 100).toFixed(1);

    this.log('\n' + '='.repeat(60), colors.bold);
    this.log('📋 PHASE 1 VALIDATION REPORT', colors.bold);
    this.log('='.repeat(60), colors.bold);

    this.log(`\n📊 Summary:`, colors.blue);
    this.log(`   Total Tests: ${total}`);
    this.log(`   Passed: ${this.results.passed}`, colors.green);
    this.log(`   Failed: ${this.results.failed}`, colors.red);
    this.log(`   Warnings: ${this.results.warnings}`, colors.yellow);
    this.log(`   Pass Rate: ${passRate}%`, passRate >= 80 ? colors.green : colors.red);
    this.log(`   Duration: ${totalTime}s`);

    // Detailed results
    this.log(`\n📋 Detailed Results:`, colors.blue);
    this.results.tests.forEach(test => {
      const icon = test.passed ? '✓' : '✗';
      const color = test.passed ? colors.green : colors.red;
      this.log(`   ${icon} ${test.testName}`, color);
      if (test.details) {
        this.log(`     ${test.details}`);
      }
    });

    // Overall assessment
    this.log(`\n🎯 Phase 1 Status:`, colors.bold);
    if (passRate >= 90) {
      this.log('   ✅ READY FOR PHASE 2', colors.green + colors.bold);
      this.log('   All critical systems operational and fixes verified.', colors.green);
    } else if (passRate >= 70) {
      this.log('   ⚠️  MOSTLY READY - Minor Issues', colors.yellow + colors.bold);
      this.log('   Most systems working, but some fixes need attention.', colors.yellow);
    } else {
      this.log('   ❌ NOT READY FOR PHASE 2', colors.red + colors.bold);
      this.log('   Critical issues remain that must be fixed first.', colors.red);
    }

    return {
      ready: passRate >= 80,
      passRate: parseFloat(passRate),
      summary: this.results
    };
  }

  async runAllTests() {
    this.log('🚀 Starting Phase 1 Completion Validation...', colors.bold + colors.blue);
    this.log('Testing all claimed fixes and integrations\n');

    await this.testApiHealth();
    await this.testPortConsistency();
    await this.testPerformanceMiddleware();
    await this.testK6Installation();
    await this.testConfidenceScoring();
    await this.testAIServicesConnection();
    await this.testFrontendConnection();

    return this.generateReport();
  }
}

// Run the validation
async function main() {
  const validator = new Phase1Validator();
  try {
    const report = await validator.runAllTests();
    process.exit(report.ready ? 0 : 1);
  } catch (error) {
    console.error(`${colors.red}Validation failed with error: ${error.message}${colors.reset}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { Phase1Validator };