// Test utilities exports
export * from './factories';
export * from './mocks';
export * from './database';

// Re-export commonly used testing libraries
export { expect, describe, it, beforeEach, afterEach, beforeAll, afterAll, jest } from '@jest/globals';
export { default as request } from 'supertest';

// Test helpers
export const asyncTimeout = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const expectToThrowAsync = async (
  fn: () => Promise<any>, 
  expectedError?: string | RegExp
): Promise<void> => {
  try {
    await fn();
    throw new Error('Expected function to throw but it did not');
  } catch (error: any) {
    if (expectedError) {
      if (typeof expectedError === 'string') {
        expect(error.message).toContain(expectedError);
      } else {
        expect(error.message).toMatch(expectedError);
      }
    }
  }
};

// Common test assertions
export const expectValidationError = (response: any, field?: string) => {
  expect(response.status).toBe(400);
  expect(response.body).toHaveProperty('error');
  if (field) {
    expect(response.body.error).toContain(field);
  }
};

export const expectAuthError = (response: any) => {
  expect(response.status).toBe(401);
  expect(response.body).toHaveProperty('error');
};

export const expectForbiddenError = (response: any) => {
  expect(response.status).toBe(403);
  expect(response.body).toHaveProperty('error');
};

export const expectNotFoundError = (response: any) => {
  expect(response.status).toBe(404);
  expect(response.body).toHaveProperty('error');
};

export const expectSuccessResponse = (response: any, expectedData?: any) => {
  expect(response.status).toBe(200);
  expect(response.body).toHaveProperty('success', true);
  if (expectedData) {
    expect(response.body.data).toMatchObject(expectedData);
  }
};

// API test helpers
export const createTestApp = async () => {
  const express = require('express');
  const app = express();
  
  // Import and setup routes - this will be filled in based on your app structure
  app.use(express.json());
  app.use('/api/v1', await import('../routes'));
  
  return app;
};

export const createAuthenticatedUser = () => ({
  id: 'test-user-id',
  email: 'test@example.com',
  role: 'USER',
  name: 'Test User',
});

export const createAdminUser = () => ({
  id: 'admin-user-id',
  email: 'admin@example.com',
  role: 'ADMIN',
  name: 'Admin User',
});

export const mockAuthMiddleware = (user: any = createAuthenticatedUser()) => {
  return jest.fn((req: any, res: any, next: any) => {
    req.user = user;
    next();
  });
};