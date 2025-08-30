import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { FloorCodeStatus, FloorCodeCategory, FloorTemplateType, ComponentType } from '@prisma/client';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/error-handler';

const router = Router();

// Apply authentication middleware
router.use(requireAuth);

// Get all floor codes for a project with overview data
router.get('/projects/:projectId', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  
  const floorCodes = await prisma.floorCode.findMany({
    where: { projectId },
    include: {
      components: {
        include: {
          product: true
        },
        orderBy: { stackOrder: 'asc' }
      },
      additionalItems: true
    },
    orderBy: [
      { arkNumber: 'asc' },
      { code: 'asc' }
    ]
  });

  // Format response to match Excel overview
  const overview = floorCodes.map(fc => ({
    id: fc.id,
    arkNumber: fc.arkNumber,
    code: fc.code,
    name: fc.name,
    location: fc.location,
    category: fc.category,
    templateType: fc.templateType,
    totalSquareMeters: fc.totalSquareMeters,
    averageRoomSize: fc.averageRoomSize,
    numberOfRooms: fc.numberOfRooms,
    layerDescription: fc.components.map(c => 
      `${c.thickness || ''}mm ${c.product?.code || c.customProduct || ''}`
    ).join(', '),
    pricePerSquareMeter: fc.pricePerSquareMeter,
    totalPrice: fc.totalPrice,
    materialCost: fc.materialCost,
    laborCost: fc.laborCost,
    dbPercentage: fc.dbPercentage,
    dbAmount: fc.dbAmount,
    status: fc.status
  }));

  res.json(overview);
}));

// Get single floor code with full details
router.get('/:id', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  
  const floorCode = await prisma.floorCode.findUnique({
    where: { id },
    include: {
      project: true,
      components: {
        include: {
          product: true
        },
        orderBy: { stackOrder: 'asc' }
      },
      additionalItems: true
    }
  });

  if (!floorCode) {
    return res.status(404).json({ error: 'Floor code not found' });
  }

  res.json(floorCode);
}));

// Create new floor code
router.post('/', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const {
    projectId,
    arkNumber,
    code,
    name,
    location,
    category,
    templateType,
    totalSquareMeters,
    averageRoomSize,
    numberOfRooms,
    squareMetersPerHour,
    groupNumber = 0
  } = req.body;

  // Get template if specified
  let template = null;
  if (templateType) {
    template = await prisma.floorTemplate.findFirst({
      where: { type: templateType, isActive: true },
      include: {
        components: {
          include: {
            defaultProduct: true
          },
          orderBy: { stackOrder: 'asc' }
        }
      }
    });
  }

  // Get project labor rate override if exists
  const projectLaborRate = await prisma.projectLaborRate.findFirst({
    where: {
      projectId,
      templateType,
      category
    }
  });

  // Get master labor rate as fallback
  const masterLaborRate = await prisma.laborRate.findFirst({
    where: {
      templateType,
      category,
      effectiveTo: null
    }
  });

  // Determine the m²/hour rate (three-tier hierarchy)
  const finalSquareMetersPerHour = squareMetersPerHour || 
    projectLaborRate?.squareMetersPerHour || 
    masterLaborRate?.squareMetersPerHour || 
    template?.defaultSquareMetersPerHour || 
    10; // Default fallback

  // Create floor code
  const floorCode = await prisma.floorCode.create({
    data: {
      projectId,
      arkNumber,
      code,
      name,
      location,
      category,
      templateType,
      groupNumber,
      totalSquareMeters,
      averageRoomSize,
      numberOfRooms,
      squareMetersPerHour: finalSquareMetersPerHour,
      status: FloorCodeStatus.DRAFT
    }
  });

  // If template exists, create components from template
  if (template && template.components.length > 0) {
    const componentData = await Promise.all(
      template.components.map(async (tc) => {
        // Get project price override if exists (three-tier pricing)
        let unitPrice = tc.defaultProduct?.defaultPrice || 0;
        
        if (tc.defaultProductId) {
          const projectPrice = await prisma.projectProductPrice.findFirst({
            where: {
              projectId,
              productId: tc.defaultProductId,
              effectiveTo: null
            }
          });
          
          if (projectPrice) {
            unitPrice = projectPrice.overridePrice;
          }
        }

        const quantity = calculateComponentQuantity(
          tc.type,
          totalSquareMeters,
          tc.defaultThickness
        );

        return {
          floorCodeId: floorCode.id,
          type: tc.type,
          productId: tc.defaultProductId,
          thickness: tc.defaultThickness,
          quantity,
          unit: getComponentUnit(tc.type),
          unitPrice,
          pricePerSquareMeter: (unitPrice * quantity) / totalSquareMeters,
          totalPrice: unitPrice * quantity,
          stackOrder: tc.stackOrder
        };
      })
    );

    await prisma.floorCodeComponent.createMany({
      data: componentData
    });
  }

  // Calculate initial pricing
  await calculateFloorCodePricing(floorCode.id);

  // Fetch and return the complete floor code
  const result = await prisma.floorCode.findUnique({
    where: { id: floorCode.id },
    include: {
      components: {
        include: { product: true },
        orderBy: { stackOrder: 'asc' }
      },
      additionalItems: true
    }
  });

  res.status(201).json(result);
}));

