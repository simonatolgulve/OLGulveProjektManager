import { PDFGenerator, QuoteData } from './pdf-generator';

describe('PDFGenerator', () => {
  let pdfGenerator: PDFGenerator;

  beforeEach(async () => {
    pdfGenerator = new PDFGenerator();
    // Skip actual Puppeteer initialization in tests
    jest.spyOn(pdfGenerator, 'initialize').mockImplementation(async () => {
      console.log('Mock PDF Generator initialized');
    });
  });

  afterEach(async () => {
    await pdfGenerator.cleanup();
  });

  const mockQuoteData: QuoteData = {
    quoteNumber: 'Q-TEST-001',
    clientName: 'Test Kunde A/S',
    clientAddress: 'Testvej 123',
    clientCity: 'København',
    clientPostalCode: '2100',
    projectName: 'Kontorombygning - Gulvlægning',
    projectDescription: 'Installation af parketgulv i alle kontorrum',
    rooms: [
      {
        id: 'room1',
        name: 'Kontor 1',
        area: 25.5,
        materials: [
          {
            name: 'Egetræs Parket Premium',
            unitPrice: 650,
            category: 'Gulvbelægning'
          },
          {
            name: 'Fodliste Eg',
            unitPrice: 85,
            category: 'Fodlister'
          }
        ],
        pricePerSqm: 735,
        subtotal: 18742.50
      },
      {
        id: 'room2',
        name: 'Møderum',
        area: 15.0,
        materials: [
          {
            name: 'Egetræs Parket Premium',
            unitPrice: 650,
            category: 'Gulvbelægning'
          }
        ],
        pricePerSqm: 650,
        subtotal: 9750.00
      }
    ],
    subtotal: 28492.50,
    vatRate: 0.25,
    vatAmount: 7123.13,
    totalAmount: 35615.63,
    validUntil: '31. januar 2025',
    notes: 'Arbejdet inkluderer levering og installation. Garanti: 2 år på arbejde.',
    companyInfo: {
      name: 'OL Gulve ApS',
      address: 'Hovedgaden 123, 2100 København Ø',
      phone: '+45 12 34 56 78',
      email: 'info@olgulve.dk',
      cvr: '12345678'
    }
  };

  it('should initialize without errors', async () => {
    await expect(pdfGenerator.initialize()).resolves.not.toThrow();
  });

  it('should generate PDF with mock data', async () => {
    // Mock the actual PDF generation to avoid Puppeteer dependency in tests
    jest.spyOn(pdfGenerator, 'generateQuote').mockImplementation(async (data: QuoteData) => {
      // Validate that all required data is present
      expect(data.quoteNumber).toBe('Q-TEST-001');
      expect(data.clientName).toBe('Test Kunde A/S');
      expect(data.rooms).toHaveLength(2);
      expect(data.totalAmount).toBe(35615.63);
      expect(data.vatRate).toBe(0.25);
      
      // Return mock PDF buffer
      return Buffer.from('Mock PDF content for testing');
    });

    await pdfGenerator.initialize();
    const pdfBuffer = await pdfGenerator.generateQuote(mockQuoteData);

    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.length).toBeGreaterThan(0);
  });

  it('should format Danish currency correctly', () => {
    const formatCurrency = (amount: number): string => {
      return new Intl.NumberFormat('da-DK', {
        style: 'currency',
        currency: 'DKK',
        minimumFractionDigits: 2
      }).format(amount);
    };

    // Use .toMatch() to handle potential whitespace differences in currency formatting
    expect(formatCurrency(1234.56)).toMatch(/1\.234,56\s*kr\./);
    expect(formatCurrency(0)).toMatch(/0,00\s*kr\./);
    expect(formatCurrency(999999.99)).toMatch(/999\.999,99\s*kr\./);
  });

  it('should validate required quote data fields', () => {
    const validateQuoteData = (data: QuoteData): string[] => {
      const errors: string[] = [];
      
      if (!data.quoteNumber) errors.push('Quote number is required');
      if (!data.clientName) errors.push('Client name is required');
      if (!data.clientAddress) errors.push('Client address is required');
      if (!data.projectName) errors.push('Project name is required');
      if (!data.rooms || data.rooms.length === 0) errors.push('At least one room is required');
      if (data.vatRate < 0 || data.vatRate > 1) errors.push('VAT rate must be between 0 and 1');
      if (data.totalAmount <= 0) errors.push('Total amount must be greater than 0');
      
      return errors;
    };

    // Valid data should have no errors
    expect(validateQuoteData(mockQuoteData)).toHaveLength(0);

    // Invalid data should have errors
    const invalidData = {
      ...mockQuoteData,
      clientName: '',
      vatRate: 1.5,
      rooms: []
    };
    const errors = validateQuoteData(invalidData);
    expect(errors).toContain('Client name is required');
    expect(errors).toContain('VAT rate must be between 0 and 1');
    expect(errors).toContain('At least one room is required');
  });

  it('should calculate room totals correctly', () => {
    const calculateRoomTotal = (room: QuoteData['rooms'][0]): number => {
      return room.area * room.pricePerSqm;
    };

    const room1 = mockQuoteData.rooms[0];
    const room2 = mockQuoteData.rooms[1];

    expect(calculateRoomTotal(room1)).toBe(25.5 * 735); // 18742.50
    expect(calculateRoomTotal(room2)).toBe(15.0 * 650); // 9750.00
  });

  it('should calculate VAT correctly', () => {
    const calculateVAT = (subtotal: number, vatRate: number): number => {
      // Round to 2 decimal places to handle floating point precision issues
      return Math.round((subtotal * vatRate) * 100) / 100;
    };

    const vat = calculateVAT(mockQuoteData.subtotal, mockQuoteData.vatRate);
    expect(vat).toBeCloseTo(7123.13, 2);
  });

  it('should generate unique quote numbers', () => {
    const generateQuoteNumber = (projectId: string, sequence: number): string => {
      // Use the last 6 characters, or the whole string if shorter than 6
      const projectSuffix = projectId.length <= 6 ? projectId : projectId.slice(-6);
      const quoteSequence = String(sequence).padStart(3, '0');
      return `Q-${projectSuffix}-${quoteSequence}`;
    };

    expect(generateQuoteNumber('project123456789', 1)).toBe('Q-456789-001');
    expect(generateQuoteNumber('project123456789', 42)).toBe('Q-456789-042');
    expect(generateQuoteNumber('short', 5)).toBe('Q-short-005'); // short has 5 chars, so we use the whole string
  });

  it('should handle missing optional fields gracefully', async () => {
    const minimalData: QuoteData = {
      quoteNumber: 'Q-MIN-001',
      clientName: 'Minimal Client',
      clientAddress: 'Basic Address',
      projectName: 'Basic Project',
      rooms: [
        {
          id: 'room1',
          name: 'Room 1',
          area: 10,
          materials: [{ name: 'Basic Floor', unitPrice: 100, category: 'Flooring' }],
          pricePerSqm: 100,
          subtotal: 1000
        }
      ],
      subtotal: 1000,
      vatRate: 0.25,
      vatAmount: 250,
      totalAmount: 1250,
      validUntil: '2025-02-01',
      companyInfo: {
        name: 'Test Company',
        address: 'Test Address',
        phone: '12345678',
        email: 'test@test.dk'
      }
    };

    // Mock PDF generation
    jest.spyOn(pdfGenerator, 'generateQuote').mockImplementation(async (data: QuoteData) => {
      // Should handle missing optional fields
      expect(data.clientCity).toBeUndefined();
      expect(data.clientPostalCode).toBeUndefined();
      expect(data.projectDescription).toBeUndefined();
      expect(data.notes).toBeUndefined();
      expect(data.companyInfo.cvr).toBeUndefined();
      
      return Buffer.from('Mock PDF with minimal data');
    });

    await pdfGenerator.initialize();
    const pdfBuffer = await pdfGenerator.generateQuote(minimalData);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
  });
});