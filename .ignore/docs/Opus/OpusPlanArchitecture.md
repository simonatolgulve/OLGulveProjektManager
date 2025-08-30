# OpusPlanArchitecture.md - System Design & Architecture Patterns

## Overview
This document provides the comprehensive system architecture, design patterns, and technical strategies for the OL Gulve Project Manager. It serves as the architectural blueprint that underlies all epic implementations.

## System Architecture

### 1. High-Level Architecture

```typescript
// System Architecture Layers
interface SystemArchitecture {
  presentation: {
    web: 'Next.js 15 with Turbopack';
    mobile: 'Progressive Web App';
    api: 'RESTful JSON API';
  };
  application: {
    frontend: 'React with TypeScript';
    backend: 'Express.js with TypeScript';
    realtime: 'Socket.io WebSocket';
  };
  domain: {
    core: 'Business Logic Layer';
    services: 'Domain Services';
    events: 'Event-Driven Architecture';
  };
  infrastructure: {
    database: 'PostgreSQL with Prisma';
    cache: 'Redis for Sessions/Cache';
    queue: 'RabbitMQ for Async Tasks';
    storage: 'MinIO S3-Compatible';
  };
}
```

### 2. Microservices Architecture

```typescript
// apps/api/src/architecture/microservices.ts
export interface MicroserviceRegistry {
  services: {
    api: {
      port: 3333;
      protocol: 'HTTP/REST';
      responsibilities: ['CRUD', 'Auth', 'Business Logic'];
    };
    aiPipeline: {
      port: 8000;
      protocol: 'AMQP/HTTP';
      responsibilities: ['Document Processing', 'AI Analysis'];
    };
    notifications: {
      port: 8001;
      protocol: 'WebSocket/AMQP';
      responsibilities: ['Real-time Updates', 'Email/SMS'];
    };
    scheduler: {
      port: 8002;
      protocol: 'AMQP';
      responsibilities: ['Cron Jobs', 'Task Scheduling'];
    };
  };
}

// Service Communication Pattern
export class ServiceBus {
  private amqpConnection: Connection;
  private httpClients: Map<string, AxiosInstance>;

  async publishEvent(event: DomainEvent): Promise<void> {
    const exchange = this.getExchange(event.type);
    await this.amqpConnection.publish(exchange, event);
  }

  async callService<T>(
    service: string,
    method: string,
    data: any
  ): Promise<T> {
    const client = this.httpClients.get(service);
    const response = await client.post(`/${method}`, data);
    return response.data;
  }
}
```

### 3. Domain-Driven Design (DDD)

```typescript
// libs/shared/domain/aggregates/project.aggregate.ts
export class ProjectAggregate {
  private id: ProjectId;
  private state: ProjectState;
  private events: DomainEvent[] = [];

  constructor(private readonly repository: ProjectRepository) {}

  async createFromLead(leadId: LeadId): Promise<void> {
    // Business invariants
    if (this.state !== 'NEW') {
      throw new InvalidStateTransition();
    }

    const lead = await this.repository.getLead(leadId);
    this.validateLeadEligibility(lead);

    // State mutation
    this.state = 'PLANNING';
    
    // Domain event
    this.addEvent(new ProjectCreatedFromLead({
      projectId: this.id,
      leadId,
      timestamp: new Date()
    }));
  }

  private validateLeadEligibility(lead: Lead): void {
    if (lead.status !== 'QUALIFIED') {
      throw new LeadNotQualifiedError();
    }
    if (!lead.hasFloorPlan) {
      throw new MissingFloorPlanError();
    }
  }

  commit(): DomainEvent[] {
    const events = [...this.events];
    this.events = [];
    return events;
  }
}

// Value Objects
export class Money {
  constructor(
    private readonly amount: number,
    private readonly currency: 'DKK' | 'EUR' | 'USD'
  ) {
    if (amount < 0) {
      throw new InvalidMoneyAmount();
    }
  }

  add(other: Money): Money {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError();
    }
    return new Money(this.amount + other.amount, this.currency);
  }

  toDKK(exchangeRate?: number): Money {
    if (this.currency === 'DKK') return this;
    const rate = exchangeRate || this.getExchangeRate();
    return new Money(this.amount * rate, 'DKK');
  }
}
```

### 4. Event-Driven Architecture

