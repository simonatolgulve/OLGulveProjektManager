import { Job } from 'bull';
import { 
  JobType, 
  queueManager, 
  DocumentProcessingJobData,
  PDFGenerationJobData,
  AIAnalysisJobData,
  NotificationJobData,
  MaintenanceJobData 
} from '../lib/queue';
import { prisma } from '../lib/prisma';
import { webSocketService } from './websocket';
import { cache } from '../lib/redis';
import { promises as fs } from 'fs';
import path from 'path';
import { diagnosticsMiddleware } from '../middleware/diagnostics-middleware';

// Job processor registry
export class JobProcessorRegistry {
  private static instance: JobProcessorRegistry;

  public static getInstance(): JobProcessorRegistry {
    if (!JobProcessorRegistry.instance) {
      JobProcessorRegistry.instance = new JobProcessorRegistry();
    }
    return JobProcessorRegistry.instance;
  }

  constructor() {
    this.registerProcessors();
  }

  private registerProcessors(): void {
    console.log('📋 Registering job processors...');

    // Document processing processors
    this.registerProcessor(JobType.DOCUMENT_PROCESSING, this.processDocument.bind(this), 2);
    this.registerProcessor(JobType.PDF_TO_IMAGES, this.processPDFToImages.bind(this), 1);
    this.registerProcessor(JobType.AI_ANALYSIS, this.processAIAnalysis.bind(this), 2);

    // PDF generation processors
    this.registerProcessor(JobType.QUOTE_PDF_GENERATION, this.generateQuotePDF.bind(this), 3);
    this.registerProcessor(JobType.ESTIMATE_PDF_GENERATION, this.generateEstimatePDF.bind(this), 3);
    this.registerProcessor(JobType.REPORT_PDF_GENERATION, this.generateReportPDF.bind(this), 2);

    // AI processing processors
    this.registerProcessor(JobType.AI_ROOM_DETECTION, this.processRoomDetection.bind(this), 1);
    this.registerProcessor(JobType.AI_MATERIAL_ANALYSIS, this.processMaterialAnalysis.bind(this), 1);
    this.registerProcessor(JobType.AI_MEASUREMENT_EXTRACTION, this.processMeasurementExtraction.bind(this), 1);

    // Notification processors
    this.registerProcessor(JobType.EMAIL_NOTIFICATION, this.sendEmailNotification.bind(this), 4);
    this.registerProcessor(JobType.WEBHOOK_NOTIFICATION, this.sendWebhookNotification.bind(this), 4);

    // Maintenance processors
    this.registerProcessor(JobType.CLEANUP_TEMP_FILES, this.cleanupTempFiles.bind(this), 1);
    this.registerProcessor(JobType.CLEANUP_OLD_JOBS, this.cleanupOldJobs.bind(this), 1);
    this.registerProcessor(JobType.BACKUP_DATA, this.backupData.bind(this), 1);
    this.registerProcessor(JobType.HEALTH_CHECK, this.performHealthCheck.bind(this), 1);

    // Review and validation processors
    this.registerProcessor(JobType.CONFIDENCE_REVIEW, this.processConfidenceReview.bind(this), 2);
    this.registerProcessor(JobType.DATA_VALIDATION, this.processDataValidation.bind(this), 2);

    console.log('✅ Job processors registered successfully');
  }

  private registerProcessor<T>(
    jobType: JobType,
    processor: (job: Job<T>) => Promise<any>,
    concurrency: number
  ): void {
    const queue = queueManager.getQueue(jobType);
    if (!queue) {
      console.error(`❌ Queue not found for job type: ${jobType}`);
      return;
    }

    // Wrap the processor with diagnostics tracking
    const wrappedProcessor = diagnosticsMiddleware.wrapJobProcessor(processor);
    
    // Wrap the queue with diagnostics tracking
    const wrappedQueue = diagnosticsMiddleware.wrapQueue(queue);

    // Register the wrapped processor
    wrappedQueue.process(concurrency, wrappedProcessor);
    console.log(`📝 Processor registered with diagnostics: ${jobType} (concurrency: ${concurrency})`);
  }

