import { PrismaClient } from '@prisma/client';
import { uploadFile, deleteFile, getFileUrl, downloadFile, BUCKETS } from './minio';
import sharp from 'sharp';
import crypto from 'crypto';
import path from 'path';
import { prisma } from 'prisma';

// Using singleton prisma instance from lib/prisma

export interface DocumentVersion {
  version: number;
  filename: string;
  uploadedAt: string;
  fileSize: number;
  changelog?: string;
  archivedAt?: string;
  originalName?: string;
}

export interface DocumentAccessControl {
  [userId: string]: {
    permissions: string[];
    role: string;
    grantedAt: string;
    expiresAt?: string;
  };
}

export interface DocumentMetadata {
  currentVersion?: number;
  versions?: DocumentVersion[];
  accessControl?: DocumentAccessControl;
  preview_small?: string;
  preview_medium?: string;
  preview_large?: string;
  processedImagePath?: string;
  analysisResults?: {
    totalArea: number;
    roomCount: number;
    detectedMaterials: string[];
    confidence?: number;
  };
  lastAccessUpdate?: string;
  bulkUpdatedAt?: string;
  reprocessedAt?: string;
  [key: string]: any;
}

/**
 * Generate multiple preview sizes for a document
 */
export async function generateDocumentPreviews(
  documentId: string | null,
  originalBuffer: Buffer,
  mimeType: string
): Promise<{ [size: string]: string }> {
  if (!mimeType.startsWith('image/')) {
    throw new Error('Preview generation only supported for image files');
  }

  const sizes = {
    small: { width: 150, height: 200 },
    medium: { width: 300, height: 400 },
    large: { width: 600, height: 800 }
  };

  const previews: { [size: string]: string } = {};

  for (const [sizeName, dimensions] of Object.entries(sizes)) {
    const previewBuffer = await sharp(originalBuffer)
      .resize(dimensions.width, dimensions.height, { 
        fit: 'inside',
        withoutEnlargement: true 
      })
      .jpeg({ quality: 85 })
      .toBuffer();

    const previewFilename = `${documentId || 'temp'}_preview_${sizeName}.jpg`;
    
    await uploadFile(
      BUCKETS.PROCESSED_IMAGES,
      previewFilename,
      previewBuffer,
      {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=86400',
        'Document-Id': documentId,
        'Preview-Size': sizeName
      }
    );

    previews[`preview_${sizeName}`] = previewFilename;
  }

  return previews;
}

/**
 * Create a new document version
 */
export async function createDocumentVersion(
  documentId: string,
  fileBuffer: Buffer,
  originalName: string,
  mimeType: string,
  changelog?: string
): Promise<{ document: any; version: number }> {
  const document = await prisma.document.findUnique({
    where: { id: documentId }
  });

  if (!document) {
    throw new Error('Document not found');
  }

  const metadata = (document.metadata as DocumentMetadata) || {};
  const currentVersion = metadata.currentVersion || 1;
  const newVersion = currentVersion + 1;

  // Generate new filename
  const timestamp = Date.now();
  const fileExtension = path.extname(originalName);
  const baseName = path.basename(originalName, fileExtension);
  const objectName = `${document.projectId}/${timestamp}-v${newVersion}-${baseName}${fileExtension}`;

  // Upload new version
  await uploadFile(
    BUCKETS.DOCUMENTS,
    objectName,
    fileBuffer,
    {
      'Content-Type': mimeType,
      'Original-Name': originalName,
      'Version': newVersion.toString(),
      'Document-Id': documentId
    }
  );

  // Archive current version
  const versions = metadata.versions || [];
  versions.push({
    version: currentVersion,
    filename: document.filename,
    uploadedAt: document.createdAt.toISOString(),
    fileSize: document.fileSize,
    originalName: document.originalName,
    changelog: metadata.changelog || 'Previous version',
    archivedAt: new Date().toISOString()
  });

  // Update document
  const updatedDocument = await prisma.document.update({
    where: { id: documentId },
    data: {
      filename: objectName,
      originalName,
      fileSize: fileBuffer.length,
      mimeType,
      status: 'PENDING', // Reset for reprocessing
      metadata: {
        ...metadata,
        currentVersion: newVersion,
        changelog: changelog || `Version ${newVersion}`,
        versions: versions as any,
        lastVersionUpload: new Date().toISOString()
      } as any,
      updatedAt: new Date()
    }
  });

  return { document: updatedDocument, version: newVersion };
}

