import { PrismaClient } from '@prisma/client';

/**
 * Danish VAT and calculation service
 * Handles all pricing calculations with Danish business rules
 */

interface CalculationOptions {
  includeLabor?: boolean;
  laborRate?: number;
  overheadPercentage?: number;
  profitMarginPercentage?: number;
  discountPercentage?: number;
  vatRate?: number;
}

interface CalculationResult {
  subtotal: number;
  laborCost: number;
  materialCost: number;
  overheadCost: number;
  profitMargin: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
  metadata: {
    calculationMethod: string;
    vatRate: number;
    timestamp: Date;
    [key: string]: any;
  };
}

export class CalculationService {
  private static readonly DEFAULT_VAT_RATE = 0.25; // Danish VAT 25%
  private static readonly DEFAULT_LABOR_RATE = 450; // DKK per hour
  private static readonly DEFAULT_OVERHEAD_PERCENTAGE = 0.15; // 15%
  private static readonly DEFAULT_PROFIT_MARGIN_PERCENTAGE = 0.20; // 20%
  private static readonly LABOR_HOURS_PER_M2 = 0.5; // Standard for flooring in Denmark

  /**
   * Calculate total price for floor code components
   */
  static calculateFloorCodeTotal(
    components: Array<{
      quantity: number;
      unitPrice: number;
      discount: number;
    }>,
    area?: number,
    options: CalculationOptions = {}
  ): CalculationResult {
    const {
      includeLabor = false,
      laborRate = this.DEFAULT_LABOR_RATE,
      overheadPercentage = this.DEFAULT_OVERHEAD_PERCENTAGE,
      profitMarginPercentage = this.DEFAULT_PROFIT_MARGIN_PERCENTAGE,
      discountPercentage = 0,
      vatRate = this.DEFAULT_VAT_RATE
    } = options;

    // Calculate material costs
    let materialCost = 0;
    for (const component of components) {
      const componentTotal = component.quantity * component.unitPrice * (1 - component.discount);
      materialCost += componentTotal;
    }

    // Calculate labor cost if included
    let laborCost = 0;
    if (includeLabor && area && area > 0) {
      const estimatedHours = area * this.LABOR_HOURS_PER_M2;
      laborCost = estimatedHours * laborRate;
    }

    // Calculate overhead based on materials and labor
    const baseCost = materialCost + laborCost;
    const overheadCost = baseCost * overheadPercentage;

    // Calculate profit margin
    const costWithOverhead = baseCost + overheadCost;
    const profitMargin = costWithOverhead * profitMarginPercentage;

    // Calculate subtotal before discount
    const subtotal = materialCost + laborCost + overheadCost + profitMargin;

    // Apply discount
    const discountAmount = subtotal * discountPercentage;
    const taxableAmount = subtotal - discountAmount;

    // Calculate VAT
    const taxAmount = taxableAmount * vatRate;

    // Final total
    const totalAmount = taxableAmount + taxAmount;

    return {
      subtotal,
      laborCost,
      materialCost,
      overheadCost,
      profitMargin,
      discountAmount,
      taxableAmount,
      taxAmount,
      totalAmount,
      metadata: {
        calculationMethod: includeLabor ? 'comprehensive' : 'standard',
        vatRate,
        timestamp: new Date(),
        area,
        laborRate: includeLabor ? laborRate : null,
        overheadPercentage,
        profitMarginPercentage,
        discountPercentage
      }
    };
  }

  /**
   * Calculate price per square meter
   */
  static calculatePricePerM2(totalAmount: number, area: number): number {
    if (area <= 0) return 0;
    return totalAmount / area;
  }

  /**
   * Apply quantity-based discounts (Danish bulk pricing)
   */
  static applyQuantityDiscount(quantity: number, unitPrice: number): {
    discountPercentage: number;
    discountedPrice: number;
  } {
    let discountPercentage = 0;

    // Danish standard quantity discounts
    if (quantity >= 1000) {
      discountPercentage = 0.15; // 15% discount for 1000+ units
    } else if (quantity >= 500) {
      discountPercentage = 0.10; // 10% discount for 500+ units
    } else if (quantity >= 100) {
      discountPercentage = 0.05; // 5% discount for 100+ units
    } else if (quantity >= 50) {
      discountPercentage = 0.02; // 2% discount for 50+ units
    }

    const discountedPrice = unitPrice * (1 - discountPercentage);

    return {
      discountPercentage,
      discountedPrice
    };
  }

  /**
   * Calculate payment terms with Danish standards
   */
  static calculatePaymentTerms(totalAmount: number, paymentTerms: 'NET30' | 'NET14' | '2/10NET30' = 'NET30'): {
    dueDate: Date;
    earlyPaymentDiscount?: number;
    earlyPaymentAmount?: number;
    earlyPaymentDeadline?: Date;
  } {
    const today = new Date();
    let dueDate: Date;
    let earlyPaymentDiscount: number | undefined;
    let earlyPaymentAmount: number | undefined;
    let earlyPaymentDeadline: Date | undefined;

    switch (paymentTerms) {
      case 'NET30':
        dueDate = new Date(today);
        dueDate.setDate(dueDate.getDate() + 30);
        break;
      case 'NET14':
        dueDate = new Date(today);
        dueDate.setDate(dueDate.getDate() + 14);
        break;
      case '2/10NET30':
        // 2% discount if paid within 10 days, otherwise due in 30 days
        dueDate = new Date(today);
        dueDate.setDate(dueDate.getDate() + 30);
        earlyPaymentDeadline = new Date(today);
        earlyPaymentDeadline.setDate(earlyPaymentDeadline.getDate() + 10);
        earlyPaymentDiscount = 0.02;
        earlyPaymentAmount = totalAmount * (1 - earlyPaymentDiscount);
        break;
    }

    return {
      dueDate,
      earlyPaymentDiscount,
      earlyPaymentAmount,
      earlyPaymentDeadline
    };
  }

