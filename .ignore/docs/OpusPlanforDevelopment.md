# Opus Development Plan for Sonnet Implementation
## OL Gulve Project Manager - Efficient Implementation Strategy

## Executive Summary
This plan outlines an efficient, pragmatic development approach for implementing the OL Gulve Project Manager MVP (Epics 1-3). The system is a floor plan project management platform with AI-driven document processing capabilities. Current state: Basic infrastructure established with partial Epic 1 implementation.

## Current State Analysis

### ✅ Already Implemented
- **Infrastructure**: Docker Compose stack (PostgreSQL, PgBouncer, RabbitMQ, MinIO)
- **Core Setup**: Nx monorepo with Next.js frontend and Express.js API
- **Authentication**: NextAuth.js with database sessions
- **Database**: Prisma ORM with comprehensive schema
- **Basic Features**: Lead management API endpoints and UI components
- **Testing**: Jest test infrastructure with some coverage

### 🚧 Partially Implemented
- Lead management UI (needs completion)
- Document upload system (basic structure exists)
- Error handling patterns

### ❌ Not Started
- AI processing pipeline
- Interactive floor plan editor
- Quote generation system
- Project management features

## Implementation Strategy

### Phase 1: Complete Epic 1 Foundation (Week 1)
**Goal**: Finalize sales lead management and strengthen foundation

#### Priority Tasks:
1. **Complete Lead Management UI** (2 days)
   - Fix existing LeadModal and LeadForm components
   - Implement lead editing functionality
   - Add status update workflow
   - Ensure proper error handling and validation

2. **API Hardening** (1 day)
   - Complete CRUD operations for leads
   - Add proper pagination and filtering
   - Implement comprehensive error responses
   - Add request validation middleware

3. **Testing & Documentation** (2 days)
   - Achieve 80% test coverage for critical paths
   - Complete API documentation
   - Add integration tests for lead workflows
   - Document deployment procedures

### Phase 2: AI Processing Pipeline - Epic 2 (Week 2-3)
**Goal**: Build document processing infrastructure without complex AI initially

#### Priority Tasks:
1. **Document Upload System** (2 days)
   ```typescript
   // Core components needed:
   - POST /api/documents/upload endpoint
   - MinIO integration for file storage
   - Document status tracking
   - Progress indicators in UI
   ```

2. **Basic Processing Pipeline** (3 days)
   - Set up RabbitMQ message queues
   - Create Python worker template
   - Implement PDF to image conversion
   - Build basic plan viewer component

3. **Mock AI Processing** (2 days)
   - Create placeholder AI services
   - Generate sample room detection data
   - Build overlay rendering system
   - Implement confidence scoring UI

4. **Low-Confidence Inbox** (1 day)
   - Create review queue interface
   - Implement manual validation workflow
   - Add approval/rejection actions

### Phase 3: Interactive Editing - Epic 3 Core (Week 4-5)
**Goal**: Build interactive floor plan editor for estimation

#### Priority Tasks:
1. **Canvas Editor Foundation** (3 days)
   - Integrate Fabric.js or Konva.js
   - Build room polygon editing tools
   - Implement real-time area calculations
   - Add undo/redo functionality

2. **Estimation Interface** (2 days)
   - Create room specification UI
   - Build pricebook management
   - Implement cost calculation engine
   - Add manual adjustment capabilities

3. **Quote Generation** (2 days)
   - Design quote template
   - Implement PDF generation service
   - Add quote versioning
   - Build quote preview UI

4. **Integration & Testing** (3 days)
   - End-to-end workflow testing
   - Performance optimization
   - User acceptance testing
   - Bug fixes and polish

## Technical Implementation Guidelines

### API Development Pattern
```typescript
// Consistent API structure for all endpoints
export async function handleLeadOperation(req: Request, res: Response) {
  try {
    // 1. Validate input
    const validated = leadSchema.parse(req.body);
    
    // 2. Execute business logic
    const result = await prisma.lead.create({ data: validated });
    
    // 3. Return standardized response
    return res.status(201).json(result);
  } catch (error) {
    // 4. Handle errors consistently
    return handleApiError(error, res);
  }
}
```

### Frontend Component Pattern
```typescript
// Reusable component structure
export function FeatureComponent({ data, onUpdate }: Props) {
  const [state, setState] = useState(initialState);
  const { mutate, isLoading } = useMutation(apiCall);
  
  // Event handlers
  const handleSubmit = async (values) => {
    await mutate(values, {
      onSuccess: () => onUpdate(),
      onError: (error) => toast.error(error.message)
    });
  };
  
  return (
    <Container>
      {/* Component UI */}
    </Container>
  );
}
```

