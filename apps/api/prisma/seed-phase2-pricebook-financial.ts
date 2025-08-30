import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

// Load fixture data
const flooringMaterials = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/flooring-materials-dk.json'), 'utf8'));
const laborRates = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/labor-rates-dk.json'), 'utf8'));

// Danish tax rates and financial constants
const DANISH_VAT_RATE = 0.25; // 25% moms
const CURRENCY = 'DKK';

// Utility functions
function getRandomElement<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

function getRandomElements<T>(array: T[], count: number): T[] {
  const shuffled = [...array].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}

function getRandomDate(startDate: Date, endDate: Date): Date {
  return new Date(startDate.getTime() + Math.random() * (endDate.getTime() - startDate.getTime()));
}

function calculateVAT(amount: number): number {
  return Math.round(amount * DANISH_VAT_RATE * 100) / 100;
}

function calculateTotal(subtotal: number): number {
  return Math.round((subtotal * (1 + DANISH_VAT_RATE)) * 100) / 100;
}

function generateVolumeDiscounts(basePrice: number) {
  return [
    { minQuantity: 100, discountPercent: 0.05, price: basePrice * 0.95 },
    { minQuantity: 500, discountPercent: 0.08, price: basePrice * 0.92 },
    { minQuantity: 1000, discountPercent: 0.12, price: basePrice * 0.88 },
    { minQuantity: 2500, discountPercent: 0.15, price: basePrice * 0.85 }
  ];
}

