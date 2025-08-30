// Shared Zod validation schemas for OL Gulve Project Manager
// These schemas provide runtime validation and type inference

import { z } from 'zod';
// Import from Prisma client for consistent types
import {
  UserRole,
  ProjectStatus,
  DocumentStatus,
  LeadStatus,
  SalesCaseStage,
  EstimateStatus
} from '@prisma/client';

// Common validation patterns
const emailSchema = z.string().email('Invalid email address');
const phoneSchema = z.string().regex(/^[\d\s\-\+\(\)]+$/, 'Invalid phone number').optional();
const dateSchema = z.string().datetime({ offset: true }).or(z.date());
const cuidSchema = z.string().cuid();
const positiveNumberSchema = z.number().positive();
const percentageSchema = z.number().min(0).max(1);

// User and Authentication Schemas
export const createUserSchema = z.object({
  email: emailSchema,
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().optional(),
  role: z.nativeEnum(UserRole).default(UserRole.USER)
});

export const updateUserSchema = z.object({
  email: emailSchema.optional(),
  name: z.string().optional(),
  role: z.nativeEnum(UserRole).optional()
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required')
});

export const registerSchema = z.object({
  email: emailSchema,
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  name: z.string().optional()
});

// Project Schemas
export const createProjectSchema = z.object({
  name: z.string().min(1, 'Project name is required'),
  description: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  projectType: z.string().optional(),
  salesCaseId: cuidSchema.optional(),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional()
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  projectType: z.string().optional(),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional()
});

// Lead Schemas
export const createLeadSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: emailSchema,
  phone: phoneSchema,
  company: z.string().optional(),
  status: z.nativeEnum(LeadStatus).default(LeadStatus.NEW).optional(),
  notes: z.string().optional(),
  source: z.string().optional(),
  assignedToId: cuidSchema.optional()
});

export const updateLeadSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: emailSchema.optional(),
  phone: phoneSchema,
  company: z.string().optional(),
  status: z.nativeEnum(LeadStatus).optional(),
  notes: z.string().optional(),
  source: z.string().optional(),
  assignedToId: cuidSchema.optional(),
  statusChangeReason: z.string().optional()
});

// Status transition schema
export const statusTransitionSchema = z.object({
  toStatus: z.nativeEnum(LeadStatus),
  reason: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

// Alias for backward compatibility and frontend usage
export const leadSchema = createLeadSchema;

// Lead query parameters schema
export const leadQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(10),
  status: z.nativeEnum(LeadStatus).optional(),
  assignedToId: cuidSchema.optional(),
  search: z.string().optional()
});

// Sales Case Schemas
export const createSalesCaseSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional(),
  leadId: cuidSchema.optional(),
  expectedRevenue: positiveNumberSchema.optional(),
  closeDate: dateSchema.optional()
});

export const updateSalesCaseSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  stage: z.nativeEnum(SalesCaseStage).optional(),
  probability: percentageSchema.optional(),
  expectedRevenue: positiveNumberSchema.optional(),
  actualRevenue: positiveNumberSchema.optional(),
  closeDate: dateSchema.optional(),
  wonDate: dateSchema.optional(),
  lostReason: z.string().optional()
});

// Estimate Schemas
export const createEstimateItemSchema = z.object({
  description: z.string().min(1, 'Description is required'),
  quantity: positiveNumberSchema,
  unitPrice: positiveNumberSchema,
  discount: z.number().min(0).max(1).default(0),
  pricebookItemId: cuidSchema.optional()
});

export const estimateQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(100).default(20),
  projectId: cuidSchema.optional(),
  status: z.nativeEnum(EstimateStatus).optional(),
  search: z.string().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc')
});

export const createEstimateSchema = z.object({
  projectId: cuidSchema,
  salesCaseId: cuidSchema.optional(),
  items: z.array(createEstimateItemSchema).min(1, 'At least one item is required'),
  discount: z.number().min(0).max(1).default(0),
  validUntil: dateSchema.optional(),
  notes: z.string().optional()
});

export const updateEstimateSchema = z.object({
  status: z.nativeEnum(EstimateStatus).optional(),
  discount: z.number().min(0).max(1).optional(),
  validUntil: dateSchema.optional(),
  notes: z.string().optional()
});

// Room Schemas
export const createRoomSchema = z.object({
  name: z.string().min(1, 'Room name is required'),
  roomType: z.string().min(1, 'Room type is required'),
  area: positiveNumberSchema.optional(),
  perimeter: positiveNumberSchema.optional(),
  height: positiveNumberSchema.optional(),
  metadata: z.object({
    polygon: z.array(z.object({
      x: z.number(),
      y: z.number()
    })).optional(),
    confidence: z.number().optional(),
    page: z.number().optional(),
    bbox: z.object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number()
    }).optional(),
    objects: z.array(z.any()).optional(),
    objectCounts: z.record(z.string(), z.number()).optional()
  }).optional(),
  projectId: cuidSchema
});