```typescript
// apps/api/src/events/event-bus.ts
export interface EventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe(eventType: string, handler: EventHandler): void;
}

export class RabbitMQEventBus implements EventBus {
  private connection: Connection;
  private channel: Channel;
  private handlers = new Map<string, EventHandler[]>();

  async initialize(): Promise<void> {
    this.connection = await connect('amqp://rabbitmq:5672');
    this.channel = await this.connection.createChannel();
    
    // Setup exchanges and queues
    await this.setupTopology();
    
    // Start consuming
    await this.startConsumers();
  }

  private async setupTopology(): Promise<void> {
    // Domain events exchange
    await this.channel.assertExchange('domain.events', 'topic', {
      durable: true
    });

    // Dead letter exchange
    await this.channel.assertExchange('dlx', 'direct', {
      durable: true
    });

    // Service-specific queues
    for (const [eventType, handlers] of this.handlers) {
      const queueName = `service.${process.env.SERVICE_NAME}.${eventType}`;
      
      await this.channel.assertQueue(queueName, {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': 'dlx',
          'x-message-ttl': 3600000 // 1 hour
        }
      });

      await this.channel.bindQueue(
        queueName,
        'domain.events',
        eventType
      );
    }
  }

  async publish(event: DomainEvent): Promise<void> {
    const message = Buffer.from(JSON.stringify(event));
    
    await this.channel.publish(
      'domain.events',
      event.type,
      message,
      {
        persistent: true,
        timestamp: Date.now(),
        headers: {
          'x-correlation-id': event.correlationId,
          'x-user-id': event.userId
        }
      }
    );
  }

  subscribe(eventType: string, handler: EventHandler): void {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, []);
    }
    this.handlers.get(eventType)!.push(handler);
  }
}

// Event Sourcing for Critical Operations
export class EventStore {
  async append(
    streamId: string,
    events: DomainEvent[],
    expectedVersion: number
  ): Promise<void> {
    const stream = await this.getStream(streamId);
    
    if (stream.version !== expectedVersion) {
      throw new ConcurrencyError();
    }

    const batch = events.map((event, index) => ({
      streamId,
      version: expectedVersion + index + 1,
      eventType: event.type,
      eventData: event,
      metadata: {
        timestamp: new Date(),
        userId: event.userId,
        correlationId: event.correlationId
      }
    }));

    await this.db.eventStream.createMany({ data: batch });
  }

  async getEvents(
    streamId: string,
    fromVersion?: number
  ): Promise<DomainEvent[]> {
    const events = await this.db.eventStream.findMany({
      where: {
        streamId,
        version: { gte: fromVersion || 0 }
      },
      orderBy: { version: 'asc' }
    });

    return events.map(e => e.eventData as DomainEvent);
  }
}
```

## API Design Patterns

### 1. RESTful API Structure

```typescript
// apps/api/src/api/rest-conventions.ts
export const APIConventions = {
  // Resource naming
  resources: {
    plural: true, // /api/projects not /api/project
    kebabCase: true, // /api/floor-plans not /api/floorPlans
    nested: 'shallow' // /api/projects/:id/documents not deep nesting
  },

  // HTTP methods
  methods: {
    GET: 'read',
    POST: 'create',
    PUT: 'full update',
    PATCH: 'partial update',
    DELETE: 'remove'
  },

  // Status codes
  statusCodes: {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    409: 'Conflict',
    422: 'Unprocessable Entity',
    500: 'Internal Server Error'
  }
};

// Standardized API Response
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  meta?: {
    timestamp: string;
    version: string;
    requestId: string;
  };
}

// Pagination
export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    pageSize: number;
    totalPages: number;
    totalItems: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
}
```

### 2. API Versioning Strategy

```typescript
// apps/api/src/api/versioning.ts
export class APIVersioning {
  static setup(app: Express): void {
    // Version in URL path (preferred)
    app.use('/api/v1', v1Routes);
    app.use('/api/v2', v2Routes);

    // Version in header (alternative)
    app.use((req, res, next) => {
      const version = req.headers['api-version'] || 'v1';
      req.apiVersion = version as string;
      next();
    });
  }

  // Deprecation notices
  static deprecationMiddleware(deprecatedIn: string, removeIn: string) {
    return (req: Request, res: Response, next: NextFunction) => {
      res.set({
        'X-API-Deprecation-Date': removeIn,
        'X-API-Deprecation-Info': `Deprecated in ${deprecatedIn}`,
        'X-API-Deprecation-Link': 'https://docs.olgulve.dk/api/migration'
      });
      next();
    };
  }
}
```

### 3. GraphQL Layer (Optional Enhancement)

```typescript
// apps/api/src/graphql/schema.ts
import { buildSchema } from 'type-graphql';

@ObjectType()
export class Project {
  @Field(() => ID)
  id: string;

  @Field()
  name: string;

  @Field(() => [Document])
  documents: Document[];

  @Field(() => ProjectMetrics)
  @Authorized(['ADMIN', 'MANAGER'])
  metrics: ProjectMetrics;
}

@Resolver(Project)
export class ProjectResolver {
  @Query(() => Project)
  @Authorized()
  async project(@Arg('id') id: string): Promise<Project> {
    return this.projectService.findById(id);
  }

  @Mutation(() => Project)
  @Authorized(['ADMIN', 'MANAGER'])
  async createProject(
    @Arg('input') input: CreateProjectInput,
    @Ctx() context: Context
  ): Promise<Project> {
    return this.projectService.create(input, context.user);
  }

  @FieldResolver(() => [Document])
  async documents(
    @Root() project: Project,
    @Ctx() context: Context
  ): Promise<Document[]> {
    // N+1 query prevention with DataLoader
    return context.documentLoader.load(project.id);
  }
}
```

## Authentication & Authorization

### 1. Multi-Layer Security