/**
 * Check if user has access to document
 */
export function checkDocumentAccess(
  metadata: DocumentMetadata,
  userId: string,
  requiredPermission: string
): boolean {
  const accessControl = metadata.accessControl;
  
  if (!accessControl || !accessControl[userId]) {
    return false; // No access granted
  }

  const userAccess = accessControl[userId];
  
  // Check if access has expired
  if (userAccess.expiresAt && new Date(userAccess.expiresAt) < new Date()) {
    return false;
  }

  // Check permissions
  return userAccess.permissions.includes(requiredPermission) || 
         userAccess.permissions.includes('admin');
}

/**
 * Grant document access to user
 */
export async function grantDocumentAccess(
  documentId: string,
  userId: string,
  permissions: string[],
  role: string = 'read',
  expiresAt?: string
): Promise<void> {
  const document = await prisma.document.findUnique({
    where: { id: documentId }
  });

  if (!document) {
    throw new Error('Document not found');
  }

  const metadata = (document.metadata as DocumentMetadata) || {};
  const accessControl = metadata.accessControl || {};

  accessControl[userId] = {
    permissions,
    role,
    grantedAt: new Date().toISOString(),
    expiresAt
  };

  await prisma.document.update({
    where: { id: documentId },
    data: {
      metadata: {
        ...metadata,
        accessControl: accessControl as any,
        lastAccessUpdate: new Date().toISOString()
      } as any,
      updatedAt: new Date()
    }
  });
}

/**
 * Revoke document access from user
 */
export async function revokeDocumentAccess(
  documentId: string,
  userId: string
): Promise<void> {
  const document = await prisma.document.findUnique({
    where: { id: documentId }
  });

  if (!document) {
    throw new Error('Document not found');
  }

  const metadata = (document.metadata as DocumentMetadata) || {};
  const accessControl = metadata.accessControl || {};

  delete accessControl[userId];

  await prisma.document.update({
    where: { id: documentId },
    data: {
      metadata: {
        ...metadata,
        accessControl: accessControl as any,
        lastAccessUpdate: new Date().toISOString()
      } as any,
      updatedAt: new Date()
    }
  });
}

/**
 * Clean up expired access permissions
 */
export async function cleanupExpiredAccess(): Promise<void> {
  const documents = await prisma.document.findMany({
    where: {
      metadata: {
        path: ['accessControl'],
        not: {}
      }
    }
  });

  const now = new Date();
  
  for (const document of documents) {
    const metadata = document.metadata as DocumentMetadata;
    const accessControl = metadata.accessControl || {};
    let hasChanges = false;

    for (const [userId, access] of Object.entries(accessControl)) {
      if (access.expiresAt && new Date(access.expiresAt) < now) {
        delete accessControl[userId];
        hasChanges = true;
      }
    }

    if (hasChanges) {
      await prisma.document.update({
        where: { id: document.id },
        data: {
          metadata: {
            ...metadata,
            accessControl: accessControl as any,
            lastCleanup: now.toISOString()
          } as any,
          updatedAt: now
        }
      });
    }
  }
}

/**
 * Generate document hash for integrity checking
 */
