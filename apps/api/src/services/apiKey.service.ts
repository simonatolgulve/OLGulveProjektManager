import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { redisClient } from '../lib/redis';
import { enhancedAuditLogger, AuditEventType } from '../middleware/audit-logger-enhanced';
import { createHash } from 'crypto';

/**
 * API Key Management Service
 * 
 * Security Features:
 * - Secure API key generation using cryptographically strong randomness
 * - Key hashing for storage (never store plaintext)
 * - Key rotation capabilities
 * - Usage tracking and analytics
 * - Rate limiting per API key
 * - Automatic key expiration
 * - Key revocation with audit trail
 * - Scoped permissions per key
 * 
 * OWASP References:
 * - API Security Top 10 - API2:2019 Broken User Authentication
 * - Authentication Cheat Sheet
 * - Key Management Cheat Sheet
 */

// API Key configuration
export interface ApiKeyConfig {
  prefix?: string;              // Key prefix for identification (e.g., 'pk_', 'sk_')
  length?: number;              // Key length in bytes (default: 32)
  expiresIn?: number;          // Expiration time in seconds (null for no expiration)
  rateLimit?: number;          // Requests per minute
  scopes?: string[];           // Permission scopes
  metadata?: Record<string, any>; // Additional metadata
}

// API Key validation result
export interface ApiKeyValidationResult {
  valid: boolean;
  keyId?: string;
  tenantId?: string;
  userId?: string;
  scopes?: string[];
  rateLimit?: number;
  metadata?: Record<string, any>;
  error?: string;
}

// API Key usage statistics
export interface ApiKeyUsageStats {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  lastUsedAt: Date;
  endpoints: Record<string, number>;
  averageResponseTime: number;
}

export class ApiKeyService {
  private readonly DEFAULT_KEY_LENGTH = 32;
  private readonly DEFAULT_PREFIX = 'api_';
  private readonly HASH_ALGORITHM = 'sha256';
  private readonly CACHE_TTL = 300; // 5 minutes cache
  
  /**
   * Generate a new API key
   */
  public async generateApiKey(
    tenantId: string,
    userId: string,
    config: ApiKeyConfig = {}
  ): Promise<{ key: string; keyId: string }> {
    try {
      // Generate cryptographically secure random key
      const keyLength = config.length || this.DEFAULT_KEY_LENGTH;
      const prefix = config.prefix || this.DEFAULT_PREFIX;
      const randomBytes = crypto.randomBytes(keyLength);
      const keyValue = randomBytes.toString('base64url');
      const fullKey = `${prefix}${keyValue}`;
      
      // Hash the key for storage
      const hashedKey = this.hashKey(fullKey);
      
      // Calculate expiration
      const expiresAt = config.expiresIn 
        ? new Date(Date.now() + config.expiresIn * 1000)
        : null;
      
      // Store in database
      const apiKey = await prisma.$transaction(async (tx) => {
        // Create the API key record
        const key = await tx.apiKey.create({
          data: {
            keyHash: hashedKey,
            keyPrefix: fullKey.substring(0, 8), // Store first 8 chars for identification
            tenantId,
            userId,
            name: config.metadata?.name || 'API Key',
            scopes: config.scopes || [],
            rateLimit: config.rateLimit || 1000,
            expiresAt,
            metadata: config.metadata || {},
            isActive: true,
            createdAt: new Date(),
            lastRotatedAt: new Date()
          }
        });
        
        // Log key creation
        await tx.auditLog.create({
          data: {
            eventType: 'API_KEY_CREATED',
            userId,
            tenantId,
            resourceType: 'ApiKey',
            resourceId: key.id,
            metadata: {
              keyId: key.id,
              keyPrefix: key.keyPrefix,
              scopes: key.scopes,
              expiresAt: key.expiresAt
            }
          }
        });
        
        return key;
      });
      
      // Cache the key details for faster validation
      await this.cacheKeyDetails(hashedKey, {
        keyId: apiKey.id,
        tenantId: apiKey.tenantId,
        userId: apiKey.userId,
        scopes: apiKey.scopes,
        rateLimit: apiKey.rateLimit,
        metadata: apiKey.metadata as Record<string, any>
      });
      
      // Log to audit system
      await enhancedAuditLogger.logSecurityEvent({
        type: AuditEventType.API_KEY_CREATED,
        userId,
        tenantId,
        metadata: {
          keyId: apiKey.id,
          keyPrefix: apiKey.keyPrefix,
          scopes: apiKey.scopes
        }
      });
      
      return {
        key: fullKey,
        keyId: apiKey.id
      };
    } catch (error) {
      console.error('Error generating API key:', error);
      throw new Error('Failed to generate API key');
    }
  }
  
