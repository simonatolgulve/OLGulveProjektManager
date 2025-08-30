# TASK 047: Data Labeling and Annotation Tools

**Status:** Todo  
**Priority:** High  
**Labels:** `status/todo`, `prio/high`

## Description (Why)
To train accurate computer vision models for floor plan analysis, we need high-quality labeled training data. This requires building sophisticated data labeling and annotation tools that enable efficient manual annotation, implement active learning for smart data selection, and provide quality control mechanisms to ensure data accuracy.

The system will support multiple annotator workflows, track inter-annotator agreement, and export training data in various formats needed for different ML frameworks. This infrastructure is essential for creating the large-scale datasets required for production-quality AI models.

## Acceptance Criteria (What)
- [ ] Web-based annotation interface for floor plan images is operational
- [ ] Support for multiple annotation types (bounding boxes, polygons, segmentation masks)
- [ ] Active learning system identifies most valuable samples for labeling
- [ ] Multi-annotator workflow with task assignment and progress tracking
- [ ] Inter-annotator agreement calculation and conflict resolution
- [ ] Quality control mechanisms with review and approval workflows
- [ ] Export capabilities for multiple training data formats (COCO, YOLO, Pascal VOC)
- [ ] Annotation statistics dashboard with progress metrics
- [ ] Integration with existing AI pipeline for continuous learning
- [ ] User management system with role-based permissions

## Implementation Plan (How)
1. Build web-based annotation interface
   1.1 Create React-based annotation tool with Konva.js for drawing
   1.2 Implement annotation types: bounding boxes, polygons, keypoints
   1.3 Add zoom, pan, and navigation controls for large images
   1.4 Build annotation history and undo/redo functionality

2. Implement active learning system
   2.1 Create uncertainty sampling algorithms
   2.2 Implement diversity-based sample selection
   2.3 Build query strategies for different model types
   2.4 Add feedback loop from model predictions to annotation queue

3. Design multi-annotator workflow system
   3.1 Create task assignment and queue management
   3.2 Implement annotator workload balancing
   3.3 Add progress tracking and time estimation
   3.4 Build notification system for task assignments

