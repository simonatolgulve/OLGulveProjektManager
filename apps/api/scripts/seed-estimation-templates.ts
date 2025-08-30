import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seedEstimationTemplates() {
  console.log('🌱 Seeding estimation templates...');

  try {
    // Create estimation templates for Danish flooring types
    const templates = [
      {
        name: 'Isolering - Betonunderlag',
        description: 'Standard isolering på betonunderlag',
        category: 'Isolering',
        subCategory: 'Betonunderlag',
        isDefault: true,
        components: [
          {
            name: 'Flyddemateriel',
            category: 'Materialer',
            displayOrder: 1,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Standard flyddemateriel 20mm',
                unitPrice: 45.50,
                isDefault: true,
                supplier: 'Gulvkompagniet'
              },
              {
                name: 'Premium flyddemateriel 25mm',
                unitPrice: 67.50,
                supplier: 'Gulvkompagniet'
              }
            ]
          },
          {
            name: 'Laca underlag',
            category: 'Materialer',
            displayOrder: 2,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Laca Basic 5mm',
                unitPrice: 125.00,
                isDefault: true,
                supplier: 'Laca'
              },
              {
                name: 'Laca Premium 8mm',
                unitPrice: 189.00,
                supplier: 'Laca'
              }
            ]
          },
          {
            name: 'Spartelmasse',
            category: 'Materialer',
            displayOrder: 3,
            isRequired: false,
            defaultQuantity: 0.5,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Standard spartelmasse',
                unitPrice: 12.50,
                isDefault: true,
                supplier: 'Bygma'
              }
            ]
          },
          {
            name: 'Arbejdsløn',
            category: 'Arbejde',
            displayOrder: 4,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Standard montage',
                unitPrice: 85.00,
                isDefault: true,
                notes: 'Inkluderer grundig forberedelse og montering'
              }
            ]
          }
        ]
      },
      {
        name: 'Lydgulv - Træunderlag',
        description: 'Lydgulv på træunderlag med ekstra isolering',
        category: 'Lydgulv',
        subCategory: 'Træunderlag',
        isDefault: true,
        components: [
          {
            name: 'Lyddemper',
            category: 'Materialer',
            displayOrder: 1,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Standard lyddemper 3mm',
                unitPrice: 34.50,
                isDefault: true,
                supplier: 'Lydteknik A/S'
              },
              {
                name: 'Premium lyddemper 5mm',
                unitPrice: 52.50,
                supplier: 'Lydteknik A/S'
              }
            ]
          },
          {
            name: 'Bygningspapir',
            category: 'Materialer',
            displayOrder: 2,
            isRequired: true,
            defaultQuantity: 1.1,
            unitOfMeasure: 'm²',
            notes: '10% overskud til overlap',
            variants: [
              {
                name: 'Standard bygningspapir',
                unitPrice: 8.50,
                isDefault: true,
                supplier: 'Bygma'
              }
            ]
          },
          {
            name: 'Spånplade underlag',
            category: 'Materialer',
            displayOrder: 3,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Spånplade 18mm',
                unitPrice: 95.00,
                isDefault: true,
                supplier: 'Træ & Byg'
              },
              {
                name: 'Spånplade 22mm',
                unitPrice: 115.00,
                supplier: 'Træ & Byg'
              }
            ]
          },
          {
            name: 'Skruer og beslag',
            category: 'Beslag',
            displayOrder: 4,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Standard befæstigelse',
                unitPrice: 15.50,
                isDefault: true,
                supplier: 'XL-BYG'
              }
            ]
          },
          {
            name: 'Arbejdsløn',
            category: 'Arbejde',
            displayOrder: 5,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Lydgulv montage',
                unitPrice: 125.00,
                isDefault: true,
                notes: 'Inkluderer specialistarbejde med lyddemper'
              }
            ]
          }
        ]
      },
      {
        name: 'Fugtspærre - Kælder/vådrum',
        description: 'Fugtspærre løsning til kælder og våde rum',
        category: 'Fugt',
        subCategory: 'Vådrum',
        isDefault: true,
        components: [
          {
            name: 'Fugtspærre folie',
            category: 'Materialer',
            displayOrder: 1,
            isRequired: true,
            defaultQuantity: 1.15,
            unitOfMeasure: 'm²',
            notes: '15% overskud til overlap og væg',
            variants: [
              {
                name: 'PE folie 0.2mm',
                unitPrice: 12.50,
                isDefault: true,
                supplier: 'Plastik & Co'
              },
              {
                name: 'Specialfolie 0.4mm',
                unitPrice: 25.50,
                supplier: 'Fugtspærre A/S'
              }
            ]
          },
          {
            name: 'Tætningsstrip',
            category: 'Materialer',
            displayOrder: 2,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'lm',
            variants: [
              {
                name: 'Butyl tætningsstrip',
                unitPrice: 35.00,
                isDefault: true,
                supplier: 'Tætninger Danmark'
              }
            ]
          },
          {
            name: 'Primer',
            category: 'Materialer',
            displayOrder: 3,
            isRequired: true,
            defaultQuantity: 0.25,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Epoxy primer',
                unitPrice: 45.00,
                isDefault: true,
                supplier: 'Kemisk Industri'
              }
            ]
          },
          {
            name: 'Specialarbejde',
            category: 'Arbejde',
            displayOrder: 4,
            isRequired: true,
            defaultQuantity: 1,
            unitOfMeasure: 'm²',
            variants: [
              {
                name: 'Fugtspærre montage',
                unitPrice: 165.00,
                isDefault: true,
                notes: 'Certificeret fugtspærre specialistarbejde'
              }
            ]
          }
        ]
      }
    ];

    for (const templateData of templates) {
      const { components, ...templateInfo } = templateData;
      
      console.log(`Creating template: ${templateInfo.name}`);
      
      const template = await prisma.estimationTemplate.create({
        data: templateInfo
      });

      // Create components and variants
      for (const componentData of components) {
        const { variants, ...componentInfo } = componentData;
        
        const component = await prisma.estimationTemplateComponent.create({
          data: {
            ...componentInfo,
            templateId: template.id
          }
        });

        // Create variants
        for (const variantData of variants) {
          await prisma.estimationComponentVariant.create({
            data: {
              ...variantData,
              componentId: component.id
            }
          });
        }
      }
    }

    console.log('✅ Estimation templates seeded successfully!');
    
    // Show summary
    const templateCount = await prisma.estimationTemplate.count();
    const componentCount = await prisma.estimationTemplateComponent.count();
    const variantCount = await prisma.estimationComponentVariant.count();
    
    console.log(`📊 Created: ${templateCount} templates, ${componentCount} components, ${variantCount} variants`);

  } catch (error) {
    console.error('❌ Error seeding estimation templates:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  seedEstimationTemplates()
    .then(() => {
      console.log('✅ Seeding completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Seeding failed:', error);
      process.exit(1);
    });
}

export { seedEstimationTemplates };