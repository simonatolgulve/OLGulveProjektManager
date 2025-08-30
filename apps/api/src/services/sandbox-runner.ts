import { EventEmitter } from 'events';
import { spawn, ChildProcess } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { cache } from '../lib/redis';

export interface SandboxEnvironment {
  id: string;
  name: string;
  baseConfig: Record<string, any>;
  modifications: Record<string, any>;
  status: 'creating' | 'ready' | 'running' | 'stopped' | 'failed';
  port?: number;
  process?: ChildProcess;
  createdAt: Date;
  lastUsed: Date;
}

export interface SandboxExecutionResult {
  success: boolean;
  output: string[];
  errors: string[];
  metrics: {
    executionTime: number;
    memoryUsage: number;
    cpuUsage: number;
  };
  exitCode?: number;
}

export class SandboxRunner extends EventEmitter {
  private environments: Map<string, SandboxEnvironment> = new Map();
  private readonly sandboxDir: string;
  private readonly maxEnvironments = 5;
  private readonly environmentTimeout = 30 * 60 * 1000; // 30 minutes

  constructor() {
    super();
    this.sandboxDir = path.join(process.cwd(), '.sandbox');
    this.ensureSandboxDirectory();
    this.startCleanupTimer();
  }

  private async ensureSandboxDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.sandboxDir, { recursive: true });
      console.log(`📁 Sandbox directory ready: ${this.sandboxDir}`);
    } catch (error) {
      console.error('Failed to create sandbox directory:', error);
      throw error;
    }
  }

  public async createEnvironment(
    name: string,
    baseConfig: Record<string, any>,
    modifications: Record<string, any>
  ): Promise<string> {
    // Clean up old environments if we're at capacity
    if (this.environments.size >= this.maxEnvironments) {
      await this.cleanupOldestEnvironment();
    }

    const envId = uuidv4();
    const environment: SandboxEnvironment = {
      id: envId,
      name,
      baseConfig,
      modifications,
      status: 'creating',
      createdAt: new Date(),
      lastUsed: new Date()
    };

    this.environments.set(envId, environment);

    try {
      await this.setupEnvironment(environment);
      environment.status = 'ready';
      
      console.log(`🧪 Sandbox environment created: ${envId} (${name})`);
      this.emit('environment.created', environment);
      
      return envId;
    } catch (error) {
      environment.status = 'failed';
      console.error(`Failed to create sandbox environment ${envId}:`, error);
      throw error;
    }
  }

  public async startEnvironment(envId: string): Promise<number> {
    const environment = this.environments.get(envId);
    if (!environment) {
      throw new Error(`Environment ${envId} not found`);
    }

    if (environment.status === 'running') {
      return environment.port!;
    }

    if (environment.status !== 'ready') {
      throw new Error(`Environment ${envId} is not ready (status: ${environment.status})`);
    }

    try {
      const port = await this.getAvailablePort();
      environment.port = port;
      environment.status = 'running';
      environment.lastUsed = new Date();

      // Start the sandbox process
      const envDir = path.join(this.sandboxDir, envId);
      const childProcess = spawn('node', ['main.js'], {
        cwd: envDir,
        env: {
          ...process.env,
          PORT: port.toString(),
          NODE_ENV: 'sandbox',
          SANDBOX_MODE: 'true',
          // Apply configuration modifications
          ...this.flattenConfig(environment.modifications)
        },
        stdio: ['pipe', 'pipe', 'pipe']
      });

      environment.process = childProcess;

      // Set up process event handlers
      childProcess.stdout.on('data', (data) => {
        this.emit('environment.output', { envId, type: 'stdout', data: data.toString() });
      });

      childProcess.stderr.on('data', (data) => {
        this.emit('environment.error', { envId, type: 'stderr', data: data.toString() });
      });

      childProcess.on('exit', (code) => {
        environment.status = 'stopped';
        environment.process = undefined;
        this.emit('environment.stopped', { envId, exitCode: code });
        console.log(`🛑 Sandbox environment ${envId} stopped with code ${code}`);
      });

      childProcess.on('error', (error) => {
        environment.status = 'failed';
        environment.process = undefined;
        this.emit('environment.failed', { envId, error });
        console.error(`❌ Sandbox environment ${envId} failed:`, error);
      });

      // Wait for the process to be ready
      await this.waitForEnvironmentReady(envId, port);

      console.log(`🚀 Sandbox environment ${envId} started on port ${port}`);
      return port;
    } catch (error) {
      environment.status = 'failed';
      console.error(`Failed to start sandbox environment ${envId}:`, error);
      throw error;
    }
  }

  public async stopEnvironment(envId: string): Promise<void> {
    const environment = this.environments.get(envId);
    if (!environment) {
      throw new Error(`Environment ${envId} not found`);
    }

    if (environment.process) {
      environment.process.kill('SIGTERM');
      
      // Force kill after 10 seconds
      setTimeout(() => {
        if (environment.process && !environment.process.killed) {
          environment.process.kill('SIGKILL');
        }
      }, 10000);
    }

    environment.status = 'stopped';
    environment.process = undefined;
    
    console.log(`🛑 Stopped sandbox environment: ${envId}`);
  }

  public async destroyEnvironment(envId: string): Promise<void> {
    const environment = this.environments.get(envId);
    if (!environment) {
      return; // Already destroyed
    }

    // Stop the process if running
    if (environment.status === 'running') {
      await this.stopEnvironment(envId);
    }

    // Clean up files
    const envDir = path.join(this.sandboxDir, envId);
    try {
      await fs.rm(envDir, { recursive: true, force: true });
    } catch (error) {
      console.warn(`Warning: Failed to clean up sandbox directory ${envDir}:`, error);
    }

    this.environments.delete(envId);
    
    console.log(`🗑️ Destroyed sandbox environment: ${envId}`);
    this.emit('environment.destroyed', { envId });
  }

  public async executeInEnvironment(
    envId: string,
    command: string,
    args: string[] = [],
    options: { timeout?: number } = {}
  ): Promise<SandboxExecutionResult> {
    const environment = this.environments.get(envId);
    if (!environment) {
      throw new Error(`Environment ${envId} not found`);
    }

    if (environment.status !== 'running') {
      throw new Error(`Environment ${envId} is not running (status: ${environment.status})`);
    }

    const startTime = Date.now();
    const timeout = options.timeout || 30000; // 30 seconds default
    
    return new Promise((resolve) => {
      const envDir = path.join(this.sandboxDir, envId);
      const childProcess = spawn(command, args, {
        cwd: envDir,
        env: {
          ...process.env,
          SANDBOX_ENV_ID: envId,
          // Apply environment modifications
          ...this.flattenConfig(environment.modifications)
        },
        stdio: ['pipe', 'pipe', 'pipe']
      });

      const output: string[] = [];
      const errors: string[] = [];
      let timedOut = false;

      // Set up timeout
      const timer = setTimeout(() => {
        timedOut = true;
        childProcess.kill('SIGKILL');
      }, timeout);

      childProcess.stdout.on('data', (data) => {
        output.push(data.toString());
      });

      childProcess.stderr.on('data', (data) => {
        errors.push(data.toString());
      });

      childProcess.on('exit', (code) => {
        clearTimeout(timer);
        
        const executionTime = Date.now() - startTime;
        
        resolve({
          success: !timedOut && (code === 0 || code === null),
          output,
          errors: timedOut ? [...errors, 'Process timed out'] : errors,
          metrics: {
            executionTime,
            memoryUsage: 0, // Would measure actual memory usage
            cpuUsage: 0 // Would measure actual CPU usage
          },
          exitCode: code || undefined
        });
      });

      childProcess.on('error', (error) => {
        clearTimeout(timer);
        
        resolve({
          success: false,
          output,
          errors: [...errors, error.message],
          metrics: {
            executionTime: Date.now() - startTime,
            memoryUsage: 0,
            cpuUsage: 0
          }
        });
      });
    });
  }

  public getEnvironment(envId: string): SandboxEnvironment | undefined {
    return this.environments.get(envId);
  }

  public listEnvironments(): SandboxEnvironment[] {
    return Array.from(this.environments.values());
  }

  public async getEnvironmentMetrics(envId: string): Promise<any> {
    const environment = this.environments.get(envId);
    if (!environment) {
      throw new Error(`Environment ${envId} not found`);
    }

    if (environment.status !== 'running' || !environment.process) {
      return {
        status: environment.status,
        metrics: null
      };
    }

    // Get process metrics
    const pid = environment.process.pid;
    if (!pid) {
      return {
        status: 'running',
        metrics: null
      };
    }

    try {
      // This would implement actual process monitoring
      // For now, return mock metrics
      return {
        status: 'running',
        metrics: {
          pid,
          cpu: 15.5, // Mock CPU usage percentage
          memory: 125 * 1024 * 1024, // Mock memory usage in bytes
          uptime: Date.now() - environment.createdAt.getTime(),
          port: environment.port
        }
      };
    } catch (error) {
      console.error(`Failed to get metrics for environment ${envId}:`, error);
      return {
        status: 'running',
        metrics: null,
        error: error.message
      };
    }
  }

  private async setupEnvironment(environment: SandboxEnvironment): Promise<void> {
    const envDir = path.join(this.sandboxDir, environment.id);
    
    // Create environment directory
    await fs.mkdir(envDir, { recursive: true });
    
    // Copy base application files (simplified - in reality would copy full app)
    await this.copyBaseApplication(envDir);
    
    // Apply configuration modifications
    await this.applyConfigurationChanges(envDir, environment.modifications);
    
    // Create environment-specific files
    await this.createEnvironmentFiles(envDir, environment);
    
    console.log(`📋 Environment ${environment.id} setup completed`);
  }

  private async copyBaseApplication(envDir: string): Promise<void> {
    // This would copy the main application code to the sandbox
    // For now, create a minimal setup
    
    const packageJson = {
      name: 'sandbox-environment',
      version: '1.0.0',
      main: 'main.js',
      dependencies: {
        express: '^4.18.0'
      }
    };
    
    await fs.writeFile(
      path.join(envDir, 'package.json'),
      JSON.stringify(packageJson, null, 2)
    );
    
    // Create a minimal main.js for testing
    const mainJs = `
const express = require('express');
const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Basic health endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    environment: 'sandbox',
    pid: process.pid,
    config: process.env.SANDBOX_CONFIG ? JSON.parse(process.env.SANDBOX_CONFIG) : {}
  });
});

// Test endpoint for performance monitoring
app.get('/test/load', (req, res) => {
  const iterations = parseInt(req.query.iterations) || 1000;
  const start = Date.now();
  
  // Simulate some work
  let result = 0;
  for (let i = 0; i < iterations; i++) {
    result += Math.random();
  }
  
  const duration = Date.now() - start;
  
  res.json({
    iterations,
    result,
    duration,
    timestamp: new Date().toISOString()
  });
});

// Start server
app.listen(port, () => {
  console.log(\`Sandbox environment listening on port \${port}\`);
  console.log(\`Environment ID: \${process.env.SANDBOX_ENV_ID || 'unknown'}\`);
});

module.exports = app;
    `;
    
    await fs.writeFile(path.join(envDir, 'main.js'), mainJs);
  }

  private async applyConfigurationChanges(
    envDir: string, 
    modifications: Record<string, any>
  ): Promise<void> {
    // Create configuration file with modifications
    const configFile = path.join(envDir, 'sandbox-config.json');
    await fs.writeFile(configFile, JSON.stringify(modifications, null, 2));
    
    console.log(`📝 Applied ${Object.keys(modifications).length} configuration changes`);
  }

  private async createEnvironmentFiles(
    envDir: string,
    environment: SandboxEnvironment
  ): Promise<void> {
    // Create environment info file
    const envInfo = {
      id: environment.id,
      name: environment.name,
      createdAt: environment.createdAt,
      baseConfig: environment.baseConfig,
      modifications: environment.modifications
    };
    
    await fs.writeFile(
      path.join(envDir, 'environment.json'),
      JSON.stringify(envInfo, null, 2)
    );
  }

  private async getAvailablePort(): Promise<number> {
    // Simple port allocation - in production would use proper port management
    const basePort = 8000;
    const maxAttempts = 100;
    
    for (let i = 0; i < maxAttempts; i++) {
      const port = basePort + i;
      if (await this.isPortAvailable(port)) {
        return port;
      }
    }
    
    throw new Error('No available ports found');
  }

  private async isPortAvailable(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const server = require('net').createServer();
      
      server.listen(port, () => {
        server.once('close', () => resolve(true));
        server.close();
      });
      
      server.on('error', () => resolve(false));
    });
  }

  private async waitForEnvironmentReady(envId: string, port: number): Promise<void> {
    const maxAttempts = 30; // 30 seconds
    const delay = 1000; // 1 second
    
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const fetch = (await import('node-fetch')).default;
        const response = await fetch(`http://localhost:${port}/health`, {
          timeout: 2000
        });
        
        if (response.ok) {
          const data = await response.json();
          if (data.status === 'ok') {
            console.log(`✅ Environment ${envId} is ready on port ${port}`);
            return;
          }
        }
      } catch (error) {
        // Environment not ready yet, continue waiting
      }
      
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    
    throw new Error(`Environment ${envId} failed to become ready within timeout`);
  }

  private flattenConfig(config: Record<string, any>, prefix = ''): Record<string, string> {
    const flattened: Record<string, string> = {};
    
    Object.entries(config).forEach(([key, value]) => {
      const fullKey = prefix ? `${prefix}_${key.toUpperCase()}` : key.toUpperCase();
      
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        Object.assign(flattened, this.flattenConfig(value, fullKey));
      } else {
        flattened[fullKey] = String(value);
      }
    });
    
    return flattened;
  }

  private startCleanupTimer(): void {
    // Clean up old environments every 10 minutes
    setInterval(() => {
      this.cleanupOldEnvironments();
    }, 10 * 60 * 1000);
  }

  private async cleanupOldEnvironments(): Promise<void> {
    const now = Date.now();
    const environmentsToCleanup: string[] = [];
    
    this.environments.forEach((env, envId) => {
      if (now - env.lastUsed.getTime() > this.environmentTimeout) {
        environmentsToCleanup.push(envId);
      }
    });
    
    for (const envId of environmentsToCleanup) {
      console.log(`🧹 Cleaning up old sandbox environment: ${envId}`);
      try {
        await this.destroyEnvironment(envId);
      } catch (error) {
        console.error(`Failed to cleanup environment ${envId}:`, error);
      }
    }
    
    if (environmentsToCleanup.length > 0) {
      console.log(`🧹 Cleaned up ${environmentsToCleanup.length} old environments`);
    }
  }

  private async cleanupOldestEnvironment(): Promise<void> {
    const environments = Array.from(this.environments.values())
      .filter(env => env.status !== 'running') // Don't cleanup running environments
      .sort((a, b) => a.lastUsed.getTime() - b.lastUsed.getTime());
    
    if (environments.length > 0) {
      const oldest = environments[0];
      console.log(`🧹 Cleaning up oldest environment to make space: ${oldest.id}`);
      await this.destroyEnvironment(oldest.id);
    }
  }

  public async shutdown(): Promise<void> {
    console.log('🛑 Shutting down sandbox runner...');
    
    const environmentIds = Array.from(this.environments.keys());
    
    for (const envId of environmentIds) {
      try {
        await this.destroyEnvironment(envId);
      } catch (error) {
        console.error(`Failed to destroy environment ${envId} during shutdown:`, error);
      }
    }
    
    // Clean up sandbox directory
    try {
      await fs.rm(this.sandboxDir, { recursive: true, force: true });
    } catch (error) {
      console.warn('Warning: Failed to clean up sandbox directory:', error);
    }
    
    console.log('✅ Sandbox runner shutdown complete');
  }
}

// Export singleton instance
export const sandboxRunner = new SandboxRunner();