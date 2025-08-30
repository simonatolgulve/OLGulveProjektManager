import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { 
  minioClient, 
  ensureBucket, 
  uploadFile, 
  getFileUrl,
  deleteFile,
  listFiles 
} from './minio';

describe('MinIO S3 Storage', () => {
  const testBucket = 'test-documents';
  const testFile = 'test-file.pdf';
  const testContent = Buffer.from('test content');

  describe('minioClient', () => {
    it('should create a MinIO client instance', () => {
      expect(minioClient).toBeDefined();
      expect(typeof minioClient.putObject).toBe('function');
      expect(typeof minioClient.getObject).toBe('function');
    });
  });

  describe('ensureBucket', () => {
    it('should create a bucket if it does not exist', async () => {
      const result = await ensureBucket(testBucket);
      expect(result).toBe(true);
    });

    it('should handle existing bucket gracefully', async () => {
      // Call twice to test idempotency
      await ensureBucket(testBucket);
      const result = await ensureBucket(testBucket);
      expect(result).toBe(true);
    });
  });

  describe('uploadFile', () => {
    beforeAll(async () => {
      await ensureBucket(testBucket);
    });

    it('should upload a file to MinIO', async () => {
      const result = await uploadFile(testBucket, testFile, testContent);
      expect(result).toHaveProperty('etag');
      expect(result).toHaveProperty('versionId');
    });

    it('should handle upload with metadata', async () => {
      const metadata = {
        'Content-Type': 'application/pdf',
        'X-User-Id': 'test-user-123'
      };
      const result = await uploadFile(testBucket, testFile, testContent, metadata);
      expect(result).toHaveProperty('etag');
    });
  });

  describe('getFileUrl', () => {
    it('should generate a presigned URL for file access', async () => {
      const url = await getFileUrl(testBucket, testFile);
      expect(url).toContain('http');
      expect(url).toContain(testBucket);
      expect(url).toContain(testFile);
    });

    it('should generate URL with custom expiry', async () => {
      const url = await getFileUrl(testBucket, testFile, 3600); // 1 hour
      expect(url).toContain('X-Amz-Expires=3600');
    });
  });

  describe('listFiles', () => {
    it('should list files in a bucket', async () => {
      const files = await listFiles(testBucket);
      expect(Array.isArray(files)).toBe(true);
      expect(files.some(f => f.name === testFile)).toBe(true);
    });

    it('should list files with prefix filter', async () => {
      const files = await listFiles(testBucket, 'test-');
      expect(Array.isArray(files)).toBe(true);
      files.forEach(file => {
        expect(file.name).toMatch(/^test-/);
      });
    });
  });

  describe('deleteFile', () => {
    it('should delete a file from MinIO', async () => {
      await uploadFile(testBucket, 'temp-file.txt', Buffer.from('temp'));
      const result = await deleteFile(testBucket, 'temp-file.txt');
      expect(result).toBe(true);
      
      const files = await listFiles(testBucket);
      expect(files.some(f => f.name === 'temp-file.txt')).toBe(false);
    });

    it('should handle deletion of non-existent file', async () => {
      const result = await deleteFile(testBucket, 'non-existent.txt');
      expect(result).toBe(true); // MinIO doesn't error on missing files
    });
  });

  // Cleanup after tests
  afterAll(async () => {
    try {
      const files = await listFiles(testBucket);
      for (const file of files) {
        await deleteFile(testBucket, file.name);
      }
    } catch (error) {
      // Ignore cleanup errors
    }
  });
});