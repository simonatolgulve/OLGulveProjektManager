import { parse } from 'csv-parse';
import { z } from 'zod';
import { csvTimeEntrySchema } from '@olgulve/shared/validation';

export interface CsvParseResult<T> {
  data: T[];
  errors: CsvError[];
  totalRows: number;
  successfulRows: number;
  failedRows: number;
}

export interface CsvError {
  row: number;
  field?: string;
  message: string;
  data?: any;
}

export interface CsvTimeEntry {
  date: string;
  startTime: string;
  endTime: string;
  userEmail: string;
  projectId: string;
  description?: string;
  hourlyRate?: string;
}

/**
 * Enhanced CSV parser with validation and error reporting
 */
export class CsvParser {
  /**
   * Parse and validate CSV time entries
   */
  static async parseTimeEntries(csvBuffer: Buffer): Promise<CsvParseResult<CsvTimeEntry>> {
    return new Promise((resolve, reject) => {
      const results: CsvTimeEntry[] = [];
      const errors: CsvError[] = [];
      let totalRows = 0;
      let successfulRows = 0;
      let failedRows = 0;

      // Expected CSV headers
      const expectedHeaders = ['date', 'startTime', 'endTime', 'userEmail', 'projectId', 'description', 'hourlyRate'];
      let headers: string[] = [];
      let headerValidated = false;

      const parser = parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true // Handle BOM in UTF-8 files
      });

      parser.on('readable', function() {
        let record;
        while (record = parser.read()) {
          totalRows++;

          // Validate headers on first data row
          if (!headerValidated) {
            headers = Object.keys(record);
            const headerValidation = CsvParser.validateHeaders(headers, expectedHeaders);
            if (headerValidation.errors.length > 0) {
              errors.push(...headerValidation.errors);
              failedRows = totalRows;
              break;
            }
            headerValidated = true;
          }

          // Validate and clean the record
          const validationResult = CsvParser.validateTimeEntry(record, totalRows);
          
          if (validationResult.success) {
            results.push(validationResult.data);
            successfulRows++;
          } else {
            // Type narrowing: validationResult is { success: false; errors: CsvError[] }
            if ('errors' in validationResult) {
              errors.push(...validationResult.errors);
            }
            failedRows++;
          }
        }
      });

      parser.on('error', function(err) {
        reject(new Error(`CSV parsing failed: ${err.message}`));
      });

      parser.on('end', function() {
        resolve({
          data: results,
          errors,
          totalRows,
          successfulRows,
          failedRows
        });
      });

      parser.write(csvBuffer);
      parser.end();
    });
  }

  /**
   * Validate CSV headers
   */
  private static validateHeaders(actual: string[], required: string[]): { errors: CsvError[] } {
    const errors: CsvError[] = [];
    const actualLower = actual.map(h => h.toLowerCase().trim());
    const requiredCore = ['date', 'starttime', 'endtime', 'useremail', 'projectid'];

    // Check for required headers
    for (const req of requiredCore) {
      if (!actualLower.includes(req.toLowerCase())) {
        errors.push({
          row: 0,
          field: req,
          message: `Missing required header: ${req}`,
          data: { actualHeaders: actual, requiredHeaders: required }
        });
      }
    }

    return { errors };
  }

  /**
   * Validate individual time entry record
   */
  private static validateTimeEntry(record: any, rowNumber: number): 
    { success: true; data: CsvTimeEntry } | { success: false; errors: CsvError[] } {
    
    const errors: CsvError[] = [];

    try {
      // Normalize header names (case insensitive)
      const normalizedRecord = CsvParser.normalizeRecord(record);
      
      // Validate using Zod schema
      const parseResult = csvTimeEntrySchema.safeParse(normalizedRecord);
      
      if (!parseResult.success) {
        for (const issue of parseResult.error.issues) {
          errors.push({
            row: rowNumber,
            field: issue.path.join('.'),
            message: issue.message,
            data: normalizedRecord
          });
        }
        return { success: false, errors };
      }

      // Additional business logic validation
      const businessValidation = CsvParser.validateBusinessRules(parseResult.data, rowNumber);
      if (businessValidation.errors.length > 0) {
        return { success: false, errors: businessValidation.errors };
      }

      return { success: true, data: parseResult.data };

    } catch (error) {
      errors.push({
        row: rowNumber,
        message: `Unexpected validation error: ${error.message}`,
        data: record
      });
      return { success: false, errors };
    }
  }

  /**
   * Normalize record field names to match schema
   */
  private static normalizeRecord(record: any): any {
    const normalized: any = {};
    
    for (const [key, value] of Object.entries(record)) {
      const normalizedKey = key.toLowerCase().trim();
      
      switch (normalizedKey) {
        case 'date':
          normalized.date = value;
          break;
        case 'starttime':
        case 'start_time':
        case 'start time':
          normalized.startTime = value;
          break;
        case 'endtime':
        case 'end_time':
        case 'end time':
          normalized.endTime = value;
          break;
        case 'useremail':
        case 'user_email':
        case 'user email':
        case 'email':
          normalized.userEmail = value;
          break;
        case 'projectid':
        case 'project_id':
        case 'project id':
          normalized.projectId = value;
          break;
        case 'description':
        case 'desc':
          normalized.description = value;
          break;
        case 'hourlyrate':
        case 'hourly_rate':
        case 'hourly rate':
        case 'rate':
          normalized.hourlyRate = value;
          break;
        default:
          // Keep other fields as-is
          normalized[key] = value;
      }
    }

    return normalized;
  }

  /**
   * Validate business rules for time entries
   */
  private static validateBusinessRules(data: CsvTimeEntry, rowNumber: number): { errors: CsvError[] } {
    const errors: CsvError[] = [];

    try {
      // Parse dates and times
      const entryDate = new Date(data.date);
      const startTime = new Date(`${data.date}T${data.startTime}`);
      const endTime = new Date(`${data.date}T${data.endTime}`);

      // Validate date is not in the future
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      if (entryDate > today) {
        errors.push({
          row: rowNumber,
          field: 'date',
          message: 'Entry date cannot be in the future',
          data: { date: data.date }
        });
      }

      // Validate date is not too old (e.g., more than 2 years ago)
      const twoYearsAgo = new Date();
      twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
      if (entryDate < twoYearsAgo) {
        errors.push({
          row: rowNumber,
          field: 'date',
          message: 'Entry date cannot be more than 2 years old',
          data: { date: data.date }
        });
      }

      // Validate time range
      if (endTime <= startTime) {
        errors.push({
          row: rowNumber,
          field: 'endTime',
          message: 'End time must be after start time',
          data: { startTime: data.startTime, endTime: data.endTime }
        });
      }

      // Validate reasonable working hours (e.g., not more than 24 hours)
      const hoursWorked = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
      if (hoursWorked > 24) {
        errors.push({
          row: rowNumber,
          field: 'endTime',
          message: 'Work duration cannot exceed 24 hours',
          data: { hoursWorked: hoursWorked.toFixed(2) }
        });
      }

      if (hoursWorked < 0.1) {
        errors.push({
          row: rowNumber,
          field: 'endTime',
          message: 'Work duration must be at least 6 minutes',
          data: { hoursWorked: hoursWorked.toFixed(2) }
        });
      }

      // Validate hourly rate if provided
      if (data.hourlyRate) {
        const rate = parseFloat(data.hourlyRate);
        if (isNaN(rate) || rate <= 0) {
          errors.push({
            row: rowNumber,
            field: 'hourlyRate',
            message: 'Hourly rate must be a positive number',
            data: { hourlyRate: data.hourlyRate }
          });
        } else if (rate > 10000) {
          errors.push({
            row: rowNumber,
            field: 'hourlyRate',
            message: 'Hourly rate seems unreasonably high (>10,000)',
            data: { hourlyRate: data.hourlyRate }
          });
        }
      }

    } catch (dateError) {
      errors.push({
        row: rowNumber,
        field: 'date/time',
        message: `Invalid date or time format: ${dateError.message}`,
        data: { date: data.date, startTime: data.startTime, endTime: data.endTime }
      });
    }

    return { errors };
  }

  /**
   * Generate error report in readable format
   */
  static generateErrorReport(errors: CsvError[]): {
    summary: string;
    details: Array<{ row: number; field?: string; message: string; data?: any }>;
  } {
    const summary = `Found ${errors.length} error(s) in CSV file`;
    const details = errors.map(error => ({
      row: error.row,
      field: error.field,
      message: error.message,
      data: error.data
    }));

    return { summary, details };
  }

  /**
   * Generate processing summary
   */
  static generateSummary(result: CsvParseResult<CsvTimeEntry>): {
    totalRows: number;
    successfulRows: number;
    failedRows: number;
    successRate: number;
    totalHours?: number;
    totalCost?: number;
  } {
    let totalHours = 0;
    let totalCost = 0;

    // Calculate totals from successful entries
    for (const entry of result.data) {
      try {
        const startTime = new Date(`${entry.date}T${entry.startTime}`);
        const endTime = new Date(`${entry.date}T${entry.endTime}`);
        const hours = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
        totalHours += hours;

        if (entry.hourlyRate) {
          const rate = parseFloat(entry.hourlyRate);
          if (!isNaN(rate)) {
            totalCost += hours * rate;
          }
        }
      } catch (error) {
        // Skip invalid entries in summary calculation
        console.warn('Error calculating hours for entry:', error);
      }
    }

    return {
      totalRows: result.totalRows,
      successfulRows: result.successfulRows,
      failedRows: result.failedRows,
      successRate: result.totalRows > 0 ? result.successfulRows / result.totalRows : 0,
      totalHours: Math.round(totalHours * 100) / 100,
      totalCost: Math.round(totalCost * 100) / 100
    };
  }
}