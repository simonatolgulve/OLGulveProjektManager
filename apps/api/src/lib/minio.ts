import * as Minio from 'minio';

// MinIO client configuration
export const minioClient = new Minio.Client({
  endPoint: process.env.MINIO_ENDPOINT || 'localhost',
  port: parseInt(process.env.MINIO_PORT || '9002'),
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
  secretKey: process.env.MINIO_SECRET_KEY || 'changeme'
});

// Default bucket names
export const BUCKETS = {
  DOCUMENTS: 'documents',
  RAW_PDFS: 'raw-pdfs',
  PROCESSED_IMAGES: 'processed-images',
  FLOORPLANS: 'floorplans',
  TEMP: 'temp-uploads',
  QUOTES: 'quotes',
  PREVIEWS: 'previews',
  THUMBNAILS: 'thumbnails'
};

/**
 * Ensure a bucket exists, create if it doesn't
 */
export async function ensureBucket(bucketName: string): Promise<boolean> {
  try {
    const exists = await minioClient.bucketExists(bucketName);
    if (!exists) {
      // Create bucket without region for local MinIO
      await minioClient.makeBucket(bucketName);
      console.log(`Bucket ${bucketName} created successfully`);
    }
    return true;
  } catch (error) {
    console.error(`Error ensuring bucket ${bucketName}:`, error);
    throw error;
  }
}

/**
 * Upload a file to MinIO
 */
export async function uploadFile(
  bucketName: string,
  objectName: string,
  buffer: Buffer,
  metadata?: Record<string, string>
): Promise<any> {
  try {
    await ensureBucket(bucketName);
    
    const metaData = {
      'Content-Type': metadata?.['Content-Type'] || 'application/octet-stream',
      ...metadata
    };

    const result = await minioClient.putObject(
      bucketName,
      objectName,
      buffer,
      buffer.length,
      metaData
    );
    
    return result;
  } catch (error) {
    console.error(`Error uploading file ${objectName}:`, error);
    throw error;
  }
}

/**
 * Get a presigned URL for file access
 */
export async function getFileUrl(
  bucketName: string,
  objectName: string,
  expiry: number = 7200 // 2 hours default
): Promise<string> {
  try {
    const url = await minioClient.presignedGetObject(bucketName, objectName, expiry);
    return url;
  } catch (error) {
    console.error(`Error generating URL for ${objectName}:`, error);
    throw error;
  }
}

/**
 * List files in a bucket
 */
export async function listFiles(
  bucketName: string,
  prefix?: string
): Promise<Array<{ name: string; size: number; lastModified: Date }>> {
  try {
    const stream = minioClient.listObjectsV2(bucketName, prefix || '', true);
    const files: Array<{ name: string; size: number; lastModified: Date }> = [];
    
    return new Promise((resolve, reject) => {
      stream.on('data', (obj) => {
        if (obj.name) {
          files.push({
            name: obj.name,
            size: obj.size,
            lastModified: obj.lastModified
          });
        }
      });
      stream.on('error', reject);
      stream.on('end', () => resolve(files));
    });
  } catch (error) {
    console.error(`Error listing files in ${bucketName}:`, error);
    throw error;
  }
}

/**
 * Delete a file from MinIO
 */
export async function deleteFile(
  bucketName: string,
  objectName: string
): Promise<boolean> {
  try {
    await minioClient.removeObject(bucketName, objectName);
    return true;
  } catch (error) {
    console.error(`Error deleting file ${objectName}:`, error);
    throw error;
  }
}

/**
 * Get file metadata
 */
export async function getFileMetadata(
  bucketName: string,
  objectName: string
): Promise<Minio.BucketItemStat> {
  try {
    const stat = await minioClient.statObject(bucketName, objectName);
    return stat;
  } catch (error) {
    console.error(`Error getting metadata for ${objectName}:`, error);
    throw error;
  }
}

/**
 * Download a file from MinIO
 */
export async function downloadFile(
  bucketName: string,
  objectName: string
): Promise<Buffer> {
  try {
    const stream = await minioClient.getObject(bucketName, objectName);
    const chunks: Buffer[] = [];
    
    return new Promise((resolve, reject) => {
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(Buffer.concat(chunks as any)));
    });
  } catch (error) {
    console.error(`Error downloading file ${objectName}:`, error);
    throw error;
  }
}

/**
 * Test MinIO connection
 */
