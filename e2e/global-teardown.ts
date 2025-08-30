import { FullConfig, chromium } from '@playwright/test';

const API_BASE = 'http://localhost:3333';

async function globalTeardown(config: FullConfig) {
  console.log('🧹 Starting global teardown for system validation...');

  const browser = await chromium.launch();
  const page = await browser.newPage();

  try {
    // Clean up test data
    await cleanupTestData(page);
    
    console.log('✅ Global teardown completed successfully');

  } catch (error) {
    console.error('⚠️  Global teardown had issues:', error.message);
    // Don't fail the tests due to cleanup issues
  } finally {
    await browser.close();
  }
}

async function cleanupTestData(page: any) {
  console.log('🗑️  Cleaning up test data...');

  try {
    // Delete test leads
    const testLeadEmails = [
      'test1@example.com',
      'test2@example.com',
      'e2e@test.com',
      'audit-test@test.com',
      'cache-test@test.com',
      'conversion@test.com',
      'security@test.com'
    ];

    // Get all leads and delete test ones
    try {
      const leadsResponse = await page.request.get(`${API_BASE}/api/leads`);
      if (leadsResponse.ok()) {
        const leads = await leadsResponse.json();
        
        for (const lead of leads) {
          if (testLeadEmails.includes(lead.email) || 
              (lead.name && lead.name.includes('E2E Test')) ||
              (lead.name && lead.name.includes('Audit Test')) ||
              (lead.name && lead.name.includes('Cache Test')) ||
              (lead.name && lead.name.includes('Conversion Test')) ||
              (lead.name && lead.name.includes('Security Test'))) {
            
            try {
              await page.request.delete(`${API_BASE}/api/leads/${lead.id}`);
              console.log(`Deleted test lead: ${lead.name}`);
            } catch (error) {
              console.log(`Could not delete lead ${lead.id}: ${error.message}`);
            }
          }
        }
      }
    } catch (error) {
      console.log('Could not clean up leads:', error.message);
    }

    // Delete test floor codes
    try {
      const floorCodesResponse = await page.request.get(`${API_BASE}/api/floor-codes`);
      if (floorCodesResponse.ok()) {
        const floorCodes = await floorCodesResponse.json();
        
        for (const code of floorCodes) {
          if ((code.name && code.name.includes('E2E Test')) ||
              (code.description && code.description.includes('Test floor code'))) {
            
            try {
              await page.request.delete(`${API_BASE}/api/floor-codes/${code.id}`);
              console.log(`Deleted test floor code: ${code.name}`);
            } catch (error) {
              console.log(`Could not delete floor code ${code.id}: ${error.message}`);
            }
          }
        }
      }
    } catch (error) {
      console.log('Could not clean up floor codes:', error.message);
    }

    // Delete test projects
    try {
      const projectsResponse = await page.request.get(`${API_BASE}/api/projects`);
      if (projectsResponse.ok()) {
        const projects = await projectsResponse.json();
        
        for (const project of projects) {
          if ((project.name && project.name.includes('E2E Test')) ||
              (project.name && project.name.includes('Conversion Test'))) {
            
            try {
              await page.request.delete(`${API_BASE}/api/projects/${project.id}`);
              console.log(`Deleted test project: ${project.name}`);
            } catch (error) {
              console.log(`Could not delete project ${project.id}: ${error.message}`);
            }
          }
        }
      }
    } catch (error) {
      console.log('Could not clean up projects:', error.message);
    }

    // Note: We don't delete test users as they might be needed for subsequent runs
    // and they're typically created once and reused

    console.log('✅ Test data cleanup completed');

  } catch (error) {
    console.log('⚠️  Test data cleanup had issues:', error.message);
  }
}

export default globalTeardown;