import { jest } from '@jest/globals';

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://test:test@localhost:5432/olgulve_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL || 'redis://localhost:6379/1';
process.env.MINIO_ENDPOINT = 'localhost';
process.env.MINIO_PORT = '9000';
process.env.MINIO_ACCESS_KEY = 'testkey';
process.env.MINIO_SECRET_KEY = 'testsecret';
process.env.RABBITMQ_URL = 'amqp://localhost:5672';

// Mock external services for unit tests
jest.mock('./lib/redis', () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    exists: jest.fn(),
    disconnect: jest.fn(),
  },
}));

jest.mock('./lib/rabbitmq', () => ({
  publishToQueue: jest.fn(),
  consumeFromQueue: jest.fn(),
  closeConnection: jest.fn(),
}));

jest.mock('./lib/minio', () => ({
  minioClient: {
    bucketExists: jest.fn(),
    makeBucket: jest.fn(),
    putObject: jest.fn(),
    getObject: jest.fn(),
    removeObject: jest.fn(),
  },
  uploadFile: jest.fn(),
  downloadFile: jest.fn(),
  deleteFile: jest.fn(),
}));

// Global test setup
beforeAll(() => {
  // Suppress console.log during tests unless DEBUG is set
  if (!process.env.DEBUG) {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  }
});

afterAll(async () => {
  // Cleanup any remaining resources
  await new Promise(resolve => setTimeout(resolve, 100));
});

// Reset mocks between tests
afterEach(() => {
  jest.clearAllMocks();
});