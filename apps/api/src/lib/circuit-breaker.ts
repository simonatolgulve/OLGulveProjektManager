/**
 * Circuit Breaker Implementation for OLGulve API
 * Prevents cascade failures and provides fallback mechanisms
 */

import { EventEmitter } from 'events';
import { createLogger } from './logger';
import winston from 'winston';

export enum CircuitState {
  CLOSED = 'closed',
  OPEN = 'open',
  HALF_OPEN = 'half-open'
}

export interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeout: number;
  monitoringPeriod: number;
  successThreshold?: number;
  timeout?: number;
  name?: string;
  fallback?: () => Promise<any>;
  onStateChange?: (state: CircuitState, error?: Error) => void;
}

export interface CircuitBreakerMetrics {
  state: CircuitState;
  failures: number;
  successes: number;
  requests: number;
  lastFailureTime?: Date;
  lastSuccessTime?: Date;
  uptime: number;
  downtime: number;
}

export class CircuitBreaker extends EventEmitter {
  private state: CircuitState = CircuitState.CLOSED;
  private failures: number = 0;
  private successes: number = 0;
  private requests: number = 0;
  private lastFailureTime?: Date;
  private lastSuccessTime?: Date;
  private nextAttempt: number = Date.now();
  private stateChangeTime: number = Date.now();
  private logger: winston.Logger;

  constructor(
    private readonly config: CircuitBreakerConfig
  ) {
    super();
    this.logger = createLogger(`circuit-breaker:${config.name || 'default'}`);
    
    // Set default values
    this.config.successThreshold = config.successThreshold || 3;
    this.config.timeout = config.timeout || 10000;
    this.config.monitoringPeriod = config.monitoringPeriod || 60000;
    
    this.logger.info(`Circuit breaker initialized: ${config.name}`, {
      failureThreshold: config.failureThreshold,
      resetTimeout: config.resetTimeout,
      successThreshold: config.successThreshold
    });
  }

  /**
   * Execute a function with circuit breaker protection
   */
  async execute<T>(fn: () => Promise<T>, fallback?: () => Promise<T>): Promise<T> {
    const startTime = Date.now();
    this.requests++;

    try {
      // Check if circuit is open
      if (this.state === CircuitState.OPEN) {
        if (this.canAttemptReset()) {
          this.state = CircuitState.HALF_OPEN;
          this.stateChangeTime = Date.now();
          this.logger.info('Circuit breaker transitioning to HALF_OPEN');
          this.notifyStateChange();
        } else {
          this.logger.debug('Circuit breaker is OPEN, using fallback');
          return this.handleFallback(fallback);
        }
      }

      // Execute the function with timeout
      const result = await this.executeWithTimeout(fn);
      
      // Record success
      this.onSuccess();
      
      return result;

    } catch (error) {
      this.logger.error('Circuit breaker execution failed', { error: error.message });
      
      // Record failure
      this.onFailure(error as Error);
      
      // Use fallback if available
      return this.handleFallback(fallback, error as Error);
    } finally {
      const duration = Date.now() - startTime;
      this.logger.debug('Circuit breaker execution completed', { duration });
    }
  }

