#!/usr/bin/env node

/**
 * Comprehensive System Health Check for OLGulve Project Manager
 * Checks all critical services and reports their status
 */

const http = require('http');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const CHECKS = {
  api_instances: [
    { name: 'API Instance 1', port: 3333 },
    { name: 'API Instance 2', port: 3334 },
    { name: 'API Instance 3', port: 3335 },
    { name: 'Main API', port: 3001 }
  ],
  databases: [
    { name: 'PostgreSQL', command: 'pg_isready -h localhost -p 5432' },
    { name: 'Redis', command: 'redis-cli ping' }
  ],
  message_queues: [
    { name: 'RabbitMQ', command: 'rabbitmqctl status' }
  ],
  services: [
    { name: 'MinIO', port: 9000 },
    { name: 'Load Balancer', port: 8080 }
  ]
};

// Colors for terminal output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function checkHttpEndpoint(port, path = '/api/health') {
  return new Promise((resolve) => {
    const options = {
      hostname: 'localhost',
      port: port,
      path: path,
      method: 'GET',
      timeout: 5000
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve({ 
            status: 'UP', 
            statusCode: res.statusCode,
            data: json
          });
        } catch {
          resolve({ 
            status: res.statusCode === 200 ? 'UP' : 'DOWN', 
            statusCode: res.statusCode 
          });
        }
      });
    });

    req.on('error', (err) => {
      resolve({ status: 'DOWN', error: err.message });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 'TIMEOUT' });
    });

    req.end();
  });
}

async function checkCommand(command) {
  try {
    await execAsync(command);
    return { status: 'UP' };
  } catch (error) {
    return { status: 'DOWN', error: error.message };
  }
}

async function checkQueueHealth() {
  try {
    const { stdout } = await execAsync(`rabbitmqctl list_queues name messages consumers 2>/dev/null || echo "FAILED"`);
    if (stdout.includes('FAILED')) {
      return { status: 'DOWN', error: 'Cannot connect to RabbitMQ' };
    }
    
    const lines = stdout.split('\n').filter(line => line.trim());
    const issues = [];
    
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length === 3) {
        const [queue, messages, consumers] = parts;
        if (parseInt(messages) > 0 && parseInt(consumers) === 0) {
          issues.push(`Queue ${queue} has ${messages} messages but no consumers`);
        }
      }
    }
    
    return {
      status: issues.length > 0 ? 'WARNING' : 'UP',
      issues: issues
    };
  } catch (error) {
    return { status: 'DOWN', error: error.message };
  }
}

async function getSystemMetrics() {
  try {
    const { stdout: memInfo } = await execAsync('free -m | grep Mem');
    const memParts = memInfo.split(/\s+/);
    const memUsed = parseInt(memParts[2]);
    const memTotal = parseInt(memParts[1]);
    const memPercent = ((memUsed / memTotal) * 100).toFixed(1);

    const { stdout: loadAvg } = await execAsync('cat /proc/loadavg');
    const loads = loadAvg.split(' ').slice(0, 3);

    const { stdout: diskInfo } = await execAsync('df -h / | tail -1');
    const diskParts = diskInfo.split(/\s+/);
    const diskUsed = diskParts[4];

    return {
      memory: `${memPercent}% (${memUsed}MB/${memTotal}MB)`,
      load: loads.join(', '),
      disk: diskUsed
    };
  } catch {
    return null;
  }
}

