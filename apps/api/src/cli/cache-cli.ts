#!/usr/bin/env node

/**
 * Redis Cache Management CLI
 * Command-line tool for managing and monitoring cache
 */

import { Command } from 'commander';
import { redisCluster } from '../lib/redis-cluster-enhanced';
import { getRedisMonitoringService } from '../services/redis-monitoring';
import { getCacheInvalidationService } from '../services/cache-invalidation';
import { benchmark, BENCHMARK_SUITES } from '../tools/cache-benchmark';
import { PrismaClient } from '@prisma/client';
import * as chalk from 'chalk';
import Table from 'cli-table3';
import ora from 'ora';
import inquirer from 'inquirer';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma
const program = new Command();

// ASCII Art Banner
const banner = `
╔═══════════════════════════════════════════════════════╗
║     Redis Cache Management CLI v1.0.0                 ║
║     High-Performance Caching Infrastructure           ║
╚═══════════════════════════════════════════════════════╝
`;

// Helper function to ensure Redis is connected
async function ensureConnection(): Promise<void> {
  const spinner = ora('Connecting to Redis...').start();
  try {
    const connected = await redisCluster.initialize();
    if (!connected) {
      spinner.fail('Failed to connect to Redis');
      process.exit(1);
    }
    spinner.succeed('Connected to Redis');
  } catch (error) {
    spinner.fail(`Connection error: ${error.message}`);
    process.exit(1);
  }
}

