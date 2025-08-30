import request from 'supertest';
import { app } from '../main';

describe('Health Check API', () => {
  it('should return health status for main API', async () => {
    const response = await request(app)
      .get('/health')
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'OL Gulve API'
    });

    expect(response.body.timestamp).toBeDefined();
  });

  it('should return health status for core API', async () => {
    const response = await request(app)
      .get('/api/health')
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'Core API'
    });

    expect(response.body.timestamp).toBeDefined();
  });

  it('should return 404 for non-existent routes', async () => {
    await request(app)
      .get('/api/non-existent')
      .expect(404)
      .expect(res => {
        expect(res.body.error).toBe('Not Found');
        expect(res.body.status).toBe(404);
      });
  });
});