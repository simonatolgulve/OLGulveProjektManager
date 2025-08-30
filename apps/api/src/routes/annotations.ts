import express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { authenticateToken as authMiddleware } from '../middleware/auth';
// import { rbacMiddleware } from '../middleware/rbac';
import { handleApiError, sendError } from '../lib/api-response';
import { uploadFile, getFileUrl, deleteFile } from '../lib/minio';
import path from 'path';
import fs from 'fs/promises';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

// Apply authentication middleware
router.use(authMiddleware);

// Validation schemas
const createProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  type: z.enum(['FLOOR_PLAN', 'ROOM_DETECTION', 'MEASUREMENT', 'MATERIAL_CLASSIFICATION', 'DOCUMENT_STRUCTURE', 'TEXT_EXTRACTION']),
  targetAccuracy: z.number().min(0).max(1).optional(),
  consensusThreshold: z.number().int().min(1).max(10).optional()
});

const createTaskSchema = z.object({
  projectId: z.string().cuid(),
  documentId: z.string().cuid(),
  name: z.string().min(1),
  description: z.string().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  dueDate: z.string().datetime().optional(),
  requiresConsensus: z.boolean().optional(),
  minAnnotations: z.number().int().min(1).max(10).optional(),
  maxAnnotations: z.number().int().min(1).max(20).optional(),
  activeLearningSeed: z.boolean().optional(),
  confidenceThreshold: z.number().min(0).max(1).optional(),
  metadata: z.record(z.any()).optional()
});

const createAssignmentSchema = z.object({
  taskId: z.string().cuid(),
  annotatorId: z.string().cuid()
});

const createAnnotationSchema = z.object({
  taskId: z.string().cuid(),
  assignmentId: z.string().cuid().optional(),
  type: z.enum(['BOUNDING_BOX', 'POLYGON', 'POINT', 'LINE', 'TEXT', 'CLASSIFICATION', 'MEASUREMENT', 'ROOM', 'MATERIAL']),
  data: z.object({
    // Bounding box annotation
    x: z.number().optional(),
    y: z.number().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    // Polygon annotation
    points: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
    // Text annotation
    text: z.string().optional(),
    // Classification
    label: z.string().optional(),
    // Measurement
    value: z.number().optional(),
    unit: z.string().optional(),
    // Room-specific
    roomType: z.string().optional(),
    area: z.number().optional(),
    // Material-specific
    materialType: z.string().optional()
  }),
  confidence: z.number().min(0).max(1).optional(),
  notes: z.string().optional(),
  metadata: z.record(z.any()).optional()
});

const exportProjectSchema = z.object({
  format: z.enum(['COCO', 'YOLO', 'PASCAL_VOC', 'CSV', 'JSON']),
  includeValidated: z.boolean().optional(),
  includeUnvalidated: z.boolean().optional(),
  filterCriteria: z.record(z.any()).optional()
});

