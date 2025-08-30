import { redisPool } from '../lib/redis-cluster';
import { Document, DocumentStatus } from '@prisma/client';
import crypto from 'crypto';

interface DocumentMetadata {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  path: string;
  status: DocumentStatus;
  uploadedAt: Date;
  lastAccessed: Date;
  accessCount: number;
  projectId?: string;
  leadId?: string;
  caseId?: string;
  userId: string;
  tags?: string[];
  processingStatus?: {
    ocr?: boolean;
    roomDetection?: boolean;
    objectDetection?: boolean;
    measurements?: boolean;
  };
  thumbnailUrl?: string;
  checksum?: string;
}

interface DocumentAccessPattern {
  documentId: string;
  accessFrequency: number;
  lastAccessTime: Date;
  averageLoadTime: number;
  peakHours: number[];
}

export class DocumentCacheService {
  private readonly DOCUMENT_META_PREFIX = 'doc:meta:';
  private readonly DOCUMENT_ACCESS_PREFIX = 'doc:access:';
  private readonly DOCUMENT_HOT_SET = 'doc:hot:';
  private readonly DOCUMENT_RECENT_SET = 'doc:recent:';
  private readonly DOCUMENT_STATS_PREFIX = 'doc:stats:';
  
  // TTL configurations (in seconds)
  private readonly METADATA_TTL = 30 * 60; // 30 minutes
  private readonly HOT_DOCUMENT_TTL = 60 * 60; // 1 hour
  private readonly RECENT_DOCUMENT_TTL = 15 * 60; // 15 minutes
  private readonly ACCESS_PATTERN_TTL = 24 * 60 * 60; // 24 hours
  
  // Cache warming configuration
  private readonly HOT_DOCUMENTS_THRESHOLD = 10; // Access count threshold for hot documents
  private readonly WARM_CACHE_SIZE = 100; // Number of documents to keep warm
  
  /**
   * Store document metadata in cache
   */
  async cacheDocumentMetadata(document: DocumentMetadata): Promise<boolean> {
    try {
      const metaKey = `${this.DOCUMENT_META_PREFIX}${document.id}`;
      const success = await redisPool.setJSON(metaKey, document, this.METADATA_TTL);
      
      if (success) {
        // Track in recent documents
        await this.trackRecentDocument(document.id);
        
        console.log(`✅ Document metadata cached: ${document.id} - ${document.name}`);
      }
      
      return success === 'OK';
    } catch (error) {
      console.error(`❌ Error caching document metadata for ${document.id}:`, error);
      return false;
    }
  }
  
  /**
   * Get document metadata from cache
   */
  async getDocumentMetadata(documentId: string): Promise<DocumentMetadata | null> {
    try {
      const metaKey = `${this.DOCUMENT_META_PREFIX}${documentId}`;
      const metadata = await redisPool.getJSON<DocumentMetadata>(metaKey);
      
      if (metadata) {
        // Update access statistics
        await this.trackDocumentAccess(documentId);
        
        // Update last accessed time
        metadata.lastAccessed = new Date();
        metadata.accessCount = (metadata.accessCount || 0) + 1;
        
        // Re-cache with updated access info
        await redisPool.setJSON(metaKey, metadata, this.METADATA_TTL);
        
        console.log(`🎯 Document metadata cache hit: ${documentId}`);
      }
      
      return metadata;
    } catch (error) {
      console.error(`❌ Error getting document metadata for ${documentId}:`, error);
      return null;
    }
  }
  
  /**
   * Batch cache document metadata
   */
  async batchCacheDocuments(documents: DocumentMetadata[]): Promise<number> {
    try {
      const pipeline = await redisPool.multi();
      let cached = 0;
      
      for (const document of documents) {
        const metaKey = `${this.DOCUMENT_META_PREFIX}${document.id}`;
        pipeline.setJSON(metaKey, document, this.METADATA_TTL);
        cached++;
      }
      
      await pipeline.exec();
      
      console.log(`✅ Batch cached ${cached} document metadata entries`);
      return cached;
    } catch (error) {
      console.error('❌ Error batch caching documents:', error);
      return 0;
    }
  }
  
  /**
   * Track document access for hot document detection
   */
  private async trackDocumentAccess(documentId: string): Promise<void> {
    try {
      const accessKey = `${this.DOCUMENT_ACCESS_PREFIX}${documentId}`;
      const now = Date.now();
      const hour = new Date().getHours();
      
      const pipeline = await redisPool.multi();
      
      // Increment access counter
      pipeline.hincrby(accessKey, 'access_count', 1);
      pipeline.hset(accessKey, 'last_access', now.toString());
      
      // Track peak hours
      pipeline.hincrby(accessKey, `hour_${hour}`, 1);
      
      // Set TTL
      pipeline.expire(accessKey, this.ACCESS_PATTERN_TTL);
      
      const results = await pipeline.exec();
      const accessCount = results?.[0]?.[1] as number;
      
      // Check if document should be marked as hot
      if (accessCount >= this.HOT_DOCUMENTS_THRESHOLD) {
        await this.markAsHotDocument(documentId);
      }
    } catch (error) {
      console.error(`❌ Error tracking document access for ${documentId}:`, error);
    }
  }
  
