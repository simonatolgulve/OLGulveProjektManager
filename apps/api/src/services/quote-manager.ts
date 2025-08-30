import { prisma } from '../lib/prisma';
import { getPDFGenerator, QuoteData } from './pdf-generator';
import { minioClient } from '../lib/minio';

export interface QuoteGenerationOptions {
  clientName: string;
  clientAddress: string;
  clientCity?: string;
  clientPostalCode?: string;
  notes?: string;
  validityDays?: number;
  companyInfo?: CompanyInfo;
}

export interface CompanyInfo {
  name: string;
  address: string;
  phone: string;
  email: string;
  cvr?: string;
}

export class QuoteManager {
  private static readonly DEFAULT_COMPANY_INFO: CompanyInfo = {
    name: 'OL Gulve ApS',
    address: 'Hovedgaden 123, 2100 København Ø',
    phone: '+45 12 34 56 78',
    email: 'info@olgulve.dk',
    cvr: '12345678'
  };

  private static readonly VAT_RATE = 0.25; // Danish VAT rate

  /**
   * Generate a complete quote for a project
   */
  static async generateQuote(
    projectId: string, 
    options: QuoteGenerationOptions
  ): Promise<{ quote: any; pdfBuffer: Buffer }> {
    // Validate project exists and has required data
    const project = await this.validateProjectForQuoting(projectId);
    
    // Calculate quote amounts
    const calculations = await this.calculateQuoteAmounts(project);
    
    // Generate unique quote number
    const quoteNumber = await this.generateQuoteNumber(projectId);
    
    // Prepare quote data for PDF generation
    const quoteData = this.prepareQuoteData(
      project, 
      quoteNumber, 
      calculations, 
      options
    );
    
    // Generate PDF
    const pdfGenerator = await getPDFGenerator();
    const pdfBuffer = await pdfGenerator.generateQuote(quoteData);
    
    // Save quote to database
    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + (options.validityDays || 30));
    
    const quote = await prisma.quote.create({
      data: {
        projectId,
        quoteNumber,
        status: 'DRAFT',
        documentPath: `quotes/${projectId}/${quoteNumber}.pdf`,
        subtotal: calculations.subtotal,
        vatAmount: calculations.vatAmount,
        totalAmount: calculations.totalAmount,
        validUntil,
        notes: options.notes
      }
    });
    
    // Store PDF in MinIO (non-blocking)
    this.storePDFInMinio(quote.documentPath, pdfBuffer)
      .catch(error => console.error('Failed to store PDF in MinIO:', error));
    