4. Build quality control mechanisms
   4.1 Implement inter-annotator agreement metrics (Cohen's Kappa, IoU)
   4.2 Create annotation review and approval workflow
   4.3 Add consensus building for conflicting annotations
   4.4 Implement quality scoring and annotator performance tracking

5. Create flexible export system
   5.1 Support COCO format for object detection and segmentation
   5.2 Add YOLO format export for object detection
   5.3 Implement Pascal VOC format compatibility
   5.4 Create custom format for floor plan specific annotations

6. Build comprehensive statistics dashboard
   6.1 Create annotation progress visualization
   6.2 Add quality metrics and agreement statistics
   6.3 Implement annotator performance analytics
   6.4 Build dataset balance and distribution analysis

7. Integrate with ML training pipeline
   7.1 Automatic data export to training pipeline
   7.2 Model performance feedback to annotation system
   7.3 Continuous learning loop with prediction correction
   7.4 Integration with MLflow for experiment tracking

## Technical Architecture

### Frontend Components
1. **Annotation Interface**
   - Framework: React with TypeScript
   - Canvas: Konva.js for high-performance 2D graphics
   - UI: Tailwind CSS with component library
   - State Management: Zustand for annotation state

2. **Dashboard and Analytics**
   - Visualization: D3.js or Chart.js for metrics
   - Real-time updates: WebSocket connections
   - Export controls: File generation and download
   - User management: Role-based access control

### Backend Services
1. **Annotation API** (`apps/api/src/routes/annotations/`)
   - RESTful endpoints for CRUD operations
   - File upload and processing
   - Export format generation
   - User session management

2. **Active Learning Service** (`apps/ai-services/src/active_learning/`)
   - Model uncertainty calculation
   - Sample selection algorithms
   - Feedback processing
   - Queue management

3. **Quality Control Service** (`apps/api/src/services/quality-control/`)
   - Agreement calculation
   - Conflict detection and resolution
   - Review workflow management
   - Performance metrics

### Database Schema
```sql
-- Core annotation tables
CREATE TABLE annotation_projects (
  id UUID PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  annotation_types JSONB, -- box, polygon, segmentation
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE annotation_tasks (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES annotation_projects(id),
  image_url VARCHAR(500) NOT NULL,
  status VARCHAR(50) DEFAULT 'pending', -- pending, assigned, in_progress, completed, reviewed
  priority INTEGER DEFAULT 0,
  assigned_to UUID REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE annotations (
  id UUID PRIMARY KEY,
  task_id UUID REFERENCES annotation_tasks(id),
  annotator_id UUID REFERENCES users(id),
  annotation_type VARCHAR(50), -- bbox, polygon, segmentation
  coordinates JSONB NOT NULL,
  label VARCHAR(100) NOT NULL,
  confidence FLOAT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE annotation_reviews (
  id UUID PRIMARY KEY,
  annotation_id UUID REFERENCES annotations(id),
  reviewer_id UUID REFERENCES users(id),
  status VARCHAR(50), -- approved, rejected, needs_revision
  feedback TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE annotator_performance (
  id UUID PRIMARY KEY,
  annotator_id UUID REFERENCES users(id),
  project_id UUID REFERENCES annotation_projects(id),
  tasks_completed INTEGER DEFAULT 0,
  avg_time_per_task INTERVAL,
  quality_score FLOAT,
  agreement_score FLOAT,
  updated_at TIMESTAMP DEFAULT NOW()
);
```

### Active Learning Algorithms
1. **Uncertainty Sampling**
   - Confidence-based selection
   - Entropy-based selection
   - Margin sampling for classification

2. **Diversity Sampling**
   - Feature space clustering
   - Density-based selection
   - Representative sampling

3. **Hybrid Strategies**
   - Uncertainty + Diversity combination
   - Expected model change
   - Query-by-committee

### Annotation Types Support
1. **Object Detection**
   - Bounding boxes with labels
   - Keypoint annotations for doors/windows
   - Multi-class object labeling

2. **Semantic Segmentation**
   - Room boundary polygons
   - Wall segmentation masks
   - Floor area annotations

3. **Instance Segmentation**
   - Individual room instances
   - Fixture instance separation
   - Overlapping object handling

## Integration with Existing System

### AI Services Integration
- **Data Pipeline**: Automatic feeding of new annotations to training
- **Model Feedback**: Predictions used for pre-annotation and active learning
- **Quality Metrics**: Model performance metrics fed back to annotation system

### Web Application Integration
- **Authentication**: Use existing auth system from `apps/web/lib/auth.ts`
- **UI Components**: Reuse design system and components
- **API Integration**: Follow existing proxy pattern for API calls

### Database Integration
- **User Management**: Leverage existing user tables and roles
- **Project Management**: Connect with existing project structure
- **Document Processing**: Link with document upload and AI processing workflow

## Security and Privacy
- **Access Control**: Role-based permissions for annotators, reviewers, admins
- **Data Protection**: Secure handling of customer floor plans and sensitive data
- **Audit Trail**: Complete logging of annotation changes and user actions
- **GDPR Compliance**: Data retention policies and user consent management

## Performance Requirements
- **Annotation Interface**: < 100ms response time for drawing operations
- **Image Loading**: < 2 seconds for high-resolution floor plan images
- **Export Generation**: < 30 seconds for datasets up to 10,000 images
- **Active Learning**: < 5 minutes to identify next batch of samples
- **Dashboard Updates**: Real-time updates with < 1 second latency

## Directory Structure
```
apps/web/components/annotation/     # React annotation components
├── AnnotationCanvas.tsx           # Main drawing interface
├── AnnotationToolbar.tsx          # Tool selection and controls
├── TaskQueue.tsx                  # Task assignment interface
├── ReviewInterface.tsx            # Annotation review components
└── Dashboard.tsx                  # Statistics and progress tracking

apps/api/src/routes/annotations/    # Backend API endpoints
├── tasks.ts                       # Task management endpoints
├── annotations.ts                 # Annotation CRUD operations
├── exports.ts                     # Data export endpoints
└── analytics.ts                   # Statistics and reporting

apps/ai-services/src/active_learning/ # Active learning algorithms
├── uncertainty_sampling.py        # Uncertainty-based selection
├── diversity_sampling.py          # Diversity-based selection
├── query_strategies.py           # Combined selection strategies
└── feedback_processor.py         # Model feedback integration

apps/api/src/services/quality-control/ # Quality control services
├── agreement_calculator.ts        # Inter-annotator agreement
├── conflict_resolver.ts          # Conflict detection and resolution
├── review_workflow.ts            # Review and approval workflow
└── performance_tracker.ts        # Annotator performance metrics
```

## GitHub CLI Commands to Create This Issue
```bash
# Add GitHub CLI to PATH
export PATH=$PATH:$(pwd)/gh_2.40.1_linux_amd64/bin

# Create the issue (requires GitHub authentication)
gh issue create \
  --title "TASK 047: Data Labeling and Annotation Tools" \
  --label status/todo,prio/high \
  --body-file TASK-047-DATA-LABELING-ANNOTATION-TOOLS.md
```