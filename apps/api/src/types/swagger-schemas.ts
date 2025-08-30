import { z } from 'zod';

/**
 * Swagger component schemas for API documentation
 * This file helps generate consistent and reusable schemas for Swagger/OpenAPI
 */

// Lead schemas matching Prisma model
export const LeadSchema = z.object({
  id: z.string().uuid(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string().email(),
  phone: z.string().optional(),
  company: z.string().optional(),
  source: z.string().optional(),
  status: z.enum([
    'NEW', 
    'CONTACTED', 
    'QUALIFIED', 
    'PROPOSAL', 
    'NEGOTIATION', 
    'CLOSED_WON', 
    'CLOSED_LOST'
  ]),
  createdAt: z.date(),
  updatedAt: z.date().optional(),
  assignedToId: z.string().uuid().optional(),
  assignedTo: z.object({
    id: z.string().uuid(),
    name: z.string(),
    email: z.string().email()
  }).optional()
});

// Lead creation schema
export const CreateLeadSchema = LeadSchema.omit({
  id: true, 
  createdAt: true, 
  updatedAt: true,
  assignedToId: true,
  assignedTo: true
}).extend({
  utmParams: z.object({
    utmSource: z.string().optional(),
    utmMedium: z.string().optional(),
    utmCampaign: z.string().optional(),
    utmTerm: z.string().optional(),
    utmContent: z.string().optional()
  }).optional()
});

// Lead update schema
export const UpdateLeadSchema = CreateLeadSchema.partial();

// Generic error response
export const ErrorResponseSchema = z.object({
  error: z.string(),
  message: z.string(),
  status: z.number()
});

// Pagination response
export const PaginatedResponseSchema = z.object({
  items: z.array(LeadSchema),
  total: z.number(),
  page: z.number(),
  limit: z.number()
});

// Export types for TypeScript
export type Lead = z.infer<typeof LeadSchema>;
export type CreateLead = z.infer<typeof CreateLeadSchema>;
export type UpdateLead = z.infer<typeof UpdateLeadSchema>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
export type PaginatedResponse = z.infer<typeof PaginatedResponseSchema>;