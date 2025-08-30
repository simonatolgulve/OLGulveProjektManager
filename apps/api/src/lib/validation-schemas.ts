import { z } from 'zod';

// Base lead schema without validation
const leadBaseSchema = z.object({
  // Support both formats: single name field OR firstName+lastName
  name: z.string().optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  company: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  zipCode: z.string().optional(),
  source: z.string().optional(),
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST']).optional(),
  notes: z.string().optional(),
  description: z.string().optional(),
  projectValue: z.number().optional()
});

// Lead create schema with validation
export const createLeadSchema = leadBaseSchema.superRefine((data, ctx) => {
  // Either 'name' field OR both 'firstName' and 'lastName' must be provided
  if (!data.name && (!data.firstName || !data.lastName)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['name'],
      message: "Either 'name' or both 'firstName' and 'lastName' must be provided"
    });
  }
});

// Update schema is partial and doesn't require name validation
export const updateLeadSchema = leadBaseSchema.partial();

export const leadQuerySchema = z.object({
  page: z.string().transform(val => parseInt(val, 10)).optional(),
  limit: z.string().transform(val => parseInt(val, 10)).optional(),
  search: z.string().optional(),
  status: z.string().optional(),
  source: z.string().optional(),
  assignedUserId: z.string().optional()
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type LeadQueryInput = z.infer<typeof leadQuerySchema>;

// Sales case schemas  
export const createSalesCaseSchema = z.object({
  title: z.string(),
  description: z.string().optional(),
  value: z.number().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']).optional(),
  customerId: z.string().optional()
});

export const updateSalesCaseSchema = createSalesCaseSchema.partial();

export type CreateSalesCaseInput = z.infer<typeof createSalesCaseSchema>;
export type UpdateSalesCaseInput = z.infer<typeof updateSalesCaseSchema>;

// User schemas
export const createUserSchema = z.object({
  email: z.string().email(),
  name: z.string(),
  password: z.string().min(8),
  role: z.enum(['USER', 'MANAGER', 'ADMIN']).optional()
});

export const updateUserSchema = z.object({
  email: z.string().email().optional(),
  name: z.string().optional(),
  role: z.enum(['USER', 'MANAGER', 'ADMIN']).optional()
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// Project schemas
export const createProjectSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  leadId: z.string().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional()
});

export const updateProjectSchema = createProjectSchema.partial();

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

// Generic pagination schema
export const paginationSchema = z.object({
  page: z.string().transform(val => parseInt(val, 10)).optional(),
  limit: z.string().transform(val => parseInt(val, 10)).optional()
});

export type PaginationInput = z.infer<typeof paginationSchema>;