export async function seedPricebookAndFinancial() {
  console.log('🌱 Seeding pricebook and financial data...');

  // Get existing projects and users for financial transactions
  const projects = await prisma.project.findMany();
  const users = await prisma.user.findMany();

  if (projects.length === 0 || users.length === 0) {
    console.warn('⚠️  No projects or users found. Please run previous seeds first.');
    return;
  }

  console.log(`💰 Processing ${flooringMaterials.length} flooring materials and ${laborRates.length} labor rates`);

  // Create comprehensive pricebook items from fixture data
  const pricebookItems = [];
  
  for (const material of flooringMaterials) {
    const pricebookItem = {
      sku: material.sku,
      name: material.name,
      description: material.description,
      category: material.category,
      unitOfMeasure: material.unitOfMeasure,
      basePrice: material.basePrice,
      isActive: true,
      coverage: material.coverage,
      wasteFactor: material.wasteFactor,
      metadata: {
        brand: material.brand,
        quality: material.quality,
        danishSupplier: true,
        vatRate: DANISH_VAT_RATE,
        currency: CURRENCY,
        lastPriceUpdate: new Date().toISOString(),
        volumeDiscounts: generateVolumeDiscounts(material.basePrice),
        seasonalPricing: generateSeasonalPricing(material.basePrice),
        installation: {
          difficulty: getInstallationDifficulty(material.category),
          timePerM2Hours: getInstallationTime(material.category),
          specialTools: getSpecialTools(material.category)
        },
        sustainability: {
          ecoFriendly: Math.random() > 0.4,
          recyclable: Math.random() > 0.3,
          certifications: getRandomElements(['FSC', 'PEFC', 'EU Ecolabel', 'Cradle to Cradle'], 
                                         Math.floor(Math.random() * 3))
        },
        technicalSpecs: generateTechnicalSpecs(material.category),
        warranty: {
          residential: `${5 + Math.floor(Math.random() * 10)} år`,
          commercial: `${2 + Math.floor(Math.random() * 8)} år`,
          terms: 'Normal slid og anvendelse'
        }
      },
      createdAt: getRandomDate(new Date('2024-01-01'), new Date()),
      updatedAt: new Date()
    };
    
    pricebookItems.push(pricebookItem);
  }

  // Add labor rates as pricebook items
  for (const labor of laborRates) {
    const laborItem = {
      sku: `LAB-${labor.category}`,
      name: `Arbejdsløn: ${labor.description}`,
      description: `${labor.description} - ${labor.skillLevel} niveau`,
      category: 'ARBEJDSLØN',
      unitOfMeasure: 'time',
      basePrice: labor.hourlyRate,
      isActive: true,
      coverage: 1.0,
      wasteFactor: 0.0,
      metadata: {
        laborCategory: labor.category,
        complexity: labor.complexity,
        skillLevel: labor.skillLevel,
        hourlyRate: labor.hourlyRate,
        perM2Rate: labor.perM2Rate,
        danishLabor: true,
        vatRate: DANISH_VAT_RATE,
        currency: CURRENCY,
        unionRates: true,
        overtime: {
          rate150: labor.hourlyRate * 1.5,
          rate200: labor.hourlyRate * 2.0
        },
        socialCosts: {
          ferieløn: labor.hourlyRate * 0.125, // 12.5%
          arbejdsmarkedsbidrag: labor.hourlyRate * 0.08, // 8%
          pension: labor.hourlyRate * 0.12 // 12%
        }
      },
      createdAt: getRandomDate(new Date('2024-01-01'), new Date()),
      updatedAt: new Date()
    };
    
    pricebookItems.push(laborItem);
  }

  // Add additional Danish-specific materials
  const additionalMaterials = generateAdditionalDanishMaterials();
  pricebookItems.push(...additionalMaterials);

  // Insert pricebook items in batches
  console.log(`📋 Creating ${pricebookItems.length} pricebook items...`);
  const batchSize = 25;
  const createdPricebookItems = [];

  for (let i = 0; i < pricebookItems.length; i += batchSize) {
    const batch = pricebookItems.slice(i, i + batchSize);
    for (const itemData of batch) {
      try {
        const existingItem = await prisma.pricebookItem.findUnique({
          where: { sku: itemData.sku }
        });
        
        if (existingItem) {
          const updatedItem = await prisma.pricebookItem.update({
            where: { sku: itemData.sku },
            data: itemData
          });
          createdPricebookItems.push(updatedItem);
        } else {
          const createdItem = await prisma.pricebookItem.create({ data: itemData });
          createdPricebookItems.push(createdItem);
        }
      } catch (error) {
        console.warn(`⚠️  Failed to create pricebook item ${itemData.sku}:`, error.message);
      }
    }
    console.log(`✓ Created pricebook batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(pricebookItems.length / batchSize)}`);
  }

  // Create financial transactions for projects
  console.log('💰 Creating financial transactions...');
  const transactions = [];
  
  for (const project of projects) {
    if (project.totalValue && project.totalValue > 0) {
      const projectValue = Number(project.totalValue);
      
      // Generate realistic transaction history
      const transactionCount = Math.floor(Math.random() * 8) + 3;
      const transactionTypes = ['INVOICE', 'PAYMENT', 'EXPENSE', 'ADJUSTMENT'];
      
      let runningBalance = 0;
      
      for (let i = 0; i < transactionCount; i++) {
        const transactionDate = getRandomDate(new Date(project.createdAt), new Date());
        const transactionType = i === 0 ? 'INVOICE' : getRandomElement(transactionTypes);
        
        let amount = 0;
        let description = '';
        
        switch (transactionType) {
          case 'INVOICE':
            amount = projectValue;
            description = `Faktura for ${project.name}`;
            break;
          case 'PAYMENT':
            amount = -(Math.floor(Math.random() * projectValue * 0.5) + (projectValue * 0.2));
            description = 'Kundeindbetalning';
            break;
          case 'EXPENSE':
            amount = -(Math.floor(Math.random() * projectValue * 0.1) + 1000);
            description = getRandomElement(['Materialeindkøb', 'Lønudgifter', 'Transport', 'Værktøj']);
            break;
          case 'ADJUSTMENT':
            amount = Math.floor(Math.random() * 10000) - 5000;
            description = 'Korrektion';
            break;
        }
        
        runningBalance += amount;
        
        const vatAmount = transactionType === 'INVOICE' ? calculateVAT(Math.abs(amount)) : 0;
        
        transactions.push({
          projectId: project.id,
          type: transactionType,
          amount,
          description,
          transactionDate,
          vatAmount,
          currency: CURRENCY,
          status: getRandomElement(['PENDING', 'COMPLETED', 'COMPLETED', 'COMPLETED']), // More completed
          reference: generateTransactionReference(transactionType),
          metadata: {
            runningBalance,
            vatRate: DANISH_VAT_RATE,
            category: categorizeTransaction(transactionType, description),
            paymentMethod: transactionType === 'PAYMENT' ? 
              getRandomElement(['bank_transfer', 'credit_card', 'invoice', 'cash']) : null,
            dueDate: transactionType === 'INVOICE' ? 
              new Date(transactionDate.getTime() + (30 * 24 * 60 * 60 * 1000)) : null
          },
          createdAt: transactionDate,
          updatedAt: getRandomDate(transactionDate, new Date())
        });
      }
    }
  }

  // Insert financial transactions
  const createdTransactions = [];
  for (const transactionData of transactions) {
    try {
      const createdTransaction = await prisma.financialTransaction.create({ data: transactionData });
      createdTransactions.push(createdTransaction);
    } catch (error) {
      console.warn(`⚠️  Failed to create transaction:`, error.message);
    }
  }

  // Create project budgets
  console.log('📊 Creating project budgets...');
  const budgets = [];
  
  for (const project of projects.filter(p => p.totalValue && p.totalValue > 0)) {
    const projectValue = Number(project.totalValue);
    const materialsCost = projectValue * (0.4 + Math.random() * 0.2); // 40-60%
    const laborCost = projectValue * (0.25 + Math.random() * 0.15); // 25-40%
    const overhead = projectValue * (0.08 + Math.random() * 0.07); // 8-15%
    const profit = projectValue - materialsCost - laborCost - overhead;
    
    const budget = {
      projectId: project.id,
      totalBudget: projectValue,
      materialsCost,
      laborCost,
      overheadCost: overhead,
      profitMargin: profit,
      contingencyPercent: 5 + Math.random() * 10, // 5-15%
      currency: CURRENCY,
      status: getRandomElement(['DRAFT', 'APPROVED', 'APPROVED', 'ACTIVE']),
      approvedAt: project.status !== 'PLANNING' ? 
        getRandomDate(new Date(project.createdAt), new Date()) : null,
      metadata: {
        budgetBreakdown: {
          materials: {
            amount: materialsCost,
            percentage: (materialsCost / projectValue) * 100,
            vatIncluded: false
          },
          labor: {
            amount: laborCost,
            percentage: (laborCost / projectValue) * 100,
            vatIncluded: true
          },
          overhead: {
            amount: overhead,
            percentage: (overhead / projectValue) * 100,
            includes: ['administration', 'forsikring', 'værktøj', 'transport']
          },
          profit: {
            amount: profit,
            percentage: (profit / projectValue) * 100,
            target: 15
          }
        },
        riskFactors: getRandomElements([
          'weather_delays', 'material_price_increase', 'scope_creep', 
          'access_restrictions', 'client_changes'
        ], Math.floor(Math.random() * 3) + 1),
        assumptions: [
          'Normale arbejdsforhold',
          'Materiale leveret til byggeplads',
          'Adgang til alle områder',
          'Ingen skjulte skader'
        ]
      },
      createdAt: getRandomDate(new Date(project.createdAt), new Date()),
      updatedAt: new Date()
    };
    
    budgets.push(budget);
  }

  const createdBudgets = [];
  for (const budgetData of budgets) {
    try {
      const createdBudget = await prisma.projectBudget.create({ data: budgetData });
      createdBudgets.push(createdBudget);
    } catch (error) {
      console.warn(`⚠️  Failed to create budget:`, error.message);
    }
  }

  // Create currency rates (DKK as base, other currencies for reference)
  const currencyRates = [
    { fromCurrency: 'DKK', toCurrency: 'EUR', rate: 0.134, lastUpdated: new Date() },
    { fromCurrency: 'DKK', toCurrency: 'USD', rate: 0.145, lastUpdated: new Date() },
    { fromCurrency: 'DKK', toCurrency: 'SEK', rate: 1.55, lastUpdated: new Date() },
    { fromCurrency: 'DKK', toCurrency: 'NOK', rate: 1.58, lastUpdated: new Date() },
    { fromCurrency: 'DKK', toCurrency: 'GBP', rate: 0.116, lastUpdated: new Date() }
  ];

  for (const rateData of currencyRates) {
    try {
      await prisma.currencyRate.upsert({
        where: {
          fromCurrency_toCurrency: {
            fromCurrency: rateData.fromCurrency,
            toCurrency: rateData.toCurrency
          }
        },
        update: rateData,
        create: rateData
      });
    } catch (error) {
      console.warn(`⚠️  Failed to create currency rate:`, error.message);
    }
  }

  console.log(`✓ Created ${createdPricebookItems.length} pricebook items`);
  console.log(`✓ Created ${createdTransactions.length} financial transactions`);
  console.log(`✓ Created ${createdBudgets.length} project budgets`);
  console.log(`✓ Created ${currencyRates.length} currency rates`);

  return {
    pricebookItems: createdPricebookItems,
    transactions: createdTransactions,
    budgets: createdBudgets,
    currencyRates: currencyRates.length
  };
}

