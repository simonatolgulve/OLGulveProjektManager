#!/usr/bin/env node
/**
 * Production Data Seeding Script
 * Initializes essential data for the OL Gulve application
 * This script is idempotent and safe to run multiple times
 */

import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Configuration from environment variables
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@olgulve.no';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'OLGulve2024!';
const ADMIN_NAME = process.env.ADMIN_NAME || 'System Administrator';

// Default roles and permissions
const defaultRoles = [
  {
    name: 'super_admin',
    description: 'Full system access with all permissions',
    permissions: ['*']
  },
  {
    name: 'admin',
    description: 'Administrative access for managing users and settings',
    permissions: [
      'users.read', 'users.write', 'users.delete',
      'projects.read', 'projects.write', 'projects.delete',
      'leads.read', 'leads.write', 'leads.delete',
      'settings.read', 'settings.write'
    ]
  },
  {
    name: 'manager',
    description: 'Management access for overseeing projects and teams',
    permissions: [
      'projects.read', 'projects.write', 'projects.approve',
      'leads.read', 'leads.write', 'leads.assign',
      'reports.read', 'reports.generate',
      'users.read'
    ]
  },
  {
    name: 'sales',
    description: 'Sales team access for managing leads and estimates',
    permissions: [
      'leads.read', 'leads.write',
      'estimates.read', 'estimates.write',
      'projects.read',
      'pricebook.read'
    ]
  },
  {
    name: 'technician',
    description: 'Technical team access for project execution',
    permissions: [
      'projects.read', 'projects.update',
      'documents.read', 'documents.write',
      'rooms.read', 'rooms.write'
    ]
  }
];

// Default pricebook items for flooring materials
const defaultPricebookItems = [
  // Parquet flooring
  {
    sku: 'PAR-OAK-14',
    name: 'Oak Parquet 14mm',
    description: 'Premium oak parquet flooring, 14mm thickness',
    category: 'Parquet',
    unitOfMeasure: 'm2',
    basePrice: 450,
    metadata: {
      thickness: '14mm',
      wood_type: 'Oak',
      finish: 'Lacquered',
      warranty_years: 10
    }
  },
  {
    sku: 'PAR-ASH-14',
    name: 'Ash Parquet 14mm',
    description: 'Premium ash parquet flooring, 14mm thickness',
    category: 'Parquet',
    unitOfMeasure: 'm2',
    basePrice: 480,
    metadata: {
      thickness: '14mm',
      wood_type: 'Ash',
      finish: 'Lacquered',
      warranty_years: 10
    }
  },
  // Vinyl flooring
  {
    sku: 'VIN-LVT-5',
    name: 'Luxury Vinyl Tile 5mm',
    description: 'Waterproof luxury vinyl tile, 5mm thickness',
    category: 'Vinyl',
    unitOfMeasure: 'm2',
    basePrice: 280,
    metadata: {
      thickness: '5mm',
      waterproof: true,
      wear_layer: '0.55mm',
      warranty_years: 15
    }
  },
  {
    sku: 'VIN-SPC-6',
    name: 'SPC Vinyl Flooring 6mm',
    description: 'Stone Plastic Composite vinyl flooring',
    category: 'Vinyl',
    unitOfMeasure: 'm2',
    basePrice: 320,
    metadata: {
      thickness: '6mm',
      waterproof: true,
      core: 'SPC',
      warranty_years: 20
    }
  },
  // Laminate flooring
  {
    sku: 'LAM-AC4-8',
    name: 'Laminate AC4 8mm',
    description: 'Commercial grade laminate flooring',
    category: 'Laminate',
    unitOfMeasure: 'm2',
    basePrice: 180,
    metadata: {
      thickness: '8mm',
      ac_rating: 'AC4',
      water_resistant: true,
      warranty_years: 10
    }
  },
  {
    sku: 'LAM-AC5-10',
    name: 'Laminate AC5 10mm',
    description: 'Heavy commercial grade laminate flooring',
    category: 'Laminate',
    unitOfMeasure: 'm2',
    basePrice: 220,
    metadata: {
      thickness: '10mm',
      ac_rating: 'AC5',
      water_resistant: true,
      warranty_years: 15
    }
  },
  // Installation services
  {
    sku: 'SRV-INSTALL',
    name: 'Professional Installation',
    description: 'Professional flooring installation service',
    category: 'Services',
    unitOfMeasure: 'm2',
    basePrice: 150,
    metadata: {
      includes: ['removal_old_floor', 'subfloor_prep', 'installation', 'cleanup']
    }
  },
  {
    sku: 'SRV-UNDERLAY',
    name: 'Underlay Installation',
    description: 'Sound and moisture barrier underlay',
    category: 'Services',
    unitOfMeasure: 'm2',
    basePrice: 35,
    metadata: {
      type: 'foam',
      thickness: '2mm',
      sound_reduction: '19dB'
    }
  },
  // Accessories
  {
    sku: 'ACC-BASEBOARD',
    name: 'Matching Baseboard',
    description: 'Color-matched baseboard/skirting',
    category: 'Accessories',
    unitOfMeasure: 'meter',
    basePrice: 45,
    metadata: {
      height: '70mm',
      material: 'MDF'
    }
  },
  {
    sku: 'ACC-TRANSITION',
    name: 'Transition Profile',
    description: 'Floor transition profile',
    category: 'Accessories',
    unitOfMeasure: 'meter',
    basePrice: 65,
    metadata: {
      material: 'Aluminum',
      finish: 'Anodized'
    }
  }
];

