import { MinioConfig } from '../services/minio';

/**
 * MinIO configuration from environment variables
 */
export const getMinioConfig = (): MinioConfig => {
  return {
    endpoint: process.env.MINIO_ENDPOINT || 'http://localhost:9000',
    accessKeyId: process.env.MINIO_ACCESS_KEY || 'minioadmin',
    secretAccessKey: process.env.MINIO_SECRET_KEY || 'changeme',
    region: process.env.MINIO_REGION || 'us-east-1',
    forcePathStyle: true // Required for MinIO
  };
};

/**
 * Bucket names used in the application
 */
export const BUCKETS = {
  UPLOADS: 'uploads',
  DOCUMENTS: 'documents',
  FLOOR_PLANS: 'floor-plans',
  PROCESSED: 'processed'
} as const;

/**
 * File size limits
 */
export const FILE_LIMITS = {
  MAX_FILE_SIZE: 50 * 1024 * 1024, // 50MB
  MAX_IMAGE_SIZE: 10 * 1024 * 1024, // 10MB
  MAX_PDF_SIZE: 50 * 1024 * 1024, // 50MB
} as const;

/**
 * Allowed file types
 */
export const ALLOWED_MIME_TYPES = {
  IMAGES: ['image/jpeg', 'image/png', 'image/webp'],
  DOCUMENTS: ['application/pdf'],
  ALL: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
} as const;