// Helper functions for generating realistic data
function generateSeasonalPricing(basePrice: number) {
  return {
    spring: basePrice * 1.05, // 5% higher in spring (busy season)
    summer: basePrice * 1.08,  // 8% higher in summer
    autumn: basePrice,         // Base price
    winter: basePrice * 0.95   // 5% discount in winter
  };
}

function getInstallationDifficulty(category: string): string {
  const difficulties = {
    'PARKET': 'high',
    'LAMINAT': 'medium',
    'VINYL': 'medium', 
    'FLISER': 'high',
    'TÆPPE': 'low',
    'EPOXY': 'high',
    'BETON': 'high',
    'LINOLEUM': 'medium',
    'GUMMI': 'medium'
  };
  
  return difficulties[category as keyof typeof difficulties] || 'medium';
}

function getInstallationTime(category: string): number {
  const times = {
    'PARKET': 3.5,
    'LAMINAT': 1.8,
    'VINYL': 1.5,
    'FLISER': 4.2,
    'TÆPPE': 0.8,
    'EPOXY': 2.5,
    'BETON': 3.0,
    'LINOLEUM': 2.0,
    'GUMMI': 2.2
  };
  
  return times[category as keyof typeof times] || 2.0;
}

function getSpecialTools(category: string): string[] {
  const tools = {
    'PARKET': ['nagler', 'kapsaw', 'planfræser', 'slibemaskine'],
    'LAMINAT': ['kapsaw', 'tromle', 'afstandsstykker'],
    'VINYL': ['varmegun', 'rulle', 'fugesaks'],
    'FLISER': ['fliseskærer', 'tandbedekasse', 'nivelleringssystem'],
    'TÆPPE': ['tæppekuiv', 'strækjern', 'kantjern'],
    'EPOXY': ['mixer', 'rulle', 'beskyttelsesudstyr'],
    'BETON': ['slibemaskine', 'støvsuger', 'tætningsudstyr'],
    'LINOLEUM': ['varmegun', 'rulle', 'kantbånd'],
    'GUMMI': ['lim', 'rulle', 'kantforsegling']
  };
  
  return tools[category as keyof typeof tools] || ['standard værktøj'];
}