```typescript
// apps/web/lib/auth/multi-factor.ts
export class MultiFactorAuth {
  // JWT with refresh tokens
  async generateTokenPair(user: User): Promise<TokenPair> {
    const accessToken = jwt.sign(
      { 
        userId: user.id, 
        role: user.role,
        permissions: user.permissions 
      },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );

    const refreshToken = jwt.sign(
      { userId: user.id, tokenId: uuid() },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: '7d' }
    );

    // Store refresh token in database
    await this.storeRefreshToken(user.id, refreshToken);

    return { accessToken, refreshToken };
  }

  // OAuth2 integration
  async handleOAuth2Callback(
    provider: 'google' | 'microsoft',
    code: string
  ): Promise<User> {
    const tokens = await this.exchangeCodeForTokens(provider, code);
    const profile = await this.getUserProfile(provider, tokens);
    
    return this.findOrCreateUser(profile);
  }

  // API Key for service-to-service
  async validateAPIKey(key: string): Promise<Service> {
    const hashedKey = await this.hashAPIKey(key);
    const service = await this.db.service.findUnique({
      where: { apiKey: hashedKey }
    });

    if (!service || !service.active) {
      throw new InvalidAPIKeyError();
    }

    // Rate limiting check
    await this.checkRateLimit(service.id);

    return service;
  }
}

// Role-Based Access Control (RBAC)
export class AccessControl {
  private permissions = new Map<Role, Permission[]>();

  constructor() {
    this.setupPermissions();
  }

  private setupPermissions(): void {
    this.permissions.set('ADMIN', [
      'projects:*',
      'users:*',
      'settings:*',
      'reports:*'
    ]);

    this.permissions.set('MANAGER', [
      'projects:*',
      'users:read',
      'users:update',
      'reports:*'
    ]);

    this.permissions.set('USER', [
      'projects:read',
      'projects:create:own',
      'projects:update:own',
      'reports:read:own'
    ]);
  }

  hasPermission(
    user: User,
    resource: string,
    action: string,
    context?: any
  ): boolean {
    const userPermissions = this.permissions.get(user.role) || [];
    
    // Check wildcards
    if (userPermissions.includes(`${resource}:*`)) {
      return true;
    }

    // Check specific permission
    const permission = `${resource}:${action}`;
    if (userPermissions.includes(permission)) {
      return true;
    }

    // Check ownership-based permissions
    if (context?.ownerId === user.id) {
      const ownPermission = `${resource}:${action}:own`;
      return userPermissions.includes(ownPermission);
    }

    return false;
  }
}
```

### 2. Security Headers & CORS

```typescript
// apps/api/src/middleware/security.ts
export class SecurityMiddleware {
  static configure(app: Express): void {
    // Helmet for security headers
    app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'", 'wss:', 'https:'],
        }
      },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
      }
    }));

    // CORS configuration
    const corsOptions: cors.CorsOptions = {
      origin: (origin, callback) => {
        const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [];
        
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
      exposedHeaders: ['X-Total-Count', 'X-Page-Count'],
      maxAge: 86400 // 24 hours
    };

    app.use(cors(corsOptions));

    // Rate limiting
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100, // limit each IP to 100 requests per windowMs
      message: 'Too many requests from this IP',
      standardHeaders: true,
      legacyHeaders: false,
    });

    app.use('/api', limiter);

    // API-specific rate limiting
    const apiKeyLimiter = rateLimit({
      windowMs: 60 * 1000, // 1 minute
      max: 60, // 60 requests per minute for API keys
      keyGenerator: (req) => req.headers['x-api-key'] as string,
      skip: (req) => !req.headers['x-api-key']
    });

    app.use('/api', apiKeyLimiter);
  }
}
```

## Data Layer Architecture

### 1. Repository Pattern

```typescript
// libs/shared/repositories/base.repository.ts
export abstract class BaseRepository<T, ID> {
  constructor(protected readonly prisma: PrismaClient) {}

  abstract findById(id: ID): Promise<T | null>;
  abstract findAll(options?: FindOptions): Promise<T[]>;
  abstract create(data: Partial<T>): Promise<T>;
  abstract update(id: ID, data: Partial<T>): Promise<T>;
  abstract delete(id: ID): Promise<void>;

  // Common query helpers
  protected applyPagination<Q>(
    query: Q,
    options: PaginationOptions
  ): Q {
    const { page = 1, pageSize = 20 } = options;
    return {
      ...query,
      skip: (page - 1) * pageSize,
      take: pageSize
    };
  }

  protected applySorting<Q>(
    query: Q,
    options: SortingOptions
  ): Q {
    const { sortBy = 'createdAt', sortOrder = 'desc' } = options;
    return {
      ...query,
      orderBy: { [sortBy]: sortOrder }
    };
  }
}

// apps/api/src/repositories/project.repository.ts
export class ProjectRepository extends BaseRepository<Project, string> {
  async findById(id: string): Promise<Project | null> {
    return this.prisma.project.findUnique({
      where: { id },
      include: this.defaultIncludes()
    });
  }

  async findByLeadId(leadId: string): Promise<Project | null> {
    return this.prisma.project.findFirst({
      where: { leadId },
      include: this.defaultIncludes()
    });
  }

  async findWithDocuments(id: string): Promise<ProjectWithDocuments> {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: {
        ...this.defaultIncludes(),
        documents: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    if (!project) {
      throw new ProjectNotFoundError(id);
    }

    return project;
  }

  private defaultIncludes() {
    return {
      lead: true,
      assignedTo: true,
      createdBy: true
    };
  }
}
```

