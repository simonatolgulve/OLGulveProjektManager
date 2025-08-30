#!/usr/bin/env node

/**
 * Test script for the Advanced Diagnostics System (Task-020)
 * Tests all major diagnostic features including WebSocket streaming,
 * job replay, configuration snapshots, and what-if scenarios.
 */

const axios = require('axios');
const WebSocket = require('ws');

const API_BASE = 'http://localhost:3333/api';
const WS_URL = 'ws://localhost:3333/ws';

// Test configuration
const TEST_CONFIG = {
  timeout: 30000, // 30 seconds
  apiKey: process.env.TEST_API_KEY || '',
  userId: 'test-user-id'
};

class DiagnosticsSystemTester {
  constructor() {
    this.testResults = [];
    this.wsConnection = null;
    this.streamMessages = [];
  }

  async runAllTests() {
    console.log('🔍 Starting Advanced Diagnostics System Test Suite');
    console.log('============================================\n');

    try {
      // Test 1: System Overview
      await this.testSystemOverview();
      
      // Test 2: WebSocket Live Log Streaming
      await this.testWebSocketStreaming();
      
      // Test 3: Job Replay Functionality
      await this.testJobReplay();
      
      // Test 4: Configuration Snapshots
      await this.testConfigurationSnapshots();
      
      // Test 5: What-If Scenarios
      await this.testWhatIfScenarios();
      
      // Test 6: Bottleneck Detection
      await this.testBottleneckDetection();
      
      // Test 7: Interactive Processing Logs
      await this.testProcessingLogs();
      
      // Test 8: Diagnostics Health Check
      await this.testDiagnosticsHealth();

      // Print results
      this.printTestResults();
      
    } catch (error) {
      console.error('❌ Test suite failed:', error.message);
      process.exit(1);
    } finally {
      if (this.wsConnection) {
        this.wsConnection.close();
      }
    }
  }

  async testSystemOverview() {
    console.log('📊 Test 1: System Overview');
    try {
      const response = await axios.get(`${API_BASE}/diagnostics/overview`);
      
      this.assertStatusCode(response, 200);
      this.assertTrue(response.data.success, 'Response should be successful');
      this.assertTrue(response.data.data.timestamp, 'Should have timestamp');
      this.assertTrue(response.data.data.system, 'Should have system info');
      this.assertTrue(response.data.data.diagnostics, 'Should have diagnostics status');
      
      console.log('   ✅ System overview retrieved successfully');
      console.log(`   📈 Uptime: ${Math.floor(response.data.data.system.uptime / 60)}m`);
      console.log(`   📋 Diagnostics active: ${response.data.data.diagnostics.metricsCollectionActive}`);
      
      this.addTestResult('System Overview', true, 'Successfully retrieved system overview');
    } catch (error) {
      console.log('   ❌ Failed to get system overview');
      this.addTestResult('System Overview', false, error.message);
    }
    console.log('');
  }

  async testWebSocketStreaming() {
    console.log('📡 Test 2: WebSocket Live Log Streaming');
    
    return new Promise(async (resolve) => {
      try {
        // First create a log stream
        const streamResponse = await axios.post(`${API_BASE}/diagnostics/streams`, {
          type: 'system',
          filter: {
            keyword: 'test'
          }
        });

        this.assertStatusCode(streamResponse, 200);
        const streamId = streamResponse.data.data.streamId;
        console.log(`   📡 Created stream: ${streamId}`);

        // Connect to WebSocket
        this.wsConnection = new WebSocket(WS_URL);
        
        this.wsConnection.on('open', () => {
          console.log('   🔌 WebSocket connected');
          
          // Subscribe to diagnostic streams
          this.wsConnection.send(JSON.stringify({
            type: 'diagnostic.subscribe',
            data: { streamType: 'system' }
          }));
          
          // Set up timeout to end test
          setTimeout(() => {
            console.log(`   📊 Received ${this.streamMessages.length} stream messages`);
            this.addTestResult('WebSocket Streaming', true, 
              `Stream created and WebSocket connected. Received ${this.streamMessages.length} messages`);
            resolve();
          }, 5000);
        });

        this.wsConnection.on('message', (data) => {
          try {
            const message = JSON.parse(data.toString());
            if (message.type === 'diagnostic.stream') {
              this.streamMessages.push(message);
              console.log(`   📨 Received: ${message.data?.type || 'unknown type'}`);
            }
          } catch (error) {
            console.log('   ⚠️ Error parsing WebSocket message:', error.message);
          }
        });

        this.wsConnection.on('error', (error) => {
          console.log('   ❌ WebSocket error:', error.message);
          this.addTestResult('WebSocket Streaming', false, error.message);
          resolve();
        });

      } catch (error) {
        console.log('   ❌ Failed to create stream or connect WebSocket');
        this.addTestResult('WebSocket Streaming', false, error.message);
        resolve();
      }
    });
  }