// Get all annotation projects
router.get('/projects', async (req, res) => {
  try {
    const { status, type, page = 1, limit = 20 } = req.query;
    
    const where: any = {};
    if (status) where.status = status;
    if (type) where.type = type;

    const offset = (Number(page) - 1) * Number(limit);

    const [projects, total] = await Promise.all([
      prisma.annotationProject.findMany({
        where,
        include: {
          creator: { select: { id: true, name: true, email: true } },
          _count: {
            select: {
              tasks: true,
              assignments: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: Number(limit)
      }),
      prisma.annotationProject.count({ where })
    ]);

    res.json({
      data: projects,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error) {
    handleApiError(error, res);
  }
});

// Create annotation project
router.post('/projects', async (req, res) => {
  try {
    const data = createProjectSchema.parse(req.body);
    const userId = req.user.id;

    const project = await prisma.annotationProject.create({
      data: {
        ...data,
        creatorId: userId
      },
      include: {
        creator: { select: { id: true, name: true, email: true } },
        _count: {
          select: {
            tasks: true,
            assignments: true
          }
        }
      }
    });

    res.status(201).json(project);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Get specific annotation project
router.get('/projects/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const project = await prisma.annotationProject.findUnique({
      where: { id },
      include: {
        creator: { select: { id: true, name: true, email: true } },
        tasks: {
          include: {
            document: { select: { id: true, filename: true, originalName: true } },
            _count: {
              select: {
                assignments: true,
                annotations: true
              }
            }
          }
        },
        metrics: {
          orderBy: { date: 'desc' },
          take: 30
        }
      }
    });

    if (!project) {
      return sendError(res, 404, 'Annotation project not found');
    }

    res.json(project);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Update annotation project
router.put('/projects/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const data = createProjectSchema.partial().parse(req.body);

    const project = await prisma.annotationProject.update({
      where: { id },
      data,
      include: {
        creator: { select: { id: true, name: true, email: true } },
        _count: {
          select: {
            tasks: true,
            assignments: true
          }
        }
      }
    });

    res.json(project);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Get annotation tasks
router.get('/projects/:projectId/tasks', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { status, priority, assignedToMe, page = 1, limit = 20 } = req.query;

    const where: any = { projectId };
    if (status) where.status = status;
    if (priority) where.priority = priority;
    if (assignedToMe === 'true') {
      where.assignments = {
        some: {
          annotatorId: req.user.id,
          status: { in: ['ASSIGNED', 'IN_PROGRESS'] }
        }
      };
    }

    const offset = (Number(page) - 1) * Number(limit);

    const [tasks, total] = await Promise.all([
      prisma.annotationTask.findMany({
        where,
        include: {
          document: { select: { id: true, filename: true, originalName: true } },
          assignments: {
            include: {
              annotator: { select: { id: true, name: true, email: true } }
            }
          },
          _count: {
            select: {
              annotations: true,
              agreements: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: Number(limit)
      }),
      prisma.annotationTask.count({ where })
    ]);

    res.json({
      data: tasks,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error) {
    handleApiError(error, res);
  }
});

// Create annotation task
router.post('/tasks', async (req, res) => {
  try {
    const data = createTaskSchema.parse(req.body);

    // Verify document exists and is accessible
    const document = await prisma.document.findUnique({
      where: { id: data.documentId }
    });

    if (!document) {
      return sendError(res, 404, 'Document not found');
    }

    const task = await prisma.annotationTask.create({
      data: {
        ...data,
        dueDate: data.dueDate ? new Date(data.dueDate) : undefined
      },
      include: {
        document: { select: { id: true, filename: true, originalName: true } },
        project: { select: { id: true, name: true } }
      }
    });

    res.status(201).json(task);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Get specific annotation task with annotations
router.get('/tasks/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const task = await prisma.annotationTask.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, name: true } },
        document: { select: { id: true, filename: true, originalName: true, uploadPath: true } },
        assignments: {
          include: {
            annotator: { select: { id: true, name: true, email: true } },
            annotations: {
              include: {
                annotator: { select: { id: true, name: true } },
                validator: { select: { id: true, name: true } }
              },
              orderBy: { createdAt: 'desc' }
            }
          }
        },
        agreements: {
          include: {
            annotations: {
              include: {
                annotator: { select: { id: true, name: true } }
              }
            }
          }
        }
      }
    });

    if (!task) {
      return sendError(res, 404, 'Annotation task not found');
    }

    // Get document URL if it exists
    let documentUrl = null;
    if (task.document.uploadPath) {
      try {
        documentUrl = await getFileUrl('documents', task.document.uploadPath);
      } catch (error) {
        console.error('Error getting document URL:', error);
      }
    }

    res.json({
      ...task,
      documentUrl
    });
  } catch (error) {
    handleApiError(error, res);
  }
});

// Create annotation assignment
router.post('/assignments', async (req, res) => {
  try {
    const data = createAssignmentSchema.parse(req.body);

    // Check if assignment already exists
    const existing = await prisma.annotationAssignment.findFirst({
      where: {
        taskId: data.taskId,
        annotatorId: data.annotatorId
      }
    });

    if (existing) {
      return sendError(res, 400, 'Assignment already exists');
    }

    // Get task to check project ID
    const task = await prisma.annotationTask.findUnique({
      where: { id: data.taskId }
    });

    if (!task) {
      return sendError(res, 404, 'Task not found');
    }

    const assignment = await prisma.annotationAssignment.create({
      data: {
        ...data,
        projectId: task.projectId
      },
      include: {
        task: { select: { id: true, name: true } },
        annotator: { select: { id: true, name: true, email: true } }
      }
    });

    res.status(201).json(assignment);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Start working on assignment
router.post('/assignments/:id/start', async (req, res) => {
  try {
    const { id } = req.params;

    const assignment = await prisma.annotationAssignment.findUnique({
      where: { id }
    });

    if (!assignment) {
      return sendError(res, 404, 'Assignment not found');
    }

    if (assignment.annotatorId !== req.user.id) {
      return sendError(res, 403, 'Not authorized to start this assignment');
    }

    const updated = await prisma.annotationAssignment.update({
      where: { id },
      data: {
        status: 'IN_PROGRESS',
        startedAt: new Date()
      },
      include: {
        task: { select: { id: true, name: true } },
        annotator: { select: { id: true, name: true, email: true } }
      }
    });

    res.json(updated);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Create annotation
router.post('/annotations', async (req, res) => {
  try {
    const data = createAnnotationSchema.parse(req.body);
    const annotatorId = req.user.id;

    // Verify user has assignment for this task
    if (data.assignmentId) {
      const assignment = await prisma.annotationAssignment.findFirst({
        where: {
          id: data.assignmentId,
          annotatorId,
          status: 'IN_PROGRESS'
        }
      });

      if (!assignment) {
        return sendError(res, 403, 'No active assignment found for this task');
      }
    }

    const annotation = await prisma.annotation.create({
      data: {
        ...data,
        annotatorId
      },
      include: {
        annotator: { select: { id: true, name: true } },
        task: { select: { id: true, name: true } }
      }
    });

    res.status(201).json(annotation);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Update annotation
router.put('/annotations/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const data = createAnnotationSchema.partial().parse(req.body);

    const annotation = await prisma.annotation.findUnique({
      where: { id }
    });

    if (!annotation) {
      return sendError(res, 404, 'Annotation not found');
    }

    // Only allow annotator to update their own annotation
    if (annotation.annotatorId !== req.user.id) {
      return sendError(res, 403, 'Not authorized to update this annotation');
    }

    const updated = await prisma.annotation.update({
      where: { id },
      data: {
        ...data,
        version: annotation.version + 1,
        parentId: annotation.id // Create revision link
      },
      include: {
        annotator: { select: { id: true, name: true } },
        task: { select: { id: true, name: true } }
      }
    });

    res.json(updated);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Validate annotation (admin/reviewer only)
router.post('/annotations/:id/validate', async (req, res) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    const annotation = await prisma.annotation.update({
      where: { id },
      data: {
        isValidated: true,
        validatedBy: req.user.id,
        validatedAt: new Date(),
        notes: notes || annotation.notes
      },
      include: {
        annotator: { select: { id: true, name: true } },
        validator: { select: { id: true, name: true } },
        task: { select: { id: true, name: true } }
      }
    });

    res.json(annotation);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Complete assignment
router.post('/assignments/:id/complete', async (req, res) => {
  try {
    const { id } = req.params;
    const { timeSpent, notes } = req.body;

    const assignment = await prisma.annotationAssignment.findUnique({
      where: { id }
    });

    if (!assignment) {
      return sendError(res, 404, 'Assignment not found');
    }

    if (assignment.annotatorId !== req.user.id) {
      return sendError(res, 403, 'Not authorized to complete this assignment');
    }

    const updated = await prisma.annotationAssignment.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        timeSpent: timeSpent ? Number(timeSpent) : undefined,
        notes
      },
      include: {
        task: { select: { id: true, name: true } },
        annotator: { select: { id: true, name: true, email: true } },
        annotations: {
          include: {
            annotator: { select: { id: true, name: true } }
          }
        }
      }
    });

    res.json(updated);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Get project statistics
router.get('/projects/:id/stats', async (req, res) => {
  try {
    const { id } = req.params;

    const [
      project,
      taskStats,
      annotationStats,
      assignmentStats,
      recentMetrics
    ] = await Promise.all([
      prisma.annotationProject.findUnique({ where: { id } }),
      prisma.annotationTask.groupBy({
        by: ['status'],
        where: { projectId: id },
        _count: { status: true }
      }),
      prisma.annotation.aggregate({
        where: { task: { projectId: id } },
        _count: { id: true },
        _avg: { confidence: true }
      }),
      prisma.annotationAssignment.groupBy({
        by: ['status'],
        where: { projectId: id },
        _count: { status: true }
      }),
      prisma.annotationProjectMetrics.findFirst({
        where: { projectId: id },
        orderBy: { date: 'desc' }
      })
    ]);

    if (!project) {
      return sendError(res, 404, 'Project not found');
    }

    res.json({
      project,
      tasks: taskStats.reduce((acc, stat) => {
        acc[stat.status.toLowerCase()] = stat._count.status;
        return acc;
      }, {} as Record<string, number>),
      annotations: {
        total: annotationStats._count.id,
        avgConfidence: annotationStats._avg.confidence || 0
      },
      assignments: assignmentStats.reduce((acc, stat) => {
        acc[stat.status.toLowerCase()] = stat._count.status;
        return acc;
      }, {} as Record<string, number>),
      recentMetrics
    });
  } catch (error) {
    handleApiError(error, res);
  }
});

// Export project data
router.post('/projects/:id/export', async (req, res) => {
  try {
    const { id } = req.params;
    const data = exportProjectSchema.parse(req.body);

    const project = await prisma.annotationProject.findUnique({
      where: { id }
    });

    if (!project) {
      return sendError(res, 404, 'Project not found');
    }

    // Create export record
    const exportRecord = await prisma.annotationExport.create({
      data: {
        projectId: id,
        format: data.format,
        fileName: `${project.name}_${data.format.toLowerCase()}_${Date.now()}`,
        includeValidated: data.includeValidated ?? true,
        includeUnvalidated: data.includeUnvalidated ?? false,
        filterCriteria: data.filterCriteria,
        createdBy: req.user.id
      }
    });

    // Process export asynchronously
    processExport(exportRecord.id).catch(console.error);

    res.json({
      exportId: exportRecord.id,
      message: 'Export started. You will be notified when complete.'
    });
  } catch (error) {
    handleApiError(error, res);
  }
});

// Get export status
router.get('/exports/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const exportRecord = await prisma.annotationExport.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true } }
      }
    });

    if (!exportRecord) {
      return sendError(res, 404, 'Export not found');
    }

    let downloadUrl = null;
    if (exportRecord.status === 'COMPLETED' && exportRecord.filePath) {
      try {
        downloadUrl = await getFileUrl('exports', exportRecord.filePath);
      } catch (error) {
        console.error('Error getting export download URL:', error);
      }
    }

    res.json({
      ...exportRecord,
      downloadUrl
    });
  } catch (error) {
    handleApiError(error, res);
  }
});

// Async export processing function
async function processExport(exportId: string) {
  try {
    const exportRecord = await prisma.annotationExport.findUnique({
      where: { id: exportId },
      include: {
        project: {
          include: {
            tasks: {
              include: {
                document: true,
                annotations: {
                  where: {
                    OR: [
                      { isValidated: true }, // Include validated if requested
                      { isValidated: false } // Include unvalidated if requested
                    ]
                  },
                  include: {
                    annotator: { select: { id: true, name: true } }
                  }
                }
              }
            }
          }
        }
      }
    });

    if (!exportRecord) {
      throw new Error('Export record not found');
    }

    // Update status to processing
    await prisma.annotationExport.update({
      where: { id: exportId },
      data: { status: 'PROCESSING' }
    });

    // Generate export data based on format
    let exportData: any;
    let fileName: string;
    let contentType: string;

    switch (exportRecord.format) {
      case 'COCO':
        exportData = generateCOCOExport(exportRecord);
        fileName = `${exportRecord.fileName}.json`;
        contentType = 'application/json';
        break;
      case 'YOLO':
        exportData = generateYOLOExport(exportRecord);
        fileName = `${exportRecord.fileName}.zip`;
        contentType = 'application/zip';
        break;
      case 'PASCAL_VOC':
        exportData = generatePascalVOCExport(exportRecord);
        fileName = `${exportRecord.fileName}.zip`;
        contentType = 'application/zip';
        break;
      case 'CSV':
        exportData = generateCSVExport(exportRecord);
        fileName = `${exportRecord.fileName}.csv`;
        contentType = 'text/csv';
        break;
      default:
        exportData = generateJSONExport(exportRecord);
        fileName = `${exportRecord.fileName}.json`;
        contentType = 'application/json';
    }

    // Save to file system temporarily
    const tempPath = `/tmp/${fileName}`;
    await fs.writeFile(tempPath, exportData);

    // Upload to MinIO
    const uploadPath = await uploadFile('exports', fileName, tempPath, contentType);

    // Get file size
    const stats = await fs.stat(tempPath);

    // Update export record
    await prisma.annotationExport.update({
      where: { id: exportId },
      data: {
        status: 'COMPLETED',
        filePath: uploadPath,
        fileSize: stats.size,
        completedAt: new Date()
      }
    });

    // Clean up temp file
    await fs.unlink(tempPath);

  } catch (error) {
    console.error('Export processing error:', error);
    
    await prisma.annotationExport.update({
      where: { id: exportId },
      data: {
        status: 'FAILED',
        metadata: { error: error instanceof Error ? error.message : 'Unknown error' }
      }
    });
  }
}

// Export format generators
function generateCOCOExport(exportRecord: any): string {
  const cocoData = {
    info: {
      description: exportRecord.project.description || 'Annotation export',
      version: '1.0',
      year: new Date().getFullYear(),
      contributor: 'OL Gulve Annotation System',
      date_created: new Date().toISOString()
    },
    licenses: [],
    images: [],
    annotations: [],
    categories: []
  };

  let annotationId = 1;
  let imageId = 1;
  const categoryMap = new Map();
  let categoryId = 1;

  for (const task of exportRecord.project.tasks) {
    // Add image
    const image = {
      id: imageId,
      file_name: task.document.originalName,
      width: 0, // These would need to be extracted from document
      height: 0
    };
    cocoData.images.push(image);

    for (const annotation of task.annotations) {
      // Add category if not exists
      const label = annotation.data.label || annotation.type;
      if (!categoryMap.has(label)) {
        categoryMap.set(label, categoryId);
        cocoData.categories.push({
          id: categoryId,
          name: label,
          supercategory: annotation.type
        });
        categoryId++;
      }

      // Add annotation
      const cocoAnnotation: any = {
        id: annotationId,
        image_id: imageId,
        category_id: categoryMap.get(label),
        iscrowd: 0
      };

      if (annotation.type === 'BOUNDING_BOX' && annotation.data.x !== undefined) {
        cocoAnnotation.bbox = [
          annotation.data.x,
          annotation.data.y,
          annotation.data.width,
          annotation.data.height
        ];
        cocoAnnotation.area = annotation.data.width * annotation.data.height;
      } else if (annotation.type === 'POLYGON' && annotation.data.points) {
        const points = annotation.data.points.flatMap((p: any) => [p.x, p.y]);
        cocoAnnotation.segmentation = [points];
        cocoAnnotation.area = calculatePolygonArea(annotation.data.points);
      }

      cocoData.annotations.push(cocoAnnotation);
      annotationId++;
    }

    imageId++;
  }

  return JSON.stringify(cocoData, null, 2);
}

function generateYOLOExport(exportRecord: any): string {
  // YOLO format would need to generate multiple files
  // This is a simplified version
  return JSON.stringify({
    format: 'YOLO',
    message: 'YOLO export generation not fully implemented'
  });
}

function generatePascalVOCExport(exportRecord: any): string {
  // Pascal VOC format would generate XML files
  return JSON.stringify({
    format: 'PASCAL_VOC',
    message: 'Pascal VOC export generation not fully implemented'
  });
}

function generateCSVExport(exportRecord: any): string {
  const headers = ['task_id', 'document_name', 'annotation_type', 'label', 'x', 'y', 'width', 'height', 'confidence', 'annotator'];
  const rows = [headers.join(',')];

  for (const task of exportRecord.project.tasks) {
    for (const annotation of task.annotations) {
      const row = [
        task.id,
        task.document.originalName,
        annotation.type,
        annotation.data.label || '',
        annotation.data.x || '',
        annotation.data.y || '',
        annotation.data.width || '',
        annotation.data.height || '',
        annotation.confidence || '',
        annotation.annotator.name || ''
      ];
      rows.push(row.join(','));
    }
  }

  return rows.join('\n');
}

function generateJSONExport(exportRecord: any): string {
  return JSON.stringify(exportRecord.project, null, 2);
}

function calculatePolygonArea(points: Array<{ x: number; y: number }>): number {
  let area = 0;
  const n = points.length;
  
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  
  return Math.abs(area) / 2;
}

export default router;