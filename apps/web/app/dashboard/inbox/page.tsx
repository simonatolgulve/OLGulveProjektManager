'use client';

import React from 'react';
import { LowConfidenceInbox } from '../../../components/inbox';

/**
 * Enhanced Low-Confidence Inbox Page - Task 007.01
 * 
 * This page provides a comprehensive interface for reviewing and managing
 * low-confidence AI results from the document processing pipeline.
 * 
 * Features:
 * - Real-time AI processing status monitoring
 * - Interactive document viewer with AI overlay visualization
 * - Configurable confidence thresholds
 * - Bulk operations for efficient review
 * - Real-time updates via API integration
 * - Approval workflow with user feedback
 */
export default function InboxPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <LowConfidenceInbox />
    </div>
  );
}