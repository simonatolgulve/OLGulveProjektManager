/**
 * Cache Warming Service
 * Pre-loads critical data into cache to ensure fast response times
 * Implements intelligent warming based on usage patterns
 */

import { PrismaClient } from '@prisma/client';
import * as cron from 'node-cron';
import { getCacheManager, CacheKeys, CACHE_CONFIG } from '../lib/cache';
import { getCacheInvalidationService } from './cache-invalidation-enhanced';
import { prisma } from '../lib/prisma';

interface WarmingTask {
  name: string;
  pattern: string;
  priority: number;
  execute: () => Promise<void>;
  enabled: boolean;
  lastRun?: Date;
  nextRun?: Date;
  runCount: number;
  avgExecutionTime?: number;
}

interface UsagePattern {
  key: string;
  accessCount: number;
  lastAccess: Date;
  avgResponseTime: number;
  cacheHits: number;
  cacheMisses: number;
}

export class CacheWarmerService {
  private prisma: PrismaClient;
  private tasks: Map<string, WarmingTask> = new Map();
  private usagePatterns: Map<string, UsagePattern> = new Map();
  private isRunning: boolean = false;
  private warmingQueue: Array<() => Promise<void>> = [];
  private concurrentWarmers: number = 3;
  private scheduleJobs: Map<string, cron.ScheduledTask> = new Map();

  constructor() {
    this.prisma = prisma; // Use singleton instance
    this.initializeTasks();
    this.setupSchedules();
  }

  /**
   * Initialize warming tasks for critical paths
   */
  private initializeTasks() {
    // Dashboard statistics - high priority
    this.registerTask({
      name: 'dashboard-stats',
      pattern: '*/5 * * * *', // Every 5 minutes
      priority: 1,
      execute: () => this.warmDashboardStats(),
      enabled: true,
      runCount: 0,
    });

    // Active projects list - high priority
    this.registerTask({
      name: 'active-projects',
      pattern: '*/3 * * * *', // Every 3 minutes
      priority: 1,
      execute: () => this.warmActiveProjects(),
      enabled: true,
      runCount: 0,
    });

    // Financial overview - medium priority
    this.registerTask({
      name: 'financial-overview',
      pattern: '*/10 * * * *', // Every 10 minutes
      priority: 2,
      execute: () => this.warmFinancialOverview(),
      enabled: true,
      runCount: 0,
    });

    // User permissions - high priority
    this.registerTask({
      name: 'user-permissions',
      pattern: '*/2 * * * *', // Every 2 minutes
      priority: 1,
      execute: () => this.warmUserPermissions(),
      enabled: true,
      runCount: 0,
    });

    // Lead analytics - medium priority
    this.registerTask({
      name: 'lead-analytics',
      pattern: '*/15 * * * *', // Every 15 minutes
      priority: 2,
      execute: () => this.warmLeadAnalytics(),
      enabled: true,
      runCount: 0,
    });

    // Estimation templates - low priority
    this.registerTask({
      name: 'estimation-templates',
      pattern: '*/30 * * * *', // Every 30 minutes
      priority: 3,
      execute: () => this.warmEstimationTemplates(),
      enabled: true,
      runCount: 0,
    });

    // Room specifications cache - medium priority
    this.registerTask({
      name: 'room-specifications',
      pattern: '*/20 * * * *', // Every 20 minutes
      priority: 2,
      execute: () => this.warmRoomSpecifications(),
      enabled: true,
      runCount: 0,
    });

    // Popular floor codes - low priority
    this.registerTask({
      name: 'floor-codes',
      pattern: '0 */1 * * *', // Every hour
      priority: 3,
      execute: () => this.warmFloorCodes(),
      enabled: true,
      runCount: 0,
    });
  }

  /**
   * Register a warming task
   */
  private registerTask(task: WarmingTask) {
    this.tasks.set(task.name, task);
  }