function generateTechnicalSpecs(category: string) {
  const baseSpecs = {
    fireRating: getRandomElement(['Bfl-s1', 'Cfl-s1', 'Efl', 'Ffl']),
    slipResistance: getRandomElement(['R9', 'R10', 'R11', 'R12']),
    soundReduction: `${Math.floor(Math.random() * 20) + 10} dB`,
    thermalConductivity: `${(0.1 + Math.random() * 0.5).toFixed(2)} W/mK`
  };

  switch (category) {
    case 'VINYL':
      return {
        ...baseSpecs,
        wearLayer: `${Math.floor(Math.random() * 0.8 * 100) / 100} mm`,
        totalThickness: `${2 + Math.random() * 6} mm`,
        installation: getRandomElement(['click', 'loose-lay', 'glue-down'])
      };
      
    case 'LAMINAT':
      return {
        ...baseSpecs,
        acRating: getRandomElement(['AC3', 'AC4', 'AC5']),
        thickness: `${6 + Math.floor(Math.random() * 6)} mm`,
        jointSystem: getRandomElement(['click', '5G', 'uniclic'])
      };
      
    case 'PARKET':
      return {
        ...baseSpecs,
        woodSpecies: getRandomElement(['eg', 'bøg', 'ask', 'valnød']),
        finish: getRandomElement(['lakeret', 'olieret', 'børstet']),
        plankWidth: `${120 + Math.floor(Math.random() * 100)} mm`,
        plankLength: `${1200 + Math.floor(Math.random() * 800)} mm`
      };
      
    default:
      return baseSpecs;
  }
}

