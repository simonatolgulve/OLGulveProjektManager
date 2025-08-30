# OLGulveProjektManager - Technology Stack Summary

## Core Technologies

### Monorepo & Build System
- **NX 21.4.0**: Monorepo orchestration, build caching, dependency management
- **TypeScript 5.8.3**: Strong typing across all applications
- **Node.js 20.14.9**: Runtime environment

### Backend Stack
- **Express 4.21.2**: Web framework
- **Prisma 5.19.1**: ORM and database toolkit
- **PostgreSQL**: Primary database
- **NextAuth 5.0.0-beta**: Authentication system
- **MinIO 8.0.5**: S3-compatible object storage
- **RabbitMQ (AMQP 0.10.5)**: Message queue for background jobs

### Frontend Stack
- **Next.js 15.2.5**: React framework with App Router
- **React 19.1.1**: UI library
- **React Bootstrap 2.10.6**: UI component library
- **Bootstrap 5.3.3**: CSS framework
- **Zustand 4.5.7**: State management

### AI/ML Services
- **Python**: AI services runtime
- **FastAPI/Uvicorn**: High-performance async API framework
- **YOLOv8**: Object detection and image analysis
- **Puppeteer 24.1.0**: PDF generation and document processing

### Development & Testing
- **Jest 30.0.5**: Unit and integration testing
- **Playwright**: End-to-end testing
- **ESLint 8.57.0**: Code linting
- **Prettier 3.3.2**: Code formatting
- **Supertest 7.1.4**: API testing

### Data Validation & Types
- **Zod 4.0.17**: Schema validation
- **TypeScript**: Compile-time type checking
- **Prisma Client**: Type-safe database access

### File Handling & Storage
- **Multer 2.0.2**: File upload middleware
- **AWS SDK 3.864.0**: S3-compatible storage operations
- **React Dropzone 14.3.8**: File upload UI component

### Security & Authentication
- **bcryptjs 3.0.2**: Password hashing
- **CORS 2.8.5**: Cross-origin resource sharing
- **NextAuth**: OAuth and session management

### Build & Deployment
- **esbuild 0.25.9**: Fast bundler for API
- **Docker**: Containerization
- **Nginx**: Reverse proxy
- **tsx 4.7.0**: TypeScript execution

## Architecture Patterns

### Monorepo Structure
```
apps/
├── api/           # Express.js backend
├── web/           # Next.js frontend  
└── ai-services/   # Python AI services

libs/
└── shared/
    ├── types/     # TypeScript definitions
    └── validation/ # Zod schemas
```

### Database Architecture
- **Prisma ORM**: Type-safe database access
- **PostgreSQL**: Relational database with JSON support
- **Migration system**: Version-controlled schema changes
- **Connection pooling**: Optimized database connections

### API Design
- **RESTful endpoints**: Standard HTTP methods and status codes
- **Express.js routing**: Modular route definitions
- **Middleware stack**: Auth, CORS, validation, error handling
- **File upload**: Multipart form handling with MinIO storage

### Frontend Architecture
- **Next.js App Router**: File-based routing with RSC
- **Component composition**: Reusable UI components
- **Client/Server boundary**: Optimized data fetching
- **Authentication integration**: NextAuth session management

### AI Processing Pipeline
- **Async processing**: RabbitMQ-based job queue
- **Python services**: Dedicated AI processing service
- **Model integration**: YOLOv8 for computer vision
- **Result validation**: Human review workflow for low-confidence results

## Development Workflow

### Local Development
- **NX dev commands**: Parallel service execution
- **Hot reloading**: Next.js and Node.js development servers
- **Database seeding**: Sample data for development
- **Docker Compose**: Local infrastructure services

### Testing Strategy
- **Unit tests**: Jest for component and function testing
- **Integration tests**: API endpoint testing with Supertest
- **E2E tests**: Playwright for user workflow testing
- **Type checking**: TypeScript compilation

### Code Quality
- **ESLint**: Consistent code style
- **Prettier**: Automatic formatting
- **TypeScript**: Compile-time error detection
- **Husky**: Git hooks for quality gates

This technology stack provides a robust foundation for a modern, scalable flooring project management system with AI-enhanced document processing capabilities.