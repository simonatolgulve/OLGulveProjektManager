import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma';
import { sendError } from '../lib/api-response';
import { tokenService } from '../services/token-service';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
    name?: string;
    tokenId?: string;
  };
}

/**
 * Middleware to authenticate JWT tokens
 */
export async function authenticateToken(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return sendError(res, 'Authentication Error', 'Access token required', 401);
    }

    // Use token service to verify token (includes blacklist checking)
    const decoded = await tokenService.verifyAccessToken(token);

    if (!decoded) {
      return sendError(res, 'Authentication Error', 'Invalid or expired token', 401);
    }

    // Get user from database to ensure they still exist and get latest info
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true
      }
    });

    if (!user) {
      // If user doesn't exist, revoke all their tokens
      if (decoded.tokenId) {
        await tokenService.revokeAllUserTokens(decoded.userId);
      }
      return sendError(res, 'Authentication Error', 'Invalid token - user not found', 401);
    }

    // Add user to request object
    (req as AuthenticatedRequest).user = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name || undefined,
      tokenId: decoded.tokenId
    };

    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return sendError(res, 'Authentication Error', 'Invalid token', 401);
    }
    if (error.name === 'TokenExpiredError') {
      return sendError(res, 'Authentication Error', 'Token expired', 401);
    }
    
    console.error('Authentication middleware error:', error);
    return sendError(res, 'Authentication Error', 'Token verification failed', 401);
  }
}

/**
 * Middleware to require admin role
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = (req as AuthenticatedRequest).user;
  
  if (!user) {
    return sendError(res, 'Authentication Error', 'Authentication required', 401);
  }
  
  if (user.role !== 'ADMIN') {
    return sendError(res, 'Authorization Error', 'Admin access required', 403);
  }
  
  next();
}

/**
 * Middleware to require admin or manager role
 */
export function requireManagerOrAdmin(req: Request, res: Response, next: NextFunction) {
  const user = (req as AuthenticatedRequest).user;
  
  if (!user) {
    return sendError(res, 'Authentication Error', 'Authentication required', 401);
  }
  
  if (user.role !== 'ADMIN' && user.role !== 'MANAGER') {
    return sendError(res, 'Authorization Error', 'Manager or Admin access required', 403);
  }
  
  next();
}

/**
 * Optional authentication middleware - doesn't fail if no token provided
 */
export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      return next(); // Continue without authentication
    }

    const JWT_SECRET = process.env.JWT_SECRET;
    if (!JWT_SECRET) {
      // Skip verification if no token, just continue without auth
      return next();
    }
    const decoded = jwt.verify(token, JWT_SECRET) as any;

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true
      }
    });

    if (user) {
      (req as AuthenticatedRequest).user = {
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name || undefined
      };
    }

    next();
  } catch (error) {
    // If token is invalid, just continue without authentication
    next();
  }
}

/**
 * Alias for authenticateToken - used in some routes
 */
export const requireAuth = authenticateToken;

/**
 * Middleware to check if user owns a resource or is admin
 */
export function requireOwnerOrAdmin(resourceUserIdField: string = 'userId') {
  return async (req: Request, res: Response, next: NextFunction) => {
    const user = (req as AuthenticatedRequest).user;
    
    if (!user) {
      return sendError(res, 'Authentication Error', 'Authentication required', 401);
    }
    
    // Admin can access everything
    if (user.role === 'ADMIN') {
      return next();
    }
    
    // Check if user owns the resource
    const resourceUserId = req.body[resourceUserIdField] || req.params[resourceUserIdField];
    
    if (resourceUserId && resourceUserId === user.id) {
      return next();
    }
    
    return sendError(res, 'Authorization Error', 'You can only access your own resources', 403);
  };
}

/**
 * Middleware to check specific role requirements
 */
export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as AuthenticatedRequest).user;
    
    if (!user) {
      return sendError(res, 'Authentication Error', 'Authentication required', 401);
    }
    
    if (!roles.includes(user.role)) {
      return sendError(res, 'Authorization Error', `One of these roles is required: ${roles.join(', ')}`, 403);
    }
    
    next();
  };
}

/**
 * Alias for authenticateToken - commonly used name
 */
export const authenticate = authenticateToken;

/**
 * Role-based authorization middleware factory
 */
export function authorize(roles: string | string[]) {
  const roleArray = Array.isArray(roles) ? roles : [roles];
  return requireRole(...roleArray);
}