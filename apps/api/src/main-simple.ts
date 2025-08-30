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
    service: 'OL Gulve API',
    mode: 'minimal',
    warning: 'Running without database connectivity'
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'OL Gulve API'
  });
});

// Mock leads endpoints for testing
app.get('/api/leads', (req, res) => {
  res.json([
    {
      id: 'mock-1',
      firstName: 'Test',
      lastName: 'Lead',
      email: 'test@example.com',
      phone: '+45 12345678',
      status: 'NEW',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ]);
});

app.post('/api/leads', (req, res) => {
  const lead = {
    id: 'mock-' + Math.random().toString(36).substr(2, 9),
    ...req.body,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  res.status(201).json(lead);
});

// Mock projects endpoint
app.get('/api/projects', (req, res) => {
  res.json([]);
});

// Mock documents endpoint
app.get('/api/documents', (req, res) => {
  res.json([]);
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
  console.log(`
========================================
API Server Started (Minimal Mode)
========================================
Port: ${port}
URL: http://localhost:${port}
Health: http://localhost:${port}/health
Mode: Minimal (no database)
========================================
  `);
});