### 2. Unit of Work Pattern

```typescript
// apps/api/src/patterns/unit-of-work.ts
export class UnitOfWork {
  private operations: Array<() => Promise<any>> = [];
  private rollbacks: Array<() => Promise<void>> = [];

  constructor(private readonly prisma: PrismaClient) {}

  register(
    operation: () => Promise<any>,
    rollback?: () => Promise<void>
  ): void {
    this.operations.push(operation);
    if (rollback) {
      this.rollbacks.push(rollback);
    }
  }

  async commit(): Promise<void> {
    const results = [];
    
    try {
      // Execute all operations in a transaction
      await this.prisma.$transaction(async (tx) => {
        for (const operation of this.operations) {
          const result = await operation.call(tx);
          results.push(result);
        }
      });
    } catch (error) {
      // Execute rollbacks in reverse order
      for (const rollback of this.rollbacks.reverse()) {
        try {
          await rollback();
        } catch (rollbackError) {
          console.error('Rollback failed:', rollbackError);
        }
      }
      throw error;
    }

    // Clear operations after successful commit
    this.operations = [];
    this.rollbacks = [];
  }
}

// Usage example
export class ProjectService {
  async convertLeadToProject(leadId: string): Promise<Project> {
    const uow = new UnitOfWork(this.prisma);

    let project: Project;
    let documents: Document[] = [];

    // Register project creation
    uow.register(
      async () => {
        project = await this.prisma.project.create({
          data: {
            leadId,
            status: 'PLANNING',
            name: `Project from Lead ${leadId}`
          }
        });
        return project;
      },
      async () => {
        // Rollback: Delete project if created
        if (project) {
          await this.prisma.project.delete({
            where: { id: project.id }
          });
        }
      }
    );

    // Register document migration
    uow.register(
      async () => {
        const leadDocuments = await this.prisma.document.findMany({
          where: { leadId }
        });

        documents = await Promise.all(
          leadDocuments.map(doc =>
            this.prisma.document.create({
              data: {
                ...doc,
                projectId: project.id,
                leadId: null
              }
            })
          )
        );
        return documents;
      },
      async () => {
        // Rollback: Delete migrated documents
        if (documents.length > 0) {
          await this.prisma.document.deleteMany({
            where: {
              id: { in: documents.map(d => d.id) }
            }
          });
        }
      }
    );

    // Register lead status update
    uow.register(async () => {
      await this.prisma.lead.update({
        where: { id: leadId },
        data: { 
          status: 'CONVERTED',
          convertedToProjectId: project.id
        }
      });
    });

    // Commit all operations
    await uow.commit();

    return project!;
  }
}
```

### 3. Query Optimization

```typescript
// apps/api/src/optimization/query-optimizer.ts
export class QueryOptimizer {
  // Prevent N+1 queries with DataLoader
  static createDataLoader<T, K>(
    batchFn: (keys: K[]) => Promise<T[]>
  ): DataLoader<K, T> {
    return new DataLoader(batchFn, {
      cache: true,
      batchScheduleFn: (callback) => setTimeout(callback, 10)
    });
  }

  // Cursor-based pagination for large datasets
  static async paginateWithCursor<T>(
    model: any,
    options: CursorPaginationOptions
  ): Promise<CursorPaginatedResult<T>> {
    const { cursor, take = 20, where, orderBy } = options;

    const items = await model.findMany({
      where: {
        ...where,
        ...(cursor && {
          id: { gt: cursor }
        })
      },
      take: take + 1,
      orderBy: orderBy || { id: 'asc' }
    });

    const hasMore = items.length > take;
    const edges = items.slice(0, take);

    return {
      edges,
      pageInfo: {
        hasNextPage: hasMore,
        endCursor: edges[edges.length - 1]?.id || null
      }
    };
  }

  // Query result caching
  static async withCache<T>(
    key: string,
    fn: () => Promise<T>,
    ttl: number = 300
  ): Promise<T> {
    const cached = await redis.get(key);
    
    if (cached) {
      return JSON.parse(cached);
    }

    const result = await fn();
    await redis.setex(key, ttl, JSON.stringify(result));
    
    return result;
  }

  // Database query analysis
  static async analyzeQuery(sql: string): Promise<QueryAnalysis> {
    const result = await prisma.$queryRaw`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${Prisma.raw(sql)}
    `;

    return {
      executionTime: result[0]['Execution Time'],
      planningTime: result[0]['Planning Time'],
      totalCost: result[0]['Plan']['Total Cost'],
      recommendations: this.generateRecommendations(result[0])
    };
  }
}
```

## Error Handling Architecture

### 1. Structured Error System