  /**
   * Calculate installation time estimates
   */
  static estimateInstallationTime(area: number, complexity: 'SIMPLE' | 'MEDIUM' | 'COMPLEX' = 'MEDIUM'): {
    estimatedHours: number;
    estimatedDays: number;
    workersNeeded: number;
  } {
    let hoursPerM2: number;
    let workersNeeded: number;

    switch (complexity) {
      case 'SIMPLE':
        hoursPerM2 = 0.3;
        workersNeeded = 1;
        break;
      case 'MEDIUM':
        hoursPerM2 = 0.5;
        workersNeeded = 2;
        break;
      case 'COMPLEX':
        hoursPerM2 = 0.8;
        workersNeeded = 2;
        break;
    }

    const totalHours = area * hoursPerM2;
    const hoursPerDay = 7.4; // Danish standard work day
    const estimatedDays = Math.ceil(totalHours / (hoursPerDay * workersNeeded));

    return {
      estimatedHours: totalHours,
      estimatedDays,
      workersNeeded
    };
  }

  /**
   * Validate Danish CVR number for business customers
   */
  static validateCVR(cvr: string): boolean {
    const cleaned = cvr.replace(/\D/g, '');
    return /^\d{8}$/.test(cleaned);
  }

  /**
   * Format currency for Danish locale
   */
  static formatCurrency(amount: number): string {
    return new Intl.NumberFormat('da-DK', {
      style: 'decimal',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount) + ' kr';
  }

  /**
   * Calculate margin analysis
   */
  static calculateMarginAnalysis(
    revenue: number,
    materialCost: number,
    laborCost: number,
    overheadCost: number
  ): {
    grossMargin: number;
    grossMarginPercentage: number;
    netMargin: number;
    netMarginPercentage: number;
    contributionMargin: number;
    contributionMarginPercentage: number;
  } {
    const totalCost = materialCost + laborCost + overheadCost;
    const grossMargin = revenue - materialCost;
    const netMargin = revenue - totalCost;
    const contributionMargin = revenue - (materialCost + laborCost);

    return {
      grossMargin,
      grossMarginPercentage: revenue > 0 ? grossMargin / revenue : 0,
      netMargin,
      netMarginPercentage: revenue > 0 ? netMargin / revenue : 0,
      contributionMargin,
      contributionMarginPercentage: revenue > 0 ? contributionMargin / revenue : 0
    };
  }

  /**
   * Batch calculate multiple floor codes
   */
  static async batchCalculate(
    prisma: PrismaClient,
    floorCodeIds: string[],
    options: CalculationOptions = {}
  ): Promise<Map<string, CalculationResult>> {
    const results = new Map<string, CalculationResult>();

    const floorCodes = await prisma.floorCode.findMany({
      where: {
        id: { in: floorCodeIds }
      },
      include: {
        components: true
      }
    });

    for (const floorCode of floorCodes) {
      const components = floorCode.components.map(c => ({
        quantity: c.quantity,
        unitPrice: Number(c.unitPrice),
        discount: c.discount
      }));

      const result = this.calculateFloorCodeTotal(
        components,
        floorCode.area || undefined,
        options
      );

      results.set(floorCode.id, result);
    }

    return results;
  }

  /**
   * Export calculation to Danish invoice format
   */
  static exportToInvoiceFormat(calculation: CalculationResult, customerInfo: {
    name: string;
    cvr?: string;
    address: string;
    city: string;
    postalCode: string;
  }): any {
    return {
      fakturaoplysninger: {
        dato: new Date().toISOString(),
        forfaldsdato: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        valuta: 'DKK'
      },
      kunde: {
        navn: customerInfo.name,
        cvr: customerInfo.cvr,
        adresse: customerInfo.address,
        by: customerInfo.city,
        postnummer: customerInfo.postalCode
      },
      linjer: [
        {
          beskrivelse: 'Materialer',
          beløb: calculation.materialCost
        },
        ...(calculation.laborCost > 0 ? [{
          beskrivelse: 'Arbejdsløn',
          beløb: calculation.laborCost
        }] : []),
        ...(calculation.overheadCost > 0 ? [{
          beskrivelse: 'Overhead',
          beløb: calculation.overheadCost
        }] : []),
        ...(calculation.profitMargin > 0 ? [{
          beskrivelse: 'Avance',
          beløb: calculation.profitMargin
        }] : [])
      ],
      subtotal: calculation.subtotal,
      rabat: calculation.discountAmount,
      momsgrundlag: calculation.taxableAmount,
      moms: calculation.taxAmount,
      total: calculation.totalAmount,
      momssats: `${(calculation.metadata.vatRate * 100).toFixed(0)}%`
    };
  }
}

export default CalculationService;