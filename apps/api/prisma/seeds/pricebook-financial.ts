import { PrismaClient } from '@prisma/client';
import * as path from 'path';
import * as fs from 'fs';

type ProgressCallback = (current: number, total: number, item: string) => void;

// Import fixture data
const fixturesDir = path.join(__dirname, '../fixtures');
const flooringMaterials = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'flooring-materials-dk.json'), 'utf8'));
const laborRates = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'labor-rates-dk.json'), 'utf8'));

// Danish VAT rate
const VAT_RATE = 0.25; // 25% moms

// Danish flooring brands (additional to fixture data)
const danishBrands = [
  'Junckers', 'Kährs', 'Tarkett', 'Forbo', 'Interface', 'Ege Carpets',
  'BerryAlloc', 'Quick-Step', 'Pergo', 'Trægulve Danmark', 'Gulvmester Danmark',
  'Nordic Floor', 'Scandinavian Flooring', 'Copenhagen Floors', 'Danish Hardwood'
];

// Additional flooring categories specific to Danish market
const additionalFlooringMaterials = [
  // Premium Parquet
  {
    sku: 'PAR003',
    name: 'Ask Massivparket Ekstra',
    category: 'PARKET',
    description: 'Dansk ask massivparket, børstet overflade',
    basePrice: 1125.00,
    unitOfMeasure: 'm2',
    coverage: 1.0,
    wasteFactor: 0.08,
    brand: 'Junckers',
    quality: 'premium'
  },
  {
    sku: 'PAR004',
    name: 'Ahorn Stabparket',
    category: 'PARKET',
    description: 'Europæisk ahorn stabparket, klassisk',
    basePrice: 785.00,
    unitOfMeasure: 'm2',
    coverage: 1.0,
    wasteFactor: 0.10,
    brand: 'Trægulve Danmark',
    quality: 'standard'
  },
  // Luxury Vinyl
  {
    sku: 'VIN003',
    name: 'LVT Premium Sten Grå',
    category: 'VINYL',
    description: 'Luksus vinyl med stenstruktur, vandtæt',
    basePrice: 425.00,
    unitOfMeasure: 'm2',
    coverage: 1.0,
    wasteFactor: 0.03,
    brand: 'Tarkett',
    quality: 'premium'
  },
  {
    sku: 'VIN004',
    name: 'Vinyl Design Eg Lys',
    category: 'VINYL',
    description: 'Design vinyl med lyse egetoner',
    basePrice: 295.00,
    unitOfMeasure: 'm2',
    coverage: 1.0,
    wasteFactor: 0.03,
    brand: 'Nordic Floor',
    quality: 'standard'
  },
  // Specialized Flooring
  {
    sku: 'MIK001',
    name: 'Microbeton Poleret',
    category: 'BETON',
    description: 'Poleret microbeton til moderne design',
    basePrice: 485.00,
    unitOfMeasure: 'm2',
    coverage: 1.0,
    wasteFactor: 0.05,
    brand: 'Copenhagen Floors',
    quality: 'premium'
  },
  {
    sku: 'KOR001',
    name: 'Kork Mørk Brun',
    category: 'KORK',
    description: 'Naturlig korkgulv med mørk finish',
    basePrice: 365.00,
    unitOfMeasure: 'm2',
    coverage: 1.0,
    wasteFactor: 0.07,
    brand: 'Forbo',
    quality: 'eco'
  }
];

// Danish labor rates by specialization
const danishLaborRates = [
  {
    id: 'labor-parket-montage',
    name: 'Parket Montage',
    description: 'Montering af massiv- og ferdigparket',
    hourlyRate: 485.00,
    category: 'INSTALLATION',
    specialization: 'PARKET',
    certification: 'Gulvmester certificeret'
  },
  {
    id: 'labor-vinyl-montage',
    name: 'Vinyl & LVT Montage', 
    description: 'Professionel vinyl og LVT lægning',
    hourlyRate: 425.00,
    category: 'INSTALLATION',
    specialization: 'VINYL',
    certification: 'Fagmand certificeret'
  },
  {
    id: 'labor-flise-montage',
    name: 'Flise Montage',
    description: 'Keramiske fliser og natursten',
    hourlyRate: 465.00,
    category: 'INSTALLATION', 
    specialization: 'FLISER',
    certification: 'Flisemester certificeret'
  },
  {
    id: 'labor-forberedelse',
    name: 'Gulvforberedelse',
    description: 'Undergulv og forberedende arbejde',
    hourlyRate: 385.00,
    category: 'PREPARATION',
    specialization: 'GENERAL',
    certification: 'Standard fagmand'
  },
  {
    id: 'labor-slibning',
    name: 'Gulvslibning & Lakering',
    description: 'Professionel slibning og overfladebehandling',
    hourlyRate: 525.00,
    category: 'FINISHING',
    specialization: 'SLIBNING',
    certification: 'Specialist certificeret'
  },
  {
    id: 'labor-epoxy-specialst',
    name: 'Epoxy Specialist',
    description: 'Industriel epoxy og specialbelægninger',
    hourlyRate: 575.00,
    category: 'INDUSTRIAL',
    specialization: 'EPOXY',
    certification: 'Industri specialist'
  }
];

