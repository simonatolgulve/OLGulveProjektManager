import express from 'express';
import cors from 'cors';
import authRouter from './routes/auth';
import leadsRouter from './routes/leads';
import { errorHandler } from './middleware/error-handler';

const app = express();

// CORS configuration with security headers
const corsOptions = {
  origin: process.env.NODE_ENV === 'production' 
    ? process.env.FRONTEND_URL || 'http://localhost:3000'
    : ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
  optionsSuccessStatus: 200,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
};

// Apply CORS to all routes
app.use(cors(corsOptions));

// Security headers middleware
app.use((req, res, next) => {
  // Security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  
  // Remove sensitive headers
  res.removeHeader('X-Powered-By');
  
  next();
});

// Body parser middleware with size limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health endpoints
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'OL Gulve API'
  });
});

// API routes - only auth and leads for testing
app.use('/api', authRouter);
app.use('/api', leadsRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: 'The requested resource was not found',
    status: 404
  });
});

// Enhanced global error handler
app.use(errorHandler);

const port = process.env.PORT || 3333;

// Start server
async function startServer() {
  try {
    app.listen(port, () => {
      console.log(`Auth Test Server running on port ${port}`);
      console.log('Authentication endpoints available:');
      console.log('  POST /api/auth/register - Register new user');
      console.log('  POST /api/auth/validate - Validate credentials');
      console.log('  GET  /api/auth/users - List all users');
      console.log('  DELETE /api/auth/users/:id - Delete user');
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Only start server if not in test mode
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export { app };