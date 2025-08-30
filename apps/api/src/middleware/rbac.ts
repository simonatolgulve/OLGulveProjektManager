import { Request, Response, NextFunction } from 'express';
import { PrismaClient, UserRole } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma';

// Role hierarchy - higher roles have all permissions of lower roles
const roleHierarchy: Record<UserRole, number> = {
  USER: 1,
  MANAGER: 2,
  ADMIN: 3,
};

// Permission definitions for specific actions
export const permissions = {
  // User management
  MANAGE_USERS: [UserRole.ADMIN] as UserRole[],
  VIEW_ALL_USERS: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  
  // Project permissions
  CREATE_PROJECT: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  VIEW_ALL_PROJECTS: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  EDIT_ANY_PROJECT: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  DELETE_PROJECT: [UserRole.ADMIN] as UserRole[],
  
  // Financial permissions
  VIEW_FINANCIALS: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  EDIT_FINANCIALS: [UserRole.ADMIN] as UserRole[],
  
  // Lead management
  CREATE_LEAD: [UserRole.ADMIN, UserRole.MANAGER, UserRole.USER] as UserRole[],
  VIEW_ALL_LEADS: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  EDIT_ANY_LEAD: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  DELETE_LEAD: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  
  // System settings
  MANAGE_SETTINGS: [UserRole.ADMIN] as UserRole[],
  VIEW_LOGS: [UserRole.ADMIN] as UserRole[],
  MANAGE_INTEGRATIONS: [UserRole.ADMIN] as UserRole[],
  
  // Document and AI permissions
  APPROVE_AI_RESULTS: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  OVERRIDE_AI_CONFIDENCE: [UserRole.ADMIN] as UserRole[],
  
  // Reporting
  VIEW_REPORTS: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
  EXPORT_DATA: [UserRole.ADMIN, UserRole.MANAGER] as UserRole[],
} as const;

export type Permission = keyof typeof permissions;

// Extended request interface with user info
export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: UserRole;
    name?: string;
  };
}

// Middleware to verify JWT and attach user to request
export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const JWT_SECRET = process.env.JWT_SECRET;
    if (!JWT_SECRET) {
      return res.status(500).json({ error: 'Server configuration error: JWT_SECRET not configured' });
    }
    
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    
    // Get user from database to ensure current role
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        email: true,
        role: true,
        name: true,
      },
    });
    
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }
    
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

// Middleware to check if user has required role
export const requireRole = (...roles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: 'Insufficient permissions',
        required: roles,
        current: req.user.role
      });
    }
    
    next();
  };
};

// Middleware to check if user has specific permission
export const requirePermission = (permission: Permission) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const allowedRoles = permissions[permission];
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: 'Insufficient permissions',
        required: permission,
        current: req.user.role
      });
    }
    
    next();
  };
};

// Middleware to check if user has minimum role level (hierarchical)
export const requireMinimumRole = (minimumRole: UserRole) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const userLevel = roleHierarchy[req.user.role];
    const requiredLevel = roleHierarchy[minimumRole];
    
    if (userLevel < requiredLevel) {
      return res.status(403).json({ 
        error: 'Insufficient role level',
        required: minimumRole,
        current: req.user.role
      });
    }
    
    next();
  };
};

// Helper to check if user can access a specific resource
export const canAccessResource = async (
  userId: string,
  resourceType: 'project' | 'lead' | 'document',
  resourceId: string
): Promise<boolean> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  
  if (!user) return false;
  
  // Admins and Managers can access everything
  if (user.role === UserRole.ADMIN || user.role === UserRole.MANAGER) {
    return true;
  }
  
  // Regular users can only access assigned resources
  switch (resourceType) {
    case 'project':
      const project = await prisma.project.findFirst({
        where: {
          id: resourceId,
          userId: userId,
        },
      });
      return !!project;
      
    case 'lead':
      const lead = await prisma.lead.findFirst({
        where: {
          id: resourceId,
          OR: [
            { assignedToId: userId },
            { createdById: userId },
          ],
        },
      });
      return !!lead;
      
    case 'document':
      // Documents don't have user ownership in the current schema
      // So we'll allow based on project membership instead
      const document = await prisma.document.findFirst({
        where: {
          id: resourceId,
        },
      });
      if (!document) return false;
      
      // Check if user has access to the project
      if (document.projectId) {
        const project = await prisma.project.findFirst({
          where: {
            id: document.projectId,
            userId: userId
          }
        });
        return !!project;
      }
      return true; // Allow if no project association
      
    default:
      return false;
  }
};

// Middleware for resource-level access control
export const requireResourceAccess = (
  resourceType: 'project' | 'lead' | 'document',
  idParam: string = 'id'
) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const resourceId = req.params[idParam];
    if (!resourceId) {
      return res.status(400).json({ error: 'Resource ID required' });
    }
    
    const hasAccess = await canAccessResource(req.user.id, resourceType, resourceId);
    
    if (!hasAccess) {
      return res.status(403).json({ 
        error: 'Access denied to this resource',
        resourceType,
        resourceId
      });
    }
    
    next();
  };
};