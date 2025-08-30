# E-regnskab CSV Time Import System

This document describes the implementation of the e-regnskab CSV import system for time tracking in the OL Gulve Project Manager.

## Overview

The time import system allows administrators and users to upload CSV files containing time tracking data from e-regnskab systems. The system validates the data, processes it, and creates time entries with calculated costs.

## Features

- **CSV File Upload**: Support for CSV files up to 10MB
- **Data Validation**: Comprehensive validation of time entries, user emails, and project IDs
- **Error Reporting**: Detailed error reports for failed rows with specific error messages
- **Batch Processing**: Efficient processing of large CSV files
- **Import History**: Track all upload attempts with status and statistics
- **Cost Calculation**: Automatic calculation of total costs based on hours worked and hourly rates
- **User Permissions**: Role-based access control for import management
- **Duplicate Detection**: Prevent duplicate time entries
- **Business Rule Validation**: Enforce reasonable working hours and date constraints

## Database Schema

### TimeEntry Model
```sql
- id: String (CUID primary key)
- date: DateTime (entry date)
- startTime: DateTime (work start time)
- endTime: DateTime (work end time)
- hoursWorked: Float (calculated hours)
- description: String? (optional work description)
- hourlyRate: Decimal? (rate per hour)
- totalCost: Decimal? (calculated total cost)
- isApproved: Boolean (approval status)
- userId: String (foreign key to User)
- projectId: String (foreign key to Project)
- importId: String? (foreign key to TimeImport)
```

### TimeImport Model
```sql
- id: String (CUID primary key)
- filename: String (generated filename)
- originalName: String (original CSV filename)
- fileSize: Int (file size in bytes)
- status: TimeImportStatus (PENDING, PROCESSING, COMPLETED, FAILED, PARTIAL)
- totalRows: Int (total rows in CSV)
- successfulRows: Int (successfully processed rows)
- failedRows: Int (failed rows)
- errorReport: Json? (detailed error information)
- summary: Json? (processing summary with statistics)
- processedAt: DateTime? (completion timestamp)
- uploadedById: String (foreign key to User)
```

## API Endpoints

### Upload CSV File
```http
POST /api/time-imports/upload
Content-Type: multipart/form-data

Body: file (CSV file)
```

**Response:**
```json
{
  "data": {
    "importId": "clr123456789",
    "status": "COMPLETED",
    "summary": {
      "totalRows": 100,
      "successfulRows": 95,
      "failedRows": 5,
      "successRate": "95.0%"
    },
    "createdEntries": 95,
    "errors": 5,
    "message": "CSV import completed with some errors"
  }
}
```

### Get Import History
```http
GET /api/time-imports?page=1&pageSize=20&status=COMPLETED
```

### Get Import Details
```http
GET /api/time-imports/{importId}
```

### Delete Import
```http
DELETE /api/time-imports/{importId}
```

### Retry Failed Import
```http
POST /api/time-imports/{importId}/retry
```

### Download CSV Template
```http
GET /api/time-imports/template/download
```

### Get Import Statistics
```http
GET /api/time-imports/stats/summary
```

## Time Entries Management

### Get Time Entries
```http
GET /api/time-entries?page=1&pageSize=20&userId=clr123&projectId=clr456
```

### Create Time Entry
```http
POST /api/time-entries
Content-Type: application/json

{
  "date": "2024-01-15T00:00:00Z",
  "startTime": "2024-01-15T09:00:00Z",
  "endTime": "2024-01-15T17:00:00Z",
  "userEmail": "john.doe@company.com",
  "projectId": "clr123456789",
  "description": "Flooring installation work",
  "hourlyRate": 750.00
}
```

### Update Time Entry
```http
PUT /api/time-entries/{entryId}
Content-Type: application/json

{
  "description": "Updated description",
  "hourlyRate": 800.00,
  "isApproved": true
}
```

### Delete Time Entry
```http
DELETE /api/time-entries/{entryId}
```

### Bulk Approve Time Entries (Admin Only)
```http
POST /api/time-entries/bulk-approve
Content-Type: application/json

{
  "timeEntryIds": ["clr123", "clr456", "clr789"]
}
```

### Get Time Entry Statistics
```http
GET /api/time-entries/stats/summary
```

## CSV Format

### Required Headers
- `date`: Entry date (YYYY-MM-DD format)
- `startTime`: Start time (HH:MM format)
- `endTime`: End time (HH:MM format)
- `userEmail`: User email address
- `projectId`: Project ID (CUID)

### Optional Headers
- `description`: Work description
- `hourlyRate`: Hourly rate (decimal number)