export function generateDocumentHash(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Validate document integrity
 */
export async function validateDocumentIntegrity(
  documentId: string
): Promise<{ valid: boolean; expectedHash?: string; actualHash?: string }> {
  const document = await prisma.document.findUnique({
    where: { id: documentId }
  });

  if (!document) {
    throw new Error('Document not found');
  }

  const metadata = document.metadata as DocumentMetadata;
  const expectedHash = metadata.fileHash;

  if (!expectedHash) {
    return { valid: false }; // No hash stored for comparison
  }

  try {
    const fileBuffer = await downloadFile(BUCKETS.DOCUMENTS, document.filename);
    const actualHash = generateDocumentHash(fileBuffer);
    
    return {
      valid: expectedHash === actualHash,
      expectedHash,
      actualHash
    };
  } catch (error) {
    console.error('Failed to validate document integrity:', error);
    return { valid: false };
  }
}

/**
 * Get document storage statistics
 */
export async function getDocumentStorageStats(): Promise<{
  totalDocuments: number;
  totalSize: number;
  avgSize: number;
  byStatus: Record<string, number>;
  byProject: Record<string, number>;
  versionsCount: number;
}> {
  const totalDocuments = await prisma.document.count();
  
  const sizeAggregate = await prisma.document.aggregate({
    _sum: { fileSize: true },
    _avg: { fileSize: true }
  });

  const statusGroups = await prisma.document.groupBy({
    by: ['status'],
    _count: { id: true }
  });

  const projectGroups = await prisma.document.groupBy({
    by: ['projectId'],
    _count: { id: true }
  });

  // Count versions by examining metadata
  const documentsWithVersions = await prisma.document.findMany({
    where: {
      metadata: {
        path: ['versions'],
        not: null
      }
    },
    select: {
      metadata: true
    }
  });

  let versionsCount = 0;
  documentsWithVersions.forEach(doc => {
    const metadata = doc.metadata as DocumentMetadata;
    if (metadata.versions) {
      versionsCount += metadata.versions.length;
    }
  });

  return {
    totalDocuments,
    totalSize: sizeAggregate._sum.fileSize || 0,
    avgSize: sizeAggregate._avg.fileSize || 0,
    byStatus: statusGroups.reduce((acc, group) => {
      acc[group.status] = group._count.id;
      return acc;
    }, {} as Record<string, number>),
    byProject: projectGroups.reduce((acc, group) => {
      if (group.projectId) {
        acc[group.projectId] = group._count.id;
      }
      return acc;
    }, {} as Record<string, number>),
    versionsCount
  };
}

/**
 * Get document with full metadata
 */
export async function getDocumentWithMetadata(documentId: string) {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          status: true,
          userId: true
        }
      }
    }
  });

  if (!document) {
    throw new Error('Document not found');
  }

  return document;
}

/**
 * Upload document with enhanced metadata
 */
export async function uploadDocumentWithMetadata(
  projectId: string,
  file: Express.Multer.File,
  additionalMetadata?: Record<string, any>
) {
  // Verify project exists
  const project = await prisma.project.findUnique({
    where: { id: projectId }
  });

  if (!project) {
    throw new Error('Project not found');
  }

  // Generate unique object name
  const timestamp = Date.now();
  const sanitizedName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
  const objectName = `${projectId}/${timestamp}-${sanitizedName}`;

  // Calculate file hash
  const fileHash = generateDocumentHash(file.buffer);

  // Upload to MinIO
  await uploadFile(
    BUCKETS.DOCUMENTS,
    objectName,
    file.buffer,
    {
      'Content-Type': file.mimetype,
      'Original-Name': file.originalname,
      'Project-Id': projectId,
      'File-Hash': fileHash
    }
  );

  // Create comprehensive metadata
  const metadata: DocumentMetadata = {
    currentVersion: 1,
    uploadedAt: new Date().toISOString(),
    originalSize: file.size,
    bucket: BUCKETS.DOCUMENTS,
    contentType: file.mimetype,
    fileHash,
    ...additionalMetadata
  };

  // Generate previews for images
  if (file.mimetype.startsWith('image/')) {
    try {
      const previews = await generateDocumentPreviews(null, file.buffer, file.mimetype);
      Object.assign(metadata, previews);
    } catch (error) {
      console.warn('Failed to generate previews:', error);
    }
  }

  // Create database record
  const document = await prisma.document.create({
    data: {
      projectId,
      filename: objectName,
      originalName: file.originalname,
      mimeType: file.mimetype,
      fileSize: file.size,
      status: 'PENDING',
      uploadPath: `${BUCKETS.DOCUMENTS}/${objectName}`,
      metadata
    }
  });

  return document;
}

export default {
  generateDocumentPreviews,
  createDocumentVersion,
  checkDocumentAccess,
  grantDocumentAccess,
  revokeDocumentAccess,
  cleanupExpiredAccess,
  generateDocumentHash,
  validateDocumentIntegrity,
  getDocumentStorageStats,
  getDocumentWithMetadata,
  uploadDocumentWithMetadata
};