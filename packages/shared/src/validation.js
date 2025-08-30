// Stub validation exports - replace with actual schemas when needed
const z = require('zod');

// Lead schemas
const createLeadSchema = z.object({
  name: z.string(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  zipCode: z.string().optional(),
  source: z.string().optional(),
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST']).optional(),
  description: z.string().optional(),
  projectValue: z.number().optional()
});

const updateLeadSchema = createLeadSchema.partial();

const leadQuerySchema = z.object({
  page: z.string().transform(val => parseInt(val, 10)).optional(),
  limit: z.string().transform(val => parseInt(val, 10)).optional(),
  search: z.string().optional(),
  status: z.string().optional(),
  source: z.string().optional(),
  assignedUserId: z.string().optional()
});

// Sales case schemas  
const createSalesCaseSchema = z.object({
  title: z.string(),
  description: z.string().optional(),
  value: z.number().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']).optional(),
  customerId: z.string().optional()
});

const updateSalesCaseSchema = createSalesCaseSchema.partial();

// Generic schemas
const paginationSchema = z.object({
  page: z.string().transform(val => parseInt(val, 10)).optional(),
  limit: z.string().transform(val => parseInt(val, 10)).optional()
});

// Stub all other schemas with generic objects
const genericSchema = z.object({}).passthrough();

module.exports = {
  createLeadSchema,
  updateLeadSchema,
  leadQuerySchema,
  createSalesCaseSchema,
  updateSalesCaseSchema,
  paginationSchema,
  // Stub exports
  createRoomSchema: genericSchema,
  updateRoomSchema: genericSchema,
  timeEntrySchema: genericSchema,
  timeImportQuerySchema: genericSchema,
  csvUploadSchema: genericSchema,
  csvTimeEntrySchema: genericSchema,
  createEstimateSchema: genericSchema,
  updateEstimateSchema: genericSchema,
  estimateQuerySchema: genericSchema,
  createRoomSpecificationSchema: genericSchema,
  updateRoomSpecificationSchema: genericSchema,
  createPriceBookItemSchema: genericSchema,
  updatePriceBookItemSchema: genericSchema,
  priceBookQuerySchema: genericSchema
};