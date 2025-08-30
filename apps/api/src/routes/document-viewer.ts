import express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { getFileUrl, downloadFile, BUCKETS } from '../lib/minio';
import { handleApiError } from '../lib/api-response';
import documentStorage from '../lib/document-storage';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

// Viewer access schema
const viewerAccessSchema = z.object({
  documentId: z.string().cuid(),
  userId: z.string().cuid().optional(),
  sessionToken: z.string().optional(),
  permissions: z.array(z.string()).optional()
});

/**
 * Get document viewer URL with access control
 * GET /api/document-viewer/:id
 */
router.get('/document-viewer/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { userId, sessionToken } = req.query;

    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            userId: true
          }
        }
      }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    // Check access permissions
    const metadata = document.metadata as any;
    let hasAccess = false;

    if (userId) {
      // Check if user is project owner
      if (document.project?.userId === userId) {
        hasAccess = true;
      }
      // Check document-specific permissions
      else if (documentStorage.checkDocumentAccess(metadata, userId as string, 'view')) {
        hasAccess = true;
      }
    }

    if (!hasAccess && !sessionToken) {
      return res.status(403).json({
        error: 'Access Denied',
        message: 'You do not have permission to view this document',
        status: 403
      });
    }

    // Generate viewer data
    const viewerData: any = {
      document: {
        id: document.id,
        name: document.originalName,
        mimeType: document.mimeType,
        fileSize: document.fileSize,
        status: document.status,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt
      },
      project: document.project,
      permissions: {
        canView: true,
        canDownload: userId ? documentStorage.checkDocumentAccess(metadata, userId as string, 'download') : false,
        canEdit: userId ? documentStorage.checkDocumentAccess(metadata, userId as string, 'edit') : false,
        canShare: userId ? documentStorage.checkDocumentAccess(metadata, userId as string, 'share') : false
      }
    };

    // Add content URLs based on document type and processing status
    if (document.status === 'COMPLETED') {
      if (document.mimeType === 'application/pdf') {
        // For PDFs, check if we have a processed image
        if (metadata?.processedImagePath) {
          viewerData.contentUrl = await getFileUrl(
            BUCKETS.DOCUMENTS,
            metadata.processedImagePath,
            3600 // 1 hour
          );
          viewerData.contentType = 'processed-image';
        } else {
          viewerData.contentUrl = await getFileUrl(
            BUCKETS.DOCUMENTS,
            document.filename,
            3600
          );
          viewerData.contentType = 'pdf';
        }
      } else if (document.mimeType.startsWith('image/')) {
        // For images, provide the original
        viewerData.contentUrl = await getFileUrl(
          BUCKETS.DOCUMENTS,
          document.filename,
          3600
        );
        viewerData.contentType = 'image';
      }

      // Add preview URLs if available
      const previews: any = {};
      ['small', 'medium', 'large'].forEach(size => {
        const previewKey = `preview_${size}`;
        if (metadata?.[previewKey]) {
          previews[size] = `/api/documents/${document.id}/preview?size=${size}`;
        }
      });
      
      if (Object.keys(previews).length > 0) {
        viewerData.previews = previews;
      }

      // Add room/analysis data if available
      if (metadata?.aiResults) {
        viewerData.analysisResults = {
          roomCount: metadata.aiResults.roomCount || 0,
          totalArea: metadata.aiResults.totalArea || 0,
          confidence: metadata.aiResults.confidence || 0,
          rooms: metadata.aiResults.rooms || [],
          objects: metadata.aiResults.objects || [],
          detectedMaterials: metadata.aiResults.detectedMaterials || [],
          annotations: metadata.aiResults.annotations || [],
          scale: metadata.aiResults.scale,
          dimensions: metadata.aiResults.dimensions,
          processedAt: metadata.aiResults.lastUpdated || document.updatedAt
        };

        // Add processed image overlay URL if available
        if (metadata.processedImagePath) {
          try {
            viewerData.analysisResults.processedImageUrl = await getFileUrl(
              BUCKETS.DOCUMENTS,
              metadata.processedImagePath,
              3600
            );
          } catch (error) {
            console.warn('Failed to generate processed image URL for viewer:', error);
          }
        }
      }
    } else {
      // Document not ready for viewing
      viewerData.status = document.status;
      viewerData.message = getStatusMessage(document.status);
    }

    res.json(viewerData);

  } catch (error) {
    console.error('Document viewer access error:', error);
    handleApiError(error, res);
  }
});

/**
 * Get document viewer in embedded mode (for iframe)
 * GET /api/document-viewer/:id/embed
 */
