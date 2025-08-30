/**
 * Custom Error Classes for Comprehensive Error Handling
 * 
 * This module defines a hierarchy of custom error classes that provide
 * structured error information, HTTP status codes, and user-friendly messages.
 */

// Base error class that all custom errors extend
export class BaseError extends Error {
  public readonly name: string;
  public readonly httpCode: number;
  public readonly isOperational: boolean;
  public readonly userMessage: string;
  public readonly context: Record<string, any>;

  constructor(
    name: string,
    httpCode: number,
    description: string,
    isOperational: boolean = true,
    userMessage?: string,
    context: Record<string, any> = {}
  ) {
    super(description);
    
    Object.setPrototypeOf(this, new.target.prototype);
    
    this.name = name;
    this.httpCode = httpCode;
    this.isOperational = isOperational;
    this.userMessage = userMessage || this.getDefaultUserMessage();
    this.context = context;
    
    Error.captureStackTrace(this, this.constructor);
  }

  protected getDefaultUserMessage(): string {
    return 'An error occurred while processing your request.';
  }
}

// Validation errors (400)
export class ValidationError extends BaseError {
  public readonly validationErrors: Array<{
    field: string;
    message: string;
    value?: any;
  }>;

  constructor(
    message: string,
    validationErrors: Array<{ field: string; message: string; value?: any }> = [],
    context: Record<string, any> = {}
  ) {
    super('ValidationError', 400, message, true, undefined, context);
    this.validationErrors = validationErrors;
  }

  protected getDefaultUserMessage(): string {
    return 'The information provided is not valid. Please check your input and try again.';
  }
}

// Authentication errors (401)
export class AuthenticationError extends BaseError {
  constructor(
    message: string = 'Authentication failed',
    context: Record<string, any> = {}
  ) {
    super('AuthenticationError', 401, message, true, undefined, context);
  }

  protected getDefaultUserMessage(): string {
    return 'You need to be logged in to access this resource.';
  }
}

// Authorization errors (403)
export class AuthorizationError extends BaseError {
  public readonly requiredPermission?: string;
  public readonly userRole?: string;

  constructor(
    message: string = 'Access denied',
    requiredPermission?: string,
    userRole?: string,
    context: Record<string, any> = {}
  ) {
    super('AuthorizationError', 403, message, true, undefined, {
      ...context,
      requiredPermission,
      userRole,
    });
    this.requiredPermission = requiredPermission;
    this.userRole = userRole;
  }

  protected getDefaultUserMessage(): string {
    return 'You do not have permission to perform this action.';
  }
}

// Resource not found errors (404)
export class NotFoundError extends BaseError {
  public readonly resourceType?: string;
  public readonly resourceId?: string | number;

  constructor(
    message: string = 'Resource not found',
    resourceType?: string,
    resourceId?: string | number,
    context: Record<string, any> = {}
  ) {
    super('NotFoundError', 404, message, true, undefined, {
      ...context,
      resourceType,
      resourceId,
    });
    this.resourceType = resourceType;
    this.resourceId = resourceId;
  }

  protected getDefaultUserMessage(): string {
    return 'The requested resource could not be found.';
  }
}

// Conflict errors (409)
export class ConflictError extends BaseError {
  public readonly conflictingResource?: string;
  public readonly conflictingValue?: any;

  constructor(
    message: string = 'Resource conflict',
    conflictingResource?: string,
    conflictingValue?: any,
    context: Record<string, any> = {}
  ) {
    super('ConflictError', 409, message, true, undefined, {
      ...context,
      conflictingResource,
      conflictingValue,
    });
    this.conflictingResource = conflictingResource;
    this.conflictingValue = conflictingValue;
  }

  protected getDefaultUserMessage(): string {
    return 'This action conflicts with existing data. Please check and try again.';
  }
}

// Rate limiting errors (429)
export class RateLimitError extends BaseError {
  public readonly retryAfter?: number;
  public readonly limit?: number;
  public readonly remaining?: number;

  constructor(
    message: string = 'Rate limit exceeded',
    retryAfter?: number,
    limit?: number,
    remaining?: number,
    context: Record<string, any> = {}
  ) {
    super('RateLimitError', 429, message, true, undefined, {
      ...context,
      retryAfter,
      limit,
      remaining,
    });
    this.retryAfter = retryAfter;
    this.limit = limit;
    this.remaining = remaining;
  }