  /**
   * Execute function with timeout
   */
  private async executeWithTimeout<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`Circuit breaker timeout after ${this.config.timeout}ms`));
      }, this.config.timeout);

      fn()
        .then(result => {
          clearTimeout(timeoutId);
          resolve(result);
        })
        .catch(error => {
          clearTimeout(timeoutId);
          reject(error);
        });
    });
  }

  /**
   * Handle successful execution
   */
  private onSuccess(): void {
    this.failures = 0;
    this.successes++;
    this.lastSuccessTime = new Date();

    if (this.state === CircuitState.HALF_OPEN) {
      if (this.successes >= (this.config.successThreshold || 3)) {
        this.state = CircuitState.CLOSED;
        this.stateChangeTime = Date.now();
        this.successes = 0;
        this.logger.info('Circuit breaker reset to CLOSED state');
        this.notifyStateChange();
      }
    }
  }

  /**
   * Handle failed execution
   */
  private onFailure(error: Error): void {
    this.failures++;
    this.lastFailureTime = new Date();

    if (this.state === CircuitState.HALF_OPEN) {
      this.state = CircuitState.OPEN;
      this.nextAttempt = Date.now() + this.config.resetTimeout;
      this.stateChangeTime = Date.now();
      this.logger.warn('Circuit breaker opened from HALF_OPEN due to failure');
      this.notifyStateChange(error);
    } else if (this.failures >= this.config.failureThreshold) {
      this.state = CircuitState.OPEN;
      this.nextAttempt = Date.now() + this.config.resetTimeout;
      this.stateChangeTime = Date.now();
      this.logger.warn(`Circuit breaker opened after ${this.failures} failures`);
      this.notifyStateChange(error);
    }
  }

  /**
   * Check if we can attempt to reset the circuit
   */
  private canAttemptReset(): boolean {
    return Date.now() >= this.nextAttempt;
  }

  /**
   * Handle fallback execution
   */
  private async handleFallback<T>(fallback?: () => Promise<T>, originalError?: Error): Promise<T> {
    const fallbackFn = fallback || this.config.fallback;
    
    if (fallbackFn) {
      try {
        this.logger.debug('Executing fallback function');
        return await fallbackFn();
      } catch (fallbackError) {
        this.logger.error('Fallback function failed', { error: fallbackError });
        throw fallbackError;
      }
    }

    if (this.state === CircuitState.OPEN) {
      throw new Error(`Circuit breaker is OPEN for ${this.config.name || 'service'}`);
    }

    throw originalError || new Error('Circuit breaker execution failed');
  }

  /**
   * Notify state change
   */
  private notifyStateChange(error?: Error): void {
    this.emit('stateChange', this.state, error);
    
    if (this.config.onStateChange) {
      this.config.onStateChange(this.state, error);
    }
  }

  /**
   * Get current metrics
   */
  getMetrics(): CircuitBreakerMetrics {
    const now = Date.now();
    const uptime = this.state === CircuitState.CLOSED ? now - this.stateChangeTime : 0;
    const downtime = this.state === CircuitState.OPEN ? now - this.stateChangeTime : 0;

    return {
      state: this.state,
      failures: this.failures,
      successes: this.successes,
      requests: this.requests,
      lastFailureTime: this.lastFailureTime,
      lastSuccessTime: this.lastSuccessTime,
      uptime,
      downtime
    };
  }

  /**
   * Reset the circuit breaker
   */
  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failures = 0;
    this.successes = 0;
    this.stateChangeTime = Date.now();
    this.logger.info('Circuit breaker manually reset');
    this.notifyStateChange();
  }

  /**
   * Force open the circuit breaker
   */
  forceOpen(): void {
    this.state = CircuitState.OPEN;
    this.nextAttempt = Date.now() + this.config.resetTimeout;
    this.stateChangeTime = Date.now();
    this.logger.warn('Circuit breaker manually opened');
    this.notifyStateChange();
  }

  /**
   * Get current state
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * Check if circuit breaker is healthy
   */
  isHealthy(): boolean {
    return this.state === CircuitState.CLOSED;
  }
}

/**
 * Circuit Breaker Registry for managing multiple circuit breakers
 */
export class CircuitBreakerRegistry {
  private static instance: CircuitBreakerRegistry;
  private breakers: Map<string, CircuitBreaker> = new Map();
  private logger = new Logger('circuit-breaker-registry');

  static getInstance(): CircuitBreakerRegistry {
    if (!CircuitBreakerRegistry.instance) {
      CircuitBreakerRegistry.instance = new CircuitBreakerRegistry();
    }
    return CircuitBreakerRegistry.instance;
  }

  /**
   * Register a new circuit breaker
   */
  register(name: string, config: Omit<CircuitBreakerConfig, 'name'>): CircuitBreaker {
    if (this.breakers.has(name)) {
      throw new Error(`Circuit breaker '${name}' is already registered`);
    }

    const breaker = new CircuitBreaker({ ...config, name });
    this.breakers.set(name, breaker);
    
    // Set up monitoring
    breaker.on('stateChange', (state, error) => {
      this.logger.info(`Circuit breaker '${name}' changed state to ${state}`, { error });
    });

    this.logger.info(`Circuit breaker '${name}' registered`);
    return breaker;
  }

  /**
   * Get a circuit breaker by name
   */
  get(name: string): CircuitBreaker | undefined {
    return this.breakers.get(name);
  }

  /**
   * Get all circuit breakers
   */
  getAll(): Map<string, CircuitBreaker> {
    return new Map(this.breakers);
  }

  /**
   * Get metrics for all circuit breakers
   */
  getAllMetrics(): Record<string, CircuitBreakerMetrics> {
    const metrics: Record<string, CircuitBreakerMetrics> = {};
    
    for (const [name, breaker] of this.breakers) {
      metrics[name] = breaker.getMetrics();
    }

    return metrics;
  }

  /**
   * Reset all circuit breakers
   */
  resetAll(): void {
    for (const [name, breaker] of this.breakers) {
      breaker.reset();
      this.logger.info(`Reset circuit breaker '${name}'`);
    }
  }

  /**
   * Remove a circuit breaker
   */
  unregister(name: string): boolean {
    const removed = this.breakers.delete(name);
    if (removed) {
      this.logger.info(`Circuit breaker '${name}' unregistered`);
    }
    return removed;
  }
}

/**
 * Decorator for automatic circuit breaker protection
 */
export function CircuitBreakerProtected(config: CircuitBreakerConfig) {
  return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value;
    const registry = CircuitBreakerRegistry.getInstance();
    
    const breakerName = `${target.constructor.name}.${propertyKey}`;
    const breaker = registry.register(breakerName, config);

    descriptor.value = async function (...args: any[]) {
      return breaker.execute(() => originalMethod.apply(this, args));
    };

    return descriptor;
  };
}