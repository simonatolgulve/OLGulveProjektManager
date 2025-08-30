const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function checkDatabase() {
  console.log('Checking database state...\n');
  
  try {
    // Check users
    const userCount = await prisma.user.count();
    console.log(`Users in database: ${userCount}`);
    
    if (userCount > 0) {
      const users = await prisma.user.findMany({
        select: { id: true, email: true, name: true, role: true }
      });
      console.log('Existing users:');
      users.forEach(u => console.log(`  - ${u.email} (${u.role})`));
    }
    
    // Check leads
    const leadCount = await prisma.lead.count();
    console.log(`\nLeads in database: ${leadCount}`);
    
    if (leadCount > 0) {
      const recentLeads = await prisma.lead.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { id: true, firstName: true, lastName: true, email: true, status: true, createdAt: true }
      });
      console.log('Recent leads:');
      recentLeads.forEach(l => console.log(`  - ${l.firstName} ${l.lastName} (${l.email}) - ${l.status}`));
    }
    
    // Check projects
    const projectCount = await prisma.project.count();
    console.log(`\nProjects in database: ${projectCount}`);
    
    // Check documents
    const documentCount = await prisma.document.count();
    console.log(`Documents in database: ${documentCount}`);
    
    // Check estimates
    const estimateCount = await prisma.estimate.count();
    console.log(`Estimates in database: ${estimateCount}`);
    
    // Check sales cases
    const salesCaseCount = await prisma.salesCase.count();
    console.log(`Sales cases in database: ${salesCaseCount}`);
    
    // If no users, create a test user
    if (userCount === 0) {
      console.log('\nNo users found. Creating test user...');
      const testUser = await prisma.user.create({
        data: {
          email: 'test@example.com',
          password: '$2a$10$K7L1OJ0TfLBBhZTqhPBPXuOH8gfXCUZm0hKgI9k9F9X1h0Gy0D9Ky', // password123 hashed
          name: 'Test User',
          role: 'ADMIN'
        }
      });
      console.log('Created test user:', testUser.email);
    }
    
  } catch (error) {
    console.error('Database error:', error.message);
    console.log('\nPossible issues:');
    console.log('1. Database not running');
    console.log('2. Wrong connection string');
    console.log('3. Migrations not applied');
  } finally {
    await prisma.$disconnect();
  }
}

checkDatabase();