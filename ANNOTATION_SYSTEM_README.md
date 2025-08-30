# Data Labeling and Annotation System - Task 047 Implementation

## Overview

This comprehensive data labeling and annotation system provides a complete solution for manually annotating floor plans, documents, and other visual data to improve AI model accuracy. The system implements all requirements from Task 047 including web interfaces, active learning, multi-annotator agreement tracking, quality control, and export capabilities.

## Architecture

### Backend (API)
- **Location**: `/apps/api/src/routes/annotations.ts`
- **Framework**: Express.js with TypeScript
- **Database**: PostgreSQL with Prisma ORM
- **Features**:
  - RESTful API endpoints for all annotation operations
  - Multi-annotator workflow management
  - Active learning integration
  - Export to COCO, YOLO, Pascal VOC, CSV, JSON formats
  - Quality control and validation
  - Inter-annotator agreement tracking

### Frontend (Web)
- **Location**: `/apps/web/app/dashboard/annotation/`
- **Framework**: Next.js 15 with React 19
- **UI Library**: React Bootstrap
- **Canvas**: Konva.js for interactive annotation
- **Features**:
  - Canvas-based image annotation
  - Multiple annotation tools (bounding boxes, polygons, points, lines, text, measurements)
  - Real-time collaboration
  - Keyboard shortcuts
  - Admin dashboard
  - Progress tracking and quality metrics

### Database Schema
- **Location**: `/apps/api/prisma/schema-annotation.prisma`
- **Models**:
  - `AnnotationProject` - Project management
  - `AnnotationTask` - Individual annotation tasks
  - `AnnotationAssignment` - Task assignments to annotators
  - `Annotation` - Individual annotations with revisions
  - `AnnotationAgreement` - Inter-annotator agreement tracking
  - `AnnotationProjectMetrics` - Performance and quality metrics
  - `AnnotationExport` - Export management

## Key Features

### 1. Web Interface for Manual Data Labeling
- **Canvas-based Annotation**: Interactive canvas using Konva.js for precise annotation
- **Multiple Annotation Types**:
  - Bounding boxes for room detection
  - Polygons for floor areas
  - Points for specific markers
  - Lines for measurements
  - Text annotations
  - Classifications
- **Keyboard Shortcuts**: 1-7 for tool selection, Delete for removal, Ctrl+Z/Y for undo/redo
- **Zoom and Pan**: Full navigation controls with zoom in/out and reset
- **Label Management**: Pre-defined labels for rooms, materials, etc.
- **Confidence Scoring**: Per-annotation confidence levels

### 2. Active Learning Integration
- **Uncertainty Sampling**: Identifies samples with low model confidence
- **Diversity Sampling**: Selects diverse samples for optimal training
- **Active Learning Dashboard**: Admin interface showing suggested annotations
- **Model Confidence Tracking**: Monitors AI model performance over time
- **Smart Task Prioritization**: Prioritizes tasks based on learning potential

### 3. Multi-Annotator Agreement Tracking
- **Inter-Annotator Agreement (IAA)**: Calculates agreement scores between annotators
- **Consensus Validation**: Requires multiple annotators for validation
- **Agreement Levels**: HIGH (>90%), MEDIUM (70-90%), LOW (50-70%), CONFLICT (<50%)
- **IoU Scoring**: Intersection over Union for spatial annotations
- **Conflict Resolution**: Identifies and flags conflicting annotations

### 4. Quality Control Mechanisms
- **Validation Workflow**: Multi-stage validation process
- **Quality Scoring**: Per-annotator and per-task quality metrics
- **Review System**: Admin review of low-confidence or conflicting annotations
- **Annotator Performance**: Tracks completion rates, time per task, quality scores
- **Outlier Detection**: Identifies annotations that deviate from consensus

### 5. Export Formats for Training Data
- **COCO Format**: Complete COCO JSON export with categories, images, annotations
- **YOLO Format**: YOLO text format for object detection
- **Pascal VOC**: XML format for computer vision tasks
- **CSV Export**: Simple tabular format for analysis
- **JSON Export**: Custom JSON format with full metadata
- **Filtered Exports**: Include/exclude validated/unvalidated annotations
- **Batch Processing**: Asynchronous export with status tracking

### 6. Labeling Workflow Management
- **Project Management**: Create and manage annotation projects by type
- **Task Assignment**: Assign specific tasks to annotators
- **Progress Tracking**: Real-time progress monitoring
- **Deadline Management**: Due dates and priority levels
- **Status Workflow**: PENDING → IN_PROGRESS → REVIEW → COMPLETED
- **Assignment Status**: ASSIGNED → IN_PROGRESS → COMPLETED/SKIPPED

### 7. Annotation Statistics Dashboard
- **Project Overview**: Tasks, assignments, completion rates
- **Annotator Performance**: Individual and team metrics
- **Quality Metrics**: Agreement scores, confidence levels, validation rates
- **Time Tracking**: Average time per task, throughput metrics
- **Active Learning Stats**: Uncertainty samples, diversity samples, model confidence
- **Export Management**: Track and download export files

## User Roles and Permissions

### Annotator
- Create and edit annotations
- View assigned tasks
- Complete assignments with time tracking
- Add notes and confidence scores

### Reviewer/Validator
- Validate annotations
- Review conflicts and low-confidence annotations
- Approve or reject annotations

### Admin
- Create and manage projects
- Assign tasks to annotators
- Monitor quality metrics
- Export training data
- Configure active learning parameters

