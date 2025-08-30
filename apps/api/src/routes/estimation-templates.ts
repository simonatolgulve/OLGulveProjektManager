import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest } from '../middleware/error-handler';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { cachingStrategies } from '../middleware/cache-middleware-enhanced';

const router = Router();

// Template validation schemas
const createTemplateSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 200 },
    description: { type: 'string', maxLength: 1000 },
    category: { type: 'string', minLength: 1, maxLength: 100 },
    subCategory: { type: 'string', maxLength: 100 },
    isDefault: { type: 'boolean' },
    metadata: { type: 'object' }
  },
  required: ['name', 'category'],
  additionalProperties: false
};

const createComponentSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 200 },
    category: { type: 'string', minLength: 1, maxLength: 100 },
    displayOrder: { type: 'integer', minimum: 0 },
    isRequired: { type: 'boolean' },
    defaultQuantity: { type: 'number', minimum: 0 },
    quantityFormula: { type: 'string', maxLength: 500 },
    unitOfMeasure: { type: 'string', minLength: 1, maxLength: 20 },
    notes: { type: 'string', maxLength: 1000 },
    metadata: { type: 'object' },
    variants: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 200 },
          sku: { type: 'string', maxLength: 100 },
          description: { type: 'string', maxLength: 1000 },
          unitPrice: { type: 'number', minimum: 0 },
          isDefault: { type: 'boolean' },
          supplier: { type: 'string', maxLength: 200 },
          leadTime: { type: 'integer', minimum: 0 },
          notes: { type: 'string', maxLength: 1000 },
          metadata: { type: 'object' },
          pricebookItemId: { type: 'string' }
        },
        required: ['name', 'unitPrice'],
        additionalProperties: false
      }
    }
  },
  required: ['name', 'category', 'unitOfMeasure'],
  additionalProperties: false
};

// GET /api/estimation-templates - Get all templates
// Cached for 10 minutes as templates rarely change
router.get('/estimation-templates',
  requireAuth,
  cachingStrategies.longCache(['estimation', 'templates']),
  asyncHandler(async (req: Request, res: Response) => {
    const { 
      category, 
      search, 
      isActive = 'true',
      sortBy = 'name', 
      sortOrder = 'asc',
      includeComponents = 'false'
    } = req.query;

    // Build where clause
    const where: any = {};
    
    if (isActive !== 'all') {
      where.isActive = isActive === 'true';
    }

    if (category) {
      where.category = category;
    }

    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: 'insensitive' } },
        { description: { contains: search as string, mode: 'insensitive' } },
        { category: { contains: search as string, mode: 'insensitive' } }
      ];
    }

    // Build order by clause
    const orderBy: any = {};
    orderBy[sortBy as string] = sortOrder;

    const include: any = {
      _count: {
        select: {
          components: true,
          // floorCodes: true
        }
      }
    };

    if (includeComponents === 'true') {
      include.components = {
        include: {
          variants: {
            where: { isActive: true },
            orderBy: { name: 'asc' }
          }
        },
        orderBy: { displayOrder: 'asc' }
      };
    }

    const templates = await prisma.estimationTemplate.findMany({
      where,
      orderBy,
      include
    });

    res.json({ templates });
  }));

// GET /api/estimation-templates/categories - Get all template categories
router.get('/estimation-templates/categories',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const categories = await prisma.estimationTemplate.groupBy({
      by: ['category', 'subCategory'],
      where: { isActive: true },
      _count: {
        category: true
      },
      orderBy: {
        category: 'asc'
      }
    });

    // Group by category
    const grouped = categories.reduce((acc: any, item) => {
      if (!acc[item.category]) {
        acc[item.category] = {
          category: item.category,
          count: 0,
          subCategories: []
        };
      }
      
      acc[item.category].count += 1 // item._count.category;
      
      if (item.subCategory) {
        acc[item.category].subCategories.push({
          subCategory: item.subCategory,
          count: 1 // item._count.category
        });
      }
      
      return acc;
    }, {});

    res.json({ categories: Object.values(grouped) });
  }));