  /**
   * Validate an API key
   */
  public async validateApiKey(key: string): Promise<ApiKeyValidationResult> {
    try {
      // Check if key format is valid
      if (!key || !key.startsWith(this.DEFAULT_PREFIX)) {
        return { valid: false, error: 'Invalid key format' };
      }
      
      const hashedKey = this.hashKey(key);
      
      // Check cache first
      const cached = await this.getCachedKeyDetails(hashedKey);
      if (cached) {
        return { valid: true, ...cached };
      }
      
      // Query database
      const apiKey = await prisma.apiKey.findFirst({
        where: {
          keyHash: hashedKey,
          isActive: true,
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: new Date() } }
          ]
        }
      });
      
      if (!apiKey) {
        // Log failed validation attempt
        await enhancedAuditLogger.logSecurityEvent({
          type: AuditEventType.API_KEY_INVALID,
          metadata: {
            keyPrefix: key.substring(0, 8),
            reason: 'Key not found or expired'
          }
        });
        
        return { valid: false, error: 'Invalid or expired API key' };
      }
      
      // Check if key has been revoked
      if (!apiKey.isActive) {
        return { valid: false, error: 'API key has been revoked' };
      }
      
      // Update last used timestamp
      await prisma.apiKey.update({
        where: { id: apiKey.id },
        data: { lastUsedAt: new Date() }
      });
      
      // Cache the validation result
      const result = {
        keyId: apiKey.id,
        tenantId: apiKey.tenantId,
        userId: apiKey.userId,
        scopes: apiKey.scopes,
        rateLimit: apiKey.rateLimit,
        metadata: apiKey.metadata as Record<string, any>
      };
      
      await this.cacheKeyDetails(hashedKey, result);
      
      return { valid: true, ...result };
    } catch (error) {
      console.error('Error validating API key:', error);
      return { valid: false, error: 'Validation error' };
    }
  }
  
  /**
   * Rotate an API key
   */
  public async rotateApiKey(
    keyId: string,
    userId: string
  ): Promise<{ key: string; keyId: string }> {
    try {
      // Get existing key details
      const existingKey = await prisma.apiKey.findUnique({
        where: { id: keyId }
      });
      
      if (!existingKey) {
        throw new Error('API key not found');
      }
      
      if (existingKey.userId !== userId) {
        throw new Error('Unauthorized to rotate this key');
      }
      
      // Generate new key
      const newKey = await this.generateApiKey(
        existingKey.tenantId,
        existingKey.userId,
        {
          scopes: existingKey.scopes,
          rateLimit: existingKey.rateLimit,
          metadata: {
            ...existingKey.metadata as Record<string, any>,
            rotatedFrom: keyId,
            rotatedAt: new Date()
          }
        }
      );
      
      // Deactivate old key
      await this.revokeApiKey(keyId, userId, 'Rotated');
      
      // Log rotation
      await enhancedAuditLogger.logSecurityEvent({
        type: AuditEventType.API_KEY_ROTATED,
        userId,
        tenantId: existingKey.tenantId,
        metadata: {
          oldKeyId: keyId,
          newKeyId: newKey.keyId
        }
      });
      
      return newKey;
    } catch (error) {
      console.error('Error rotating API key:', error);
      throw new Error('Failed to rotate API key');
    }
  }
  
  /**
   * Revoke an API key
   */
  public async revokeApiKey(
    keyId: string,
    userId: string,
    reason?: string
  ): Promise<void> {
    try {
      const apiKey = await prisma.apiKey.findUnique({
        where: { id: keyId }
      });
      
      if (!apiKey) {
        throw new Error('API key not found');
      }
      
      if (apiKey.userId !== userId) {
        throw new Error('Unauthorized to revoke this key');
      }
      
      // Update key status
      await prisma.$transaction(async (tx) => {
        await tx.apiKey.update({
          where: { id: keyId },
          data: {
            isActive: false,
            revokedAt: new Date(),
            revokedReason: reason
          }
        });
        
        // Log revocation
        await tx.auditLog.create({
          data: {
            eventType: 'API_KEY_REVOKED',
            userId,
            tenantId: apiKey.tenantId,
            resourceType: 'ApiKey',
            resourceId: keyId,
            metadata: {
              reason,
              keyPrefix: apiKey.keyPrefix
            }
          }
        });
      });
      
      // Clear from cache
      const hashedKey = apiKey.keyHash;
      await this.clearCachedKeyDetails(hashedKey);
      
      // Log to audit system
      await enhancedAuditLogger.logSecurityEvent({
        type: AuditEventType.API_KEY_REVOKED,
        userId,
        tenantId: apiKey.tenantId,
        metadata: {
          keyId,
          reason
        }
      });
    } catch (error) {
      console.error('Error revoking API key:', error);
      throw new Error('Failed to revoke API key');
    }
  }
  
  /**
   * Track API key usage
   */
  public async trackUsage(
    keyId: string,
    endpoint: string,
    success: boolean,
    responseTime: number
  ): Promise<void> {
    try {
      const usageKey = `api_key_usage:${keyId}`;
      const endpointKey = `api_key_endpoint:${keyId}:${endpoint}`;
      
      // Increment counters
      await redisClient.hincrby(usageKey, 'totalRequests', 1);
      if (success) {
        await redisClient.hincrby(usageKey, 'successfulRequests', 1);
      } else {
        await redisClient.hincrby(usageKey, 'failedRequests', 1);
      }
      
      // Track endpoint usage
      await redisClient.incr(endpointKey);
      
      // Update average response time
      await this.updateAverageResponseTime(keyId, responseTime);
      
      // Set expiration for cleanup
      await redisClient.expire(usageKey, 86400); // 24 hours
      await redisClient.expire(endpointKey, 86400);
      
      // Periodically sync to database (every 100 requests)
      const totalRequests = await redisClient.hget(usageKey, 'totalRequests');
      if (totalRequests && parseInt(totalRequests) % 100 === 0) {
        await this.syncUsageToDatabase(keyId);
      }
    } catch (error) {
      console.error('Error tracking API key usage:', error);
    }
  }
  
  /**
   * Get usage statistics for an API key
   */
  public async getUsageStats(keyId: string): Promise<ApiKeyUsageStats> {
    try {
      const usageKey = `api_key_usage:${keyId}`;
      const usage = await redisClient.hgetall(usageKey);
      
      // Get endpoint usage
      const endpointKeys = await redisClient.keys(`api_key_endpoint:${keyId}:*`);
      const endpoints: Record<string, number> = {};
      
      for (const key of endpointKeys) {
        const endpoint = key.split(':').pop()!;
        const count = await redisClient.get(key);
        endpoints[endpoint] = parseInt(count || '0');
      }
      
      // Get from database if not in cache
      if (!usage.totalRequests) {
        const apiKey = await prisma.apiKey.findUnique({
          where: { id: keyId },
          include: {
            usageStats: {
              orderBy: { createdAt: 'desc' },
              take: 1
            }
          }
        });
        
        if (apiKey?.usageStats[0]) {
          return apiKey.usageStats[0] as any;
        }
      }
      
      return {
        totalRequests: parseInt(usage.totalRequests || '0'),
        successfulRequests: parseInt(usage.successfulRequests || '0'),
        failedRequests: parseInt(usage.failedRequests || '0'),
        lastUsedAt: new Date(),
        endpoints,
        averageResponseTime: parseFloat(usage.averageResponseTime || '0')
      };
    } catch (error) {
      console.error('Error getting usage stats:', error);
      return {
        totalRequests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        lastUsedAt: new Date(),
        endpoints: {},
        averageResponseTime: 0
      };
    }
  }
  
  /**
   * List all API keys for a user
   */
  public async listApiKeys(
    userId: string,
    tenantId: string
  ): Promise<any[]> {
    try {
      const keys = await prisma.apiKey.findMany({
        where: {
          userId,
          tenantId,
          isActive: true
        },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          scopes: true,
          rateLimit: true,
          createdAt: true,
          lastUsedAt: true,
          expiresAt: true,
          metadata: true
        },
        orderBy: {
          createdAt: 'desc'
        }
      });
      
      return keys;
    } catch (error) {
      console.error('Error listing API keys:', error);
      return [];
    }
  }
  
  /**
   * Middleware for API key authentication
   */
  public authMiddleware() {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        // Check for API key in headers
        const apiKey = req.headers['x-api-key'] as string || 
                      req.headers['authorization']?.replace('Bearer ', '');
        
        if (!apiKey) {
          return res.status(401).json({
            error: 'API key required',
            message: 'Please provide an API key in the X-API-Key header'
          });
        }
        
        // Validate the API key
        const validation = await this.validateApiKey(apiKey);
        
        if (!validation.valid) {
          return res.status(401).json({
            error: 'Invalid API key',
            message: validation.error || 'The provided API key is invalid or expired'
          });
        }
        
        // Check scopes if route requires specific permissions
        const requiredScope = (req as any).requiredScope;
        if (requiredScope && !validation.scopes?.includes(requiredScope)) {
          return res.status(403).json({
            error: 'Insufficient permissions',
            message: `This endpoint requires the '${requiredScope}' scope`
          });
        }
        
        // Attach key info to request
        (req as any).apiKey = {
          keyId: validation.keyId,
          tenantId: validation.tenantId,
          userId: validation.userId,
          scopes: validation.scopes,
          metadata: validation.metadata
        };
        
        // Track usage
        const start = Date.now();
        res.on('finish', () => {
          const responseTime = Date.now() - start;
          const success = res.statusCode < 400;
          this.trackUsage(validation.keyId!, req.path, success, responseTime);
        });
        
        next();
      } catch (error) {
        console.error('API key authentication error:', error);
        return res.status(500).json({
          error: 'Authentication error',
          message: 'An error occurred during API key authentication'
        });
      }
    };
  }
  
  /**
   * Helper: Hash an API key
   */
  private hashKey(key: string): string {
    return createHash(this.HASH_ALGORITHM)
      .update(key)
      .digest('hex');
  }
  
  /**
   * Helper: Cache key details
   */
  private async cacheKeyDetails(
    hashedKey: string,
    details: Omit<ApiKeyValidationResult, 'valid' | 'error'>
  ): Promise<void> {
    const cacheKey = `api_key:${hashedKey}`;
    await redisClient.setex(
      cacheKey,
      this.CACHE_TTL,
      JSON.stringify(details)
    );
  }
  
  /**
   * Helper: Get cached key details
   */
  private async getCachedKeyDetails(
    hashedKey: string
  ): Promise<Omit<ApiKeyValidationResult, 'valid' | 'error'> | null> {
    const cacheKey = `api_key:${hashedKey}`;
    const cached = await redisClient.get(cacheKey);
    
    if (cached) {
      return JSON.parse(cached);
    }
    
    return null;
  }
  
  /**
   * Helper: Clear cached key details
   */
  private async clearCachedKeyDetails(hashedKey: string): Promise<void> {
    const cacheKey = `api_key:${hashedKey}`;
    await redisClient.del(cacheKey);
  }
  
  /**
   * Helper: Update average response time
   */
  private async updateAverageResponseTime(
    keyId: string,
    responseTime: number
  ): Promise<void> {
    const usageKey = `api_key_usage:${keyId}`;
    const current = await redisClient.hget(usageKey, 'averageResponseTime');
    const count = await redisClient.hget(usageKey, 'totalRequests');
    
    if (current && count) {
      const currentAvg = parseFloat(current);
      const totalCount = parseInt(count);
      const newAvg = (currentAvg * (totalCount - 1) + responseTime) / totalCount;
      await redisClient.hset(usageKey, 'averageResponseTime', newAvg.toString());
    } else {
      await redisClient.hset(usageKey, 'averageResponseTime', responseTime.toString());
    }
  }
  
  /**
   * Helper: Sync usage statistics to database
   */
  private async syncUsageToDatabase(keyId: string): Promise<void> {
    try {
      const stats = await this.getUsageStats(keyId);
      
      await prisma.apiKeyUsageStats.create({
        data: {
          apiKeyId: keyId,
          totalRequests: stats.totalRequests,
          successfulRequests: stats.successfulRequests,
          failedRequests: stats.failedRequests,
          endpoints: stats.endpoints,
          averageResponseTime: stats.averageResponseTime,
          periodStart: new Date(Date.now() - 86400000), // 24 hours ago
          periodEnd: new Date()
        }
      });
    } catch (error) {
      console.error('Error syncing usage to database:', error);
    }
  }
}

// Export singleton instance
export const apiKeyService = new ApiKeyService();

// Export middleware for convenience
export const requireApiKey = apiKeyService.authMiddleware();