## API Endpoints

### Projects
- `GET /api/annotations/projects` - List annotation projects
- `POST /api/annotations/projects` - Create new project
- `GET /api/annotations/projects/:id` - Get project details
- `PUT /api/annotations/projects/:id` - Update project
- `GET /api/annotations/projects/:id/stats` - Get project statistics

### Tasks
- `GET /api/annotations/projects/:projectId/tasks` - List tasks
- `POST /api/annotations/tasks` - Create task
- `GET /api/annotations/tasks/:id` - Get task details
- `PUT /api/annotations/tasks/:id` - Update task

### Assignments
- `POST /api/annotations/assignments` - Create assignment
- `POST /api/annotations/assignments/:id/start` - Start assignment
- `POST /api/annotations/assignments/:id/complete` - Complete assignment

### Annotations
- `POST /api/annotations/annotations` - Create annotation
- `PUT /api/annotations/annotations/:id` - Update annotation
- `DELETE /api/annotations/annotations/:id` - Delete annotation
- `POST /api/annotations/annotations/:id/validate` - Validate annotation

### Exports
- `POST /api/annotations/projects/:id/export` - Start export
- `GET /api/annotations/exports/:id` - Get export status

## Frontend Routes

### Main Dashboard
- `/dashboard/annotation` - Main annotation dashboard with project overview

### Annotation Interface
- `/dashboard/annotation/tasks/:id` - Interactive annotation canvas for specific task

### Admin Interface
- `/dashboard/annotation/admin` - Administrative dashboard for project and annotator management

## Installation and Setup

### 1. Database Migration
```bash
cd apps/api
npx prisma migrate dev --name add_annotation_system
```

### 2. Install Dependencies
```bash
# Backend dependencies already include required packages
# Frontend dependencies already include konva and react-konva
npm install
```

### 3. Environment Variables
Add to your `.env` files:
```
# API exports bucket
MINIO_EXPORTS_BUCKET=annotation-exports
```

### 4. Seed Data (Optional)
```bash
cd apps/api
npx ts-node prisma/seed-annotations.ts
```

## Configuration

### Active Learning Parameters
- **Uncertainty Threshold**: 0.8 (adjustable per project)
- **Diversity Sampling**: Based on feature similarity
- **Consensus Threshold**: 2-5 annotators (configurable)
- **Quality Score Weight**: Combines confidence and agreement

### Export Settings
- **Batch Size**: 1000 annotations per export
- **Timeout**: 10 minutes for large exports
- **Storage**: MinIO with signed URLs
- **Formats**: All major ML training formats supported

## Usage Examples

### Creating an Annotation Project
```typescript
const project = await fetch('/api/proxy/annotations/projects', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'Floor Plan Room Detection',
    type: 'FLOOR_PLAN',
    targetAccuracy: 0.95,
    consensusThreshold: 3
  })
});
```

### Annotation Data Structure
```json
{
  "type": "BOUNDING_BOX",
  "data": {
    "x": 100,
    "y": 150,
    "width": 200,
    "height": 100,
    "label": "Kitchen",
    "roomType": "Kitchen"
  },
  "confidence": 0.95,
  "notes": "Clear kitchen layout with island"
}
```

### Export Configuration
```json
{
  "format": "COCO",
  "includeValidated": true,
  "includeUnvalidated": false,
  "filterCriteria": {
    "minConfidence": 0.8,
    "annotationType": ["BOUNDING_BOX", "POLYGON"]
  }
}
```

## Performance Considerations

### Database Optimization
- Indexed queries on task status, annotator ID, creation date
- Paginated results for large datasets
- Efficient joins with proper foreign keys

### Frontend Performance
- Canvas virtualization for large images
- Optimistic updates for smooth interaction
- Debounced save operations
- Lazy loading of annotation data

### Export Performance
- Asynchronous processing with job queues
- Chunked data processing for large exports
- Cached export results
- Progress tracking and notifications

## Quality Assurance

### Testing
- Unit tests for annotation logic
- Integration tests for API endpoints
- E2E tests for annotation workflow
- Performance tests for large datasets

### Validation
- Input validation with Zod schemas
- Permission checks at API level
- Data consistency checks
- Export format validation

## Monitoring and Analytics

### Metrics Tracked
- Annotation throughput (annotations/day)
- Quality scores (inter-annotator agreement)
- Time per task by annotator
- Model confidence improvements
- Export success rates

### Alerts
- Low quality scores
- Missed deadlines
- Export failures
- System performance issues

## Future Enhancements

### Phase 2 Features
- Video annotation support
- Collaborative real-time annotation
- ML-assisted pre-annotations
- Custom annotation tools
- Advanced analytics and reporting

### Integration Opportunities
- Direct AI model training pipeline
- Version control for annotations
- Automated quality assessment
- Advanced active learning algorithms

## Support and Troubleshooting

### Common Issues
1. **Canvas not loading**: Check document URL and CORS settings
2. **Slow annotation**: Optimize image sizes and canvas rendering
3. **Export failures**: Check MinIO connection and storage space
4. **Permission errors**: Verify RBAC configuration

### Debug Mode
Enable debug logging with:
```typescript
// In annotation canvas component
const DEBUG = process.env.NODE_ENV === 'development';
```

This comprehensive annotation system provides a robust foundation for improving AI model accuracy through high-quality, manually labeled training data. The system is designed to be user-friendly for non-technical annotators while providing powerful admin tools for project management and quality control.