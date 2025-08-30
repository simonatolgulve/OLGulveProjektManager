/**
 * Prisma Model Verification Script
 * Tests that all models required by API routes are accessible
 */

const { PrismaClient } = require('@prisma/client');

async function verifyModels() {
  const prisma = new PrismaClient({
    log: ['error', 'warn'],
  });

  try {
    console.log('🔍 Verifying Prisma model accessibility...');
    
    // Test basic connection
    await prisma.$connect();
    console.log('✅ Database connection successful');

    // Models to verify (grouped by feature)
    const modelTests = [
      // Core models
      { name: 'User', test: () => prisma.user.findMany({ take: 1 }) },
      { name: 'Project', test: () => prisma.project.findMany({ take: 1 }) },
      { name: 'Lead', test: () => prisma.lead.findMany({ take: 1 }) },
      
      // Task-013: Change Orders
      { name: 'ChangeOrder', test: () => prisma.changeOrder.findMany({ take: 1 }) },
      { name: 'ChangeOrderItem', test: () => prisma.changeOrderItem.findMany({ take: 1 }) },
      
      // Task-019: Platform Governance  
      { name: 'Feature', test: () => prisma.feature.findMany({ take: 1 }) },
      { name: 'FeatureStatusHistory', test: () => prisma.featureStatusHistory.findMany({ take: 1 }) },
      { name: 'Release', test: () => prisma.release.findMany({ take: 1 }) },
      { name: 'ReleaseFeature', test: () => prisma.releaseFeature.findMany({ take: 1 }) },
      { name: 'ReleaseApproval', test: () => prisma.releaseApproval.findMany({ take: 1 }) },
      { name: 'ChangeFreeze', test: () => prisma.changeFreeze.findMany({ take: 1 }) },
      { name: 'TestResult', test: () => prisma.testResult.findMany({ take: 1 }) },
      { name: 'RollbackHistory', test: () => prisma.rollbackHistory.findMany({ take: 1 }) },
      
      // Task-020: Diagnostics/Monitoring
      { name: 'SystemUptime', test: () => prisma.systemUptime.findMany({ take: 1 }) },
      
      // QA models (Task-014)
      { name: 'QAEntry', test: () => prisma.qAEntry.findMany({ take: 1 }) },
      { name: 'QAReport', test: () => prisma.qAReport.findMany({ take: 1 }) },
      
      // Time tracking (Task-015)
      { name: 'TimeEntry', test: () => prisma.timeEntry.findMany({ take: 1 }) },
      { name: 'TimeImport', test: () => prisma.timeImport.findMany({ take: 1 }) },
    ];

    const results = {
      accessible: [],
      missing: [],
      errors: []
    };

    console.log('\n📊 Testing model accessibility:');
    
    for (const modelTest of modelTests) {
      try {
        await modelTest.test();
        console.log(`✅ ${modelTest.name} - Accessible`);
        results.accessible.push(modelTest.name);
      } catch (error) {
        if (error.code === 'P2021' || error.message.includes('does not exist')) {
          console.log(`❌ ${modelTest.name} - Table/Model Missing`);
          results.missing.push(modelTest.name);
        } else {
          console.log(`⚠️  ${modelTest.name} - Error: ${error.message}`);
          results.errors.push({ model: modelTest.name, error: error.message });
        }
      }
    }

    // Summary
    console.log('\n📋 Summary:');
    console.log(`✅ Accessible models: ${results.accessible.length}`);
    console.log(`❌ Missing models: ${results.missing.length}`);
    console.log(`⚠️  Error models: ${results.errors.length}`);
    
    if (results.missing.length > 0) {
      console.log('\n🚨 Missing models that need migration:');
      results.missing.forEach(model => console.log(`   - ${model}`));
    }

    if (results.errors.length > 0) {
      console.log('\n⚠️  Models with errors:');
      results.errors.forEach(({ model, error }) => {
        console.log(`   - ${model}: ${error}`);
      });
    }

    // Test key model relationships
    console.log('\n🔗 Testing key model relationships:');
    
    try {
      // Test ChangeOrder with items
      const changeOrderWithItems = await prisma.changeOrder.findFirst({
        include: { items: true, project: true, createdBy: true }
      });
      console.log('✅ ChangeOrder relationships - Working');
    } catch (error) {
      console.log(`❌ ChangeOrder relationships - Error: ${error.message}`);
    }

    try {
      // Test Feature with status history
      const featureWithHistory = await prisma.feature.findFirst({
        include: { statusHistory: true, createdBy: true }
      });
      console.log('✅ Feature relationships - Working');
    } catch (error) {
      console.log(`❌ Feature relationships - Error: ${error.message}`);
    }

    return results;

  } catch (error) {
    console.error('❌ Model verification failed:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run verification
verifyModels()
  .then((results) => {
    if (results.missing.length === 0 && results.errors.length === 0) {
      console.log('\n🎉 All models are accessible! Database is ready for API routes.');
      process.exit(0);
    } else {
      console.log('\n⚠️  Database needs migration to add missing models or fix issues.');
      process.exit(1);
    }
  })
  .catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });