const bcrypt = require('bcryptjs');
const { Client } = require('pg');
require('dotenv').config();

async function createTestUser() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL || `postgresql://${process.env.DB_USER || 'olgulve'}:${process.env.DB_PASSWORD}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '5432'}/${process.env.DB_NAME || 'olgulve_db'}?schema=public`
  });

  try {
    await client.connect();
    console.log('Connected to database');

    // Hash the password
    const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD;
    if (!adminPassword) {
      throw new Error('DEFAULT_ADMIN_PASSWORD environment variable is required');
    }
    const hashedPassword = await bcrypt.hash(adminPassword, 10);
    
    // Create admin user
    const result = await client.query(`
      INSERT INTO users (id, email, name, password, role, "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), $1, $2, $3, $4, NOW(), NOW())
      ON CONFLICT (email) DO UPDATE
      SET password = EXCLUDED.password,
          name = EXCLUDED.name,
          "updatedAt" = NOW()
      RETURNING id, email, name, role
    `, ['admin@example.com', 'Admin User', hashedPassword, 'ADMIN']);
    
    console.log('User created/updated:', result.rows[0]);
    
    // Create test user
    const testPassword = process.env.DEFAULT_TEST_PASSWORD;
    if (!testPassword) {
      throw new Error('DEFAULT_TEST_PASSWORD environment variable is required');
    }
    const hashedPassword2 = await bcrypt.hash(testPassword, 10);
    const result2 = await client.query(`
      INSERT INTO users (id, email, name, password, role, "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), $1, $2, $3, $4, NOW(), NOW())
      ON CONFLICT (email) DO UPDATE
      SET password = EXCLUDED.password,
          name = EXCLUDED.name,
          "updatedAt" = NOW()
      RETURNING id, email, name, role
    `, ['test@example.com', 'Test User', hashedPassword2, 'USER']);
    
    console.log('User created/updated:', result2.rows[0]);
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await client.end();
  }
}

createTestUser();