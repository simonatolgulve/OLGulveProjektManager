const { Client } = require('pg');

async function testConnection() {
  console.log('Testing database connection...');
  
  const client = new Client({
    host: 'localhost',
    port: 5432,
    user: 'olgulve',
    password: 'MGJD1l97jPhN',
    database: 'olgulve_db'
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
    
    // Check if Lead table exists and has data
    try {
      const result = await client.query('SELECT COUNT(*) FROM "Lead"');
      console.log(`✅ Found ${result.rows[0].count} leads in database`);
    } catch (err) {
      console.log('❌ Lead table does not exist:', err.message);
    }
    
    // Check if User table exists
    try {
      const result = await client.query('SELECT COUNT(*) FROM "User"');
      console.log(`✅ Found ${result.rows[0].count} users in database`);
    } catch (err) {
      console.log('❌ User table does not exist:', err.message);
    }
    
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
  } finally {
    await client.end();
  }
}

testConnection();