async function seedRoles() {
  console.log('Seeding roles...');
  
  for (const role of defaultRoles) {
    const existingRole = await prisma.role.findUnique({
      where: { name: role.name }
    });

    if (!existingRole) {
      await prisma.role.create({
        data: {
          name: role.name,
          description: role.description,
          permissions: role.permissions
        }
      });
      console.log(`  ✓ Created role: ${role.name}`);
    } else {
      // Update permissions if role exists
      await prisma.role.update({
        where: { name: role.name },
        data: {
          permissions: role.permissions,
          description: role.description
        }
      });
      console.log(`  ✓ Updated role: ${role.name}`);
    }
  }
}

async function seedAdminUser() {
  console.log('Seeding admin user...');
  
  const existingAdmin = await prisma.user.findUnique({
    where: { email: ADMIN_EMAIL }
  });

  if (!existingAdmin) {
    const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 10);
    
    const adminUser = await prisma.user.create({
      data: {
        email: ADMIN_EMAIL,
        name: ADMIN_NAME,
        password: hashedPassword,
        role: UserRole.ADMIN
      }
    });

    // Assign super_admin role
    const superAdminRole = await prisma.role.findUnique({
      where: { name: 'super_admin' }
    });

    if (superAdminRole) {
      // Check if role assignment already exists
      const existingAssignment = await prisma.userRoleAssignment.findFirst({
        where: {
          userId: adminUser.id,
          roleId: superAdminRole.id
        }
      });

      if (!existingAssignment) {
        await prisma.userRoleAssignment.create({
          data: {
            userId: adminUser.id,
            roleId: superAdminRole.id
          }
        });
      }
    }

    console.log(`  ✓ Created admin user: ${ADMIN_EMAIL}`);
  } else {
    console.log(`  ✓ Admin user already exists: ${ADMIN_EMAIL}`);
  }
}

async function seedPricebookItems() {
  console.log('Seeding pricebook items...');
  
  for (const item of defaultPricebookItems) {
    const existingItem = await prisma.pricebookItem.findUnique({
      where: { sku: item.sku }
    });

    if (!existingItem) {
      await prisma.pricebookItem.create({
        data: item
      });
      console.log(`  ✓ Created pricebook item: ${item.name} (${item.sku})`);
    } else {
      // Update price and metadata if item exists
      await prisma.pricebookItem.update({
        where: { sku: item.sku },
        data: {
          basePrice: item.basePrice,
          metadata: item.metadata,
          description: item.description
        }
      });
      console.log(`  ✓ Updated pricebook item: ${item.name} (${item.sku})`);
    }
  }
}

async function createSampleData() {
  console.log('Creating sample data...');
  
  // Check if we should create sample data (only in development/staging)
  if (process.env.NODE_ENV === 'production' && process.env.SKIP_SAMPLE_DATA !== 'false') {
    console.log('  ⏭ Skipping sample data in production');
    return;
  }

  // Create a sample lead
  const sampleLead = await prisma.lead.findFirst({
    where: { email: 'sample.customer@example.com' }
  });

  if (!sampleLead) {
    await prisma.lead.create({
      data: {
        firstName: 'Sample',
        lastName: 'Customer',
        email: 'sample.customer@example.com',
        phone: '+47 12345678',
        company: 'Sample Company AS',
        status: 'QUALIFIED',
        notes: 'Sample lead for testing purposes'
      }
    });
    console.log('  ✓ Created sample lead');
  }
}

async function main() {
  console.log('🚀 Starting production data seeding...\n');
  
  try {
    // Test database connection
    await prisma.$connect();
    console.log('✓ Database connection established\n');

    // Run seeding functions
    await seedRoles();
    console.log();
    
    await seedAdminUser();
    console.log();
    
    await seedPricebookItems();
    console.log();
    
    await createSampleData();
    console.log();
    
    console.log('✅ Production data seeding completed successfully!');
    
    // Only show credentials in non-production environments
    if (process.env.NODE_ENV !== 'production') {
      console.log('\n📝 Admin credentials:');
      console.log(`   Email: ${ADMIN_EMAIL}`);
      console.log('\n⚠️  Remember to change the admin password after first login!');
    } else {
      console.log('\n📝 Admin user created with email:', ADMIN_EMAIL);
    }
    
  } catch (error) {
    console.error('\n❌ Error during seeding:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Execute the main function
main();