// Update floor code
router.put('/:id', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const updates = req.body;

  // Update floor code
  const floorCode = await prisma.floorCode.update({
    where: { id },
    data: {
      arkNumber: updates.arkNumber,
      code: updates.code,
      name: updates.name,
      location: updates.location,
      category: updates.category,
      templateType: updates.templateType,
      groupNumber: updates.groupNumber,
      totalSquareMeters: updates.totalSquareMeters,
      averageRoomSize: updates.averageRoomSize,
      numberOfRooms: updates.numberOfRooms,
      squareMetersPerHour: updates.squareMetersPerHour,
      status: updates.status
    }
  });

  // Recalculate pricing if quantities changed
  if (updates.totalSquareMeters || updates.squareMetersPerHour) {
    await calculateFloorCodePricing(id);
  }

  // Return updated floor code
  const result = await prisma.floorCode.findUnique({
    where: { id },
    include: {
      components: {
        include: { product: true },
        orderBy: { stackOrder: 'asc' }
      },
      additionalItems: true
    }
  });

  res.json(result);
}));

// Add/Update floor code component
router.post('/:id/components', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id: floorCodeId } = req.params;
  const { 
    type,
    productId,
    customProduct,
    thickness,
    quantity,
    unit,
    formula,
    unitPrice,
    stackOrder
  } = req.body;

  const floorCode = await prisma.floorCode.findUnique({
    where: { id: floorCodeId }
  });

  if (!floorCode) {
    return res.status(404).json({ error: 'Floor code not found' });
  }

  // Calculate pricing
  const pricePerSquareMeter = (unitPrice * quantity) / floorCode.totalSquareMeters;
  const totalPrice = unitPrice * quantity;
  const laborHours = floorCode.totalSquareMeters / floorCode.squareMetersPerHour;

  const component = await prisma.floorCodeComponent.create({
    data: {
      floorCodeId,
      type,
      productId,
      customProduct,
      thickness,
      quantity,
      unit,
      formula,
      unitPrice,
      pricePerSquareMeter,
      totalPrice,
      laborHours,
      stackOrder
    },
    include: {
      product: true
    }
  });

  // Recalculate floor code total pricing
  await calculateFloorCodePricing(floorCodeId);

  res.status(201).json(component);
}));

// Update component
router.put('/:id/components/:componentId', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id: floorCodeId, componentId } = req.params;
  const updates = req.body;

  const floorCode = await prisma.floorCode.findUnique({
    where: { id: floorCodeId }
  });

  if (!floorCode) {
    return res.status(404).json({ error: 'Floor code not found' });
  }

  // Recalculate pricing if quantity or price changed
  if (updates.quantity !== undefined || updates.unitPrice !== undefined) {
    updates.pricePerSquareMeter = (updates.unitPrice * updates.quantity) / floorCode.totalSquareMeters;
    updates.totalPrice = updates.unitPrice * updates.quantity;
  }

  const component = await prisma.floorCodeComponent.update({
    where: { id: componentId },
    data: updates,
    include: { product: true }
  });

  // Recalculate floor code total pricing
  await calculateFloorCodePricing(floorCodeId);

  res.json(component);
}));