export const updateRoomSchema = z.object({
  name: z.string().min(1).optional(),
  roomType: z.string().min(1).optional(),
  area: positiveNumberSchema.optional(),
  perimeter: positiveNumberSchema.optional(),
  height: positiveNumberSchema.optional(),
  metadata: z.object({
    polygon: z.array(z.object({
      x: z.number(),
      y: z.number()
    })).optional(),
    confidence: z.number().optional(),
    page: z.number().optional(),
    bbox: z.object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number()
    }).optional(),
    objects: z.array(z.any()).optional(),
    objectCounts: z.record(z.string(), z.number()).optional()
  }).optional()
});

// Calculation and Integration Schemas
export const calculateRoomRequirementsSchema = z.object({
  roomId: cuidSchema.optional(),
  projectId: cuidSchema.optional(),
  includeLineItems: z.boolean().default(true),
  recalculate: z.boolean().default(false)
}).refine(data => data.roomId || data.projectId, {
  message: 'Either roomId or projectId must be provided'
});

export const estimateLineItemSchema = z.object({
  description: z.string().min(1, 'Description is required'),
  quantity: positiveNumberSchema,
  unitPrice: positiveNumberSchema,
  totalPrice: positiveNumberSchema,
  discount: z.number().min(0).max(1).default(0),
  category: z.string().min(1, 'Category is required'),
  sourceType: z.enum(['manual', 'room_spec', 'ai_generated']),
  roomSpecificationId: cuidSchema.optional(),
  pricebookItemId: cuidSchema.optional()
});

// Room Specification Schemas
export const createRoomSpecificationSchema = z.object({
  roomId: cuidSchema,
  specType: z.string().min(1, 'Specification type is required'),
  material: z.string().min(1, 'Material is required'),
  quantity: positiveNumberSchema,
  unitOfMeasure: z.string().min(1, 'Unit of measure is required'),
  unitPrice: positiveNumberSchema.optional(),
  totalPrice: positiveNumberSchema.optional(),
  wasteFactor: z.number().min(0).max(1).default(0.05),
  coverage: positiveNumberSchema.optional(),
  calculatedArea: positiveNumberSchema.optional(),
  actualArea: positiveNumberSchema.optional(),
  perimeter: positiveNumberSchema.optional(),
  aiGenerated: z.boolean().default(false),
  confidence: z.number().min(0).max(1).optional(),
  notes: z.string().optional(),
  pricebookItemId: cuidSchema.optional()
});

export const updateRoomSpecificationSchema = z.object({
  specType: z.string().min(1).optional(),
  material: z.string().min(1).optional(),
  quantity: positiveNumberSchema.optional(),
  unitOfMeasure: z.string().min(1).optional(),
  unitPrice: positiveNumberSchema.optional(),
  totalPrice: positiveNumberSchema.optional(),
  wasteFactor: z.number().min(0).max(1).optional(),
  coverage: positiveNumberSchema.optional(),
  calculatedArea: positiveNumberSchema.optional(),
  actualArea: positiveNumberSchema.optional(),
  perimeter: positiveNumberSchema.optional(),
  aiGenerated: z.boolean().optional(),
  confidence: z.number().min(0).max(1).optional(),
  notes: z.string().optional(),
  pricebookItemId: cuidSchema.optional()
});

// Pricebook Schemas
export const createPricebookItemSchema = z.object({
  sku: z.string().min(1, 'SKU is required'),
  name: z.string().min(1, 'Name is required'),
  description: z.string().optional(),
  category: z.string().min(1, 'Category is required'),
  unitOfMeasure: z.string().min(1, 'Unit of measure is required'),
  basePrice: positiveNumberSchema,
  metadata: z.record(z.string(), z.any()).optional()
});

export const pricebookQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(100).default(20),
  category: z.string().optional(),
  search: z.string().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc')
});

export const updatePricebookItemSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  category: z.string().min(1).optional(),
  unitOfMeasure: z.string().min(1).optional(),
  basePrice: positiveNumberSchema.optional(),
  isActive: z.boolean().optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

