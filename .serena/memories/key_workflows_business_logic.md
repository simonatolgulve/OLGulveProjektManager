# OLGulveProjektManager - Key Workflows & Business Logic

## Core Business Workflows

### 1. Lead Management Workflow

#### Lead Lifecycle States
```
NEW → CONTACTED → QUALIFIED → PROPOSAL → NEGOTIATION → CLOSED_WON/CLOSED_LOST
```

**Key Features:**
- Lead capture with contact information
- Status progression tracking with history
- Assignment to sales representatives
- Notes and interaction tracking
- Source attribution for marketing analysis

**Database Flow:**
- `Lead` entity with status tracking
- `LeadStatusHistory` for audit trail
- `User` assignment for ownership
- Integration with `SalesCase` for opportunities

### 2. Sales Case Management

#### Sales Pipeline Stages
```
QUALIFICATION → NEEDS_ANALYSIS → PROPOSAL → NEGOTIATION → CLOSED_WON/CLOSED_LOST
```

**Key Features:**
- Probability scoring for forecasting
- Expected revenue tracking
- Win/loss analysis with reasons
- Timeline management with close dates
- Link to leads and resulting projects

**Business Logic:**
- Revenue tracking and reporting
- Pipeline probability calculations
- Sales performance metrics
- Conversion rate analysis

### 3. Document Processing & AI Analysis Workflow

#### Processing Pipeline
```
Upload → Storage → AI Analysis → Confidence Scoring → Review/Approval → Integration
```

**AI Processing Steps:**
1. **Document Upload**: Files stored in MinIO object storage
2. **Queue Processing**: RabbitMQ job queuing for async processing
3. **AI Analysis**: Python service with YOLOv8 processing
   - Floor plan image recognition
   - Room boundary detection
   - Object and material identification
   - Measurement calculations
   - Area and perimeter analysis
4. **Confidence Scoring**: AI confidence assessment (0-1 scale)
5. **Review Item Generation**: Low-confidence results flagged for human review
6. **Human Validation**: Expert review of AI suggestions
7. **Data Integration**: Validated results integrated into project data

**Review Item Types:**
- `DOCUMENT`: General document processing issues
- `ROOM_DETECTION`: Room boundary accuracy
- `MEASUREMENT`: Area and dimension validation
- `MATERIAL_CLASSIFICATION`: Material type identification
- `OBJECT_DETECTION`: Fixture and feature recognition

### 4. Project Management Workflow

#### Project Lifecycle
```
PLANNING → IN_PROGRESS → REVIEW → COMPLETED/CANCELLED
```

**Key Components:**
- Project metadata (address, type, dates)
- Document association and processing
- Room definitions and specifications
- Cost estimation and quote generation
- Progress tracking and status updates

**Integration Points:**
- Links to sales cases and leads
- Document processing results
- Room specifications and measurements
- Estimates and quotes
- Review items for validation

### 5. Estimation & Pricing Workflow

#### Estimation Process
```
Room Analysis → Material Selection → Quantity Calculation → Pricing → Quote Generation
```

**Estimation Components:**
- **Room Specifications**: Material types, quantities, measurements
- **Pricebook Integration**: Standard pricing for materials and labor
- **Estimate Items**: Detailed line items with quantities and pricing
- **Discount Management**: Project-level and item-level discounts
- **Tax Calculations**: Automated tax computation
- **Version Control**: Multiple estimate versions per project

**Pricing Logic:**
- Base pricing from pricebook items
- Quantity-based calculations
- Discount application
- Tax computation
- Total cost aggregation

### 6. Quote Generation & Management

#### Quote Lifecycle
```
DRAFT → SENT → ACCEPTED/REJECTED/EXPIRED
```

**Quote Features:**
- Professional PDF generation
- Version control and revisions
- Validity periods and expiration
- Digital acceptance tracking
- Integration with project creation

**Business Rules:**
- Quote numbering system
- Version increment logic
- Expiration date calculations
- Acceptance workflow
- Project conversion triggers

### 7. Review & Quality Assurance Workflow

#### Review Process
```
AI Processing → Confidence Assessment → Review Assignment → Human Review → Approval/Rejection → Integration
```

**Review Priorities:**
- `CRITICAL`: Immediate attention required
- `HIGH`: Priority review within 24 hours  
- `MEDIUM`: Standard review queue
- `LOW`: Batch processing acceptable

**Review States:**
- `PENDING`: Awaiting review assignment
- `IN_REVIEW`: Currently being reviewed
- `APPROVED`: Validated and ready for integration
- `REJECTED`: Requires reprocessing or correction
- `NEEDS_CLARIFICATION`: Additional information required

### 8. User Management & Access Control

#### Role-Based Access Control
- **USER**: Basic project access
- **MANAGER**: Team management and advanced features
- **ADMIN**: System administration and configuration

**Permission System:**
- JSON-based permission definitions
- Fine-grained access control
- Multi-role assignments per user
- Time-based role assignments

### 9. Analytics & Reporting Workflow

#### Dashboard Metrics
- New leads count and trends
- Pending quotes and pipeline value
- Low-confidence AI items requiring review
- Monthly completion statistics
- Revenue tracking and projections
- Growth percentage calculations

**Business Intelligence:**
- Lead conversion analytics
- Sales pipeline reporting
- AI accuracy metrics
- Processing efficiency tracking
- User productivity metrics

## Integration Patterns

### API Integration
- RESTful endpoint design
- Standardized response formats
- Error handling and status codes
- Authentication and authorization
- File upload and processing

### Real-time Updates
- Background job processing
- Status change notifications
- Progress tracking updates
- Real-time dashboard metrics

### Data Consistency
- Transactional operations
- Foreign key constraints
- Cascade delete protection
- Audit trail maintenance
- Version control for documents

This comprehensive workflow system supports the complete lifecycle of flooring projects from initial lead capture through final project completion, with AI-enhanced processing and comprehensive quality assurance mechanisms.