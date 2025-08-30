# Gustav Test Runner - E2E Testing Integration

## Overview
The Gustav Test Runner integrates Playwright end-to-end testing into the milestone validation workflow, ensuring comprehensive testing of user interfaces and workflows before milestone completion.

## Test Execution Workflows

### Full Test Suite Execution
```bash
# Run all e2e tests
npm run test:e2e

# Run tests with visual output
npm run test:e2e:headed

# Debug tests interactively
npm run test:e2e:debug
```

### Targeted Test Execution
```bash
# Test specific feature area
npx playwright test e2e/auth
npx playwright test e2e/dashboard
npx playwright test e2e/leads
npx playwright test e2e/uploads
npx playwright test e2e/workspace

# Run specific test file
npx playwright test e2e/auth/signin.spec.ts

# Run tests matching pattern
npx playwright test -g "should create a new lead"
```

### Browser-Specific Testing
```bash
# Test on specific browser
npx playwright test --project=chromium
npx playwright test --project=firefox
npx playwright test --project=webkit

# Test on mobile viewports
npx playwright test --project="Mobile Chrome"
npx playwright test --project="Mobile Safari"
```

## Milestone Validation Integration

### Pre-Milestone Testing
Before marking a milestone complete, run comprehensive tests:

```bash
# 1. Ensure services are running
docker-compose up -d
npm run dev

# 2. Run full test suite
npm run test:e2e

# 3. Generate test report
npx playwright show-report
```

### Test Coverage Requirements
- **Authentication**: 100% coverage of sign-in/sign-out flows
- **Core Features**: >90% coverage of CRUD operations
- **Navigation**: 100% coverage of main navigation paths
- **Responsive Design**: Tests on desktop, tablet, and mobile
- **Error Handling**: Coverage of error states and edge cases

### Validation Checklist
- [ ] All authentication tests passing
- [ ] Dashboard navigation tests passing
- [ ] Sales leads CRUD tests passing
- [ ] File upload workflow tests passing
- [ ] Workspace interface tests passing
- [ ] Cross-browser compatibility verified
- [ ] Mobile responsiveness verified
- [ ] Error handling verified

## Test Data Management

### Setup Test Data
```javascript
// Before tests
- Create test users with known credentials
- Seed sample leads and documents
- Configure test environment variables

// After tests
- Clean up test data
- Reset database state
- Clear uploaded files
```

### Environment Configuration
```bash
# .env.test
PLAYWRIGHT_BASE_URL=http://localhost:3001
TEST_ADMIN_EMAIL=admin@olgulve.test
TEST_ADMIN_PASSWORD=AdminTest123!
TEST_MANAGER_EMAIL=manager@olgulve.test
TEST_MANAGER_PASSWORD=ManagerTest123!
TEST_USER_EMAIL=user@olgulve.test
TEST_USER_PASSWORD=UserTest123!
```

## CI/CD Integration

### GitHub Actions Workflow
```yaml
name: E2E Tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: npm ci
      - run: npx playwright install
      - run: npm run dev &
      - run: npx wait-on http://localhost:3333/health http://localhost:3000
      - run: npm run test:e2e
      - uses: actions/upload-artifact@v3
        if: failure()
        with:
          name: playwright-report
          path: apps/web/playwright-report/
```

### Docker Integration
```bash
# Run tests in Docker
docker-compose up -d
docker exec -it web-container npm run test:e2e
```

## Test Reporting

### Generate Reports
```bash
# HTML report
npx playwright show-report

# JSON report for analysis
cat test-results.json | jq '.'

# JUnit format for CI
npx playwright test --reporter=junit
```

### Failure Analysis
When tests fail:
1. Check screenshots in `playwright-report/`
2. Review video recordings for failed tests
3. Examine trace files for detailed execution
4. Check console logs and network requests

## Rollback Procedures

### Test Failure Response
If e2e tests fail during validation:

```bash
# 1. Identify failing tests
npx playwright test --reporter=list | grep FAIL

# 2. Run failing tests in debug mode
npx playwright test --debug <failing-test>

# 3. Fix issues and re-run
npm run test:e2e

# 4. If unable to fix, rollback changes
git checkout HEAD~1
npm install
npm run test:e2e
```

## Performance Monitoring

### Test Execution Metrics
- **Target**: Full suite < 5 minutes
- **Parallel Execution**: Use multiple workers
- **Resource Usage**: Monitor CPU/memory during tests

### Optimization Tips
```bash
# Run tests in parallel
npx playwright test --workers=4

# Run only smoke tests for quick validation
npx playwright test --grep @smoke

# Skip slow tests during development
npx playwright test --grep-invert @slow
```

## Debugging Guide

### Common Issues

#### Port Conflicts
```bash
# Check if ports are in use
lsof -i :3001
lsof -i :3333

# Kill processes if needed
kill -9 <PID>
```

#### Database Issues
```bash
# Reset test database
cd apps/api
npx prisma migrate reset --force
```

#### Browser Installation
```bash
# Install required browsers
npx playwright install
npx playwright install-deps
```

## Integration with Gustav Validator

### Validation Commands
```javascript
// In validator workflow
async function validateMilestone(milestoneId) {
  // Run e2e tests
  const testResults = await runE2ETests();
  
  // Check test results
  if (testResults.failed > 0) {
    throw new Error(`E2E tests failed: ${testResults.failed} failures`);
  }
  
  // Continue with validation
  return {
    testsRun: testResults.total,
    testsPassed: testResults.passed,
    coverage: calculateCoverage(testResults)
  };
}
```

### Test Categories for Validation
1. **Critical Path Tests**: Must pass for milestone approval
2. **Regression Tests**: Should pass to prevent regressions
3. **Enhancement Tests**: New feature validation
4. **Cross-browser Tests**: Compatibility verification

## Best Practices

### Test Organization
- Group tests by feature area
- Use descriptive test names
- Include both happy path and error cases
- Test from user's perspective

### Test Maintenance
- Update tests when UI changes
- Remove obsolete tests
- Keep test data minimal and focused
- Use page objects for maintainability

### Performance
- Minimize test interdependencies
- Use test fixtures effectively
- Parallelize where possible
- Cache repeated operations

## Continuous Improvement

### Metrics to Track
- Test execution time
- Flakiness rate
- Coverage percentage
- Failure patterns

### Regular Reviews
- Weekly: Review failing tests
- Monthly: Update test coverage
- Quarterly: Refactor test architecture
- Annually: Full test suite audit