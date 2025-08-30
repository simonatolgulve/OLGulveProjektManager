import { prisma } from '../lib/prisma';
import { CsvParser, CsvTimeEntry, CsvParseResult } from './csv-parser';
import { Decimal } from '@prisma/client/runtime/library';

export interface TimeImportResult {
  importId: string;
  status: 'COMPLETED' | 'FAILED' | 'PARTIAL';
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  errorReport?: any;
  summary?: any;
  createdEntries: string[];
  errors: Array<{
    row: number;
    field?: string;
    message: string;
    data?: any;
  }>;
}

export interface TimeImportValidation {
  validUsers: Map<string, string>; // email -> userId
  validProjects: Map<string, { id: string; name: string }>; // projectId -> project info
  invalidUsers: string[];
  invalidProjects: string[];
}

/**
 * Service for handling time entry imports from CSV files
 */
export class TimeImportService {
  /**
   * Process a CSV time import
   */
  static async processTimeImport(
    csvBuffer: Buffer,
    filename: string,
    originalName: string,
    uploadedById: string
  ): Promise<TimeImportResult> {
    let timeImport;
    const createdEntries: string[] = [];
    
    try {
      // Parse CSV file
      const parseResult = await CsvParser.parseTimeEntries(csvBuffer);
      
      // Create import record
      timeImport = await prisma.timeImport.create({
        data: {
          filename,
          originalName,
          fileSize: csvBuffer.length,
          status: 'PROCESSING',
          totalRows: parseResult.totalRows,
          successfulRows: 0,
          failedRows: parseResult.failedRows,
          uploadedById,
          errorReport: parseResult.errors.length > 0 ? {
            errors: CsvParser.generateErrorReport(parseResult.errors).details
          } : null
        }
      });

      // If parsing failed completely, mark as failed
      if (parseResult.data.length === 0) {
        await prisma.timeImport.update({
          where: { id: timeImport.id },
          data: {
            status: 'FAILED',
            processedAt: new Date(),
            errorReport: {
              summary: 'CSV parsing failed - no valid entries found',
              errors: CsvParser.generateErrorReport(parseResult.errors).details
            }
          }
        });

        return {
          importId: timeImport.id,
          status: 'FAILED',
          totalRows: parseResult.totalRows,
          successfulRows: 0,
          failedRows: parseResult.failedRows,
          errorReport: CsvParser.generateErrorReport(parseResult.errors),
          createdEntries: [],
          errors: parseResult.errors
        };
      }

      // Validate users and projects exist
      const validation = await TimeImportService.validateUsersAndProjects(parseResult.data);
      
      // Process each valid entry
      const processResults = await TimeImportService.processEntries(
        parseResult.data,
        validation,
        timeImport.id
      );

      createdEntries.push(...processResults.createdEntries);
      
      // Combine parsing and processing errors
      const allErrors = [...parseResult.errors, ...processResults.errors];
      
      // Update import record with final status
      const finalStatus = TimeImportService.determineFinalStatus(
        parseResult.totalRows,
        createdEntries.length,
        allErrors.length
      );

      const summary = CsvParser.generateSummary(parseResult);
      
      await prisma.timeImport.update({
        where: { id: timeImport.id },
        data: {
          status: finalStatus,
          successfulRows: createdEntries.length,
          failedRows: parseResult.totalRows - createdEntries.length,
          processedAt: new Date(),
          errorReport: allErrors.length > 0 ? {
            summary: `Processing completed with ${allErrors.length} error(s)`,
            errors: allErrors,
            validation: {
              invalidUsers: validation.invalidUsers,
              invalidProjects: validation.invalidProjects
            }
          } : null,
          summary: {
            ...summary,
            actualSuccessfulRows: createdEntries.length,
            validationErrors: processResults.errors.length,
            createdEntries: createdEntries.length
          }
        }
      });

      return {
        importId: timeImport.id,
        status: finalStatus,
        totalRows: parseResult.totalRows,
        successfulRows: createdEntries.length,
        failedRows: parseResult.totalRows - createdEntries.length,
        errorReport: allErrors.length > 0 ? CsvParser.generateErrorReport(allErrors) : undefined,
        summary,
        createdEntries,
        errors: allErrors
      };

    } catch (error) {
      console.error('Time import processing failed:', error);
      
      // Update import record as failed if it was created
      if (timeImport) {
        await prisma.timeImport.update({
          where: { id: timeImport.id },
          data: {
            status: 'FAILED',
            processedAt: new Date(),
            errorReport: {
              summary: 'Import processing failed due to system error',
              systemError: error.message,
              errors: []
            }
          }
        });
      }

      throw new Error(`Time import failed: ${error.message}`);
    }
  }

