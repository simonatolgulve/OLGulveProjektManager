// Node.js Performance Profiling Tool
// CPU, Memory, and I/O profiling with flamegraph generation

const v8Profiler = require('v8-profiler-next');
const fs = require('fs');
const path = require('path');
const { performance, PerformanceObserver } = require('perf_hooks');
const async_hooks = require('async_hooks');

class PerformanceProfiler {
  constructor(options = {}) {
    this.options = {
      outputDir: options.outputDir || './performance/profiles',
      cpuSamplingInterval: options.cpuSamplingInterval || 1000,
      heapSnapshotInterval: options.heapSnapshotInterval || 60000,
      asyncHooksEnabled: options.asyncHooksEnabled !== false,
      ...options
    };
    
    this.metrics = {
      cpu: [],
      memory: [],
      io: [],
      asyncOperations: new Map(),
      httpRequests: [],
      databaseQueries: [],
      cacheOperations: []
    };
    
    this.profiling = false;
    this.startTime = null;
    
    // Ensure output directory exists
    if (!fs.existsSync(this.options.outputDir)) {
      fs.mkdirSync(this.options.outputDir, { recursive: true });
    }
    
    this.setupPerformanceObservers();
    if (this.options.asyncHooksEnabled) {
      this.setupAsyncHooks();
    }
  }
  
  setupPerformanceObservers() {
    // HTTP request observer
    const httpObs = new PerformanceObserver((items) => {
      items.getEntries().forEach((entry) => {
        if (entry.entryType === 'http') {
          this.metrics.httpRequests.push({
            name: entry.name,
            duration: entry.duration,
            timestamp: entry.startTime
          });
        }
      });
    });
    httpObs.observe({ entryTypes: ['http'] });
    
    // Function performance observer
    const functionObs = new PerformanceObserver((items) => {
      items.getEntries().forEach((entry) => {
        if (entry.entryType === 'function') {
          this.recordFunctionMetric(entry);
        }
      });
    });
    functionObs.observe({ entryTypes: ['function'] });
    
    // Measure observer for custom metrics
    const measureObs = new PerformanceObserver((items) => {
      items.getEntries().forEach((entry) => {
        if (entry.name.startsWith('db-query')) {
          this.metrics.databaseQueries.push({
            query: entry.name,
            duration: entry.duration,
            timestamp: entry.startTime
          });
        } else if (entry.name.startsWith('cache')) {
          this.metrics.cacheOperations.push({
            operation: entry.name,
            duration: entry.duration,
            timestamp: entry.startTime
          });
        }
      });
    });
    measureObs.observe({ entryTypes: ['measure'] });
  }
  
  setupAsyncHooks() {
    const asyncHook = async_hooks.createHook({
      init: (asyncId, type, triggerAsyncId) => {
        this.metrics.asyncOperations.set(asyncId, {
          type,
          triggerAsyncId,
          startTime: performance.now()
        });
      },
      destroy: (asyncId) => {
        const op = this.metrics.asyncOperations.get(asyncId);
        if (op) {
          op.endTime = performance.now();
          op.duration = op.endTime - op.startTime;
          this.metrics.asyncOperations.delete(asyncId);
        }
      }
    });
    asyncHook.enable();
  }
  
  startProfiling(profileName = 'profile') {
    if (this.profiling) {
      console.warn('Profiling already in progress');
      return;
    }
    
    this.profiling = true;
    this.profileName = profileName;
    this.startTime = Date.now();
    
    // Start CPU profiling
    v8Profiler.setGenerateType(1);
    v8Profiler.startProfiling(profileName, true);
    
    // Start collecting metrics
    this.metricsInterval = setInterval(() => {
      this.collectMetrics();
    }, this.options.cpuSamplingInterval);
    
    // Periodic heap snapshots
    this.heapInterval = setInterval(() => {
      this.takeHeapSnapshot();
    }, this.options.heapSnapshotInterval);
    
    console.log(`Profiling started: ${profileName}`);
  }
  
  stopProfiling() {
    if (!this.profiling) {
      console.warn('No profiling in progress');
      return null;
    }
    
    this.profiling = false;
    const duration = Date.now() - this.startTime;
    
    // Stop CPU profiling
    const profile = v8Profiler.stopProfiling(this.profileName);
    
    // Clear intervals
    clearInterval(this.metricsInterval);
    clearInterval(this.heapInterval);
    
    // Save CPU profile
    const cpuProfilePath = path.join(
      this.options.outputDir,
      `${this.profileName}-cpu-${Date.now()}.cpuprofile`
    );
    
    profile.export((error, result) => {
      if (!error) {
        fs.writeFileSync(cpuProfilePath, result);
        console.log(`CPU profile saved: ${cpuProfilePath}`);
      }
      profile.delete();
    });
    
    // Take final heap snapshot
    this.takeHeapSnapshot();
    
    // Generate report
    const report = this.generateReport(duration);
    const reportPath = path.join(
      this.options.outputDir,
      `${this.profileName}-report-${Date.now()}.json`
    );
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    
    console.log(`Profiling stopped. Duration: ${duration}ms`);
    console.log(`Report saved: ${reportPath}`);
    
    return report;
  }
  
