import { prisma } from '../lib/prisma';
import { publishMessage, consumeMessages, QUEUES } from '../lib/rabbitmq';
import { webSocketService } from './websocket';

export interface ProcessingProgress {
  documentId: string;
  stage: string;
  progress: number;
  message?: string;
  estimatedTimeRemaining?: number;
}

export interface ProcessingResult {
  documentId: string;
  success: boolean;
  confidence?: number;
  results?: {
    rooms?: any[];
    totalArea?: number;
    roomCount?: number;
    detectedMaterials?: string[];
  };
  error?: string;
}

export class AIProcessingService {
  private static instance: AIProcessingService;
  private processingJobs: Map<string, any> = new Map();

  public static getInstance(): AIProcessingService {
    if (!AIProcessingService.instance) {
      AIProcessingService.instance = new AIProcessingService();
    }
    return AIProcessingService.instance;
  }

  constructor() {
    this.setupConsumers();
  }

  private async setupConsumers(): Promise<void> {
    try {
      // Listen for AI processing progress
      await consumeMessages(QUEUES.AI_RESULTS, async (message) => {
        await this.handleProcessingProgress(message);
      });

      // Listen for processing completion
      await consumeMessages(QUEUES.PROCESSING_COMPLETE, async (message) => {
        await this.handleProcessingComplete(message);
      });

      console.log('AI Processing Service consumers set up');
    } catch (error) {
      console.error('Failed to setup AI Processing Service consumers:', error);
    }
  }

  public async startProcessing(documentId: string): Promise<void> {
    try {
      // Update document status
      await prisma.document.update({
        where: { id: documentId },
        data: { status: 'PROCESSING' }
      });

      // Track processing job
      this.processingJobs.set(documentId, {
        startTime: new Date(),
        stage: 'received',
        progress: 0
      });

      // Broadcast processing started
      this.broadcastUpdate({
        type: 'processing.started',
        data: {
          documentId,
          timestamp: new Date().toISOString()
        }
      });

      console.log(`Started processing for document ${documentId}`);
    } catch (error) {
      console.error(`Failed to start processing for document ${documentId}:`, error);
    }
  }

  public async handleProcessingProgress(message: any): Promise<void> {
    try {
      const { documentId, stage, progress, estimatedTimeRemaining } = message;

      // Update job tracking
      const job = this.processingJobs.get(documentId);
      if (job) {
        job.stage = stage;
        job.progress = progress;
        job.lastUpdate = new Date();
      }

      // Broadcast progress update
      this.broadcastUpdate({
        type: 'processing.progress',
        data: {
          documentId,
          stage,
          progress,
          estimatedTimeRemaining,
          timestamp: new Date().toISOString()
        }
      });

      console.log(`Processing progress for ${documentId}: ${stage} (${progress}%)`);
    } catch (error) {
      console.error('Error handling processing progress:', error);
    }
  }

  public async handleProcessingComplete(message: any): Promise<void> {
    try {
      const { documentId, success, results, error, confidence } = message;

      if (success) {
        // Update document with results
        await prisma.document.update({
          where: { id: documentId },
          data: {
            status: 'COMPLETED',
            metadata: {
              confidence: confidence || 0,
              analysisResults: results,
              completedAt: new Date().toISOString()
            }
          }
        });

        // Create review items for low confidence results
        if (confidence && confidence < 70) {
          await this.createReviewItems(documentId, results);
        }

        // Broadcast completion
        this.broadcastUpdate({
          type: 'processing.complete',
          data: {
            documentId,
            results: {
              confidence,
              analysisResults: results
            },
            timestamp: new Date().toISOString()
          }
        });

        console.log(`Processing completed successfully for document ${documentId}`);
      } else {
        // Update document with error
        await prisma.document.update({
          where: { id: documentId },
          data: {
            status: 'FAILED',
            metadata: {
              errorMessage: error,
              failedAt: new Date().toISOString()
            }
          }
        });

        // Broadcast failure
        this.broadcastUpdate({
          type: 'processing.failed',
          data: {
            documentId,
            error: error || 'Processing failed',
            timestamp: new Date().toISOString()
          }
        });

        console.log(`Processing failed for document ${documentId}: ${error}`);
      }

      // Clean up job tracking
      this.processingJobs.delete(documentId);

    } catch (error) {
      console.error('Error handling processing completion:', error);
    }
  }

  private async createReviewItems(documentId: string, results: any): Promise<void> {
    try {
      const document = await prisma.document.findUnique({
        where: { id: documentId }
      });

      if (!document) return;

      // Create review items for rooms with low confidence
      if (results.rooms) {
        const lowConfidenceRooms = results.rooms.filter((room: any) => 
          room.confidence && room.confidence < 70
        );

        for (const room of lowConfidenceRooms) {
          await prisma.reviewItem.create({
            data: {
              type: 'ROOM_DETECTION' as any,
              title: `Room Detection`,
              description: `Room detection with ${Math.round(room.confidence || 0)}% confidence`,
              confidence: room.confidence || 0,
              aiSuggestion: `Detected room: ${room.name || 'Unknown'}`,
              source: `AI Vision Analysis - ${document.filename}`,
              priority: 'MEDIUM' as any,
              metadata: {
                documentId,
                roomId: room.id,
                detectionType: 'AI_SEGMENTATION',
                originalData: room,
                suggestedData: room
              },
              assignedToId: null, // Will be assigned based on rules
              projectId: document.projectId
            }
          });
        }
      }

      // Create review items for materials with low confidence
      if (results.materials) {
        const lowConfidenceMaterials = results.materials.filter((material: any) => 
          material.confidence && material.confidence < 70
        );

        for (const material of lowConfidenceMaterials) {
          await prisma.reviewItem.create({
            data: {
              type: 'MATERIAL_CLASSIFICATION' as any,
              title: `Material Classification`,
              description: `Material classification with ${Math.round(material.confidence || 0)}% confidence`,
              confidence: material.confidence || 0,
              aiSuggestion: `Detected material: ${material.name || 'Unknown'}`,
              source: `AI Material Recognition - ${document.filename}`,
              priority: 'MEDIUM' as any,
              metadata: {
                documentId,
                materialId: material.id,
                detectionType: 'AI_ANALYSIS'
              },
              assignedToId: null,
              projectId: document.projectId
            }
          });
        }
      }

      console.log(`Created review items for low confidence results in document ${documentId}`);
    } catch (error) {
      console.error('Error creating review items:', error);
    }
  }

  private broadcastUpdate(message: any): void {
    // Broadcast to WebSocket clients
    webSocketService.broadcast(message, message.type);
  }

  public getProcessingStats(): {
    activeJobs: number;
    jobDetails: Array<{
      documentId: string;
      stage: string;
      progress: number;
      duration: number;
    }>;
  } {
    const jobDetails = Array.from(this.processingJobs.entries()).map(([documentId, job]) => ({
      documentId,
      stage: job.stage,
      progress: job.progress,
      duration: Date.now() - job.startTime.getTime()
    }));

    return {
      activeJobs: this.processingJobs.size,
      jobDetails
    };
  }
}

// Export singleton instance
export const aiProcessingService = AIProcessingService.getInstance();