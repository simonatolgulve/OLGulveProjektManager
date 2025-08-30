import request from 'supertest';
import { app } from '../../main';
import { prisma } from '../../lib/prisma';

// Mock the authentication middleware
jest.mock('../middleware/auth', () => ({
  authenticateUser: jest.fn((req: any, res: any, next: any) => next()),
  requireAuth: jest.fn((req: any, res: any, next: any) => next()),
  authenticateToken: jest.fn((req: any, res: any, next: any) => next()),
  AuthenticatedRequest: jest.fn(),
}));

// Mock the TimeImportService
jest.mock('../../services/time-import', () => ({
  TimeImportService: {
    processTimeImport: jest.fn(),
    getImportHistory: jest.fn(),
    getImportDetails: jest.fn(),
    deleteImport: jest.fn(),
    retryImport: jest.fn()
  }
}));

const mockTimeImportService = require('../../services/time-import').TimeImportService;

describe('Time Imports API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/time-imports/upload', () => {
    it('should upload and process CSV file successfully', async () => {
      const mockResult = {
        importId: 'test-import-id',
        status: 'COMPLETED',
        totalRows: 2,
        successfulRows: 2,
        failedRows: 0,
        createdEntries: ['entry1', 'entry2'],
        errors: [],
        summary: {
          totalHours: 16,
          totalCost: 11200,
          successRate: 1
        }
      };

      mockTimeImportService.processTimeImport.mockResolvedValue(mockResult);

      const csvContent = `date,startTime,endTime,userEmail,projectId,description,hourlyRate
2024-01-15,09:00,17:00,john.doe@company.com,clr123456789,Flooring installation work,750.00
2024-01-16,08:30,16:30,jane.smith@company.com,clr123456789,Quality control inspection,650.00`;

      const response = await request(app)
        .post('/api/time-imports/upload')
        .attach('file', Buffer.from(csvContent), 'test.csv')
        .expect(201);

      expect(response.body.data.importId).toBe('test-import-id');
      expect(response.body.data.status).toBe('COMPLETED');
      expect(response.body.data.summary.successfulRows).toBe(2);
      expect(mockTimeImportService.processTimeImport).toHaveBeenCalledWith(
        expect.any(Buffer),
        expect.stringContaining('time_import_'),
        'test.csv',
        'test-user-id'
      );
    });

    it('should reject non-CSV files', async () => {
      const response = await request(app)
        .post('/api/time-imports/upload')
        .attach('file', Buffer.from('not a csv'), 'test.txt')
        .expect(400);

      expect(response.body.error).toBe('Validation Error');
      expect(response.body.message).toContain('Only CSV files are allowed');
    });

    it('should reject files that are too large', async () => {
      const largeContent = 'a'.repeat(11 * 1024 * 1024); // 11MB

      const response = await request(app)
        .post('/api/time-imports/upload')
        .attach('file', Buffer.from(largeContent), 'large.csv')
        .expect(400);

      expect(response.body.error).toBe('File Too Large');
    });

    it('should require authentication', async () => {
      // Mock authentication to fail
      jest.doMock('../../middleware/auth', () => ({
        authenticateToken: (req: any, res: any, next: any) => {
          res.status(401).json({ error: 'Authentication Error', message: 'Access token required' });
        }
      }));

      const csvContent = 'date,startTime,endTime,userEmail,projectId\\n2024-01-15,09:00,17:00,test@example.com,project1';

      const response = await request(app)
        .post('/api/time-imports/upload')
        .attach('file', Buffer.from(csvContent), 'test.csv')
        .expect(401);

      expect(response.body.error).toBe('Authentication Error');
    });
  });

  describe('GET /api/time-imports', () => {
    it('should return import history', async () => {
      const mockHistory = {
        imports: [
          {
            id: 'import1',
            originalName: 'test.csv',
            status: 'COMPLETED',
            totalRows: 10,
            successfulRows: 9,
            failedRows: 1,
            createdAt: new Date()
          }
        ],
        pagination: {
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1
        }
      };

      mockTimeImportService.getImportHistory.mockResolvedValue(mockHistory);

      const response = await request(app)
        .get('/api/time-imports')
        .expect(200);

      expect(response.body.data.imports).toHaveLength(1);
      expect(response.body.data.imports[0].id).toBe('import1');
      expect(mockTimeImportService.getImportHistory).toHaveBeenCalledWith(1, 20, undefined, undefined);
    });

    it('should filter by status', async () => {
      mockTimeImportService.getImportHistory.mockResolvedValue({
        imports: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 }
      });

      await request(app)
        .get('/api/time-imports?status=FAILED&page=2&pageSize=10')
        .expect(200);

      expect(mockTimeImportService.getImportHistory).toHaveBeenCalledWith(2, 10, 'FAILED', undefined);
    });
  });

  describe('GET /api/time-imports/:id', () => {
    it('should return import details', async () => {
      const mockDetails = {
        id: 'import1',
        originalName: 'test.csv',
        status: 'COMPLETED',
        uploadedById: 'test-user-id',
        timeEntries: []
      };

      mockTimeImportService.getImportDetails.mockResolvedValue(mockDetails);

      const response = await request(app)
        .get('/api/time-imports/import1')
        .expect(200);

      expect(response.body.data.id).toBe('import1');
      expect(mockTimeImportService.getImportDetails).toHaveBeenCalledWith('import1');
    });

    it('should return 404 for non-existent import', async () => {
      mockTimeImportService.getImportDetails.mockRejectedValue(new Error('Import not found'));

      await request(app)
        .get('/api/time-imports/non-existent')
        .expect(404);
    });
  });

  describe('DELETE /api/time-imports/:id', () => {
    it('should delete import successfully', async () => {
      mockTimeImportService.deleteImport.mockResolvedValue({
        message: 'Import and associated time entries deleted successfully'
      });

      const response = await request(app)
        .delete('/api/time-imports/import1')
        .expect(200);

      expect(response.body.data.message).toContain('deleted successfully');
      expect(mockTimeImportService.deleteImport).toHaveBeenCalledWith('import1', 'test-user-id');
    });

    it('should return 403 for insufficient permissions', async () => {
      mockTimeImportService.deleteImport.mockRejectedValue(
        new Error('Insufficient permissions to delete this import')
      );

      await request(app)
        .delete('/api/time-imports/import1')
        .expect(403);
    });
  });

  describe('POST /api/time-imports/:id/retry', () => {
    it('should retry failed import', async () => {
      mockTimeImportService.retryImport.mockResolvedValue({
        message: 'Import marked for retry'
      });

      const response = await request(app)
        .post('/api/time-imports/import1/retry')
        .expect(200);

      expect(response.body.data.message).toContain('retry');
      expect(mockTimeImportService.retryImport).toHaveBeenCalledWith('import1');
    });

    it('should return 400 for non-failed imports', async () => {
      mockTimeImportService.retryImport.mockRejectedValue(
        new Error('Only failed imports can be retried')
      );

      await request(app)
        .post('/api/time-imports/import1/retry')
        .expect(400);
    });
  });

  describe('GET /api/time-imports/template/download', () => {
    it('should download CSV template', async () => {
      const response = await request(app)
        .get('/api/time-imports/template/download')
        .expect(200);

      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(response.headers['content-disposition']).toContain('time_import_template.csv');
      expect(response.text).toContain('date,startTime,endTime,userEmail,projectId');
    });
  });
});