// Delete component
router.delete('/:id/components/:componentId', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id: floorCodeId, componentId } = req.params;

  await prisma.floorCodeComponent.delete({
    where: { id: componentId }
  });

  // Recalculate floor code total pricing
  await calculateFloorCodePricing(floorCodeId);

  res.json({ success: true });
}));

// Reorder components
router.put('/:id/components/reorder', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id: floorCodeId } = req.params;
  const { componentOrders } = req.body; // Array of { id, stackOrder }

  // Update all component orders
  await Promise.all(
    componentOrders.map((order: { id: string; stackOrder: number }) =>
      prisma.floorCodeComponent.update({
        where: { id: order.id },
        data: { stackOrder: order.stackOrder }
      })
    )
  );

  // Return updated components
  const components = await prisma.floorCodeComponent.findMany({
    where: { floorCodeId },
    include: { product: true },
    orderBy: { stackOrder: 'asc' }
  });

  res.json(components);
}));

// Add additional item
router.post('/:id/additional-items', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id: floorCodeId } = req.params;
  const { name, description, quantity, unit, unitPrice } = req.body;

  const totalPrice = unitPrice * quantity;

  const item = await prisma.floorCodeAdditionalItem.create({
    data: {
      floorCodeId,
      name,
      description,
      quantity,
      unit,
      unitPrice,
      totalPrice
    }
  });

  // Recalculate floor code total pricing
  await calculateFloorCodePricing(floorCodeId);

  res.status(201).json(item);
}));

// Update additional item
router.put('/:id/additional-items/:itemId', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { itemId } = req.params;
  const updates = req.body;

  // Recalculate total if quantity or price changed
  if (updates.quantity !== undefined || updates.unitPrice !== undefined) {
    updates.totalPrice = updates.unitPrice * updates.quantity;
  }

  const item = await prisma.floorCodeAdditionalItem.update({
    where: { id: itemId },
    data: updates
  });

  // Get floor code ID and recalculate pricing
  const floorCodeId = item.floorCodeId;
  await calculateFloorCodePricing(floorCodeId);

  res.json(item);
}));

// Delete additional item
router.delete('/:id/additional-items/:itemId', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id: floorCodeId, itemId } = req.params;

  await prisma.floorCodeAdditionalItem.delete({
    where: { id: itemId }
  });

  // Recalculate floor code total pricing
  await calculateFloorCodePricing(floorCodeId);

  res.json({ success: true });
}));

// Delete floor code
router.delete('/:id', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;

  await prisma.floorCode.delete({
    where: { id }
  });

  res.json({ success: true });
}));

// Bulk create floor codes from AI analysis
router.post('/projects/:projectId/bulk-create', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  const { aiAnalysisResults } = req.body;

  const createdFloorCodes = [];

  for (const analysis of aiAnalysisResults) {
    // Save AI analysis result
    const aiResult = await prisma.aIAnalysisResult.create({
      data: {
        projectId,
        floorType: analysis.floorType,
        totalSquareMeters: analysis.totalSquareMeters,
        averageRoomSize: analysis.averageRoomSize,
        numberOfRooms: analysis.numberOfRooms,
        roomDetails: analysis.roomDetails,
        confidence: analysis.confidence || 0.85
      }
    });

    // Determine template type and category based on analysis
    const templateType = mapFloorTypeToTemplate(analysis.floorType);
    const category = determineCategory(analysis.averageRoomSize);

    // Create floor code
    const floorCode = await prisma.floorCode.create({
      data: {
        projectId,
        arkNumber: `Ark ${analysis.arkNumber || createdFloorCodes.length + 1}`,
        code: generateFloorCode(analysis.floorType, createdFloorCodes.length),
        name: analysis.floorType,
        location: analysis.location || analysis.floorType,
        category,
        templateType,
        totalSquareMeters: analysis.totalSquareMeters,
        averageRoomSize: analysis.averageRoomSize,
        numberOfRooms: analysis.numberOfRooms,
        squareMetersPerHour: calculateLaborEfficiency(category, templateType),
        status: FloorCodeStatus.DRAFT
      }
    });

    // Auto-populate components from template
    await populateComponentsFromTemplate(floorCode.id, templateType, projectId, analysis.totalSquareMeters);

    createdFloorCodes.push(floorCode);
  }

  // Fetch complete floor codes with components
  const result = await prisma.floorCode.findMany({
    where: {
      id: { in: createdFloorCodes.map(fc => fc.id) }
    },
    include: {
      components: {
        include: { product: true },
        orderBy: { stackOrder: 'asc' }
      },
      additionalItems: true
    }
  });

  res.status(201).json(result);
}));

