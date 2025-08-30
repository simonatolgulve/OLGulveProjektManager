import { PrismaClient, FloorTemplateType, ComponentType, FloorCodeCategory } from '@prisma/client';

const prisma = new PrismaClient();

async function seedFlooringMasterData() {
  console.log('🌱 Seeding flooring master data...');

  // Create Products (Component Library)
  const products = [
    // Self-leveling compounds
    { code: 'CM920', name: 'Weber Floor 4716 Self-leveling', category: ComponentType.FLYDESMORTEL, defaultPrice: 125, unit: 'bag', coverageRate: 20, manufacturer: 'Weber' },
    { code: 'CM20', name: 'Weber Floor 4150 Flow', category: ComponentType.FLYDESMORTEL, defaultPrice: 115, unit: 'bag', coverageRate: 18, manufacturer: 'Weber' },
    { code: 'CM420', name: 'Weber Floor 4320 Fibre Flow', category: ComponentType.FLYDESMORTEL, defaultPrice: 135, unit: 'bag', coverageRate: 22, manufacturer: 'Weber' },
    
    // Insulation
    { code: 'PS100', name: 'Sundolitt S80 100mm', category: ComponentType.ISOLERING, defaultPrice: 85, unit: 'm²', thickness: 100, manufacturer: 'Sundolitt' },
    { code: 'PS50', name: 'Sundolitt S80 50mm', category: ComponentType.ISOLERING, defaultPrice: 45, unit: 'm²', thickness: 50, manufacturer: 'Sundolitt' },
    { code: 'RW100', name: 'Rockwool FloorRock 100mm', category: ComponentType.ISOLERING, defaultPrice: 120, unit: 'm²', thickness: 100, manufacturer: 'Rockwool' },
    
    // Sound dampening
    { code: 'LM3', name: 'dB-Floor Lydmåtte 3mm', category: ComponentType.LYDMATTE, defaultPrice: 35, unit: 'm²', thickness: 3, manufacturer: 'dB-Floor' },
    { code: 'SR10', name: 'Weber Floor 4940 Sound Reduction', category: ComponentType.STOJREDUKTION, defaultPrice: 95, unit: 'm²', thickness: 10, manufacturer: 'Weber' },
    
    // Edge band
    { code: 'KB10', name: 'Kantbånd 10mm x 100mm', category: ComponentType.KANTBAND, defaultPrice: 12, unit: 'lm', manufacturer: 'Generic' },
    
    // Primer
    { code: 'PR1', name: 'Weber Floor 4701 Primer', category: ComponentType.PRIMER, defaultPrice: 85, unit: 'L', coverageRate: 0.15, manufacturer: 'Weber' },
    
    // Underfloor heating
    { code: 'VG16', name: 'LK Varmegulv 16mm rør', category: ComponentType.VARMEGULV, defaultPrice: 250, unit: 'm²', manufacturer: 'LK Systems' },
    
    // Epoxy
    { code: 'EP2K', name: 'Sikadur-52 Epoxy 2K', category: ComponentType.TOPCOAT, defaultPrice: 450, unit: 'kit', coverageRate: 10, manufacturer: 'Sika' }
  ];

  for (const product of products) {
    await prisma.product.upsert({
      where: { code: product.code },
      update: product,
      create: product
    });
  }
  console.log(`✅ Created ${products.length} products`);

  // Create Floor Templates
  const templates = [
    {
      type: FloorTemplateType.OPRETNING,
      name: 'Standard Opretning',
      description: 'Standard leveling for concrete floors',
      defaultSquareMetersPerHour: 12
    },
    {
      type: FloorTemplateType.OPRETNING_HULDAEK,
      name: 'Opretning på Huldæk',
      description: 'Leveling on hollow deck concrete',
      defaultSquareMetersPerHour: 8
    },
    {
      type: FloorTemplateType.ISOLERING,
      name: 'Isolering',
      description: 'Floor insulation system',
      defaultSquareMetersPerHour: 20
    },
    {
      type: FloorTemplateType.LYDDUG,
      name: 'Lyddæmpning',
      description: 'Sound dampening floor system',
      defaultSquareMetersPerHour: 15
    },
    {
      type: FloorTemplateType.VARMEGULV,
      name: 'Gulvvarme',
      description: 'Underfloor heating system',
      defaultSquareMetersPerHour: 10
    },
    {
      type: FloorTemplateType.EPOXY,
      name: 'Epoxy Gulv',
      description: 'Epoxy coating system',
      defaultSquareMetersPerHour: 18
    }
  ];

  for (const template of templates) {
    // First try to find existing template
    const existing = await prisma.floorTemplate.findFirst({
      where: { type: template.type }
    });

    const created = existing ? 
      await prisma.floorTemplate.update({
        where: { id: existing.id },
        data: template
      }) :
      await prisma.floorTemplate.create({
        data: template
      });

    // Add default components to templates
    const componentsMap: Record<FloorTemplateType, Array<{ type: ComponentType; productCode: string; thickness?: number; stackOrder: number }>> = {
      [FloorTemplateType.OPRETNING]: [
        { type: ComponentType.PRIMER, productCode: 'PR1', stackOrder: 1 },
        { type: ComponentType.FLYDESMORTEL, productCode: 'CM920', thickness: 15, stackOrder: 2 }
      ],
      [FloorTemplateType.OPRETNING_HULDAEK]: [
        { type: ComponentType.PRIMER, productCode: 'PR1', stackOrder: 1 },
        { type: ComponentType.FLYDESMORTEL, productCode: 'CM420', thickness: 25, stackOrder: 2 },
        { type: ComponentType.FLYDESMORTEL, productCode: 'CM20', thickness: 15, stackOrder: 3 }
      ],
      [FloorTemplateType.ISOLERING]: [
        { type: ComponentType.ISOLERING, productCode: 'PS100', thickness: 100, stackOrder: 1 },
        { type: ComponentType.FLYDESMORTEL, productCode: 'CM920', thickness: 50, stackOrder: 2 }
      ],
      [FloorTemplateType.LYDDUG]: [
        { type: ComponentType.LYDMATTE, productCode: 'LM3', thickness: 3, stackOrder: 1 },
        { type: ComponentType.FLYDESMORTEL, productCode: 'CM920', thickness: 54, stackOrder: 2 }
      ],
      [FloorTemplateType.VARMEGULV]: [
        { type: ComponentType.ISOLERING, productCode: 'PS50', thickness: 50, stackOrder: 1 },
        { type: ComponentType.VARMEGULV, productCode: 'VG16', stackOrder: 2 },
        { type: ComponentType.FLYDESMORTEL, productCode: 'CM920', thickness: 70, stackOrder: 3 }
      ],
      [FloorTemplateType.EPOXY]: [
        { type: ComponentType.PRIMER, productCode: 'PR1', stackOrder: 1 },
        { type: ComponentType.FLYDESMORTEL, productCode: 'CM920', thickness: 10, stackOrder: 2 },
        { type: ComponentType.TOPCOAT, productCode: 'EP2K', stackOrder: 3 }
      ],
      [FloorTemplateType.COMBINED]: []
    };

    const components = componentsMap[template.type] || [];
    for (const comp of components) {
      const product = await prisma.product.findUnique({
        where: { code: comp.productCode }
      });

      if (product) {
        await prisma.floorTemplateComponent.create({
          data: {
            templateId: created.id,
            type: comp.type,
            defaultProductId: product.id,
            defaultThickness: comp.thickness,
            stackOrder: comp.stackOrder
          }
        });
      }
    }
  }
  console.log(`✅ Created ${templates.length} floor templates with components`);

  // Create Labor Rates (Master Data)
  const laborRates = [];
  const categories = [FloorCodeCategory.SMALL_ROOM, FloorCodeCategory.STANDARD_ROOM, FloorCodeCategory.LARGE_ROOM];
  
  for (const template of templates) {
    for (const category of categories) {
      // Base rates with room size adjustments
      const baseRate = template.defaultSquareMetersPerHour;
      let adjustedRate = baseRate;
      
      if (category === FloorCodeCategory.SMALL_ROOM) {
        adjustedRate = baseRate * 0.7; // 30% slower for small rooms
      } else if (category === FloorCodeCategory.LARGE_ROOM) {
        adjustedRate = baseRate * 1.2; // 20% faster for large rooms
      }

      laborRates.push({
        templateType: template.type,
        category,
        squareMetersPerHour: adjustedRate,
        hourlyRate: 450 // DKK per hour
      });
    }
  }

  for (const rate of laborRates) {
    await prisma.laborRate.upsert({
      where: {
        templateType_category_effectiveFrom: {
          templateType: rate.templateType,
          category: rate.category,
          effectiveFrom: new Date('2024-01-01')
        }
      },
      update: rate,
      create: {
        ...rate,
        effectiveFrom: new Date('2024-01-01')
      }
    });
  }
  console.log(`✅ Created ${laborRates.length} labor rates`);

  // Create sample project-specific overrides (optional - for testing)
  const sampleProject = await prisma.project.findFirst({
    where: { name: { contains: 'Sample' } }
  });

  if (sampleProject) {
    // Add project-specific product price override
    const cm920 = await prisma.product.findUnique({ where: { code: 'CM920' } });
    if (cm920) {
      await prisma.projectProductPrice.upsert({
        where: {
          projectId_productId: {
            projectId: sampleProject.id,
            productId: cm920.id
          }
        },
        update: { overridePrice: 110 }, // Negotiated lower price
        create: {
          projectId: sampleProject.id,
          productId: cm920.id,
          overridePrice: 110
        }
      });
    }

    // Add project-specific labor rate override
    await prisma.projectLaborRate.upsert({
      where: {
        projectId_templateType_category: {
          projectId: sampleProject.id,
          templateType: FloorTemplateType.OPRETNING,
          category: FloorCodeCategory.STANDARD_ROOM
        }
      },
      update: { squareMetersPerHour: 14 }, // Site conditions allow faster work
      create: {
        projectId: sampleProject.id,
        templateType: FloorTemplateType.OPRETNING,
        category: FloorCodeCategory.STANDARD_ROOM,
        squareMetersPerHour: 14,
        hourlyRate: 475
      }
    });

    console.log('✅ Created sample project overrides');
  }

  console.log('🎉 Flooring master data seeding completed!');
}

// Run the seed
seedFlooringMasterData()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error('Error seeding flooring data:', e);
    await prisma.$disconnect();
    process.exit(1);
  });