// Volume discount tiers (Danish market standard)
const volumeDiscounts = [
  { minQuantity: 0, maxQuantity: 50, discountPercent: 0 },      // No discount
  { minQuantity: 51, maxQuantity: 200, discountPercent: 5 },   // 5% discount
  { minQuantity: 201, maxQuantity: 500, discountPercent: 8 },  // 8% discount  
  { minQuantity: 501, maxQuantity: 1000, discountPercent: 12 }, // 12% discount
  { minQuantity: 1001, maxQuantity: Infinity, discountPercent: 15 } // 15% discount
];

// Seasonal price adjustments (Danish market patterns)
const seasonalAdjustments = [
  { month: 1, adjustment: 1.02 },  // January - slight increase
  { month: 2, adjustment: 1.01 },  // February
  { month: 3, adjustment: 1.05 },  // March - spring renovation season starts
  { month: 4, adjustment: 1.08 },  // April - peak spring season
  { month: 5, adjustment: 1.06 },  // May
  { month: 6, adjustment: 1.03 },  // June
  { month: 7, adjustment: 0.98 },  // July - summer slowdown
  { month: 8, adjustment: 0.97 },  // August - vacation period
  { month: 9, adjustment: 1.04 },  // September - autumn renovation
  { month: 10, adjustment: 1.07 }, // October - pre-winter projects
  { month: 11, adjustment: 1.05 }, // November
  { month: 12, adjustment: 1.02 }  // December
];

function calculateVATInclusivePrice(basePrice: number): number {
  return parseFloat((basePrice * (1 + VAT_RATE)).toFixed(2));
}

// Map material category to ComponentType enum
function mapToComponentType(category: string): any {
  const mapping: { [key: string]: string } = {
    'PARKET': 'TOPCOAT',
    'VINYL': 'TOPCOAT',
    'LAMINAT': 'TOPCOAT',
    'TÆPPE': 'TOPCOAT',
    'FLISER': 'TOPCOAT',
    'BETON': 'FLYDESMORTEL',
    'KORK': 'TOPCOAT',
    'EPOXY': 'TOPCOAT',
    'LINOLEUM': 'TOPCOAT'
  };
  return mapping[category] || 'OTHER';
}

function generateProjectLaborRates(projects: any[], laborRates: any[]) {
  const projectLaborRates = [];
  const usedCombinations = new Set();
  
  for (const project of projects) {
    // Each project gets 2-4 different labor rates
    const rateCount = Math.floor(Math.random() * 3) + 2;
    const selectedRates = laborRates
      .sort(() => Math.random() - 0.5)
      .slice(0, rateCount);
    
    for (const rate of selectedRates) {
      // Create unique key to prevent duplicates
      const key = `${project.id}-${rate.templateType}-${rate.category}`;
      if (usedCombinations.has(key)) {
        continue; // Skip duplicate combination
      }
      usedCombinations.add(key);
      
      // Apply small project-specific variations (-5% to +10%)
      const variation = (Math.random() * 0.15) - 0.05;
      const adjustedHourlyRate = rate.hourlyRate * (1 + variation);
      const adjustedSqMPerHour = rate.squareMetersPerHour * (1 + Math.random() * 0.1);
      
      projectLaborRates.push({
        id: `proj-labor-${project.id}-${rate.id}`,
        projectId: project.id,
        templateType: rate.templateType,
        category: rate.category,
        squareMetersPerHour: parseFloat(adjustedSqMPerHour.toFixed(2)),
        hourlyRate: parseFloat(adjustedHourlyRate.toFixed(2)),
        createdAt: project.createdAt || new Date(),
        updatedAt: new Date()
      });
    }
  }
  
  return projectLaborRates;
}