router.get('/document-viewer/:id/embed', async (req, res) => {
  try {
    const { id } = req.params;
    const { token, theme = 'light' } = req.query;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).send(`
        <html>
          <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
            <h2>Document Not Found</h2>
            <p>The requested document could not be found.</p>
          </body>
        </html>
      `);
    }

    if (document.status !== 'COMPLETED') {
      return res.status(202).send(`
        <html>
          <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
            <h2>Document Processing</h2>
            <p>This document is still being processed. Please try again later.</p>
            <p>Status: ${document.status}</p>
          </body>
        </html>
      `);
    }

    // Generate embed viewer HTML
    let contentUrl: string;
    let viewerType: string;

    const metadata = document.metadata as any;

    if (document.mimeType === 'application/pdf') {
      if (metadata?.processedImagePath) {
        contentUrl = await getFileUrl(BUCKETS.DOCUMENTS, metadata.processedImagePath, 3600);
        viewerType = 'image';
      } else {
        contentUrl = await getFileUrl(BUCKETS.DOCUMENTS, document.filename, 3600);
        viewerType = 'pdf';
      }
    } else if (document.mimeType.startsWith('image/')) {
      contentUrl = await getFileUrl(BUCKETS.DOCUMENTS, document.filename, 3600);
      viewerType = 'image';
    } else {
      return res.status(415).send(`
        <html>
          <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
            <h2>Unsupported Document Type</h2>
            <p>This document type cannot be viewed in the browser.</p>
          </body>
        </html>
      `);
    }

    const embedHtml = generateEmbedHtml({
      documentName: document.originalName,
      contentUrl,
      viewerType,
      theme: theme as string,
      analysisResults: metadata?.aiResults
    });

    res.setHeader('Content-Type', 'text/html');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN'); // Allow embedding in same origin
    res.send(embedHtml);

  } catch (error) {
    console.error('Embed viewer error:', error);
    res.status(500).send(`
      <html>
        <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
          <h2>Viewer Error</h2>
          <p>An error occurred while loading the document viewer.</p>
        </body>
      </html>
    `);
  }
});

/**
 * Get document annotations (for overlay on viewer)
 * GET /api/document-viewer/:id/annotations
 */
router.get('/document-viewer/:id/annotations', async (req, res) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id }
    });

    if (!document) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Document not found',
        status: 404
      });
    }

    const metadata = document.metadata as any;
    const aiResults = metadata?.aiResults || {};

    // Check if document has been processed
    if (document.status !== 'COMPLETED' || !aiResults || Object.keys(aiResults).length === 0) {
      return res.status(202).json({
        documentId: document.id,
        status: document.status,
        message: 'Document annotations not available - processing may be incomplete',
        annotations: {
          rooms: [],
          objects: [],
          metadata: {
            totalRooms: 0,
            totalArea: 0,
            averageConfidence: 0,
            lastAnalyzed: document.updatedAt,
            processingStatus: document.status
          }
        }
      });
    }

    // Format annotations for viewer overlay with enhanced data
    const annotations = {
      rooms: (aiResults.rooms || []).map((room: any) => ({
        id: room.id,
        name: room.name,
        type: room.type,
        area: room.area,
        bounds: room.points || room.bbox,
        confidence: room.confidence,
        color: room.color || getRoomColor(room.type),
        zIndex: 10,
        annotations: {
          label: `${room.name} (${room.area?.toFixed(1) || 0}m²)`,
          details: [
            `Type: ${room.type}`,
            `Area: ${room.area?.toFixed(1) || 0}m²`,
            room.confidence ? `Confidence: ${Math.round(room.confidence)}%` : null,
            room.floorMaterial ? `Floor: ${room.floorMaterial}` : null
          ].filter(Boolean),
          position: room.labelPosition || 'center'
        },
        interactive: true
      })),
      objects: (aiResults.objects || []).map((obj: any) => ({
        id: obj.id,
        type: obj.type,
        bounds: obj.bbox,
        confidence: obj.confidence,
        color: getObjectColor(obj.type),
        zIndex: 20,
        annotations: {
          label: obj.type.charAt(0).toUpperCase() + obj.type.slice(1),
          details: [
            `Type: ${obj.type}`,
            obj.confidence ? `Confidence: ${Math.round(obj.confidence)}%` : null,
            obj.dimensions ? `Size: ${obj.dimensions}` : null
          ].filter(Boolean),
          position: obj.labelPosition || 'top'
        },
        interactive: true
      })),
      scale: aiResults.scale || { pixelsPerMeter: 1, unit: 'pixels' },
      dimensions: aiResults.dimensions || { width: 0, height: 0 },
      metadata: {
        totalRooms: aiResults.roomCount || 0,
        totalArea: aiResults.totalArea || 0,
        averageConfidence: aiResults.confidence || 0,
        lastAnalyzed: aiResults.lastUpdated || document.updatedAt,
        processingVersion: aiResults.version || '1.0',
        processingTime: aiResults.processingTime
      },
      viewerConfig: {
        showLabels: true,
        showConfidence: true,
        highlightOnHover: true,
        allowToggle: true
      }
    };

    res.json(annotations);

  } catch (error) {
    console.error('Get annotations error:', error);
    handleApiError(error, res);
  }
});