// GET /api/estimation-templates/:id - Get specific template with components
router.get('/estimation-templates/:id',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;

    const template = await prisma.estimationTemplate.findUnique({
      where: { id },
      include: {
        components: {
          include: {
            variants: {
              where: { isActive: true },
              orderBy: { name: 'asc' }
            }
          },
          orderBy: { displayOrder: 'asc' }
        },
        _count: {
          select: {
            // floorCodes: true
          }
        }
      }
    });

    if (!template) {
      return sendError(res, 'Not Found', 'Template not found', 404);
    }

    res.json(template);
  }));

// POST /api/estimation-templates - Create new template
router.post('/estimation-templates',
  requireAuth,
  validateRequest(createTemplateSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = req.body;
    const user = (req as AuthenticatedRequest).user!;

    // If this is set as default, unset other defaults in the same category
    if (data.isDefault) {
      await prisma.estimationTemplate.updateMany({
        where: {
          category: data.category,
          subCategory: data.subCategory || null,
          isDefault: true
        },
        data: { isDefault: false }
      });
    }

    const template = await prisma.estimationTemplate.create({
      data: {
        ...data,
        createdById: user.id
      },
      include: {
        _count: {
          select: {
            components: true
          }
        }
      }
    });

    res.status(201).json(template);
  }));

// PUT /api/estimation-templates/:id - Update template
router.put('/estimation-templates/:id',
  requireAuth,
  validateRequest(createTemplateSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const data = req.body;

    const existingTemplate = await prisma.estimationTemplate.findUnique({
      where: { id }
    });

    if (!existingTemplate) {
      return sendError(res, 'Not Found', 'Template not found', 404);
    }

    // If this is set as default, unset other defaults in the same category
    if (data.isDefault && !existingTemplate.isDefault) {
      await prisma.estimationTemplate.updateMany({
        where: {
          category: data.category,
          subCategory: data.subCategory || null,
          isDefault: true,
          id: { not: id }
        },
        data: { isDefault: false }
      });
    }

    const template = await prisma.estimationTemplate.update({
      where: { id },
      data,
      include: {
        _count: {
          select: {
            components: true
          }
        }
      }
    });

    res.json(template);
  }));

// POST /api/estimation-templates/:id/components - Add component to template
router.post('/estimation-templates/:id/components',
  requireAuth,
  validateRequest(createComponentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const data = req.body;

    // Check if template exists
    const template = await prisma.estimationTemplate.findUnique({
      where: { id }
    });

    if (!template) {
      return sendError(res, 'Not Found', 'Template not found', 404);
    }

    // Create component and variants in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Create the component
      const component = await tx.estimationTemplateComponent.create({
        data: {
          templateId: id,
          name: data.name,
          category: data.category,
          displayOrder: data.displayOrder || 0,
          isRequired: data.isRequired || false,
          defaultQuantity: data.defaultQuantity,
          quantityFormula: data.quantityFormula,
          unitOfMeasure: data.unitOfMeasure,
          notes: data.notes,
          metadata: data.metadata
        }
      });

      // Create variants if provided
      if (data.variants && data.variants.length > 0) {
        // Ensure only one default variant
        const defaultCount = data.variants.filter((v: any) => v.isDefault).length;
        if (defaultCount === 0) {
          data.variants[0].isDefault = true;
        } else if (defaultCount > 1) {
          // Set only the first one as default
          data.variants.forEach((v: any, index: number) => {
            v.isDefault = index === 0;
          });
        }

        for (const variant of data.variants) {
          await tx.estimationComponentVariant.create({
            data: {
              componentId: component.id,
              name: variant.name,
              sku: variant.sku,
              description: variant.description,
              unitPrice: variant.unitPrice,
              isDefault: variant.isDefault || false,
              supplier: variant.supplier,
              leadTime: variant.leadTime,
              notes: variant.notes,
              metadata: variant.metadata,
              pricebookItemId: variant.pricebookItemId
            }
          });
        }
      }

      return component;
    });

    // Return the component with variants
    const componentWithVariants = await prisma.estimationTemplateComponent.findUnique({
      where: { id: result.id },
      include: {
        variants: {
          orderBy: { name: 'asc' }
        }
      }
    });

    res.status(201).json(componentWithVariants);
  }));