// Calculate pricing for a floor code
router.post('/:id/calculate', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  
  await calculateFloorCodePricing(id);
  
  const floorCode = await prisma.floorCode.findUnique({
    where: { id },
    include: {
      components: {
        include: { product: true },
        orderBy: { stackOrder: 'asc' }
      },
      additionalItems: true
    }
  });

  res.json(floorCode);
}));

// Helper functions
async function calculateFloorCodePricing(floorCodeId: string) {
  const floorCode = await prisma.floorCode.findUnique({
    where: { id: floorCodeId },
    include: {
      components: true,
      additionalItems: true,
      project: true
    }
  });

  if (!floorCode) return;

  // Calculate material cost (sum of all components)
  const materialCost = floorCode.components.reduce((sum, comp) => sum + comp.totalPrice, 0);
  
  // Calculate additional items cost
  const additionalCost = floorCode.additionalItems.reduce((sum, item) => sum + item.totalPrice, 0);
  
  // Calculate labor cost
  const laborHours = floorCode.totalSquareMeters / floorCode.squareMetersPerHour;
  
  // Get hourly rate from project or master rates
  const projectLaborRate = await prisma.projectLaborRate.findFirst({
    where: {
      projectId: floorCode.projectId,
      templateType: floorCode.templateType,
      category: floorCode.category
    }
  });
  
  const masterLaborRate = await prisma.laborRate.findFirst({
    where: {
      templateType: floorCode.templateType,
      category: floorCode.category,
      effectiveTo: null
    }
  });
  
  const hourlyRate = projectLaborRate?.hourlyRate || masterLaborRate?.hourlyRate || 450; // Default DKK per hour
  const laborCost = laborHours * hourlyRate;
  
  // Calculate total and DB (matching Excel formulas)
  const subtotal = materialCost + additionalCost + laborCost;
  const dbAmount = subtotal * (floorCode.dbPercentage / 100);
  const totalPrice = subtotal + dbAmount;
  const pricePerSquareMeter = totalPrice / floorCode.totalSquareMeters;

  // Update floor code with calculated values
  await prisma.floorCode.update({
    where: { id: floorCodeId },
    data: {
      materialCost,
      laborCost,
      dbAmount,
      totalPrice,
      pricePerSquareMeter
    }
  });
}

function calculateComponentQuantity(type: ComponentType, totalM2: number, thickness?: number | null): number {
  // Calculate quantity based on component type and area
  switch (type) {
    case ComponentType.FLYDESMORTEL:
      // Self-leveling compound: kg per m² per mm thickness
      return totalM2 * (thickness || 10) * 1.8; // 1.8 kg/m²/mm
    case ComponentType.ISOLERING:
      // Insulation: m² with 5% waste factor
      return totalM2 * 1.05;
    case ComponentType.LYDMATTE:
      // Sound mat: m² with 10% overlap
      return totalM2 * 1.1;
    case ComponentType.KANTBAND:
      // Edge band: perimeter estimation with 20% waste
      return Math.sqrt(totalM2) * 4 * 1.2;
    case ComponentType.PRIMER:
      // Primer: liters per m²
      return totalM2 * 0.15;
    case ComponentType.STOJREDUKTION:
      // Sound reduction: m² with waste
      return totalM2 * 1.05;
    case ComponentType.VARMEGULV:
      // Underfloor heating: m² with control units
      return totalM2;
    case ComponentType.TOPCOAT:
      // Top coating: liters per m²
      return totalM2 * 0.3;
    default:
      return totalM2;
  }
}

function getComponentUnit(type: ComponentType): string {
  switch (type) {
    case ComponentType.FLYDESMORTEL:
      return 'kg';
    case ComponentType.PRIMER:
    case ComponentType.TOPCOAT:
      return 'L';
    case ComponentType.KANTBAND:
      return 'lm';
    default:
      return 'm²';
  }
}