async function runHealthCheck() {
  console.log(`${colors.cyan}═══════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.cyan}       OLGulve Project Manager - System Health Check        ${colors.reset}`);
  console.log(`${colors.cyan}═══════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`Timestamp: ${new Date().toISOString()}\n`);

  let totalChecks = 0;
  let passedChecks = 0;
  let warnings = 0;

  // Check System Metrics
  console.log(`${colors.blue}📊 System Metrics:${colors.reset}`);
  const metrics = await getSystemMetrics();
  if (metrics) {
    console.log(`   Memory Usage: ${metrics.memory}`);
    console.log(`   Load Average: ${metrics.load}`);
    console.log(`   Disk Usage: ${metrics.disk}`);
  }
  console.log();

  // Check API Instances
  console.log(`${colors.blue}🌐 API Instances:${colors.reset}`);
  for (const api of CHECKS.api_instances) {
    totalChecks++;
    const result = await checkHttpEndpoint(api.port);
    const statusIcon = result.status === 'UP' ? '✅' : result.status === 'TIMEOUT' ? '⏱️' : '❌';
    const statusColor = result.status === 'UP' ? colors.green : result.status === 'TIMEOUT' ? colors.yellow : colors.red;
    
    console.log(`   ${statusIcon} ${api.name} (port ${api.port}): ${statusColor}${result.status}${colors.reset}`);
    
    if (result.status === 'UP') {
      passedChecks++;
      if (result.data && result.data.uptime) {
        const uptime = Math.floor(result.data.uptime / 1000);
        console.log(`      Uptime: ${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m`);
      }
    } else if (result.error) {
      console.log(`      Error: ${result.error}`);
    }
  }
  console.log();

  // Check Databases
  console.log(`${colors.blue}🗄️  Databases:${colors.reset}`);
  for (const db of CHECKS.databases) {
    totalChecks++;
    const result = await checkCommand(db.command);
    const statusIcon = result.status === 'UP' ? '✅' : '❌';
    const statusColor = result.status === 'UP' ? colors.green : colors.red;
    
    console.log(`   ${statusIcon} ${db.name}: ${statusColor}${result.status}${colors.reset}`);
    
    if (result.status === 'UP') {
      passedChecks++;
    } else if (result.error) {
      console.log(`      Error: ${result.error}`);
    }
  }
  console.log();

  // Check Message Queue
  console.log(`${colors.blue}📨 Message Queue:${colors.reset}`);
  const queueResult = await checkQueueHealth();
  totalChecks++;
  const queueIcon = queueResult.status === 'UP' ? '✅' : queueResult.status === 'WARNING' ? '⚠️' : '❌';
  const queueColor = queueResult.status === 'UP' ? colors.green : queueResult.status === 'WARNING' ? colors.yellow : colors.red;
  
  console.log(`   ${queueIcon} RabbitMQ: ${queueColor}${queueResult.status}${colors.reset}`);
  
  if (queueResult.status === 'UP') {
    passedChecks++;
  } else if (queueResult.status === 'WARNING') {
    warnings++;
    passedChecks++;
    if (queueResult.issues) {
      queueResult.issues.forEach(issue => {
        console.log(`      ⚠️  ${issue}`);
      });
    }
  } else if (queueResult.error) {
    console.log(`      Error: ${queueResult.error}`);
  }
  console.log();

  // Check Other Services
  console.log(`${colors.blue}🔧 Other Services:${colors.reset}`);
  for (const service of CHECKS.services) {
    totalChecks++;
    const result = await checkHttpEndpoint(service.port, '/');
    const statusIcon = result.status === 'UP' ? '✅' : '❌';
    const statusColor = result.status === 'UP' ? colors.green : colors.red;
    
    console.log(`   ${statusIcon} ${service.name} (port ${service.port}): ${statusColor}${result.status}${colors.reset}`);
    
    if (result.status === 'UP') {
      passedChecks++;
    } else if (result.error) {
      console.log(`      Error: ${result.error}`);
    }
  }
  console.log();

  // Summary
  console.log(`${colors.cyan}═══════════════════════════════════════════════════════════${colors.reset}`);
  const healthScore = Math.round((passedChecks / totalChecks) * 100);
  const scoreColor = healthScore >= 80 ? colors.green : healthScore >= 60 ? colors.yellow : colors.red;
  
  console.log(`${colors.blue}📈 Health Score: ${scoreColor}${healthScore}%${colors.reset} (${passedChecks}/${totalChecks} checks passed)`);
  
  if (warnings > 0) {
    console.log(`${colors.yellow}⚠️  Warnings: ${warnings}${colors.reset}`);
  }

  // Overall Status
  let overallStatus;
  let statusMessage;
  
  if (healthScore >= 90 && warnings === 0) {
    overallStatus = `${colors.green}✅ HEALTHY${colors.reset}`;
    statusMessage = 'System is fully operational';
  } else if (healthScore >= 70) {
    overallStatus = `${colors.yellow}⚠️  DEGRADED${colors.reset}`;
    statusMessage = 'System is operational with issues';
  } else {
    overallStatus = `${colors.red}❌ CRITICAL${colors.reset}`;
    statusMessage = 'System has critical failures';
  }
  
  console.log(`\n${colors.blue}Overall Status: ${overallStatus}${colors.reset}`);
  console.log(`${statusMessage}`);
  console.log(`${colors.cyan}═══════════════════════════════════════════════════════════${colors.reset}`);

  // Exit code based on health
  process.exit(healthScore < 60 ? 1 : 0);
}

// Run the health check
runHealthCheck().catch(error => {
  console.error(`${colors.red}Fatal error during health check:${colors.reset}`, error);
  process.exit(1);
});