### Database Migration Strategy
```bash
# Always follow this sequence:
1. npx prisma migrate dev --name descriptive_name  # Development
2. npx prisma generate                             # Update client
3. npm test                                        # Verify
4. npx prisma migrate deploy                       # Production
```

## Critical Path Dependencies

```mermaid
graph TD
    A[Lead Management] --> B[Document Upload]
    B --> C[Processing Pipeline]
    C --> D[Plan Viewer]
    D --> E[Interactive Editor]
    E --> F[Estimation Interface]
    F --> G[Quote Generation]
    
    style A fill:#90EE90
    style B fill:#FFE4B5
    style C fill:#FFE4B5
    style D fill:#FFB6C1
    style E fill:#FFB6C1
    style F fill:#FFB6C1
    style G fill:#FFB6C1
```

## Risk Mitigation

### High-Risk Areas
1. **AI Model Integration**: Start with mocked data, integrate real models later
2. **Canvas Performance**: Use virtualization for large floor plans
3. **Real-time Calculations**: Implement efficient caching and debouncing
4. **PDF Generation**: Use proven libraries (puppeteer, react-pdf)

### Mitigation Strategies
- **Incremental Delivery**: Ship working features every 2-3 days
- **Feature Flags**: Use environment variables to toggle features
- **Parallel Development**: Frontend and backend can progress independently
- **Mock First**: Build with mock data, replace with real implementations

## Development Checklist

### Daily Tasks
- [ ] Run existing tests before starting work
- [ ] Create/update tests for new features
- [ ] Update API documentation
- [ ] Commit with descriptive messages
- [ ] Review and address TODO comments

### Per Feature
- [ ] Write failing tests first (TDD)
- [ ] Implement minimal working solution
- [ ] Refactor for quality
- [ ] Add error handling
- [ ] Update documentation
- [ ] Get code review

### Per Sprint
- [ ] Demo to stakeholders
- [ ] Update deployment documentation
- [ ] Performance profiling
- [ ] Security review
- [ ] Update project roadmap

## Quick Start Commands

```bash
# Development environment
docker-compose up -d                    # Start infrastructure
npm install                             # Install dependencies
cd apps/api && npx prisma migrate dev  # Setup database
npm run dev                             # Start all services

# Testing
npm test                                # Run all tests
npx nx test api --watch               # Watch mode for API
npx nx test web --coverage            # Coverage for frontend

# Building
npm run build                          # Build all apps
npx nx build api                      # Build specific app
```

## Success Metrics

### MVP Completion (End of Week 5)
- ✅ Complete lead management system
- ✅ Working document upload and viewing
- ✅ Basic AI processing pipeline (can be mocked)
- ✅ Interactive floor plan editor
- ✅ Estimation and quote generation
- ✅ 80% test coverage on critical paths
- ✅ Deployment-ready with documentation

### Performance Targets
- API response time: <200ms for CRUD operations
- File upload: Handle up to 50MB PDFs
- Canvas rendering: 60fps for editing operations
- Quote generation: <5 seconds for complex projects

## Next Steps for Sonnet

1. **Immediate Actions**:
   - Review this plan and current codebase
   - Set up local development environment
   - Run existing tests to verify setup

2. **First Development Task**:
   - Complete the lead editing functionality (Story 1.3)
   - Focus on `apps/web/app/dashboard/sales-leads/` components
   - Ensure all CRUD operations work end-to-end

3. **Communication Protocol**:
   - Daily progress updates
   - Blockers identified immediately
   - Code commits every 2-4 hours
   - Questions asked early, not late

## Appendix: File Structure Reference

```
OLGulveProjektManager/
├── apps/
│   ├── api/               # Express.js backend
│   │   ├── prisma/        # Database schema
│   │   └── src/
│   │       ├── routes/    # API endpoints
│   │       ├── lib/       # Utilities
│   │       └── validators/# Input validation
│   ├── web/               # Next.js frontend
│   │   └── app/
│   │       ├── dashboard/ # Protected pages
│   │       └── auth/      # Authentication
│   └── ai-services/       # Python workers (to be created)
├── libs/shared/           # Shared types & validation
└── docker-compose.yml     # Infrastructure
```

## Final Notes

This plan prioritizes:
1. **Working Software**: Every phase produces usable features
2. **Risk Reduction**: Complex parts have fallback strategies
3. **Maintainability**: Clear patterns and comprehensive testing
4. **Efficiency**: Parallel work streams where possible

Remember: It's better to have a simple feature that works perfectly than a complex feature that's buggy. Build incrementally, test thoroughly, and maintain momentum.