  async testJobReplay() {
    console.log('🔄 Test 3: Job Replay Functionality');
    try {
      // Test creating a job replay (this will fail if no original job exists, which is expected)
      try {
        const replayResponse = await axios.post(`${API_BASE}/diagnostics/replay`, {
          originalJobId: 'test-job-123',
          jobType: 'document:processing',
          options: { priority: 1 }
        });
        
        if (replayResponse.status === 200) {
          console.log(`   ✅ Job replay created: ${replayResponse.data.data.replayId}`);
        }
      } catch (replayError) {
        console.log('   ⚠️ Job replay failed (expected if no original job):', replayError.response?.data?.message);
      }

      // Test getting replay history
      const historyResponse = await axios.get(`${API_BASE}/diagnostics/replay?limit=10`);
      this.assertStatusCode(historyResponse, 200);
      
      console.log(`   📋 Replay history retrieved: ${historyResponse.data.data.replays.length} items`);
      
      this.addTestResult('Job Replay', true, 'Job replay endpoints are functional');
    } catch (error) {
      console.log('   ❌ Job replay test failed');
      this.addTestResult('Job Replay', false, error.message);
    }
    console.log('');
  }

  async testConfigurationSnapshots() {
    console.log('📸 Test 4: Configuration Snapshots');
    try {
      // Create a snapshot
      const snapshotResponse = await axios.post(`${API_BASE}/diagnostics/snapshots`, {
        name: 'Test Snapshot',
        metadata: { purpose: 'automated-test', timestamp: Date.now() }
      });

      this.assertStatusCode(snapshotResponse, 200);
      const snapshotId = snapshotResponse.data.data.snapshotId;
      console.log(`   📸 Created snapshot: ${snapshotId}`);

      // List snapshots
      const listResponse = await axios.get(`${API_BASE}/diagnostics/snapshots?limit=5`);
      this.assertStatusCode(listResponse, 200);
      console.log(`   📋 Listed snapshots: ${listResponse.data.data.snapshots.length} items`);

      // Get specific snapshot
      const getResponse = await axios.get(`${API_BASE}/diagnostics/snapshots/${snapshotId}`);
      this.assertStatusCode(getResponse, 200);
      console.log(`   🔍 Retrieved snapshot details`);

      this.addTestResult('Configuration Snapshots', true, 
        `Snapshot created and retrieved successfully: ${snapshotId}`);
    } catch (error) {
      console.log('   ❌ Configuration snapshots test failed');
      this.addTestResult('Configuration Snapshots', false, error.message);
    }
    console.log('');
  }

  async testWhatIfScenarios() {
    console.log('🧪 Test 5: What-If Scenarios');
    try {
      // Create a what-if scenario
      const scenarioResponse = await axios.post(`${API_BASE}/diagnostics/scenarios`, {
        name: 'Test Scenario',
        description: 'Testing increased queue concurrency',
        configurationChanges: {
          queue: {
            concurrency: 10
          },
          performance: {
            maxMemory: '1GB'
          }
        }
      });

      this.assertStatusCode(scenarioResponse, 200);
      const scenarioId = scenarioResponse.data.data.scenarioId;
      console.log(`   🧪 Created scenario: ${scenarioId}`);

      // Check scenario status
      await this.sleep(2000); // Wait 2 seconds
      const statusResponse = await axios.get(`${API_BASE}/diagnostics/scenarios/${scenarioId}`);
      this.assertStatusCode(statusResponse, 200);
      console.log(`   📊 Scenario status: ${statusResponse.data.data.status}`);

      this.addTestResult('What-If Scenarios', true, 
        `Scenario created and status checked: ${scenarioId}`);
    } catch (error) {
      console.log('   ❌ What-if scenarios test failed');
      this.addTestResult('What-If Scenarios', false, error.message);
    }
    console.log('');
  }

