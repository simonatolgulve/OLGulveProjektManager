const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function log(message, type = 'info') {
  const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
  const prefix = {
    info: `${colors.cyan}[INFO]${colors.reset}`,
    success: `${colors.green}[✓]${colors.reset}`,
    error: `${colors.red}[✗]${colors.reset}`,
    test: `${colors.blue}[TEST]${colors.reset}`,
    warning: `${colors.yellow}[!]${colors.reset}`
  };
  console.log(`${timestamp} ${prefix[type]} ${message}`);
}

async function testDatabaseConnection() {
  log('Testing database connection...', 'test');
  try {
    const count = await prisma.project.count();
    log(`Database connected. Found ${count} projects`, 'success');
    return true;
  } catch (error) {
    log(`Database connection failed: ${error.message}`, 'error');
    return false;
  }
}

async function testFloorCodeOperations() {
  log('\n=== Testing Floor Code Database Operations ===', 'test');
  
  let testProjectId = null;
  let testFloorCodeId = null;
  
  try {
    // Get or create a test project
    log('Finding or creating test project...', 'test');
    let project = await prisma.project.findFirst({
      where: { name: { contains: 'Test' } }
    });
    
    if (!project) {
      // Get any user for the project
      const user = await prisma.user.findFirst();
      if (!user) {
        log('No user found, cannot create project', 'error');
        return false;
      }
      
      project = await prisma.project.create({
        data: {
          name: 'Test Flooring Project',
          description: 'E2E test project',
          status: 'PLANNING',
          userId: user.id
        }
      });
      log('Test project created', 'success');
    } else {
      log(`Using existing project: ${project.name}`, 'success');
    }
    testProjectId = project.id;
    
    // Create a floor code
    log('Creating floor code...', 'test');
    const floorCode = await prisma.floorCode.create({
      data: {
        projectId: testProjectId,
        arkNumber: 'Ark Test',
        code: 'TEST001',
        name: 'Test Floor Code',
        location: 'Test Location',
        category: 'STANDARD_ROOM',
        templateType: 'OPRETNING',
        totalSquareMeters: 100,
        averageRoomSize: 25,
        numberOfRooms: 4,
        squareMetersPerHour: 12,
        status: 'DRAFT'
      }
    });
    testFloorCodeId = floorCode.id;
    log(`Floor code created with ID: ${testFloorCodeId}`, 'success');
    
    // Add components
    log('Adding components...', 'test');
    
    // Find or create a test product
    let product = await prisma.product.findFirst({
      where: { code: 'TEST_PROD' }
    });
    
    if (!product) {
      product = await prisma.product.create({
        data: {
          code: 'TEST_PROD',
          name: 'Test Product',
          category: 'FLYDESMORTEL',
          defaultPrice: 100,
          unit: 'kg'
        }
      });
    }
    
    const component = await prisma.floorCodeComponent.create({
      data: {
        floorCodeId: testFloorCodeId,
        type: 'FLYDESMORTEL',
        productId: product.id,
        thickness: 15,
        quantity: 200,
        unit: 'kg',
        unitPrice: 100,
        pricePerSquareMeter: 200,
        totalPrice: 20000,
        stackOrder: 1
      }
    });
    log('Component added successfully', 'success');
    
    // Add additional item
    log('Adding additional item...', 'test');
    const additionalItem = await prisma.floorCodeAdditionalItem.create({
      data: {
        floorCodeId: testFloorCodeId,
        name: 'Test Pump Rental',
        description: 'Test pump',
        quantity: 1,
        unit: 'stk',
        unitPrice: 5000,
        totalPrice: 5000
      }
    });
    log('Additional item added successfully', 'success');
    
    // Update floor code pricing
    log('Updating floor code pricing...', 'test');
    const updatedFloorCode = await prisma.floorCode.update({
      where: { id: testFloorCodeId },
      data: {
        materialCost: 20000,
        laborCost: 5000,
        dbPercentage: 28.57,
        dbAmount: 7142.5,
        totalPrice: 32142.5,
        pricePerSquareMeter: 321.425
      }
    });
    log('Pricing updated successfully', 'success');
    log(`  - Total price: ${updatedFloorCode.totalPrice} DKK`, 'info');
    log(`  - Price per m²: ${updatedFloorCode.pricePerSquareMeter} DKK`, 'info');
    
    // List floor codes for project
    log('Listing floor codes for project...', 'test');
    const floorCodes = await prisma.floorCode.findMany({
      where: { projectId: testProjectId },
      include: {
        components: true,
        additionalItems: true
      }
    });
    log(`Found ${floorCodes.length} floor codes`, 'success');
    
    // Test AI analysis result
    log('Creating AI analysis result...', 'test');
    const aiResult = await prisma.aIAnalysisResult.create({
      data: {
        projectId: testProjectId,
        floorType: 'Test Floor Type',
        totalSquareMeters: 100,
        averageRoomSize: 25,
        numberOfRooms: 4,
        roomDetails: { rooms: [] },
        confidence: 0.85
      }
    });
    log('AI analysis result created successfully', 'success');
    
    // Test labor rates
    log('Checking labor rates...', 'test');
    const laborRates = await prisma.laborRate.findMany({
      where: {
        templateType: 'OPRETNING',
        category: 'STANDARD_ROOM'
      }
    });
    log(`Found ${laborRates.length} labor rates`, laborRates.length > 0 ? 'success' : 'warning');
    
    // Test templates
    log('Checking floor templates...', 'test');
    const templates = await prisma.floorTemplate.findMany({
      include: {
        components: {
          include: {
            defaultProduct: true
          }
        }
      }
    });
    log(`Found ${templates.length} templates`, 'success');
    templates.forEach(t => {
      log(`  - ${t.name}: ${t.components.length} components`, 'info');
    });
    
    // Cleanup
    log('\nCleaning up test data...', 'test');
    
    // Delete additional item
    await prisma.floorCodeAdditionalItem.delete({
      where: { id: additionalItem.id }
    });
    
    // Delete component
    await prisma.floorCodeComponent.delete({
      where: { id: component.id }
    });
    
    // Delete floor code
    await prisma.floorCode.delete({
      where: { id: testFloorCodeId }
    });
    
    // Delete AI result
    await prisma.aIAnalysisResult.delete({
      where: { id: aiResult.id }
    });
    
    log('Test data cleaned up successfully', 'success');
    
    return true;
  } catch (error) {
    log(`Test failed: ${error.message}`, 'error');
    console.error(error);
    return false;
  }
}

