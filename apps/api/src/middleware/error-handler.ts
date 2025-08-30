import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { ApiError } from '@olgulve/shared/types';
import { 
  BaseError, 
  isBaseError, 
  ValidationError, 
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  DatabaseError,
  ExternalServiceError,
  createErrorResponse,
  getUserFriendlyMessage,
  ERROR_MESSAGES
} from '../lib/errors';
import { contextualLogger, logError } from '../services/logger';
import { reportError } from '../services/monitoring';

// Enhanced error handler middleware with comprehensive logging and monitoring
export function errorHandler(
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const correlationId = req.correlationId || 'unknown';
  const context = req.context || { correlationId };
  
  let processedError: BaseError;
  
  // Handle our custom BaseError instances
  if (isBaseError(error)) {
    processedError = error;
  }
  // Handle Zod validation errors
  else if (error instanceof ZodError) {
    const validationErrors = error.issues.map(issue => ({
      field: issue.path.join('.'),
      message: issue.message,
      value: issue.input
    }));
    
    processedError = new ValidationError(
      'Request validation failed',
      validationErrors,
      { zodError: error.issues }
    );
  }
  // Handle Prisma database errors
  else if (error instanceof PrismaClientKnownRequestError) {
    processedError = createPrismaError(error);
  }
  // Handle JWT authentication errors
  else if (error.name === 'JsonWebTokenError') {
    processedError = new AuthenticationError(
      ERROR_MESSAGES.TOKEN_INVALID,
      { tokenError: error.message }
    );
  }
  else if (error.name === 'TokenExpiredError') {
    processedError = new AuthenticationError(
      ERROR_MESSAGES.TOKEN_EXPIRED,
      { tokenError: error.message }
    );
  }
  // Handle Multer file upload errors
  else if (error.code === 'LIMIT_FILE_SIZE') {
    processedError = new ValidationError(
      'File size exceeds the maximum limit',
      [{ field: 'file', message: 'File too large', value: error.field }]
    );
  }
  else if (error.code && error.code.startsWith('LIMIT_')) {
    processedError = new ValidationError(
      'File upload constraint violated',
      [{ field: 'file', message: error.message }]
    );
  }
  // Handle Express validation errors
  else if (error.type === 'entity.parse.failed') {
    processedError = new ValidationError(
      'Invalid JSON in request body',
      [{ field: 'body', message: 'Malformed JSON' }]
    );
  }
  // Handle request timeout errors
  else if (error.code === 'ETIMEDOUT' || error.timeout) {
    processedError = new ExternalServiceError(
      'Request timeout',
      'unknown',
      'request',
      408,
      error
    );
  }
  // Handle general HTTP errors with status codes
  else if (error.status || error.statusCode) {
    const statusCode = error.status || error.statusCode;
    
    if (statusCode === 401) {
      processedError = new AuthenticationError(error.message || ERROR_MESSAGES.INVALID_CREDENTIALS);
    } else if (statusCode === 403) {
      processedError = new AuthorizationError(error.message || ERROR_MESSAGES.INSUFFICIENT_PERMISSIONS);
    } else if (statusCode === 404) {
      processedError = new NotFoundError(error.message || 'Resource not found');
    } else if (statusCode === 409) {
      processedError = new ConflictError(error.message || ERROR_MESSAGES.DUPLICATE_ENTRY);
    } else {
      processedError = new BaseError(
        error.name || 'HttpError',
        statusCode,
        error.message || 'An HTTP error occurred',
        true,
        getUserFriendlyMessage(error)
      );
    }
  }
  // Handle unknown errors
  else {
    processedError = new BaseError(
      'UnknownError',
      500,
      error.message || 'An unexpected error occurred',
      false, // Not operational - we don't know what this is
      'An unexpected error occurred. Please try again later.',
      { originalError: error.toString() }
    );
  }
  
  // Log the error with context
  logError(processedError, context, {
    originalError: error,
    stack: processedError.stack,
    userAgent: req.get('User-Agent'),
    method: req.method,
    url: req.originalUrl || req.url,
    body: shouldLogErrorBody(req) ? sanitizeBody(req.body) : undefined,
    query: req.query,
    params: req.params,
  });
  
  // Report to monitoring systems
  reportError(processedError, context, {
    httpMethod: req.method,
    httpUrl: req.originalUrl || req.url,
    httpStatusCode: processedError.httpCode,
    originalError: error,
  });
  
  // Create standardized error response
  const errorResponse = createErrorResponse(processedError, correlationId);
  
  // Add security headers for error responses
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
  });
  
  // Send error response
  res.status(processedError.httpCode).json(errorResponse);
}

// Helper function to create Prisma-specific errors
function createPrismaError(error: PrismaClientKnownRequestError): BaseError {
  const meta = error.meta as any;
  
  switch (error.code) {
    case 'P2002': // Unique constraint violation
      const target = meta?.target || ['unknown field'];
      return new ConflictError(
        `Duplicate entry for ${Array.isArray(target) ? target.join(', ') : target}`,
        'unique_constraint',
        meta?.target
      );
      
    case 'P2025': // Record not found
      return new NotFoundError(
        'The requested record was not found',
        meta?.modelName,
        meta?.argument_value
      );
      
    case 'P2003': // Foreign key constraint violation
      return new ConflictError(
        'Cannot perform operation due to related data',
        'foreign_key_constraint',
        meta?.field_name
      );
      
    case 'P2014': // Required relation missing
      return new ValidationError(
        'Required relation is missing',
        [{ field: meta?.relation_name || 'relation', message: 'Required relation not provided' }]
      );
      
    case 'P2000': // Value out of range
      return new ValidationError(
        'Value is out of range for the field',
        [{ field: meta?.column_name || 'unknown', message: 'Value out of range' }]
      );
      
    case 'P2001': // Record does not exist (in WHERE condition)
      return new NotFoundError(
        'Record referenced in query does not exist',
        meta?.model_name,
        meta?.argument_value
      );
      
    default:
      return new DatabaseError(
        `Database operation failed: ${error.message}`,
        'unknown',
        meta?.table || 'unknown',
        error
      );
  }
}

// Helper function to determine if error body should be logged
function shouldLogErrorBody(req: Request): boolean {
  const contentType = req.get('Content-Type') || '';
  
  // Don't log file uploads or binary data
  if (contentType.includes('multipart/form-data') ||
      contentType.includes('application/octet-stream')) {
    return false;
  }
  
  // Don't log sensitive endpoints
  const sensitiveEndpoints = ['/auth/login', '/auth/register', '/users/change-password'];
  if (sensitiveEndpoints.some(endpoint => req.originalUrl?.includes(endpoint))) {
    return false;
  }
  
  return true;
}

// Helper function to sanitize request body for error logging
function sanitizeBody(body: any): any {
  if (!body || typeof body !== 'object') {
    return body;
  }
  
  const sensitiveFields = [
    'password', 'token', 'secret', 'key', 'authorization',
    'currentPassword', 'newPassword', 'confirmPassword'
  ];
  
  const sanitized = { ...body };
  
  for (const field of sensitiveFields) {
    if (field in sanitized) {
      sanitized[field] = '[REDACTED]';
    }
  }
  
  return sanitized;
}

// Async error wrapper to catch async errors in route handlers
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Validation middleware factory
export function validateRequest<T>(schema: any) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

// Query validation middleware factory
export function validateQuery<T>(schema: any) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      req.query = schema.parse(req.query);
      next();
    } catch (error) {
      next(error);
    }
  };
}