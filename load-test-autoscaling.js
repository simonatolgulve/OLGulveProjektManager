#!/usr/bin/env node

/**
 * Comprehensive Load Testing Script for OLGulve Autoscaling
 * Tests API performance and triggers autoscaling policies
 */

const http = require('http');
const https = require('https');
const url = require('url');
const fs = require('fs');
const path = require('path');

class LoadTester {
  constructor(config = {}) {
    this.config = {
      baseUrl: config.baseUrl || 'http://localhost:3001',
      concurrency: config.concurrency || 10,
      duration: config.duration || 300, // 5 minutes
      rampUpTime: config.rampUpTime || 60, // 1 minute
      testEndpoints: config.testEndpoints || [
        '/health',
        '/api/projects',
        '/api/leads',
        '/api/dashboard/stats',
        '/api/users/me'
      ],
      authToken: config.authToken,
      reportInterval: config.reportInterval || 10000, // 10 seconds
      ...config
    };

    this.stats = {
      requests: 0,
      responses: 0,
      errors: 0,
      timeouts: 0,
      responseTimes: [],
      statusCodes: {},
      startTime: Date.now(),
      errorDetails: [],
      throughput: [],
      memoryUsage: [],
      cpuUsage: []
    };

    this.activeRequests = 0;
    this.running = false;
    this.workers = [];
  }

