const bcrypt = require('bcryptjs');
const { Client } = require('pg');
require('dotenv').config();

async function setupTestUser() {
  console.log('=== Setting up Test User ===\n');
  
  const client = new Client({
    connectionString: process.env.DATABASE_URL || `postgresql://${process.env.DB_USER || 'olgulve'}:${process.env.DB_PASSWORD}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '5432'}/${process.env.DB_NAME || 'olgulve_db'}?schema=public`
  });
  
  try {
    await client.connect();
    console.log('✅ Database connected\n');
    
    // Test credentials
    const testEmail = process.env.TEST_EMAIL || 'test@example.com';
    const testPassword = process.env.TEST_PASSWORD || process.env.DEFAULT_TEST_PASSWORD;
    if (!testPassword) {
      throw new Error('TEST_PASSWORD or DEFAULT_TEST_PASSWORD environment variable is required');
    }
    const hashedPassword = await bcrypt.hash(testPassword, 10);
    
    // Check if test user exists
    const existingUser = await client.query(
      'SELECT id FROM users WHERE email = $1',
      [testEmail]
    );
    
    if (existingUser.rows.length > 0) {
      // Update existing user's password
      await client.query(
        'UPDATE users SET password = $1, "updatedAt" = NOW() WHERE email = $2',
        [hashedPassword, testEmail]
      );
      console.log('✅ Updated existing test user password');
    } else {
      // Create new test user with proper column names
      await client.query(
        `INSERT INTO users (id, email, password, name, role, "createdAt", "updatedAt") 
         VALUES (gen_random_uuid(), $1, $2, $3, $4, NOW(), NOW())`,
        [testEmail, hashedPassword, 'Test User', 'ADMIN']
      );
      console.log('✅ Created new test user');
    }
    
    // Verify the user can be authenticated
    const verifyUser = await client.query(
      'SELECT id, email, name, password, role FROM users WHERE email = $1',
      [testEmail]
    );
    
    if (verifyUser.rows.length > 0) {
      const user = verifyUser.rows[0];
      const isValid = await bcrypt.compare(testPassword, user.password);
      console.log(`\n✅ Test user setup complete!`);
      console.log(`\nCredentials for testing:`);
      console.log(`  Email: ${testEmail}`);
      console.log(`  Password: ${testPassword}`);
      console.log(`  Role: ${user.role}`);
      console.log(`  Password Valid: ${isValid}`);
    }
    
    await client.end();
    
  } catch (error) {
    console.error('❌ Error:', error);
    await client.end();
    process.exit(1);
  }
}

setupTestUser().catch(console.error);