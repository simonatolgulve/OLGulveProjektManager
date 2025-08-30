# Sales Case to Project Conversion API

This document describes the API endpoints for managing sales cases and their conversion to projects.

## Overview

The sales case to project conversion system allows won sales cases to be converted into active projects with the following key features:

- **Atomic Conversion**: The entire conversion process is wrapped in a database transaction
- **Estimate Locking**: Latest estimate is locked and marked as approved during conversion
- **Data Inheritance**: Project inherits client data and estimates from the sales case
- **Workspace Creation**: Project workspace is automatically created
- **Graceful Error Handling**: Comprehensive validation and rollback mechanisms

## API Endpoints

### Sales Cases Management

#### GET /api/sales-cases
Get all sales cases with pagination and filtering.

**Query Parameters:**
- `page` (number, default: 1): Page number
- `pageSize` (number, default: 20): Items per page
- `search` (string, optional): Search in case number, title, description, or lead info
- `stage` (SalesCaseStage, optional): Filter by sales case stage
- `ownerId` (string, optional): Filter by owner ID
- `hasProject` (boolean, optional): Filter by project association
- `sortBy` (string, optional): Field to sort by
- `sortOrder` ('asc' | 'desc', default: 'desc'): Sort order

**Response:**
```json
{
  "salesCases": [...],
  "total": 25,
  "page": 1,
  "pageSize": 20,
  "totalPages": 2
}
```

#### GET /api/sales-cases/:id
Get specific sales case with all related data.

**Response:**
```json
{
  "id": "sales_case_id",
  "caseNumber": "SC-0001",
  "title": "Flooring Project",
  "description": "...",
  "stage": "CLOSED_WON",
  "probability": 0.9,
  "expectedRevenue": 50000,
  "actualRevenue": 45000,
  "owner": { ... },
  "lead": { ... },
  "project": { ... },
  "estimates": [...]
}
```

#### POST /api/sales-cases
Create a new sales case.

**Request Body:**
```json
{
  "title": "Flooring Project",
  "description": "Description of the project",
  "leadId": "lead_id",
  "ownerId": "user_id",
  "expectedRevenue": 50000
}
```

#### PUT /api/sales-cases/:id
Update an existing sales case.

**Request Body:**
```json
{
  "title": "Updated Title",
  "stage": "PROPOSAL",
  "probability": 0.7,
  "expectedRevenue": 60000
}
```

#### DELETE /api/sales-cases/:id
Delete a sales case (with business rule validation).

**Business Rules:**
- Cannot delete sales cases with associated projects containing documents, estimates, or rooms
- Suggests status update instead of deletion for cases with significant data

### Sales Case to Project Conversion

#### GET /api/sales-cases/:id/conversion-eligibility
Check if a sales case can be converted to a project.

**Response:**
```json
{
  "canConvert": true,
  "reasons": [],
  "warnings": [
    "Multiple estimates found (3). The latest estimate will be locked by default."
  ],
  "eligibilityChecks": {
    "isWonStage": true,
    "hasNoExistingProject": true,
    "hasEstimates": true,
    "hasApprovedEstimates": false
  },
  "availableEstimates": [...],
  "recommendedEstimate": { ... }
}
```

**Eligibility Criteria:**
- Sales case must be in `CLOSED_WON` stage
- Sales case must not already have an associated project
- Sales case must have at least one estimate

#### POST /api/sales-cases/:id/convert-to-project
Convert a won sales case to an active project.

**Request Body:**
```json
{
  "projectName": "Custom Project Name",
  "projectDescription": "Custom description",
  "estimateToLock": "estimate_id",
  "preserveSalesCaseData": true
}
```

**Request Parameters:**
- `projectName` (string, optional): Custom project name (defaults to sales case title)
- `projectDescription` (string, optional): Custom project description (defaults to sales case description)
- `estimateToLock` (string, optional): Specific estimate ID to lock (defaults to latest estimate)
- `preserveSalesCaseData` (boolean, default: true): Whether to preserve sales case data after conversion