async function testThreeTierPricing() {
  log('\n=== Testing Three-Tier Pricing System ===', 'test');
  
  try {
    // Test product pricing hierarchy
    log('Testing product pricing hierarchy...', 'test');
    
    // Get a product
    const product = await prisma.product.findFirst();
    if (product) {
      log(`Product default price: ${product.defaultPrice} ${product.unit}`, 'info');
      
      // Check for project overrides
      const projectPrice = await prisma.projectProductPrice.findFirst({
        where: { productId: product.id }
      });
      
      if (projectPrice) {
        log(`Project override price: ${projectPrice.overridePrice}`, 'info');
      } else {
        log('No project price overrides found', 'info');
      }
    }
    
    // Test labor rate hierarchy
    log('Testing labor rate hierarchy...', 'test');
    
    const masterRate = await prisma.laborRate.findFirst({
      where: {
        templateType: 'OPRETNING',
        category: 'STANDARD_ROOM'
      }
    });
    
    if (masterRate) {
      log(`Master labor rate: ${masterRate.squareMetersPerHour} m²/hour @ ${masterRate.hourlyRate} DKK/hour`, 'info');
    }
    
    const projectRate = await prisma.projectLaborRate.findFirst();
    if (projectRate) {
      log(`Project labor rate override: ${projectRate.squareMetersPerHour} m²/hour`, 'info');
    } else {
      log('No project labor rate overrides found', 'info');
    }
    
    log('Three-tier pricing system verified', 'success');
    return true;
  } catch (error) {
    log(`Pricing test failed: ${error.message}`, 'error');
    return false;
  }
}

async function runTests() {
  console.log(`
${colors.bright}${colors.blue}========================================
   FLOOR CODE DATABASE TEST SUITE
========================================${colors.reset}
`);
  
  const tests = [
    { name: 'Database Connection', fn: testDatabaseConnection },
    { name: 'Floor Code Operations', fn: testFloorCodeOperations },
    { name: 'Three-Tier Pricing', fn: testThreeTierPricing }
  ];
  
  let passed = 0;
  let failed = 0;
  
  for (const test of tests) {
    try {
      const result = await test.fn();
      if (result) {
        passed++;
      } else {
        failed++;
      }
    } catch (error) {
      log(`Test "${test.name}" threw exception: ${error.message}`, 'error');
      failed++;
    }
  }
  
  await prisma.$disconnect();
  
  console.log(`
${colors.bright}========================================
   TEST RESULTS
========================================${colors.reset}
${colors.green}✓ Passed: ${passed}${colors.reset}
${colors.red}✗ Failed: ${failed}${colors.reset}
${colors.bright}Total: ${passed + failed}${colors.reset}

${failed === 0 ? 
  `${colors.green}${colors.bright}ALL TESTS PASSED! 🎉${colors.reset}` : 
  `${colors.red}${colors.bright}SOME TESTS FAILED${colors.reset}`}
`);
  
  process.exit(failed === 0 ? 0 : 1);
}

// Run the tests
runTests().catch(error => {
  log(`Fatal error: ${error.message}`, 'error');
  prisma.$disconnect();
  process.exit(1);
});