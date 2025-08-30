/**
 * Cache Invalidation Service
 * Implements intelligent cache invalidation strategies for different data types
 */

import { EventEmitter } from 'events';
import { redisCluster, CacheKeys, CACHE_CONFIG } from '../lib/redis-cluster-enhanced';
import { PrismaClient } from '@prisma/client';

// Invalidation strategy types
export enum InvalidationStrategy {
  IMMEDIATE = 'immediate',        // Invalidate immediately
  DELAYED = 'delayed',            // Invalidate after a delay
  CASCADE = 'cascade',            // Invalidate related data
  SMART = 'smart',               // Intelligent invalidation based on access patterns
  SCHEDULED = 'scheduled',        // Invalidate at scheduled times
  TTL_BASED = 'ttl-based',       // Let TTL handle expiration
}

// Data dependencies map
interface DataDependency {
  entity: string;
  relatedEntities: string[];
  cascadeLevel: number;
  strategy: InvalidationStrategy;
}

// Cache invalidation rules
const INVALIDATION_RULES: Record<string, DataDependency> = {
  // User changes affect many things
  user: {
    entity: 'user',
    relatedEntities: ['session', 'project', 'lead', 'dashboard'],
    cascadeLevel: 2,
    strategy: InvalidationStrategy.CASCADE,
  },
  
  // Project changes affect related entities
  project: {
    entity: 'project',
    relatedEntities: ['document', 'room', 'estimate', 'quote', 'dashboard', 'financial'],
    cascadeLevel: 2,
    strategy: InvalidationStrategy.CASCADE,
  },
  
  // Document changes
  document: {
    entity: 'document',
    relatedEntities: ['ai-result', 'room', 'project'],
    cascadeLevel: 1,
    strategy: InvalidationStrategy.IMMEDIATE,
  },
  
  // AI processing results
  'ai-result': {
    entity: 'ai-result',
    relatedEntities: ['document', 'room', 'estimate'],
    cascadeLevel: 1,
    strategy: InvalidationStrategy.SMART,
  },
  
  // Lead changes
  lead: {
    entity: 'lead',
    relatedEntities: ['dashboard', 'analytics'],
    cascadeLevel: 1,
    strategy: InvalidationStrategy.IMMEDIATE,
  },
  
  // Estimation changes
  estimate: {
    entity: 'estimate',
    relatedEntities: ['project', 'quote', 'financial', 'room'],
    cascadeLevel: 2,
    strategy: InvalidationStrategy.CASCADE,
  },
  
  // Room changes
  room: {
    entity: 'room',
    relatedEntities: ['project', 'estimate', 'quote'],
    cascadeLevel: 1,
    strategy: InvalidationStrategy.IMMEDIATE,
  },
  
  // Quote changes
  quote: {
    entity: 'quote',
    relatedEntities: ['project', 'financial', 'dashboard'],
    cascadeLevel: 1,
    strategy: InvalidationStrategy.IMMEDIATE,
  },
  
  // Pricebook changes (rare but impacts everything)
  pricebook: {
    entity: 'pricebook',
    relatedEntities: ['estimate', 'quote', 'room'],
    cascadeLevel: 3,
    strategy: InvalidationStrategy.CASCADE,
  },
  
  // Financial data
  financial: {
    entity: 'financial',
    relatedEntities: ['project', 'dashboard', 'analytics'],
    cascadeLevel: 1,
    strategy: InvalidationStrategy.DELAYED,
  },
  
  // Dashboard/Analytics (computed data)
  dashboard: {
    entity: 'dashboard',
    relatedEntities: ['analytics', 'metrics'],
    cascadeLevel: 1,
    strategy: InvalidationStrategy.SCHEDULED,
  },
};

// Access pattern tracking
interface AccessPattern {
  key: string;
  accessCount: number;
  lastAccess: Date;
  averageAccessInterval: number;
  peakAccessTimes: number[];
}

/**
 * Cache Invalidation Service
 */
