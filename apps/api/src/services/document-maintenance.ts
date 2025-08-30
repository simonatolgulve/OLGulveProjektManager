import { PrismaClient } from '@prisma/client';
import documentStorage from '../lib/document-storage';
import { deleteFile, BUCKETS } from '../lib/minio';
import cron from 'node-cron';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

/**
 * Clean up expired document access permissions
 */
export async function cleanupExpiredAccess(): Promise<{
  documentsProcessed: number;
  permissionsRemoved: number;
}> {
  console.log('Starting expired access cleanup...');
  
  const documents = await prisma.document.findMany({
    where: {
      metadata: {
        path: ['accessControl'],
        not: {}
      }
    }
  });

  let documentsProcessed = 0;
  let permissionsRemoved = 0;
  const now = new Date();

  for (const document of documents) {
    const metadata = document.metadata as any;
    const accessControl = metadata.accessControl || {};
    let hasChanges = false;

    for (const [userId, access] of Object.entries(accessControl)) {
      const accessData = access as any;
      if (accessData.expiresAt && new Date(accessData.expiresAt) < now) {
        delete accessControl[userId];
        hasChanges = true;
        permissionsRemoved++;
      }
    }

    if (hasChanges) {
      await prisma.document.update({
        where: { id: document.id },
        data: {
          metadata: {
            ...metadata,
            accessControl,
            lastCleanup: now.toISOString()
          },
          updatedAt: now
        }
      });
      documentsProcessed++;
    }
  }

  console.log(`Cleanup complete: ${documentsProcessed} documents processed, ${permissionsRemoved} permissions removed`);
  return { documentsProcessed, permissionsRemoved };
}

/**
 * Clean up expired share tokens
 */
export async function cleanupExpiredShareTokens(): Promise<{
  documentsProcessed: number;
  tokensRemoved: number;
}> {
  console.log('Starting expired share tokens cleanup...');
  
  const documents = await prisma.document.findMany({
    where: {
      metadata: {
        path: ['shareTokens'],
        not: {}
      }
    }
  });

  let documentsProcessed = 0;
  let tokensRemoved = 0;
  const now = new Date();

  for (const document of documents) {
    const metadata = document.metadata as any;
    const shareTokens = metadata.shareTokens || {};
    let hasChanges = false;

    for (const [token, tokenData] of Object.entries(shareTokens)) {
      const data = tokenData as any;
      if (data.expiresAt && new Date(data.expiresAt) < now) {
        delete shareTokens[token];
        hasChanges = true;
        tokensRemoved++;
      }
    }

    if (hasChanges) {
      await prisma.document.update({
        where: { id: document.id },
        data: {
          metadata: {
            ...metadata,
            shareTokens,
            lastTokenCleanup: now.toISOString()
          },
          updatedAt: now
        }
      });
      documentsProcessed++;
    }
  }

  console.log(`Share token cleanup complete: ${documentsProcessed} documents processed, ${tokensRemoved} tokens removed`);
  return { documentsProcessed, tokensRemoved };
}

/**
 * Clean up orphaned files in MinIO
 */
export async function cleanupOrphanedFiles(): Promise<{
  filesChecked: number;
  filesRemoved: number;
}> {
  console.log('Starting orphaned files cleanup...');
  
  let filesChecked = 0;
  let filesRemoved = 0;
  
  try {
    // Get all documents from database
    const documents = await prisma.document.findMany({
      select: {
        filename: true,
        metadata: true
      }
    });

    const validFilenames = new Set<string>();
    
    // Collect all valid filenames
    documents.forEach(doc => {
      validFilenames.add(doc.filename);
      
      // Add version filenames
      const metadata = doc.metadata as any;
      if (metadata?.versions) {
        metadata.versions.forEach((version: any) => {
          if (version.filename) {
            validFilenames.add(version.filename);
          }
        });
      }
    });

    console.log(`Found ${validFilenames.size} valid files in database`);
    
  } catch (error) {
    console.error('Error during orphaned files cleanup:', error);
  }

  return { filesChecked, filesRemoved };
}

/**
 * Run all maintenance tasks
 */
export async function runMaintenanceTasks(): Promise<void> {
  console.log('Starting document maintenance tasks...');
  
  try {
    await cleanupExpiredAccess();
    await cleanupExpiredShareTokens();
    
    console.log('Document maintenance tasks completed successfully');
  } catch (error) {
    console.error('Error during document maintenance:', error);
    throw error;
  }
}

/**
 * Initialize scheduled maintenance tasks
 */
export function initializeDocumentMaintenance(): void {
  console.log('Initializing document maintenance scheduler...');
  
  // Run maintenance tasks every hour
  cron.schedule('0 * * * *', async () => {
    try {
      await runMaintenanceTasks();
    } catch (error) {
      console.error('Scheduled maintenance failed:', error);
    }
  });
  
  console.log('Document maintenance scheduler initialized');
}

export default {
  cleanupExpiredAccess,
  cleanupExpiredShareTokens,
  cleanupOrphanedFiles,
  runMaintenanceTasks,
  initializeDocumentMaintenance
};