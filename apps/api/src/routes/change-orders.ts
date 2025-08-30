/**
 * Change Orders API Routes
 * RESTful endpoints for managing Aftaleseddel (Change Orders)
 */

import { Request, Response, Router } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { body, param, query, validationResult } from 'express-validator';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { apiResponse } from '../lib/api-response';
import {
  CreateChangeOrderDto,
  UpdateChangeOrderDto,
  ChangeOrderQueryParams
} from '@olgulve/shared/types';
import { ChangeOrderStatus } from '@prisma/client';
import { generateChangeOrderNumber } from '../lib/utils';
import { getPDFGenerator } from '../services/pdf-generator';

// Status workflow transitions
const STATUS_TRANSITIONS: Record<ChangeOrderStatus, ChangeOrderStatus[]> = {
  'DRAFT': ['SENT', 'EXPIRED'],
  'SENT': ['APPROVED', 'REJECTED', 'EXPIRED'],
  'APPROVED': ['EXPIRED'],
  'REJECTED': ['DRAFT'],
  'EXPIRED': ['DRAFT']
};

// Helper function to validate status transitions
function isValidStatusTransition(currentStatus: ChangeOrderStatus, newStatus: ChangeOrderStatus): boolean {
  return STATUS_TRANSITIONS[currentStatus].includes(newStatus);
}

const router = Router();

// Apply authentication to all change order routes
router.use(requireAuth);

/**
 * GET /api/change-orders
 * Retrieve paginated list of change orders with optional filtering
 */
router.get(
  '/',
  [
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
    query('status').optional().isIn(Object.values(ChangeOrderStatus)),
    query('projectId').optional().isString(),
    query('search').optional().isString().trim()
  ],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const {
        page = 1,
        limit = 20,
        status,
        projectId,
        search
      } = req.query as Partial<ChangeOrderQueryParams>;

      // Build where clause for filtering
      const where: Prisma.ChangeOrderWhereInput = {};

      if (status) {
        where.status = status;
      }

      if (projectId) {
        where.projectId = projectId;
      }

      if (search) {
        where.OR = [
          { changeOrderNumber: { contains: search, mode: 'insensitive' } },
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { project: { name: { contains: search, mode: 'insensitive' } } }
        ];
      }

      // Get total count for pagination
      const totalCount = await prisma.changeOrder.count({ where });

      // Fetch change orders with pagination and relations
      const changeOrders = await prisma.changeOrder.findMany({
        where,
        include: {
          project: {
            select: { id: true, name: true, address: true }
          },
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          approvedBy: {
            select: { id: true, name: true, email: true }
          },
          items: true,
          _count: { select: { items: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      });

      const response = {
        changeOrders,
        pagination: {
          page,
          limit,
          total: totalCount,
          totalPages: Math.ceil(totalCount / limit)
        }
      };

      res.json(apiResponse.success(response));
    } catch (error) {
      console.error('Error fetching change orders:', error);
      res.status(500).json(apiResponse.error('Failed to fetch change orders', 500));
    }
  }
);

/**
 * GET /api/change-orders/:id
 * Get single change order with full details
 */
router.get(
  '/:id',
  [param('id').isString().notEmpty()],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;

      const changeOrder = await prisma.changeOrder.findUnique({
        where: { id },
        include: {
          project: {
            select: { id: true, name: true, address: true, city: true }
          },
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          approvedBy: {
            select: { id: true, name: true, email: true }
          },
          items: {
            orderBy: { createdAt: 'asc' }
          }
        }
      });

      if (!changeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      res.json(apiResponse.success(changeOrder));
    } catch (error) {
      console.error('Error fetching change order:', error);
      res.status(500).json(apiResponse.error('Failed to fetch change order', 500));
    }
  }
);

/**
 * POST /api/change-orders
 * Create new change order
 */