  // Document Processing Processors
  private async processDocument(job: Job<DocumentProcessingJobData>): Promise<any> {
    const { documentId, projectId, userId, filePath, options } = job.data;
    
    try {
      job.progress(0);
      console.log(`🔄 Processing document: ${documentId}`);

      // Update document status
      await prisma.document.update({
        where: { id: documentId },
        data: { status: 'PROCESSING' }
      });

      // Broadcast processing started
      webSocketService.broadcast({
        type: 'document.processing.started',
        data: { documentId, projectId, userId, timestamp: new Date().toISOString() }
      });

      job.progress(20);

      // Step 1: Convert PDF to images if needed
      let imageUrls: string[] = [];
      if (filePath.toLowerCase().endsWith('.pdf')) {
        const pdfToImagesJob = await queueManager.addJob(JobType.PDF_TO_IMAGES, {
          documentId,
          filePath,
          projectId,
          userId
        });
        
        // Wait for PDF conversion to complete
        const result = await this.waitForJobCompletion(pdfToImagesJob);
        imageUrls = result.imageUrls;
      } else {
        imageUrls = [filePath]; // Single image file
      }

      job.progress(50);

      // Step 2: AI Analysis if requested
      if (options?.aiAnalysis !== false) {
        const aiAnalysisJob = await queueManager.addJob(JobType.AI_ANALYSIS, {
          documentId,
          imageUrls,
          analysisType: 'room_detection',
          projectId,
          userId
        });

        await this.waitForJobCompletion(aiAnalysisJob);
      }

      job.progress(80);

      // Step 3: Generate quote if requested
      if (options?.generateQuote) {
        await queueManager.addJob(JobType.QUOTE_PDF_GENERATION, {
          type: 'quote',
          entityId: documentId,
          projectId,
          userId
        });
      }

      // Update document status to completed
      const existingDoc = await prisma.document.findUnique({ where: { id: documentId } });
      const existingMetadata = existingDoc?.metadata as Record<string, any> || {};
      
      await prisma.document.update({
        where: { id: documentId },
        data: { 
          status: 'COMPLETED',
          metadata: {
            ...existingMetadata,
            processedAt: new Date().toISOString(),
            imageUrls
          }
        }
      });

      job.progress(100);

      // Broadcast completion
      webSocketService.broadcast({
        type: 'document.processing.completed',
        data: { documentId, projectId, imageUrls, timestamp: new Date().toISOString() }
      });

      console.log(`✅ Document processing completed: ${documentId}`);
      return { success: true, documentId, imageUrls };

    } catch (error) {
      console.error(`❌ Document processing failed: ${documentId}`, error);
      
      // Update document status to failed
      await prisma.document.update({
        where: { id: documentId },
        data: { 
          status: 'FAILED',
          metadata: {
            error: error instanceof Error ? error.message : 'Unknown error',
            failedAt: new Date().toISOString()
          }
        }
      }).catch(console.error);

      // Broadcast failure
      webSocketService.broadcast({
        type: 'document.processing.failed',
        data: { 
          documentId, 
          projectId, 
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString() 
        }
      });

      throw error;
    }
  }

  private async processPDFToImages(job: Job<any>): Promise<any> {
    const { documentId, filePath, projectId, userId } = job.data;
    
    try {
      job.progress(0);
      console.log(`🖼️ Converting PDF to images: ${documentId}`);

      // TODO: Implement actual PDF to image conversion
      // This would typically use a library like pdf2pic or call an external service
      
      job.progress(50);
      
      // Mock implementation - replace with actual conversion
      const imageUrls = [
        `${filePath}_page_1.jpg`,
        `${filePath}_page_2.jpg`
      ];

      job.progress(100);
      
      console.log(`✅ PDF to images conversion completed: ${documentId}`);
      return { success: true, imageUrls };

    } catch (error) {
      console.error(`❌ PDF to images conversion failed: ${documentId}`, error);
      throw error;
    }
  }