// PUT /api/estimation-templates/components/:componentId - Update component
router.put('/estimation-templates/components/:componentId',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { componentId } = req.params;
    const data = req.body;

    const existingComponent = await prisma.estimationTemplateComponent.findUnique({
      where: { id: componentId }
    });

    if (!existingComponent) {
      return sendError(res, 'Not Found', 'Component not found', 404);
    }

    const component = await prisma.estimationTemplateComponent.update({
      where: { id: componentId },
      data: {
        name: data.name,
        category: data.category,
        displayOrder: data.displayOrder,
        isRequired: data.isRequired,
        defaultQuantity: data.defaultQuantity,
        quantityFormula: data.quantityFormula,
        unitOfMeasure: data.unitOfMeasure,
        notes: data.notes,
        metadata: data.metadata
      },
      include: {
        variants: {
          orderBy: { name: 'asc' }
        }
      }
    });

    res.json(component);
  }));

// POST /api/estimation-templates/components/:componentId/variants - Add variant to component
router.post('/estimation-templates/components/:componentId/variants',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { componentId } = req.params;
    const data = req.body;

    const component = await prisma.estimationTemplateComponent.findUnique({
      where: { id: componentId }
    });

    if (!component) {
      return sendError(res, 'Not Found', 'Component not found', 404);
    }

    // If this is set as default, unset other defaults for this component
    if (data.isDefault) {
      await prisma.estimationComponentVariant.updateMany({
        where: {
          componentId,
          isDefault: true
        },
        data: { isDefault: false }
      });
    }

    const variant = await prisma.estimationComponentVariant.create({
      data: {
        componentId,
        name: data.name,
        sku: data.sku,
        description: data.description,
        unitPrice: data.unitPrice,
        isDefault: data.isDefault || false,
        supplier: data.supplier,
        leadTime: data.leadTime,
        notes: data.notes,
        metadata: data.metadata,
        pricebookItemId: data.pricebookItemId
      }
    });

    res.status(201).json(variant);
  }));

// PUT /api/estimation-templates/variants/:variantId - Update variant
router.put('/estimation-templates/variants/:variantId',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { variantId } = req.params;
    const data = req.body;

    const existingVariant = await prisma.estimationComponentVariant.findUnique({
      where: { id: variantId }
    });

    if (!existingVariant) {
      return sendError(res, 'Not Found', 'Variant not found', 404);
    }

    // If this is set as default, unset other defaults for this component
    if (data.isDefault && !existingVariant.isDefault) {
      await prisma.estimationComponentVariant.updateMany({
        where: {
          componentId: existingVariant.componentId,
          isDefault: true,
          id: { not: variantId }
        },
        data: { isDefault: false }
      });
    }

    const variant = await prisma.estimationComponentVariant.update({
      where: { id: variantId },
      data: {
        name: data.name,
        sku: data.sku,
        description: data.description,
        unitPrice: data.unitPrice,
        isDefault: data.isDefault,
        supplier: data.supplier,
        leadTime: data.leadTime,
        notes: data.notes,
        metadata: data.metadata,
        pricebookItemId: data.pricebookItemId
      }
    });

    res.json(variant);
  }));

