import { z } from 'zod';

// Common date validation schema using coerce for consistency
// This ensures dates can be passed as strings, Date objects, or timestamps
export const dateSchema = z.coerce.date();

// Optional date schema
export const optionalDateSchema = z.coerce.date().optional().nullable();

// Date range validation
export const dateRangeSchema = z.object({
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
}).refine(
  (data) => data.startDate <= data.endDate,
  {
    message: "End date must be after or equal to start date",
    path: ["endDate"],
  }
);

// Common ID validation (CUID format)
export const idSchema = z.string().cuid();

// Pagination schema
export const paginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(10),
});

// Sort schema
export const sortSchema = z.object({
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

// Combined query params schema
export const queryParamsSchema = paginationSchema.merge(sortSchema);

// Money/currency validation (as Decimal string)
export const moneySchema = z.string().regex(/^\d+(\.\d{0,2})?$/, 'Invalid currency format');

// Percentage validation (0-1 for database, but accepts 0-100 for input)
export const percentageSchema = z.number().min(0).max(100).transform(val => val / 100);

// Export types
export type DateRange = z.infer<typeof dateRangeSchema>;
export type QueryParams = z.infer<typeof queryParamsSchema>;
export type Money = z.infer<typeof moneySchema>;