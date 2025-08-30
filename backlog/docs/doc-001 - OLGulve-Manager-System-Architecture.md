---
id: doc-001
title: OLGulve Manager System Architecture
type: other
created_date: '2025-08-25 01:10'
---

# OLGulve Manager System Architecture

## Overview

OLGulve Manager is a comprehensive flooring estimation and project management platform designed for professional Danish flooring contractors. The system replaces Excel-based workflows with a web-based solution that integrates AI document processing, real-time estimation, and enterprise-grade infrastructure.

## System Architecture

### Core Technology Stack

**Frontend (Web App)**
- **Framework**: Next.js 15.4.7 with App Router
- **Language**: TypeScript 5.8.3
- **UI Components**: React Bootstrap 5.3.3
- **State Management**: Zustand 4.5.7
- **Styling**: CSS Modules with Bootstrap integration
- **Authentication**: NextAuth.js with custom JWT implementation
- **Real-time**: WebSocket client integration

**Backend (API Service)**
- **Framework**: Express.js 4.21.2 with TypeScript
- **Database**: PostgreSQL 16 with Prisma ORM 5.22.0
- **Caching**: Redis Cluster (6-node: 3 masters, 3 replicas)
- **Message Queue**: RabbitMQ with BullMQ for job processing
- **File Storage**: MinIO (S3-compatible) object storage
- **Real-time**: Socket.io 4.8.1 for WebSocket connections
- **PDF Generation**: Puppeteer 24.17.0
- **Connection Pooling**: PgBouncer for database connections

**AI Services (Python)**
- **Framework**: FastAPI 0.104.1 with async/await
- **Computer Vision**: YOLOv8, Segment Anything Model (SAM)
- **Image Processing**: OpenCV, Pillow, scikit-image
- **PDF Processing**: PDF2Image, PyTesseract, EasyOCR
- **ML Framework**: PyTorch 2.2.0+, Transformers 4.35.0+
- **Queue Integration**: Pika (RabbitMQ client)

**Infrastructure**
- **Containerization**: Docker Compose for local development
- **Monitoring**: Prometheus + Grafana + AlertManager
- **Log Management**: ELK Stack (Elasticsearch, Logstash, Kibana)
- **Reverse Proxy**: Nginx for load balancing
- **Database Backup**: Automated backup with point-in-time recovery

## Service Architecture

### 1. Web Application (`apps/web`)
**Port**: 3000
**Purpose**: User interface and frontend proxy layer

**Key Features**:
- Server-side rendering with Next.js App Router
- Authentication middleware with role-based access control
- API proxy layer (`/api/proxy/*`) for backend communication
- Mobile-responsive design optimized for tablets
- Real-time updates via WebSocket integration

**Core Pages**:
- Dashboard with analytics and activity feeds
- Sales Lead Management with CRUD operations
- Project Management workspace
- Estimation System with real-time calculations
- Document Upload and AI Processing interface
- Floor Plan Editor with AI room detection
- User Management and RBAC controls

### 2. API Service (`apps/api`)
**Port**: 3333
**Purpose**: Core business logic and data management

**Key Components**:
- **Authentication**: JWT-based with role hierarchy (Admin > Manager > User)
- **Authorization**: Role-Based Access Control (RBAC) middleware
- **Caching Layer**: Redis cluster with intelligent cache invalidation
- **Real-time Engine**: WebSocket server for live updates
- **File Processing**: Upload handling with MinIO integration
- **Job Queue**: Background job processing with RabbitMQ
- **PDF Generation**: Quote and report generation

**Database Schema**: 
- Users, Projects, Leads, Documents, Estimates, Quotes
- Floor Codes, Room Specifications, Pricebook
- Change Orders, QA Entries, Time Tracking
- AI Results, Review Items, Audit Logs

### 3. AI Services (`apps/ai-services`)
**Port**: 8000
**Purpose**: AI-powered document processing and room detection

**Processing Pipeline**:
1. **PDF Preprocessing**: Convert PDFs to high-resolution images
2. **Room Detection**: YOLO-based object detection for room boundaries
3. **Segmentation**: SAM model for precise room area calculation
4. **OCR Processing**: Multi-language text extraction with confidence scoring
5. **Data Validation**: AI result verification and confidence assessment

**Queue Processing**:
- Asynchronous job processing via RabbitMQ
- Scalable worker architecture with parallel processing
- Result storage in MinIO with database metadata

### 4. Database Layer
**PostgreSQL 16** with **PgBouncer** connection pooling