function mapFloorTypeToTemplate(floorType: string): FloorTemplateType {
  const normalized = floorType.toLowerCase();
  if (normalized.includes('epoxy')) return FloorTemplateType.EPOXY;
  if (normalized.includes('isoler')) return FloorTemplateType.ISOLERING;
  if (normalized.includes('lyd')) return FloorTemplateType.LYDDUG;
  if (normalized.includes('varme')) return FloorTemplateType.VARMEGULV;
  if (normalized.includes('huldæk') || normalized.includes('huldaek')) return FloorTemplateType.OPRETNING_HULDAEK;
  if (normalized.includes('opret')) return FloorTemplateType.OPRETNING;
  return FloorTemplateType.COMBINED;
}

function determineCategory(averageRoomSize: number): FloorCodeCategory {
  if (averageRoomSize < 15) return FloorCodeCategory.SMALL_ROOM;
  if (averageRoomSize > 50) return FloorCodeCategory.LARGE_ROOM;
  return FloorCodeCategory.STANDARD_ROOM;
}

function calculateLaborEfficiency(category: FloorCodeCategory, templateType: FloorTemplateType): number {
  // Base rates by template type (m²/hour)
  const baseRates: Record<FloorTemplateType, number> = {
    [FloorTemplateType.OPRETNING]: 12,
    [FloorTemplateType.OPRETNING_HULDAEK]: 8,
    [FloorTemplateType.ISOLERING]: 20,
    [FloorTemplateType.LYDDUG]: 15,
    [FloorTemplateType.VARMEGULV]: 10,
    [FloorTemplateType.EPOXY]: 18,
    [FloorTemplateType.COMBINED]: 10
  };

  // Efficiency factors by room size (smaller rooms = more edges = slower)
  const efficiencyFactors: Record<FloorCodeCategory, number> = {
    [FloorCodeCategory.SMALL_ROOM]: 0.7, // 30% slower for small rooms
    [FloorCodeCategory.STANDARD_ROOM]: 1.0,
    [FloorCodeCategory.LARGE_ROOM]: 1.2 // 20% faster for large rooms
  };

  return baseRates[templateType] * efficiencyFactors[category];
}

function generateFloorCode(floorType: string, index: number): string {
  const prefix = floorType.substring(0, 3).toUpperCase();
  return `${prefix}${String(index + 1).padStart(3, '0')}`;
}

async function populateComponentsFromTemplate(
  floorCodeId: string,
  templateType: FloorTemplateType,
  projectId: string,
  totalSquareMeters: number
) {
  const template = await prisma.floorTemplate.findFirst({
    where: { type: templateType, isActive: true },
    include: {
      components: {
        include: { defaultProduct: true },
        orderBy: { stackOrder: 'asc' }
      }
    }
  });

  if (!template || !template.components.length) return;

  const componentData = await Promise.all(
    template.components.map(async (tc) => {
      // Three-tier pricing: Product default -> Project override -> Floor code uses
      let unitPrice = tc.defaultProduct?.defaultPrice || 0;
      
      if (tc.defaultProductId) {
        const projectPrice = await prisma.projectProductPrice.findFirst({
          where: {
            projectId,
            productId: tc.defaultProductId,
            effectiveTo: null
          }
        });
        
        if (projectPrice) {
          unitPrice = projectPrice.overridePrice;
        }
      }

      const quantity = calculateComponentQuantity(
        tc.type,
        totalSquareMeters,
        tc.defaultThickness
      );

      return {
        floorCodeId,
        type: tc.type,
        productId: tc.defaultProductId,
        thickness: tc.defaultThickness,
        quantity,
        unit: getComponentUnit(tc.type),
        unitPrice,
        pricePerSquareMeter: (unitPrice * quantity) / totalSquareMeters,
        totalPrice: unitPrice * quantity,
        stackOrder: tc.stackOrder,
        laborHours: totalSquareMeters / 15 // Will be recalculated properly
      };
    })
  );

  await prisma.floorCodeComponent.createMany({
    data: componentData
  });

  // Calculate pricing after components are added
  await calculateFloorCodePricing(floorCodeId);
}

export default router;