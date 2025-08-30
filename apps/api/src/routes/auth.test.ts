import request from 'supertest';
import { app } from '../main';
import { prisma } from '../lib/prisma';
import * as bcrypt from 'bcryptjs';

// Mock Prisma client
jest.mock('../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      delete: jest.fn()
    }
  }
}));

// Mock bcrypt
jest.mock('bcryptjs', () => ({
  hash: jest.fn(),
  compare: jest.fn()
}));

describe('Auth Routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/auth/register', () => {
    it('should register a new user successfully', async () => {
      const newUser = {
        email: 'test@example.com',
        password: 'password123',
        name: 'Test User'
      };

      const hashedPassword = 'hashed_password_123';
      const createdUser = {
        id: 'user-123',
        email: newUser.email,
        name: newUser.name,
        role: 'USER',
        createdAt: new Date()
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue(hashedPassword);
      (prisma.user.create as jest.Mock).mockResolvedValue({
        ...createdUser,
        password: hashedPassword
      });

      const response = await request(app)
        .post('/api/auth/register')
        .send(newUser);

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        message: 'User registered successfully',
        user: {
          id: 'user-123',
          email: newUser.email,
          name: newUser.name,
          role: 'USER',
          createdAt: expect.any(String)
        }
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: newUser.email }
      });
      expect(bcrypt.hash).toHaveBeenCalledWith(newUser.password, 10);
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: newUser.email,
          password: hashedPassword,
          name: newUser.name,
          role: 'USER'
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true
        }
      });
    });

    it('should return 409 if user already exists', async () => {
      const existingUser = {
        id: 'user-123',
        email: 'existing@example.com',
        name: 'Existing User',
        password: 'hashed_password',
        role: 'USER'
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(existingUser);

      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: existingUser.email,
          password: 'password123'
        });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: 'Conflict',
        message: 'User with this email already exists',
        status: 409
      });

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('should validate email format', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'invalid-email',
          password: 'password123'
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Error');
      expect(response.body.details).toContain('Invalid email address');
    });

    it('should validate password length', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'test@example.com',
          password: 'short'
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Error');
      expect(response.body.details).toContain('Password must be at least 8 characters');
    });

    it('should allow custom role if provided', async () => {
      const newUser = {
        email: 'admin@example.com',
        password: 'password123',
        name: 'Admin User',
        role: 'ADMIN'
      };

      const hashedPassword = 'hashed_password_123';
      const createdUser = {
        id: 'user-123',
        email: newUser.email,
        name: newUser.name,
        role: 'ADMIN',
        createdAt: new Date()
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue(hashedPassword);
      (prisma.user.create as jest.Mock).mockResolvedValue({
        ...createdUser,
        password: hashedPassword
      });

      const response = await request(app)
        .post('/api/auth/register')
        .send(newUser);

      expect(response.status).toBe(201);
      expect(response.body.user.role).toBe('ADMIN');
    });
  });

  describe('POST /api/auth/validate', () => {
    it('should validate correct credentials', async () => {
      const user = {
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        password: 'hashed_password',
        role: 'USER'
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const response = await request(app)
        .post('/api/auth/validate')
        .send({
          email: 'test@example.com',
          password: 'password123'
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        message: 'Credentials valid',
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role
        }
      });

      expect(bcrypt.compare).toHaveBeenCalledWith('password123', user.password);
    });

    it('should return 401 for non-existent user', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const response = await request(app)
        .post('/api/auth/validate')
        .send({
          email: 'nonexistent@example.com',
          password: 'password123'
        });

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        error: 'Unauthorized',
        message: 'Invalid credentials',
        status: 401
      });
    });

    it('should return 401 for incorrect password', async () => {
      const user = {
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        password: 'hashed_password',
        role: 'USER'
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const response = await request(app)
        .post('/api/auth/validate')
        .send({
          email: 'test@example.com',
          password: 'wrong_password'
        });

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        error: 'Unauthorized',
        message: 'Invalid credentials',
        status: 401
      });
    });
  });

  describe('GET /api/auth/users', () => {
    it('should return all users', async () => {
      const users = [
        {
          id: 'user-1',
          email: 'user1@example.com',
          name: 'User 1',
          role: 'USER',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: 'user-2',
          email: 'user2@example.com',
          name: 'User 2',
          role: 'ADMIN',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      (prisma.user.findMany as jest.Mock).mockResolvedValue(users);

      const response = await request(app)
        .get('/api/auth/users');

      expect(response.status).toBe(200);
      // Dates get serialized to strings in JSON responses
      expect(response.body).toEqual([
        {
          id: 'user-1',
          email: 'user1@example.com',
          name: 'User 1',
          role: 'USER',
          createdAt: expect.any(String),
          updatedAt: expect.any(String)
        },
        {
          id: 'user-2',
          email: 'user2@example.com',
          name: 'User 2',
          role: 'ADMIN',
          createdAt: expect.any(String),
          updatedAt: expect.any(String)
        }
      ]);
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true,
          updatedAt: true
        },
        orderBy: {
          createdAt: 'desc'
        }
      });
    });
  });

  describe('DELETE /api/auth/users/:id', () => {
    it('should delete a user successfully', async () => {
      const user = {
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'USER'
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);
      (prisma.user.delete as jest.Mock).mockResolvedValue(user);

      const response = await request(app)
        .delete('/api/auth/users/user-123');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        message: 'User deleted successfully'
      });

      expect(prisma.user.delete).toHaveBeenCalledWith({
        where: { id: 'user-123' }
      });
    });

    it('should return 404 for non-existent user', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const response = await request(app)
        .delete('/api/auth/users/nonexistent');

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: 'Not Found',
        message: 'User not found',
        status: 404
      });

      expect(prisma.user.delete).not.toHaveBeenCalled();
    });
  });
});