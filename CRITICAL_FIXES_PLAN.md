# Critical System Fixes Plan

## Executive Summary
Karen's audit revealed that while sophisticated code exists, the system is fundamentally broken at the integration level. This plan addresses all critical failures systematically.

## Critical Issues Identified

### 🔴 Priority 1: Database Schema Mismatches (BLOCKING ALL)
- Missing fields: `active`, `completedAt`, `totalValue` 
- Prisma validation errors crashing cache warmer
- Schema out of sync with application code

### 🔴 Priority 2: API Server Instability
- Continuous Prisma validation errors
- Cache warming failing every 5 minutes
- Error cascade preventing all operations

### 🔴 Priority 3: Authentication/Integration Broken
- Customer portal can't authenticate
- API returning 401/404 errors
- WebSocket connections failing

### 🔴 Priority 4: Storage Systems Disabled
- Audit logs not stored (commented out)
- Cache metrics not persisted
- Data retention policies not enforced

### 🔴 Priority 5: Test Infrastructure Non-functional
- Playwright can't find test files
- Test configuration misconfigured
- E2E tests would fail on broken API

## Fix Execution Plan

### Phase 1: Database Schema Fix (CRITICAL - 30 mins)
**Agent: database-optimizer**
**Tasks:**
1. Analyze current Prisma schema vs code expectations
2. Add missing fields to appropriate models
3. Generate and apply migrations
4. Verify schema alignment

### Phase 2: API Stabilization (HIGH - 1 hour)
**Agent: ultrathink-debugger**
**Tasks:**
1. Fix cache warmer error handling
2. Add graceful degradation for missing fields
3. Implement proper error boundaries
4. Restart services cleanly

### Phase 3: Parallel Fixes (MEDIUM - 2 hours)
**Three agents working in parallel:**

#### Agent 1: backend-architect
- Fix authentication endpoints
- Repair API route registrations
- Enable CORS properly
- Fix WebSocket authentication

#### Agent 2: database-admin
- Enable audit log storage
- Uncomment database writes
- Fix data retention jobs
- Verify storage operations

#### Agent 3: test-automator
- Fix Playwright configuration
- Update test file paths
- Create smoke tests
- Verify test execution

### Phase 4: Integration Verification (1 hour)
**Agent: devops-troubleshooter**
**Tasks:**
1. Verify all services communicating
2. Test authentication flow
3. Confirm cache is working
4. Run smoke tests
5. Generate health report

## Specific Fixes Required

### 1. Database Schema Updates
```prisma
model Project {
  // Add missing fields
  active      Boolean   @default(true)
  completedAt DateTime?
  totalValue  Decimal?  @db.Decimal(10, 2)
}

model Lead {
  // Add missing field
  active Boolean @default(true)
}
```

### 2. Cache Warmer Fix
```typescript
// Add error handling and field validation
async warmDashboardStats() {
  try {
    const projects = await prisma.project.findMany({
      where: { active: true ?? {} }, // Graceful handling
      select: {
        id: true,
        name: true,
        status: true,
        totalValue: true // Make optional
      }
    });
    // Process with defaults for missing fields
  } catch (error) {
    logger.error('Cache warming failed gracefully', error);
    // Return cached or default data
  }
}
```

### 3. Enable Audit Storage
```typescript
// Uncomment in audit-logger-enhanced.ts
async logAudit(entry: AuditEntry) {
  // UNCOMMENT THIS:
  await prisma.auditLog.create({ 
    data: entry 
  });
}
```

### 4. Fix Test Configuration
```javascript
// playwright.config.ts
export default defineConfig({
  testDir: './e2e', // Fix path
  testMatch: '**/*.spec.ts', // Fix pattern
});
```

## Success Criteria

### Must Fix:
- [ ] API server runs without errors for 10+ minutes
- [ ] No Prisma validation errors in logs
- [ ] Authentication endpoints return 200 OK
- [ ] Cache warming succeeds
- [ ] Audit logs stored in database

### Should Fix:
- [ ] Customer portal can authenticate
- [ ] Tests can execute (even if failing)
- [ ] Cache metrics available
- [ ] WebSocket connections work

### Nice to Have:
- [ ] Performance metrics validated
- [ ] All E2E tests passing
- [ ] Full cache optimization

## Risk Mitigation

### Backup Current State
```bash
# Before starting fixes
pg_dump olgulve_db > backup_before_fixes.sql
git stash
git checkout -b critical-fixes
```

### Rollback Plan
- Keep development server logs
- Document each change
- Test incrementally
- Have rollback scripts ready

## Execution Timeline

| Phase | Duration | Agents | Dependency |
|-------|----------|--------|------------|
| Phase 1 | 30 mins | database-optimizer | None |
| Phase 2 | 1 hour | ultrathink-debugger | Phase 1 |
| Phase 3 | 2 hours | 3 parallel agents | Phase 2 |
| Phase 4 | 1 hour | devops-troubleshooter | Phase 3 |

**Total Time: ~4.5 hours**

## Post-Fix Validation

1. Run health checks on all services
2. Execute smoke tests
3. Verify Karen's issues are resolved
4. Document actual vs claimed functionality
5. Update task statuses honestly

---

*Plan Created: 2025-08-25*
*Severity: CRITICAL*
*Must Complete: TODAY*