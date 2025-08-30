const AWS = require('aws-sdk');
require('dotenv').config({ path: '../../.env' });

// Configure MinIO client with environment variables
const s3Client = new AWS.S3({
  endpoint: process.env.MINIO_ENDPOINT || 'http://localhost:9002',
  accessKeyId: process.env.MINIO_ACCESS_KEY || 'minioadmin',
  secretAccessKey: process.env.MINIO_SECRET_KEY,
  s3ForcePathStyle: true,
  signatureVersion: 'v4',
  region: process.env.MINIO_REGION || 'us-east-1'
});

async function testMinIO() {
  try {
    console.log('Testing MinIO connection...');
    
    // List buckets
    const buckets = await s3Client.listBuckets().promise();
    console.log('Available buckets:', buckets.Buckets.map(b => b.Name));
    
    // Create a test bucket if it doesn't exist
    const bucketName = 'olgulve-documents';
    const bucketExists = buckets.Buckets.some(b => b.Name === bucketName);
    
    if (!bucketExists) {
      console.log(`Creating bucket: ${bucketName}`);
      await s3Client.createBucket({ Bucket: bucketName }).promise();
      console.log('Bucket created successfully');
    } else {
      console.log(`Bucket ${bucketName} already exists`);
    }
    
    // Test upload
    const testData = Buffer.from('Test file content');
    const uploadParams = {
      Bucket: bucketName,
      Key: 'test-file.txt',
      Body: testData,
      ContentType: 'text/plain'
    };
    
    console.log('Uploading test file...');
    const uploadResult = await s3Client.upload(uploadParams).promise();
    console.log('Upload successful:', uploadResult.Location);
    
    // Test download
    const downloadParams = {
      Bucket: bucketName,
      Key: 'test-file.txt'
    };
    
    console.log('Downloading test file...');
    const downloadResult = await s3Client.getObject(downloadParams).promise();
    console.log('Download successful, content:', downloadResult.Body.toString());
    
    // List objects in bucket
    const listParams = {
      Bucket: bucketName
    };
    
    const objects = await s3Client.listObjectsV2(listParams).promise();
    console.log('Objects in bucket:', objects.Contents?.map(o => o.Key));
    
    console.log('\nMinIO authentication and operations working correctly!');
    
  } catch (error) {
    console.error('MinIO test failed:', error.message);
    if (error.code === 'InvalidAccessKeyId') {
      console.error('Authentication failed - check access key');
    } else if (error.code === 'SignatureDoesNotMatch') {
      console.error('Authentication failed - check secret key');
    }
  }
}

testMinIO();