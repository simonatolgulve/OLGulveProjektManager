import { redisPool } from '../lib/redis-cluster';
import { User, UserRole } from '@prisma/client';

interface SessionData {
  userId: string;
  email: string;
  name: string | null;
  role: UserRole;
  loginTime: Date;
  lastActivity: Date;
  ipAddress?: string;
  userAgent?: string;
  permissions?: string[];
  preferences?: Record<string, any>;
}

interface AuthTokenData {
  sessionId: string;
  userId: string;
  tokenType: 'access' | 'refresh';
  expiresAt: Date;
  issuedAt: Date;
  scope?: string[];
}

export class SessionCacheService {
  private readonly SESSION_PREFIX = 'session:';
  private readonly USER_SESSIONS_PREFIX = 'user:sessions:';
  private readonly TOKEN_PREFIX = 'token:';
  private readonly ACTIVE_USERS_SET = 'active:users';
  private readonly SESSION_COUNTER = 'stats:session:count';
  
  // TTL configurations (in seconds)
  private readonly SESSION_TTL = 24 * 60 * 60; // 24 hours
  private readonly TOKEN_TTL = 15 * 60; // 15 minutes for access tokens
  private readonly REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60; // 7 days
  private readonly USER_SESSIONS_TTL = 30 * 24 * 60 * 60; // 30 days

  /**
   * Create a new session in cache
   */
  async createSession(sessionId: string, sessionData: SessionData): Promise<boolean> {
    try {
      const pipeline = await redisPool.multi();
      const sessionKey = `${this.SESSION_PREFIX}${sessionId}`;
      const userSessionsKey = `${this.USER_SESSIONS_PREFIX}${sessionData.userId}`;

      // Store session data
      pipeline.hset(sessionKey, {
        userId: sessionData.userId,
        email: sessionData.email,
        name: sessionData.name || '',
        role: sessionData.role,
        loginTime: sessionData.loginTime.toISOString(),
        lastActivity: sessionData.lastActivity.toISOString(),
        ipAddress: sessionData.ipAddress || '',
        userAgent: sessionData.userAgent || '',
        permissions: JSON.stringify(sessionData.permissions || []),
        preferences: JSON.stringify(sessionData.preferences || {}),
      });

      // Set session expiration
      pipeline.expire(sessionKey, this.SESSION_TTL);

      // Add session to user's session set
      pipeline.sadd(userSessionsKey, sessionId);
      pipeline.expire(userSessionsKey, this.USER_SESSIONS_TTL);

      // Add user to active users set
      pipeline.sadd(this.ACTIVE_USERS_SET, sessionData.userId);

      // Increment session counter
      pipeline.incr(this.SESSION_COUNTER);

      await pipeline.exec();

      console.log(`✅ Session created: ${sessionId} for user: ${sessionData.userId}`);
      return true;
    } catch (error) {
      console.error('❌ Error creating session:', error);
      return false;
    }
  }

  /**
   * Retrieve session data from cache
   */
  async getSession(sessionId: string): Promise<SessionData | null> {
    try {
      const sessionKey = `${this.SESSION_PREFIX}${sessionId}`;
      const sessionHash = await redisPool.hgetall(sessionKey);

      if (!sessionHash || Object.keys(sessionHash).length === 0) {
        return null;
      }

      // Update last activity
      await this.updateLastActivity(sessionId);

      return {
        userId: sessionHash.userId,
        email: sessionHash.email,
        name: sessionHash.name || null,
        role: sessionHash.role as UserRole,
        loginTime: new Date(sessionHash.loginTime),
        lastActivity: new Date(sessionHash.lastActivity),
        ipAddress: sessionHash.ipAddress,
        userAgent: sessionHash.userAgent,
        permissions: JSON.parse(sessionHash.permissions || '[]'),
        preferences: JSON.parse(sessionHash.preferences || '{}'),
      };
    } catch (error) {
      console.error(`❌ Error getting session ${sessionId}:`, error);
      return null;
    }
  }

  /**
   * Update session's last activity timestamp
   */
  async updateLastActivity(sessionId: string): Promise<boolean> {
    try {
      const sessionKey = `${this.SESSION_PREFIX}${sessionId}`;
      const exists = await redisPool.exists(sessionKey);
      
      if (!exists) {
        return false;
      }

      const pipeline = await redisPool.multi();
      pipeline.hset(sessionKey, 'lastActivity', new Date().toISOString());
      pipeline.expire(sessionKey, this.SESSION_TTL); // Refresh TTL
      
      await pipeline.exec();
      return true;
    } catch (error) {
      console.error(`❌ Error updating last activity for session ${sessionId}:`, error);
      return false;
    }
  }

