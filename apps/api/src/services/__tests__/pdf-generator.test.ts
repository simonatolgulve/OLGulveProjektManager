import { PDFGenerator, QuoteData } from '../pdf-generator';

describe('PDFGenerator', () => {
  let pdfGenerator: PDFGenerator;

  beforeAll(async () => {
    pdfGenerator = new PDFGenerator();
    await pdfGenerator.initialize();
  }, 30000); // 30 second timeout for initialization

  afterAll(async () => {
    if (pdfGenerator) {
      await pdfGenerator.cleanup();
    }
  });

  describe('generateQuote', () => {
    it('should generate a PDF with sample quote data', async () => {
      const sampleQuoteData: QuoteData = {
        quoteNumber: 'Q-TEST-001',
        clientName: 'Test Client A/S',
        clientAddress: 'Testgade 123',
        clientCity: 'København',
        clientPostalCode: '2100',
        projectName: 'Test Renovation Project',
        projectDescription: 'Complete floor renovation for office building',
        rooms: [
          {
            id: 'room-1',
            name: 'Reception',
            area: 25.5,
            materials: [
              {
                name: 'Premium Oak Flooring',
                unitPrice: 450.00,
                category: 'Wood Flooring'
              },
              {
                name: 'Professional Installation',
                unitPrice: 150.00,
                category: 'Labor'
              }
            ],
            pricePerSqm: 600.00,
            subtotal: 15300.00
          },
          {
            id: 'room-2',
            name: 'Office Space',
            area: 42.0,
            materials: [
              {
                name: 'Luxury Vinyl Plank',
                unitPrice: 200.00,
                category: 'LVP Flooring'
              },
              {
                name: 'Professional Installation',
                unitPrice: 100.00,
                category: 'Labor'
              }
            ],
            pricePerSqm: 300.00,
            subtotal: 12600.00
          }
        ],
        subtotal: 27900.00,
        vatRate: 0.25,
        vatAmount: 6975.00,
        totalAmount: 34875.00,
        validUntil: '31. december 2024',
        notes: 'This is a test quote for verification purposes',
        companyInfo: {
          name: 'OL Gulve ApS',
          address: 'Testgade 456, 2100 København Ø',
          phone: '+45 12 34 56 78',
          email: 'info@olgulve.dk',
          cvr: '12345678'
        }
      };

      const pdfBuffer = await pdfGenerator.generateQuote(sampleQuoteData);

      // Verify PDF was generated
      expect(pdfBuffer).toBeInstanceOf(Buffer);
      expect(pdfBuffer.length).toBeGreaterThan(0);
      
      // Verify PDF header
      const pdfHeader = pdfBuffer.slice(0, 4).toString();
      expect(pdfHeader).toBe('%PDF');

    }, 30000); // 30 second timeout for PDF generation

    it('should handle quote data with minimal information', async () => {
      const minimalQuoteData: QuoteData = {
        quoteNumber: 'Q-MIN-001',
        clientName: 'Minimal Client',
        clientAddress: 'Simple Address',
        projectName: 'Basic Project',
        rooms: [
          {
            id: 'room-basic',
            name: 'Basic Room',
            area: 10,
            materials: [],
            pricePerSqm: 100,
            subtotal: 1000
          }
        ],
        subtotal: 1000,
        vatRate: 0.25,
        vatAmount: 250,
        totalAmount: 1250,
        validUntil: '31. januar 2025',
        companyInfo: {
          name: 'Test Company',
          address: 'Test Address',
          phone: '+45 00 00 00 00',
          email: 'test@example.com'
        }
      };

      const pdfBuffer = await pdfGenerator.generateQuote(minimalQuoteData);

      expect(pdfBuffer).toBeInstanceOf(Buffer);
      expect(pdfBuffer.length).toBeGreaterThan(0);
      
      const pdfHeader = pdfBuffer.slice(0, 4).toString();
      expect(pdfHeader).toBe('%PDF');

    }, 30000);
  });

  describe('error handling', () => {
    it('should throw error when not initialized', async () => {
      const uninitializedGenerator = new PDFGenerator();
      
      const sampleData: QuoteData = {
        quoteNumber: 'Q-ERROR-001',
        clientName: 'Test',
        clientAddress: 'Test',
        projectName: 'Test',
        rooms: [],
        subtotal: 0,
        vatRate: 0.25,
        vatAmount: 0,
        totalAmount: 0,
        validUntil: 'Test',
        companyInfo: {
          name: 'Test',
          address: 'Test',
          phone: 'Test',
          email: 'Test'
        }
      };

      await expect(uninitializedGenerator.generateQuote(sampleData))
        .rejects
        .toThrow('PDF Generator not initialized');
    });
  });
});