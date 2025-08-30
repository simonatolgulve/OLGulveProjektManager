import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import { v4 as uuidv4 } from 'uuid';

// Test database utilities
export class TestDatabase {
  private static instance: TestDatabase;
  private prisma: PrismaClient | null = null;
  private databaseUrl: string;

  private constructor() {
    // Generate unique test database name
    const dbName = `olgulve_test_${uuidv4().replace(/-/g, '_')}`;
    this.databaseUrl = process.env.TEST_DATABASE_URL || 
      `postgresql://testuser:testpass123@localhost:5433/${dbName}?schema=public`;
  }

  public static getInstance(): TestDatabase {
    if (!TestDatabase.instance) {
      TestDatabase.instance = new TestDatabase();
    }
    return TestDatabase.instance;
  }

  // Setup test database
  async setup(): Promise<void> {
    try {
      // Create database if it doesn't exist
      await this.createDatabase();
      
      // Initialize Prisma client
      this.prisma = new PrismaClient({
        datasources: {
          db: {
            url: this.databaseUrl,
          },
        },
      });

      // Run migrations
      await this.runMigrations();
      
      console.log('✅ Test database setup completed');
    } catch (error) {
      console.error('❌ Test database setup failed:', error);
      throw error;
    }
  }

  // Teardown test database
  async teardown(): Promise<void> {
    try {
      if (this.prisma) {
        await this.prisma.$disconnect();
        this.prisma = null;
      }
      
      await this.dropDatabase();
      console.log('✅ Test database teardown completed');
    } catch (error) {
      console.error('❌ Test database teardown failed:', error);
      throw error;
    }
  }

  // Clean all tables
  async clean(): Promise<void> {
    if (!this.prisma) {
      throw new Error('Database not initialized');
    }

    try {
      // Get all table names
      const tables = await this.prisma.$queryRaw<Array<{ tablename: string }>>`
        SELECT tablename FROM pg_tables 
        WHERE schemaname = 'public' 
        AND tablename != '_prisma_migrations';
      `;

      // Truncate all tables
      for (const { tablename } of tables) {
        await this.prisma.$executeRawUnsafe(`TRUNCATE TABLE "${tablename}" RESTART IDENTITY CASCADE;`);
      }
    } catch (error) {
      console.error('Failed to clean database:', error);
      throw error;
    }
  }

  // Seed test data
  async seed(): Promise<any> {
    if (!this.prisma) {
      throw new Error('Database not initialized');
    }

    try {
      // Create test users
      const adminUser = await this.prisma.user.create({
        data: {
          email: 'admin@test.com',
          firstName: 'Admin',
          lastName: 'User',
          role: 'ADMIN',
          hashedPassword: '$2a$10$example.hashed.password',
        },
      });

      const managerUser = await this.prisma.user.create({
        data: {
          email: 'manager@test.com',
          firstName: 'Manager',
          lastName: 'User',
          role: 'MANAGER',
          hashedPassword: '$2a$10$example.hashed.password',
        },
      });

      const regularUser = await this.prisma.user.create({
        data: {
          email: 'user@test.com',
          firstName: 'Regular',
          lastName: 'User',
          role: 'USER',
          hashedPassword: '$2a$10$example.hashed.password',
        },
      });

      // Create test leads
      const leads = await Promise.all([
        this.prisma.lead.create({
          data: {
            firstName: 'John',
            lastName: 'Doe',
            email: 'john.doe@example.com',
            phone: '+45 12 34 56 78',
            company: 'Acme Corp',
            status: 'NEW',
            assignedUserId: managerUser.id,
          },
        }),
        this.prisma.lead.create({
          data: {
            firstName: 'Jane',
            lastName: 'Smith',
            email: 'jane.smith@example.com',
            phone: '+45 87 65 43 21',
            company: 'Tech Solutions',
            status: 'QUALIFIED',
            assignedUserId: managerUser.id,
          },
        }),
      ]);

      return {
        users: { admin: adminUser, manager: managerUser, regular: regularUser },
        leads,
      };
    } catch (error) {
      console.error('Failed to seed test data:', error);
      throw error;
    }
  }

  // Get Prisma client
  getClient(): PrismaClient {
    if (!this.prisma) {
      throw new Error('Database not initialized');
    }
    return this.prisma;
  }

  private async createDatabase(): Promise<void> {
    // Extract database name from URL
    const url = new URL(this.databaseUrl);
    const dbName = url.pathname.slice(1).split('?')[0];
    
    // Try to use Prisma to create database, or skip if tools not available
    try {
      // Use prisma db push to create database schema
      // This will create the database if it doesn't exist (on some systems)
      execSync(`npx prisma db push --skip-generate --force`, {
        stdio: 'pipe',
        env: { ...process.env, DATABASE_URL: this.databaseUrl }
      });
    } catch (error: any) {
      console.warn(`Note: Could not create test database ${dbName} - tests may fail if database doesn't exist`);
      console.warn(`To fix: Ensure PostgreSQL client tools are installed or create database manually`);
      // Don't throw - let tests continue and fail with clear error if DB doesn't exist
    }
  }

  private async dropDatabase(): Promise<void> {
    const url = new URL(this.databaseUrl);
    const dbName = url.pathname.slice(1).split('?')[0];
    
    try {
      // Just disconnect - we can't drop database without client tools
      await this.prisma?.$disconnect();
    } catch (error: any) {
      console.warn(`Note: Could not drop test database ${dbName}:`, error.message);
      // Don't throw - cleanup is best effort
    }
  }

  private async runMigrations(): Promise<void> {
    try {
      // First, try to reset the database schema (this handles P3005 errors)
      try {
        execSync('npx prisma migrate reset --force --skip-seed', {
          stdio: 'pipe',
          cwd: process.cwd(),
          env: { ...process.env, DATABASE_URL: this.databaseUrl }
        });
      } catch (resetError) {
        // If reset fails, try deploy with baseline
        console.warn('Migration reset failed, trying deploy:', resetError);
        execSync('npx prisma migrate deploy', {
          stdio: 'pipe',
          cwd: process.cwd(),
          env: { ...process.env, DATABASE_URL: this.databaseUrl }
        });
      }
    } catch (error) {
      console.error('Migration failed:', error);
      // As a last resort, use db push which will sync the schema forcefully
      try {
        execSync('npx prisma db push --force-reset --skip-generate', {
          stdio: 'pipe',
          cwd: process.cwd(),
          env: { ...process.env, DATABASE_URL: this.databaseUrl }
        });
        console.log('Used db push to sync schema');
      } catch (pushError) {
        console.error('DB push also failed:', pushError);
        throw error;
      }
    }
  }
}

// Test database helpers
export const setupTestDatabase = async () => {
  const testDb = TestDatabase.getInstance();
  await testDb.setup();
  return testDb;
};

export const teardownTestDatabase = async () => {
  const testDb = TestDatabase.getInstance();
  await testDb.teardown();
};

export const cleanTestDatabase = async () => {
  const testDb = TestDatabase.getInstance();
  await testDb.clean();
};

export const seedTestDatabase = async () => {
  const testDb = TestDatabase.getInstance();
  return await testDb.seed();
};

export const getTestPrismaClient = () => {
  const testDb = TestDatabase.getInstance();
  return testDb.getClient();
};