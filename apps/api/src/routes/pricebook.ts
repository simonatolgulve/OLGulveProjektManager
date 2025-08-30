import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { sendSuccess, sendError, sendValidationError } from '../lib/api-response';
import { asyncHandler, validateRequest, validateQuery } from '../middleware/error-handler';
import { 
  createPricebookItemSchema, 
  updatePricebookItemSchema,
  paginationSchema,
  CreatePricebookItemInput,
  UpdatePricebookItemInput,
  PaginationInput
} from '@olgulve/shared/validation';

const router = Router();

// GET /api/pricebook - Get all active pricebook items with pagination and filtering
router.get('/pricebook', validateQuery(paginationSchema), asyncHandler(async (req: Request, res: Response) => {
  const { page, pageSize, search, sortBy, sortOrder } = req.query as unknown as PaginationInput;
  const skip = (page - 1) * pageSize;

  // Build where clause
  const where: any = {
    isActive: true
  };

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      { category: { contains: search, mode: 'insensitive' } },
      { sku: { contains: search, mode: 'insensitive' } }
    ];
  }

  // Build order by clause
  let orderBy: any;
  if (sortBy) {
    orderBy = { [sortBy]: sortOrder };
  } else {
    orderBy = [
      { category: 'asc' },
      { name: 'asc' }
    ];
  }

  // Get items with pagination
  const [items, total] = await Promise.all([
    prisma.pricebookItem.findMany({
      where,
      skip,
      take: pageSize,
      orderBy,
      select: {
        id: true,
        sku: true,
        name: true,
        description: true,
        category: true,
        unitOfMeasure: true,
        basePrice: true,
        metadata: true,
        createdAt: true,
        updatedAt: true
      }
    }),
    prisma.pricebookItem.count({ where })
  ]);

  res.status(200).json({
    items,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize)
  });
}));

// GET /api/pricebook/categories - Get all categories
router.get('/pricebook/categories', asyncHandler(async (req: Request, res: Response) => {
  const categories = await prisma.pricebookItem.findMany({
    where: { isActive: true },
    select: { category: true },
    distinct: ['category'],
    orderBy: { category: 'asc' }
  });

  const categoryList = categories.map(item => item.category);
  res.status(200).json({ categories: categoryList });
}));

// GET /api/pricebook/category/:category - Get items by category
router.get('/pricebook/category/:category', asyncHandler(async (req: Request, res: Response) => {
  const { category } = req.params;

  const items = await prisma.pricebookItem.findMany({
    where: {
      category: {
        equals: category,
        mode: 'insensitive'
      },
      isActive: true
    },
    orderBy: {
      name: 'asc'
    },
    select: {
      id: true,
      sku: true,
      name: true,
      description: true,
      category: true,
      unitOfMeasure: true,
      basePrice: true,
      metadata: true
    }
  });

  res.status(200).json({ items });
}));

// GET /api/pricebook/:id - Get specific pricebook item
router.get('/pricebook/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const item = await prisma.pricebookItem.findUnique({
    where: { id },
    include: {
      estimateItems: {
        include: {
          estimate: {
            include: {
              project: {
                select: {
                  id: true,
                  name: true
                }
              }
            }
          }
        }
      }
    }
  });

  if (!item) {
    sendError(res, 'Not Found', 'Pricebook item not found', 404);
    return;
  }

  res.status(200).json(item);
}));

// POST /api/pricebook - Create new pricebook item
router.post('/pricebook', validateRequest(createPricebookItemSchema), asyncHandler(async (req: Request, res: Response) => {
  const validatedData = req.body as CreatePricebookItemInput;

  // Check for duplicate SKU
  const existingItem = await prisma.pricebookItem.findUnique({
    where: { sku: validatedData.sku }
  });

  if (existingItem) {
    sendError(res, 'Validation Error', 'SKU already exists', 400);
    return;
  }

  const item = await prisma.pricebookItem.create({
    data: validatedData
  });

  res.status(201).json(item);
}));

// PUT /api/pricebook/:id - Update pricebook item
router.put('/pricebook/:id', validateRequest(updatePricebookItemSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const validatedData = req.body as UpdatePricebookItemInput;

  // Check if item exists
  const existingItem = await prisma.pricebookItem.findUnique({
    where: { id }
  });

  if (!existingItem) {
    sendError(res, 'Not Found', 'Pricebook item not found', 404);
    return;
  }

  const item = await prisma.pricebookItem.update({
    where: { id },
    data: {
      ...validatedData,
      updatedAt: new Date()
    }
  });

  res.status(200).json(item);
}));

// DELETE /api/pricebook/:id - Soft delete pricebook item (set isActive to false)
router.delete('/pricebook/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Check if item exists
  const existingItem = await prisma.pricebookItem.findUnique({
    where: { id }
  });

  if (!existingItem) {
    sendError(res, 'Not Found', 'Pricebook item not found', 404);
    return;
  }

  // Soft delete by setting isActive to false
  await prisma.pricebookItem.update({
    where: { id },
    data: {
      isActive: false,
      updatedAt: new Date()
    }
  });

  res.status(204).send();
}));

export default router;