  protected getDefaultUserMessage(): string {
    return 'Too many requests. Please wait a moment before trying again.';
  }
}

// Database errors (500)
export class DatabaseError extends BaseError {
  public readonly operation?: string;
  public readonly table?: string;
  public readonly originalError?: Error;

  constructor(
    message: string = 'Database operation failed',
    operation?: string,
    table?: string,
    originalError?: Error,
    context: Record<string, any> = {}
  ) {
    super('DatabaseError', 500, message, true, undefined, {
      ...context,
      operation,
      table,
      originalError: originalError?.message,
    });
    this.operation = operation;
    this.table = table;
    this.originalError = originalError;
  }

  protected getDefaultUserMessage(): string {
    return 'A database error occurred. Please try again later.';
  }
}

// External service errors (502)
export class ExternalServiceError extends BaseError {
  public readonly serviceName?: string;
  public readonly serviceOperation?: string;
  public readonly serviceStatusCode?: number;
  public readonly originalError?: Error;

  constructor(
    message: string = 'External service unavailable',
    serviceName?: string,
    serviceOperation?: string,
    serviceStatusCode?: number,
    originalError?: Error,
    context: Record<string, any> = {}
  ) {
    super('ExternalServiceError', 502, message, true, undefined, {
      ...context,
      serviceName,
      serviceOperation,
      serviceStatusCode,
      originalError: originalError?.message,
    });
    this.serviceName = serviceName;
    this.serviceOperation = serviceOperation;
    this.serviceStatusCode = serviceStatusCode;
    this.originalError = originalError;
  }

  protected getDefaultUserMessage(): string {
    return 'A required service is temporarily unavailable. Please try again later.';
  }
}

// Business logic errors (422)
export class BusinessLogicError extends BaseError {
  public readonly businessRule?: string;
  public readonly violatedConstraint?: string;

  constructor(
    message: string = 'Business rule violation',
    businessRule?: string,
    violatedConstraint?: string,
    context: Record<string, any> = {}
  ) {
    super('BusinessLogicError', 422, message, true, undefined, {
      ...context,
      businessRule,
      violatedConstraint,
    });
    this.businessRule = businessRule;
    this.violatedConstraint = violatedConstraint;
  }

  protected getDefaultUserMessage(): string {
    return 'This action violates business rules. Please review your request.';
  }
}

// Configuration errors (500)
export class ConfigurationError extends BaseError {
  public readonly configKey?: string;
  public readonly expectedType?: string;

  constructor(
    message: string = 'Configuration error',
    configKey?: string,
    expectedType?: string,
    context: Record<string, any> = {}
  ) {
    super('ConfigurationError', 500, message, false, undefined, {
      ...context,
      configKey,
      expectedType,
    });
    this.configKey = configKey;
    this.expectedType = expectedType;
  }

  protected getDefaultUserMessage(): string {
    return 'A system configuration error occurred. Please contact support.';
  }
}

// File processing errors (422)
export class FileProcessingError extends BaseError {
  public readonly fileName?: string;
  public readonly fileType?: string;
  public readonly processingStep?: string;

  constructor(
    message: string = 'File processing failed',
    fileName?: string,
    fileType?: string,
    processingStep?: string,
    context: Record<string, any> = {}
  ) {
    super('FileProcessingError', 422, message, true, undefined, {
      ...context,
      fileName,
      fileType,
      processingStep,
    });
    this.fileName = fileName;
    this.fileType = fileType;
    this.processingStep = processingStep;
  }

  protected getDefaultUserMessage(): string {
    return 'There was an error processing the file. Please check the file format and try again.';
  }
}

// Network errors (503)
export class NetworkError extends BaseError {
  public readonly endpoint?: string;
  public readonly timeout?: boolean;
  public readonly originalError?: Error;

  constructor(
    message: string = 'Network error occurred',
    endpoint?: string,
    timeout: boolean = false,
    originalError?: Error,
    context: Record<string, any> = {}
  ) {
    super('NetworkError', 503, message, true, undefined, {
      ...context,
      endpoint,
      timeout,
      originalError: originalError?.message,
    });
    this.endpoint = endpoint;
    this.timeout = timeout;
    this.originalError = originalError;
  }

  protected getDefaultUserMessage(): string {
    return 'A network error occurred. Please check your connection and try again.';
  }
}

// Resource exhaustion errors (503)
export class ResourceExhaustionError extends BaseError {
  public readonly resourceType?: string;
  public readonly limit?: number;
  public readonly current?: number;

