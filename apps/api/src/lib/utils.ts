/**
 * Utility functions for the API
 */

import { prisma } from './prisma';

/**
 * Generate unique change order number in format: CO-YYYYMM-NNN
 * Where:
 * - CO = Change Order prefix
 * - YYYY = Current year
 * - MM = Current month
 * - NNN = Sequential number (zero-padded to 3 digits)
 */
export async function generateChangeOrderNumber(): Promise<string> {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `CO-${year}${month}`;

  // Find the highest sequence number for this month
  const latestChangeOrder = await prisma.changeOrder.findFirst({
    where: {
      changeOrderNumber: {
        startsWith: prefix
      }
    },
    orderBy: {
      changeOrderNumber: 'desc'
    }
  });

  let sequence = 1;
  if (latestChangeOrder) {
    // Extract sequence number from the change order number
    const parts = latestChangeOrder.changeOrderNumber.split('-');
    if (parts.length === 3) {
      const lastSequence = parseInt(parts[2], 10);
      if (!isNaN(lastSequence)) {
        sequence = lastSequence + 1;
      }
    }
  }

  const sequenceStr = String(sequence).padStart(3, '0');
  return `${prefix}-${sequenceStr}`;
}

/**
 * Generate unique quote number in format: Q-YYMMDD-NNN
 * This is a copy of the existing quote number generation logic
 */
export async function generateQuoteNumber(projectId: string): Promise<string> {
  const now = new Date();
  const dateStr = now.getFullYear().toString().slice(-2) + 
                  String(now.getMonth() + 1).padStart(2, '0') + 
                  String(now.getDate()).padStart(2, '0');
  
  // Find the highest sequence number for today
  const prefix = `Q-${dateStr}`;
  const latestQuote = await prisma.quote.findFirst({
    where: {
      quoteNumber: {
        startsWith: prefix
      }
    },
    orderBy: {
      quoteNumber: 'desc'
    }
  });

  let sequence = 1;
  if (latestQuote) {
    const parts = latestQuote.quoteNumber.split('-');
    if (parts.length === 3) {
      const lastSequence = parseInt(parts[2], 10);
      if (!isNaN(lastSequence)) {
        sequence = lastSequence + 1;
      }
    }
  }

  const sequenceStr = String(sequence).padStart(3, '0');
  return `${prefix}-${sequenceStr}`;
}

/**
 * Generate unique estimate number in format: E-YYMMDD-NNN
 * Similar to quote number generation
 */
export async function generateEstimateNumber(): Promise<string> {
  const now = new Date();
  const dateStr = now.getFullYear().toString().slice(-2) + 
                  String(now.getMonth() + 1).padStart(2, '0') + 
                  String(now.getDate()).padStart(2, '0');
  
  const prefix = `E-${dateStr}`;
  const latestEstimate = await prisma.estimate.findFirst({
    where: {
      estimateNumber: {
        startsWith: prefix
      }
    },
    orderBy: {
      estimateNumber: 'desc'
    }
  });

  let sequence = 1;
  if (latestEstimate) {
    const parts = latestEstimate.estimateNumber.split('-');
    if (parts.length === 3) {
      const lastSequence = parseInt(parts[2], 10);
      if (!isNaN(lastSequence)) {
        sequence = lastSequence + 1;
      }
    }
  }

  const sequenceStr = String(sequence).padStart(3, '0');
  return `${prefix}-${sequenceStr}`;
}

/**
 * Format currency amount in Danish format (DKK)
 */
export function formatCurrency(amount: number | string): string {
  const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
  return new Intl.NumberFormat('da-DK', {
    style: 'currency',
    currency: 'DKK'
  }).format(numAmount);
}

/**
 * Calculate VAT amount (25% in Denmark)
 */
export function calculateVAT(amount: number): number {
  return amount * 0.25;
}

/**
 * Generate a random string for temporary files, tokens, etc.
 */
export function generateRandomString(length: number = 8): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Validate Danish postal code (4 digits)
 */
export function isValidDanishPostalCode(postalCode: string): boolean {
  return /^\d{4}$/.test(postalCode);
}

/**
 * Validate Danish phone number
 */
export function isValidDanishPhoneNumber(phone: string): boolean {
  // Remove spaces and hyphens
  const cleaned = phone.replace(/[\s-]/g, '');
  // Danish phone numbers: +45 followed by 8 digits, or just 8 digits
  return /^(\+45)?\d{8}$/.test(cleaned);
}

/**
 * Validate Danish CVR number (8 digits)
 */
export function isValidDanishCVR(cvr: string): boolean {
  return /^\d{8}$/.test(cvr);
}