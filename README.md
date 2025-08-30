# OL Gulve Project Manager

A comprehensive floor plan project management system built as an Nx monorepo with modern web technologies. The system manages sales leads, floor planning projects, document processing workflows, and AI-powered floor plan analysis.

## 🏗 Architecture Overview

This project is built as a **TypeScript Nx monorepo** with the following architecture:

- **Frontend**: Next.js 15 with Turbopack, React, NextAuth.js authentication
- **Backend**: Express.js API with Prisma ORM and PostgreSQL
- **AI Services**: Python FastAPI microservice for document processing
- **Infrastructure**: Docker Compose with PostgreSQL, RabbitMQ, MinIO, Nginx

### Project Structure
```
OLGulveProjektManager/
├── apps/
│   ├── web/           # Next.js frontend application
│   ├── api/           # Express.js backend API
│   └── ai-services/   # Python AI processing pipeline
├── libs/
│   └── shared/        # Shared TypeScript types and validation
├── docker/            # Docker configuration files
└── nginx/             # Nginx reverse proxy configuration
```

## 🚀 Quick Start

### Prerequisites

- **Docker Desktop** (v20.10+)
- **Node.js** (v20.x)
- **Git**
- **npm** (v10+)

### Local Development Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/your-org/OLGulveProjektManager.git
   cd OLGulveProjektManager
   ```

2. **Set up environment variables**
   ```bash
   cp .env.sample .env
   # Edit .env with your configuration
   ```

3. **Start infrastructure services**
   ```bash
   docker-compose up -d postgres pgbouncer rabbitmq minio
   ```

4. **Install dependencies**
   ```bash
   npm install
   ```

5. **Set up the database**
   ```bash
   cd apps/api
   npx prisma migrate dev
   npx prisma generate
   cd ../..
   ```

6. **Start development servers**
   ```bash
   npm run dev
   ```

   This starts:
   - Frontend: http://localhost:3000 (with Turbopack for fast HMR)
   - API: http://localhost:3333
   - AI Services: http://localhost:8000

## 💻 Development Workflow

### Running Services

```bash
# Start all services (frontend, backend, AI)
npm run dev

# Start individual services
npm run web:dev    # Frontend with Turbopack
npm run api:dev    # Backend API
npm run ai:dev     # AI services

# Using Nx directly
npx nx serve web   # Frontend
npx nx serve api   # Backend
```

### Testing

```bash
# Run all tests
npm test

# Test specific applications
npx nx test api    # API tests
npx nx test web    # Frontend tests

# Run tests with coverage
npx nx test api --coverage

# Run E2E tests
npx nx e2e web-e2e
```

### Building

```bash
# Build all applications
npm run build

# Build specific apps
npx nx build api
npx nx build web
```

### Database Management

```bash
cd apps/api

# Create new migration
npx prisma migrate dev --name description_of_changes

# Apply migrations
npx prisma migrate dev

# Generate Prisma client
npx prisma generate

# Open Prisma Studio (Database GUI)
npx prisma studio
```

## 🏭 Production Deployment

### CI/CD Pipeline

The project uses GitHub Actions for continuous integration and deployment:

1. **CI Pipeline** (`.github/workflows/ci.yml`)
   - Runs on push to main/develop branches
   - Executes tests, linting, and builds
   - Creates Docker images and pushes to registry
   - Runs database migration checks

2. **Deployment Pipeline** (`.github/workflows/deploy.yml`)
   - Triggers after successful CI
   - Backs up production database
   - Applies database migrations
   - Deploys services with zero-downtime
   - Runs smoke tests
   - Automatic rollback on failure

### Docker Deployment

```bash
# Build production images
docker-compose -f docker-compose.yml -f docker-compose.prod.yml build

# Start production services
docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# View logs
docker-compose logs -f api
docker-compose logs -f web
docker-compose logs -f ai-services
```

### Production Environment Variables

See `.env.sample` for all required environment variables. Key variables:

- `DATABASE_URL`: PostgreSQL connection string
- `AUTH_SECRET`: NextAuth.js secret (32+ characters)
- `JWT_SECRET`: API JWT secret
- `MINIO_ACCESS_KEY/SECRET_KEY`: Object storage credentials
- `RABBITMQ_USER/PASSWORD`: Message queue credentials

## 📊 Features

### Current Functionality

- **Authentication & Authorization**: Role-based access control (USER, ADMIN, MANAGER)
- **Lead Management**: Sales pipeline tracking from NEW to CLOSED
- **Project Management**: Floor planning project workflow
- **Document Processing**: PDF upload and AI-powered analysis
- **Estimate Generation**: Cost estimation with pricebook integration
- **Room Specification**: Detailed room measurements and materials

### API Endpoints

- `POST /api/leads` - Create new lead
- `GET /api/leads` - List leads with pagination
- `PUT /api/leads/:id` - Update lead
- `GET /api/projects` - List projects
- `POST /api/documents/upload` - Upload documents
- `GET /health` - Health check

## 🛠 Technology Stack

### Frontend
- **Next.js 15.4.6** with App Router
- **Turbopack** for fast development builds
- **NextAuth.js v5** for authentication
- **Bootstrap 5** for UI components
- **Zustand** for state management

### Backend
- **Express.js** with TypeScript
- **Prisma ORM** with PostgreSQL
- **Zod** for validation
- **Jest** for testing

### AI Services
- **FastAPI** (Python)
- **Pika** for RabbitMQ integration
- **Boto3** for MinIO/S3 storage
- **OpenCV** & **Pillow** for image processing

### Infrastructure
- **PostgreSQL 16** with PgBouncer
- **RabbitMQ** for async processing
- **MinIO** for object storage
- **Nginx** for reverse proxy
- **Docker** & **Docker Compose**

## 🧪 Testing

### Unit Tests
```bash
npx nx test api --watch
npx nx test web --watch
```

### Integration Tests
```bash
npx nx test api --testPathPattern=integration
```

### E2E Tests
```bash
npx nx e2e web-e2e
```

## 🔧 Troubleshooting

### Common Issues

1. **Database connection errors**
   - Ensure PostgreSQL is running: `docker-compose ps`
   - Check DATABASE_URL in `.env`
   - Run migrations: `npx prisma migrate dev`

2. **Port conflicts**
   - Frontend (3000), API (3333), AI (8000)
   - Change ports in `.env` if needed

3. **Docker issues**
   - Reset containers: `docker-compose down -v`
   - Rebuild: `docker-compose build --no-cache`

4. **Turbopack issues**
   - Clear cache: `rm -rf apps/web/.next`
   - Disable if needed: Remove `--turbo` flag

## 📚 Documentation

For detailed technical documentation, see:
- [Architecture Guide](.ignore/docs/architecture.md)
- [API Documentation](.ignore/docs/api.md)
- [Database Schema](.ignore/docs/database.md)

## 🤝 Contributing

1. Create a feature branch from `develop`
2. Make changes and write tests
3. Ensure all tests pass
4. Submit a pull request

## 📄 License

Proprietary - OL Gulve AS

## 🆘 Support

For issues and questions:
- Create an issue in GitHub
- Contact the development team
- Check the documentation in `.ignore/docs/`