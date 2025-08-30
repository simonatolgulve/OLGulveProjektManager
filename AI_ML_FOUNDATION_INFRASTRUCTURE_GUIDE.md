# AI/ML Foundation Infrastructure Implementation Guide

## Overview

This document outlines the implementation approach for building robust AI/ML foundation infrastructure for the OLGulve flooring project, encompassing both model training workflow infrastructure (TASK 042) and data labeling/annotation tools (TASK 047).

## Current System Analysis

### Existing AI Services Structure
The project already has a solid foundation in `/apps/ai-services/`:

- **Python-based AI pipeline** with FastAPI and worker architecture
- **Message-driven processing** using RabbitMQ for job queuing
- **Computer vision capabilities** with YOLOv8 and SAM models
- **Document processing** pipeline for floor plan analysis
- **Integration with main API** through service tokens and callbacks

### Key Integration Points
1. **Database**: PostgreSQL with Prisma ORM
2. **Message Queue**: RabbitMQ for async processing
3. **Storage**: MinIO for file storage and artifacts
4. **Authentication**: Existing NextAuth.js system
5. **Monitoring**: Prometheus/Grafana infrastructure in place

## Task 042: Model Training Workflow Infrastructure

### Phase 1: MLflow Setup and Configuration
**Timeline: Week 1-2**

1. **MLflow Tracking Server Setup**
   ```bash
   # Create MLflow service directory
   mkdir -p apps/ml-platform/mlflow-server
   ```

   Key components:
   - PostgreSQL backend for experiment metadata
   - MinIO artifact store for models and logs
   - Docker configuration for MLflow server
   - Integration with existing authentication system

2. **Model Registry Implementation**
   - Semantic versioning system (1.0.0, 1.1.0, etc.)
   - Stage management (Development → Staging → Production)
   - Model metadata and lineage tracking
   - REST API integration

### Phase 2: Training Infrastructure
**Timeline: Week 3-4**

1. **Distributed Training Setup**
   - PyTorch DDP configuration for multi-GPU training
   - Kubernetes job templates for scalable training
   - GPU resource management and scheduling
   - Training job monitoring and recovery

2. **Automated Pipeline Development**
   - Apache Airflow or Kubeflow Pipelines
   - Training pipeline templates for different model types
   - Git-based model code versioning
   - Continuous training triggers

### Phase 3: Hyperparameter Optimization
**Timeline: Week 5-6**

1. **Optuna Integration**
   - Bayesian optimization for hyperparameter tuning
   - Multi-objective optimization (accuracy vs latency)
   - Search space definitions for different architectures
   - Early stopping and resource management

### Phase 4: Deployment Automation
**Timeline: Week 7-8**

1. **Model Deployment Pipeline**
   - PyTorch → ONNX conversion automation
   - Blue-green deployment strategies
   - A/B testing framework for model comparison
   - Health checks and rollback mechanisms

### Technical Implementation Details

#### Directory Structure
```
apps/ml-platform/
├── mlflow-server/
│   ├── docker-compose.yml          # MLflow server setup
│   ├── Dockerfile                  # Custom MLflow image
│   ├── mlflow_config.py           # Server configuration
│   └── auth_plugin.py             # Authentication integration
├── training/
│   ├── pipelines/
│   │   ├── floor_plan_detection.py    # Training pipeline for room detection
│   │   ├── object_detection.py        # Training pipeline for object detection
│   │   └── measurement_extraction.py  # Training pipeline for measurements
│   ├── trainers/
│   │   ├── base_trainer.py            # Abstract trainer base class
│   │   ├── yolo_trainer.py            # YOLO model trainer
│   │   ├── sam_trainer.py             # SAM model trainer
│   │   └── measurement_trainer.py     # Measurement model trainer
│   └── templates/
│       ├── k8s_training_job.yaml     # Kubernetes training job template
│       └── airflow_dag.py            # Airflow DAG template
├── deployment/
│   ├── model_converter.py             # PyTorch to ONNX conversion
│   ├── deployment_pipeline.py        # Automated deployment logic
│   ├── ab_testing.py                 # A/B testing framework
│   └── health_checker.py             # Model health monitoring
├── monitoring/
│   ├── drift_detector.py             # Model drift detection
│   ├── performance_monitor.py        # Performance metrics collection
│   └── alerting.py                   # Alert management
└── docs/
    ├── training_guide.md              # How to train new models
    ├── deployment_guide.md            # How to deploy models
    └── troubleshooting.md             # Common issues and solutions
```

