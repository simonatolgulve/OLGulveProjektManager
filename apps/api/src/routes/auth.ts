import { Router } from 'express';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { handleApiError } from '../lib/api-response';
import { authenticateToken } from '../middleware/auth';
import { tokenService } from '../services/token-service';

const router = Router();

// Registration validation schema
const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters').optional(),
  role: z.enum(['USER', 'ADMIN', 'MANAGER']).default('USER').optional()
});

// Login validation schema
const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required')
});

// Verification schema (same as login)
const verifySchema = loginSchema;

/**
 * POST /api/auth/register
 * Register a new user
 */
router.post('/auth/register', async (req, res) => {
  try {
    // Validate request body
    const validatedData = registerSchema.parse(req.body);
    
    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: validatedData.email }
    });
    
    if (existingUser) {
      return res.status(409).json({
        error: 'Conflict',
        message: 'User with this email already exists',
        status: 409
      });
    }
    
    // Hash password with bcrypt (salt rounds = 10)
    const hashedPassword = await bcrypt.hash(validatedData.password, 10);
    
    // Create user in database
    const user = await prisma.user.create({
      data: {
        email: validatedData.email,
        password: hashedPassword,
        name: validatedData.name || null,
        role: validatedData.role || 'USER'
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true
      }
    });
    
    // Return user data (without password)
    res.status(201).json({
      message: 'User registered successfully',
      user
    });
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * POST /api/auth/login
 * Login with email and password to get JWT token
 */
router.post('/auth/login', async (req, res) => {
  try {
    // Validate request body
    const validatedData = loginSchema.parse(req.body);
    
    // Find user in database
    const user = await prisma.user.findUnique({
      where: { email: validatedData.email },
      select: {
        id: true,
        email: true,
        name: true,
        password: true,
        role: true
      }
    });
    
    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid credentials',
        status: 401
      });
    }
    
    // Verify password
    const isPasswordValid = await bcrypt.compare(validatedData.password, user.password);
    
    if (!isPasswordValid) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid credentials',
        status: 401
      });
    }
    
    // Extract device info from request
    const deviceInfo = {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip || req.connection.remoteAddress,
      deviceId: req.headers['x-device-id'] as string
    };

    // Generate token pair using the new token service
    const tokenPair = await tokenService.generateTokenPair(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
        name: user.name || undefined
      },
      deviceInfo
    );
    
    // Return user data (without password) and tokens
    const { password, ...userWithoutPassword } = user;
    res.json({
      message: 'Login successful',
      user: userWithoutPassword,
      accessToken: tokenPair.accessToken,
      refreshToken: tokenPair.refreshToken,
      accessTokenExpiresIn: tokenPair.accessTokenExpiresIn,
      refreshTokenExpiresIn: tokenPair.refreshTokenExpiresIn,
      tokenId: tokenPair.tokenId,
      // Keep backward compatibility
      token: tokenPair.accessToken,
      expiresIn: tokenPair.accessTokenExpiresIn
    });
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * POST /api/auth/validate
 * Validate user credentials (used for testing)
 */
router.post('/auth/validate', async (req, res) => {
  try {
    // Validate request body
    const validatedData = loginSchema.parse(req.body);
    
    // Find user in database
    const user = await prisma.user.findUnique({
      where: { email: validatedData.email },
      select: {
        id: true,
        email: true,
        name: true,
        password: true,
        role: true
      }
    });
    
    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid credentials',
        status: 401
      });
    }
    
    // Verify password
    const isPasswordValid = await bcrypt.compare(validatedData.password, user.password);
    
    if (!isPasswordValid) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid credentials',
        status: 401
      });
    }
    
    // Return user data (without password)
    const { password, ...userWithoutPassword } = user;
    res.json({
      message: 'Credentials valid',
      user: userWithoutPassword
    });
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * GET /api/auth/users
 * Get all users (admin only - for testing)
 */
router.get('/auth/users', async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    });
    
    res.json(users);
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * DELETE /api/auth/users/:id
 * Delete a user (admin only - for testing)
 */
router.delete('/auth/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Check if user exists
    const user = await prisma.user.findUnique({
      where: { id }
    });
    
    if (!user) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'User not found',
        status: 404
      });
    }
    
    // Delete user
    await prisma.user.delete({
      where: { id }
    });
    
    res.json({
      message: 'User deleted successfully'
    });
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * GET /api/auth/me
 * Get current user from JWT token
 */
router.get('/auth/me', authenticateToken, async (req, res) => {
  try {
    // Get user ID from JWT (added by authenticateToken middleware)
    const userId = (req as any).user?.id;
    
    if (!userId) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid token',
        status: 401
      });
    }
    
    // Get user from database
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true
      }
    });
    
    if (!user) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'User not found',
        status: 404
      });
    }
    
    res.json(user);
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * POST /api/auth/refresh
 * Refresh access token using refresh token
 */
router.post('/auth/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    
    if (!refreshToken) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Refresh token is required',
        status: 400
      });
    }

    // Extract device info
    const deviceInfo = {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip || req.connection.remoteAddress
    };

    // Refresh the token using the token service
    const newTokenPair = await tokenService.refreshAccessToken(refreshToken, deviceInfo);
    
    res.json({
      message: 'Token refreshed successfully',
      accessToken: newTokenPair.accessToken,
      refreshToken: newTokenPair.refreshToken,
      accessTokenExpiresIn: newTokenPair.accessTokenExpiresIn,
      refreshTokenExpiresIn: newTokenPair.refreshTokenExpiresIn,
      tokenId: newTokenPair.tokenId,
      // Keep backward compatibility
      token: newTokenPair.accessToken,
      expiresIn: newTokenPair.accessTokenExpiresIn
    });
  } catch (error) {
    console.error('Token refresh error:', error);
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or expired refresh token',
      status: 401
    });
  }
});

/**
 * POST /api/auth/logout
 * Logout and revoke current refresh token
 */
router.post('/auth/logout', authenticateToken, async (req, res) => {
  try {
    const user = (req as any).user;
    
    if (user?.tokenId) {
      // Revoke the specific token
      await tokenService.revokeToken(user.tokenId, user.id);
    }

    res.json({
      message: 'Logout successful'
    });
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * POST /api/auth/logout-all
 * Logout from all devices by revoking all refresh tokens
 */
router.post('/auth/logout-all', authenticateToken, async (req, res) => {
  try {
    const user = (req as any).user;
    
    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid token',
        status: 401
      });
    }

    // Revoke all tokens for the user
    await tokenService.revokeAllUserTokens(user.id);

    res.json({
      message: 'Logged out from all devices successfully'
    });
  } catch (error) {
    handleApiError(res, error);
  }
});

/**
 * POST /api/auth/verify
 * Verify user credentials for NextAuth
 */
router.post('/auth/verify', async (req, res) => {
  try {
    // Validate request body
    const { email, password } = verifySchema.parse(req.body);

    // Find user in database
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        password: true,
        role: true,
      }
    });

    if (!user) {
      return res.status(401).json({
        error: 'Invalid credentials',
        message: 'User not found'
      });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    
    if (!isPasswordValid) {
      return res.status(401).json({
        error: 'Invalid credentials',
        message: 'Invalid password'
      });
    }

    // Return user without password
    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
  } catch (error) {
    handleApiError(res, error);
  }
});

export default router;