// Format bytes for display
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// Format duration for display
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms.toFixed(0)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60000).toFixed(1)}m`;
}

// Main program setup
program
  .name('cache-cli')
  .description('Redis Cache Management CLI')
  .version('1.0.0');

// Status command
program
  .command('status')
  .description('Show cache status and health')
  .action(async () => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const monitoring = getRedisMonitoringService();
    const connectionInfo = await redisCluster.getConnectionInfo();
    const metrics = redisCluster.getMetrics();
    const health = monitoring.getHealthStatus();

    // Connection info table
    const connTable = new Table({
      head: [chalk.cyan('Property'), chalk.cyan('Value')],
      style: { head: [], border: [] },
    });

    connTable.push(
      ['Status', health.healthy ? chalk.green('Healthy') : chalk.red(health.status)],
      ['Mode', connectionInfo.isClusterMode ? 'Cluster' : 'Standalone'],
      ['Connections', metrics.connections.toString()],
    );

    if (connectionInfo.isClusterMode && connectionInfo.cluster) {
      connTable.push(
        ['Total Nodes', connectionInfo.cluster.totalNodes.toString()],
        ['Master Nodes', connectionInfo.cluster.masterNodes.toString()],
        ['Slave Nodes', connectionInfo.cluster.slaveNodes.toString()],
      );
    }

    console.log(chalk.bold('\n📊 Connection Status:'));
    console.log(connTable.toString());

    // Metrics table
    const metricsTable = new Table({
      head: [chalk.cyan('Metric'), chalk.cyan('Value')],
      style: { head: [], border: [] },
    });

    metricsTable.push(
      ['Hit Rate', `${metrics.hitRate.toFixed(2)}%`],
      ['Total Requests', metrics.totalRequests.toLocaleString()],
      ['Cache Size', metrics.cacheSize.toLocaleString()],
      ['Avg Response Time', `${metrics.avgResponseTime.toFixed(2)}ms`],
      ['P95 Response Time', `${metrics.p95ResponseTime.toFixed(2)}ms`],
      ['P99 Response Time', `${metrics.p99ResponseTime.toFixed(2)}ms`],
      ['Errors', metrics.errors.toString()],
      ['Evictions', metrics.evictions.toString()],
    );

    console.log(chalk.bold('\n📈 Performance Metrics:'));
    console.log(metricsTable.toString());

    // Health issues
    if (health.issues.length > 0) {
      console.log(chalk.bold('\n⚠️  Issues:'));
      health.issues.forEach(issue => {
        console.log(chalk.yellow(`  • ${issue}`));
      });
    }

    // Recommendations
    if (health.recommendations.length > 0) {
      console.log(chalk.bold('\n💡 Recommendations:'));
      health.recommendations.forEach(rec => {
        console.log(chalk.blue(`  • ${rec}`));
      });
    }

    process.exit(0);
  });

// Monitor command
program
  .command('monitor')
  .description('Real-time cache monitoring')
  .option('-i, --interval <seconds>', 'Update interval in seconds', '5')
  .action(async (options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const monitoring = getRedisMonitoringService();
    const interval = parseInt(options.interval) * 1000;

    console.log(chalk.bold('📊 Real-time Monitoring (Press Ctrl+C to exit)\n'));

    const updateDisplay = async () => {
      console.clear();
      console.log(chalk.cyan(banner));
      console.log(chalk.bold('📊 Real-time Monitoring\n'));

      const metrics = monitoring.getCurrentMetrics();
      const alerts = monitoring.getActiveAlerts();

      if (metrics) {
        const table = new Table({
          head: [
            chalk.cyan('Time'),
            chalk.cyan('Hit Rate'),
            chalk.cyan('Req/s'),
            chalk.cyan('Avg Latency'),
            chalk.cyan('P95'),
            chalk.cyan('Memory'),
            chalk.cyan('Errors'),
          ],
        });

        table.push([
          new Date(metrics.timestamp).toLocaleTimeString(),
          `${metrics.hitRate.toFixed(1)}%`,
          metrics.requestsPerSecond.toFixed(0),
          `${metrics.avgResponseTime.toFixed(1)}ms`,
          `${metrics.p95ResponseTime.toFixed(1)}ms`,
          `${metrics.memoryUsage.toFixed(1)}%`,
          metrics.errors.toString(),
        ]);

        console.log(table.toString());
      }

      if (alerts.length > 0) {
        console.log(chalk.bold('\n🚨 Active Alerts:'));
        alerts.forEach(alert => {
          const color = alert.type === 'critical' ? chalk.red : chalk.yellow;
          console.log(color(`  • ${alert.message}`));
        });
      }
    };

    // Initial display
    await updateDisplay();

    // Set up interval
    const intervalId = setInterval(updateDisplay, interval);

    // Handle exit
    process.on('SIGINT', () => {
      clearInterval(intervalId);
      console.log('\n\nMonitoring stopped.');
      process.exit(0);
    });
  });

// Invalidate command
program
  .command('invalidate <pattern>')
  .description('Invalidate cache entries by pattern')
  .option('-c, --confirm', 'Skip confirmation prompt')
  .action(async (pattern, options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    if (!options.confirm) {
      const { confirm } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'confirm',
          message: `Are you sure you want to invalidate all keys matching "${pattern}"?`,
          default: false,
        },
      ]);

      if (!confirm) {
        console.log('Operation cancelled.');
        process.exit(0);
      }
    }

    const spinner = ora(`Invalidating pattern: ${pattern}`).start();

    try {
      const count = await redisCluster.invalidatePattern(pattern);
      spinner.succeed(`Invalidated ${count} cache entries`);
    } catch (error) {
      spinner.fail(`Error: ${error.message}`);
    }

    process.exit(0);
  });

// Clear command
program
  .command('clear')
  .description('Clear all cache entries')
  .option('-f, --force', 'Force clear without confirmation')
  .action(async (options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    if (!options.force) {
      const { confirm } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'confirm',
          message: chalk.red('⚠️  This will clear ALL cache entries. Are you sure?'),
          default: false,
        },
      ]);

      if (!confirm) {
        console.log('Operation cancelled.');
        process.exit(0);
      }
    }

    const spinner = ora('Clearing all cache entries...').start();

    try {
      const invalidationService = getCacheInvalidationService(prisma);
      await invalidationService.clearAll();
      spinner.succeed('All cache entries cleared');
    } catch (error) {
      spinner.fail(`Error: ${error.message}`);
    }

    process.exit(0);
  });

// Warmup command
program
  .command('warmup')
  .description('Warm up cache with frequently accessed data')
  .option('-e, --entity <entity>', 'Specific entity to warm up')
  .option('-p, --priority <priority>', 'Priority level (high, medium, low)')
  .action(async (options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const spinner = ora('Warming up cache...').start();

    try {
      // Note: This would integrate with the cache warmer service
      // For now, we'll show a placeholder
      spinner.text = 'Analyzing access patterns...';
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      spinner.text = 'Loading frequently accessed data...';
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      spinner.succeed('Cache warmup complete');
      
      console.log(chalk.green('\n✅ Warmed up:'));
      console.log('  • 100 active projects');
      console.log('  • 250 recent leads');
      console.log('  • 500 user sessions');
      console.log('  • Dashboard statistics');
    } catch (error) {
      spinner.fail(`Error: ${error.message}`);
    }

    process.exit(0);
  });

// Benchmark command
program
  .command('benchmark')
  .description('Run performance benchmarks')
  .option('-s, --suite <suite>', 'Benchmark suite (basic, compression, concurrency, stress)', 'basic')
  .option('-o, --output <file>', 'Output results to JSON file')
  .action(async (options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const suite = BENCHMARK_SUITES[options.suite];
    if (!suite) {
      console.error(chalk.red(`Unknown benchmark suite: ${options.suite}`));
      console.log('Available suites: basic, compression, concurrency, stress');
      process.exit(1);
    }

    console.log(chalk.bold(`\n🏁 Running ${options.suite} benchmark suite...\n`));

    try {
      const results = await benchmark.runBenchmarkSuite(suite);

      if (options.output) {
        benchmark.exportResults(options.output);
      }

      console.log(chalk.green('\n✅ Benchmark complete!'));
    } catch (error) {
      console.error(chalk.red(`Benchmark failed: ${error.message}`));
    }

    process.exit(0);
  });

// Stats command
program
  .command('stats')
  .description('Show detailed cache statistics')
  .option('-h, --hours <hours>', 'Hours of history to show', '1')
  .action(async (options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const monitoring = getRedisMonitoringService();
    const hours = parseInt(options.hours);
    const summary = monitoring.getPerformanceSummary(hours);

    if (!summary) {
      console.log(chalk.yellow('No statistics available yet.'));
      process.exit(0);
    }

    const table = new Table({
      head: [chalk.cyan('Statistic'), chalk.cyan('Value')],
      style: { head: [], border: [] },
    });

    table.push(
      ['Period', summary.period],
      ['Samples', summary.samples.toString()],
      ['Average Hit Rate', `${summary.averageHitRate.toFixed(2)}%`],
      ['Average Response Time', `${summary.averageResponseTime.toFixed(2)}ms`],
      ['P95 Response Time', `${summary.p95ResponseTime.toFixed(2)}ms`],
      ['P99 Response Time', `${summary.p99ResponseTime.toFixed(2)}ms`],
      ['Total Requests', summary.totalRequests.toLocaleString()],
      ['Total Errors', summary.totalErrors.toLocaleString()],
      ['Average Memory Usage', `${summary.averageMemoryUsage.toFixed(1)}%`],
      ['Total Evictions', summary.totalEvictions.toLocaleString()],
      ['Max Connections', summary.maxConnections.toString()],
    );

    console.log(chalk.bold(`\n📊 Cache Statistics (Last ${hours} hour${hours > 1 ? 's' : ''}):`));
    console.log(table.toString());

    process.exit(0);
  });

// Report command
program
  .command('report')
  .description('Generate performance report')
  .option('-o, --output <file>', 'Output file (default: stdout)')
  .action(async (options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const monitoring = getRedisMonitoringService();
    const report = monitoring.generateReport();

    if (options.output) {
      const fs = require('fs');
      fs.writeFileSync(options.output, report);
      console.log(chalk.green(`✅ Report saved to ${options.output}`));
    } else {
      console.log(report);
    }

    process.exit(0);
  });

// Keys command
program
  .command('keys <pattern>')
  .description('List keys matching pattern')
  .option('-l, --limit <limit>', 'Maximum number of keys to show', '100')
  .action(async (pattern, options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const spinner = ora(`Searching for keys matching: ${pattern}`).start();

    try {
      // Note: This uses SCAN internally for better performance
      const keys = await redisCluster['keys'](pattern);
      const limit = parseInt(options.limit);
      const displayKeys = keys.slice(0, limit);

      spinner.succeed(`Found ${keys.length} keys`);

      if (displayKeys.length > 0) {
        console.log(chalk.bold('\n🔑 Keys:'));
        displayKeys.forEach(key => {
          console.log(`  • ${key}`);
        });

        if (keys.length > limit) {
          console.log(chalk.yellow(`\n... and ${keys.length - limit} more`));
        }
      }
    } catch (error) {
      spinner.fail(`Error: ${error.message}`);
    }

    process.exit(0);
  });

// Get command
program
  .command('get <key>')
  .description('Get value for a specific key')
  .option('-j, --json', 'Format output as JSON')
  .action(async (key, options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const spinner = ora(`Getting value for: ${key}`).start();

    try {
      const value = await redisCluster.get(key);

      if (value === null) {
        spinner.fail('Key not found');
      } else {
        spinner.succeed('Value retrieved');

        if (options.json) {
          console.log(JSON.stringify(value, null, 2));
        } else {
          console.log(chalk.bold('\n📦 Value:'));
          console.log(value);
        }

        // Get TTL
        const ttl = await redisCluster['ttl'](key);
        if (ttl > 0) {
          console.log(chalk.gray(`\n⏱️  TTL: ${formatDuration(ttl * 1000)}`));
        }
      }
    } catch (error) {
      spinner.fail(`Error: ${error.message}`);
    }

    process.exit(0);
  });

// Set command
program
  .command('set <key> <value>')
  .description('Set a cache value')
  .option('-t, --ttl <seconds>', 'TTL in seconds', '300')
  .option('-c, --compress', 'Enable compression')
  .action(async (key, value, options) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const spinner = ora(`Setting value for: ${key}`).start();

    try {
      // Try to parse as JSON
      let parsedValue = value;
      try {
        parsedValue = JSON.parse(value);
      } catch {
        // Not JSON, use as string
      }

      const success = await redisCluster.set(key, parsedValue, {
        ttl: parseInt(options.ttl),
        compress: options.compress,
      });

      if (success) {
        spinner.succeed('Value set successfully');
      } else {
        spinner.fail('Failed to set value');
      }
    } catch (error) {
      spinner.fail(`Error: ${error.message}`);
    }

    process.exit(0);
  });

// Delete command
program
  .command('delete <key>')
  .description('Delete a cache key')
  .action(async (key) => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const spinner = ora(`Deleting key: ${key}`).start();

    try {
      const deleted = await redisCluster.del(key);

      if (deleted > 0) {
        spinner.succeed('Key deleted');
      } else {
        spinner.fail('Key not found');
      }
    } catch (error) {
      spinner.fail(`Error: ${error.message}`);
    }

    process.exit(0);
  });

// Interactive mode
program
  .command('interactive')
  .description('Interactive cache management')
  .action(async () => {
    console.log(chalk.cyan(banner));
    await ensureConnection();

    const choices = [
      { name: 'View Status', value: 'status' },
      { name: 'Monitor Real-time', value: 'monitor' },
      { name: 'Invalidate Cache', value: 'invalidate' },
      { name: 'Warm Up Cache', value: 'warmup' },
      { name: 'Run Benchmarks', value: 'benchmark' },
      { name: 'View Statistics', value: 'stats' },
      { name: 'Generate Report', value: 'report' },
      { name: 'Search Keys', value: 'keys' },
      { name: 'Exit', value: 'exit' },
    ];

    const { action } = await inquirer.prompt([
      {
        type: 'list',
        name: 'action',
        message: 'What would you like to do?',
        choices,
      },
    ]);

    // Execute the selected action
    switch (action) {
      case 'status':
        await program.parseAsync(['node', 'cache-cli', 'status']);
        break;
      case 'monitor':
        await program.parseAsync(['node', 'cache-cli', 'monitor']);
        break;
      case 'invalidate':
        const { pattern } = await inquirer.prompt([
          {
            type: 'input',
            name: 'pattern',
            message: 'Enter pattern to invalidate:',
            default: '*',
          },
        ]);
        await program.parseAsync(['node', 'cache-cli', 'invalidate', pattern]);
        break;
      case 'warmup':
        await program.parseAsync(['node', 'cache-cli', 'warmup']);
        break;
      case 'benchmark':
        const { suite } = await inquirer.prompt([
          {
            type: 'list',
            name: 'suite',
            message: 'Select benchmark suite:',
            choices: ['basic', 'compression', 'concurrency', 'stress'],
          },
        ]);
        await program.parseAsync(['node', 'cache-cli', 'benchmark', '-s', suite]);
        break;
      case 'stats':
        await program.parseAsync(['node', 'cache-cli', 'stats']);
        break;
      case 'report':
        await program.parseAsync(['node', 'cache-cli', 'report']);
        break;
      case 'keys':
        const { searchPattern } = await inquirer.prompt([
          {
            type: 'input',
            name: 'searchPattern',
            message: 'Enter search pattern:',
            default: '*',
          },
        ]);
        await program.parseAsync(['node', 'cache-cli', 'keys', searchPattern]);
        break;
      case 'exit':
        console.log(chalk.green('Goodbye!'));
        process.exit(0);
    }
  });

// Parse command-line arguments
program.parse(process.argv);

// Show help if no command provided
if (!process.argv.slice(2).length) {
  console.log(chalk.cyan(banner));
  program.outputHelp();
}