export class CacheInvalidationService extends EventEmitter {
  private accessPatterns: Map<string, AccessPattern> = new Map();
  private invalidationQueue: Map<string, NodeJS.Timeout> = new Map();
  private prisma: PrismaClient;
  
  constructor(prisma: PrismaClient) {
    super();
    this.prisma = prisma;
    this.setupEventListeners();
    this.startAccessPatternAnalysis();
  }
  
  /**
   * Setup event listeners for data changes
   */
  private setupEventListeners(): void {
    // Listen to Redis cluster events for monitoring
    redisCluster.on('metrics', (metrics) => {
      this.analyzeMetricsForOptimization(metrics);
    });
  }
  
  /**
   * Start access pattern analysis
   */
  private startAccessPatternAnalysis(): void {
    setInterval(() => {
      this.optimizeInvalidationStrategies();
    }, 60000); // Analyze every minute
  }
  
  /**
   * Invalidate cache for an entity
   */
  async invalidate(
    entity: string,
    id?: string,
    options: {
      strategy?: InvalidationStrategy;
      cascade?: boolean;
      delay?: number;
    } = {}
  ): Promise<void> {
    const rule = INVALIDATION_RULES[entity];
    if (!rule) {
      console.warn(`No invalidation rule for entity: ${entity}`);
      return;
    }
    
    const strategy = options.strategy || rule.strategy;
    
    switch (strategy) {
      case InvalidationStrategy.IMMEDIATE:
        await this.invalidateImmediate(entity, id, options.cascade ?? true);
        break;
        
      case InvalidationStrategy.DELAYED:
        await this.invalidateDelayed(entity, id, options.delay || 5000);
        break;
        
      case InvalidationStrategy.CASCADE:
        await this.invalidateCascade(entity, id, rule.cascadeLevel);
        break;
        
      case InvalidationStrategy.SMART:
        await this.invalidateSmart(entity, id);
        break;
        
      case InvalidationStrategy.SCHEDULED:
        await this.scheduleInvalidation(entity, id);
        break;
        
      case InvalidationStrategy.TTL_BASED:
        // Let TTL handle expiration
        console.log(`TTL-based invalidation for ${entity}:${id}`);
        break;
    }
    
    // Track invalidation event
    this.emit('invalidation', { entity, id, strategy });
  }
  
  /**
   * Immediate invalidation
   */
  private async invalidateImmediate(
    entity: string,
    id?: string,
    cascade: boolean = true
  ): Promise<void> {
    console.log(`🗑️ Immediate invalidation for ${entity}:${id || 'all'}`);
    
    // Build patterns to invalidate
    const patterns: string[] = [];
    
    if (id) {
      // Specific entity
      patterns.push(`*:${entity}:${id}*`);
      patterns.push(`*${entity}/${id}*`);
    } else {
      // All entities of this type
      patterns.push(`*:${entity}:*`);
      patterns.push(`*${entity}*`);
    }
    
    // Invalidate patterns
    for (const pattern of patterns) {
      await redisCluster.invalidatePattern(pattern);
    }
    
    // Cascade to related entities if enabled
    if (cascade) {
      const rule = INVALIDATION_RULES[entity];
      if (rule?.relatedEntities) {
        for (const related of rule.relatedEntities) {
          await this.invalidateImmediate(related, undefined, false);
        }
      }
    }
  }
  
  /**
   * Delayed invalidation
   */
  private async invalidateDelayed(
    entity: string,
    id?: string,
    delay: number
  ): Promise<void> {
    const key = `${entity}:${id || 'all'}`;
    
    // Cancel existing timer if any
    if (this.invalidationQueue.has(key)) {
      clearTimeout(this.invalidationQueue.get(key)!);
    }
    
    // Set new timer
    const timer = setTimeout(async () => {
      await this.invalidateImmediate(entity, id);
      this.invalidationQueue.delete(key);
    }, delay);
    
    this.invalidationQueue.set(key, timer);
    console.log(`⏰ Scheduled invalidation for ${key} in ${delay}ms`);
  }
  