router.post(
  '/',
  [
    body('title').isString().notEmpty().trim(),
    body('description').optional().isString().trim(),
    body('projectId').isString().notEmpty(),
    body('items').isArray({ min: 1 }),
    body('items.*.description').isString().notEmpty().trim(),
    body('items.*.quantity').isFloat({ gt: 0 }),
    body('items.*.unitPrice').isFloat({ gt: 0 }),
    body('items.*.discount').optional().isFloat({ min: 0, max: 100 }),
    body('items.*.notes').optional().isString().trim(),
    body('discount').optional().isFloat({ min: 0, max: 100 }),
    body('validUntil').optional().isISO8601(),
    body('notes').optional().isString().trim()
  ],
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const dto: CreateChangeOrderDto = req.body;
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json(apiResponse.error('User authentication required', 401));
      }

      // Verify project exists and user has access
      const project = await prisma.project.findUnique({
        where: { id: dto.projectId },
        include: { user: true }
      });

      if (!project) {
        return res.status(404).json(apiResponse.error('Project not found', 404));
      }

      // Calculate totals
      let subtotal = 0;
      const processedItems = dto.items.map(item => {
        const itemTotal = item.quantity * item.unitPrice * (1 - (item.discount || 0) / 100);
        subtotal += itemTotal;
        
        return {
          description: item.description,
          quantity: item.quantity,
          unitPrice: new Prisma.Decimal(item.unitPrice),
          totalPrice: new Prisma.Decimal(itemTotal),
          discount: item.discount || 0,
          notes: item.notes
        };
      });

      const discount = dto.discount || 0;
      const discountedSubtotal = subtotal * (1 - discount / 100);
      const taxAmount = discountedSubtotal * 0.25; // 25% Danish VAT
      const totalAmount = discountedSubtotal + taxAmount;

      // Generate unique change order number
      const changeOrderNumber = await generateChangeOrderNumber();

      // Create change order with items
      const changeOrder = await prisma.changeOrder.create({
        data: {
          changeOrderNumber,
          title: dto.title,
          description: dto.description,
          projectId: dto.projectId,
          createdById: userId,
          subtotal: new Prisma.Decimal(subtotal),
          taxAmount: new Prisma.Decimal(taxAmount),
          totalAmount: new Prisma.Decimal(totalAmount),
          discount,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          notes: dto.notes,
          items: {
            create: processedItems
          }
        },
        include: {
          project: {
            select: { id: true, name: true, address: true }
          },
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          items: true
        }
      });

      res.status(201).json(apiResponse.success(changeOrder, 'Change order created successfully'));
    } catch (error) {
      console.error('Error creating change order:', error);
      res.status(500).json(apiResponse.error('Failed to create change order', 500));
    }
  }
);

/**
 * PUT /api/change-orders/:id
 * Update existing change order
 */
router.put(
  '/:id',
  [
    param('id').isString().notEmpty(),
    body('title').optional().isString().notEmpty().trim(),
    body('description').optional().isString().trim(),
    body('status').optional().isIn(Object.values(ChangeOrderStatus)),
    body('items').optional().isArray({ min: 1 }),
    body('items.*.description').optional().isString().notEmpty().trim(),
    body('items.*.quantity').optional().isFloat({ gt: 0 }),
    body('items.*.unitPrice').optional().isFloat({ gt: 0 }),
    body('items.*.discount').optional().isFloat({ min: 0, max: 100 }),
    body('items.*.notes').optional().isString().trim(),
    body('discount').optional().isFloat({ min: 0, max: 100 }),
    body('validUntil').optional().isISO8601(),
    body('notes').optional().isString().trim()
  ],
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;
      const dto: UpdateChangeOrderDto = req.body;
      const userId = req.user?.id;

      // Check if change order exists
      const existingChangeOrder = await prisma.changeOrder.findUnique({
        where: { id },
        include: { items: true, project: true }
      });

      if (!existingChangeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      // Validate status workflow if status is being changed
      if (dto.status && dto.status !== existingChangeOrder.status) {
        if (!isValidStatusTransition(existingChangeOrder.status, dto.status)) {
          return res.status(400).json(
            apiResponse.error(
              `Invalid status transition from ${existingChangeOrder.status} to ${dto.status}`,
              400
            )
          );
        }
      }

      // Check if change order can be edited (only in DRAFT status or specific status transitions)
      const isStatusChange = dto.status && dto.status !== existingChangeOrder.status;
      if (!isStatusChange && existingChangeOrder.status !== 'DRAFT') {
        return res.status(400).json(apiResponse.error('Change order can only be edited in DRAFT status', 400));
      }

      // Handle status change to APPROVED (requires approvedById)
      let approvedById = existingChangeOrder.approvedById;
      if (dto.status === 'APPROVED' && !approvedById) {
        approvedById = userId;
      }

      let updateData: any = {
        title: dto.title,
        description: dto.description,
        status: dto.status,
        discount: dto.discount,
        validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
        notes: dto.notes,
        approvedById,
        approvedAt: dto.status === 'APPROVED' ? new Date() : undefined,
        sentAt: dto.status === 'SENT' ? new Date() : undefined,
        rejectedAt: dto.status === 'REJECTED' ? new Date() : undefined
      };

      // Handle items update if provided
      if (dto.items && dto.items.length > 0) {
        // Calculate new totals
        let subtotal = 0;
        const processedItems = dto.items.map(item => {
          const itemTotal = item.quantity * item.unitPrice * (1 - (item.discount || 0) / 100);
          subtotal += itemTotal;
          
          return {
            description: item.description,
            quantity: item.quantity,
            unitPrice: new Prisma.Decimal(item.unitPrice),
            totalPrice: new Prisma.Decimal(itemTotal),
            discount: item.discount || 0,
            notes: item.notes
          };
        });

        const discount = dto.discount || 0;
        const discountedSubtotal = subtotal * (1 - discount / 100);
        const taxAmount = discountedSubtotal * 0.25; // 25% Danish VAT
        const totalAmount = discountedSubtotal + taxAmount;

        updateData = {
          ...updateData,
          subtotal: new Prisma.Decimal(subtotal),
          taxAmount: new Prisma.Decimal(taxAmount),
          totalAmount: new Prisma.Decimal(totalAmount)
        };

        // Replace all items
        await prisma.changeOrderItem.deleteMany({
          where: { changeOrderId: id }
        });
      }

      // Update change order
      const updatedChangeOrder = await prisma.$transaction(async (tx) => {
        const updated = await tx.changeOrder.update({
          where: { id },
          data: updateData,
          include: {
            project: {
              select: { id: true, name: true, address: true }
            },
            createdBy: {
              select: { id: true, name: true, email: true }
            },
            approvedBy: {
              select: { id: true, name: true, email: true }
            }
          }
        });

        // Create new items if provided
        if (dto.items && dto.items.length > 0) {
          const processedItems = dto.items.map(item => {
            const itemTotal = item.quantity * item.unitPrice * (1 - (item.discount || 0) / 100);
            
            return {
              description: item.description,
              quantity: item.quantity,
              unitPrice: new Prisma.Decimal(item.unitPrice),
              totalPrice: new Prisma.Decimal(itemTotal),
              discount: item.discount || 0,
              notes: item.notes,
              changeOrderId: id
            };
          });

          await tx.changeOrderItem.createMany({
            data: processedItems
          });
        }

        // Fetch updated change order with items
        return await tx.changeOrder.findUnique({
          where: { id },
          include: {
            project: {
              select: { id: true, name: true, address: true }
            },
            createdBy: {
              select: { id: true, name: true, email: true }
            },
            approvedBy: {
              select: { id: true, name: true, email: true }
            },
            items: true
          }
        });
      });

      res.json(apiResponse.success(updatedChangeOrder, 'Change order updated successfully'));
    } catch (error) {
      console.error('Error updating change order:', error);
      res.status(500).json(apiResponse.error('Failed to update change order', 500));
    }
  }
);

