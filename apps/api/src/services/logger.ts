import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';

// Define log levels
const LOG_LEVELS = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

const LOG_COLORS = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'white',
};

// Add colors to winston
winston.addColors(LOG_COLORS);

// Create logs directory
const logsDir = path.join(process.cwd(), 'logs');

// Custom format for structured logging
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, correlationId, userId, ...meta }) => {
    const logObject = {
      timestamp,
      level,
      message,
      ...(correlationId && { correlationId }),
      ...(userId && { userId }),
      ...meta,
    };
    
    return JSON.stringify(logObject);
  })
);

// Console format for development
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.colorize({ all: true }),
  winston.format.printf(({ timestamp, level, message, correlationId, userId, ...meta }) => {
    let logLine = `${timestamp} [${level}]: ${message}`;
    
    if (correlationId) {
      logLine += ` [${correlationId}]`;
    }
    
    if (userId) {
      logLine += ` [user:${userId}]`;
    }
    
    if (Object.keys(meta).length > 0) {
      logLine += ` ${JSON.stringify(meta)}`;
    }
    
    return logLine;
  })
);

// Transport configurations
const transports: winston.transport[] = [];

// Console transport for development
if (process.env.NODE_ENV !== 'production') {
  transports.push(
    new winston.transports.Console({
      level: 'debug',
      format: consoleFormat,
    })
  );
}

// File transports for all environments
transports.push(
  // Error logs
  new DailyRotateFile({
    filename: path.join(logsDir, 'error-%DATE%.log'),
    datePattern: 'YYYY-MM-DD',
    level: 'error',
    format: logFormat,
    maxSize: '20m',
    maxFiles: '30d',
    zippedArchive: true,
  }),
  
  // Combined logs
  new DailyRotateFile({
    filename: path.join(logsDir, 'combined-%DATE%.log'),
    datePattern: 'YYYY-MM-DD',
    format: logFormat,
    maxSize: '20m',
    maxFiles: '30d',
    zippedArchive: true,
  })
);

// HTTP request logs (separate file)
const httpTransport = new DailyRotateFile({
  filename: path.join(logsDir, 'http-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  level: 'http',
  format: logFormat,
  maxSize: '20m',
  maxFiles: '7d',
  zippedArchive: true,
});

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  levels: LOG_LEVELS,
  format: logFormat,
  transports,
  exitOnError: false,
});

// Create HTTP logger instance
const httpLogger = winston.createLogger({
  level: 'http',
  levels: LOG_LEVELS,
  format: logFormat,
  transports: [httpTransport],
  exitOnError: false,
});

// Log context interface
export interface LogContext {
  correlationId?: string;
  userId?: string;
  userRole?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
  [key: string]: any;
}

// Enhanced logger with context support
class ContextualLogger {
  private context: LogContext = {};

  constructor(private baseLogger: winston.Logger = logger) {}

  setContext(context: LogContext): ContextualLogger {
    return new ContextualLogger(this.baseLogger).withContext(context);
  }

  withContext(context: LogContext): ContextualLogger {
    const newLogger = new ContextualLogger(this.baseLogger);
    newLogger.context = { ...this.context, ...context };
    return newLogger;
  }

  error(message: string, meta?: any): void {
    this.baseLogger.error(message, { ...this.context, ...meta });
  }

  warn(message: string, meta?: any): void {
    this.baseLogger.warn(message, { ...this.context, ...meta });
  }

  info(message: string, meta?: any): void {
    this.baseLogger.info(message, { ...this.context, ...meta });
  }

  http(message: string, meta?: any): void {
    this.baseLogger.http(message, { ...this.context, ...meta });
  }

  debug(message: string, meta?: any): void {
    this.baseLogger.debug(message, { ...this.context, ...meta });
  }
}

// Create default contextual logger instance
const contextualLogger = new ContextualLogger(logger);

// Structured logging helpers
export const logError = (error: Error, context?: LogContext, additionalMeta?: any): void => {
  contextualLogger.withContext(context || {}).error(error.message, {
    stack: error.stack,
    name: error.name,
    ...additionalMeta,
  });
};

export const logApiRequest = (
  method: string,
  url: string,
  statusCode: number,
  duration: number,
  context?: LogContext
): void => {
  httpLogger.http('API Request', {
    method,
    url,
    statusCode,
    duration,
    ...context,
  });
};

export const logSecurityEvent = (
  event: string,
  severity: 'low' | 'medium' | 'high' | 'critical',
  details: any,
  context?: LogContext
): void => {
  const logLevel = severity === 'critical' || severity === 'high' ? 'error' : 'warn';
  contextualLogger.withContext(context || {})[logLevel](`Security Event: ${event}`, {
    severity,
    securityEvent: true,
    ...details,
  });
};

export const logBusinessEvent = (
  event: string,
  details: any,
  context?: LogContext
): void => {
  contextualLogger.withContext(context || {}).info(`Business Event: ${event}`, {
    businessEvent: true,
    ...details,
  });
};

export const logPerformanceMetric = (
  metric: string,
  value: number,
  unit: string,
  context?: LogContext
): void => {
  contextualLogger.withContext(context || {}).info(`Performance Metric: ${metric}`, {
    metric,
    value,
    unit,
    performanceMetric: true,
  });
};

// Database operation logging
export const logDatabaseOperation = (
  operation: string,
  table: string,
  duration?: number,
  context?: LogContext
): void => {
  contextualLogger.withContext(context || {}).debug(`DB Operation: ${operation}`, {
    operation,
    table,
    duration,
    databaseOperation: true,
  });
};

// External service logging
export const logExternalService = (
  service: string,
  operation: string,
  statusCode?: number,
  duration?: number,
  context?: LogContext
): void => {
  contextualLogger.withContext(context || {}).info(`External Service: ${service}`, {
    service,
    operation,
    statusCode,
    duration,
    externalService: true,
  });
};

// Export logger instances
export { logger, httpLogger, contextualLogger };
export default contextualLogger;

// Export ContextualLogger class for custom instances
export { ContextualLogger };

// Ensure logs directory exists
import fs from 'fs';
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}