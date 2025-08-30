import { Response } from 'express';

// Standard API response interface
export interface ApiResponse<T = any> {
  data?: T;
  error?: string;
  message?: string;
  status: number;
}

// Success response helper - overloaded to support both patterns
export function sendSuccess<T>(res: Response, data: T, status?: number): void;
export function sendSuccess<T>(res: Response, message: string, data: T, status?: number): void;
export function sendSuccess<T>(res: Response, dataOrMessage: T | string, dataOrStatus?: T | number, status = 200): void {
  if (typeof dataOrMessage === 'string') {
    // sendSuccess(res, message, data, status)
    const message = dataOrMessage;
    const data = dataOrStatus as T;
    const actualStatus = typeof status === 'number' ? status : 200;
    res.status(actualStatus).json({
      data,
      message,
      status: actualStatus
    } as ApiResponse<T>);
  } else {
    // sendSuccess(res, data, status)
    const data = dataOrMessage;
    const actualStatus = typeof dataOrStatus === 'number' ? dataOrStatus : status;
    res.status(actualStatus).json({
      data,
      status: actualStatus
    } as ApiResponse<T>);
  }
}

// Error response helper
export function sendError(
  res: Response, 
  error: string, 
  message?: string, 
  status = 400
): void {
  res.status(status).json({
    error,
    message,
    status
  } as ApiResponse);
}

// Validation error response helper
export function sendValidationError(
  res: Response, 
  message: string, 
  status = 400
): void {
  res.status(status).json({
    error: 'Validation Error',
    message,
    status
  } as ApiResponse);
}

// Generic error handler
export function handleApiError(error: any, res: Response): void {
  console.error('API Error:', error);
  
  // Prisma errors
  if (error.code === 'P2002') {
    return sendError(res, 'Conflict', 'Resource already exists', 409);
  }
  
  if (error.code === 'P2025') {
    return sendError(res, 'Not Found', 'Resource not found', 404);
  }
  
  // Validation errors
  if (error.name === 'ZodError') {
    return sendValidationError(res, error.issues?.[0]?.message || 'Validation failed');
  }
  
  // Multer errors
  if (error.code === 'LIMIT_FILE_SIZE') {
    return sendError(res, 'File Too Large', 'File size exceeds 50MB limit', 413);
  }
  
  if (error.message === 'Only PDF files are allowed') {
    return sendValidationError(res, 'Only PDF files are allowed');
  }
  
  // Default error
  const status = error.status || error.statusCode || 500;
  const message = error.message || 'Internal server error';
  
  sendError(res, 'Internal Server Error', message, status);
}

// Backward compatibility helper functions
function success<T>(data: T, message?: string, status = 200): ApiResponse<T> {
  return {
    data,
    message,
    status
  };
}

function error(error: string, status = 400, details?: any[]): ApiResponse {
  return {
    error,
    status,
    ...(details && { details })
  };
}

// Alias for backward compatibility
export const apiResponse = {
  sendSuccess,
  sendError,
  sendValidationError,
  handleApiError,
  success,
  error
};

// Additional exports for governance routes compatibility
export function createSuccessResponse<T>(data: T, message?: string): ApiResponse<T> {
  return {
    data,
    message,
    status: 200
  };
}

export function createErrorResponse(error: string, status = 400, details?: any): ApiResponse {
  return {
    error,
    status,
    ...(details && { data: details })
  };
}

export function createApiResponse<T>(data: T | null, error?: string): ApiResponse<T> {
  if (error) {
    return {
      error,
      status: 400
    };
  }
  return {
    data: data as T,
    status: 200
  };
}