  collectMetrics() {
    const cpuUsage = process.cpuUsage();
    const memUsage = process.memoryUsage();
    
    this.metrics.cpu.push({
      timestamp: Date.now(),
      user: cpuUsage.user,
      system: cpuUsage.system
    });
    
    this.metrics.memory.push({
      timestamp: Date.now(),
      rss: memUsage.rss,
      heapTotal: memUsage.heapTotal,
      heapUsed: memUsage.heapUsed,
      external: memUsage.external,
      arrayBuffers: memUsage.arrayBuffers
    });
  }
  
  takeHeapSnapshot() {
    const snapshot = v8Profiler.takeSnapshot();
    const snapshotPath = path.join(
      this.options.outputDir,
      `${this.profileName}-heap-${Date.now()}.heapsnapshot`
    );
    
    snapshot.export((error, result) => {
      if (!error) {
        fs.writeFileSync(snapshotPath, result);
        console.log(`Heap snapshot saved: ${snapshotPath}`);
      }
      snapshot.delete();
    });
  }
  
  recordFunctionMetric(entry) {
    // Record function performance metrics
    const metric = {
      name: entry.name,
      duration: entry.duration,
      timestamp: entry.startTime
    };
    
    // Categorize by function type
    if (entry.name.includes('Controller')) {
      this.metrics.controllers = this.metrics.controllers || [];
      this.metrics.controllers.push(metric);
    } else if (entry.name.includes('Service')) {
      this.metrics.services = this.metrics.services || [];
      this.metrics.services.push(metric);
    } else if (entry.name.includes('Middleware')) {
      this.metrics.middleware = this.metrics.middleware || [];
      this.metrics.middleware.push(metric);
    }
  }
  
  generateReport(duration) {
    const report = {
      profileName: this.profileName,
      duration: duration,
      startTime: this.startTime,
      endTime: Date.now(),
      
      summary: {
        totalRequests: this.metrics.httpRequests.length,
        avgRequestTime: this.calculateAverage(this.metrics.httpRequests, 'duration'),
        totalDbQueries: this.metrics.databaseQueries.length,
        avgQueryTime: this.calculateAverage(this.metrics.databaseQueries, 'duration'),
        totalCacheOps: this.metrics.cacheOperations.length,
        avgCacheTime: this.calculateAverage(this.metrics.cacheOperations, 'duration'),
        
        peakMemory: Math.max(...this.metrics.memory.map(m => m.heapUsed)),
        avgMemory: this.calculateAverage(this.metrics.memory, 'heapUsed'),
        
        cpuUser: this.calculateCpuUsage('user'),
        cpuSystem: this.calculateCpuUsage('system')
      },
      
      bottlenecks: this.identifyBottlenecks(),
      recommendations: this.generateRecommendations(),
      
      detailedMetrics: {
        cpu: this.metrics.cpu,
        memory: this.metrics.memory,
        httpRequests: this.aggregateByEndpoint(this.metrics.httpRequests),
        databaseQueries: this.aggregateByQuery(this.metrics.databaseQueries),
        cacheOperations: this.aggregateCacheOps(this.metrics.cacheOperations)
      }
    };
    
    return report;
  }
  
  identifyBottlenecks() {
    const bottlenecks = [];
    
    // Slow HTTP requests
    const slowRequests = this.metrics.httpRequests
      .filter(r => r.duration > 1000)
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 10);
    
    if (slowRequests.length > 0) {
      bottlenecks.push({
        type: 'HTTP_REQUESTS',
        severity: 'HIGH',
        description: `${slowRequests.length} requests took longer than 1000ms`,
        details: slowRequests
      });
    }
    
