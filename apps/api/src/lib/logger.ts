import winston from 'winston';
import { Request } from 'express';

// Create logger instance
export const Logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'api' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// Helper function to create child logger with context
export function createLogger(context: string) {
  return Logger.child({ context });
}

// Request logger middleware
export function requestLogger(req: Request, meta?: any) {
  return Logger.child({
    requestId: (req as any).id,
    method: req.method,
    url: req.url,
    ...meta
  });
}

export default Logger;