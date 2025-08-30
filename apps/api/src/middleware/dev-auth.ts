import { Request, Response, NextFunction } from 'express';

export interface DevUser {
  id: string;
  email: string;
  role: string;
  name: string;
  tenantId: string;
}

export interface DevAuthRequest extends Request {
  user?: DevUser;
}

export function devAuthMiddleware(req: DevAuthRequest, res: Response, next: NextFunction) {
  // In development, always provide a user if none exists
  if (process.env.NODE_ENV === 'development' && !req.user) {
    req.user = {
      id: 'dev-user-001',
      email: 'admin@olgulve.dk',
      role: 'ADMIN',
      name: 'Development Admin',
      tenantId: 'default-tenant'
    };
  }
  next();
}

// Replacement for requireAuth in development
export function devRequireAuth(req: DevAuthRequest, res: Response, next: NextFunction) {
  if (process.env.NODE_ENV === 'development') {
    // Always inject dev user in development
    if (!req.user) {
      req.user = {
        id: 'dev-user-001',
        email: 'admin@olgulve.dk', 
        role: 'ADMIN',
        name: 'Development Admin',
        tenantId: 'default-tenant'
      };
    }
    next();
  } else {
    // In production, check for actual auth
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    next();
  }
}