```typescript
// libs/shared/errors/base.error.ts
export abstract class BaseError extends Error {
  abstract statusCode: number;
  abstract code: string;
  abstract isOperational: boolean;

  constructor(
    message: string,
    public details?: any,
    public correlationId?: string
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this);
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      details: this.details,
      correlationId: this.correlationId,
      timestamp: new Date().toISOString()
    };
  }
}

// Business logic errors
export class BusinessRuleViolation extends BaseError {
  statusCode = 422;
  code = 'BUSINESS_RULE_VIOLATION';
  isOperational = true;

  constructor(rule: string, context?: any) {
    super(`Business rule violated: ${rule}`, context);
  }
}

// Validation errors
export class ValidationError extends BaseError {
  statusCode = 400;
  code = 'VALIDATION_ERROR';
  isOperational = true;

  constructor(errors: ZodError) {
    const formatted = errors.errors.map(e => ({
      field: e.path.join('.'),
      message: e.message
    }));
    super('Validation failed', formatted);
  }
}

// Infrastructure errors
export class DatabaseConnectionError extends BaseError {
  statusCode = 503;
  code = 'DATABASE_CONNECTION_ERROR';
  isOperational = false;

  constructor(originalError: Error) {
    super('Database connection failed', {
      original: originalError.message
    });
  }
}
```

### 2. Global Error Handler

```typescript
// apps/api/src/middleware/error-handler.ts
export class ErrorHandler {
  static handle() {
    return (
      err: Error,
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      // Log error
      logger.error({
        error: err,
        request: {
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: req.body
        },
        correlationId: req.correlationId
      });

      // Handle known errors
      if (err instanceof BaseError) {
        return res.status(err.statusCode).json({
          success: false,
          error: err.toJSON()
        });
      }

      // Handle Prisma errors
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        const prismaError = this.handlePrismaError(err);
        return res.status(prismaError.statusCode).json({
          success: false,
          error: prismaError.toJSON()
        });
      }

      // Handle unknown errors
      const correlationId = req.correlationId || uuid();
      
      // Send alert for non-operational errors
      if (!this.isOperationalError(err)) {
        AlertService.sendCriticalAlert({
          error: err,
          correlationId,
          service: 'api'
        });
      }

      // Generic error response
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred',
          correlationId
        }
      });
    };
  }

  private static handlePrismaError(
    error: Prisma.PrismaClientKnownRequestError
  ): BaseError {
    switch (error.code) {
      case 'P2002':
        return new ConflictError('Duplicate entry', {
          field: error.meta?.target
        });
      case 'P2025':
        return new NotFoundError('Record not found');
      case 'P2003':
        return new BusinessRuleViolation('Foreign key constraint failed');
      default:
        return new DatabaseError(error.message);
    }
  }

  private static isOperationalError(error: any): boolean {
    if (error instanceof BaseError) {
      return error.isOperational;
    }
    return false;
  }
}

// Circuit breaker for external services
export class CircuitBreaker {
  private failures = 0;
  private lastFailureTime?: Date;
  private state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';

  constructor(
    private readonly threshold: number = 5,
    private readonly timeout: number = 60000
  ) {}

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (this.shouldAttemptReset()) {
        this.state = 'HALF_OPEN';
      } else {
        throw new ServiceUnavailableError('Circuit breaker is open');
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.failures = 0;
    this.state = 'CLOSED';
  }

  private onFailure(): void {
    this.failures++;
    this.lastFailureTime = new Date();
    
    if (this.failures >= this.threshold) {
      this.state = 'OPEN';
    }
  }

  private shouldAttemptReset(): boolean {
    if (!this.lastFailureTime) return false;
    
    const now = new Date();
    const timeSinceLastFailure = now.getTime() - this.lastFailureTime.getTime();
    
    return timeSinceLastFailure >= this.timeout;
  }
}
```

## Performance Architecture

### 1. Caching Strategy

```typescript
// apps/api/src/cache/cache-manager.ts
export class CacheManager {
  private redis: Redis;
  private localCache = new Map<string, CacheEntry>();

  constructor() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST,
      port: parseInt(process.env.REDIS_PORT || '6379'),
      db: 0,
      retryStrategy: (times) => Math.min(times * 50, 2000)
    });
  }

  // Multi-layer caching
  async get<T>(key: string): Promise<T | null> {
    // L1: Local memory cache
    const local = this.localCache.get(key);
    if (local && !this.isExpired(local)) {
      return local.value as T;
    }

    // L2: Redis cache
    const cached = await this.redis.get(key);
    if (cached) {
      const value = JSON.parse(cached);
      
      // Populate L1 cache
      this.localCache.set(key, {
        value,
        expiry: Date.now() + 60000 // 1 minute local cache
      });
      
      return value;
    }

    return null;
  }

  // Cache invalidation patterns
  async invalidate(pattern: string): Promise<void> {
    // Clear local cache
    for (const key of this.localCache.keys()) {
      if (this.matchesPattern(key, pattern)) {
        this.localCache.delete(key);
      }
    }

    // Clear Redis cache
    const keys = await this.redis.keys(pattern);
    if (keys.length > 0) {
      await this.redis.del(...keys);
    }

    // Publish invalidation event
    await this.redis.publish('cache:invalidation', pattern);
  }

  // Cache warming
  async warm(keys: CacheWarmingConfig[]): Promise<void> {
    await Promise.all(
      keys.map(async ({ key, fetcher, ttl }) => {
        const value = await fetcher();
        await this.set(key, value, ttl);
      })
    );
  }

  // Cache-aside pattern with automatic refresh
  async getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: CacheOptions = {}
  ): Promise<T> {
    const { ttl = 300, staleWhileRevalidate = false } = options;

    const cached = await this.get<T>(key);
    
    if (cached) {
      if (staleWhileRevalidate) {
        // Return stale data and refresh in background
        this.refreshInBackground(key, fetcher, ttl);
      }
      return cached;
    }

    const value = await fetcher();
    await this.set(key, value, ttl);
    
    return value;
  }

  private async refreshInBackground(
    key: string,
    fetcher: () => Promise<any>,
    ttl: number
  ): Promise<void> {
    setImmediate(async () => {
      try {
        const value = await fetcher();
        await this.set(key, value, ttl);
      } catch (error) {
        logger.error('Background cache refresh failed', { key, error });
      }
    });
  }
}
```

### 2. Database Performance

```typescript
// apps/api/src/optimization/database-performance.ts
export class DatabasePerformance {
  // Connection pooling configuration
  static configurePrisma(): PrismaClient {
    return new PrismaClient({
      datasources: {
        db: {
          url: process.env.DATABASE_URL
        }
      },
      log: [
        { level: 'warn', emit: 'event' },
        { level: 'error', emit: 'event' },
        { level: 'query', emit: 'event' }
      ]
    });
  }

  // Query performance monitoring
  static setupQueryMonitoring(prisma: PrismaClient): void {
    prisma.$on('query' as any, (e: any) => {
      if (e.duration > 1000) {
        logger.warn('Slow query detected', {
          query: e.query,
          duration: e.duration,
          params: e.params
        });

        // Store for analysis
        SlowQueryLog.record({
          query: e.query,
          duration: e.duration,
          timestamp: new Date()
        });
      }
    });
  }

  // Index recommendations
  static async analyzeIndexes(table: string): Promise<IndexRecommendation[]> {
    const result = await prisma.$queryRaw`
      SELECT 
        schemaname,
        tablename,
        attname,
        n_distinct,
        correlation
      FROM pg_stats
      WHERE tablename = ${table}
      ORDER BY n_distinct DESC
    `;

    return this.generateIndexRecommendations(result);
  }

  // Batch operations for performance
  static async batchInsert<T>(
    model: any,
    data: T[],
    batchSize: number = 1000
  ): Promise<void> {
    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      await model.createMany({ data: batch });
    }
  }

  // Read replica routing
  static getReadReplica(): PrismaClient {
    const replicas = process.env.READ_REPLICA_URLS?.split(',') || [];
    const replica = replicas[Math.floor(Math.random() * replicas.length)];
    
    return new PrismaClient({
      datasources: {
        db: { url: replica }
      }
    });
  }
}
```

## Testing Architecture

### 1. Test Structure

```typescript
// tests/setup/test-environment.ts
export class TestEnvironment {
  private static instance: TestEnvironment;
  private testDb: PrismaClient;
  private mockRedis: Redis;
  private mockRabbitMQ: Connection;

  static async setup(): Promise<TestEnvironment> {
    if (!this.instance) {
      this.instance = new TestEnvironment();
      await this.instance.initialize();
    }
    return this.instance;
  }

  private async initialize(): Promise<void> {
    // Setup test database
    process.env.DATABASE_URL = 'postgresql://test:test@localhost:5433/test';
    this.testDb = new PrismaClient();
    
    // Run migrations
    await exec('npx prisma migrate deploy');
    
    // Setup mock services
    this.mockRedis = new RedisMock();
    this.mockRabbitMQ = await this.setupMockRabbitMQ();
  }

  async cleanup(): Promise<void> {
    // Clean database
    await this.testDb.$executeRaw`TRUNCATE TABLE ${tables} CASCADE`;
    
    // Clear caches
    await this.mockRedis.flushall();
    
    // Clear queues
    await this.clearQueues();
  }

  // Test data factories
  createFactory<T>(model: string, defaults: Partial<T>) {
    return new Factory<T>(this.testDb, model, defaults);
  }
}

// Test utilities
export class TestUtils {
  // API testing helper
  static createAuthenticatedAgent(
    app: Express,
    user: User
  ): SuperTest<Test> {
    const agent = request.agent(app);
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!);
    
    agent.set('Authorization', `Bearer ${token}`);
    return agent;
  }

  // Mock external services
  static mockExternalService(service: string): MockService {
    return nock(`https://${service}.example.com`)
      .persist()
      .defaultReplyHeaders({
        'Content-Type': 'application/json'
      });
  }

  // Wait for async events
  static async waitForEvent(
    eventBus: EventBus,
    eventType: string,
    timeout: number = 5000
  ): Promise<DomainEvent> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timeout waiting for event: ${eventType}`));
      }, timeout);

      eventBus.once(eventType, (event) => {
        clearTimeout(timer);
        resolve(event);
      });
    });
  }
}
```

### 2. Test Patterns

