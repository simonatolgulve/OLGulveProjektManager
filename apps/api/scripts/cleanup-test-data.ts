import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const testEmails = [
  'admin@olgulve.test',
  'manager@olgulve.test',
  'user@olgulve.test',
];

async function cleanupTestData() {
  console.log('🧹 Cleaning up test data...');

  try {
    // Delete test users and their related data
    for (const email of testEmails) {
      try {
        // First, delete related data (leads, projects, documents) created by test users
        const user = await prisma.user.findUnique({
          where: { email },
        });

        if (user) {
          // Delete leads created by this user
          await prisma.lead.deleteMany({
            where: { createdById: user.id },
          });
          console.log(`  ✓ Deleted leads for ${email}`);

          // Delete projects created by this user
          await prisma.project.deleteMany({
            where: { createdById: user.id },
          });
          console.log(`  ✓ Deleted projects for ${email}`);

          // Delete documents created by this user
          await prisma.document.deleteMany({
            where: { uploadedById: user.id },
          });
          console.log(`  ✓ Deleted documents for ${email}`);

          // Finally, delete the user
          await prisma.user.delete({
            where: { id: user.id },
          });
          console.log(`✅ Deleted test user: ${email}`);
        }
      } catch (error) {
        console.error(`⚠️  Failed to cleanup ${email}:`, error);
      }
    }

    // Clean up any orphaned test data (data with test patterns in names/emails)
    // Delete leads with test patterns
    await prisma.lead.deleteMany({
      where: {
        OR: [
          { email: { contains: '@test' } },
          { email: { contains: '@example' } },
          { firstName: { startsWith: 'Test' } },
          { firstName: { startsWith: 'SearchTest' } },
          { firstName: { equals: 'ToDelete' } },
        ],
      },
    });
    console.log('✅ Cleaned up test leads');

    // Delete projects with test patterns
    await prisma.project.deleteMany({
      where: {
        OR: [
          { name: { startsWith: 'Test' } },
          { name: { contains: '[TEST]' } },
        ],
      },
    });
    console.log('✅ Cleaned up test projects');

    // Delete documents with test patterns
    await prisma.document.deleteMany({
      where: {
        OR: [
          { fileName: { startsWith: 'test' } },
          { fileName: { contains: '.test.' } },
        ],
      },
    });
    console.log('✅ Cleaned up test documents');

    console.log('✅ Test data cleanup complete');
  } catch (error) {
    console.error('❌ Cleanup failed:', error);
    throw error;
  }
}

async function main() {
  try {
    await cleanupTestData();
  } catch (error) {
    console.error('❌ Cleanup script failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

export { cleanupTestData };