  /**
   * Mark document as hot (frequently accessed)
   */
  private async markAsHotDocument(documentId: string): Promise<void> {
    try {
      const score = Date.now();
      await redisPool.zadd(this.DOCUMENT_HOT_SET, score, documentId);
      
      // Keep only top N hot documents
      await redisPool.zremrangebyrank(this.DOCUMENT_HOT_SET, 0, -this.WARM_CACHE_SIZE - 1);
      
      console.log(`🔥 Document marked as hot: ${documentId}`);
    } catch (error) {
      console.error(`❌ Error marking document as hot: ${documentId}:`, error);
    }
  }
  
  /**
   * Track recently accessed document
   */
  private async trackRecentDocument(documentId: string): Promise<void> {
    try {
      const score = Date.now();
      await redisPool.zadd(this.DOCUMENT_RECENT_SET, score, documentId);
      
      // Keep only recent documents (last 15 minutes)
      const cutoffTime = Date.now() - (this.RECENT_DOCUMENT_TTL * 1000);
      await redisPool.zremrangebyscore(this.DOCUMENT_RECENT_SET, '-inf', cutoffTime);
    } catch (error) {
      console.error(`❌ Error tracking recent document ${documentId}:`, error);
    }
  }
  
  /**
   * Get hot documents (frequently accessed)
   */
  async getHotDocuments(limit: number = 20): Promise<string[]> {
    try {
      return await redisPool.zrevrange(this.DOCUMENT_HOT_SET, 0, limit - 1);
    } catch (error) {
      console.error('❌ Error getting hot documents:', error);
      return [];
    }
  }
  
  /**
   * Get recently accessed documents
   */
  async getRecentDocuments(limit: number = 50): Promise<string[]> {
    try {
      return await redisPool.zrevrange(this.DOCUMENT_RECENT_SET, 0, limit - 1);
    } catch (error) {
      console.error('❌ Error getting recent documents:', error);
      return [];
    }
  }
  
  /**
   * Warm cache with frequently accessed documents
   */
  async warmCache(fetchDocumentsFn: (ids: string[]) => Promise<DocumentMetadata[]>): Promise<void> {
    try {
      console.log('🔥 Starting cache warming...');
      
      // Get hot documents
      const hotDocumentIds = await this.getHotDocuments(this.WARM_CACHE_SIZE);
      
      if (hotDocumentIds.length === 0) {
        console.log('📊 No hot documents to warm up');
        return;
      }
      
      // Fetch actual document data
      const documents = await fetchDocumentsFn(hotDocumentIds);
      
      // Cache all documents
      const cached = await this.batchCacheDocuments(documents);
      
      console.log(`🔥 Cache warmed with ${cached} hot documents`);
    } catch (error) {
      console.error('❌ Error warming cache:', error);
    }
  }
  
  /**
   * Get document access patterns
   */
  async getAccessPattern(documentId: string): Promise<DocumentAccessPattern | null> {
    try {
      const accessKey = `${this.DOCUMENT_ACCESS_PREFIX}${documentId}`;
      const accessData = await redisPool.hgetall(accessKey);
      
      if (Object.keys(accessData).length === 0) {
        return null;
      }
      
      // Calculate peak hours
      const peakHours: number[] = [];
      for (let hour = 0; hour < 24; hour++) {
        const count = parseInt(accessData[`hour_${hour}`] || '0');
        if (count > 0) {
          peakHours.push(hour);
        }
      }
      
      // Sort peak hours by access count
      peakHours.sort((a, b) => {
        const countA = parseInt(accessData[`hour_${a}`] || '0');
        const countB = parseInt(accessData[`hour_${b}`] || '0');
        return countB - countA;
      });
      
      return {
        documentId,
        accessFrequency: parseInt(accessData.access_count || '0'),
        lastAccessTime: new Date(parseInt(accessData.last_access || '0')),
        averageLoadTime: parseFloat(accessData.avg_load_time || '0'),
        peakHours: peakHours.slice(0, 3), // Top 3 peak hours
      };
    } catch (error) {
      console.error(`❌ Error getting access pattern for ${documentId}:`, error);
      return null;
    }
  }
  
  /**
   * Invalidate document cache
   */
  async invalidateDocument(documentId: string): Promise<boolean> {
    try {
      const keys = [
        `${this.DOCUMENT_META_PREFIX}${documentId}`,
        `${this.DOCUMENT_ACCESS_PREFIX}${documentId}`,
      ];
      
      const deleted = await redisPool.del(keys);
      
      // Remove from hot and recent sets
      await redisPool.zrem(this.DOCUMENT_HOT_SET, documentId);
      await redisPool.zrem(this.DOCUMENT_RECENT_SET, documentId);
      
      console.log(`🗑️ Invalidated cache for document: ${documentId}`);
      return deleted > 0;
    } catch (error) {
      console.error(`❌ Error invalidating document ${documentId}:`, error);
      return false;
    }
  }
  