function generateAdditionalDanishMaterials() {
  return [
    // Accessories and supplies
    {
      sku: 'ACC001',
      name: 'Underlag til Laminat',
      description: 'Lydreducerende underlag til laminatgulve',
      category: 'UNDERLAG',
      unitOfMeasure: 'm2',
      basePrice: 35.00,
      isActive: true,
      coverage: 1.0,
      wasteFactor: 0.05,
      metadata: { type: 'accessory', required: true },
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      sku: 'ACC002', 
      name: 'Gulvlim Premium',
      description: 'Højkvalitets gulvlim til vinyl og linoleum',
      category: 'LIM',
      unitOfMeasure: 'kg',
      basePrice: 145.00,
      isActive: true,
      coverage: 4.0, // 4 m2 per kg
      wasteFactor: 0.10,
      metadata: { type: 'adhesive', toxicity: 'low' },
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      sku: 'ACC003',
      name: 'Fugemasse Grå',
      description: 'Cementbaseret fugemasse til fliser',
      category: 'FUGE',
      unitOfMeasure: 'kg',
      basePrice: 85.00,
      isActive: true,
      coverage: 2.0,
      wasteFactor: 0.15,
      metadata: { type: 'grout', color: 'grå' },
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      sku: 'ACC004',
      name: 'Tærskellist Aluminium',
      description: 'Overgangslist mellem gulvtyper',
      category: 'AFSLUTNING',
      unitOfMeasure: 'stk',
      basePrice: 125.00,
      isActive: true,
      coverage: 1.0,
      wasteFactor: 0.02,
      metadata: { type: 'transition', material: 'aluminium' },
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      sku: 'ACC005',
      name: 'Gulvvarme Kabling',
      description: 'Elektrisk gulvvarme system per m2',
      category: 'VARME',
      unitOfMeasure: 'm2',
      basePrice: 485.00,
      isActive: true,
      coverage: 1.0,
      wasteFactor: 0.05,
      metadata: { type: 'heating', power: '150W/m2' },
      createdAt: new Date(),
      updatedAt: new Date()
    }
  ];
}

function generateTransactionReference(type: string): string {
  const prefix = {
    'INVOICE': 'FAK',
    'PAYMENT': 'BET',
    'EXPENSE': 'UD',
    'ADJUSTMENT': 'KOR'
  };
  
  const year = new Date().getFullYear();
  const sequence = Math.floor(Math.random() * 9999) + 1;
  
  return `${prefix[type as keyof typeof prefix] || 'TRX'}-${year}-${sequence.toString().padStart(4, '0')}`;
}

function categorizeTransaction(type: string, description: string): string {
  if (type === 'INVOICE') return 'revenue';
  if (type === 'PAYMENT') return 'receivables';
  
  if (description.includes('Material') || description.includes('indkøb')) return 'materials';
  if (description.includes('Løn') || description.includes('arbejde')) return 'labor';
  if (description.includes('Transport')) return 'logistics';
  if (description.includes('Værktøj')) return 'equipment';
  
  return 'other';
}

if (require.main === module) {
  seedPricebookAndFinancial()
    .then(() => {
      console.log('✅ Pricebook and financial seeding completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Seeding failed:', error);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}