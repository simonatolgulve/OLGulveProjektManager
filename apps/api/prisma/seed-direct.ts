import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting direct database seed...');
  
  // Create test users
  const password = await bcrypt.hash('password123', 10);
  
  // Delete existing test data to avoid conflicts
  await prisma.$executeRaw`DELETE FROM "room_specifications" WHERE id IN ('spec-1', 'spec-2', 'spec-3')`;
  await prisma.$executeRaw`DELETE FROM "rooms" WHERE id IN ('room-1', 'room-2', 'room-3', 'room-4')`;
  await prisma.$executeRaw`DELETE FROM "FloorCode" WHERE id IN ('fc-1', 'fc-2')`;
  await prisma.$executeRaw`DELETE FROM "leads" WHERE id IN ('lead-1', 'lead-2', 'lead-3')`;
  await prisma.$executeRaw`DELETE FROM "projects" WHERE id IN ('proj-1', 'proj-2', 'proj-3')`;
  await prisma.$executeRaw`DELETE FROM "users" WHERE email IN ('admin@olgulve.test', 'manager@olgulve.test', 'user@olgulve.test')`;

  // Insert users
  await prisma.$executeRaw`
    INSERT INTO "users" (id, email, password, name, role, "createdAt", "updatedAt")
    VALUES 
      ('1', 'admin@olgulve.test', ${password}, 'Admin User', 'ADMIN', NOW(), NOW()),
      ('2', 'manager@olgulve.test', ${password}, 'Manager User', 'MANAGER', NOW(), NOW()),
      ('3', 'user@olgulve.test', ${password}, 'Regular User', 'USER', NOW(), NOW())
    ON CONFLICT (id) DO UPDATE SET 
      password = EXCLUDED.password,
      name = EXCLUDED.name,
      role = EXCLUDED.role,
      "updatedAt" = NOW()
  `;
  console.log('Created users');

  // Insert projects
  await prisma.$executeRaw`
    INSERT INTO "projects" (
      id, name, description, status, "userId", 
      "createdAt", "updatedAt", "totalValue", "completedAt"
    )
    VALUES 
      ('proj-1', 'Office Renovation - Floor 3', 'Complete office floor renovation', 'IN_PROGRESS', '2', 
       '2024-01-15', NOW(), 250000.00, NULL),
      ('proj-2', 'Warehouse Flooring Installation', 'New warehouse flooring', 'PLANNING', '2',
       '2024-02-01', NOW(), 180000.00, NULL),
      ('proj-3', 'Residential Complex - Building A', 'Residential flooring project', 'COMPLETED', '3',
       '2023-10-01', NOW(), 450000.00, '2024-01-10')
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      status = EXCLUDED.status,
      "totalValue" = EXCLUDED."totalValue",
      "updatedAt" = NOW()
  `;
  console.log('Created projects');

  // Insert leads with all required fields
  await prisma.$executeRaw`
    INSERT INTO "leads" (
      id, "firstName", "lastName", email, phone, company, 
      status, source, notes, "assignedToId", "createdById",
      "createdAt", "updatedAt"
    )
    VALUES 
      ('lead-1', 'John', 'Smith', 'john.smith@techstartup.no', '+47 12345678', 'Tech Startup AS',
       'NEW', 'Website', 'New office space flooring, 500 sqm', '2', '1',
       '2024-08-20', NOW()),
      ('lead-2', 'Maria', 'Jensen', 'maria.jensen@restaurant.no', '+47 87654321', 'Restaurant Chain AS',
       'CONTACTED', 'Referral', 'Kitchen floor renovation for 3 locations', '3', '2',
       '2024-08-22', NOW()),
      ('lead-3', 'Erik', 'Olsen', 'erik.olsen@shoppingcenter.no', '+47 99887766', 'Shopping Center AS',
       'QUALIFIED', 'Direct Contact', 'Complete floor replacement, 2000 sqm', '2', '1',
       '2024-08-15', NOW())
    ON CONFLICT (email) DO UPDATE SET
      "firstName" = EXCLUDED."firstName",
      "lastName" = EXCLUDED."lastName",
      phone = EXCLUDED.phone,
      company = EXCLUDED.company,
      status = EXCLUDED.status,
      notes = EXCLUDED.notes,
      "updatedAt" = NOW()
  `;
  console.log('Created leads');

  // Insert rooms
  await prisma.$executeRaw`
    INSERT INTO "rooms" (
      id, name, "roomType", area, height, "projectId",
      "createdAt", "updatedAt"
    )
    VALUES 
      ('room-1', 'Conference Room A', 'CONFERENCE', 45.5, 2.8, 'proj-1', NOW(), NOW()),
      ('room-2', 'Open Office Space', 'OFFICE', 120.0, 2.8, 'proj-1', NOW(), NOW()),
      ('room-3', 'Main Warehouse', 'WAREHOUSE', 800.0, 5.5, 'proj-2', NOW(), NOW()),
      ('room-4', 'Apartment 101', 'RESIDENTIAL', 85.0, 2.6, 'proj-3', NOW(), NOW())
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      area = EXCLUDED.area,
      "updatedAt" = NOW()
  `;
  console.log('Created rooms');

  // Insert floor codes with all required fields
  await prisma.$executeRaw`
    INSERT INTO "FloorCode" (
      id, "arkNumber", code, name, location, category, "templateType",
      "groupNumber", "totalSquareMeters", "averageRoomSize", "numberOfRooms",
      "squareMetersPerHour", "pricePerSquareMeter", "totalPrice",
      "materialCost", "laborCost", "dbPercentage", "dbAmount",
      status, "projectId", "createdAt", "updatedAt"
    )
    VALUES 
      ('fc-1', 'ARK-001', 'EP-100', 'Epoxy Coating Standard', 'Warehouse',
       'LARGE_ROOM', 'OPRETNING', 1, 800.0, 800.0, 1,
       25.0, 250.00, 200000.00, 120000.00, 80000.00,
       28.57, 57140.00, 'ACTIVE', 'proj-2', NOW(), NOW()),
      ('fc-2', 'ARK-002', 'VIN-200', 'Vinyl Flooring Premium', 'Office',
       'STANDARD_ROOM', 'ISOLERING', 2, 165.5, 82.75, 2,
       20.0, 180.00, 29790.00, 18000.00, 11790.00,
       28.57, 8511.00, 'ACTIVE', 'proj-1', NOW(), NOW())
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      "pricePerSquareMeter" = EXCLUDED."pricePerSquareMeter",
      "totalPrice" = EXCLUDED."totalPrice",
      "updatedAt" = NOW()
  `;
  console.log('Created floor codes');

  // Insert room specifications with all required fields
  await prisma.$executeRaw`
    INSERT INTO "room_specifications" (
      id, "specType", material, quantity, "unitOfMeasure",
      notes, "roomId", "unitPrice", "totalPrice",
      "createdAt", "updatedAt"
    )
    VALUES 
      ('spec-1', 'FLOORING', 'Premium Vinyl', 45.5, 'sqm',
       'Premium vinyl for conference room', 'room-1', 180.00, 8190.00,
       NOW(), NOW()),
      ('spec-2', 'FLOORING', 'Premium Vinyl', 120.0, 'sqm',
       'Vinyl flooring for open office', 'room-2', 180.00, 21600.00,
       NOW(), NOW()),
      ('spec-3', 'FLOORING', 'Epoxy Coating', 800.0, 'sqm',
       'Heavy-duty epoxy for warehouse', 'room-3', 250.00, 200000.00,
       NOW(), NOW())
    ON CONFLICT (id) DO UPDATE SET
      material = EXCLUDED.material,
      quantity = EXCLUDED.quantity,
      "unitPrice" = EXCLUDED."unitPrice",
      "totalPrice" = EXCLUDED."totalPrice",
      "updatedAt" = NOW()
  `;
  console.log('Created room specifications');
  
  console.log('Direct seed completed successfully with test data');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });