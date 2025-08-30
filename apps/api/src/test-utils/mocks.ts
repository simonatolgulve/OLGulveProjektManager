import { jest } from '@jest/globals';

// Mock functions for database operations
export const createMockPrismaClient = () => ({
  // User operations
  user: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Lead operations
  lead: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Project operations
  project: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Sales case operations
  salesCase: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Document operations
  document: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Quote operations
  quote: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Estimation template operations
  estimationTemplate: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Room operations
  room: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Time entry operations
  timeEntry: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Change order operations
  changeOrder: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    upsert: jest.fn(),
  },
  
  // Transaction operations
  $transaction: jest.fn(),
  $connect: jest.fn(),
  $disconnect: jest.fn(),
  $executeRaw: jest.fn(),
  $queryRaw: jest.fn(),
});

// Mock for Express Request object
export const createMockRequest = (overrides: any = {}) => ({
  body: {},
  params: {},
  query: {},
  headers: {},
  user: null,
  method: 'GET',
  url: '/',
  path: '/',
  ...overrides,
});

// Mock for Express Response object
export const createMockResponse = () => {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  res.redirect = jest.fn().mockReturnValue(res);
  res.cookie = jest.fn().mockReturnValue(res);
  res.clearCookie = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  res.getHeader = jest.fn();
  res.locals = {};
  return res;
};

// Mock for Express NextFunction
export const createMockNext = () => jest.fn();

// Mock for authenticated user in request
export const createAuthenticatedRequest = (user: any, overrides: any = {}) => 
  createMockRequest({
    user,
    headers: {
      authorization: 'Bearer mock-token',
    },
    ...overrides,
  });

// Mock for file upload
export const createMockFile = (overrides: any = {}) => ({
  fieldname: 'file',
  originalname: 'test-file.pdf',
  encoding: '7bit',
  mimetype: 'application/pdf',
  size: 12345,
  buffer: Buffer.from('mock file content'),
  ...overrides,
});

// Mock for multipart form data
export const createMockMulterRequest = (files: any[] = [], overrides: any = {}) =>
  createMockRequest({
    files,
    file: files[0] || null,
    ...overrides,
  });

// Redis mock
export const createMockRedisClient = () => ({
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  exists: jest.fn(),
  expire: jest.fn(),
  ttl: jest.fn(),
  keys: jest.fn(),
  flushall: jest.fn(),
  quit: jest.fn(),
  on: jest.fn(),
  disconnect: jest.fn(),
});

// Queue mock
export const createMockQueue = () => ({
  add: jest.fn(),
  process: jest.fn(),
  on: jest.fn(),
  close: jest.fn(),
  clean: jest.fn(),
  getJobs: jest.fn(),
  getJob: jest.fn(),
  getWaiting: jest.fn(),
  getActive: jest.fn(),
  getCompleted: jest.fn(),
  getFailed: jest.fn(),
});

// MinIO/S3 mock
export const createMockS3Client = () => ({
  upload: jest.fn().mockResolvedValue({ Location: 'https://mock.s3.url/file.pdf' }),
  getObject: jest.fn(),
  deleteObject: jest.fn(),
  listObjects: jest.fn(),
  getSignedUrl: jest.fn(),
});

// JWT mock
export const createMockJWT = () => ({
  sign: jest.fn().mockReturnValue('mock-token'),
  verify: jest.fn().mockReturnValue({ userId: 'test-user-id', role: 'USER' }),
  decode: jest.fn(),
});

// Email service mock
export const createMockEmailService = () => ({
  sendEmail: jest.fn().mockResolvedValue({ messageId: 'mock-message-id' }),
  sendWelcomeEmail: jest.fn().mockResolvedValue(true),
  sendResetPasswordEmail: jest.fn().mockResolvedValue(true),
  sendNotificationEmail: jest.fn().mockResolvedValue(true),
});

// AI service mock
export const createMockAIService = () => ({
  processDocument: jest.fn().mockResolvedValue({
    success: true,
    confidence: 0.95,
    extractedData: { rooms: [], measurements: [] }
  }),
  analyzeImage: jest.fn().mockResolvedValue({
    objects: [],
    confidence: 0.9
  }),
});

// Helper to reset all mocks
export const resetAllMocks = () => {
  jest.clearAllMocks();
};