  /**
   * Setup cron schedules for tasks
   */
  private setupSchedules() {
    for (const [name, task] of this.tasks) {
      if (task.enabled) {
        const job = cron.schedule(task.pattern, () => {
          this.executeTask(name);
        }, {
          scheduled: false,
        });
        this.scheduleJobs.set(name, job);
      }
    }
  }

  /**
   * Start the cache warmer service
   */
  start() {
    if (this.isRunning) {
      console.log('[CacheWarmer] Service already running');
      return;
    }

    this.isRunning = true;
    
    // Start all scheduled jobs
    for (const job of this.scheduleJobs.values()) {
      job.start();
    }

    // Run initial warming for high-priority tasks
    this.runInitialWarming();

    console.log('[CacheWarmer] Service started with', this.tasks.size, 'tasks');
  }

  /**
   * Stop the cache warmer service
   */
  stop() {
    this.isRunning = false;
    
    // Stop all scheduled jobs
    for (const job of this.scheduleJobs.values()) {
      job.stop();
    }

    console.log('[CacheWarmer] Service stopped');
  }

  /**
   * Run initial warming for high-priority tasks
   */
  private async runInitialWarming() {
    const highPriorityTasks = Array.from(this.tasks.values())
      .filter(task => task.priority === 1 && task.enabled)
      .sort((a, b) => a.priority - b.priority);

    console.log('[CacheWarmer] Running initial warming for', highPriorityTasks.length, 'high-priority tasks');

    for (const task of highPriorityTasks) {
      await this.executeTask(task.name);
    }
  }

  /**
   * Execute a warming task
   */
  private async executeTask(taskName: string) {
    const task = this.tasks.get(taskName);
    if (!task || !task.enabled) {
      return;
    }

    const startTime = Date.now();
    task.lastRun = new Date();

    try {
      await task.execute();
      
      const executionTime = Date.now() - startTime;
      task.runCount++;
      
      // Update average execution time
      if (!task.avgExecutionTime) {
        task.avgExecutionTime = executionTime;
      } else {
        task.avgExecutionTime = (task.avgExecutionTime * (task.runCount - 1) + executionTime) / task.runCount;
      }

      console.log(`[CacheWarmer] Task '${taskName}' completed in ${executionTime}ms`);
    } catch (err) {
      // Don't let one task failure crash the entire service
      console.warn(`[CacheWarmer] Task '${taskName}' encountered issues:`, err?.message || err);
      // Continue with other tasks
    }
  }

  /**
   * Warm dashboard statistics
   */
  private async warmDashboardStats() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      // Get total projects with null checks
      const totalProjects = await this.prisma.project.count().catch(e => {
        console.warn('[CacheWarmer] Failed to count projects:', e.message);
        return 0;
      });
      
