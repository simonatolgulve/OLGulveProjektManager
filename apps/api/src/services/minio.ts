import {
  S3Client,
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3ClientConfig
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface MinioConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  forcePathStyle?: boolean;
}

export interface UploadResult {
  etag: string;
  url: string;
  key: string;
  bucket: string;
}

export interface DownloadResult {
  content: Buffer;
  contentType?: string;
}

export interface ListResult {
  key: string;
  size: number;
  lastModified: Date;
}

export type BucketPolicy = 'public-read' | 'private';

export class MinioService {
  private client: S3Client;
  private endpoint: string;

  constructor(config: MinioConfig) {
    this.endpoint = config.endpoint;
    
    const s3Config: S3ClientConfig = {
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      region: config.region || 'us-east-1',
      forcePathStyle: config.forcePathStyle !== false, // Default to true for MinIO
    };

    this.client = new S3Client(s3Config);
  }

  /**
   * Ensure a bucket exists, create if it doesn't
   */
  async ensureBucket(bucketName: string): Promise<void> {
    try {
      // Check if bucket exists
      await this.client.send(new HeadBucketCommand({ Bucket: bucketName }));
    } catch (error: any) {
      if (error.name === 'NotFound' || error.$metadata?.httpStatusCode === 404) {
        // Create bucket if it doesn't exist
        await this.client.send(new CreateBucketCommand({ Bucket: bucketName }));
      } else {
        throw error;
      }
    }
  }

  /**
   * Set bucket access policy
   */
  async setBucketPolicy(bucketName: string, policy: BucketPolicy): Promise<void> {
    let policyDocument: any;

    if (policy === 'public-read') {
      policyDocument = {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${bucketName}/*`]
          }
        ]
      };
    } else {
      // Private policy - explicitly deny public access
      policyDocument = {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Deny',
            Principal: { AWS: ['*'] },
            Action: ['s3:*'],
            Resource: [`arn:aws:s3:::${bucketName}/*`],
            Condition: {
              Bool: {
                'aws:SecureTransport': 'false'
              }
            }
          }
        ]
      };
    }

    await this.client.send(new PutBucketPolicyCommand({
      Bucket: bucketName,
      Policy: JSON.stringify(policyDocument)
    }));
  }

  /**
   * Upload a file to MinIO
   */
  async uploadFile(
    bucketName: string,
    key: string,
    content: Buffer | Uint8Array | string,
    contentType?: string,
    metadata?: Record<string, string>
  ): Promise<UploadResult> {
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: content,
      ContentType: contentType,
      Metadata: metadata
    });

    const response = await this.client.send(command);
    
    return {
      etag: response.ETag?.replace(/"/g, '') || '',
      url: this.getPublicUrl(bucketName, key),
      key,
      bucket: bucketName
    };
  }

  /**
   * Download a file from MinIO
   */
  async downloadFile(bucketName: string, key: string): Promise<DownloadResult> {
    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: key
    });

    const response = await this.client.send(command);
    
    if (!response.Body) {
      throw new Error('No content received from MinIO');
    }

    const content = Buffer.from(await response.Body.transformToByteArray());
    
    return {
      content,
      contentType: response.ContentType
    };
  }

  /**
   * Delete a file from MinIO
   */
  async deleteFile(bucketName: string, key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: bucketName,
      Key: key
    });

    await this.client.send(command);
  }

  /**
   * List files in a bucket
   */
  async listFiles(bucketName: string, prefix?: string, maxKeys?: number): Promise<ListResult[]> {
    const command = new ListObjectsV2Command({
      Bucket: bucketName,
      Prefix: prefix,
      MaxKeys: maxKeys || 1000
    });

    const response = await this.client.send(command);
    
    if (!response.Contents) {
      return [];
    }

    return response.Contents.map(obj => ({
      key: obj.Key || '',
      size: obj.Size || 0,
      lastModified: obj.LastModified || new Date()
    }));
  }

  /**
   * Generate a public URL for an object
   */
  getPublicUrl(bucketName: string, key: string): string {
    // Clean up endpoint URL
    const baseUrl = this.endpoint.replace(/\/$/, '');
    return `${baseUrl}/${bucketName}/${key}`;
  }

  /**
   * Generate a pre-signed URL for private object access
   */
  async getSignedUrl(
    bucketName: string,
    key: string,
    operation: 'get' | 'put' = 'get',
    expiresIn: number = 3600
  ): Promise<string> {
    const command = operation === 'get'
      ? new GetObjectCommand({ Bucket: bucketName, Key: key })
      : new PutObjectCommand({ Bucket: bucketName, Key: key });

    return getSignedUrl(this.client, command, { expiresIn });
  }
}