// Helper functions
function getStatusMessage(status: string): string {
  switch (status) {
    case 'PENDING':
      return 'Document is queued for processing';
    case 'PROCESSING':
      return 'Document is being analyzed by AI';
    case 'FAILED':
      return 'Document processing failed';
    default:
      return 'Document status unknown';
  }
}

function getObjectColor(type: string): string {
  const colors: Record<string, string> = {
    door: '#28a745',
    window: '#17a2b8',
    fixture: '#ffc107',
    stairs: '#6f42c1',
    elevator: '#e83e8c',
    column: '#fd7e14',
    beam: '#20c997',
    wall: '#6f42c1',
    opening: '#dc3545'
  };
  return colors[type] || '#6c757d';
}

function getRoomColor(type: string): string {
  const colors: Record<string, string> = {
    bathroom: '#007bff',
    kitchen: '#28a745',
    bedroom: '#ffc107',
    living: '#17a2b8',
    dining: '#fd7e14',
    office: '#6f42c1',
    storage: '#6c757d',
    hallway: '#e83e8c',
    utility: '#20c997'
  };
  return colors[type] || '#007bff';
}

function generateEmbedHtml(options: {
  documentName: string;
  contentUrl: string;
  viewerType: string;
  theme: string;
  analysisResults?: any;
}): string {
  const { documentName, contentUrl, viewerType, theme, analysisResults } = options;
  
  const isDark = theme === 'dark';
  const backgroundColor = isDark ? '#1a1a1a' : '#ffffff';
  const textColor = isDark ? '#ffffff' : '#333333';
  const borderColor = isDark ? '#404040' : '#e0e0e0';

  let contentElement: string;
  
  if (viewerType === 'pdf') {
    contentElement = `<iframe src="${contentUrl}" style="width: 100%; height: 100%; border: none;"></iframe>`;
  } else if (viewerType === 'image') {
    contentElement = `
      <div style="display: flex; justify-content: center; align-items: center; height: 100%; position: relative;">
        <img src="${contentUrl}" alt="${documentName}" style="max-width: 100%; max-height: 100%; object-fit: contain;" />
        ${analysisResults ? generateOverlayElements(analysisResults, isDark) : ''}
      </div>
    `;
  } else {
    contentElement = '<div style="padding: 20px; text-align: center;">Unsupported content type</div>';
  }

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${documentName} - Document Viewer</title>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
          background-color: ${backgroundColor};
          color: ${textColor};
          height: 100vh;
          display: flex;
          flex-direction: column;
        }
        
        .header {
          padding: 10px 15px;
          border-bottom: 1px solid ${borderColor};
          background: ${isDark ? '#2a2a2a' : '#f8f9fa'};
          flex-shrink: 0;
        }
        
        .header h1 {
          font-size: 16px;
          font-weight: 600;
          margin: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        
        .content {
          flex: 1;
          position: relative;
          overflow: auto;
        }
        
        .stats {
          position: absolute;
          top: 10px;
          right: 10px;
          background: ${isDark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.9)'};
          border: 1px solid ${borderColor};
          border-radius: 6px;
          padding: 8px 12px;
          font-size: 12px;
          z-index: 100;
        }
        
        .annotation {
          position: absolute;
          pointer-events: none;
          border: 2px solid;
          border-radius: 3px;
          opacity: 0.8;
        }
        
        .annotation-label {
          position: absolute;
          bottom: -25px;
          left: 0;
          background: rgba(0,0,0,0.8);
          color: white;
          padding: 2px 6px;
          border-radius: 3px;
          font-size: 10px;
          white-space: nowrap;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>${documentName}</h1>
      </div>
      <div class="content">
        ${contentElement}
        ${analysisResults ? generateStatsElement(analysisResults, isDark) : ''}
      </div>
    </body>
    </html>
  `;
}

function generateOverlayElements(analysisResults: any, isDark: boolean): string {
  // This would generate overlay elements for room/object annotations
  // Implementation would depend on coordinate system and scaling
  return '';
}

function generateStatsElement(analysisResults: any, isDark: boolean): string {
  if (!analysisResults.roomCount && !analysisResults.totalArea) {
    return '';
  }
  
  return `
    <div class="stats">
      ${analysisResults.roomCount ? `<div>📐 ${analysisResults.roomCount} rooms</div>` : ''}
      ${analysisResults.totalArea ? `<div>📏 ${analysisResults.totalArea.toFixed(1)}m²</div>` : ''}
      ${analysisResults.confidence ? `<div>🎯 ${analysisResults.confidence}% confidence</div>` : ''}
    </div>
  `;
}

export default router;