#### Integration with Existing System

1. **AI Services Integration**
   ```python
   # apps/ai-services/src/model_manager.py enhancement
   class ProductionModelManager:
       def __init__(self):
           self.mlflow_client = MlflowClient(tracking_uri=MLFLOW_TRACKING_URI)
           
       def load_production_model(self, model_name: str):
           # Load model from MLflow registry
           model_version = self.mlflow_client.get_latest_versions(
               model_name, stages=["Production"]
           )[0]
           return mlflow.pytorch.load_model(model_version.source)
   ```

2. **API Integration**
   ```typescript
   // apps/api/src/routes/ml-platform.ts
   router.get('/models', async (req, res) => {
     // List available models from MLflow registry
   });
   
   router.post('/training-jobs', async (req, res) => {
     // Trigger training job
   });
   ```

## Task 047: Data Labeling and Annotation Tools

### Phase 1: Web-Based Annotation Interface
**Timeline: Week 1-2**

1. **React Components Development**
   ```typescript
   // apps/web/components/annotation/AnnotationCanvas.tsx
   export const AnnotationCanvas: React.FC<{
     imageUrl: string;
     annotations: Annotation[];
     onAnnotationChange: (annotations: Annotation[]) => void;
   }> = ({ imageUrl, annotations, onAnnotationChange }) => {
     // Konva.js-based canvas implementation
   };
   ```

2. **Backend API Development**
   ```typescript
   // apps/api/src/routes/annotations.ts
   router.post('/annotations', async (req, res) => {
     // Create new annotation
   });
   
   router.get('/annotations/:taskId', async (req, res) => {
     // Get annotations for task
   });
   ```

### Phase 2: Active Learning System
**Timeline: Week 3-4**

1. **Uncertainty Sampling Implementation**
   ```python
   # apps/ai-services/src/active_learning/uncertainty_sampling.py
   class UncertaintySampler:
       def select_samples(self, model, unlabeled_data, n_samples=100):
           # Calculate model uncertainty for each sample
           # Return most uncertain samples for annotation
   ```

2. **Integration with AI Pipeline**
   - Model prediction confidence scoring
   - Automatic sample selection based on uncertainty
   - Feedback loop from annotations to model training

### Phase 3: Quality Control and Multi-Annotator Workflow
**Timeline: Week 5-6**

1. **Inter-Annotator Agreement**
   ```typescript
   // apps/api/src/services/quality-control/agreement-calculator.ts
   export class AgreementCalculator {
     calculateIoU(annotation1: Annotation, annotation2: Annotation): number;
     calculateCohenKappa(annotations: Annotation[][]): number;
   }
   ```

2. **Review Workflow**
   - Task assignment and queue management
   - Conflict detection and resolution
   - Consensus building mechanisms

### Phase 4: Export and Integration
**Timeline: Week 7-8**

1. **Multi-Format Export**
   ```python
   # apps/api/src/services/export/format-converters.ts
   class AnnotationExporter:
       def export_coco(self, annotations, output_path):
           # Export in COCO format
           
       def export_yolo(self, annotations, output_path):
           # Export in YOLO format
   ```

2. **Training Pipeline Integration**
   - Automatic export to training data directory
   - Version control for training datasets
   - MLflow integration for data lineage

### Technical Implementation Details

