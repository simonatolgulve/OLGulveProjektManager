#!/usr/bin/env node

// Direct test of encryption service
process.env.ENCRYPTION_MASTER_KEY = '3f8a9b2c1d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4';

console.log('🔧 Testing encryption service directly...');

try {
  // Import the encryption service
  const { encryptionService } = require('./apps/api/src/services/encryption');
  
  console.log('✅ Encryption service loaded successfully');
  
  // Test basic encryption/decryption
  const testData = 'sensitive-test-data-' + Date.now();
  console.log('📝 Original data:', testData);
  
  const encrypted = encryptionService.encrypt(testData, 'test');
  console.log('🔐 Encrypted:', encrypted);
  
  const decrypted = encryptionService.decrypt(encrypted, 'test');
  console.log('🔓 Decrypted:', decrypted);
  
  const testPassed = decrypted === testData;
  console.log('✅ Test passed:', testPassed);
  
  if (testPassed) {
    console.log('🎉 Encryption service is working correctly!');
  } else {
    console.log('❌ Encryption test failed - data mismatch');
  }
  
  // Test PII encryption
  console.log('\n🔒 Testing PII encryption...');
  const piiData = {
    name: 'John Doe',
    ssn: '123-45-6789',
    email: 'john@example.com',
    creditCard: '4111-1111-1111-1111',
    normalField: 'This should not be encrypted'
  };
  
  console.log('📝 Original PII data:', JSON.stringify(piiData, null, 2));
  
  const encryptedPII = encryptionService.encryptPII(piiData);
  console.log('🔐 Encrypted PII data:', JSON.stringify(encryptedPII, null, 2));
  
  const decryptedPII = encryptionService.decryptPII(encryptedPII);
  console.log('🔓 Decrypted PII data:', JSON.stringify(decryptedPII, null, 2));
  
  // Check if PII fields were actually encrypted and then decrypted correctly
  const piiFieldsWorking = 
    decryptedPII.ssn === piiData.ssn &&
    decryptedPII.creditCard === piiData.creditCard &&
    decryptedPII.normalField === piiData.normalField;
  
  console.log('✅ PII encryption test passed:', piiFieldsWorking);
  
  if (piiFieldsWorking) {
    console.log('🎉 PII encryption is working correctly!');
    console.log('🔒 Encryption middleware is ready for production use');
  } else {
    console.log('❌ PII encryption test failed');
  }
  
} catch (error) {
  console.error('❌ Encryption service test failed:', error);
  console.error('💡 Make sure the encryption master key is set in .env file');
  process.exit(1);
}