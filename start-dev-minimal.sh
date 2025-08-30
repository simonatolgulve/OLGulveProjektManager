#!/bin/bash

echo "Starting minimal development environment without Docker dependencies..."
echo ""
echo "⚠️  WARNING: This is a minimal setup without database and services"
echo "⚠️  Some features will not work without Docker services running"
echo ""

# Load environment variables
export $(cat .env | grep -v '^#' | xargs)

echo "Starting API server (without database)..."
cd apps/api

# Create a minimal server that doesn't require database
cat > src/main-minimal.ts << 'EOF'
import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json());

// Health endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'OL Gulve API (Minimal Mode)',
    warning: 'Running without database - limited functionality'
  });
});

// Mock leads endpoint
app.get('/api/leads', (req, res) => {
  res.json([
    {
      id: '1',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      status: 'NEW',
      createdAt: new Date().toISOString()
    },
    {
      id: '2',
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane@example.com',
      status: 'CONTACTED',
      createdAt: new Date().toISOString()
    }
  ]);
});

app.post('/api/leads', (req, res) => {
  const lead = {
    id: Math.random().toString(36).substr(2, 9),
    ...req.body,
    createdAt: new Date().toISOString()
  };
  res.status(201).json(lead);
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: 'The requested resource was not found',
    status: 404
  });
});

const port = process.env.PORT || 3333;

app.listen(port, () => {
  console.log(`Minimal API server running on port ${port}`);
  console.log('⚠️  Database features are disabled');
  console.log('✅ Health check: http://localhost:' + port + '/health');
});
EOF

echo "Starting minimal API server..."
npx tsx src/main-minimal.ts &
API_PID=$!

cd ../..

echo ""
echo "Starting Next.js frontend..."
cd apps/web
npm run dev &
WEB_PID=$!

cd ../..

echo ""
echo "================================================"
echo "Minimal development environment started!"
echo "================================================"
echo "Frontend: http://localhost:3000"
echo "API: http://localhost:3333"
echo "Health check: http://localhost:3333/health"
echo ""
echo "⚠️  Note: Running without database and other services"
echo "To stop: Press Ctrl+C or run: kill $API_PID $WEB_PID"
echo ""

# Wait for both processes
wait $API_PID $WEB_PID