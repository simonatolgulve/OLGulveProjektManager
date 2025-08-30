import { S3Client, ListBucketsCommand, CreateBucketCommand, PutObjectCommand, GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { config } from 'dotenv';

// Load environment variables
config({ path: '../../.env' });

// Configure MinIO client with environment variables
const s3Client = new S3Client({
  endpoint: process.env.MINIO_ENDPOINT || 'http://localhost:9002',
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY || 'minioadmin',
    secretAccessKey: process.env.MINIO_SECRET_KEY
  },
  forcePathStyle: true,
  region: process.env.MINIO_REGION || 'us-east-1'
});

async function streamToString(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}

async function testMinIO() {
  try {
    console.log('Testing MinIO connection with AWS SDK v3...');
    
    // List buckets
    const listBucketsCommand = new ListBucketsCommand({});
    const bucketsResult = await s3Client.send(listBucketsCommand);
    console.log('Available buckets:', bucketsResult.Buckets?.map(b => b.Name) || []);
    
    // Create a test bucket if it doesn't exist
    const bucketName = 'olgulve-documents';
    const bucketExists = bucketsResult.Buckets?.some(b => b.Name === bucketName);
    
    if (!bucketExists) {
      console.log(`Creating bucket: ${bucketName}`);
      const createBucketCommand = new CreateBucketCommand({ Bucket: bucketName });
      await s3Client.send(createBucketCommand);
      console.log('Bucket created successfully');
    } else {
      console.log(`Bucket ${bucketName} already exists`);
    }
    
    // Test upload
    const testData = Buffer.from('Test file content from MinIO v3 test');
    const putObjectCommand = new PutObjectCommand({
      Bucket: bucketName,
      Key: 'test-file-v3.txt',
      Body: testData,
      ContentType: 'text/plain'
    });
    
    console.log('Uploading test file...');
    const uploadResult = await s3Client.send(putObjectCommand);
    console.log('Upload successful, ETag:', uploadResult.ETag);
    
    // Test download
    const getObjectCommand = new GetObjectCommand({
      Bucket: bucketName,
      Key: 'test-file-v3.txt'
    });
    
    console.log('Downloading test file...');
    const downloadResult = await s3Client.send(getObjectCommand);
    const content = await streamToString(downloadResult.Body);
    console.log('Download successful, content:', content);
    
    // List objects in bucket
    const listObjectsCommand = new ListObjectsV2Command({
      Bucket: bucketName
    });
    
    const objects = await s3Client.send(listObjectsCommand);
    console.log('Objects in bucket:', objects.Contents?.map(o => o.Key) || []);
    
    console.log('\nMinIO authentication and operations working correctly with AWS SDK v3!');
    
  } catch (error) {
    console.error('MinIO test failed:', error.message);
    if (error.Code === 'InvalidAccessKeyId') {
      console.error('Authentication failed - check access key');
    } else if (error.Code === 'SignatureDoesNotMatch') {
      console.error('Authentication failed - check secret key');
    } else if (error.Code === 'AccessDenied') {
      console.error('Access denied - check credentials and bucket permissions');
    }
    console.error('Error details:', error);
  }
}

testMinIO();