```typescript
// tests/integration/project.test.ts
describe('Project Management', () => {
  let env: TestEnvironment;
  let app: Express;
  let agent: SuperTest<Test>;
  let factory: Factory;

  beforeAll(async () => {
    env = await TestEnvironment.setup();
    app = createApp();
    factory = env.createFactory('project');
  });

  beforeEach(async () => {
    await env.cleanup();
    const user = await factory.create('user', { role: 'MANAGER' });
    agent = TestUtils.createAuthenticatedAgent(app, user);
  });

  describe('Lead to Project Conversion', () => {
    it('should convert qualified lead to project', async () => {
      // Arrange
      const lead = await factory.create('lead', {
        status: 'QUALIFIED',
        hasFloorPlan: true
      });

      const mockAI = TestUtils.mockExternalService('ai-pipeline');
      mockAI
        .post('/process')
        .reply(200, { measurements: { area: 100 } });

      // Act
      const response = await agent
        .post(`/api/leads/${lead.id}/convert`)
        .send({ projectName: 'Test Project' });

      // Assert
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        id: expect.any(String),
        leadId: lead.id,
        status: 'PLANNING',
        name: 'Test Project'
      });

      // Verify side effects
      const updatedLead = await prisma.lead.findUnique({
        where: { id: lead.id }
      });
      expect(updatedLead?.status).toBe('CONVERTED');

      // Verify events
      const event = await TestUtils.waitForEvent(
        eventBus,
        'project.created'
      );
      expect(event.payload.leadId).toBe(lead.id);
    });

    it('should handle concurrent conversions', async () => {
      const lead = await factory.create('lead', {
        status: 'QUALIFIED'
      });

      // Act - Simulate concurrent requests
      const promises = Array(5).fill(null).map(() =>
        agent.post(`/api/leads/${lead.id}/convert`)
      );

      const results = await Promise.allSettled(promises);

      // Assert - Only one should succeed
      const successful = results.filter(r => r.status === 'fulfilled');
      const failed = results.filter(r => r.status === 'rejected');

      expect(successful).toHaveLength(1);
      expect(failed).toHaveLength(4);
    });
  });

  describe('Performance', () => {
    it('should handle large dataset queries efficiently', async () => {
      // Create test data
      await factory.createMany('project', 10000);

      const start = Date.now();
      
      const response = await agent
        .get('/api/projects')
        .query({ page: 1, pageSize: 50 });

      const duration = Date.now() - start;

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(50);
      expect(duration).toBeLessThan(500); // Should respond within 500ms
    });
  });
});
```

## Monitoring & Observability

### 1. Structured Logging

```typescript
// apps/api/src/logging/logger.ts
import winston from 'winston';
import { ElasticsearchTransport } from 'winston-elasticsearch';

export class Logger {
  private winston: winston.Logger;

  constructor() {
    this.winston = winston.createLogger({
      level: process.env.LOG_LEVEL || 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      defaultMeta: {
        service: process.env.SERVICE_NAME,
        environment: process.env.NODE_ENV,
        version: process.env.APP_VERSION
      },
      transports: this.getTransports()
    });
  }

  private getTransports(): winston.transport[] {
    const transports: winston.transport[] = [
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.colorize(),
          winston.format.simple()
        )
      })
    ];

    if (process.env.ELASTICSEARCH_URL) {
      transports.push(
        new ElasticsearchTransport({
          level: 'info',
          clientOpts: {
            node: process.env.ELASTICSEARCH_URL
          },
          index: 'logs',
          dataStream: true
        })
      );
    }

    return transports;
  }

  // Contextual logging
  child(context: any): Logger {
    const childLogger = new Logger();
    childLogger.winston = this.winston.child(context);
    return childLogger;
  }

  // Log with correlation ID
  log(level: string, message: string, meta?: any): void {
    this.winston.log(level, message, {
      ...meta,
      correlationId: meta?.correlationId || getCurrentCorrelationId()
    });
  }
}

// Request logging middleware
export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  const correlationId = req.headers['x-correlation-id'] || uuid();
  
  req.correlationId = correlationId as string;
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    
    logger.info('HTTP Request', {
      correlationId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration,
      userAgent: req.headers['user-agent'],
      ip: req.ip
    });
  });
  
  next();
};
```

### 2. Metrics & Tracing