  /**
   * Cascade invalidation
   */
  private async invalidateCascade(
    entity: string,
    id?: string,
    level: number
  ): Promise<void> {
    console.log(`🌊 Cascade invalidation for ${entity}:${id || 'all'} (level ${level})`);
    
    // Invalidate current entity
    await this.invalidateImmediate(entity, id, false);
    
    if (level <= 0) return;
    
    // Get related entities
    const rule = INVALIDATION_RULES[entity];
    if (!rule?.relatedEntities) return;
    
    // Invalidate related entities with reduced cascade level
    for (const related of rule.relatedEntities) {
      await this.invalidateCascade(related, undefined, level - 1);
    }
  }
  
  /**
   * Smart invalidation based on access patterns
   */
  private async invalidateSmart(entity: string, id?: string): Promise<void> {
    console.log(`🧠 Smart invalidation for ${entity}:${id || 'all'}`);
    
    // Get access pattern for this entity
    const patternKey = `${entity}:${id || '*'}`;
    const pattern = this.accessPatterns.get(patternKey);
    
    if (!pattern || pattern.accessCount < 10) {
      // Not enough data, use immediate invalidation
      await this.invalidateImmediate(entity, id);
      return;
    }
    
    // Calculate invalidation strategy based on access pattern
    const avgInterval = pattern.averageAccessInterval;
    const lastAccessAge = Date.now() - pattern.lastAccess.getTime();
    
    if (lastAccessAge > avgInterval * 2) {
      // Not accessed recently, invalidate immediately
      await this.invalidateImmediate(entity, id);
    } else if (avgInterval < 60000) {
      // Frequently accessed, delay invalidation
      await this.invalidateDelayed(entity, id, 5000);
    } else {
      // Moderate access, use cascade
      await this.invalidateCascade(entity, id, 1);
    }
  }
  
  /**
   * Schedule invalidation at optimal time
   */
  private async scheduleInvalidation(entity: string, id?: string): Promise<void> {
    // Find low-traffic time (usually 2-5 AM)
    const now = new Date();
    const targetHour = 3; // 3 AM
    const targetTime = new Date(now);
    targetTime.setHours(targetHour, 0, 0, 0);
    
    if (targetTime <= now) {
      targetTime.setDate(targetTime.getDate() + 1);
    }
    
    const delay = targetTime.getTime() - now.getTime();
    
    console.log(`📅 Scheduled invalidation for ${entity}:${id || 'all'} at ${targetTime.toISOString()}`);
    await this.invalidateDelayed(entity, id, delay);
  }
  
  /**
   * Track access patterns
   */
  trackAccess(key: string): void {
    const now = new Date();
    const pattern = this.accessPatterns.get(key) || {
      key,
      accessCount: 0,
      lastAccess: now,
      averageAccessInterval: 0,
      peakAccessTimes: [],
    };
    
    // Update access count and time
    const timeSinceLastAccess = now.getTime() - pattern.lastAccess.getTime();
    pattern.accessCount++;
    pattern.lastAccess = now;
    
    // Update average interval
    if (pattern.accessCount > 1) {
      pattern.averageAccessInterval = 
        (pattern.averageAccessInterval * (pattern.accessCount - 1) + timeSinceLastAccess) / 
        pattern.accessCount;
    }
    
    // Track peak times (hour of day)
    const hour = now.getHours();
    pattern.peakAccessTimes[hour] = (pattern.peakAccessTimes[hour] || 0) + 1;
    
    this.accessPatterns.set(key, pattern);
  }
  
