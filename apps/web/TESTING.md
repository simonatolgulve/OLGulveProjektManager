# Testing Guide - OL Gulve Project Manager

This document provides comprehensive guidance on testing practices, strategies, and implementation for the OL Gulve Project Manager application.

## Table of Contents

1. [Testing Philosophy](#testing-philosophy)
2. [Test Pyramid](#test-pyramid)
3. [Testing Framework](#testing-framework)
4. [Test Categories](#test-categories)
5. [Running Tests](#running-tests)
6. [Writing Tests](#writing-tests)
7. [Test Data and Fixtures](#test-data-and-fixtures)
8. [CI/CD Integration](#cicd-integration)
9. [Coverage Requirements](#coverage-requirements)
10. [Best Practices](#best-practices)

## Testing Philosophy

Our testing approach follows these core principles:

- **Test Pyramid**: Many unit tests, fewer integration tests, minimal E2E tests
- **Behavior-Driven**: Test what the software does, not how it does it
- **Fast Feedback**: Tests should run quickly and provide immediate feedback
- **Reliable**: Tests should be deterministic and not flaky
- **Maintainable**: Tests should be easy to understand and maintain

## Test Pyramid

```
           /\
          /  \
         / E2E \      ← Few (Slow, Expensive, High Confidence)
        /______\
       /        \
      /Integration\    ← Some (Medium Speed, Medium Cost)
     /____________\
    /              \
   /   Unit Tests   \  ← Many (Fast, Cheap, Low Level)
  /__________________\
```

### Unit Tests (70%)
- Test individual components, functions, and modules in isolation
- Mock external dependencies
- Fast execution (< 1 second per test)
- High code coverage (80%+ target)

### Integration Tests (20%)
- Test API endpoints and service interactions
- Test database operations
- Test external service integrations
- Medium execution time (< 10 seconds per test)

### End-to-End Tests (10%)
- Test complete user workflows
- Test critical user journeys
- Cross-browser compatibility
- Slower execution (< 30 seconds per test)

## Testing Framework

### Frontend Testing Stack
- **Jest**: Unit and integration test runner
- **React Testing Library**: Component testing utilities
- **Playwright**: End-to-end testing framework
- **MSW**: API mocking for integration tests

### Backend Testing Stack
- **Jest**: Unit and integration test runner
- **Supertest**: HTTP assertion library
- **PostgreSQL**: Test database
- **Docker**: Containerized test environment

### Testing Tools
- **ESLint**: Code quality and test linting
- **Prettier**: Code formatting
- **Istanbul/NYC**: Code coverage reporting
- **axe-core**: Accessibility testing

## Test Categories

### 1. Unit Tests (`__tests__/`)

Located in `__tests__/` directories, these test individual components and utilities.

**Structure:**
```
__tests__/
├── components/          # Component tests
├── hooks/              # Custom hook tests
├── utils/              # Utility function tests
└── fixtures/           # Test data and mocks
```

**Example:**
```typescript
// __tests__/components/Button.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from '@/components/ui/Button';

describe('Button Component', () => {
  it('should render with correct text', () => {
    render(<Button>Click me</Button>);
    expect(screen.getByRole('button')).toHaveTextContent('Click me');
  });

  it('should call onClick when clicked', () => {
    const handleClick = jest.fn();
    render(<Button onClick={handleClick}>Click me</Button>);
    
    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });
});
```

### 2. Integration Tests (`__tests__/integration/`)

Test API endpoints, database operations, and service interactions.

**Example:**
```typescript
// __tests__/integration/leads-api.test.ts
import request from 'supertest';
import { app } from '@/app';

describe('Leads API', () => {
  it('should create a new lead', async () => {
    const leadData = {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com'
    };

    const response = await request(app)
      .post('/api/leads')
      .send(leadData)
      .expect(201);

    expect(response.body).toMatchObject(leadData);
  });
});
```

### 3. End-to-End Tests (`e2e/`)

Test complete user workflows using Playwright.

**Example:**
```typescript
// e2e/lead-management.spec.ts
import { test, expect } from '@playwright/test';

test('should create and manage leads', async ({ page }) => {
  await page.goto('/dashboard/leads');
  
  // Create new lead
  await page.click('[data-testid="add-lead-button"]');
  await page.fill('[data-testid="first-name"]', 'John');
  await page.fill('[data-testid="last-name"]', 'Doe');
  await page.click('[data-testid="save-lead"]');
  
  // Verify lead was created
  await expect(page.locator('[data-testid="lead-john-doe"]')).toBeVisible();
});
```

### 4. Performance Tests (`__tests__/performance/`)

Test application performance, load times, and resource usage.

### 5. Security Tests (`__tests__/security/`)

Test for security vulnerabilities, XSS, CSRF, and authentication issues.

### 6. Accessibility Tests (`__tests__/accessibility/`)

Test for WCAG 2.1 compliance, keyboard navigation, and screen reader support.

## Running Tests

### All Tests
```bash
# Run complete test suite
npm run test:all

# Run with CI configuration
npm run test:ci
```

### Individual Test Suites
```bash
# Unit tests only
npm run test:unit

# Integration tests only
npm run test:integration

# E2E tests only
npm run test:e2e

# Performance tests
npm run test:performance

# Security tests
npm run test:security

# Accessibility tests
npm run test:accessibility
```

### Development Workflow
```bash
# Watch mode for development
npm run test:watch

# Coverage report
npm run test:coverage

# Debug mode
npm run test:debug
```

### Playwright Specific
```bash
# Run with UI mode
npm run test:e2e:ui

# Run headed (visible browser)
npm run test:e2e:headed

# Debug specific test
npm run test:e2e:debug
```

## Writing Tests

### Test Structure (AAA Pattern)

Follow the Arrange-Act-Assert pattern:

```typescript
describe('Component/Feature', () => {
  it('should do something when condition', () => {
    // Arrange: Set up test data and environment
    const mockData = { name: 'Test' };
    const mockHandler = jest.fn();
    
    // Act: Perform the action being tested
    render(<Component data={mockData} onAction={mockHandler} />);
    fireEvent.click(screen.getByRole('button'));
    
    // Assert: Verify the expected outcome
    expect(mockHandler).toHaveBeenCalledWith(mockData);
  });
});
```

### Naming Conventions

- **Test files**: `*.test.ts` or `*.spec.ts`
- **Test descriptions**: Use "should [expected behavior] when [condition]"
- **Data attributes**: Use `data-testid` for test selectors

### Mock Strategies

#### Component Mocks
```typescript
// Mock child components
jest.mock('@/components/ComplexComponent', () => ({
  ComplexComponent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mocked-complex-component">{children}</div>
  ),
}));
```

#### API Mocks
```typescript
// Mock API calls
global.fetch = jest.fn(() =>
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ data: mockData }),
  })
) as jest.MockedFunction<typeof fetch>;
```

#### Service Mocks
```typescript
// Mock external services
jest.mock('@/lib/api', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}));
```

### Testing Async Operations

```typescript
// Testing async operations with waitFor
import { waitFor } from '@testing-library/react';

it('should handle async operations', async () => {
  render(<AsyncComponent />);
  
  fireEvent.click(screen.getByRole('button'));
  
  await waitFor(() => {
    expect(screen.getByText('Success')).toBeInTheDocument();
  });
});
```

### Testing Error States

```typescript
it('should display error message when API fails', async () => {
  // Mock API failure
  (fetch as jest.MockedFunction<typeof fetch>).mockRejectedValueOnce(
    new Error('API Error')
  );
  
  render(<ComponentWithAPI />);
  
  await waitFor(() => {
    expect(screen.getByText('Error loading data')).toBeInTheDocument();
  });
});
```

## Test Data and Fixtures

### Centralized Test Data

All test data is centralized in `__tests__/fixtures/test-data.ts`:

```typescript
// __tests__/fixtures/test-data.ts
export const mockUsers = {
  admin: { id: '1', email: 'admin@test.com', role: 'ADMIN' },
  user: { id: '2', email: 'user@test.com', role: 'USER' },
};

export const mockLeads = {
  newLead: { id: '1', firstName: 'John', status: 'NEW' },
  qualifiedLead: { id: '2', firstName: 'Jane', status: 'QUALIFIED' },
};
```

### Factory Pattern

Use factories for complex test data:

```typescript
// __tests__/factories/user.factory.ts
export const createMockUser = (overrides = {}) => ({
  id: '1',
  email: 'test@example.com',
  name: 'Test User',
  role: 'USER',
  createdAt: new Date().toISOString(),
  ...overrides,
});
```

### Database Fixtures

For integration tests requiring database state:

```typescript
// __tests__/fixtures/database.ts
export const seedDatabase = async () => {
  await prisma.user.create({ data: mockUsers.admin });
  await prisma.lead.create({ data: mockLeads.newLead });
};

export const cleanDatabase = async () => {
  await prisma.lead.deleteMany();
  await prisma.user.deleteMany();
};
```

## CI/CD Integration

### GitHub Actions Configuration

The CI pipeline runs comprehensive tests:

```yaml
# .github/workflows/ci.yml
- name: Run comprehensive frontend tests
  run: cd apps/web && npm run test:ci
  env:
    NODE_ENV: test
    CI: true
```

### Quality Gates

Tests must pass these criteria for deployment:

1. **Unit Tests**: 100% pass rate
2. **Integration Tests**: 100% pass rate
3. **E2E Tests**: 100% pass rate (critical paths)
4. **Coverage**: ≥80% line coverage
5. **Performance**: Core Web Vitals within limits
6. **Security**: No high/critical vulnerabilities
7. **Accessibility**: WCAG 2.1 AA compliance

### Parallel Execution

Tests run in parallel for faster feedback:

- Unit tests: Jest with `--maxWorkers=50%`
- E2E tests: Playwright with `--workers=2`
- Performance tests: Sequential for accurate metrics

## Coverage Requirements

### Minimum Coverage Thresholds

```javascript
// jest.config.js
coverageThreshold: {
  global: {
    branches: 80,
    functions: 80,
    lines: 80,
    statements: 80,
  },
  './src/components/': {
    branches: 90,
    functions: 95,
    lines: 95,
    statements: 95,
  },
}
```

### Coverage Exclusions

Files excluded from coverage:

- Configuration files (`*.config.js`)
- Type definitions (`*.d.ts`)
- Test files (`*.test.ts`, `*.spec.ts`)
- Storybook stories (`*.stories.ts`)
- Generated files

### Coverage Reports

Coverage reports are generated in multiple formats:

- **HTML**: `coverage/lcov-report/index.html`
- **JSON**: `coverage/coverage-final.json`
- **LCOV**: `coverage/lcov.info`
- **Text**: Console output during test runs

## Best Practices

### 1. Test Organization

- Group related tests in `describe` blocks
- Use descriptive test names
- Keep tests focused and atomic
- Test one behavior per test case

### 2. Test Independence

- Tests should not depend on each other
- Clean up after each test
- Use fresh data for each test
- Mock external dependencies

### 3. Test Maintainability

- Use Page Object Model for E2E tests
- Extract common test utilities
- Keep tests DRY but readable
- Update tests when code changes

### 4. Performance Considerations

- Mock heavy operations
- Use `beforeAll` for expensive setup
- Parallelize when possible
- Monitor test execution time

### 5. Debugging Tests

```bash
# Debug failing tests
npm run test:debug

# Run specific test file
npm test -- Button.test.tsx

# Run tests matching pattern
npm test -- --testNamePattern="should render"

# Watch mode for development
npm run test:watch
```

### 6. Common Patterns

#### Testing Custom Hooks
```typescript
import { renderHook, act } from '@testing-library/react';
import { useCounter } from '@/hooks/useCounter';

it('should increment counter', () => {
  const { result } = renderHook(() => useCounter());
  
  act(() => {
    result.current.increment();
  });
  
  expect(result.current.count).toBe(1);
});
```

#### Testing Context Providers
```typescript
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme="light">{children}</ThemeProvider>
);

it('should use theme context', () => {
  render(<Component />, { wrapper });
  expect(screen.getByTestId('themed-element')).toHaveClass('light-theme');
});
```

#### Testing Forms
```typescript
it('should submit form with valid data', async () => {
  const mockSubmit = jest.fn();
  render(<Form onSubmit={mockSubmit} />);
  
  await userEvent.type(screen.getByLabelText('Name'), 'John Doe');
  await userEvent.type(screen.getByLabelText('Email'), 'john@example.com');
  await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
  
  expect(mockSubmit).toHaveBeenCalledWith({
    name: 'John Doe',
    email: 'john@example.com',
  });
});
```

### 7. Test Data Management

- Use meaningful test data
- Avoid hardcoded values
- Use constants for repeated values
- Keep test data close to tests

### 8. Error Testing

- Test error boundaries
- Test network failures
- Test validation errors
- Test edge cases

## Troubleshooting

### Common Issues

#### Tests Failing in CI but Passing Locally
- Check environment variables
- Verify Node.js versions match
- Check for race conditions
- Review file system differences

#### Flaky Tests
- Remove time-dependent assertions
- Use `waitFor` instead of `setTimeout`
- Mock system time if needed
- Increase timeouts for slow operations

#### Memory Issues
- Clear mocks between tests
- Avoid memory leaks in components
- Use `--maxWorkers=1` if needed
- Monitor heap usage

#### Performance Issues
- Profile slow tests
- Mock expensive operations
- Use Jest's `--onlyChanged` flag
- Parallelize test execution

### Getting Help

1. Check the test output for specific error messages
2. Review the testing documentation
3. Look at similar test examples in the codebase
4. Consult the team's testing guidelines
5. Ask for help in team channels

## Resources

- [Jest Documentation](https://jestjs.io/docs)
- [React Testing Library](https://testing-library.com/docs/react-testing-library/intro)
- [Playwright Documentation](https://playwright.dev/docs)
- [Testing Best Practices](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
- [Web Accessibility Testing](https://web.dev/accessibility-testing/)

---

This testing guide ensures comprehensive coverage, maintainable test suites, and reliable CI/CD integration for the OL Gulve Project Manager application.