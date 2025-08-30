import * as jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { redis as redisClient } from '../lib/redis';
import { logger } from './logger';

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  name?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
  tokenId: string;
}

export interface StoredToken {
  tokenId: string;
  userId: string;
  refreshToken: string;
  deviceId?: string;
  userAgent?: string;
  ipAddress?: string;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
}

class TokenService {
  private readonly ACCESS_TOKEN_EXPIRY = '15m';
  private readonly REFRESH_TOKEN_EXPIRY = '30d';
  private readonly ACCESS_TOKEN_EXPIRY_SECONDS = 15 * 60; // 15 minutes
  private readonly REFRESH_TOKEN_EXPIRY_SECONDS = 30 * 24 * 60 * 60; // 30 days
  private readonly TOKEN_PREFIX = 'refresh_token:';
  private readonly BLACKLIST_PREFIX = 'blacklist:';
  private readonly USER_TOKENS_PREFIX = 'user_tokens:';

  /**
   * Generate a new token pair (access + refresh tokens)
   */
  async generateTokenPair(
    payload: TokenPayload,
    deviceInfo?: { userAgent?: string; ipAddress?: string; deviceId?: string }
  ): Promise<TokenPair> {
    const tokenId = uuidv4();
    const jwtSecret = process.env.JWT_SECRET;
    const refreshSecret = process.env.JWT_REFRESH_SECRET || jwtSecret;

    if (!jwtSecret) {
      throw new Error('JWT_SECRET not configured');
    }

    // Generate access token
    const accessToken = jwt.sign(
      {
        ...payload,
        tokenId,
        type: 'access'
      },
      jwtSecret,
      { expiresIn: this.ACCESS_TOKEN_EXPIRY }
    );

    // Generate refresh token
    const refreshToken = jwt.sign(
      {
        userId: payload.userId,
        tokenId,
        type: 'refresh'
      },
      refreshSecret,
      { expiresIn: this.REFRESH_TOKEN_EXPIRY }
    );

    // Store refresh token in Redis
    await this.storeRefreshToken(tokenId, {
      tokenId,
      userId: payload.userId,
      refreshToken,
      deviceId: deviceInfo?.deviceId,
      userAgent: deviceInfo?.userAgent,
      ipAddress: deviceInfo?.ipAddress,
      createdAt: new Date(),
      lastUsedAt: new Date(),
      expiresAt: new Date(Date.now() + this.REFRESH_TOKEN_EXPIRY_SECONDS * 1000)
    });

    logger.info('Token pair generated', {
      userId: payload.userId,
      tokenId,
      deviceInfo
    });

    return {
      accessToken,
      refreshToken,
      accessTokenExpiresIn: this.ACCESS_TOKEN_EXPIRY_SECONDS,
      refreshTokenExpiresIn: this.REFRESH_TOKEN_EXPIRY_SECONDS,
      tokenId
    };
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshAccessToken(
    refreshToken: string,
    deviceInfo?: { userAgent?: string; ipAddress?: string }
  ): Promise<TokenPair> {
    const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
    
    if (!refreshSecret) {
      throw new Error('JWT refresh secret not configured');
    }

    // Verify refresh token
    let decoded: any;
    try {
      decoded = jwt.verify(refreshToken, refreshSecret);
    } catch (error) {
      logger.warn('Invalid refresh token', { error });
      throw new Error('Invalid refresh token');
    }

    if (decoded.type !== 'refresh') {
      throw new Error('Invalid token type');
    }

    // Check if token is blacklisted
    const isBlacklisted = await this.isTokenBlacklisted(decoded.tokenId);
    if (isBlacklisted) {
      logger.warn('Blacklisted token used', { tokenId: decoded.tokenId });
      throw new Error('Token has been revoked');
    }

    // Get stored token from Redis
    const storedToken = await this.getStoredToken(decoded.tokenId);
    if (!storedToken || storedToken.userId !== decoded.userId) {
      logger.warn('Token not found or user mismatch', { 
        tokenId: decoded.tokenId, 
        userId: decoded.userId 
      });
      throw new Error('Invalid refresh token');
    }

    // Update last used timestamp
    storedToken.lastUsedAt = new Date();
    if (deviceInfo?.userAgent) storedToken.userAgent = deviceInfo.userAgent;
    if (deviceInfo?.ipAddress) storedToken.ipAddress = deviceInfo.ipAddress;

    // Generate new token pair (rotation)
    const newTokenId = uuidv4();
    const jwtSecret = process.env.JWT_SECRET!;

    // Get user data for new token
    const { prisma } = await import('../lib/prisma');
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, role: true, name: true }
    });

    if (!user) {
      await this.revokeToken(decoded.tokenId, decoded.userId);
      throw new Error('User not found');
    }

    // Generate new access token
    const newAccessToken = jwt.sign(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        tokenId: newTokenId,
        type: 'access'
      },
      jwtSecret,
      { expiresIn: this.ACCESS_TOKEN_EXPIRY }
    );

    // Generate new refresh token
    const newRefreshToken = jwt.sign(
      {
        userId: user.id,
        tokenId: newTokenId,
        type: 'refresh'
      },
      refreshSecret,
      { expiresIn: this.REFRESH_TOKEN_EXPIRY }
    );

    // Revoke old token and store new one
    await this.revokeToken(decoded.tokenId, decoded.userId);
    await this.storeRefreshToken(newTokenId, {
      tokenId: newTokenId,
      userId: user.id,
      refreshToken: newRefreshToken,
      deviceId: storedToken.deviceId,
      userAgent: storedToken.userAgent,
      ipAddress: storedToken.ipAddress,
      createdAt: new Date(),
      lastUsedAt: new Date(),
      expiresAt: new Date(Date.now() + this.REFRESH_TOKEN_EXPIRY_SECONDS * 1000)
    });

    logger.info('Token refreshed', {
      userId: user.id,
      oldTokenId: decoded.tokenId,
      newTokenId
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      accessTokenExpiresIn: this.ACCESS_TOKEN_EXPIRY_SECONDS,
      refreshTokenExpiresIn: this.REFRESH_TOKEN_EXPIRY_SECONDS,
      tokenId: newTokenId
    };
  }

  /**
   * Verify access token and check blacklist
   */
  async verifyAccessToken(token: string): Promise<any> {
    const jwtSecret = process.env.JWT_SECRET;
    
    if (!jwtSecret) {
      throw new Error('JWT_SECRET not configured');
    }

    try {
      const decoded = jwt.verify(token, jwtSecret) as any;
      
      if (decoded.type !== 'access') {
        return null;
      }

      // Check if token is blacklisted
      if (decoded.tokenId) {
        const isBlacklisted = await this.isTokenBlacklisted(decoded.tokenId);
        if (isBlacklisted) {
          logger.warn('Blacklisted access token used', { tokenId: decoded.tokenId });
          return null;
        }
      }

      return decoded;
    } catch (error) {
      logger.warn('Invalid access token', { error });
      return null;
    }
  }

  /**
   * Revoke a specific token
   */
  async revokeToken(tokenId: string, userId: string): Promise<boolean> {
    try {
      // Add to blacklist
      const blacklistKey = `${this.BLACKLIST_PREFIX}${tokenId}`;
      await redisClient.setex(blacklistKey, this.REFRESH_TOKEN_EXPIRY_SECONDS, '1');

      // Remove from stored tokens
      const tokenKey = `${this.TOKEN_PREFIX}${userId}:${tokenId}`;
      await redisClient.del(tokenKey);

      // Remove from user's token list
      const userTokensKey = `${this.USER_TOKENS_PREFIX}${userId}`;
      await redisClient.srem(userTokensKey, tokenId);

      logger.info('Token revoked', { tokenId, userId });
      return true;
    } catch (error) {
      logger.error('Failed to revoke token', { error, tokenId, userId });
      return false;
    }
  }

  /**
   * Revoke all tokens for a user
   */
  async revokeAllUserTokens(userId: string): Promise<void> {
    try {
      // Get all user's token IDs
      const userTokensKey = `${this.USER_TOKENS_PREFIX}${userId}`;
      const tokenIds = await redisClient.smembers(userTokensKey);

      // Blacklist and delete each token
      for (const tokenId of tokenIds) {
        await this.revokeToken(tokenId, userId);
      }

      // Clear user's token list
      await redisClient.del(userTokensKey);

      logger.info('All user tokens revoked', { userId, count: tokenIds.length });
    } catch (error) {
      logger.error('Failed to revoke all user tokens', { error, userId });
      throw error;
    }
  }

  /**
   * Get all active tokens for a user
   */
  async getUserActiveTokens(userId: string): Promise<StoredToken[]> {
    try {
      const userTokensKey = `${this.USER_TOKENS_PREFIX}${userId}`;
      const tokenIds = await redisClient.smembers(userTokensKey);

      const activeTokens: StoredToken[] = [];
      for (const tokenId of tokenIds) {
        const token = await this.getStoredToken(tokenId);
        if (token && token.userId === userId) {
          activeTokens.push(token);
        }
      }

      return activeTokens;
    } catch (error) {
      logger.error('Failed to get user active tokens', { error, userId });
      return [];
    }
  }

  /**
   * Store refresh token in Redis
   */
  private async storeRefreshToken(tokenId: string, token: StoredToken): Promise<void> {
    try {
      const tokenKey = `${this.TOKEN_PREFIX}${token.userId}:${tokenId}`;
      const userTokensKey = `${this.USER_TOKENS_PREFIX}${token.userId}`;

      // Store token data
      await redisClient.setex(
        tokenKey,
        this.REFRESH_TOKEN_EXPIRY_SECONDS,
        JSON.stringify(token)
      );

      // Add to user's token list
      await redisClient.sadd(userTokensKey, tokenId);
      await redisClient.expire(userTokensKey, this.REFRESH_TOKEN_EXPIRY_SECONDS);
    } catch (error) {
      logger.error('Failed to store refresh token', { error, tokenId });
      throw error;
    }
  }

  /**
   * Get stored token from Redis
   */
  private async getStoredToken(tokenId: string): Promise<StoredToken | null> {
    try {
      // Search for token with wildcard (we don't know userId)
      const keys = await redisClient.keys(`${this.TOKEN_PREFIX}*:${tokenId}`);
      if (keys.length === 0) {
        return null;
      }

      const tokenData = await redisClient.get(keys[0]);
      if (!tokenData) {
        return null;
      }

      return JSON.parse(tokenData);
    } catch (error) {
      logger.error('Failed to get stored token', { error, tokenId });
      return null;
    }
  }

  /**
   * Check if token is blacklisted
   */
  private async isTokenBlacklisted(tokenId: string): Promise<boolean> {
    try {
      const blacklistKey = `${this.BLACKLIST_PREFIX}${tokenId}`;
      const exists = await redisClient.exists(blacklistKey);
      return exists === 1;
    } catch (error) {
      logger.error('Failed to check blacklist', { error, tokenId });
      // Fail safe - treat as not blacklisted
      return false;
    }
  }

  /**
   * Clean up expired tokens (maintenance task)
   */
  async cleanupExpiredTokens(): Promise<number> {
    try {
      let cleaned = 0;
      const allKeys = await redisClient.keys(`${this.TOKEN_PREFIX}*`);
      
      for (const key of allKeys) {
        const tokenData = await redisClient.get(key);
        if (tokenData) {
          const token = JSON.parse(tokenData) as StoredToken;
          if (new Date(token.expiresAt) < new Date()) {
            await redisClient.del(key);
            cleaned++;
          }
        }
      }

      logger.info('Expired tokens cleaned', { count: cleaned });
      return cleaned;
    } catch (error) {
      logger.error('Failed to cleanup expired tokens', { error });
      return 0;
    }
  }
}

export const tokenService = new TokenService();