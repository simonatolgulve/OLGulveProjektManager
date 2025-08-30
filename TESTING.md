# Testing Strategy and Infrastructure

This document outlines the comprehensive testing strategy implemented for the OLGulve Project Manager application, including unit tests, integration tests, and end-to-end tests across all services.

## 📋 Table of Contents

- [Testing Overview](#testing-overview)
- [Testing Pyramid](#testing-pyramid)
- [API Service Testing](#api-service-testing)
- [Web Application Testing](#web-application-testing)
- [AI Services Testing](#ai-services-testing)
- [End-to-End Testing](#end-to-end-testing)
- [CI/CD Pipeline](#cicd-pipeline)
- [Coverage Requirements](#coverage-requirements)
- [Running Tests](#running-tests)
- [Test Data Management](#test-data-management)
- [Best Practices](#best-practices)

## 🎯 Testing Overview

The OLGulve Project Manager implements a comprehensive testing strategy following industry best practices:

- **Unit Tests**: Fast, isolated tests for individual components and functions
- **Integration Tests**: Tests for component interactions and API endpoints
- **End-to-End Tests**: Full user workflow tests using Playwright
- **Performance Tests**: Load and response time testing
- **Security Tests**: Authentication and authorization testing

### Testing Principles

1. **Test Pyramid Structure**: Many unit tests, fewer integration tests, minimal E2E tests
2. **Arrange-Act-Assert Pattern**: Consistent test structure across all test types
3. **Test Behavior, Not Implementation**: Focus on what the code does, not how
4. **Deterministic Tests**: No flaky tests, consistent results every time
5. **Fast Feedback**: Parallel execution and efficient test design

## 🏗 Testing Pyramid

```
       /\
      /  \     E2E Tests (Few)
     /____\    - Critical user flows
    /      \   - Cross-service integration
   /________\  
  /          \ Integration Tests (Some)
 /____________\ - API endpoints
/              \ - Component interactions
\______________/
 \            / Unit Tests (Many)
  \__________/  - Pure functions
               - Component logic
               - Service methods
```

## 🚀 API Service Testing

### Technology Stack
- **Testing Framework**: Jest
- **HTTP Testing**: Supertest
- **Database**: In-memory PostgreSQL for integration tests
- **Mocking**: Jest mocks for external dependencies

### Test Structure
```
apps/api/src/
├── __tests__/                 # Test files
│   ├── unit/                 # Unit tests
│   ├── integration/          # Integration tests
│   └── e2e/                  # End-to-end API tests
├── test-utils/               # Test utilities
│   ├── factories.ts          # Test data factories
│   ├── mocks.ts             # Mock implementations
│   ├── database.ts          # Test database setup
│   └── index.ts             # Common test exports
└── test-setup.ts            # Global test configuration
```

### Key Test Files
- `routes/__tests__/sales-cases.integration.test.ts` - Sales case API testing
- `routes/__tests__/projects.integration.test.ts` - Project management testing
- `routes/__tests__/leads.integration.test.ts` - Lead management testing
- `routes/__tests__/health.unit.test.ts` - Health check testing

### Running API Tests
```bash
cd apps/api

# Run all tests
npm run test

# Run unit tests only
npm run test:unit

# Run integration tests only
npm run test:integration

# Run with coverage
npm run test:coverage
```

### API Test Coverage Requirements
- **Minimum Coverage**: 75%
- **Critical Endpoints**: 90%
- **Error Handling**: 100%

## 🌐 Web Application Testing

### Technology Stack
- **Testing Framework**: Jest + Next.js
- **Component Testing**: React Testing Library
- **Mocking**: Jest mocks for API calls and external dependencies
- **Test Environment**: jsdom

### Test Structure
```
apps/web/
├── __tests__/               # Test files
│   ├── components/          # Component tests
│   ├── hooks/              # Custom hook tests
│   ├── integration/        # Integration tests
│   ├── performance/        # Performance tests
│   └── accessibility/      # Accessibility tests
├── src/test-utils/         # Test utilities
│   ├── assertions.ts       # Custom assertions
│   ├── factories.tsx       # Component factories
│   ├── mocks.ts           # API mocks
│   ├── providers.tsx      # Test providers
│   └── render.tsx         # Custom render function
└── src/test-setup.ts      # Global test setup
```

### Key Test Files
- `__tests__/components/CasesList.test.tsx` - Sales cases component testing
- `__tests__/components/EstimationInterface.test.tsx` - Estimation interface testing
- `__tests__/hooks/useProjectData.test.tsx` - Custom hook testing

### Running Web Tests
```bash
cd apps/web

# Run all tests
npm run test

# Run unit tests
npm run test:unit

# Run with coverage
npm run test:coverage

# Run in watch mode
npm run test:watch
```

### Web Test Coverage Requirements
- **Minimum Coverage**: 60%
- **Critical Components**: 80%
- **UI Components**: 70%

## 🤖 AI Services Testing

### Technology Stack
- **Testing Framework**: pytest
- **Mocking**: unittest.mock for AI models and external services
- **Coverage**: pytest-cov
- **Performance Testing**: Custom performance monitoring

### Test Structure
```
apps/ai-services/
├── tests/                   # Test files
│   ├── test_object_detector.py      # Object detection tests
│   ├── test_room_detector.py        # Room detection tests
│   ├── test_result_processor.py     # Result processing tests
│   └── conftest.py                  # Pytest configuration and fixtures
├── pytest.ini                      # Pytest configuration
└── requirements.txt                 # Test dependencies
```

### Key Test Features
- **Mock AI Models**: YOLO, SAM, Tesseract OCR mocks
- **Performance Testing**: Response time and memory usage monitoring
- **Error Handling**: Comprehensive error scenario testing
- **Data Validation**: Input/output validation testing

### Running AI Services Tests
```bash
cd apps/ai-services

# Run all tests
pytest

# Run unit tests only
pytest -m "unit"

# Run integration tests only
pytest -m "integration"

# Run with coverage
pytest --cov=src --cov-report=html
```

### AI Services Coverage Requirements
- **Minimum Coverage**: 70%
- **Core AI Functions**: 85%
- **Error Handlers**: 100%

## 🎭 End-to-End Testing

### Technology Stack
- **Testing Framework**: Playwright
- **Browser Support**: Chromium, Firefox, Safari
- **Test Environment**: Production-like staging environment

### Test Structure
```
apps/web/
├── e2e/                    # E2E test files
│   ├── critical-user-flows.cy.ts    # Critical business flows
│   ├── auth/              # Authentication flows
│   ├── leads/             # Lead management flows
│   └── projects/          # Project management flows
├── cypress/               # Cypress configuration
│   ├── support/           # Custom commands
│   └── fixtures/          # Test data
└── playwright.config.ts   # Playwright configuration
```

### Critical Test Scenarios
1. **Lead Lifecycle**: Lead creation → qualification → conversion to sales case
2. **Project Estimation**: Room analysis → template selection → cost calculation
3. **Sales Case Management**: Case creation → status updates → project conversion
4. **Authentication**: Sign in/out, role-based access control

### Running E2E Tests
```bash
cd apps/web

# Run all E2E tests
npm run test:e2e

# Run specific test suite
npm run test:e2e:core

# Run with UI (headed mode)
npm run test:e2e:headed

# Run in debug mode
npm run test:e2e:debug
```

## ⚙️ CI/CD Pipeline

The comprehensive CI/CD pipeline runs automatically on GitHub Actions:

### Pipeline Stages
1. **Lint and Type Check** - Code quality verification
2. **Unit Tests** - Fast feedback on code changes
3. **Integration Tests** - API and service interaction testing
4. **Build** - Application compilation and optimization
5. **E2E Tests** - Full workflow validation
6. **Security Checks** - Dependency vulnerability scanning
7. **Coverage Report** - Test coverage analysis
8. **Docker Build** - Container image creation
9. **Deployment** - Staging and production deployment

### Pipeline Configuration
- **Parallel Execution**: Tests run in parallel for faster feedback
- **Service Dependencies**: PostgreSQL, Redis, RabbitMQ containers
- **Artifact Storage**: Test results and coverage reports
- **Branch Protection**: Main branch requires all tests to pass

## 📊 Coverage Requirements

### Overall Project Coverage Targets
- **API Service**: 75% minimum, 80% target
- **Web Application**: 60% minimum, 75% target
- **AI Services**: 70% minimum, 80% target

### Coverage Exclusions
- Test files (`*.test.*`, `*.spec.*`)
- Configuration files
- Type definitions
- Build artifacts
- Third-party dependencies

### Coverage Reporting
- **Local Development**: HTML reports for detailed analysis
- **CI/CD Pipeline**: XML reports for Codecov integration
- **Pull Requests**: Coverage diff comments
- **Main Branch**: Coverage status badges

## 🏃 Running Tests

### Quick Start
```bash
# Run all tests across all services
./scripts/run-all-tests.sh

# Run only unit tests
./scripts/run-all-tests.sh --unit-only

# Run with coverage reports
./scripts/run-all-tests.sh --coverage

# Run tests in parallel
./scripts/run-all-tests.sh --parallel
```

### Individual Service Tests
```bash
# API tests
cd apps/api && npm run test

# Web tests
cd apps/web && npm run test

# AI services tests
cd apps/ai-services && pytest
```

### Development Workflow
1. **Before Committing**: Run unit tests for changed components
2. **Pull Request**: Full test suite runs automatically
3. **Pre-deployment**: E2E tests validate critical flows
4. **Post-deployment**: Smoke tests verify production health

## 📚 Test Data Management

### Test Data Strategy
- **Factories**: Generate realistic test data using faker libraries
- **Fixtures**: Static test data for consistent scenarios
- **Database Seeding**: Automated test data setup for integration tests
- **Isolation**: Each test gets fresh, independent data

### Test Data Files
- `apps/api/src/test-utils/factories.ts` - API test data factories
- `apps/web/src/test-utils/factories.tsx` - UI component test data
- `apps/ai-services/tests/conftest.py` - AI services test fixtures

### Data Management Best Practices
1. **Deterministic Data**: Consistent test data for reliable results
2. **Minimal Data**: Only create data needed for specific tests
3. **Cleanup**: Automatic test data cleanup after each test
4. **Realistic Data**: Use representative data structures and values

## 🎯 Best Practices

### Test Writing Guidelines
1. **Descriptive Names**: Test names should describe the expected behavior
2. **Single Responsibility**: Each test should verify one specific behavior
3. **AAA Pattern**: Arrange → Act → Assert structure
4. **Independent Tests**: Tests should not depend on other tests
5. **Fast Execution**: Unit tests should run in milliseconds

### Code Quality Standards
1. **Test Coverage**: Maintain minimum coverage thresholds
2. **Code Review**: All test code must be peer-reviewed
3. **Documentation**: Complex test scenarios should be documented
4. **Maintenance**: Regular test maintenance and refactoring

### Performance Considerations
1. **Parallel Execution**: Run tests in parallel when possible
2. **Mock External Dependencies**: Avoid network calls in unit tests
3. **Database Optimization**: Use in-memory databases for speed
4. **Resource Cleanup**: Proper cleanup to prevent memory leaks

### Security Testing
1. **Authentication Tests**: Verify proper access control
2. **Input Validation**: Test with malicious and edge-case inputs
3. **Authorization**: Role-based access control testing
4. **Data Protection**: Ensure sensitive data is not exposed in tests

## 🔧 Troubleshooting

### Common Issues
1. **Flaky Tests**: Tests that pass/fail inconsistently
   - Solution: Remove time dependencies, fix async/await patterns
   
2. **Slow Test Execution**: Tests taking too long to run
   - Solution: Optimize database operations, increase parallelization

3. **Memory Issues**: Tests consuming too much memory
   - Solution: Proper cleanup in test teardown, avoid memory leaks

4. **CI/CD Failures**: Tests passing locally but failing in CI
   - Solution: Environment parity, proper service dependencies

### Getting Help
- **Documentation**: Check this file and inline code comments
- **Team Chat**: Ask questions in the development team channel
- **Code Review**: Request help during pull request reviews
- **Debugging**: Use test debugging tools and verbose output options

## 🚀 Future Enhancements

### Planned Improvements
1. **Visual Regression Testing**: Screenshot comparison for UI components
2. **Load Testing**: Performance testing under high load
3. **Contract Testing**: API contract validation between services
4. **Mutation Testing**: Test quality verification through code mutations
5. **Property-Based Testing**: Random input generation for edge case discovery

---

**Last Updated**: August 2024  
**Version**: 1.0  
**Maintainer**: OLGulve Development Team