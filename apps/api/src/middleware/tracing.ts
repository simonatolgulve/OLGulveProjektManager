import { Request, Response, NextFunction } from 'express';
import { trace, context, SpanStatusCode, SpanKind } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { JaegerExporter } from '@opentelemetry/exporter-jaeger';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { v4 as uuidv4 } from 'uuid';

// Tracing configuration
const JAEGER_ENDPOINT = process.env.JAEGER_ENDPOINT || 'http://localhost:14268/api/traces';
const SERVICE_NAME = process.env.SERVICE_NAME || 'olgulve-api';
const SERVICE_VERSION = process.env.SERVICE_VERSION || '1.0.0';
const ENVIRONMENT = process.env.NODE_ENV || 'development';

// Initialize OpenTelemetry SDK
let sdk: NodeSDK | null = null;

export function initializeTracing() {
  if (sdk) {
    return sdk;
  }

  // Create Jaeger exporter
  const jaegerExporter = new JaegerExporter({
    endpoint: JAEGER_ENDPOINT,
  });

  // Create resource with service information
  const resource = Resource.default().merge(
    new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: SERVICE_NAME,
      [SemanticResourceAttributes.SERVICE_VERSION]: SERVICE_VERSION,
      [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: ENVIRONMENT,
      [SemanticResourceAttributes.SERVICE_NAMESPACE]: 'olgulve',
      [SemanticResourceAttributes.SERVICE_INSTANCE_ID]: uuidv4(),
    })
  );

  // Initialize the SDK
  sdk = new NodeSDK({
    resource,
    spanProcessor: new BatchSpanProcessor(jaegerExporter),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Disable some auto-instrumentations if needed
        '@opentelemetry/instrumentation-fs': {
          enabled: false,
        },
      }),
    ],
  });

  try {
    sdk.start();
    console.log('🔍 OpenTelemetry tracing initialized successfully');
    return sdk;
  } catch (error) {
    console.error('Error initializing OpenTelemetry:', error);
    return null;
  }
}

// Express middleware for distributed tracing
export function tracingMiddleware(req: Request, res: Response, next: NextFunction) {
  const tracer = trace.getTracer(SERVICE_NAME, SERVICE_VERSION);
  
  // Extract trace context from headers if present
  const traceId = req.headers['x-trace-id'] as string;
  const spanId = req.headers['x-span-id'] as string;
  const parentSpanId = req.headers['x-parent-span-id'] as string;
  
  // Create or continue span
  const spanName = `${req.method} ${req.route?.path || req.path}`;
  
  const span = tracer.startSpan(spanName, {
    kind: SpanKind.SERVER,
    attributes: {
      'http.method': req.method,
      'http.url': req.url,
      'http.route': req.route?.path || req.path,
      'http.user_agent': req.headers['user-agent'] || '',
      'http.request_content_length': req.headers['content-length'] || '0',
      'user.id': req.headers['x-user-id'] || 'anonymous',
      'tenant.id': req.headers['x-tenant-id'] || 'default',
      'request.id': req.headers['x-request-id'] || uuidv4(),
    },
  });

  // Add trace headers to request for downstream services
  req.headers['x-trace-id'] = traceId || span.spanContext().traceId;
  req.headers['x-span-id'] = span.spanContext().spanId;
  req.headers['x-parent-span-id'] = spanId;

  // Add tracing context to request
  (req as any).traceContext = {
    span,
    traceId: req.headers['x-trace-id'],
    spanId: req.headers['x-span-id'],
  };

  // Wrap response end to finish span
  const originalEnd = res.end;
  res.end = function (chunk?: any, encoding?: any) {
    // Set response attributes
    span.setAttributes({
      'http.status_code': res.statusCode,
      'http.response_size': res.get('content-length') || '0',
    });

    // Set span status based on HTTP status
    if (res.statusCode >= 400) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: `HTTP ${res.statusCode}`,
      });
      
      // Add error details if available
      if (res.statusCode >= 500) {
        span.recordException(new Error(`HTTP ${res.statusCode}: ${res.statusMessage}`));
      }
    } else {
      span.setStatus({ code: SpanStatusCode.OK });
    }

    span.end();
    return originalEnd.call(this, chunk, encoding);
  };

  // Continue with the request in the span context
  context.with(trace.setSpan(context.active(), span), () => {
    next();
  });
}

// Custom span creation helper
export function createSpan(
  name: string,
  attributes?: Record<string, string | number | boolean>,
  kind: SpanKind = SpanKind.INTERNAL
) {
  const tracer = trace.getTracer(SERVICE_NAME, SERVICE_VERSION);
  
  return tracer.startSpan(name, {
    kind,
    attributes,
  });
}