    // Slow database queries
    const slowQueries = this.metrics.databaseQueries
      .filter(q => q.duration > 100)
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 10);
    
    if (slowQueries.length > 0) {
      bottlenecks.push({
        type: 'DATABASE_QUERIES',
        severity: 'HIGH',
        description: `${slowQueries.length} queries took longer than 100ms`,
        details: slowQueries
      });
    }
    
    // Memory leaks
    const memoryGrowth = this.calculateMemoryGrowth();
    if (memoryGrowth > 0.2) { // 20% growth
      bottlenecks.push({
        type: 'MEMORY_LEAK',
        severity: 'CRITICAL',
        description: `Memory usage increased by ${(memoryGrowth * 100).toFixed(2)}%`,
        details: {
          initial: this.metrics.memory[0]?.heapUsed,
          final: this.metrics.memory[this.metrics.memory.length - 1]?.heapUsed
        }
      });
    }
    
    // High CPU usage
    const avgCpu = this.calculateCpuUsage('user') + this.calculateCpuUsage('system');
    if (avgCpu > 80) {
      bottlenecks.push({
        type: 'HIGH_CPU',
        severity: 'HIGH',
        description: `Average CPU usage was ${avgCpu.toFixed(2)}%`,
        details: {
          user: this.calculateCpuUsage('user'),
          system: this.calculateCpuUsage('system')
        }
      });
    }
    
    return bottlenecks;
  }
  
  generateRecommendations() {
    const recommendations = [];
    const bottlenecks = this.identifyBottlenecks();
    
    bottlenecks.forEach(bottleneck => {
      switch (bottleneck.type) {
        case 'HTTP_REQUESTS':
          recommendations.push({
            category: 'API Performance',
            priority: 'HIGH',
            suggestion: 'Implement response caching for frequently accessed endpoints',
            impact: 'Could reduce response time by 40-60%'
          });
          recommendations.push({
            category: 'API Performance',
            priority: 'MEDIUM',
            suggestion: 'Add pagination to list endpoints returning large datasets',
            impact: 'Reduce payload size and processing time'
          });
          break;
          
        case 'DATABASE_QUERIES':
          recommendations.push({
            category: 'Database',
            priority: 'HIGH',
            suggestion: 'Add database indexes for frequently queried columns',
            impact: 'Could improve query performance by 50-70%'
          });
          recommendations.push({
            category: 'Database',
            priority: 'HIGH',
            suggestion: 'Implement query result caching with Redis',
            impact: 'Reduce database load by 30-40%'
          });
          break;
          
        case 'MEMORY_LEAK':
          recommendations.push({
            category: 'Memory Management',
            priority: 'CRITICAL',
            suggestion: 'Review event listeners and ensure proper cleanup',
            impact: 'Prevent memory leaks and application crashes'
          });
          recommendations.push({
            category: 'Memory Management',
            priority: 'HIGH',
            suggestion: 'Implement object pooling for frequently created objects',
            impact: 'Reduce garbage collection pressure'
          });
          break;
          
        case 'HIGH_CPU':
          recommendations.push({
            category: 'CPU Optimization',
            priority: 'HIGH',
            suggestion: 'Move CPU-intensive operations to worker threads',
            impact: 'Improve main thread responsiveness'
          });
          recommendations.push({
            category: 'CPU Optimization',
            priority: 'MEDIUM',
            suggestion: 'Implement request throttling and rate limiting',
            impact: 'Prevent CPU overload during traffic spikes'
          });
          break;
      }
    });
    
    // General recommendations
    recommendations.push({
      category: 'Monitoring',
      priority: 'MEDIUM',
      suggestion: 'Set up APM (Application Performance Monitoring) with alerts',
      impact: 'Proactive issue detection and resolution'
    });
    
    return recommendations;
  }
  
  calculateAverage(array, property) {
    if (array.length === 0) return 0;
    const sum = array.reduce((acc, item) => acc + (item[property] || 0), 0);
    return sum / array.length;
  }
  
  calculateMemoryGrowth() {
    if (this.metrics.memory.length < 2) return 0;
    const initial = this.metrics.memory[0].heapUsed;
    const final = this.metrics.memory[this.metrics.memory.length - 1].heapUsed;
    return (final - initial) / initial;
  }
  
  calculateCpuUsage(type) {
    if (this.metrics.cpu.length < 2) return 0;
    const first = this.metrics.cpu[0][type];
    const last = this.metrics.cpu[this.metrics.cpu.length - 1][type];
    const duration = this.metrics.cpu[this.metrics.cpu.length - 1].timestamp - this.metrics.cpu[0].timestamp;
    return ((last - first) / (duration * 1000)) * 100;
  }
  
  aggregateByEndpoint(requests) {
    const endpoints = {};
    requests.forEach(req => {
      const endpoint = req.name || 'unknown';
      if (!endpoints[endpoint]) {
        endpoints[endpoint] = {
          count: 0,
          totalDuration: 0,
          avgDuration: 0,
          minDuration: Infinity,
          maxDuration: 0
        };
      }
      endpoints[endpoint].count++;
      endpoints[endpoint].totalDuration += req.duration;
      endpoints[endpoint].minDuration = Math.min(endpoints[endpoint].minDuration, req.duration);
      endpoints[endpoint].maxDuration = Math.max(endpoints[endpoint].maxDuration, req.duration);
    });
    
    Object.keys(endpoints).forEach(key => {
      endpoints[key].avgDuration = endpoints[key].totalDuration / endpoints[key].count;
    });
    
    return endpoints;
  }
  
  aggregateByQuery(queries) {
    return this.aggregateByEndpoint(queries);
  }
  
  aggregateCacheOps(operations) {
    return this.aggregateByEndpoint(operations);
  }
}

module.exports = PerformanceProfiler;