### Example CSV
```csv
date,startTime,endTime,userEmail,projectId,description,hourlyRate
2024-01-15,09:00,17:00,john.doe@company.com,clr123456789,Flooring installation work,750.00
2024-01-16,08:30,16:30,jane.smith@company.com,clr123456789,Quality control inspection,650.00
2024-01-17,10:00,15:00,bob.wilson@company.com,clr987654321,Project management,500.00
```

## Validation Rules

### Data Validation
- **Email Format**: Must be valid email address
- **Project ID**: Must exist in database
- **User**: Must exist in database (by email)
- **Date Format**: Must be valid ISO date
- **Time Format**: Must be valid time (HH:MM)
- **Time Range**: End time must be after start time
- **Working Hours**: Duration between 6 minutes and 24 hours
- **Hourly Rate**: Must be positive number if provided

### Business Rules
- **Future Dates**: Entry date cannot be in the future
- **Historical Limit**: Entry date cannot be more than 2 years old
- **Duplicate Prevention**: No duplicate entries for same user, project, date, and time
- **Reasonable Rates**: Hourly rate warnings for values > 10,000

### File Constraints
- **File Type**: Must be CSV (text/csv, application/csv, or .csv extension)
- **File Size**: Maximum 10MB
- **Encoding**: UTF-8 with BOM support
- **Headers**: Case-insensitive header matching

## Error Handling

### CSV Parsing Errors
- Missing required headers
- Invalid data formats
- Business rule violations
- File format issues

### Processing Errors
- User not found
- Project not found
- Duplicate entries
- Database constraint violations

### Error Report Format
```json
{
  "summary": "Found 5 error(s) in CSV file",
  "details": [
    {
      "row": 3,
      "field": "userEmail",
      "message": "User with email 'nonexistent@company.com' not found",
      "data": {
        "userEmail": "nonexistent@company.com"
      }
    }
  ]
}
```

## Security

### Authentication
- JWT token required for all endpoints
- User information extracted from token
- Token validation with database lookup

### Authorization
- **Users**: Can only manage their own time entries
- **Admins**: Can manage all time entries and imports
- **Import Deletion**: Only admin or uploader can delete imports
- **Approval**: Only admins can approve time entries

### Input Validation
- Comprehensive Zod schema validation
- SQL injection prevention with Prisma ORM
- File type and size validation
- Rate limiting on upload endpoints

## Performance Considerations

### Database Optimization
- Indexed columns: userId, projectId, date, importId
- Efficient queries with proper WHERE clauses
- Pagination for large result sets
- Aggregation queries for statistics

### File Processing
- Memory-efficient CSV streaming
- Batch database operations
- Progress tracking for large files
- Error accumulation without stopping processing

### Caching
- User and project validation caching during import
- Result caching for statistics endpoints
- Connection pooling for database

## Monitoring and Logging

### Import Tracking
- All imports logged with status and timestamps
- Error reports stored for analysis
- Processing time tracking
- Success rate monitoring

### Audit Trail
- User actions logged
- Import history preserved
- Time entry modifications tracked
- Administrative actions recorded

## Testing

### Unit Tests
- CSV parser validation
- Business rule enforcement
- Error handling scenarios
- Data transformation logic

### Integration Tests
- API endpoint functionality
- Authentication and authorization
- Database operations
- File upload handling

### Test Coverage
- Positive and negative test cases
- Edge cases and boundary conditions
- Error scenarios and recovery
- Performance and load testing

## Deployment

### Environment Variables
```bash
DATABASE_URL=postgresql://user:password@localhost:5432/olgulve_db
JWT_SECRET=your-secret-key
```

### Database Migration
```bash
npx prisma migrate deploy
```

### Dependencies
- csv-parse: CSV parsing library
- multer: File upload handling
- jsonwebtoken: JWT authentication
- zod: Schema validation
- prisma: Database ORM

## Usage Examples

### Basic Import Workflow
1. User uploads CSV file via API or web interface
2. System validates file format and headers
3. Each row is parsed and validated
4. Valid entries are created in database
5. Error report generated for failed rows
6. Import summary returned to user

### Admin Management
1. Admin reviews import history
2. Views detailed error reports
3. Approves or rejects time entries
4. Manages user permissions
5. Monitors system statistics

### Error Resolution
1. User receives error report
2. Corrects issues in source data
3. Re-uploads corrected CSV file
4. System processes only new/changed entries
5. Validates against existing data

This implementation provides a robust, scalable solution for importing time tracking data from e-regnskab systems with comprehensive validation, error handling, and administrative controls.