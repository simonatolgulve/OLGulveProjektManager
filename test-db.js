const { Client } = require('pg');
require('dotenv').config();

async function testDatabase() {
  console.log('Testing database connection...');
  
  const client = new Client({
    host: 'localhost',
    port: process.env.POSTGRES_PORT || 5432,
    user: process.env.POSTGRES_USER || 'olgulve',
    password: process.env.POSTGRES_PASSWORD,
    database: process.env.POSTGRES_DB || 'olgulve_db'
  });

  try {
    await client.connect();
    console.log('✅ Database connection successful');
    
    // List all tables
    const tables = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
    `);
    console.log('✅ Available tables:', tables.rows.map(r => r.table_name));
    
    // Check if leads table exists and has data
    try {
      const result = await client.query('SELECT COUNT(*) FROM leads');
      console.log(`✅ Found ${result.rows[0].count} leads in database`);
    } catch (err) {
      console.log('❌ Leads table issue:', err.message);
    }
    
    // Check if users table exists
    try {
      const result = await client.query('SELECT COUNT(*) FROM users');
      console.log(`✅ Found ${result.rows[0].count} users in database`);
    } catch (err) {
      console.log('❌ Users table issue:', err.message);
    }
    
    // Check if projects table exists
    try {
      const result = await client.query('SELECT COUNT(*) FROM projects');
      console.log(`✅ Found ${result.rows[0].count} projects in database`);
    } catch (err) {
      console.log('❌ Projects table issue:', err.message);
    }
    
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
  } finally {
    await client.end();
  }
}

testDatabase();