  async testBottleneckDetection() {
    console.log('⚡ Test 6: Bottleneck Detection');
    try {
      const analysisResponse = await axios.post(`${API_BASE}/diagnostics/analyze/bottlenecks`);
      this.assertStatusCode(analysisResponse, 200);
      
      const analysis = analysisResponse.data.data;
      console.log(`   📊 Analysis completed: ${analysis.severity} severity`);
      console.log(`   🔍 Found ${analysis.bottlenecks.length} bottlenecks`);
      console.log(`   💡 Generated ${analysis.recommendations.length} recommendations`);

      this.addTestResult('Bottleneck Detection', true, 
        `Analysis completed with ${analysis.bottlenecks.length} bottlenecks found`);
    } catch (error) {
      console.log('   ❌ Bottleneck detection test failed');
      this.addTestResult('Bottleneck Detection', false, error.message);
    }
    console.log('');
  }

  async testProcessingLogs() {
    console.log('📋 Test 7: Interactive Processing Logs');
    try {
      // Test log search
      const searchResponse = await axios.get(`${API_BASE}/diagnostics/logs/search?query=test&limit=10`);
      this.assertStatusCode(searchResponse, 200);
      
      console.log(`   🔍 Log search completed: ${searchResponse.data.data.results.length} results`);

      // Test processing logs with filters
      const logsResponse = await axios.get(`${API_BASE}/diagnostics/logs/processing?limit=20`);
      this.assertStatusCode(logsResponse, 200);
      
      console.log(`   📋 Processing logs retrieved: ${logsResponse.data.data.logs.length} entries`);

      this.addTestResult('Processing Logs', true, 
        'Log search and processing logs retrieved successfully');
    } catch (error) {
      console.log('   ❌ Processing logs test failed');
      this.addTestResult('Processing Logs', false, error.message);
    }
    console.log('');
  }

  async testDiagnosticsHealth() {
    console.log('🏥 Test 8: Diagnostics Health Check');
    try {
      const healthResponse = await axios.get(`${API_BASE}/diagnostics/health`);
      this.assertStatusCode(healthResponse, 200);
      
      const health = healthResponse.data.data;
      console.log(`   🏥 Health status: ${health.status}`);
      console.log(`   🔧 Services: ${Object.keys(health.services).length} checked`);
      console.log(`   ⚙️ Features: ${Object.keys(health.activeFeatures).length} active`);

      this.addTestResult('Diagnostics Health', true, 
        `Health check completed: ${health.status}`);
    } catch (error) {
      console.log('   ❌ Diagnostics health check failed');
      this.addTestResult('Diagnostics Health', false, error.message);
    }
    console.log('');
  }

  // Utility methods
  assertStatusCode(response, expectedCode) {
    if (response.status !== expectedCode) {
      throw new Error(`Expected status ${expectedCode}, got ${response.status}`);
    }
  }

  assertTrue(condition, message) {
    if (!condition) {
      throw new Error(message);
    }
  }

  addTestResult(testName, passed, message) {
    this.testResults.push({
      name: testName,
      passed,
      message,
      timestamp: new Date().toISOString()
    });
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  printTestResults() {
    console.log('\n📊 Test Results Summary');
    console.log('========================');
    
    const passed = this.testResults.filter(r => r.passed).length;
    const total = this.testResults.length;
    
    console.log(`Total Tests: ${total}`);
    console.log(`Passed: ${passed}`);
    console.log(`Failed: ${total - passed}`);
    console.log(`Success Rate: ${Math.round((passed / total) * 100)}%\n`);
    
    this.testResults.forEach(result => {
      const status = result.passed ? '✅' : '❌';
      console.log(`${status} ${result.name}: ${result.message}`);
    });
    
    if (passed === total) {
      console.log('\n🎉 All tests passed! Advanced Diagnostics System is working correctly.');
    } else {
      console.log('\n⚠️ Some tests failed. Please check the diagnostics system configuration.');
    }
  }
}

// Main execution
if (require.main === module) {
  const tester = new DiagnosticsSystemTester();
  tester.runAllTests().catch(error => {
    console.error('Test execution failed:', error);
    process.exit(1);
  });
}

module.exports = DiagnosticsSystemTester;