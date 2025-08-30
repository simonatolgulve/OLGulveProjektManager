const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 3333;

// Middleware
app.use(cors());
app.use(express.json());

// Mock users for testing (you would use a real database in production)
const mockUsers = [
  {
    id: '1',
    email: 'admin@olgulve.com',
    name: 'Admin User',
    role: 'ADMIN',
    // password: admin123 (hashed)
    password: '$2b$10$XOFufGe8QeXypKGbeDNfROS2im5TXIR79kKXIuorrdRqhhlTpOYdG'
  },
  {
    id: '2',
    email: 'user@olgulve.com',
    name: 'Test User',
    role: 'USER',
    // password: user123 (hashed)
    password: '$2a$10$YWkx7SzoF2o8g8eDT/IxuOyQx1OjQKKdGsY1cE.Kx0xR6eRjI7jRy'
  }
];

// Health check
app.get('/bff/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth validation endpoint for NextAuth
app.post('/api/auth/validate', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ 
        error: 'Bad Request',
        message: 'Email and password are required' 
      });
    }
    
    // Find user
    const user = mockUsers.find(u => u.email === email);
    
    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid credentials'
      });
    }
    
    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    
    if (!isPasswordValid) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid credentials'
      });
    }
    
    // Return user without password
    const { password: _, ...userWithoutPassword } = user;
    res.json({ 
      message: 'Credentials valid',
      user: userWithoutPassword 
    });
  } catch (error) {
    console.error('Auth validation error:', error);
    res.status(500).json({ 
      error: 'Internal Server Error',
      message: 'Authentication failed' 
    });
  }
});

// Basic dashboard stats
app.get('/api/dashboard/stats', (req, res) => {
  res.json({
    projects: 5,
    leads: 12,
    users: 3
  });
});

app.get('/api/dashboard/activities', (req, res) => {
  res.json([
    {
      id: '1',
      type: 'project_created',
      message: 'New project created',
      timestamp: new Date().toISOString()
    }
  ]);
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Simple Auth API Server running on http://localhost:${PORT}`);
  console.log('Available endpoints:');
  console.log('  POST /api/auth/validate - Validate user credentials');
  console.log('  GET /bff/health - Health check');
  console.log('  GET /api/dashboard/stats - Dashboard statistics');
  console.log('  GET /api/dashboard/activities - Recent activities');
  console.log('\\nTest credentials:');
  console.log('  admin@olgulve.com / admin123');
  console.log('  user@olgulve.com / user123');
});