  /**
   * Batch invalidate documents
   */
  async batchInvalidateDocuments(documentIds: string[]): Promise<number> {
    try {
      const keys: string[] = [];
      
      for (const id of documentIds) {
        keys.push(`${this.DOCUMENT_META_PREFIX}${id}`);
        keys.push(`${this.DOCUMENT_ACCESS_PREFIX}${id}`);
      }
      
      const deleted = await redisPool.del(keys);
      
      // Remove from sets
      if (documentIds.length > 0) {
        await redisPool.zrem(this.DOCUMENT_HOT_SET, ...documentIds);
        await redisPool.zrem(this.DOCUMENT_RECENT_SET, ...documentIds);
      }
      
      console.log(`🗑️ Batch invalidated ${deleted} document cache entries`);
      return deleted;
    } catch (error) {
      console.error('❌ Error batch invalidating documents:', error);
      return 0;
    }
  }
  
  /**
   * Get cache statistics for documents
   */
  async getCacheStats(): Promise<{
    totalCached: number;
    hotDocuments: number;
    recentDocuments: number;
    averageAccessCount: number;
    topDocuments: Array<{ id: string; accessCount: number }>;
  }> {
    try {
      const [metaKeys, hotCount, recentCount] = await Promise.all([
        redisPool.keys(`${this.DOCUMENT_META_PREFIX}*`),
        redisPool.zcard(this.DOCUMENT_HOT_SET),
        redisPool.zcard(this.DOCUMENT_RECENT_SET),
      ]);
      
      // Get top accessed documents
      const hotDocIds = await this.getHotDocuments(5);
      const topDocuments = [];
      
      for (const docId of hotDocIds) {
        const accessKey = `${this.DOCUMENT_ACCESS_PREFIX}${docId}`;
        const accessCount = await redisPool.hget(accessKey, 'access_count');
        
        topDocuments.push({
          id: docId,
          accessCount: parseInt(accessCount || '0'),
        });
      }
      
      // Calculate average access count
      let totalAccessCount = 0;
      let documentCount = 0;
      
      const accessKeys = await redisPool.keys(`${this.DOCUMENT_ACCESS_PREFIX}*`);
      for (const key of accessKeys.slice(0, 100)) { // Sample first 100
        const count = await redisPool.hget(key, 'access_count');
        if (count) {
          totalAccessCount += parseInt(count);
          documentCount++;
        }
      }
      
      const averageAccessCount = documentCount > 0 ? 
        Math.round(totalAccessCount / documentCount) : 0;
      
      return {
        totalCached: metaKeys.length,
        hotDocuments: hotCount,
        recentDocuments: recentCount,
        averageAccessCount,
        topDocuments,
      };
    } catch (error) {
      console.error('❌ Error getting document cache stats:', error);
      return {
        totalCached: 0,
        hotDocuments: 0,
        recentDocuments: 0,
        averageAccessCount: 0,
        topDocuments: [],
      };
    }
  }
  
  /**
   * Prefetch related documents
   */
  async prefetchRelatedDocuments(
    documentId: string,
    fetchRelatedFn: (id: string) => Promise<string[]>
  ): Promise<number> {
    try {
      const relatedIds = await fetchRelatedFn(documentId);
      
      if (relatedIds.length === 0) {
        return 0;
      }
      
      // Check which documents are not in cache
      const uncachedIds: string[] = [];
      
      for (const id of relatedIds) {
        const exists = await redisPool.exists(`${this.DOCUMENT_META_PREFIX}${id}`);
        if (exists === 0) {
          uncachedIds.push(id);
        }
      }
      
      console.log(`📥 Prefetching ${uncachedIds.length} related documents for ${documentId}`);
      
      // Prefetch logic would go here (fetching from database)
      // This is a placeholder for the actual implementation
      
      return uncachedIds.length;
    } catch (error) {
      console.error(`❌ Error prefetching related documents for ${documentId}:`, error);
      return 0;
    }
  }
  
  /**
   * Clear all document cache
   */
  async clearAllCache(): Promise<number> {
    try {
      const patterns = [
        `${this.DOCUMENT_META_PREFIX}*`,
        `${this.DOCUMENT_ACCESS_PREFIX}*`,
        `${this.DOCUMENT_STATS_PREFIX}*`,
      ];
      
      let totalDeleted = 0;
      
      for (const pattern of patterns) {
        const keys = await redisPool.keys(pattern);
        if (keys.length > 0) {
          const deleted = await redisPool.del(keys);
          totalDeleted += deleted;
        }
      }
      
      // Clear sets
      await redisPool.del([this.DOCUMENT_HOT_SET, this.DOCUMENT_RECENT_SET]);
      totalDeleted += 2;
      
      console.log(`🗑️ Cleared ${totalDeleted} document cache entries`);
      return totalDeleted;
    } catch (error) {
      console.error('❌ Error clearing document cache:', error);
      return 0;
    }
  }
}

// Export singleton instance
export const documentCache = new DocumentCacheService();