  /**
   * Analyze metrics for optimization
   */
  private analyzeMetricsForOptimization(metrics: any): void {
    // Check cache hit rate
    if (metrics.hitRate < 70) {
      console.warn(`⚠️ Low cache hit rate: ${metrics.hitRate}%`);
      this.emit('low-hit-rate', metrics);
    }
    
    // Check response times
    if (metrics.p95ResponseTime > 100) {
      console.warn(`⚠️ High P95 response time: ${metrics.p95ResponseTime}ms`);
      this.emit('high-response-time', metrics);
    }
    
    // Check error rate
    const errorRate = (metrics.errors / metrics.totalRequests) * 100;
    if (errorRate > 1) {
      console.warn(`⚠️ High error rate: ${errorRate.toFixed(2)}%`);
      this.emit('high-error-rate', { errorRate, metrics });
    }
  }
  
  /**
   * Optimize invalidation strategies based on patterns
   */
  private optimizeInvalidationStrategies(): void {
    for (const [key, pattern] of this.accessPatterns.entries()) {
      // Skip if not enough data
      if (pattern.accessCount < 100) continue;
      
      // Find entity type
      const entity = key.split(':')[0];
      const rule = INVALIDATION_RULES[entity];
      if (!rule) continue;
      
      // Analyze access pattern
      const isFrequent = pattern.averageAccessInterval < 30000; // < 30 seconds
      const isRegular = this.calculateAccessRegularity(pattern) > 0.7;
      const peakHour = this.findPeakHour(pattern);
      
      // Adjust strategy
      if (isFrequent && isRegular) {
        // Predictable, frequent access - use delayed invalidation
        rule.strategy = InvalidationStrategy.DELAYED;
      } else if (isFrequent && !isRegular) {
        // Unpredictable, frequent access - use smart invalidation
        rule.strategy = InvalidationStrategy.SMART;
      } else if (!isFrequent && peakHour !== -1) {
        // Infrequent with peak times - use scheduled invalidation
        rule.strategy = InvalidationStrategy.SCHEDULED;
      }
      
      console.log(`📊 Optimized strategy for ${entity}: ${rule.strategy}`);
    }
  }
  
  /**
   * Calculate access regularity (0-1, higher means more regular)
   */
  private calculateAccessRegularity(pattern: AccessPattern): number {
    const intervals: number[] = [];
    // This is simplified; in production, you'd track actual intervals
    return 0.5; // Placeholder
  }
  
  /**
   * Find peak access hour
   */
  private findPeakHour(pattern: AccessPattern): number {
    let maxAccess = 0;
    let peakHour = -1;
    
    for (let hour = 0; hour < 24; hour++) {
      const access = pattern.peakAccessTimes[hour] || 0;
      if (access > maxAccess) {
        maxAccess = access;
        peakHour = hour;
      }
    }
    
    return peakHour;
  }
  
  /**
   * Batch invalidation for multiple entities
   */
  async batchInvalidate(
    invalidations: Array<{
      entity: string;
      id?: string;
      strategy?: InvalidationStrategy;
    }>
  ): Promise<void> {
    console.log(`🗑️ Batch invalidation for ${invalidations.length} entities`);
    
    // Group by strategy for efficiency
    const byStrategy = new Map<InvalidationStrategy, typeof invalidations>();
    
    for (const inv of invalidations) {
      const strategy = inv.strategy || INVALIDATION_RULES[inv.entity]?.strategy || InvalidationStrategy.IMMEDIATE;
      
      if (!byStrategy.has(strategy)) {
        byStrategy.set(strategy, []);
      }
      byStrategy.get(strategy)!.push(inv);
    }
    
    // Process each strategy group
    const promises: Promise<void>[] = [];
    
    for (const [strategy, items] of byStrategy.entries()) {
      for (const item of items) {
        promises.push(this.invalidate(item.entity, item.id, { strategy }));
      }
    }
    
    await Promise.all(promises);
  }
  