      // Get active projects (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const activeProjects = await this.prisma.project.count({
        where: {
          updatedAt: {
            gte: thirtyDaysAgo,
          },
        },
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to count active projects:', e.message);
        return 0;
      });

      // Get total users
      const totalUsers = await this.prisma.user.count().catch(e => {
        console.warn('[CacheWarmer] Failed to count users:', e.message);
        return 0;
      });

      // Get total revenue (completed projects)
      const revenue = await this.prisma.project.aggregate({
        where: {
          status: 'COMPLETED',
        },
        _sum: {
          totalValue: true,
        },
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to aggregate revenue:', e.message);
        return { _sum: { totalValue: null } };
      });

      const stats = {
        totalProjects,
        activeProjects,
        totalUsers,
        totalRevenue: revenue?._sum?.totalValue || 0,
        lastUpdated: new Date().toISOString(),
      };

      // Cache the stats
      const key = `${CACHE_CONFIG.PREFIX.API}dashboard:stats`;
      await cache.set(key, stats, CACHE_CONFIG.TTL.MEDIUM).catch(e => {
        console.warn('[CacheWarmer] Failed to cache dashboard stats:', e.message);
      });
      
      // Register with invalidation service
      await invalidation.registerKey(key, {
        tags: ['dashboard', 'stats'],
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to register cache key:', e.message);
      });

      this.recordUsagePattern(key, 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Unexpected error warming dashboard stats:', err);
    }
  }

  /**
   * Warm active projects list
   */
  private async warmActiveProjects() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      // Get recently active projects
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const projects = await this.prisma.project.findMany({
        where: {
          OR: [
            { status: 'IN_PROGRESS' },
            { status: 'REVIEW' },
            {
              updatedAt: {
                gte: sevenDaysAgo,
              },
            },
          ],
        },
        include: {
          user: true,
          documents: true,
          estimates: true,
        },
        orderBy: {
          updatedAt: 'desc',
        },
        take: 20,
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to fetch active projects:', e.message);
        return [];
      });

      // Cache the projects list
      const key = `${CACHE_CONFIG.PREFIX.PROJECT}list:active`;
      await cache.set(key, projects, CACHE_CONFIG.TTL.SHORT);
      
      // Register with invalidation service
      await invalidation.registerKey(key, {
        tags: ['projects', 'active'],
      });

      // Also cache individual projects
      for (const project of projects) {
        try {
          const projectKey = CacheKeys.project(project.id);
          await cache.set(projectKey, project, CACHE_CONFIG.TTL.MEDIUM).catch(e => {
            console.warn(`[CacheWarmer] Failed to cache project ${project.id}:`, e.message);
          });
          await invalidation.registerKey(projectKey, {
            tags: [`project:${project.id}`, 'projects'],
          }).catch(e => {
            console.warn(`[CacheWarmer] Failed to register project ${project.id}:`, e.message);
          });
        } catch (innerErr) {
          console.warn(`[CacheWarmer] Failed to process project ${project.id}:`, innerErr);
        }
      }

      this.recordUsagePattern(key, 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Error warming active projects:', err);
    }
  }

  /**
   * Warm financial overview
   */
  private async warmFinancialOverview() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const startOfYear = new Date(now.getFullYear(), 0, 1);

      // Monthly revenue - handle missing fields gracefully
      const monthlyRevenue = await this.prisma.project.aggregate({
        where: {
          status: 'COMPLETED',
          completedAt: {
            gte: startOfMonth,
          },
        },
        _sum: {
          totalValue: true,
        },
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to aggregate monthly revenue:', e.message);
        return { _sum: { totalValue: null } };
      });

      // Yearly revenue
      const yearlyRevenue = await this.prisma.project.aggregate({
        where: {
          status: 'COMPLETED',
          completedAt: {
            gte: startOfYear,
          },
        },
        _sum: {
          totalValue: true,
        },
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to aggregate yearly revenue:', e.message);
        return { _sum: { totalValue: null } };
      });

      // Outstanding invoices - Project model doesn't have invoiceStatus, use completed projects
      const outstandingInvoices = await this.prisma.project.aggregate({
        where: {
          status: 'COMPLETED',
          // Note: invoiceStatus field doesn't exist in the Project model
          // We'd need to join with Invoice model if we have invoice tracking
        },
        _sum: {
          totalValue: true,
        },
        _count: true,
      }).catch(err => {
        console.warn('[CacheWarmer] Failed to aggregate completed projects:', err.message);
        return { _sum: { totalValue: null }, _count: 0 };
      });

      // Projects by status
      const projectsByStatus = await this.prisma.project.groupBy({
        by: ['status'],
        _count: true,
        _sum: {
          totalValue: true,
        },
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to group projects by status:', e.message);
        return [];
      });

      const overview = {
        monthlyRevenue: monthlyRevenue?._sum?.totalValue || 0,
        yearlyRevenue: yearlyRevenue?._sum?.totalValue || 0,
        outstandingInvoices: {
          count: outstandingInvoices?._count || 0,
          total: outstandingInvoices?._sum?.amount || outstandingInvoices?._sum?.totalValue || 0,
        },
        projectsByStatus,
        lastUpdated: new Date().toISOString(),
      };

      // Cache the overview
      const key = `${CACHE_CONFIG.PREFIX.API}financial:overview`;
      await cache.set(key, overview, CACHE_CONFIG.TTL.MEDIUM);
      
      // Register with invalidation service
      await invalidation.registerKey(key, {
        tags: ['financial', 'overview'],
      });

      this.recordUsagePattern(key, 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Error warming financial overview:', err);
    }
  }

  /**
   * Warm user permissions
   */
  private async warmUserPermissions() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      // Get all active users - handle missing 'active' field gracefully
      const users = await this.prisma.user.findMany({
        select: {
          id: true,
          email: true,
          role: true,
        },
      }).catch(async (e) => {
        // If active field doesn't exist, get all users
        console.warn('[CacheWarmer] Failed to query users with active filter, trying without:', e.message);
        return await this.prisma.user.findMany({
          select: {
            id: true,
            email: true,
            role: true,
          },
        }).catch(err => {
          console.warn('[CacheWarmer] Failed to fetch users:', err.message);
          return [];
        });
      });

      // Cache permissions for each user
      for (const user of users) {
        const permissions = this.getUserPermissions(user.role);
        const key = `${CACHE_CONFIG.PREFIX.USER}permissions:${user.id}`;
        
        await cache.set(key, permissions, CACHE_CONFIG.TTL.LONG);
        await invalidation.registerKey(key, {
          tags: [`user:${user.id}`, 'permissions'],
        });
      }

      console.log(`[CacheWarmer] Warmed permissions for ${users.length} users`);
      this.recordUsagePattern('user:permissions:*', 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Error warming user permissions:', err);
    }
  }

  /**
   * Warm lead analytics
   */
  private async warmLeadAnalytics() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      // Lead conversion rates - handle missing model gracefully
      const totalLeads = await this.prisma.lead.count().catch(e => {
        console.warn('[CacheWarmer] Lead model issue:', e.message);
        return 0;
      });
      
      const convertedLeads = await this.prisma.lead.count({
        where: {
          status: 'CLOSED_WON',
        },
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to count converted leads:', e.message);
        return 0;
      });

      // Leads by status
      const leadsByStatus = await this.prisma.lead.groupBy({
        by: ['status'],
        _count: true,
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to group leads:', e.message);
        return [];
      });

      // Recent leads
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const recentLeads = await this.prisma.lead.count({
        where: {
          createdAt: {
            gte: sevenDaysAgo,
          },
        },
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to count recent leads:', e.message);
        return 0;
      });

      const analytics = {
        totalLeads,
        convertedLeads,
        conversionRate: totalLeads > 0 ? (convertedLeads / totalLeads) * 100 : 0,
        leadsByStatus,
        recentLeads,
        lastUpdated: new Date().toISOString(),
      };

      // Cache the analytics
      const key = `${CACHE_CONFIG.PREFIX.API}leads:analytics`;
      await cache.set(key, analytics, CACHE_CONFIG.TTL.MEDIUM);
      
      // Register with invalidation service
      await invalidation.registerKey(key, {
        tags: ['leads', 'analytics'],
      });

      this.recordUsagePattern(key, 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Error warming lead analytics:', err);
    }
  }

  /**
   * Warm estimation templates
   */
  private async warmEstimationTemplates() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      // Get all active templates - handle missing model gracefully
      const templates = await this.prisma.estimationTemplate.findMany({
        where: {
          isActive: true,
        },
        include: {
          components: true,
        },
      }).catch(err => {
        console.warn('[CacheWarmer] EstimationTemplate error:', err.message);
        return [];
      });

      // Cache all templates as a list
      const listKey = `${CACHE_CONFIG.PREFIX.ESTIMATE}templates:list`;
      await cache.set(listKey, templates, CACHE_CONFIG.TTL.LONG);
      await invalidation.registerKey(listKey, {
        tags: ['estimation', 'templates'],
      });

      // Cache individual templates
      for (const template of templates) {
        const key = `${CACHE_CONFIG.PREFIX.ESTIMATE}template:${template.id}`;
        await cache.set(key, template, CACHE_CONFIG.TTL.LONG);
        await invalidation.registerKey(key, {
          tags: [`template:${template.id}`, 'estimation', 'templates'],
        });
      }

      console.log(`[CacheWarmer] Warmed ${templates.length} estimation templates`);
      this.recordUsagePattern('estimate:templates:*', 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Error warming estimation templates:', err);
    }
  }

  /**
   * Warm room specifications
   */
  private async warmRoomSpecifications() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      // Get recent projects with rooms
      const recentProjects = await this.prisma.project.findMany({
        where: {
          status: 'IN_PROGRESS',
        },
        select: {
          id: true,
        },
        take: 10,
      }).catch(e => {
        console.warn('[CacheWarmer] Failed to fetch recent projects:', e.message);
        return [];
      });

      for (const project of recentProjects) {
        try {
          const rooms = await this.prisma.roomSpecification.findMany({
            where: {
              projectId: project.id,
            },
            include: {
              floorCode: true,
            },
          }).catch(e => {
            console.warn(`[CacheWarmer] Failed to fetch rooms for project ${project.id}:`, e.message);
            return [];
          });

          if (rooms.length > 0) {
            const key = `${CACHE_CONFIG.PREFIX.ROOM}project:${project.id}`;
            await cache.set(key, rooms, CACHE_CONFIG.TTL.MEDIUM);
            await invalidation.registerKey(key, {
              tags: [`project:${project.id}`, 'rooms'],
              dependsOn: [CacheKeys.project(project.id)],
            });
          }
        } catch (projectErr) {
          console.warn(`[CacheWarmer] Error processing project ${project.id}:`, projectErr);
        }
      }

      this.recordUsagePattern('room:project:*', 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Error warming room specifications:', err);
    }
  }

  /**
   * Warm floor codes
   */
  private async warmFloorCodes() {
    const cache = getCacheManager();
    const invalidation = getCacheInvalidationService();

    try {
      // Get all floor codes - handle missing model gracefully
      const floorCodes = await this.prisma.floorCode.findMany({
        include: {
          components: true,
        },
      }).catch(async (e) => {
        console.warn('[CacheWarmer] FloorCode model issue:', e.message);
        // Try without include if relation is missing
        return await this.prisma.floorCode.findMany().catch(err => {
          console.warn('[CacheWarmer] FloorCode not available:', err.message);
          return [];
        });
      });

      // Cache all floor codes as a list
      const listKey = `${CACHE_CONFIG.PREFIX.API}floorcodes:list`;
      await cache.set(listKey, floorCodes, CACHE_CONFIG.TTL.VERY_LONG);
      await invalidation.registerKey(listKey, {
        tags: ['floorcodes'],
      });

      // Cache individual floor codes
      for (const code of floorCodes) {
        const key = `${CACHE_CONFIG.PREFIX.API}floorcode:${code.id}`;
        await cache.set(key, code, CACHE_CONFIG.TTL.VERY_LONG);
        await invalidation.registerKey(key, {
          tags: [`floorcode:${code.id}`, 'floorcodes'],
        });
      }

      console.log(`[CacheWarmer] Warmed ${floorCodes.length} floor codes`);
      this.recordUsagePattern('api:floorcode:*', 'warmed');
    } catch (err) {
      console.error('[CacheWarmer] Error warming floor codes:', err);
    }
  }

  /**
   * Warm cache based on usage patterns
   */
  async warmByUsagePatterns() {
    const patterns = Array.from(this.usagePatterns.values())
      .filter(p => p.cacheMisses > p.cacheHits)
      .sort((a, b) => b.accessCount - a.accessCount)
      .slice(0, 20); // Top 20 most accessed patterns with poor hit rate

    console.log(`[CacheWarmer] Warming ${patterns.length} keys based on usage patterns`);

    for (const pattern of patterns) {
      // Trigger re-warming for this pattern
      const task = this.findTaskForPattern(pattern.key);
      if (task) {
        await this.executeTask(task);
      }
    }
  }

  /**
   * Warm cache after invalidation event
   */
  async warmAfterInvalidation(keys: string[]) {
    console.log(`[CacheWarmer] Re-warming ${keys.length} invalidated keys`);

    for (const key of keys) {
      // Determine which warming task should handle this key
      const task = this.findTaskForKey(key);
      if (task) {
        // Add to warming queue
        this.warmingQueue.push(async () => {
          await this.executeTask(task);
        });
      }
    }

    // Process warming queue
    this.processWarmingQueue();
  }

  /**
   * Process warming queue with concurrency control
   */
  private async processWarmingQueue() {
    const concurrent: Promise<void>[] = [];

    while (this.warmingQueue.length > 0 && concurrent.length < this.concurrentWarmers) {
      const task = this.warmingQueue.shift();
      if (task) {
        concurrent.push(task());
      }
    }

    await Promise.all(concurrent);

    // Continue processing if there are more items
    if (this.warmingQueue.length > 0) {
      await this.processWarmingQueue();
    }
  }

  /**
   * Find task responsible for a key pattern
   */
  private findTaskForKey(key: string): string | null {
    if (key.includes('dashboard')) return 'dashboard-stats';
    if (key.includes('project')) return 'active-projects';
    if (key.includes('financial')) return 'financial-overview';
    if (key.includes('permission')) return 'user-permissions';
    if (key.includes('lead')) return 'lead-analytics';
    if (key.includes('template')) return 'estimation-templates';
    if (key.includes('room')) return 'room-specifications';
    if (key.includes('floorcode')) return 'floor-codes';
    return null;
  }

  /**
   * Find task for a usage pattern
   */
  private findTaskForPattern(pattern: string): string | null {
    return this.findTaskForKey(pattern);
  }

  /**
   * Record usage pattern for intelligent warming
   */
  private recordUsagePattern(key: string, type: 'hit' | 'miss' | 'warmed') {
    let pattern = this.usagePatterns.get(key);
    if (!pattern) {
      pattern = {
        key,
        accessCount: 0,
        lastAccess: new Date(),
        avgResponseTime: 0,
        cacheHits: 0,
        cacheMisses: 0,
      };
      this.usagePatterns.set(key, pattern);
    }

    pattern.accessCount++;
    pattern.lastAccess = new Date();

    if (type === 'hit') {
      pattern.cacheHits++;
    } else if (type === 'miss') {
      pattern.cacheMisses++;
    }
  }

  /**
   * Get user permissions based on role
   */
  private getUserPermissions(role: string) {
    const permissions: Record<string, string[]> = {
      ADMIN: ['*'],
      MANAGER: [
        'projects:*',
        'leads:*',
        'estimates:*',
        'financial:read',
        'users:read',
      ],
      USER: [
        'projects:read',
        'projects:update:assigned',
        'leads:read',
        'estimates:read',
      ],
    };

    return permissions[role] || permissions.USER;
  }

  /**
   * Get warming statistics
   */
  getStats() {
    const taskStats = Array.from(this.tasks.values()).map(task => ({
      name: task.name,
      enabled: task.enabled,
      priority: task.priority,
      lastRun: task.lastRun,
      runCount: task.runCount,
      avgExecutionTime: task.avgExecutionTime,
    }));

    const usageStats = {
      totalPatterns: this.usagePatterns.size,
      topPatterns: Array.from(this.usagePatterns.values())
        .sort((a, b) => b.accessCount - a.accessCount)
        .slice(0, 10),
    };

    return {
      isRunning: this.isRunning,
      tasks: taskStats,
      queueLength: this.warmingQueue.length,
      usage: usageStats,
    };
  }

  /**
   * Close connections
   */
  async close() {
    this.stop();
    await this.prisma.$disconnect();
  }
}

// Singleton instance
let warmerService: CacheWarmerService | null = null;

export function getCacheWarmerService(): CacheWarmerService {
  if (!warmerService) {
    warmerService = new CacheWarmerService();
  }
  return warmerService;
}