  /**
   * Invalidate a specific session
   */
  async invalidateSession(sessionId: string): Promise<boolean> {
    try {
      const sessionKey = `${this.SESSION_PREFIX}${sessionId}`;
      
      // Get session data to find userId
      const sessionData = await this.getSession(sessionId);
      
      if (sessionData) {
        const userSessionsKey = `${this.USER_SESSIONS_PREFIX}${sessionData.userId}`;
        
        const pipeline = await redisPool.multi();
        
        // Remove session
        pipeline.del(sessionKey);
        
        // Remove from user's session set
        pipeline.srem(userSessionsKey, sessionId);
        
        // Check if user has other active sessions
        pipeline.scard(userSessionsKey);
        
        const results = await pipeline.exec();
        const remainingSessions = results?.[2]?.[1] as number;
        
        // If no more sessions, remove from active users
        if (remainingSessions === 0) {
          await redisPool.srem(this.ACTIVE_USERS_SET, sessionData.userId);
        }
      } else {
        // Just delete the session key if we can't get session data
        await redisPool.del(sessionKey);
      }

      console.log(`✅ Session invalidated: ${sessionId}`);
      return true;
    } catch (error) {
      console.error(`❌ Error invalidating session ${sessionId}:`, error);
      return false;
    }
  }

  /**
   * Invalidate all sessions for a user
   */
  async invalidateUserSessions(userId: string): Promise<number> {
    try {
      const userSessionsKey = `${this.USER_SESSIONS_PREFIX}${userId}`;
      const sessionIds = await redisPool.smembers(userSessionsKey);
      
      if (sessionIds.length === 0) {
        return 0;
      }

      const pipeline = await redisPool.multi();
      
      // Delete all session keys
      for (const sessionId of sessionIds) {
        pipeline.del(`${this.SESSION_PREFIX}${sessionId}`);
      }
      
      // Delete user sessions set
      pipeline.del(userSessionsKey);
      
      // Remove user from active users
      pipeline.srem(this.ACTIVE_USERS_SET, userId);
      
      await pipeline.exec();

      console.log(`✅ ${sessionIds.length} sessions invalidated for user: ${userId}`);
      return sessionIds.length;
    } catch (error) {
      console.error(`❌ Error invalidating sessions for user ${userId}:`, error);
      return 0;
    }
  }

  /**
   * Get all active sessions for a user
   */
  async getUserSessions(userId: string): Promise<string[]> {
    try {
      const userSessionsKey = `${this.USER_SESSIONS_PREFIX}${userId}`;
      return await redisPool.smembers(userSessionsKey);
    } catch (error) {
      console.error(`❌ Error getting sessions for user ${userId}:`, error);
      return [];
    }
  }

  /**
   * Store authentication token
   */
  async storeToken(token: string, tokenData: AuthTokenData): Promise<boolean> {
    try {
      const tokenKey = `${this.TOKEN_PREFIX}${token}`;
      const ttl = tokenData.tokenType === 'access' ? this.TOKEN_TTL : this.REFRESH_TOKEN_TTL;

      await redisPool.setJSON(tokenKey, tokenData, ttl);
      
      console.log(`✅ Token stored: ${tokenData.tokenType} for user: ${tokenData.userId}`);
      return true;
    } catch (error) {
      console.error('❌ Error storing token:', error);
      return false;
    }
  }

  /**
   * Retrieve and validate token
   */
  async getToken(token: string): Promise<AuthTokenData | null> {
    try {
      const tokenKey = `${this.TOKEN_PREFIX}${token}`;
      const tokenData = await redisPool.getJSON<AuthTokenData>(tokenKey);
      
      if (!tokenData) {
        return null;
      }

      // Check if token is expired
      if (new Date(tokenData.expiresAt) < new Date()) {
        await redisPool.del(tokenKey);
        return null;
      }

      return tokenData;
    } catch (error) {
      console.error(`❌ Error getting token:`, error);
      return null;
    }
  }

  /**
   * Invalidate a token
   */
  async invalidateToken(token: string): Promise<boolean> {
    try {
      const tokenKey = `${this.TOKEN_PREFIX}${token}`;
      const deleted = await redisPool.del(tokenKey);
      return deleted > 0;
    } catch (error) {
      console.error('❌ Error invalidating token:', error);
      return false;
    }
  }