  /**
   * Validate that users and projects exist in the database
   */
  private static async validateUsersAndProjects(entries: CsvTimeEntry[]): Promise<TimeImportValidation> {
    const uniqueEmails = [...new Set(entries.map(e => e.userEmail))];
    const uniqueProjectIds = [...new Set(entries.map(e => e.projectId))];

    // Get valid users
    const users = await prisma.user.findMany({
      where: { email: { in: uniqueEmails } },
      select: { id: true, email: true, name: true }
    });

    // Get valid projects
    const projects = await prisma.project.findMany({
      where: { id: { in: uniqueProjectIds } },
      select: { id: true, name: true, status: true }
    });

    const validUsers = new Map<string, string>();
    users.forEach(user => validUsers.set(user.email, user.id));

    const validProjects = new Map<string, { id: string; name: string }>();
    projects.forEach(project => validProjects.set(project.id, { id: project.id, name: project.name }));

    const invalidUsers = uniqueEmails.filter(email => !validUsers.has(email));
    const invalidProjects = uniqueProjectIds.filter(id => !validProjects.has(id));

    return {
      validUsers,
      validProjects,
      invalidUsers,
      invalidProjects
    };
  }

  /**
   * Process entries and create time entries in database
   */
  private static async processEntries(
    entries: CsvTimeEntry[],
    validation: TimeImportValidation,
    importId: string
  ): Promise<{ createdEntries: string[]; errors: any[] }> {
    const createdEntries: string[] = [];
    const errors: any[] = [];

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const rowNumber = i + 2; // +2 because CSV starts at row 1 and we skip header

      try {
        // Validate user exists
        const userId = validation.validUsers.get(entry.userEmail);
        if (!userId) {
          errors.push({
            row: rowNumber,
            field: 'userEmail',
            message: `User with email '${entry.userEmail}' not found`,
            data: { userEmail: entry.userEmail }
          });
          continue;
        }

        // Validate project exists
        const project = validation.validProjects.get(entry.projectId);
        if (!project) {
          errors.push({
            row: rowNumber,
            field: 'projectId',
            message: `Project with ID '${entry.projectId}' not found`,
            data: { projectId: entry.projectId }
          });
          continue;
        }

        // Calculate hours worked and total cost
        const startTime = new Date(`${entry.date}T${entry.startTime}`);
        const endTime = new Date(`${entry.date}T${entry.endTime}`);
        const hoursWorked = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
        
        const hourlyRate = entry.hourlyRate ? parseFloat(entry.hourlyRate) : null;
        const totalCost = hourlyRate ? hoursWorked * hourlyRate : null;

        // Check for duplicate entries
        const existingEntry = await prisma.timeEntry.findFirst({
          where: {
            userId,
            projectId: entry.projectId,
            date: new Date(entry.date),
            startTime,
            endTime
          }
        });

        if (existingEntry) {
          errors.push({
            row: rowNumber,
            field: 'duplicate',
            message: 'Duplicate time entry already exists',
            data: { 
              existingEntryId: existingEntry.id,
              date: entry.date,
              startTime: entry.startTime,
              endTime: entry.endTime
            }
          });
          continue;
        }

        // Create time entry
        const timeEntry = await prisma.timeEntry.create({
          data: {
            date: new Date(entry.date),
            startTime,
            endTime,
            hoursWorked: Math.round(hoursWorked * 100) / 100, // Round to 2 decimal places
            description: entry.description || null,
            hourlyRate: hourlyRate ? new Decimal(hourlyRate) : null,
            totalCost: totalCost ? new Decimal(Math.round(totalCost * 100) / 100) : null,
            userId,
            projectId: entry.projectId,
            importId
          }
        });

        createdEntries.push(timeEntry.id);

      } catch (error) {
        errors.push({
          row: rowNumber,
          field: 'system',
          message: `Failed to create time entry: ${error.message}`,
          data: entry
        });
      }
    }

