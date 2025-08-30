# Starting the OL Gulve Project Manager

## Prerequisites
Make sure Docker containers are running:
```bash
docker ps
```

If not running, start them:
```bash
docker-compose up -d postgres pgbouncer
```

## Option 1: Start Both Servers Together (Recommended)
From the project root directory:
```bash
npm run dev
```
This will start:
- Next.js web server on http://localhost:3000
- Express API server on http://localhost:3333
- Python AI services placeholder

## Option 2: Start Servers Individually

### Start Web Server Only
```bash
cd apps/web
npm run dev
```
Access at: http://localhost:3000

### Start API Server Only
```bash
cd apps/api
npm run dev
```
Access at: http://localhost:3333/health

## Testing the Application

### 1. Check Homepage
Navigate to: http://localhost:3000

### 2. Check Dashboard
Navigate to: http://localhost:3000/dashboard

### 3. Check Sales Leads
Navigate to: http://localhost:3000/dashboard/sales-leads

### 4. Test API Health
```bash
curl http://localhost:3333/health
```

### 5. Test Leads API
```bash
curl http://localhost:3333/api/leads
```

## Troubleshooting

### If ports are in use:
```bash
# Kill any processes using the ports
pkill -f "npm run dev"
pkill -f "nx serve"
pkill -f "next dev"
```

### If authentication errors occur:
The AUTH_SECRET has been updated in .env file. The application should now work correctly.

### If build errors occur:
```bash
# Rebuild the Next.js application
cd apps/web
rm -rf .next
npm run build
```

## Running E2E Tests

### Quick Start
Run the complete e2e test suite:
```bash
./test-e2e.sh
```

### Test Options
```bash
# Run tests with browser visible
./test-e2e.sh --headed

# Debug tests interactively
./test-e2e.sh --debug

# Run specific test files
cd apps/web
npx playwright test e2e/auth/signin.spec.ts

# Run tests matching pattern
npx playwright test -g "should create a new lead"
```

### Test Coverage Areas
- **Authentication**: Sign-in/sign-out flows, multi-role support
- **Dashboard Navigation**: Responsive design, breadcrumbs, sidebar
- **Sales Leads**: CRUD operations, validation, search/filter
- **File Uploads**: PDF upload, drag-and-drop, processing status
- **Workspace**: Three-panel layout, responsiveness

### Installing Playwright
If running tests for the first time:
```bash
cd apps/web
npm install
npx playwright install
```

### Test Reports
After running tests, view the HTML report:
```bash
cd apps/web
npx playwright show-report
```

## CI/CD Integration

The e2e tests are integrated with the Gustav validation system for milestone validation. Before marking any milestone complete, run:
```bash
npm run test:e2e
```

## Known Issues (Non-blocking)
1. ESLint is not configured yet
2. Jest test configuration needs adjustment
3. Production build optimization needed

These don't affect development mode operation.