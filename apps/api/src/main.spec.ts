import request from 'supertest';
import { app } from './main';

describe('API Server', () => {
  describe('Health Endpoints', () => {
    it('should respond with health status on /health', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toEqual({
        status: 'ok',
        timestamp: expect.any(String),
        service: 'OL Gulve API'
      });
    });

    it('should respond with BFF health status on /bff/health', async () => {
      const response = await request(app)
        .get('/bff/health')
        .expect(200);

      expect(response.body).toEqual({
        status: 'ok',
        timestamp: expect.any(String),
        service: 'BFF Layer'
      });
    });

    it('should respond with Core API health status on /api/health', async () => {
      const response = await request(app)
        .get('/api/health')
        .expect(200);

      expect(response.body).toEqual({
        status: 'ok',
        timestamp: expect.any(String),
        service: 'Core API'
      });
    });
  });

  describe('Error Handling', () => {
    it('should handle 404 errors with proper JSON response', async () => {
      const response = await request(app)
        .get('/nonexistent')
        .expect(404);

      expect(response.body).toEqual({
        error: 'Not Found',
        message: 'The requested resource was not found',
        status: 404
      });
    });

    it('should handle errors with proper error structure', async () => {
      const response = await request(app)
        .get('/api/test-error')
        .expect(500);

      expect(response.body).toMatchObject({
        error: expect.any(String),
        message: expect.any(String),
        status: 500
      });
    });
  });

  describe('BFF Layer', () => {
    it('should have CORS enabled for frontend requests', async () => {
      const response = await request(app)
        .options('/bff/health')
        .expect(204);

      expect(response.headers['access-control-allow-origin']).toBeDefined();
    });

    it('should proxy requests to core API', async () => {
      const response = await request(app)
        .get('/bff/proxy/health')
        .expect(200);

      expect(response.body).toMatchObject({
        status: 'ok',
        service: 'Core API'
      });
    });
  });

  describe('Core API Layer', () => {
    it('should accept JSON requests', async () => {
      const response = await request(app)
        .post('/api/test-json')
        .send({ test: 'data' })
        .set('Content-Type', 'application/json')
        .expect(200);

      expect(response.body).toEqual({
        received: { test: 'data' },
        service: 'Core API'
      });
    });
  });
});