**Key Tables**:
- **Core Entities**: Users, Projects, Leads, Documents
- **Estimation**: FloorCodes, EstimationTemplates, Pricebook
- **AI Processing**: AIResults, ReviewItems, ProcessingJobs
- **Financial**: Quotes, ChangeOrders, TimeEntries
- **Governance**: Features, Releases, Approvals

**Performance**:
- Connection pooling (max 200 connections, pool size 25)
- Index optimization for complex queries
- Automated backup with 7-day retention

### 5. Caching Layer
**Redis Cluster** with high availability

**Cache Strategies**:
- **User Data**: 5-15 minute TTL with user-specific isolation
- **Project Data**: 2-5 minute TTL with smart invalidation
- **Documents**: 5-60 minute TTL with compression
- **AI Results**: 24-hour TTL with local cache layer
- **Pricebook**: 24-hour TTL (rarely changes)

**Features**:
- Automatic failover with Redis Sentinel
- Read/write splitting with replica distribution
- Compression for large payloads (>1KB)
- Event-driven cache invalidation

## Key System Features

### Flooring Estimation System
- **Project-Level Floor Codes**: Standardized build-ups applied across entire projects
- **Three-Tier Pricing**: Materials, labor, and margin calculations
- **AI Integration**: Automated room measurement and aggregation
- **Real-Time Updates**: Live calculation updates via WebSocket
- **Template System**: Customizable estimation templates
- **Danish Compliance**: Matches traditional Excel-based workflows

### AI Document Processing
- **Multi-Format Support**: PDF, images, CAD files
- **Room Detection**: Automated boundary identification
- **Measurement Extraction**: Area calculations with confidence scoring
- **Review Interface**: Low-confidence results routed for human review
- **Batch Processing**: Parallel processing of multiple documents

### Real-Time Collaboration
- **WebSocket Integration**: Live updates across all connected clients
- **Conflict Resolution**: Optimistic updates with rollback capability
- **Session Management**: Multi-user editing with change tracking
- **Progress Tracking**: Real-time AI processing status updates

### Security & Compliance
- **Role-Based Access Control**: Admin, Manager, User hierarchy
- **Field-Level Security**: Sensitive data protection by role
- **Audit Logging**: Complete change history tracking
- **Data Encryption**: At-rest and in-transit protection
- **GDPR Compliance**: Data protection and privacy controls

## Deployment Architecture

### Development Environment
- Docker Compose orchestration
- Hot reloading for all services
- Integrated debugging tools
- Local AI model serving

### Production Architecture (Planned)
- Kubernetes cluster deployment
- Horizontal pod autoscaling
- Load balancing with health checks
- Distributed caching with Redis Cluster
- S3-compatible object storage
- Multi-region backup strategy

## Performance Characteristics

### Response Times
- **API Endpoints**: <100ms average response time
- **Database Queries**: <50ms for cached data, <200ms for complex queries
- **Real-Time Updates**: <10ms WebSocket latency
- **AI Processing**: 2-5 minutes per document depending on complexity

### Scalability
- **Concurrent Users**: Designed for 100+ simultaneous users
- **Document Processing**: Parallel AI workers with queue management
- **Database**: Connection pooling supports 200+ concurrent connections
- **Caching**: Sub-100ms cache hit times with 95%+ hit ratio

### Reliability
- **Uptime Target**: 99.5% availability
- **Automatic Recovery**: Service health checks with restart policies
- **Data Backup**: Automated daily backups with point-in-time recovery
- **Monitoring**: Comprehensive metrics and alerting

## Integration Points

### External Systems
- **Accounting Software**: CSV export/import for financial data
- **Email Services**: Automated notifications and reports
- **Document Storage**: MinIO with S3 API compatibility
- **Monitoring**: Prometheus metrics with Grafana visualization

### API Endpoints
- **REST APIs**: Full CRUD operations for all entities
- **GraphQL** (Planned): Flexible data querying interface
- **WebSocket Events**: Real-time updates and notifications
- **Webhook Integration**: Third-party system notifications

## Development Workflow

### Code Organization
- **Nx Monorepo**: Shared libraries and consistent tooling
- **TypeScript**: End-to-end type safety
- **Testing**: Unit, integration, and E2E test suites
- **Linting**: ESLint + Prettier for code consistency

### Build & Deploy
- **Build System**: Nx for efficient builds and caching
- **CI/CD Pipeline**: Automated testing and deployment
- **Environment Management**: Docker-based consistency
- **Version Control**: Git with conventional commits

This architecture provides a robust foundation for professional flooring contractor operations while maintaining scalability, reliability, and ease of use.

