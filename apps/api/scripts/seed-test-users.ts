import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';

// Load environment variables from the root .env file
dotenv.config({ path: '../../.env' });

const prisma = new PrismaClient();

const testUsers = [
  {
    email: 'admin@olgulve.test',
    password: 'AdminTest123!',
    name: 'Test Admin',
    role: UserRole.ADMIN,
  },
  {
    email: 'manager@olgulve.test',
    password: 'ManagerTest123!',
    name: 'Test Manager',
    role: UserRole.MANAGER,
  },
  {
    email: 'user@olgulve.test',
    password: 'UserTest123!',
    name: 'Test User',
    role: UserRole.USER,
  },
];

async function seedTestUsers() {
  console.log('🌱 Seeding test users...');

  for (const userData of testUsers) {
    try {
      // Hash the password
      const hashedPassword = await bcrypt.hash(userData.password, 10);

      // Upsert the user (create if not exists, update if exists)
      const user = await prisma.user.upsert({
        where: { email: userData.email },
        update: {
          name: userData.name,
          password: hashedPassword,
          role: userData.role,
        },
        create: {
          email: userData.email,
          name: userData.name,
          password: hashedPassword,
          role: userData.role,
        },
      });

      console.log(`✅ Created/Updated user: ${user.email} (${user.role})`);
    } catch (error) {
      console.error(`❌ Failed to create user ${userData.email}:`, error);
    }
  }

  // Also create a legacy admin user for backward compatibility
  try {
    const legacyPassword = await bcrypt.hash('admin123', 10);
    const legacyAdmin = await prisma.user.upsert({
      where: { email: 'admin@olgulve.dk' },
      update: {
        name: 'Admin User',
        password: legacyPassword,
        role: UserRole.ADMIN,
      },
      create: {
        email: 'admin@olgulve.dk',
        name: 'Admin User',
        password: legacyPassword,
        role: UserRole.ADMIN,
      },
    });
    console.log(`✅ Created/Updated legacy admin: ${legacyAdmin.email}`);
  } catch (error) {
    console.error('❌ Failed to create legacy admin user:', error);
  }

  console.log('✅ Test users seeded successfully');
}

async function main() {
  try {
    await seedTestUsers();
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Run the main function
main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});

export { seedTestUsers };