  constructor(
    message: string = 'Resource limit exceeded',
    resourceType?: string,
    limit?: number,
    current?: number,
    context: Record<string, any> = {}
  ) {
    super('ResourceExhaustionError', 503, message, true, undefined, {
      ...context,
      resourceType,
      limit,
      current,
    });
    this.resourceType = resourceType;
    this.limit = limit;
    this.current = current;
  }

  protected getDefaultUserMessage(): string {
    return 'System resources are currently unavailable. Please try again later.';
  }
}

// Type guard functions
export const isBaseError = (error: any): error is BaseError => {
  return error instanceof BaseError;
};

export const isOperationalError = (error: any): error is BaseError => {
  return isBaseError(error) && error.isOperational;
};

// Error factory functions
export const createValidationError = (
  field: string,
  message: string,
  value?: any
): ValidationError => {
  return new ValidationError(
    `Validation failed for field: ${field}`,
    [{ field, message, value }]
  );
};

export const createNotFoundError = (
  resourceType: string,
  id: string | number
): NotFoundError => {
  return new NotFoundError(
    `${resourceType} with ID ${id} not found`,
    resourceType,
    id
  );
};

export const createConflictError = (
  resourceType: string,
  field: string,
  value: any
): ConflictError => {
  return new ConflictError(
    `${resourceType} with ${field} '${value}' already exists`,
    resourceType,
    value
  );
};

export const createDatabaseError = (
  operation: string,
  table: string,
  originalError: Error
): DatabaseError => {
  return new DatabaseError(
    `Database ${operation} operation failed on ${table}`,
    operation,
    table,
    originalError
  );
};

export const createExternalServiceError = (
  serviceName: string,
  operation: string,
  statusCode?: number,
  originalError?: Error
): ExternalServiceError => {
  return new ExternalServiceError(
    `${serviceName} service ${operation} failed`,
    serviceName,
    operation,
    statusCode,
    originalError
  );
};

// Error message mapping for common scenarios
export const ERROR_MESSAGES = {
  // Authentication
  INVALID_CREDENTIALS: 'Invalid email or password',
  TOKEN_EXPIRED: 'Your session has expired. Please log in again.',
  TOKEN_INVALID: 'Invalid authentication token',
  
  // Authorization
  INSUFFICIENT_PERMISSIONS: 'You do not have permission to perform this action',
  ROLE_REQUIRED: 'A specific role is required to access this resource',
  
  // Validation
  REQUIRED_FIELD: 'This field is required',
  INVALID_EMAIL: 'Please enter a valid email address',
  INVALID_PASSWORD: 'Password must meet security requirements',
  INVALID_FORMAT: 'Invalid format provided',
  
  // Business Logic
  DUPLICATE_ENTRY: 'This entry already exists',
  DEPENDENCY_EXISTS: 'Cannot delete: dependent records exist',
  INVALID_STATE_TRANSITION: 'Invalid state change',
  QUOTA_EXCEEDED: 'Usage quota exceeded',
  
  // System
  DATABASE_UNAVAILABLE: 'Database is temporarily unavailable',
  SERVICE_UNAVAILABLE: 'Service is temporarily unavailable',
  MAINTENANCE_MODE: 'System is under maintenance',
  RATE_LIMITED: 'Too many requests. Please try again later.',
} as const;

// Helper function to get user-friendly error message
export const getUserFriendlyMessage = (error: Error): string => {
  if (isBaseError(error)) {
    return error.userMessage;
  }
  
  // Fallback for non-BaseError instances
  return 'An unexpected error occurred. Please try again later.';
};

// Helper function to create error response object
export interface ErrorResponse {
  error: string;
  message: string;
  status: number;
  correlationId?: string;
  details?: any;
  userMessage: string;
}

export const createErrorResponse = (
  error: Error,
  correlationId?: string
): ErrorResponse => {
  if (isBaseError(error)) {
    return {
      error: error.name,
      message: error.message,
      status: error.httpCode,
      correlationId,
      details: Object.keys(error.context).length > 0 ? error.context : undefined,
      userMessage: error.userMessage,
    };
  }
  
  // Handle non-BaseError instances
  return {
    error: 'UnknownError',
    message: error.message || 'An unknown error occurred',
    status: 500,
    correlationId,
    userMessage: 'An unexpected error occurred. Please try again later.',
  };
};