    return { quote, pdfBuffer };
  }

  /**
   * Update quote status with business logic validation
   */
  static async updateQuoteStatus(
    quoteId: string, 
    newStatus: string, 
    notes?: string
  ): Promise<any> {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId }
    });

    if (!quote) {
      throw new Error('Quote not found');
    }

    // Validate status transition
    if (!this.isValidStatusTransition(quote.status, newStatus)) {
      throw new Error(`Invalid status transition from ${quote.status} to ${newStatus}`);
    }

    // Check if quote has expired
    if (quote.validUntil && new Date() > quote.validUntil && newStatus === 'ACCEPTED') {
      throw new Error('Cannot accept expired quote');
    }

    // Prepare update data
    const updateData: any = {
      status: newStatus,
      updatedAt: new Date()
    };

    // Set timestamp fields based on status
    switch (newStatus) {
      case 'SENT':
        updateData.sentAt = new Date();
        break;
      case 'ACCEPTED':
        updateData.acceptedAt = new Date();
        // Auto-create sales case or move to next stage
        await this.handleQuoteAcceptance(quote);
        break;
      case 'REJECTED':
        updateData.rejectedAt = new Date();
        break;
    }

    if (notes) {
      updateData.notes = notes;
    }

    return await prisma.quote.update({
      where: { id: quoteId },
      data: updateData
    });
  }

  /**
   * Auto-expire quotes that have passed their validity date
   */
  static async expireOldQuotes(): Promise<number> {
    const result = await prisma.quote.updateMany({
      where: {
        status: { in: ['DRAFT', 'SENT'] },
        validUntil: { lt: new Date() }
      },
      data: {
        status: 'EXPIRED',
        updatedAt: new Date()
      }
    });

    console.log(`Auto-expired ${result.count} quotes`);
    return result.count;
  }

  /**
   * Regenerate PDF for existing quote
   */
  static async regenerateQuotePDF(quoteId: string): Promise<Buffer> {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        project: {
          include: {
            rooms: {
              include: {
                specifications: {
                  include: {
                    pricebookItem: true
                  }
                }
              }
            }
          }
        }
      }
    });

    if (!quote) {
      throw new Error('Quote not found');
    }

    const quoteData = this.prepareQuoteDataFromDatabase(quote);
    const pdfGenerator = await getPDFGenerator();
    const pdfBuffer = await pdfGenerator.generateQuote(quoteData);

    // Update stored PDF (non-blocking)
    this.storePDFInMinio(quote.documentPath, pdfBuffer)
      .catch(error => console.error('Failed to update PDF in MinIO:', error));

    return pdfBuffer;
  }

  /**
   * Get quote statistics for a project
   */
  static async getQuoteStatistics(projectId: string): Promise<any> {
    const quotes = await prisma.quote.findMany({
      where: { projectId },
      select: {
        status: true,
        totalAmount: true,
        createdAt: true,
        sentAt: true,
        acceptedAt: true,
        rejectedAt: true
      }
    });

    const stats = {
      total: quotes.length,
      byStatus: quotes.reduce((acc, quote) => {
        acc[quote.status] = (acc[quote.status] || 0) + 1;
        return acc;
      }, {} as Record<string, number>),
      totalValue: quotes.reduce((sum, quote) => sum + Number(quote.totalAmount), 0),
      averageValue: quotes.length > 0 ? 
        quotes.reduce((sum, quote) => sum + Number(quote.totalAmount), 0) / quotes.length : 0,
      conversionRate: this.calculateConversionRate(quotes)
    };

    return stats;
  }

  // Private helper methods

  private static async validateProjectForQuoting(projectId: string): Promise<any> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        salesCase: {
          include: {
            lead: true
          }
        },
        rooms: {
          include: {
            specifications: {
              include: {
                pricebookItem: true
              }
            }
          }
        }
      }
    });

    if (!project) {
      throw new Error('Project not found');
    }

    if (!project.rooms || project.rooms.length === 0) {
      throw new Error('Project must have rooms before generating quote');
    }

    // Check if rooms have specifications
    const roomsWithSpecs = project.rooms.filter(room => 
      room.specifications && room.specifications.length > 0
    );

    if (roomsWithSpecs.length === 0) {
      throw new Error('At least one room must have material specifications');
    }

    return project;
  }

  private static async calculateQuoteAmounts(project: any): Promise<{
    subtotal: number;
    vatAmount: number;
    totalAmount: number;
    roomBreakdown: Array<{
      roomId: string;
      roomName: string;
      area: number;
      pricePerSqm: number;
      subtotal: number;
    }>;
  }> {
    let subtotal = 0;
    const roomBreakdown: any[] = [];

    for (const room of project.rooms) {
      if (!room.specifications || room.specifications.length === 0) {
        continue;
      }

      const pricePerSqm = room.specifications.reduce((sum: number, spec: any) => 
        sum + Number(spec.pricebookItem?.basePrice || 0), 0
      );

      const roomSubtotal = (room.area || 0) * pricePerSqm;
      subtotal += roomSubtotal;

      roomBreakdown.push({
        roomId: room.id,
        roomName: room.name || `Rum ${room.id.slice(-6)}`,
        area: room.area || 0,
        pricePerSqm,
        subtotal: roomSubtotal
      });
    }

    const vatAmount = subtotal * this.VAT_RATE;
    const totalAmount = subtotal + vatAmount;

    return {
      subtotal: Number(subtotal.toFixed(2)),
      vatAmount: Number(vatAmount.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2)),
      roomBreakdown
    };
  }

  private static async generateQuoteNumber(projectId: string): Promise<string> {
    const quoteCount = await prisma.quote.count({
      where: { projectId }
    });

    // Use the last 6 characters, or the whole string if shorter than 6
    const projectSuffix = projectId.length <= 6 ? projectId : projectId.slice(-6);
    const quoteSequence = String(quoteCount + 1).padStart(3, '0');
    
    return `Q-${projectSuffix}-${quoteSequence}`;
  }

  private static prepareQuoteData(
    project: any,
    quoteNumber: string,
    calculations: any,
    options: QuoteGenerationOptions
  ): QuoteData {
    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + (options.validityDays || 30));

    const quoteRooms = project.rooms
      .filter((room: any) => room.specifications && room.specifications.length > 0)
      .map((room: any) => {
        const materials = room.specifications.map((spec: any) => ({
          name: spec.pricebookItem?.name || spec.material || 'Custom Material',
          unitPrice: Number(spec.pricebookItem?.basePrice || 0),
          category: spec.pricebookItem?.category || spec.specType || 'Other'
        }));

        const roomBreakdown = calculations.roomBreakdown.find((rb: any) => rb.roomId === room.id);

        return {
          id: room.id,
          name: room.name || `Rum ${room.id.slice(-6)}`,
          area: room.area || 0,
          materials,
          pricePerSqm: roomBreakdown?.pricePerSqm || 0,
          subtotal: roomBreakdown?.subtotal || 0
        };
      });

    return {
      quoteNumber,
      clientName: options.clientName,
      clientAddress: options.clientAddress,
      clientCity: options.clientCity,
      clientPostalCode: options.clientPostalCode,
      projectName: project.name,
      projectDescription: project.description,
      rooms: quoteRooms,
      subtotal: calculations.subtotal,
      vatRate: this.VAT_RATE,
      vatAmount: calculations.vatAmount,
      totalAmount: calculations.totalAmount,
      validUntil: validUntil.toLocaleDateString('da-DK'),
      notes: options.notes,
      companyInfo: options.companyInfo || this.DEFAULT_COMPANY_INFO
    };
  }

  private static prepareQuoteDataFromDatabase(quote: any): QuoteData {
    const validUntil = quote.validUntil ? 
      new Date(quote.validUntil).toLocaleDateString('da-DK') : 
      new Date().toLocaleDateString('da-DK');

    const quoteRooms = quote.project.rooms.map((room: any) => {
      const materials = room.specifications.map((spec: any) => ({
        name: spec.pricebookItem?.name || spec.material || 'Custom Material',
        unitPrice: Number(spec.pricebookItem?.basePrice || 0),
        category: spec.pricebookItem?.category || spec.specType || 'Other'
      }));

      const pricePerSqm = room.specifications.reduce((sum: number, spec: any) => 
        sum + Number(spec.pricebookItem?.basePrice || 0), 0
      );

      return {
        id: room.id,
        name: room.name || `Rum ${room.id.slice(-6)}`,
        area: room.area || 0,
        materials,
        pricePerSqm,
        subtotal: (room.area || 0) * pricePerSqm
      };
    });

    return {
      quoteNumber: quote.quoteNumber,
      clientName: quote.project.name, // Fallback to project name
      clientAddress: quote.project.address || 'Ikke specificeret',
      clientCity: quote.project.city,
      clientPostalCode: quote.project.postalCode,
      projectName: quote.project.name,
      projectDescription: quote.project.description,
      rooms: quoteRooms,
      subtotal: Number(quote.subtotal),
      vatRate: this.VAT_RATE,
      vatAmount: Number(quote.vatAmount),
      totalAmount: Number(quote.totalAmount),
      validUntil,
      notes: quote.notes,
      companyInfo: this.DEFAULT_COMPANY_INFO
    };
  }

  private static async storePDFInMinio(path: string, buffer: Buffer): Promise<void> {
    try {
      await minioClient.putObject(
        'quotes',
        path,
        buffer,
        buffer.length,
        {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${path.split('/').pop()}"`
        }
      );
      console.log(`PDF stored in MinIO at: ${path}`);
    } catch (error) {
      console.error('Failed to store PDF in MinIO:', error);
      throw error;
    }
  }

  private static isValidStatusTransition(from: string, to: string): boolean {
    const validTransitions: Record<string, string[]> = {
      'DRAFT': ['SENT', 'EXPIRED'],
      'SENT': ['ACCEPTED', 'REJECTED', 'EXPIRED'],
      'ACCEPTED': ['EXPIRED'], // Can only expire after acceptance
      'REJECTED': [], // Final state
      'EXPIRED': [] // Final state
    };

    return validTransitions[from]?.includes(to) ?? false;
  }

  private static async handleQuoteAcceptance(quote: any): Promise<void> {
    try {
      // If project has a sales case, update it to CLOSED_WON
      const project = await prisma.project.findUnique({
        where: { id: quote.projectId },
        include: { salesCase: true }
      });

      if (project?.salesCase) {
        await prisma.salesCase.update({
          where: { id: project.salesCase.id },
          data: {
            stage: 'CLOSED_WON',
            actualRevenue: quote.totalAmount,
            wonDate: new Date()
          }
        });
        console.log(`Sales case ${project.salesCase.id} marked as CLOSED_WON`);
      }

      // Update project status if still in planning
      if (project?.status === 'PLANNING') {
        await prisma.project.update({
          where: { id: quote.projectId },
          data: { status: 'IN_PROGRESS' }
        });
        console.log(`Project ${quote.projectId} moved to IN_PROGRESS`);
      }

    } catch (error) {
      console.error('Error handling quote acceptance:', error);
      // Don't throw - quote acceptance should still succeed
    }
  }

  private static calculateConversionRate(quotes: any[]): number {
    const sentQuotes = quotes.filter(q => q.sentAt).length;
    const acceptedQuotes = quotes.filter(q => q.acceptedAt).length;
    
    return sentQuotes > 0 ? (acceptedQuotes / sentQuotes) * 100 : 0;
  }
}