```typescript
// apps/api/src/monitoring/metrics.ts
import { Registry, Counter, Histogram, Gauge } from 'prom-client';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';

export class MetricsCollector {
  private registry: Registry;
  private httpDuration: Histogram;
  private httpRequests: Counter;
  private activeConnections: Gauge;
  
  constructor() {
    this.registry = new Registry();
    
    // HTTP metrics
    this.httpDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.1, 0.5, 1, 2, 5]
    });
    
    this.httpRequests = new Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'route', 'status']
    });
    
    // Business metrics
    this.registry.registerMetric(
      new Counter({
        name: 'projects_created_total',
        help: 'Total number of projects created',
        labelNames: ['source']
      })
    );
    
    this.registry.registerMetric(
      new Gauge({
        name: 'ai_processing_queue_size',
        help: 'Number of documents in AI processing queue'
      })
    );
    
    // OpenTelemetry tracing
    this.setupTracing();
  }
  
  private setupTracing(): void {
    const sdk = new NodeSDK({
      serviceName: process.env.SERVICE_NAME,
      traceExporter: new JaegerExporter({
        endpoint: process.env.JAEGER_ENDPOINT
      }),
      instrumentations: [
        new HttpInstrumentation(),
        new ExpressInstrumentation(),
        new PrismaInstrumentation()
      ]
    });
    
    sdk.start();
  }
  
  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const start = Date.now();
      
      res.on('finish', () => {
        const duration = (Date.now() - start) / 1000;
        const route = req.route?.path || 'unknown';
        const labels = {
          method: req.method,
          route,
          status: res.statusCode.toString()
        };
        
        this.httpDuration.observe(labels, duration);
        this.httpRequests.inc(labels);
      });
      
      next();
    };
  }
  
  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }
}

// Health checks
export class HealthChecker {
  async check(): Promise<HealthStatus> {
    const checks = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkRabbitMQ(),
      this.checkMinIO()
    ]);
    
    const status = checks.every(c => c.status === 'healthy') 
      ? 'healthy' 
      : 'unhealthy';
    
    return {
      status,
      version: process.env.APP_VERSION,
      uptime: process.uptime(),
      checks
    };
  }
  
  private async checkDatabase(): Promise<ComponentHealth> {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { component: 'database', status: 'healthy' };
    } catch (error) {
      return { 
        component: 'database', 
        status: 'unhealthy',
        error: error.message 
      };
    }
  }
}
```

## Deployment Architecture

### 1. Blue-Green Deployment

```yaml
# kubernetes/deployment-blue-green.yaml
apiVersion: v1
kind: Service
metadata:
  name: api-service
spec:
  selector:
    app: api
    version: ${ACTIVE_VERSION}
  ports:
    - port: 80
      targetPort: 3333

---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-blue
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
      version: blue
  template:
    metadata:
      labels:
        app: api
        version: blue
    spec:
      containers:
      - name: api
        image: olgulve/api:${BLUE_VERSION}
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: database-secret
              key: url
        livenessProbe:
          httpGet:
            path: /health
            port: 3333
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /ready
            port: 3333
          initialDelaySeconds: 5
          periodSeconds: 5

---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-green
spec:
  replicas: 0  # Scale up during deployment
  selector:
    matchLabels:
      app: api
      version: green
  template:
    metadata:
      labels:
        app: api
        version: green
    spec:
      containers:
      - name: api
        image: olgulve/api:${GREEN_VERSION}
```

### 2. Deployment Scripts

```bash
#!/bin/bash
# scripts/deploy-blue-green.sh

set -e

# Configuration
BLUE_VERSION=$1
GREEN_VERSION=$2
NAMESPACE="production"

echo "Starting Blue-Green Deployment"
echo "Blue Version: $BLUE_VERSION"
echo "Green Version: $GREEN_VERSION"

# Step 1: Deploy Green version with 0 replicas
kubectl set image deployment/api-green \
  api=olgulve/api:$GREEN_VERSION \
  -n $NAMESPACE

# Step 2: Scale up Green deployment
kubectl scale deployment api-green --replicas=3 -n $NAMESPACE

# Step 3: Wait for Green deployment to be ready
kubectl rollout status deployment/api-green -n $NAMESPACE

# Step 4: Run smoke tests
npm run test:smoke -- --url=https://api-green.olgulve.dk

# Step 5: Switch traffic to Green
kubectl patch service api-service \
  -p '{"spec":{"selector":{"version":"green"}}}' \
  -n $NAMESPACE

# Step 6: Monitor for 5 minutes
sleep 300

# Step 7: Check error rate
ERROR_RATE=$(curl -s http://prometheus:9090/api/v1/query \
  --data-urlencode 'query=rate(http_requests_total{status=~"5.."}[5m])' \
  | jq '.data.result[0].value[1]')

if (( $(echo "$ERROR_RATE > 0.01" | bc -l) )); then
  echo "High error rate detected, rolling back"
  kubectl patch service api-service \
    -p '{"spec":{"selector":{"version":"blue"}}}' \
    -n $NAMESPACE
  exit 1
fi

# Step 8: Scale down Blue deployment
kubectl scale deployment api-blue --replicas=0 -n $NAMESPACE

echo "Deployment successful!"
```

## Summary

This architecture document provides:

1. **System Architecture**: Microservices, DDD, event-driven patterns
2. **API Design**: RESTful conventions, versioning, GraphQL options
3. **Authentication**: Multi-layer security, RBAC, OAuth2
4. **Data Layer**: Repository pattern, Unit of Work, query optimization
5. **Error Handling**: Structured errors, global handlers, circuit breakers
6. **Performance**: Caching strategies, database optimization, monitoring
7. **Testing**: Test structure, patterns, utilities
8. **Monitoring**: Structured logging, metrics, tracing
9. **Deployment**: Blue-green deployment, Kubernetes, automation

Each section includes production-ready code that Sonnet can directly implement, following best practices and patterns established in the codebase.