**Response:**
```json
{
  "message": "Sales case successfully converted to project",
  "result": {
    "project": {
      "id": "project_id",
      "name": "Project Name",
      "description": "...",
      "status": "PLANNING",
      "salesCaseId": "sales_case_id",
      "user": { ... },
      "salesCase": { ... },
      "estimates": [...],
      "_count": {
        "documents": 0,
        "rooms": 0,
        "estimates": 1
      }
    },
    "lockedEstimate": {
      "id": "estimate_id",
      "status": "APPROVED",
      "totalAmount": 50000,
      "items": [...]
    },
    "salesCase": { ... },
    "conversionMetadata": {
      "convertedAt": "2024-01-15T10:30:00Z",
      "originalSalesCaseId": "sales_case_id",
      "lockedEstimateId": "estimate_id",
      "preservedSalesCaseData": true,
      "clientInfo": {
        "clientFirstName": "John",
        "clientLastName": "Doe",
        "clientEmail": "john@example.com",
        "clientPhone": "+45 12345678",
        "clientCompany": "ABC Company"
      }
    }
  }
}
```

## Conversion Process

### Step-by-Step Flow

1. **Validation**
   - Verify sales case exists and is in `CLOSED_WON` stage
   - Ensure no existing project is associated
   - Confirm at least one estimate exists

2. **Estimate Selection**
   - Use specified estimate or select latest estimate
   - Validate estimate belongs to the sales case

3. **Project Creation**
   - Create new project with inherited data
   - Set status to `PLANNING`
   - Link to sales case and owner

4. **Estimate Locking**
   - Update selected estimate status to `APPROVED`
   - Link estimate to new project
   - Update other estimates to reference the project

5. **Sales Case Update**
   - Optionally update sales case status
   - Set actual revenue from locked estimate
   - Record conversion timestamp

6. **Workspace Creation**
   - Project workspace is automatically available
   - Inherited estimates are accessible
   - Client information is preserved

### Error Handling

**Common Errors:**
- `400 Validation Error`: Sales case not in won stage, already has project, or missing estimates
- `404 Not Found`: Sales case or specified estimate not found
- `500 Internal Server Error`: Database transaction failure

**Rollback Mechanism:**
- All operations are wrapped in a database transaction
- Any failure during conversion rolls back all changes
- Original sales case and estimates remain unchanged

### Business Rules

1. **Sales Case Status**: Only `CLOSED_WON` sales cases can be converted
2. **Uniqueness**: Each sales case can only be converted once
3. **Estimate Requirement**: At least one estimate must exist
4. **Data Integrity**: All related data is preserved and properly linked
5. **Atomicity**: Conversion is all-or-nothing

### Client Information Inheritance

The conversion process preserves client information from the associated lead:

```json
{
  "clientInfo": {
    "clientFirstName": "John",
    "clientLastName": "Doe", 
    "clientEmail": "john.doe@example.com",
    "clientPhone": "+45 12345678",
    "clientCompany": "ABC Company"
  }
}
```

This information is stored in the conversion metadata and can be used for project management and client communication.

## Integration Points

### Frontend Integration
- Sales case list view with conversion status indicators
- Conversion eligibility checker before showing conversion button
- Conversion wizard with estimate selection
- Project workspace redirection after successful conversion

### Database Schema Updates
- `Project.salesCaseId` links projects back to originating sales cases
- `Estimate.projectId` links estimates to projects
- Conversion metadata stored in response for audit trails

### Notification System
- WebSocket notifications for conversion completion
- Email notifications to project stakeholders
- Activity logs for audit purposes

## Testing

The API includes comprehensive test coverage:

- Unit tests for all endpoints
- Integration tests for conversion flow
- Error scenario testing
- Business rule validation testing

Run tests with:
```bash
npm test -- sales-cases.test.ts
```

## Security Considerations

- All endpoints require proper authentication
- Owner/user validation prevents unauthorized access
- Transaction isolation ensures data consistency
- Input validation prevents malicious data injection

## Performance Considerations

- Database transactions are kept as short as possible
- Eager loading of related data reduces query count
- Pagination prevents large dataset issues
- Indexes on foreign keys optimize query performance