  private async processAIAnalysis(job: Job<AIAnalysisJobData>): Promise<any> {
    const { documentId, imageUrls, analysisType, projectId, userId } = job.data;
    
    try {
      job.progress(0);
      console.log(`🤖 AI Analysis: ${documentId} - ${analysisType}`);

      // Update document with AI processing status
      const existingDocForAI = await prisma.document.findUnique({ where: { id: documentId } });
      const existingMetadataForAI = existingDocForAI?.metadata as Record<string, any> || {};
      
      await prisma.document.update({
        where: { id: documentId },
        data: { 
          metadata: {
            ...existingMetadataForAI,
            aiAnalysisStarted: new Date().toISOString(),
            analysisType
          }
        }
      });

      job.progress(30);

      // TODO: Implement actual AI analysis
      // This would call the AI services to analyze the images
      
      // Mock AI results - replace with actual AI service calls
      const aiResults = {
        confidence: 85,
        rooms: [
          {
            id: '1',
            name: 'Living Room',
            area: 25.5,
            perimeter: 20.2,
            confidence: 90
          },
          {
            id: '2',
            name: 'Kitchen',
            area: 15.3,
            perimeter: 16.8,
            confidence: 80
          }
        ],
        materials: [
          {
            type: 'hardwood',
            area: 25.5,
            confidence: 88
          }
        ]
      };

      job.progress(80);

      // Store AI results
      const existingDocForResults = await prisma.document.findUnique({ where: { id: documentId } });
      const existingMetadataForResults = existingDocForResults?.metadata as Record<string, any> || {};
      
      await prisma.document.update({
        where: { id: documentId },
        data: { 
          metadata: {
            ...existingMetadataForResults,
            aiResults,
            aiAnalysisCompleted: new Date().toISOString()
          }
        }
      });

      // Create review items for low confidence results
      if (aiResults.confidence < 80) {
        await queueManager.addJob(JobType.CONFIDENCE_REVIEW, {
          documentId,
          confidence: aiResults.confidence,
          results: aiResults
        });
      }

      job.progress(100);

      console.log(`✅ AI Analysis completed: ${documentId}`);
      return { success: true, aiResults };

    } catch (error) {
      console.error(`❌ AI Analysis failed: ${documentId}`, error);
      throw error;
    }
  }

  // PDF Generation Processors
  private async generateQuotePDF(job: Job<PDFGenerationJobData>): Promise<any> {
    const { entityId, projectId, userId, templateOptions } = job.data;
    
    try {
      job.progress(0);
      console.log(`📄 Generating quote PDF: ${entityId}`);

      // TODO: Implement actual PDF generation
      // This would use the PDF generation service to create quotes
      
      job.progress(50);
      
      const pdfPath = `/tmp/quote_${entityId}_${Date.now()}.pdf`;
      
      job.progress(100);
      
      console.log(`✅ Quote PDF generated: ${entityId}`);
      return { success: true, pdfPath };

    } catch (error) {
      console.error(`❌ Quote PDF generation failed: ${entityId}`, error);
      throw error;
    }
  }

  private async generateEstimatePDF(job: Job<PDFGenerationJobData>): Promise<any> {
    const { entityId, projectId, userId } = job.data;
    
    try {
      job.progress(0);
      console.log(`📄 Generating estimate PDF: ${entityId}`);

      // TODO: Implement estimate PDF generation
      
      job.progress(100);
      return { success: true, pdfPath: `/tmp/estimate_${entityId}.pdf` };

    } catch (error) {
      console.error(`❌ Estimate PDF generation failed: ${entityId}`, error);
      throw error;
    }
  }