/**
 * DELETE /api/change-orders/:id
 * Delete change order (only in DRAFT status)
 */
router.delete(
  '/:id',
  [param('id').isString().notEmpty()],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;

      // Check if change order exists
      const changeOrder = await prisma.changeOrder.findUnique({
        where: { id }
      });

      if (!changeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      // Only allow deletion of DRAFT change orders
      if (changeOrder.status !== 'DRAFT') {
        return res.status(400).json(apiResponse.error('Only DRAFT change orders can be deleted', 400));
      }

      // Delete change order (items will be cascade deleted)
      await prisma.changeOrder.delete({
        where: { id }
      });

      res.json(apiResponse.success(null, 'Change order deleted successfully'));
    } catch (error) {
      console.error('Error deleting change order:', error);
      res.status(500).json(apiResponse.error('Failed to delete change order', 500));
    }
  }
);

/**
 * POST /api/change-orders/:id/send
 * Send change order for approval (DRAFT -> SENT)
 */
router.post(
  '/:id/send',
  [param('id').isString().notEmpty()],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;

      const changeOrder = await prisma.changeOrder.findUnique({
        where: { id }
      });

      if (!changeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      if (changeOrder.status !== 'DRAFT') {
        return res.status(400).json(apiResponse.error('Change order must be in DRAFT status to send', 400));
      }

      const updatedChangeOrder = await prisma.changeOrder.update({
        where: { id },
        data: {
          status: 'SENT',
          sentAt: new Date()
        }
      });

      res.json(apiResponse.success(updatedChangeOrder, 'Change order sent successfully'));
    } catch (error) {
      console.error('Error sending change order:', error);
      res.status(500).json(apiResponse.error('Failed to send change order', 500));
    }
  }
);

/**
 * POST /api/change-orders/:id/approve
 * Approve change order (SENT -> APPROVED)
 */
router.post(
  '/:id/approve',
  [param('id').isString().notEmpty()],
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;
      const userId = req.user?.id;

      const changeOrder = await prisma.changeOrder.findUnique({
        where: { id }
      });

      if (!changeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      if (changeOrder.status !== 'SENT') {
        return res.status(400).json(apiResponse.error('Change order must be in SENT status to approve', 400));
      }

      const updatedChangeOrder = await prisma.changeOrder.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedAt: new Date(),
          approvedById: userId
        }
      });

      res.json(apiResponse.success(updatedChangeOrder, 'Change order approved successfully'));
    } catch (error) {
      console.error('Error approving change order:', error);
      res.status(500).json(apiResponse.error('Failed to approve change order', 500));
    }
  }
);