export async function testMinIOConnection(): Promise<{ connected: boolean; error?: string }> {
  try {
    // Try to list buckets as a connection test
    await minioClient.listBuckets();
    return { connected: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown connection error';
    return { connected: false, error: errorMessage };
  }
}

/**
 * Get MinIO server info and status
 */
export async function getMinIOStatus(): Promise<{
  connected: boolean;
  buckets: string[];
  totalObjects?: number;
  error?: string;
}> {
  try {
    const buckets = await minioClient.listBuckets();
    const bucketNames = buckets.map(b => b.name);
    
    // Count total objects across all our buckets
    let totalObjects = 0;
    for (const bucketName of Object.values(BUCKETS)) {
      if (bucketNames.includes(bucketName)) {
        try {
          const files = await listFiles(bucketName);
          totalObjects += files.length;
        } catch (countError) {
          console.warn(`Could not count objects in bucket ${bucketName}:`, countError);
        }
      }
    }

    return {
      connected: true,
      buckets: bucketNames,
      totalObjects
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown status error';
    return {
      connected: false,
      buckets: [],
      error: errorMessage
    };
  }
}

/**
 * Initialize MinIO buckets on startup
 */
export async function initializeMinIO(): Promise<void> {
  console.log('Initializing MinIO buckets...');
  
  try {
    // First test the connection
    const connectionTest = await testMinIOConnection();
    if (!connectionTest.connected) {
      throw new Error(`MinIO connection failed: ${connectionTest.error}`);
    }
    
    console.log('✓ MinIO connection established');
    
    // Create default buckets
    for (const bucket of Object.values(BUCKETS)) {
      await ensureBucket(bucket);
      console.log(`✓ Bucket '${bucket}' ready`);
    }
    
    console.log('MinIO initialization complete');
  } catch (error) {
    console.error('Failed to initialize MinIO:', error);
    throw error;
  }
}

/**
 * Enhanced file upload with retry logic
 */
export async function uploadFileWithRetry(
  bucketName: string,
  objectName: string,
  buffer: Buffer,
  metadata?: Record<string, string>,
  maxRetries: number = 3
): Promise<any> {
  let lastError: Error;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await uploadFile(bucketName, objectName, buffer, metadata);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('Upload failed');
      console.warn(`Upload attempt ${attempt}/${maxRetries} failed:`, lastError.message);
      
      if (attempt < maxRetries) {
        // Wait before retrying (exponential backoff)
        const waitTime = Math.pow(2, attempt - 1) * 1000;
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }
  }
  
  throw new Error(`Upload failed after ${maxRetries} attempts: ${lastError!.message}`);
}

/**
 * Enhanced file download with retry logic
 */
export async function downloadFileWithRetry(
  bucketName: string,
  objectName: string,
  maxRetries: number = 3
): Promise<Buffer> {
  let lastError: Error;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await downloadFile(bucketName, objectName);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('Download failed');
      console.warn(`Download attempt ${attempt}/${maxRetries} failed:`, lastError.message);
      
      if (attempt < maxRetries) {
        // Wait before retrying
        const waitTime = Math.pow(2, attempt - 1) * 1000;
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }
  }
  
  throw new Error(`Download failed after ${maxRetries} attempts: ${lastError!.message}`);
}

/**
 * Check if an object exists in MinIO
 */
export async function objectExists(
  bucketName: string,
  objectName: string
): Promise<boolean> {
  try {
    await minioClient.statObject(bucketName, objectName);
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Copy object within MinIO
 */
export async function copyObject(
  sourceBucket: string,
  sourceObject: string,
  destBucket: string,
  destObject: string,
  metadata?: Record<string, string>
): Promise<void> {
  try {
    await ensureBucket(destBucket);
    
    const copyConditions = new Minio.CopyConditions();
    await minioClient.copyObject(
      destBucket,
      destObject,
      `${sourceBucket}/${sourceObject}`,
      copyConditions
    );
  } catch (error) {
    console.error(`Error copying object ${sourceObject}:`, error);
    throw error;
  }
}

/**
 * Get bucket usage statistics
 */
export async function getBucketStats(bucketName: string): Promise<{
  fileCount: number;
  totalSize: number;
  avgFileSize: number;
  oldestFile?: Date;
  newestFile?: Date;
}> {
  try {
    const files = await listFiles(bucketName);
    
    if (files.length === 0) {
      return {
        fileCount: 0,
        totalSize: 0,
        avgFileSize: 0
      };
    }
    
    const totalSize = files.reduce((sum, file) => sum + file.size, 0);
    const avgFileSize = Math.round(totalSize / files.length);
    
    const dates = files.map(f => f.lastModified).sort();
    const oldestFile = dates[0];
    const newestFile = dates[dates.length - 1];
    
    return {
      fileCount: files.length,
      totalSize,
      avgFileSize,
      oldestFile,
      newestFile
    };
  } catch (error) {
    console.error(`Error getting bucket stats for ${bucketName}:`, error);
    throw error;
  }
}