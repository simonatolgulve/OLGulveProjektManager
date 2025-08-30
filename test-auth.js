const bcrypt = require('bcryptjs');

// Test if the password hash matches
async function testPasswords() {
  const passwords = ['password123', 'Password123', 'Admin123!', 'admin', 'test'];
  
  // This is a typical bcrypt hash for 'password123'
  const testHash = '$2a$10$K7L1OJ0TfLBBhZTqhPBPXuOH8gfXCUZm0hKgI9k9F9X1h0Gy0D9Ky';
  
  console.log('Testing password hashes:\n');
  
  for (const pwd of passwords) {
    const matches = await bcrypt.compare(pwd, testHash);
    console.log(`${pwd}: ${matches ? '✅ MATCHES' : '❌ NO MATCH'}`);
  }
  
  // Check what the actual hash in the database would be
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  
  try {
    const user = await prisma.user.findFirst({
      where: { email: 'admin@olgulve.test' },
      select: { password: true }
    });
    
    if (user) {
      console.log('\nActual admin password hash:', user.password.substring(0, 20) + '...');
      
      for (const pwd of passwords) {
        const matches = await bcrypt.compare(pwd, user.password);
        if (matches) {
          console.log(`\n✅ Admin password is: ${pwd}`);
          break;
        }
      }
    }
  } catch (error) {
    console.error('Error checking database:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

testPasswords();