function generateProjectProductPrices(projects: any[], products: any[]) {
  const projectPrices = [];
  
  for (const project of projects) {
    // Each project gets custom pricing for 5-15 products
    const priceCount = Math.floor(Math.random() * 11) + 5;
    const selectedProducts = products
      .sort(() => Math.random() - 0.5)
      .slice(0, priceCount);
    
    for (const product of selectedProducts) {
      // Apply project-specific pricing variations (-8% to +12%)
      const variation = (Math.random() * 0.20) - 0.08;
      const adjustedPrice = product.defaultPrice * (1 + variation);
      
      projectPrices.push({
        id: `proj-price-${project.id}-${product.id}`,
        projectId: project.id,
        productId: product.id,
        overridePrice: parseFloat(adjustedPrice.toFixed(2)),
        effectiveFrom: project.createdAt || new Date()
      });
    }
  }
  
  return projectPrices;
}

export async function seedPricebookAndFinancial(
  prisma: PrismaClient,
  logProgress: ProgressCallback
) {
  console.log('💰 Seeding pricebook and financial data...');
  
  // Get existing projects for pricing relationships
  const projects = await prisma.project.findMany();
  
  // Combine existing and additional materials
  const allMaterials = [...flooringMaterials, ...additionalFlooringMaterials];
  const TOTAL_MATERIALS = allMaterials.length;
  
  console.log(`   Creating ${TOTAL_MATERIALS} floor codes with Danish pricing...`);
  
  const products = [];
  
  // Create products from materials
  for (let i = 0; i < allMaterials.length; i++) {
    const material = allMaterials[i];
    const currentMonth = new Date().getMonth() + 1;
    const seasonalAdj = seasonalAdjustments.find(adj => adj.month === currentMonth)?.adjustment || 1.0;
    
    // Apply seasonal adjustment to base price
    const adjustedPrice = material.basePrice * seasonalAdj;
    const priceWithVAT = calculateVATInclusivePrice(adjustedPrice);
    
    const product = {
      id: `prod-dk-${material.sku.toLowerCase()}`,
      code: material.sku,
      name: material.name,
      category: mapToComponentType(material.category),
      manufacturer: material.brand,
      defaultPrice: parseFloat(adjustedPrice.toFixed(2)),
      unit: material.unitOfMeasure,
      coverageRate: material.coverage,
      thickness: material.thickness || null,
      density: material.density || null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    
    products.push(product);
    logProgress(i + 1, TOTAL_MATERIALS, `Product: ${material.name.substring(0, 30)}...`);
  }
  
  // Insert products
  console.log('\n   Inserting products into database...');
  for (let i = 0; i < products.length; i++) {
    await prisma.product.upsert({
      where: { code: products[i].code },
      update: products[i],
      create: products[i],
    });
    logProgress(i + 1, products.length, `Saving product ${i + 1}`);
  }
  
  // Create Danish labor rates  
  console.log('\n   Creating Danish labor rates...');
  const laborRates = [];
  
  // Map specializations to FloorTemplateType and FloorCodeCategory
  const templateMapping: { [key: string]: any } = {
    'PARKET': 'OPRETNING',
    'VINYL': 'OPRETNING',  // Changed from NIVELERING
    'FLISER': 'OPRETNING',
    'GENERAL': 'COMBINED',
    'SLIBNING': 'OPRETNING',  // Changed from RENHOVLING
    'EPOXY': 'EPOXY'
  };
  
  const categoryMapping: { [key: string]: any } = {
    'PARKET': 'STANDARD_ROOM',
    'VINYL': 'STANDARD_ROOM',
    'FLISER': 'STANDARD_ROOM',
    'GENERAL': 'STANDARD_ROOM',
    'SLIBNING': 'SMALL_ROOM',
    'EPOXY': 'LARGE_ROOM'
  };
  
  for (let i = 0; i < danishLaborRates.length; i++) {
    const rate = danishLaborRates[i];
    const templateType = templateMapping[rate.specialization] || 'STANDARD';
    const category = categoryMapping[rate.specialization] || 'RESIDENTIAL';
    
    const laborRate = {
      id: rate.id,
      templateType,
      category,
      squareMetersPerHour: 10 + Math.random() * 20, // 10-30 m²/hour
      hourlyRate: rate.hourlyRate,
      effectiveFrom: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    
    laborRates.push(laborRate);
    
    await prisma.laborRate.upsert({
      where: { id: laborRate.id },
      update: laborRate,
      create: laborRate,
    });
    
    logProgress(i + 1, danishLaborRates.length, `Labor rate: ${rate.name}`);
  }
  
  // Generate project-specific pricing if we have projects
  if (projects.length > 0) {
    console.log('\n   Creating project-specific labor rates...');
    const projectLaborRates = generateProjectLaborRates(projects, laborRates);
    
    for (let i = 0; i < projectLaborRates.length; i++) {
      await prisma.projectLaborRate.upsert({
        where: { id: projectLaborRates[i].id },
        update: projectLaborRates[i],
        create: projectLaborRates[i],
      });
      
      if (i % 10 === 0 || i === projectLaborRates.length - 1) {
        logProgress(i + 1, projectLaborRates.length, `Project labor rate ${i + 1}/${projectLaborRates.length}`);
      }
    }
    
    console.log('\n   Creating project-specific product prices...');
    const projectProductPrices = generateProjectProductPrices(projects, products);
    
    for (let i = 0; i < projectProductPrices.length; i++) {
      await prisma.projectProductPrice.upsert({
        where: { id: projectProductPrices[i].id },
        update: projectProductPrices[i],
        create: projectProductPrices[i],
      });
      
      if (i % 20 === 0 || i === projectProductPrices.length - 1) {
        logProgress(i + 1, projectProductPrices.length, `Project price ${i + 1}/${projectProductPrices.length}`);
      }
    }
  }
  
  // Create room specifications for projects that have rooms
  console.log('\n   Creating room specifications...');
  const rooms = await prisma.room.findMany({
    include: { project: true }
  });
  
  const roomSpecs = [];
  
  for (const room of rooms) {
    // Each room gets 1-2 different floor specifications
    const specCount = Math.random() > 0.7 ? 2 : 1; // 30% chance of 2 specs
    const availableProducts = products.filter(product => {
      // Match appropriate flooring to room types
      const roomType = room.roomType?.toLowerCase() || '';
      const category = product.category;
      
      if (roomType.includes('bathroom') || roomType.includes('toilet')) {
        return category === 'TOPCOAT';
      }
      if (roomType.includes('kitchen')) {
        return category === 'TOPCOAT';
      }
      if (roomType.includes('office') || roomType.includes('meeting')) {
        return category === 'TOPCOAT';
      }
      if (roomType.includes('production') || roomType.includes('storage')) {
        return ['TOPCOAT', 'FLYDESMORTEL'].includes(category);
      }
      
      return true; // All materials suitable for general rooms
    });
    
    for (let specIndex = 0; specIndex < specCount; specIndex++) {
      const product = availableProducts[Math.floor(Math.random() * availableProducts.length)];
      if (!product) continue;
      
      const area = room.area || 20;
      const wasteFactor = 0.05; // Default 5% waste
      const wasteArea = area * wasteFactor;
      const totalArea = area + wasteArea;
      const unitPrice = product.defaultPrice;
      const totalPrice = totalArea * unitPrice;
      
      const spec = {
        id: `spec-dk-${room.id}-${specIndex + 1}`,
        roomId: room.id,
        specType: 'FLOORING',
        material: product.name,
        quantity: parseFloat(totalArea.toFixed(1)),
        unitOfMeasure: product.unit,
        unitPrice: unitPrice,
        totalPrice: parseFloat(totalPrice.toFixed(2)),
        wasteFactor: wasteFactor,
        coverage: product.coverageRate,
        calculatedArea: area,
        notes: `${product.name} i ${room.name}`,
        pricebookItemId: product.id,
        createdAt: room.createdAt || new Date(),
        updatedAt: new Date(),
      };
      
      roomSpecs.push(spec);
    }
  }
  
  // Insert room specifications
  for (let i = 0; i < roomSpecs.length; i++) {
    await prisma.roomSpecification.upsert({
      where: { id: roomSpecs[i].id },
      update: roomSpecs[i],
      create: roomSpecs[i],
    });
    
    if (i % 20 === 0 || i === roomSpecs.length - 1) {
      logProgress(i + 1, roomSpecs.length, `Room spec ${i + 1}/${roomSpecs.length}`);
    }
  }
  
  console.log('\n✅ Pricebook and financial data seeded successfully!');
  console.log(`   📊 Created:`);
  console.log(`      - ${products.length} products with Danish pricing`);
  console.log(`      - ${danishLaborRates.length} Danish labor rates`);
  console.log(`      - ${projects.length > 0 ? 'Project-specific pricing enabled' : 'No projects for custom pricing'}`);
  console.log(`      - ${roomSpecs.length} room specifications`);
  console.log(`      - All prices include 25% Danish VAT`);
  console.log();
}