    return { createdEntries, errors };
  }

  /**
   * Determine final import status
   */
  private static determineFinalStatus(
    totalRows: number,
    successfulRows: number,
    errorCount: number
  ): 'COMPLETED' | 'FAILED' | 'PARTIAL' {
    if (successfulRows === 0) {
      return 'FAILED';
    } else if (successfulRows === totalRows && errorCount === 0) {
      return 'COMPLETED';
    } else {
      return 'PARTIAL';
    }
  }

  /**
   * Get import history with pagination
   */
  static async getImportHistory(
    page: number = 1,
    pageSize: number = 20,
    status?: string,
    uploadedById?: string
  ) {
    const skip = (page - 1) * pageSize;
    const where: any = {};

    if (status) {
      where.status = status;
    }
    if (uploadedById) {
      where.uploadedById = uploadedById;
    }

    const [imports, total] = await Promise.all([
      prisma.timeImport.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          uploadedBy: {
            select: { id: true, name: true, email: true }
          },
          _count: {
            select: { timeEntries: true }
          }
        }
      }),
      prisma.timeImport.count({ where })
    ]);

    return {
      imports,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize)
      }
    };
  }

  /**
   * Get detailed import result
   */
  static async getImportDetails(importId: string) {
    const importRecord = await prisma.timeImport.findUnique({
      where: { id: importId },
      include: {
        uploadedBy: {
          select: { id: true, name: true, email: true }
        },
        timeEntries: {
          include: {
            user: {
              select: { id: true, name: true, email: true }
            },
            project: {
              select: { id: true, name: true }
            }
          },
          orderBy: { date: 'desc' }
        }
      }
    });

    if (!importRecord) {
      throw new Error('Import not found');
    }

    return importRecord;
  }

  /**
   * Delete import and associated time entries
   */
  static async deleteImport(importId: string, userId: string) {
    // Check if user has permission (admin or uploader)
    const importRecord = await prisma.timeImport.findUnique({
      where: { id: importId },
      include: { uploadedBy: true }
    });

    if (!importRecord) {
      throw new Error('Import not found');
    }

    const user = await prisma.user.findUnique({
      where: { id: userId }
    });

    if (!user || (user.role !== 'ADMIN' && importRecord.uploadedById !== userId)) {
      throw new Error('Insufficient permissions to delete this import');
    }

    // Delete in transaction
    await prisma.$transaction(async (tx) => {
      // Delete associated time entries
      await tx.timeEntry.deleteMany({
        where: { importId }
      });

      // Delete import record
      await tx.timeImport.delete({
        where: { id: importId }
      });
    });

    return { message: 'Import and associated time entries deleted successfully' };
  }

  /**
   * Retry failed import
   */
  static async retryImport(importId: string) {
    const importRecord = await prisma.timeImport.findUnique({
      where: { id: importId }
    });

    if (!importRecord) {
      throw new Error('Import not found');
    }

    if (importRecord.status !== 'FAILED') {
      throw new Error('Only failed imports can be retried');
    }

    // For now, we'll just mark it as pending for manual review
    // In a full implementation, you might want to store the original CSV
    // and reprocess it automatically
    await prisma.timeImport.update({
      where: { id: importId },
      data: {
        status: 'PENDING',
        processedAt: null,
        errorReport: {
          ...((importRecord.errorReport as any) || {}),
          retryRequested: new Date().toISOString(),
          note: 'Import marked for retry - please re-upload the file'
        }
      }
    });

    return { message: 'Import marked for retry' };
  }
}