  /**
   * Get active users count
   */
  async getActiveUsersCount(): Promise<number> {
    try {
      return await redisPool.scard(this.ACTIVE_USERS_SET);
    } catch (error) {
      console.error('❌ Error getting active users count:', error);
      return 0;
    }
  }

  /**
   * Get list of active users
   */
  async getActiveUsers(): Promise<string[]> {
    try {
      return await redisPool.smembers(this.ACTIVE_USERS_SET);
    } catch (error) {
      console.error('❌ Error getting active users:', error);
      return [];
    }
  }

  /**
   * Clean up expired sessions (housekeeping)
   */
  async cleanupExpiredSessions(): Promise<number> {
    try {
      let cleaned = 0;
      const activeUsers = await this.getActiveUsers();

      for (const userId of activeUsers) {
        const userSessionsKey = `${this.USER_SESSIONS_PREFIX}${userId}`;
        const sessionIds = await redisPool.smembers(userSessionsKey);
        
        for (const sessionId of sessionIds) {
          const sessionKey = `${this.SESSION_PREFIX}${sessionId}`;
          const exists = await redisPool.exists(sessionKey);
          
          if (!exists) {
            // Session expired, clean up references
            await redisPool.srem(userSessionsKey, sessionId);
            cleaned++;
          }
        }

        // Check if user has any remaining sessions
        const remainingSessions = await redisPool.scard(userSessionsKey);
        if (remainingSessions === 0) {
          await redisPool.srem(this.ACTIVE_USERS_SET, userId);
          await redisPool.del(userSessionsKey);
        }
      }

      if (cleaned > 0) {
        console.log(`🧹 Cleaned up ${cleaned} expired session references`);
      }

      return cleaned;
    } catch (error) {
      console.error('❌ Error cleaning up expired sessions:', error);
      return 0;
    }
  }

  /**
   * Get session statistics
   */
  async getSessionStats(): Promise<{
    totalSessions: number;
    activeUsers: number;
    averageSessionsPerUser: number;
  }> {
    try {
      const [totalSessions, activeUsers] = await Promise.all([
        redisPool.get(this.SESSION_COUNTER).then(count => parseInt(count || '0')),
        this.getActiveUsersCount(),
      ]);

      const averageSessionsPerUser = activeUsers > 0 ? 
        Math.round((totalSessions / activeUsers) * 100) / 100 : 0;

      return {
        totalSessions,
        activeUsers,
        averageSessionsPerUser,
      };
    } catch (error) {
      console.error('❌ Error getting session stats:', error);
      return {
        totalSessions: 0,
        activeUsers: 0,
        averageSessionsPerUser: 0,
      };
    }
  }

  /**
   * Reset session counter (for maintenance)
   */
  async resetSessionCounter(): Promise<void> {
    try {
      await redisPool.del(this.SESSION_COUNTER);
      console.log('🔄 Session counter reset');
    } catch (error) {
      console.error('❌ Error resetting session counter:', error);
    }
  }

  /**
   * Check if user is currently online
   */
  async isUserOnline(userId: string): Promise<boolean> {
    try {
      const isMember = await redisPool.sismember(this.ACTIVE_USERS_SET, userId);
      return isMember === 1;
    } catch (error) {
      console.error(`❌ Error checking if user ${userId} is online:`, error);
      return false;
    }
  }

  /**
   * Store user preferences in cache
   */
  async updateUserPreferences(sessionId: string, preferences: Record<string, any>): Promise<boolean> {
    try {
      const sessionKey = `${this.SESSION_PREFIX}${sessionId}`;
      const exists = await redisPool.exists(sessionKey);
      
      if (!exists) {
        return false;
      }

      await redisPool.hset(sessionKey, 'preferences', JSON.stringify(preferences));
      return true;
    } catch (error) {
      console.error(`❌ Error updating preferences for session ${sessionId}:`, error);
      return false;
    }
  }

  /**
   * Extend session TTL (for keep-alive)
   */
  async extendSession(sessionId: string): Promise<boolean> {
    try {
      const sessionKey = `${this.SESSION_PREFIX}${sessionId}`;
      const extended = await redisPool.expire(sessionKey, this.SESSION_TTL);
      return extended === 1;
    } catch (error) {
      console.error(`❌ Error extending session ${sessionId}:`, error);
      return false;
    }
  }
}

// Export singleton instance
export const sessionCache = new SessionCacheService();