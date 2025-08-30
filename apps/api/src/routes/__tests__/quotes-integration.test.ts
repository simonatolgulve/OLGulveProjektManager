import request from 'supertest';
import { app } from '../../main';
import { prisma } from '../../lib/prisma';
import { getPDFGenerator } from '../../services/pdf-generator';

// Mock the PDF generator for testing
jest.mock('../../services/pdf-generator', () => ({
  getPDFGenerator: jest.fn(),
  cleanupPDFGenerator: jest.fn()
}));

// Mock MinIO client
jest.mock('../../lib/minio', () => ({
  minioClient: {
    getObject: jest.fn(),
    putObject: jest.fn()
  }
}));

describe('Quotes API Integration', () => {
  const mockPDFGenerator = {
    generateQuote: jest.fn()
  };

  beforeAll(() => {
    (getPDFGenerator as jest.Mock).mockResolvedValue(mockPDFGenerator);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/quotes/:quoteId/pdf', () => {
    it('should return 404 for non-existent quote', async () => {
      // Mock Prisma to return null
      jest.spyOn(prisma.quote, 'findUnique').mockResolvedValue(null);

      const response = await request(app)
        .get('/api/quotes/non-existent-id/pdf');

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Not Found');
    });

    it('should generate PDF for existing quote', async () => {
      const mockQuote = {
        id: 'quote-1',
        quoteNumber: 'Q-TEST-001',
        project: {
          rooms: []
        }
      };

      const mockPDFBuffer = Buffer.from('fake-pdf-content');
      
      // Mock Prisma and QuoteManager
      jest.spyOn(prisma.quote, 'findUnique').mockResolvedValue(mockQuote as any);
      
      // Mock the QuoteManager regenerateQuotePDF method by mocking the module
      jest.doMock('../../services/quote-manager', () => ({
        QuoteManager: {
          regenerateQuotePDF: jest.fn().mockResolvedValue(mockPDFBuffer)
        }
      }));

      const { QuoteManager } = await import('../../services/quote-manager');

      const response = await request(app)
        .get('/api/quotes/quote-1/pdf');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toBe('application/pdf; charset=utf-8');
      expect(response.headers['content-disposition']).toContain('Q-TEST-001.pdf');
      expect(QuoteManager.regenerateQuotePDF).toHaveBeenCalledWith('quote-1');
    });
  });

  describe('Route Registration', () => {
    it('should have quotes routes registered', async () => {
      // Test a basic quote endpoint to ensure routes are registered
      const response = await request(app)
        .get('/api/quotes/test-id');

      // Should not return 404 for route not found, but might return 404 for resource not found
      expect(response.status).not.toBe(404);
    });
  });
});