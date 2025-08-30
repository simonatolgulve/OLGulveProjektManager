# Platform Governance API Endpoints

## Base URL: `/api/governance`

### 📊 Dashboard & Overview

#### GET `/api/governance/`
**Description**: Main governance dashboard with summary statistics  
**Authentication**: Required  
**Response**: Dashboard overview with metrics and recent activity  

#### GET `/api/governance/dashboard/metrics`
**Description**: Detailed metrics with trend analysis  
**Parameters**:
- `timeframe`: 7d, 30d, 90d (default: 30d)
**Response**: Comprehensive metrics and trends  

#### GET `/api/governance/health`
**Description**: Governance system health check  
**Authentication**: None  
**Response**: System health status and component availability  

---

### 🚀 Feature Management

#### GET `/api/governance/features`
**Description**: List features with filtering and pagination  
**Parameters**:
- `status`: DEVELOPMENT, TESTING, STAGING, PRODUCTION, DEPRECATED, ROLLBACK
- `category`: Feature category filter
- `search`: Text search across name, key, description
- `page`: Page number (default: 1)
- `limit`: Items per page (default: 20)

#### GET `/api/governance/features/:id`
**Description**: Get detailed feature information  
**Response**: Complete feature data with dependencies, history, and test results  

#### POST `/api/governance/features`
**Description**: Create new feature  
**Body**:
```json
{
  "key": "feature-key",
  "name": "Feature Name",
  "description": "Optional description",
  "category": "Feature Category",
  "version": "1.0.0",
  "metadata": {}
}
```

#### PUT `/api/governance/features/:id`
**Description**: Update feature information  

#### POST `/api/governance/features/:id/status`
**Description**: Update feature status with change freeze validation  
**Body**:
```json
{
  "status": "PRODUCTION",
  "reason": "Ready for production deployment",
  "metadata": {}
}
```

#### POST `/api/governance/features/:id/dependencies`
**Description**: Add feature dependency  
**Body**:
```json
{
  "dependsOnKey": "other-feature-key",
  "dependencyType": "REQUIRED",
  "version": "1.0.0",
  "description": "Dependency description"
}
```

#### DELETE `/api/governance/features/:id/dependencies/:dependencyId`
**Description**: Remove feature dependency  

#### GET `/api/governance/features/:id/dependency-map`
**Description**: Get visualization data for feature dependencies  

---

### 📦 Release Management

#### GET `/api/governance/releases`
**Description**: List releases with filtering  
**Parameters**:
- `status`: PLANNED, IN_PROGRESS, TESTING, READY, DEPLOYED, ROLLED_BACK, CANCELLED
- `releaseType`: MAJOR, MINOR, PATCH, HOTFIX
- `search`: Text search
- `page`, `limit`: Pagination

#### GET `/api/governance/releases/:id`
**Description**: Get detailed release information  

#### POST `/api/governance/releases`
**Description**: Create new release  
**Body**:
```json
{
  "version": "1.2.0",
  "title": "Release Title",
  "description": "Release description",
  "releaseType": "MINOR",
  "targetDate": "2024-12-31T23:59:59.000Z",
  "featureIds": ["feature-id-1", "feature-id-2"],
  "metadata": {}
}
```

#### PUT `/api/governance/releases/:id`
**Description**: Update release information  

#### POST `/api/governance/releases/:id/status`
**Description**: Update release status with validation  
**Body**:
```json
{
  "status": "DEPLOYED",
  "metadata": {}
}
```

#### POST `/api/governance/releases/:id/features`
**Description**: Add feature to release  
**Body**:
```json
{
  "featureId": "feature-id",
  "included": true,
  "notes": "Optional notes"
}
```

#### DELETE `/api/governance/releases/:id/features/:featureId`
**Description**: Remove feature from release  

#### POST `/api/governance/releases/:id/approvals`
**Description**: Create approval request  
**Body**:
```json
{
  "type": "TECHNICAL",
  "featureId": "optional-feature-id",
  "metadata": {}
}
```

#### POST `/api/governance/releases/:id/approvals/:approvalId/respond`
**Description**: Respond to approval request  
**Body**:
```json
{
  "status": "APPROVED",
  "reason": "Approval reason"
}
```

#### GET `/api/governance/releases/:id/changelog`
**Description**: Generate automated release notes and changelog  

---

### 🧊 Change Freeze Management

#### GET `/api/governance/change-freeze`
**Description**: List change freezes  
**Parameters**:
- `status`: PLANNED, ACTIVE, ENDED, CANCELLED
- `active`: true (filter for currently active freezes)
- `page`, `limit`: Pagination

#### GET `/api/governance/change-freeze/:id`
**Description**: Get detailed change freeze information  