// DELETE /api/estimation-templates/:id - Delete template
router.delete('/estimation-templates/:id',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;

    const template = await prisma.estimationTemplate.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            // floorCodes: true
          }
        }
      }
    });

    if (!template) {
      return sendError(res, 'Not Found', 'Template not found', 404);
    }

    // Don't allow deletion if template is in use
    if (false) { // template._count.floorCodes > 0
      return sendError(res, 'Validation Error', 'Cannot delete template that is in use by floor codes', 400);
    }

    await prisma.estimationTemplate.delete({
      where: { id }
    });

    res.status(204).send();
  }));

// DELETE /api/estimation-templates/components/:componentId - Delete component
router.delete('/estimation-templates/components/:componentId',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { componentId } = req.params;

    const component = await prisma.estimationTemplateComponent.findUnique({
      where: { id: componentId },
      include: {
        _count: {
          select: {
            // floorCodeComponents: true
          }
        }
      }
    });

    if (!component) {
      return sendError(res, 'Not Found', 'Component not found', 404);
    }

    // Don't allow deletion if component is in use
    if (false) { // component._count.floorCodeComponents > 0
      return sendError(res, 'Validation Error', 'Cannot delete component that is in use', 400);
    }

    await prisma.estimationTemplateComponent.delete({
      where: { id: componentId }
    });

    res.status(204).send();
  }));

// DELETE /api/estimation-templates/variants/:variantId - Delete variant
router.delete('/estimation-templates/variants/:variantId',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { variantId } = req.params;

    const variant = await prisma.estimationComponentVariant.findUnique({
      where: { id: variantId }
    });

    if (!variant) {
      return sendError(res, 'Not Found', 'Variant not found', 404);
    }

    // Don't allow deletion if variant is in use
    if (false) { // variant._count.floorCodeComponents > 0
      return sendError(res, 'Validation Error', 'Cannot delete variant that is in use', 400);
    }

    await prisma.estimationComponentVariant.delete({
      where: { id: variantId }
    });

    res.status(204).send();
  }));

// POST /api/estimation-templates/:id/duplicate - Duplicate template
router.post('/estimation-templates/:id/duplicate',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const { name } = req.body;
    const user = (req as AuthenticatedRequest).user!;

    const originalTemplate = await prisma.estimationTemplate.findUnique({
      where: { id },
      include: {
        components: {
          include: {
            variants: true
          }
        }
      }
    });

    if (!originalTemplate) {
      return sendError(res, 'Not Found', 'Template not found', 404);
    }

    const duplicatedTemplate = await prisma.$transaction(async (tx) => {
      // Create new template
      const newTemplate = await tx.estimationTemplate.create({
        data: {
          name: name || `${originalTemplate.name} (Copy)`,
          description: originalTemplate.description,
          category: originalTemplate.category,
          subCategory: originalTemplate.subCategory,
          isDefault: false, // Copies are never default
          metadata: originalTemplate.metadata,
          createdById: user.id
        }
      });

      // Copy components and variants
      for (const component of originalTemplate.components) {
        const newComponent = await tx.estimationTemplateComponent.create({
          data: {
            templateId: newTemplate.id,
            name: component.name,
            category: component.category,
            displayOrder: component.displayOrder,
            isRequired: component.isRequired,
            defaultQuantity: component.defaultQuantity,
            quantityFormula: component.quantityFormula,
            unitOfMeasure: component.unitOfMeasure,
            notes: component.notes,
            metadata: component.metadata
          }
        });

        // Copy variants
        for (const variant of component.variants) {
          await tx.estimationComponentVariant.create({
            data: {
              componentId: newComponent.id,
              name: variant.name,
              sku: variant.sku,
              description: variant.description,
              unitPrice: variant.unitPrice,
              isDefault: variant.isDefault,
              supplier: variant.supplier,
              leadTime: variant.leadTime,
              notes: variant.notes,
              metadata: variant.metadata,
              pricebookItemId: variant.pricebookItemId
            }
          });
        }
      }

      return newTemplate;
    });

    res.status(201).json(duplicatedTemplate);
  }));

export default router;