  private async generateReportPDF(job: Job<PDFGenerationJobData>): Promise<any> {
    const { entityId, projectId, userId } = job.data;
    
    try {
      job.progress(0);
      console.log(`📄 Generating report PDF: ${entityId}`);

      // TODO: Implement report PDF generation
      
      job.progress(100);
      return { success: true, pdfPath: `/tmp/report_${entityId}.pdf` };

    } catch (error) {
      console.error(`❌ Report PDF generation failed: ${entityId}`, error);
      throw error;
    }
  }

  // AI Processing Processors
  private async processRoomDetection(job: Job<any>): Promise<any> {
    console.log(`🏠 Processing room detection: ${job.id}`);
    // TODO: Implement room detection logic
    return { success: true };
  }

  private async processMaterialAnalysis(job: Job<any>): Promise<any> {
    console.log(`🧱 Processing material analysis: ${job.id}`);
    // TODO: Implement material analysis logic
    return { success: true };
  }

  private async processMeasurementExtraction(job: Job<any>): Promise<any> {
    console.log(`📏 Processing measurement extraction: ${job.id}`);
    // TODO: Implement measurement extraction logic
    return { success: true };
  }

  // Notification Processors
  private async sendEmailNotification(job: Job<NotificationJobData>): Promise<any> {
    const { recipient, subject, message, metadata } = job.data;
    
    try {
      console.log(`📧 Sending email notification to: ${recipient}`);
      
      // TODO: Implement actual email sending
      // This would use a service like SendGrid, SES, or SMTP
      
      console.log(`✅ Email notification sent to: ${recipient}`);
      return { success: true, recipient };

    } catch (error) {
      console.error(`❌ Email notification failed for: ${recipient}`, error);
      throw error;
    }
  }

  private async sendWebhookNotification(job: Job<NotificationJobData>): Promise<any> {
    const { recipient, message, metadata } = job.data;
    
    try {
      console.log(`🔔 Sending webhook notification to: ${recipient}`);
      
      // TODO: Implement actual webhook sending
      
      console.log(`✅ Webhook notification sent to: ${recipient}`);
      return { success: true, recipient };

    } catch (error) {
      console.error(`❌ Webhook notification failed for: ${recipient}`, error);
      throw error;
    }
  }

  // Maintenance Processors
  private async cleanupTempFiles(job: Job<MaintenanceJobData>): Promise<any> {
    try {
      console.log(`🧹 Cleaning up temporary files`);
      
      const tempDir = '/tmp';
      const maxAge = 24 * 60 * 60 * 1000; // 24 hours
      const now = Date.now();
      
      const files = await fs.readdir(tempDir);
      let cleanedCount = 0;
      
      for (const file of files) {
        try {
          const filePath = path.join(tempDir, file);
          const stats = await fs.stat(filePath);
          
          if (now - stats.mtime.getTime() > maxAge) {
            await fs.unlink(filePath);
            cleanedCount++;
          }
        } catch (error) {
          // Skip files we can't access
          continue;
        }
      }
      
      console.log(`✅ Cleaned up ${cleanedCount} temporary files`);
      return { success: true, cleanedCount };

    } catch (error) {
      console.error(`❌ Temp file cleanup failed:`, error);
      throw error;
    }
  }

  private async cleanupOldJobs(job: Job<MaintenanceJobData>): Promise<any> {
    try {
      console.log(`🧹 Cleaning up old jobs`);
      
      // Clean completed jobs older than 7 days
      await queueManager.cleanAllQueues(7 * 24 * 60 * 60 * 1000);
      
      console.log(`✅ Old jobs cleanup completed`);
      return { success: true };

    } catch (error) {
      console.error(`❌ Old jobs cleanup failed:`, error);
      throw error;
    }
  }