// Database operation tracing helper
export function traceDatabase<T>(
  operation: string,
  query: string,
  params?: any[]
): Promise<T> {
  return new Promise((resolve, reject) => {
    const span = createSpan(`db.${operation}`, {
      'db.system': 'postgresql',
      'db.operation': operation,
      'db.statement': query,
      'db.name': process.env.DATABASE_NAME || 'olgulve_db',
    });

    span.addEvent('db.query.start', {
      'db.query.parameters': params ? JSON.stringify(params) : '',
    });

    // This is a wrapper - actual database execution should be implemented
    // by the calling code
    const startTime = Date.now();
    
    try {
      // The actual database operation would be executed here
      const result = {} as T; // Placeholder
      
      const duration = Date.now() - startTime;
      span.setAttributes({
        'db.query.duration': duration,
      });
      
      span.addEvent('db.query.end', {
        'db.query.duration': duration,
      });
      
      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
      
      resolve(result);
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: (error as Error).message,
      });
      span.end();
      
      reject(error);
    }
  });
}

// Redis operation tracing helper
export function traceRedis<T>(
  operation: string,
  key?: string,
  value?: any
): (fn: () => Promise<T>) => Promise<T> {
  return async (fn: () => Promise<T>): Promise<T> => {
    const span = createSpan(`redis.${operation}`, {
      'db.system': 'redis',
      'db.operation': operation,
      'db.redis.key': key || '',
      'db.statement': `${operation.toUpperCase()}${key ? ` ${key}` : ''}`,
    });

    const startTime = Date.now();
    
    try {
      const result = await fn();
      
      const duration = Date.now() - startTime;
      span.setAttributes({
        'db.query.duration': duration,
      });
      
      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
      
      return result;
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: (error as Error).message,
      });
      span.end();
      
      throw error;
    }
  };
}

// HTTP client tracing helper
export function traceHttpClient(
  method: string,
  url: string,
  headers?: Record<string, string>
) {
  const span = createSpan(`http.client.${method.toLowerCase()}`, {
    'http.method': method,
    'http.url': url,
    'http.client': 'axios', // or whatever HTTP client is used
  }, SpanKind.CLIENT);

  // Inject trace context into headers for downstream services
  const traceHeaders = {
    'x-trace-id': span.spanContext().traceId,
    'x-span-id': span.spanContext().spanId,
    'x-parent-span-id': span.spanContext().spanId,
    ...headers,
  };

  return {
    span,
    headers: traceHeaders,
    finish: (statusCode: number, responseSize?: number, error?: Error) => {
      span.setAttributes({
        'http.status_code': statusCode,
        'http.response_size': responseSize || 0,
      });

      if (error || statusCode >= 400) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error ? error.message : `HTTP ${statusCode}`,
        });
        
        if (error) {
          span.recordException(error);
        }
      } else {
        span.setStatus({ code: SpanStatusCode.OK });
      }

      span.end();
    },
  };
}

// Business logic tracing helper
export function traceBusinessOperation<T>(
  operationName: string,
  attributes?: Record<string, string | number | boolean>
): (fn: () => Promise<T>) => Promise<T> {
  return async (fn: () => Promise<T>): Promise<T> => {
    const span = createSpan(`business.${operationName}`, {
      'operation.type': 'business_logic',
      'operation.name': operationName,
      ...attributes,
    });

    try {
      const result = await fn();
      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
      return result;
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: (error as Error).message,
      });
      span.end();
      throw error;
    }
  };
}

// AI processing tracing helper
export function traceAIOperation(
  model: string,
  operation: string,
  documentId?: string,
  confidence?: number
) {
  return createSpan(`ai.${operation}`, {
    'ai.model': model,
    'ai.operation': operation,
    'ai.document.id': documentId || '',
    'ai.confidence': confidence || 0,
    'ai.service': 'olgulve-ai-services',
  });
}

// Add correlation ID to logs
export function addCorrelationId(req: Request, res: Response, next: NextFunction) {
  const correlationId = req.headers['x-correlation-id'] || uuidv4();
  req.headers['x-correlation-id'] = correlationId as string;
  res.setHeader('x-correlation-id', correlationId);
  
  // Add to request for logging
  (req as any).correlationId = correlationId;
  
  next();
}

// Error tracking with tracing
export function traceError(error: Error, context?: Record<string, any>) {
  const span = trace.getActiveSpan();
  
  if (span) {
    span.recordException(error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message,
    });
    
    if (context) {
      span.setAttributes(context);
    }
  }
  
  // Also log the error with correlation context
  console.error('Traced error:', {
    error: error.message,
    stack: error.stack,
    context,
    traceId: span?.spanContext().traceId,
    spanId: span?.spanContext().spanId,
  });
}

// Cleanup function
export function shutdownTracing() {
  if (sdk) {
    return sdk.shutdown();
  }
  return Promise.resolve();
}

// Export the initialized SDK for external use
export { sdk };