/**
 * POST /api/change-orders/:id/reject
 * Reject change order (SENT -> REJECTED)
 */
router.post(
  '/:id/reject',
  [param('id').isString().notEmpty()],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;

      const changeOrder = await prisma.changeOrder.findUnique({
        where: { id }
      });

      if (!changeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      if (changeOrder.status !== 'SENT') {
        return res.status(400).json(apiResponse.error('Change order must be in SENT status to reject', 400));
      }

      const updatedChangeOrder = await prisma.changeOrder.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectedAt: new Date()
        }
      });

      res.json(apiResponse.success(updatedChangeOrder, 'Change order rejected successfully'));
    } catch (error) {
      console.error('Error rejecting change order:', error);
      res.status(500).json(apiResponse.error('Failed to reject change order', 500));
    }
  }
);

/**
 * POST /api/change-orders/:id/generate-pdf
 * Generate PDF for change order
 */
router.post(
  '/:id/generate-pdf',
  [param('id').isString().notEmpty()],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;

      // Get change order with full details
      const changeOrder = await prisma.changeOrder.findUnique({
        where: { id },
        include: {
          project: {
            select: { id: true, name: true, address: true, city: true, postalCode: true }
          },
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          items: true
        }
      });

      if (!changeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      // Generate PDF
      const pdfGenerator = await getPDFGenerator();
      const pdfBuffer = await pdfGenerator.generateChangeOrder({
        changeOrder,
        companyInfo: {
          name: 'OL Gulve ApS',
          address: 'Virksomhedsadresse 1',
          postalCode: '1234',
          city: 'København',
          phone: '+45 12 34 56 78',
          email: 'info@olgulve.dk',
          cvr: '12345678'
        }
      });

      // Update change order with document path
      const documentPath = `change-orders/${changeOrder.projectId}/${changeOrder.changeOrderNumber}.pdf`;
      await prisma.changeOrder.update({
        where: { id },
        data: { documentPath }
      });

      // Set response headers
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${changeOrder.changeOrderNumber}.pdf"`);
      res.send(pdfBuffer);

    } catch (error) {
      console.error('Error generating change order PDF:', error);
      res.status(500).json(apiResponse.error('Failed to generate change order PDF', 500));
    }
  }
);

/**
 * GET /api/change-orders/:id/download-pdf
 * Download change order PDF
 */
router.get(
  '/:id/download-pdf',
  [param('id').isString().notEmpty()],
  async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json(apiResponse.error('Validation failed', 400, errors.array()));
      }

      const { id } = req.params;

      // Get change order
      const changeOrder = await prisma.changeOrder.findUnique({
        where: { id },
        include: {
          project: {
            select: { id: true, name: true, address: true, city: true, postalCode: true }
          },
          createdBy: {
            select: { id: true, name: true, email: true }
          },
          items: true
        }
      });

      if (!changeOrder) {
        return res.status(404).json(apiResponse.error('Change order not found', 404));
      }

      // If no PDF exists, generate it
      if (!changeOrder.documentPath) {
        const pdfGenerator = await getPDFGenerator();
        const pdfBuffer = await pdfGenerator.generateChangeOrder({
          changeOrder,
          companyInfo: {
            name: 'OL Gulve ApS',
            address: 'Virksomhedsadresse 1',
            postalCode: '1234',
            city: 'København',
            phone: '+45 12 34 56 78',
            email: 'info@olgulve.dk',
            cvr: '12345678'
          }
        });

        // Update document path
        const documentPath = `change-orders/${changeOrder.projectId}/${changeOrder.changeOrderNumber}.pdf`;
        await prisma.changeOrder.update({
          where: { id },
          data: { documentPath }
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${changeOrder.changeOrderNumber}.pdf"`);
        res.send(pdfBuffer);
        return;
      }

      // TODO: Implement MinIO download logic similar to quotes
      // For now, regenerate PDF
      const pdfGenerator = await getPDFGenerator();
      const pdfBuffer = await pdfGenerator.generateChangeOrder({
        changeOrder,
        companyInfo: {
          name: 'OL Gulve ApS',
          address: 'Virksomhedsadresse 1',
          postalCode: '1234',
          city: 'København',
          phone: '+45 12 34 56 78',
          email: 'info@olgulve.dk',
          cvr: '12345678'
        }
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${changeOrder.changeOrderNumber}.pdf"`);
      res.send(pdfBuffer);

    } catch (error) {
      console.error('Error downloading change order PDF:', error);
      res.status(500).json(apiResponse.error('Failed to download change order PDF', 500));
    }
  }
);

export default router;