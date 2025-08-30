# OLGulveProjektManager - Detailed Architecture Analysis

## Project Overview
OLGulveProjektManager is a comprehensive flooring project management system built using an NX monorepo architecture. The system manages the complete lifecycle of flooring projects from lead generation to quote creation and project completion.

## Architecture Summary

### Technology Stack
- **Monorepo Framework**: NX (v21.4.0) with TypeScript
- **Backend**: Node.js with Express, Prisma ORM, PostgreSQL
- **Frontend**: Next.js 15.2.5 with React 19.1.1
- **AI Services**: Python with FastAPI/Uvicorn
- **Database**: PostgreSQL with Prisma
- **Storage**: MinIO (S3-compatible), file uploads with Multer
- **Authentication**: NextAuth v5.0.0-beta
- **Queue**: RabbitMQ (AMQP)
- **Testing**: Jest, Playwright for E2E
- **Styling**: React Bootstrap, CSS modules

## Application Structure

### 1. Apps Directory (`apps/`)

#### API Application (`apps/api/`)
- **Purpose**: Backend REST API server
- **Technology**: Node.js + Express + Prisma
- **Key Features**:
  - Authentication and authorization
  - CRUD operations for all entities
  - File upload handling
  - Document processing integration
  - Background job management
  - Health checks and monitoring

#### Web Application (`apps/web/`)
- **Purpose**: Frontend client application
- **Technology**: Next.js 15 + React 19
- **Key Features**:
  - Server-side rendering
  - Client-side routing
  - Authentication integration
  - Dashboard interfaces
  - Document management UI
  - Real-time updates

#### AI Services (`apps/ai-services/`)
- **Purpose**: Python-based AI/ML processing service
- **Technology**: Python + FastAPI + YOLOv8
- **Key Features**:
  - Document processing and analysis
  - Floor plan image recognition
  - Room detection and measurement
  - Material classification
  - Object detection

### 2. Libs Directory (`libs/`)

#### Shared Types (`libs/shared/types/`)
- **Purpose**: TypeScript type definitions shared across applications
- **Key Types**:
  - User management (UserRole, UserRoleAssignment)
  - Lead management (LeadStatus, Lead entities)
  - Project management (ProjectStatus, Document statuses)
  - Sales workflow (SalesCaseStage, EstimateStatus, QuoteStatus)
  - Review system (ReviewItemType, ReviewStatus, ReviewPriority)
  - File handling (Document metadata, upload types)
  - Analytics and metrics (dashboard statistics)

#### Shared Validation (`libs/shared/validation/`)
- **Purpose**: Zod-based validation schemas
- **Key Schemas**:
  - Email validation
  - Phone number validation
  - Common field validators

## Data Model Architecture

### Core Entities

#### User Management
- **User**: System users with role-based access
- **Role**: Permission-based role definitions
- **UserRoleAssignment**: Many-to-many user-role relationships

#### Lead & Sales Management
- **Lead**: Customer leads with contact information and status tracking
- **LeadStatusHistory**: Audit trail for lead status changes
- **SalesCase**: Sales opportunities linked to leads
- **Project**: Main project entity linked to sales cases

#### Document & File Management
- **Document**: File metadata and processing status
- **Room**: Room definitions extracted from floor plans
- **RoomSpecification**: Room-specific material and measurement specs

#### Estimation & Quoting
- **Estimate**: Project cost estimates with line items
- **EstimateItem**: Individual estimate line items
- **PricebookItem**: Master catalog of materials and services
- **Quote**: Final quotes generated from estimates

#### AI & Review System
- **ReviewItem**: Low-confidence AI results requiring human review
- Supports document analysis, room detection, measurements, material classification

### Key Relationships
- User → Projects (ownership)
- Lead → SalesCase → Project (sales pipeline)
- Project → Documents → Rooms (document processing)
- Project → Estimates → EstimateItems (cost estimation)
- Project → Quotes (final pricing)
- Documents/Rooms → ReviewItems (AI validation)

## API Architecture

### Route Structure
The API follows RESTful conventions with the following main route groups:

- `/auth` - Authentication and session management
- `/leads` - Lead management and status tracking
- `/projects` - Project CRUD operations
- `/documents` - File upload and document processing
- `/rooms` - Room data management
- `/estimates` - Cost estimation functionality
- `/quotes` - Quote generation and management
- `/pricebook` - Material catalog management
- `/review-items` - AI result review workflow
- `/dashboard` - Analytics and metrics
- `/uploads` - File handling endpoints
- `/jobs` - Background job management
- `/ai-results` - AI processing results
- `/health` - System health monitoring

### Integration Patterns
- **File Processing**: API → MinIO → AI Services → Database
- **Authentication**: NextAuth integration with PostgreSQL adapter
- **Background Jobs**: RabbitMQ-based async processing
- **Database**: Prisma ORM with PostgreSQL, comprehensive indexing

## Frontend Architecture

### Next.js Structure
- **App Router**: Next.js 13+ app directory structure
- **Pages**:
  - Landing page (`/`)
  - Authentication (`/auth/signin`)
  - Dashboard (`/dashboard`) with multiple sub-sections
  - Sales leads management
  - Project workspace
  - Document processing
  - Estimation tools
  - Quote generation

### Component Architecture
- **UI Components**: Reusable components in `/components/ui/`
- **Feature Components**: Domain-specific components organized by feature
- **Layout Components**: Navigation, headers, common layouts
- **Business Logic**: Custom hooks for state management and API integration

### State Management
- **Zustand**: Client-side state management
- **React Query/SWR**: Server state synchronization (inferred from patterns)
- **NextAuth**: Authentication state

## AI Services Architecture

### Python-Based Processing
- **Framework**: FastAPI for high-performance async API
- **ML Models**: YOLOv8 for object detection and image analysis
- **Processing Pipeline**:
  1. Document upload and preprocessing
  2. Image analysis and feature extraction
  3. Room detection and boundary identification
  4. Material classification
  5. Measurement calculation
  6. Confidence scoring and review item generation

### Integration Flow
1. Web app uploads documents via API
2. API stores files in MinIO and queues processing
3. AI services process documents asynchronously
4. Results stored in database with confidence scores
5. Low-confidence items routed to human review
6. Validated results integrated into project estimates

## Development & Deployment

### Development Tools
- **NX**: Monorepo orchestration, build caching, dependency management
- **TypeScript**: Strong typing across all applications
- **ESLint/Prettier**: Code quality and formatting
- **Jest**: Unit and integration testing
- **Playwright**: End-to-end testing

### Infrastructure
- **Database**: PostgreSQL with Prisma migrations
- **File Storage**: MinIO (S3-compatible) for document storage
- **Message Queue**: RabbitMQ for async job processing
- **Containerization**: Docker support for all services
- **Reverse Proxy**: Nginx configuration included

### Configuration Management
- Environment-based configuration (`.env`)
- Docker Compose for local development
- Production-ready Docker configurations
- Health check endpoints for monitoring

## Business Workflow

### Lead to Project Pipeline
1. **Lead Capture**: Customer information and initial contact
2. **Qualification**: Lead assessment and status progression
3. **Site Survey**: Document upload and analysis
4. **AI Processing**: Automated floor plan analysis
5. **Human Review**: Validation of AI results
6. **Estimation**: Cost calculation based on analysis
7. **Quote Generation**: Professional quote documents
8. **Project Creation**: Conversion to active project
9. **Project Management**: Execution tracking and completion

This architecture supports a complete flooring business workflow with AI-enhanced document processing, comprehensive project management, and integrated sales pipeline functionality.