#### POST `/api/governance/change-freeze`
**Description**: Create change freeze  
**Body**:
```json
{
  "title": "Holiday Freeze",
  "description": "No deployments during holidays",
  "reason": "Holiday period stability",
  "startDate": "2024-12-20T00:00:00.000Z",
  "endDate": "2024-01-02T23:59:59.000Z",
  "exemptions": ["critical-fix-feature"],
  "metadata": {}
}
```

#### PUT `/api/governance/change-freeze/:id`
**Description**: Update change freeze  

#### POST `/api/governance/change-freeze/:id/status`
**Description**: Update freeze status  

#### GET `/api/governance/change-freeze/:id/violations`
**Description**: Get freeze violations  

#### POST `/api/governance/change-freeze/:id/violations/:violationId/override`
**Description**: Override freeze violation (admin only)  

---

### 🧪 Test Results Integration

#### POST `/api/governance/test-results`
**Description**: Record test results from CI/CD  
**Body**:
```json
{
  "featureId": "feature-id",
  "testSuite": "unit-tests",
  "testType": "UNIT",
  "status": "PASSED",
  "coverage": 85.5,
  "duration": 1200,
  "details": {},
  "artifactUrl": "https://ci.example.com/artifacts/123",
  "buildId": "build-123",
  "commitSha": "abc123def456"
}
```

#### GET `/api/governance/test-results`
**Description**: Query test results with filtering  
**Parameters**:
- `featureId`: Filter by feature
- `testType`: UNIT, INTEGRATION, E2E, PERFORMANCE, SECURITY, ACCESSIBILITY
- `status`: PASSED, FAILED, SKIPPED, ERROR
- `testSuite`: Filter by test suite
- `buildId`: Filter by build
- `startDate`, `endDate`: Date range
- `page`, `limit`: Pagination

#### GET `/api/governance/test-results/:id`
**Description**: Get detailed test result  

#### GET `/api/governance/test-results/summary`
**Description**: Get test results summary and trends  

#### GET `/api/governance/test-results/coverage`
**Description**: Get test coverage metrics by feature/category  

---

### 📈 Uptime & SLA Monitoring

#### POST `/api/governance/uptime/record`
**Description**: Record system uptime data point  
**Body**:
```json
{
  "service": "api",
  "status": "UP",
  "responseTime": 150,
  "errorRate": 0.1,
  "metadata": {},
  "incident": "optional-incident-id"
}
```

#### GET `/api/governance/uptime/records`
**Description**: Get uptime records with filtering  
**Parameters**:
- `service`: Filter by service name
- `status`: UP, DOWN, DEGRADED, MAINTENANCE
- `startDate`, `endDate`: Date range
- `page`, `limit`: Pagination

#### GET `/api/governance/uptime/status`
**Description**: Get current system status overview  

#### GET `/api/governance/uptime/metrics`
**Description**: Get SLA metrics and availability calculations  
**Parameters**:
- `service`: Filter by service
- `timeframe`: 7d, 30d, 90d (default: 30d)

#### GET `/api/governance/uptime/incidents`
**Description**: Get uptime incidents and their impact  

---

### 🔄 Rollback Management

#### GET `/api/governance/rollbacks`
**Description**: List rollback history  

#### POST `/api/governance/rollbacks`
**Description**: Create rollback plan  
**Body**:
```json
{
  "releaseId": "release-id",
  "featureId": "feature-id",
  "reason": "Critical bug found",
  "fromVersion": "1.2.0",
  "toVersion": "1.1.5"
}
```

#### POST `/api/governance/rollbacks/:id/execute`
**Description**: Execute planned rollback  

---

## 🔐 Authentication

All endpoints (except health checks) require JWT authentication:
```
Authorization: Bearer <jwt-token>
```

## 📝 Response Format

### Success Response
```json
{
  "success": true,
  "data": { /* response data */ },
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

### Error Response
```json
{
  "success": false,
  "error": "Error message",
  "code": 400,
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

## 🔄 Webhooks (Future Enhancement)

The system is designed to support webhooks for:
- Feature status changes
- Release deployments
- Freeze violations
- Test failures
- SLA breaches

## 📊 Integration Examples

### CI/CD Integration
```bash
# Record test results
curl -X POST /api/governance/test-results \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "featureId": "auth-improvement",
    "testSuite": "integration-tests",
    "testType": "INTEGRATION", 
    "status": "PASSED",
    "coverage": 92.5,
    "buildId": "build-456"
  }'

# Update feature status
curl -X POST /api/governance/features/abc123/status \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "PRODUCTION",
    "reason": "All tests passed, ready for production"
  }'
```

### Monitoring Integration
```bash
# Record uptime
curl -X POST /api/governance/uptime/record \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "service": "api",
    "status": "UP", 
    "responseTime": 145,
    "errorRate": 0.05
  }'
```