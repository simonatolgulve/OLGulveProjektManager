import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { MinioService } from './minio';

// Mock AWS SDK
jest.mock('@aws-sdk/client-s3', () => {
  return {
    S3Client: jest.fn().mockImplementation(() => ({
      send: jest.fn()
    })),
    CreateBucketCommand: jest.fn(),
    HeadBucketCommand: jest.fn(),
    PutBucketPolicyCommand: jest.fn(),
    PutObjectCommand: jest.fn().mockImplementation((params) => ({ input: params })),
    GetObjectCommand: jest.fn().mockImplementation((params) => ({ input: params })),
    DeleteObjectCommand: jest.fn(),
    ListObjectsV2Command: jest.fn()
  };
});

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn().mockImplementation((client, command, options) => {
    // Extract bucket and key from command if available
    const input = (command as any)?.input || {};
    const bucket = input.Bucket || 'bucket';
    const key = input.Key || 'key';
    return Promise.resolve(`http://localhost:9000/${bucket}/${key}?X-Amz-Signature=mock`);
  })
}));

describe('MinioService', () => {
  let minioService: MinioService;
  let mockSend: any;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Initialize service with test config
    minioService = new MinioService({
      endpoint: 'http://localhost:9000',
      accessKeyId: 'minioadmin',
      secretAccessKey: 'changeme',
      region: 'us-east-1'
    });
    
    // Get reference to the mocked send method
    mockSend = (minioService as any).client.send;
  });

  describe('Bucket Management', () => {
    it('should create a bucket if it does not exist', async () => {
      const bucketName = 'test-bucket';
      
      // Mock bucket doesn't exist, then create succeeds
      mockSend
        .mockRejectedValueOnce({ name: 'NotFound' })
        .mockResolvedValueOnce({});

      await minioService.ensureBucket(bucketName);

      expect(mockSend).toHaveBeenCalledTimes(2);
    });

    it('should not create bucket if it already exists', async () => {
      const bucketName = 'existing-bucket';
      
      // Mock bucket exists
      mockSend.mockResolvedValueOnce({});

      await minioService.ensureBucket(bucketName);

      expect(mockSend).toHaveBeenCalledTimes(1);
    });

    it('should set bucket policy for public read access', async () => {
      const bucketName = 'public-bucket';

      mockSend.mockResolvedValueOnce({});

      await minioService.setBucketPolicy(bucketName, 'public-read');

      expect(mockSend).toHaveBeenCalledTimes(1);
    });

    it('should set bucket policy for private access', async () => {
      const bucketName = 'private-bucket';

      mockSend.mockResolvedValueOnce({});

      await minioService.setBucketPolicy(bucketName, 'private');

      expect(mockSend).toHaveBeenCalledTimes(1);
    });
  });

  describe('Object Operations', () => {
    it('should upload a file to MinIO', async () => {
      const bucketName = 'uploads';
      const key = 'documents/test.pdf';
      const content = Buffer.from('test content');
      const contentType = 'application/pdf';

      mockSend.mockResolvedValueOnce({ ETag: '"abc123"' });

      const result = await minioService.uploadFile(bucketName, key, content, contentType);

      expect(mockSend).toHaveBeenCalledTimes(1);
      expect(result).toHaveProperty('etag', 'abc123');
      expect(result).toHaveProperty('url');
      expect(result.url).toContain(bucketName);
      expect(result.url).toContain(key);
    });

    it('should download a file from MinIO', async () => {
      const bucketName = 'uploads';
      const key = 'documents/test.pdf';
      const mockContent = Buffer.from('test content');

      mockSend.mockResolvedValueOnce({
        Body: {
          transformToByteArray: () => Promise.resolve(mockContent)
        },
        ContentType: 'application/pdf'
      });

      const result = await minioService.downloadFile(bucketName, key);

      expect(mockSend).toHaveBeenCalledTimes(1);
      expect(result.content).toEqual(mockContent);
      expect(result.contentType).toBe('application/pdf');
    });

    it('should delete a file from MinIO', async () => {
      const bucketName = 'uploads';
      const key = 'documents/test.pdf';

      mockSend.mockResolvedValueOnce({});

      await minioService.deleteFile(bucketName, key);

      expect(mockSend).toHaveBeenCalledTimes(1);
    });

    it('should list files in a bucket', async () => {
      const bucketName = 'uploads';
      const prefix = 'documents/';
      const mockObjects = [
        { Key: 'documents/file1.pdf', Size: 1024, LastModified: new Date() },
        { Key: 'documents/file2.pdf', Size: 2048, LastModified: new Date() }
      ];

      mockSend.mockResolvedValueOnce({
        Contents: mockObjects
      });

      const result = await minioService.listFiles(bucketName, prefix);

      expect(mockSend).toHaveBeenCalledTimes(1);
      expect(result).toHaveLength(2);
      expect(result[0]).toHaveProperty('key', 'documents/file1.pdf');
    });
  });

  describe('URL Generation', () => {
    it('should generate a public URL for an object', () => {
      const bucketName = 'public-bucket';
      const key = 'images/logo.png';

      const url = minioService.getPublicUrl(bucketName, key);

      expect(url).toContain('http://localhost:9000');
      expect(url).toContain(bucketName);
      expect(url).toContain(key);
    });

    it('should generate a signed URL for private objects', async () => {
      const bucketName = 'private-bucket';
      const key = 'documents/sensitive.pdf';
      const expiresIn = 3600; // 1 hour

      const signedUrl = await minioService.getSignedUrl(bucketName, key, 'get', expiresIn);

      expect(signedUrl).toContain('http://localhost:9000');
      expect(signedUrl).toContain(bucketName);
      expect(signedUrl).toContain(key);
      expect(signedUrl).toContain('X-Amz-Signature');
    });
  });
});