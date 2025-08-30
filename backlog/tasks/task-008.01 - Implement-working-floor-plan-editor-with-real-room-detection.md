---
id: task-008.01
title: Implement working floor plan editor with real room detection
status: Done
assignee: []
created_date: '2025-08-17 20:11'
updated_date: '2025-08-23 19:58'
labels:
  - epic3
  - frontend
  - ai-integration
  - critical
dependencies: []
parent_task_id: task-008
priority: high
---

## Description

The floor plan editor currently has placeholder code only. It needs to integrate with AI room detection results and provide interactive editing capabilities for room boundaries and properties.

## CRITICAL: REAL AI ROOM DETECTION NEEDED
The current floor plan editor at `/apps/web/components/plans/FloorPlanEditor.tsx` is a COMPLETE DRAWING TOOL using Fabric.js but has NO AI INTEGRATION. This task requires:
1. Connection to REAL AI room detection models (YOLOv8 or similar)
2. Automatic room boundary detection from uploaded floor plans
3. AI-suggested room types and measurements
4. Integration with the AI processing pipeline to receive detection results
5. Ability to correct/adjust AI-detected rooms

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Floor plan editor loads real room detection results from AI pipeline
- [ ] #2 Interactive editing of room boundaries using Konva canvas
- [ ] #3 Room properties can be edited and saved to database
- [ ] #4 Integration with estimation system for room measurements
- [ ] #5 Undo/redo functionality for editing operations
- [ ] #6 Export functionality for updated floor plans
<!-- AC:END -->
