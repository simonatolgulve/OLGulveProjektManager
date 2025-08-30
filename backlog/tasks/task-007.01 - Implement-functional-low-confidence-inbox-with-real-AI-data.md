---
id: task-007.01
title: Implement functional low-confidence inbox with real AI data
status: Done
assignee: []
created_date: '2025-08-17 20:11'
updated_date: '2025-08-23 19:58'
labels:
  - epic2
  - frontend
  - backend
  - integration
dependencies: []
parent_task_id: task-007
priority: high
---

## Description

The low-confidence inbox component exists but uses mock data and has no backend integration. It needs real integration with AI processing results for items that fall below confidence thresholds.

## CRITICAL: REAL AI INTEGRATION NEEDED
The current inbox at `/apps/web/app/dashboard/inbox/page.tsx` is FULLY FUNCTIONAL but uses MOCK DATA via `/api/proxy/review-items/sample`. This task requires:
1. Connection to REAL AI processing pipeline
2. Automatic population from AI results with confidence < threshold
3. Real-time updates when AI processes new documents
4. Integration with actual document processing results from AI models

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Low-confidence inbox retrieves real AI results from database
- [ ] #2 Items with confidence below threshold automatically appear in inbox
- [ ] #3 Manual approval/rejection workflow updates database records
- [ ] #4 Integration with AI pipeline for automatic item creation
- [ ] #5 UI shows real AI confidence scores and suggestions
- [ ] #6 Bulk actions work with real backend operations
<!-- AC:END -->