#### Database Schema Extensions
```sql
-- Add to existing Prisma schema
model AnnotationProject {
  id              String   @id @default(uuid())
  name            String
  description     String?
  annotationTypes Json     // box, polygon, segmentation
  createdAt       DateTime @default(now())
  tasks           AnnotationTask[]
}

model AnnotationTask {
  id          String   @id @default(uuid())
  projectId   String
  project     AnnotationProject @relation(fields: [projectId], references: [id])
  imageUrl    String
  status      String   @default("pending") // pending, assigned, completed
  priority    Int      @default(0)
  assignedTo  String?
  user        User?    @relation(fields: [assignedTo], references: [id])
  annotations Annotation[]
  createdAt   DateTime @default(now())
}

model Annotation {
  id              String   @id @default(uuid())
  taskId          String
  task            AnnotationTask @relation(fields: [taskId], references: [id])
  annotatorId     String
  annotator       User     @relation(fields: [annotatorId], references: [id])
  annotationType  String   // bbox, polygon, segmentation
  coordinates     Json
  label           String
  confidence      Float?
  reviews         AnnotationReview[]
  createdAt       DateTime @default(now())
}
```

#### Frontend Architecture
```
apps/web/components/annotation/
├── AnnotationCanvas.tsx      # Main drawing interface with Konva.js
├── AnnotationToolbar.tsx     # Tool selection (bbox, polygon, etc.)
├── TaskQueue.tsx             # Task assignment and progress
├── ReviewInterface.tsx       # Annotation review and approval
├── Dashboard.tsx             # Statistics and analytics
├── ExportDialog.tsx          # Data export controls
└── UserManagement.tsx        # Annotator assignment and roles
```

## Implementation Priority and Dependencies

### High Priority (Immediate Implementation)
1. **MLflow Setup** - Essential for experiment tracking
2. **Basic Annotation Interface** - Required for data collection
3. **Model Registry** - Critical for production deployments

### Medium Priority (Next Phase)
1. **Active Learning System** - Improves annotation efficiency
2. **Distributed Training** - Needed for large-scale model training
3. **Quality Control** - Important for data quality

### Lower Priority (Future Enhancements)
1. **Advanced A/B Testing** - For model comparison
2. **Comprehensive Analytics** - For detailed insights
3. **Advanced Export Formats** - Additional format support

## Resource Requirements

### Infrastructure
- **GPU Resources**: 4-8 GPUs for distributed training
- **Storage**: Additional 1TB for model artifacts and training data
- **CPU**: 16-32 cores for annotation processing and active learning
- **Memory**: 128GB RAM for large model training

### Development Time
- **TASK 042**: 8-10 weeks with 2-3 developers
- **TASK 047**: 6-8 weeks with 2-3 developers
- **Integration**: 2-4 weeks additional integration work

### Skills Required
- **ML Engineering**: PyTorch, MLflow, model deployment
- **Full-Stack Development**: React, TypeScript, Node.js
- **DevOps**: Kubernetes, Docker, CI/CD pipelines
- **Data Engineering**: Database design, data pipeline development

## Risk Mitigation

### Technical Risks
1. **Model Training Scalability**: Start with single-GPU training, expand gradually
2. **Annotation Tool Performance**: Use virtualization for large datasets
3. **Integration Complexity**: Implement incrementally with thorough testing

### Operational Risks
1. **Data Quality**: Implement robust validation and review processes
2. **System Reliability**: Use existing monitoring and alerting infrastructure
3. **User Adoption**: Provide comprehensive training and documentation

## Success Metrics

### TASK 042 Success Metrics
- **Training Job Success Rate**: >95% job completion rate
- **Model Deployment Time**: <10 minutes end-to-end
- **Experiment Reproducibility**: 100% experiment reproducibility
- **Model Performance**: Baseline model accuracy improvement of >20%

### TASK 047 Success Metrics
- **Annotation Throughput**: >100 annotations per hour per annotator
- **Data Quality**: >95% inter-annotator agreement
- **Active Learning Efficiency**: 50% reduction in required training samples
- **System Usability**: <30 minutes training time for new annotators

This comprehensive infrastructure will transform the OLGulve AI system from a proof-of-concept with mock detectors to a production-ready ML platform capable of continuous model improvement and high-quality predictions for flooring estimation tasks.