  /**
   * Preemptive invalidation based on TTL
   */
  async preemptiveInvalidation(entity: string, id?: string): Promise<void> {
    const key = id ? `${entity}:${id}` : `${entity}:*`;
    
    // Get TTL for the key pattern
    const keys = await redisCluster['keys'](key);
    
    for (const k of keys) {
      const ttl = await redisCluster['ttl'](k);
      
      // If TTL is less than 60 seconds, refresh the cache
      if (ttl > 0 && ttl < 60) {
        console.log(`🔄 Preemptive refresh for ${k} (TTL: ${ttl}s)`);
        
        // Trigger cache refresh
        this.emit('cache-refresh-needed', { key: k, ttl });
      }
    }
  }
  
  /**
   * Get invalidation statistics
   */
  getStatistics(): any {
    const stats = {
      queuedInvalidations: this.invalidationQueue.size,
      trackedPatterns: this.accessPatterns.size,
      rules: Object.keys(INVALIDATION_RULES).length,
      patterns: Array.from(this.accessPatterns.values()).map(p => ({
        key: p.key,
        accessCount: p.accessCount,
        avgInterval: Math.round(p.averageAccessInterval / 1000) + 's',
        lastAccess: p.lastAccess.toISOString(),
      })),
    };
    
    return stats;
  }
  
  /**
   * Clear all caches (use with caution!)
   */
  async clearAll(): Promise<void> {
    console.warn('⚠️ Clearing all caches!');
    
    const patterns = [
      `${CACHE_CONFIG.PREFIXES.API}*`,
      `${CACHE_CONFIG.PREFIXES.USER}*`,
      `${CACHE_CONFIG.PREFIXES.PROJECT}*`,
      `${CACHE_CONFIG.PREFIXES.DOCUMENT}*`,
      `${CACHE_CONFIG.PREFIXES.AI_RESULT}*`,
      `${CACHE_CONFIG.PREFIXES.LEAD}*`,
      `${CACHE_CONFIG.PREFIXES.ROOM}*`,
      `${CACHE_CONFIG.PREFIXES.ESTIMATE}*`,
      `${CACHE_CONFIG.PREFIXES.QUOTE}*`,
    ];
    
    let totalDeleted = 0;
    
    for (const pattern of patterns) {
      const deleted = await redisCluster.invalidatePattern(pattern);
      totalDeleted += deleted;
    }
    
    console.log(`🗑️ Cleared ${totalDeleted} cache entries`);
    
    // Reset access patterns
    this.accessPatterns.clear();
    
    // Clear invalidation queue
    for (const timer of this.invalidationQueue.values()) {
      clearTimeout(timer);
    }
    this.invalidationQueue.clear();
  }
  
  /**
   * Cleanup
   */
  destroy(): void {
    // Clear all timers
    for (const timer of this.invalidationQueue.values()) {
      clearTimeout(timer);
    }
    this.invalidationQueue.clear();
    this.accessPatterns.clear();
    this.removeAllListeners();
  }
}

// Export singleton instance
let invalidationService: CacheInvalidationService | null = null;

export function getCacheInvalidationService(prisma: PrismaClient): CacheInvalidationService {
  if (!invalidationService) {
    invalidationService = new CacheInvalidationService(prisma);
  }
  return invalidationService;
}

// Export invalidation helpers
export const invalidateUser = (userId: string) => 
  invalidationService?.invalidate('user', userId);

export const invalidateProject = (projectId: string) =>
  invalidationService?.invalidate('project', projectId);

export const invalidateDocument = (documentId: string) =>
  invalidationService?.invalidate('document', documentId);

export const invalidateLead = (leadId: string) =>
  invalidationService?.invalidate('lead', leadId);

export const invalidateEstimate = (estimateId: string) =>
  invalidationService?.invalidate('estimate', estimateId);

export const invalidateRoom = (roomId: string) =>
  invalidationService?.invalidate('room', roomId);

export const invalidateQuote = (quoteId: string) =>
  invalidationService?.invalidate('quote', quoteId);

export const invalidateDashboard = () =>
  invalidationService?.invalidate('dashboard');

export const invalidatePricebook = () =>
  invalidationService?.invalidate('pricebook');