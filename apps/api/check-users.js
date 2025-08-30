#!/usr/bin/env node
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function checkUsers() {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true
      },
      take: 5
    });

    console.log('Existing users:');
    users.forEach(user => {
      console.log(`- ${user.name} (${user.email}) - ${user.role} - ID: ${user.id}`);
    });

    if (users.length === 0) {
      console.log('No users found. We need to create one first.');
    }

    return users[0]?.id; // Return first user ID if available
  } catch (error) {
    console.error('Error checking users:', error);
  } finally {
    await prisma.$disconnect();
  }
}

checkUsers();