// Document Schemas
export const createDocumentSchema = z.object({
  filename: z.string().min(1, 'Filename is required'),
  originalName: z.string().min(1, 'Original name is required'),
  mimeType: z.string().min(1, 'MIME type is required'),
  fileSize: z.number().positive('File size must be positive'),
  uploadPath: z.string().min(1, 'Upload path is required'),
  projectId: cuidSchema.optional(),
  estimateId: cuidSchema.optional(),
  metadata: z.record(z.string(), z.any()).optional()
}).refine(data => data.projectId || data.estimateId, {
  message: 'Document must be associated with either a project or an estimate'
});

export const updateDocumentSchema = z.object({
  status: z.nativeEnum(DocumentStatus).optional(),
  metadata: z.record(z.string(), z.any()).optional()
});

// File Upload Validation
export const fileUploadSchema = z.object({
  file: z.object({
    originalname: z.string(),
    mimetype: z.string(),
    size: z.number().max(100 * 1024 * 1024, 'File size must be less than 100MB'),
    buffer: z.any()
  }),
  projectId: cuidSchema.optional(),
  estimateId: cuidSchema.optional()
}).refine(data => data.projectId || data.estimateId, {
  message: 'File upload must be associated with either a project or an estimate'
});

// Pagination Schemas
export const paginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(100).default(20),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  search: z.string().optional()
});

// Query Parameter Schemas
export const idParamSchema = z.object({
  id: cuidSchema
});

export const searchQuerySchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional()
});

// Utility functions for validation
export function validateRequest<T>(schema: z.ZodSchema<T>, data: unknown): T {
  return schema.parse(data);
}

export function validateRequestSafe<T>(schema: z.ZodSchema<T>, data: unknown): 
  { success: true; data: T } | { success: false; error: z.ZodError } {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}

// Export type inference helpers
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type LeadQueryInput = z.infer<typeof leadQuerySchema>;

export type CreateSalesCaseInput = z.infer<typeof createSalesCaseSchema>;
export type UpdateSalesCaseInput = z.infer<typeof updateSalesCaseSchema>;

export type CreateEstimateInput = z.infer<typeof createEstimateSchema>;
export type UpdateEstimateInput = z.infer<typeof updateEstimateSchema>;

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;

export type CreateRoomSpecificationInput = z.infer<typeof createRoomSpecificationSchema>;
export type UpdateRoomSpecificationInput = z.infer<typeof updateRoomSpecificationSchema>;

export type CreatePricebookItemInput = z.infer<typeof createPricebookItemSchema>;
export type UpdatePricebookItemInput = z.infer<typeof updatePricebookItemSchema>;
export type PricebookQueryInput = z.infer<typeof pricebookQuerySchema>;

export type EstimateQueryInput = z.infer<typeof estimateQuerySchema>;

export type PaginationInput = z.infer<typeof paginationSchema>;

// Time Entry and Import Schemas
export const timeEntrySchema = z.object({
  date: z.string().datetime({ offset: true }).or(z.date()),
  startTime: z.string().datetime({ offset: true }).or(z.date()),
  endTime: z.string().datetime({ offset: true }).or(z.date()),
  description: z.string().optional(),
  hourlyRate: z.number().positive().optional(),
  userEmail: z.string().email(),
  projectId: cuidSchema
}).refine(data => {
  const start = new Date(data.startTime);
  const end = new Date(data.endTime);
  return end > start;
}, {
  message: 'End time must be after start time',
  path: ['endTime']
});

// CSV Time Import Row Schema
export const csvTimeEntrySchema = z.object({
  date: z.string().min(1, 'Date is required'),
  startTime: z.string().min(1, 'Start time is required'),
  endTime: z.string().min(1, 'End time is required'),
  userEmail: z.string().email('Valid email is required'),
  projectId: z.string().min(1, 'Project ID is required'),
  description: z.string().optional(),
  hourlyRate: z.string().optional()
});

// Time Import Query Schema
export const timeImportQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(100).default(20),
  status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'PARTIAL']).optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc')
});

// CSV Upload Schema
export const csvUploadSchema = z.object({
  file: z.object({
    originalname: z.string(),
    mimetype: z.literal('text/csv'),
    size: z.number().max(10 * 1024 * 1024, 'File size must be less than 10MB'),
    buffer: z.any()
  })
});

export type TimeEntryInput = z.infer<typeof timeEntrySchema>;
export type CsvTimeEntryInput = z.infer<typeof csvTimeEntrySchema>;
export type TimeImportQueryInput = z.infer<typeof timeImportQuerySchema>;
export type CsvUploadInput = z.infer<typeof csvUploadSchema>;
export type CalculateRoomRequirementsInput = z.infer<typeof calculateRoomRequirementsSchema>;
export type EstimateLineItemInput = z.infer<typeof estimateLineItemSchema>;