  log(message, level = 'INFO') {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [${level}] ${message}`;
    console.log(logMessage);
    
    // Also write to file
    const logFile = path.join(__dirname, 'load-test.log');
    fs.appendFileSync(logFile, logMessage + '\n');
  }

  async makeRequest(endpoint, timeout = 10000) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      const requestUrl = `${this.config.baseUrl}${endpoint}`;
      const parsedUrl = url.parse(requestUrl);
      
      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port,
        path: parsedUrl.path,
        method: 'GET',
        timeout: timeout,
        headers: {
          'User-Agent': 'LoadTester/1.0',
          'Accept': 'application/json',
          'Connection': 'keep-alive'
        }
      };

      if (this.config.authToken) {
        options.headers['Authorization'] = `Bearer ${this.config.authToken}`;
      }

      const client = parsedUrl.protocol === 'https:' ? https : http;
      
      const req = client.request(options, (res) => {
        let data = '';
        
        res.on('data', (chunk) => {
          data += chunk;
        });
        
        res.on('end', () => {
          const responseTime = Date.now() - startTime;
          resolve({
            success: true,
            statusCode: res.statusCode,
            responseTime: responseTime,
            dataSize: data.length,
            endpoint: endpoint
          });
        });
      });

      req.on('error', (error) => {
        const responseTime = Date.now() - startTime;
        resolve({
          success: false,
          error: error.message,
          responseTime: responseTime,
          endpoint: endpoint,
          statusCode: 0
        });
      });

      req.on('timeout', () => {
        req.destroy();
        const responseTime = Date.now() - startTime;
        resolve({
          success: false,
          error: 'Request timeout',
          responseTime: responseTime,
          endpoint: endpoint,
          statusCode: 0,
          timeout: true
        });
      });

      req.setTimeout(timeout);
      req.end();
    });
  }

  recordResponse(result) {
    this.stats.responses++;
    this.stats.responseTimes.push(result.responseTime);
    
    if (result.success) {
      this.stats.statusCodes[result.statusCode] = 
        (this.stats.statusCodes[result.statusCode] || 0) + 1;
    } else {
      this.stats.errors++;
      if (result.timeout) {
        this.stats.timeouts++;
      }
      
      this.stats.errorDetails.push({
        timestamp: Date.now(),
        endpoint: result.endpoint,
        error: result.error,
        responseTime: result.responseTime
      });
    }

    this.activeRequests--;
  }

  getRandomEndpoint() {
    const endpoints = this.config.testEndpoints;
    return endpoints[Math.floor(Math.random() * endpoints.length)];
  }

  async worker(workerId) {
    this.log(`Worker ${workerId} started`);

    while (this.running) {
      if (this.activeRequests < this.config.concurrency) {
        this.activeRequests++;
        this.stats.requests++;
        
        const endpoint = this.getRandomEndpoint();
        
        try {
          const result = await this.makeRequest(endpoint);
          this.recordResponse(result);
        } catch (error) {
          this.recordResponse({
            success: false,
            error: error.message,
            endpoint: endpoint,
            responseTime: 0
          });
        }
      }
      
      // Small delay to prevent overwhelming
      await new Promise(resolve => setTimeout(resolve, Math.random() * 100));
    }

    this.log(`Worker ${workerId} stopped`);
  }

  calculateStats() {
    const now = Date.now();
    const elapsed = (now - this.stats.startTime) / 1000;
    const responseTimes = this.stats.responseTimes;
    
    if (responseTimes.length === 0) return null;

    const sorted = [...responseTimes].sort((a, b) => a - b);
    const avg = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
    
    return {
      elapsed: elapsed,
      totalRequests: this.stats.requests,
      totalResponses: this.stats.responses,
      totalErrors: this.stats.errors,
      totalTimeouts: this.stats.timeouts,
      requestsPerSecond: this.stats.requests / elapsed,
      responsesPerSecond: this.stats.responses / elapsed,
      errorRate: (this.stats.errors / this.stats.responses) * 100,
      timeoutRate: (this.stats.timeouts / this.stats.responses) * 100,
      averageResponseTime: avg,
      medianResponseTime: sorted[Math.floor(sorted.length / 2)],
      p95ResponseTime: sorted[Math.floor(sorted.length * 0.95)],
      p99ResponseTime: sorted[Math.floor(sorted.length * 0.99)],
      minResponseTime: Math.min(...responseTimes),
      maxResponseTime: Math.max(...responseTimes),
      statusCodes: this.stats.statusCodes,
      activeRequests: this.activeRequests,
      memoryUsage: process.memoryUsage(),
      cpuUsage: process.cpuUsage()
    };
  }

  printStats() {
    const stats = this.calculateStats();
    if (!stats) return;

    console.clear();
    this.log('=== LOAD TEST STATISTICS ===');
    this.log(`Elapsed Time: ${stats.elapsed.toFixed(1)}s`);
    this.log(`Total Requests: ${stats.totalRequests}`);
    this.log(`Total Responses: ${stats.totalResponses}`);
    this.log(`Total Errors: ${stats.totalErrors}`);
    this.log(`Total Timeouts: ${stats.totalTimeouts}`);
    this.log(`Requests/sec: ${stats.requestsPerSecond.toFixed(2)}`);
    this.log(`Responses/sec: ${stats.responsesPerSecond.toFixed(2)}`);
    this.log(`Error Rate: ${stats.errorRate.toFixed(2)}%`);
    this.log(`Timeout Rate: ${stats.timeoutRate.toFixed(2)}%`);
    this.log(`Active Requests: ${stats.activeRequests}`);
    this.log('');
    this.log('=== RESPONSE TIMES ===');
    this.log(`Average: ${stats.averageResponseTime.toFixed(2)}ms`);
    this.log(`Median: ${stats.medianResponseTime.toFixed(2)}ms`);
    this.log(`95th Percentile: ${stats.p95ResponseTime.toFixed(2)}ms`);
    this.log(`99th Percentile: ${stats.p99ResponseTime.toFixed(2)}ms`);
    this.log(`Min: ${stats.minResponseTime}ms`);
    this.log(`Max: ${stats.maxResponseTime}ms`);
    this.log('');
    this.log('=== STATUS CODES ===');
    Object.entries(stats.statusCodes).forEach(([code, count]) => {
      this.log(`${code}: ${count}`);
    });
    
    if (this.stats.errorDetails.length > 0) {
      this.log('');
      this.log('=== RECENT ERRORS ===');
      this.stats.errorDetails.slice(-5).forEach(error => {
        this.log(`${error.endpoint}: ${error.error}`);
      });
    }

    // Check if we should trigger scaling alerts
    if (stats.errorRate > 5 || stats.p95ResponseTime > 1000) {
      this.log('⚠️  HIGH LOAD DETECTED - Should trigger autoscaling!', 'WARN');
    }

    if (stats.p95ResponseTime > 2000 || stats.errorRate > 10) {
      this.log('🚨 CRITICAL LOAD - Emergency scaling should trigger!', 'ERROR');
    }
  }

  async rampUp() {
    this.log(`Ramping up over ${this.config.rampUpTime} seconds...`);
    const rampUpInterval = this.config.rampUpTime * 1000 / this.config.concurrency;
    
    for (let i = 0; i < this.config.concurrency; i++) {
      const worker = this.worker(i);
      this.workers.push(worker);
      
      if (i < this.config.concurrency - 1) {
        await new Promise(resolve => setTimeout(resolve, rampUpInterval));
      }
    }
    
    this.log('Ramp-up completed. Full load running...');
  }

  async start() {
    this.log('Starting load test...');
    this.log(`Target: ${this.config.baseUrl}`);
    this.log(`Concurrency: ${this.config.concurrency}`);
    this.log(`Duration: ${this.config.duration}s`);
    this.log(`Endpoints: ${this.config.testEndpoints.join(', ')}`);
    
    this.running = true;
    this.stats.startTime = Date.now();

    // Start reporting interval
    const reportInterval = setInterval(() => {
      this.printStats();
    }, this.config.reportInterval);

    // Start ramp-up
    await this.rampUp();

    // Run for specified duration
    await new Promise(resolve => setTimeout(resolve, this.config.duration * 1000));

    // Stop the test
    this.running = false;
    clearInterval(reportInterval);

    // Wait for workers to finish
    await Promise.all(this.workers);

    // Final statistics
    this.log('Load test completed!');
    this.printStats();

    // Save results to file
    const finalStats = this.calculateStats();
    const resultsFile = path.join(__dirname, `load-test-results-${Date.now()}.json`);
    fs.writeFileSync(resultsFile, JSON.stringify(finalStats, null, 2));
    this.log(`Results saved to: ${resultsFile}`);

    return finalStats;
  }

  async checkAutoscaling() {
    this.log('Checking Docker Swarm service scaling...');
    
    try {
      const { exec } = require('child_process');
      
      return new Promise((resolve, reject) => {
        exec('docker service ls --format "table {{.Name}}\\t{{.Replicas}}"', (error, stdout, stderr) => {
          if (error) {
            this.log(`Error checking services: ${error.message}`, 'ERROR');
            reject(error);
            return;
          }

          this.log('Current service replicas:');
          this.log(stdout);
          resolve(stdout);
        });
      });
    } catch (error) {
      this.log(`Failed to check service scaling: ${error.message}`, 'ERROR');
    }
  }

  // Scenario: Gradual load increase
  async scenarioGradualIncrease() {
    this.log('Running scenario: Gradual Load Increase');
    
    const originalConcurrency = this.config.concurrency;
    const steps = 5;
    const stepDuration = 60; // 1 minute per step
    
    for (let step = 1; step <= steps; step++) {
      this.config.concurrency = Math.floor(originalConcurrency * (step / steps));
      this.log(`Step ${step}/${steps}: Concurrency = ${this.config.concurrency}`);
      
      await this.start();
      await this.checkAutoscaling();
      
      // Brief pause between steps
      if (step < steps) {
        await new Promise(resolve => setTimeout(resolve, 10000));
      }
    }
  }

  // Scenario: Traffic spike simulation
  async scenarioTrafficSpike() {
    this.log('Running scenario: Traffic Spike');
    
    // Start with low load
    this.config.concurrency = 2;
    this.config.duration = 60;
    await this.start();
    
    // Sudden spike
    this.log('🚀 Simulating traffic spike!');
    this.config.concurrency = 50;
    this.config.duration = 180;
    await this.start();
    
    await this.checkAutoscaling();
    
    // Back to normal
    this.log('📉 Traffic returning to normal');
    this.config.concurrency = 5;
    this.config.duration = 120;
    await this.start();
  }
}

// CLI Interface
if (require.main === module) {
  const args = process.argv.slice(2);
  const config = {};
  
  // Parse command line arguments
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].replace('--', '');
    const value = args[i + 1];
    
    if (key === 'concurrency' || key === 'duration' || key === 'rampUpTime') {
      config[key] = parseInt(value);
    } else if (key === 'endpoints') {
      config.testEndpoints = value.split(',');
    } else {
      config[key] = value;
    }
  }
  
  const tester = new LoadTester(config);
  
  // Handle graceful shutdown
  process.on('SIGINT', () => {
    console.log('\nShutting down load test...');
    tester.running = false;
    process.exit(0);
  });
  
  // Choose scenario based on arguments
  const scenario = config.scenario || 'normal';
  
  switch (scenario) {
    case 'gradual':
      tester.scenarioGradualIncrease().catch(console.error);
      break;
    case 'spike':
      tester.scenarioTrafficSpike().catch(console.error);
      break;
    default:
      tester.start().then(() => {
        tester.checkAutoscaling();
      }).catch(console.error);
  }
}

module.exports = LoadTester;