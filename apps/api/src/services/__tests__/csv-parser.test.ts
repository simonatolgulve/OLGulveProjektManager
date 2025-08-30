import { CsvParser } from '../csv-parser';

describe('CsvParser', () => {
  describe('parseTimeEntries', () => {
    it('should parse valid CSV data correctly', async () => {
      const csvData = `date,startTime,endTime,userEmail,projectId,description,hourlyRate
2024-01-15,09:00,17:00,john.doe@company.com,clr123456789,Flooring installation work,750.00
2024-01-16,08:30,16:30,jane.smith@company.com,clr123456789,Quality control inspection,650.00`;

      const result = await CsvParser.parseTimeEntries(Buffer.from(csvData));

      expect(result.totalRows).toBe(2);
      expect(result.successfulRows).toBe(2);
      expect(result.failedRows).toBe(0);
      expect(result.errors).toHaveLength(0);
      
      expect(result.data[0]).toMatchObject({
        date: '2024-01-15',
        startTime: '09:00',
        endTime: '17:00',
        userEmail: 'john.doe@company.com',
        projectId: 'clr123456789',
        description: 'Flooring installation work',
        hourlyRate: '750.00'
      });
    });

    it('should handle missing required headers', async () => {
      const csvData = `date,startTime,userEmail,projectId
2024-01-15,09:00,john.doe@company.com,clr123456789`;

      const result = await CsvParser.parseTimeEntries(Buffer.from(csvData));

      expect(result.totalRows).toBe(1);
      expect(result.successfulRows).toBe(0);
      expect(result.failedRows).toBe(1);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0].message).toContain('Missing required header: endtime');
    });

    it('should validate email format', async () => {
      const csvData = `date,startTime,endTime,userEmail,projectId
2024-01-15,09:00,17:00,invalid-email,clr123456789`;

      const result = await CsvParser.parseTimeEntries(Buffer.from(csvData));

      expect(result.successfulRows).toBe(0);
      expect(result.failedRows).toBe(1);
      expect(result.errors[0].message).toContain('Valid email is required');
    });

    it('should validate time range', async () => {
      const csvData = `date,startTime,endTime,userEmail,projectId
2024-01-15,17:00,09:00,john.doe@company.com,clr123456789`;

      const result = await CsvParser.parseTimeEntries(Buffer.from(csvData));

      expect(result.successfulRows).toBe(0);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0].message).toContain('End time must be after start time');
    });

    it('should handle future dates', async () => {
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);
      const futureDateStr = futureDate.toISOString().split('T')[0];

      const csvData = `date,startTime,endTime,userEmail,projectId
${futureDateStr},09:00,17:00,john.doe@company.com,clr123456789`;

      const result = await CsvParser.parseTimeEntries(Buffer.from(csvData));

      expect(result.successfulRows).toBe(0);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0].message).toContain('Entry date cannot be in the future');
    });

    it('should validate hourly rate', async () => {
      const csvData = `date,startTime,endTime,userEmail,projectId,hourlyRate
2024-01-15,09:00,17:00,john.doe@company.com,clr123456789,invalid-rate`;

      const result = await CsvParser.parseTimeEntries(Buffer.from(csvData));

      expect(result.successfulRows).toBe(0);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0].message).toContain('Hourly rate must be a positive number');
    });

    it('should handle case-insensitive headers', async () => {
      const csvData = `DATE,STARTTIME,ENDTIME,USEREMAIL,PROJECTID
2024-01-15,09:00,17:00,john.doe@company.com,clr123456789`;

      const result = await CsvParser.parseTimeEntries(Buffer.from(csvData));

      expect(result.successfulRows).toBe(1);
      expect(result.failedRows).toBe(0);
    });
  });

  describe('generateSummary', () => {
    it('should calculate totals correctly', () => {
      const result = {
        data: [
          {
            date: '2024-01-15',
            startTime: '09:00',
            endTime: '17:00',
            userEmail: 'john.doe@company.com',
            projectId: 'clr123456789',
            hourlyRate: '750.00'
          },
          {
            date: '2024-01-16',
            startTime: '08:30',
            endTime: '16:30',
            userEmail: 'jane.smith@company.com',
            projectId: 'clr123456789',
            hourlyRate: '650.00'
          }
        ],
        errors: [],
        totalRows: 2,
        successfulRows: 2,
        failedRows: 0
      };

      const summary = CsvParser.generateSummary(result);

      expect(summary.totalRows).toBe(2);
      expect(summary.successfulRows).toBe(2);
      expect(summary.failedRows).toBe(0);
      expect(summary.successRate).toBe(1);
      expect(summary.totalHours).toBe(16); // 8 hours each day
      expect(summary.totalCost).toBe(11200); // 8*750 + 8*650
    });
  });
});