  private async backupData(job: Job<MaintenanceJobData>): Promise<any> {
    try {
      console.log(`💾 Performing data backup`);
      
      // TODO: Implement actual backup logic
      
      console.log(`✅ Data backup completed`);
      return { success: true };

    } catch (error) {
      console.error(`❌ Data backup failed:`, error);
      throw error;
    }
  }

  private async performHealthCheck(job: Job<MaintenanceJobData>): Promise<any> {
    try {
      console.log(`🏥 Performing health check`);
      
      const healthStatus = {
        database: false,
        redis: false,
        queues: false,
        storage: false
      };
      
      // Check database
      try {
        await prisma.$queryRaw`SELECT 1`;
        healthStatus.database = true;
      } catch (error) {
        console.error('Database health check failed:', error);
      }
      
      // Check Redis
      try {
        healthStatus.redis = await cache.ping();
      } catch (error) {
        console.error('Redis health check failed:', error);
      }
      
      // Check queues
      try {
        const queueHealth = await queueManager.healthCheck();
        healthStatus.queues = queueHealth.healthy;
      } catch (error) {
        console.error('Queue health check failed:', error);
      }
      
      // Store health check results
      await cache.setJSON('system:health', healthStatus, 300); // 5 minutes TTL
      
      console.log(`✅ Health check completed:`, healthStatus);
      return { success: true, healthStatus };

    } catch (error) {
      console.error(`❌ Health check failed:`, error);
      throw error;
    }
  }

  // Review Processors
  private async processConfidenceReview(job: Job<any>): Promise<any> {
    const { documentId, confidence, results } = job.data;
    
    try {
      console.log(`🔍 Processing confidence review: ${documentId} (${confidence}%)`);
      
      // Create review items for low confidence results
      await prisma.reviewItem.create({
        data: {
          type: 'DOCUMENT', // Using valid ReviewItemType enum value
          title: `AI Analysis Review - ${confidence}% confidence`,
          description: `AI analysis result requires review (${confidence}% confidence)`,
          aiSuggestion: 'Review AI analysis results for accuracy and completeness',
          source: 'AI_ANALYSIS',
          status: 'PENDING',
          confidence,
          documentId,
          metadata: {
            originalData: results,
            suggestedData: results,
            context: {
              documentId,
              confidenceThreshold: 80,
              reviewReason: 'Low AI confidence score'
            }
          }
        }
      });
      
      console.log(`✅ Confidence review item created for: ${documentId}`);
      return { success: true };

    } catch (error) {
      console.error(`❌ Confidence review failed: ${documentId}`, error);
      throw error;
    }
  }

  private async processDataValidation(job: Job<any>): Promise<any> {
    const { data, validationType } = job.data;
    
    try {
      console.log(`✅ Processing data validation: ${validationType}`);
      
      // TODO: Implement data validation logic
      
      return { success: true };

    } catch (error) {
      console.error(`❌ Data validation failed: ${validationType}`, error);
      throw error;
    }
  }

  // Helper methods
  private async waitForJobCompletion(job: Job): Promise<any> {
    return new Promise((resolve, reject) => {
      const checkInterval = setInterval(async () => {
        try {
          const currentJob = await job.queue.getJob(job.id);
          if (!currentJob) {
            clearInterval(checkInterval);
            reject(new Error('Job not found'));
            return;
          }

          if (currentJob.finishedOn) {
            clearInterval(checkInterval);
            if (currentJob.failedReason) {
              reject(new Error(currentJob.failedReason));
            } else {
              resolve(currentJob.returnvalue);
            }
          }
        } catch (error) {
          clearInterval(checkInterval);
          reject(error);
        }
      }, 1000); // Check every second

      // Timeout after 5 minutes
      setTimeout(() => {
        clearInterval(checkInterval);
        reject(new Error('Job timeout'));
      }, 5 * 60 * 1000);
    });
  }
}

// Export singleton instance
export const jobProcessorRegistry = JobProcessorRegistry.getInstance();