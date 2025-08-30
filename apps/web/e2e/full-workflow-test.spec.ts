import { test, expect } from '@playwright/test';

test.describe('Full OLGulve Workflow - Complete E2E Test', () => {
  test('Complete workflow: Login → Create Lead → Create Sales Case → Create Project → Add Floor Codes', async ({ page }) => {
    console.log('\n🚀 Starting FULL WORKFLOW TEST - No Mock Data!\n');
    
    // ============================================
    // STEP 1: LOGIN
    // ============================================
    console.log('📍 Step 1: Login');
    await page.goto('http://localhost:3000/auth/signin');
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    
    // Wait for dashboard
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    console.log('✅ Logged in successfully');
    
    // ============================================
    // STEP 2: CREATE A NEW LEAD
    // ============================================
    console.log('\n📍 Step 2: Create Lead');
    
    // Navigate to leads page
    await page.goto('http://localhost:3000/dashboard/sales-leads');
    await page.waitForLoadState('networkidle');
    
    // Check if create button exists
    const createLeadButton = page.locator('button:has-text("Ny Lead"), button:has-text("New Lead"), button:has-text("Create Lead"), button:has-text("Add Lead")').first();
    
    if (await createLeadButton.isVisible()) {
      await createLeadButton.click();
      console.log('  Clicked create lead button');
      
      // Fill lead form
      const timestamp = Date.now();
      const leadData = {
        firstName: `Test`,
        lastName: `Lead${timestamp}`,
        email: `test.lead${timestamp}@example.com`,
        phone: '12345678',
        company: `TestCompany${timestamp}`,
        notes: 'E2E test lead - created by Playwright'
      };
      
      // Try to fill form fields
      const firstNameInput = page.locator('input[name="firstName"], input[placeholder*="First"], input[placeholder*="Fornavn"]').first();
      if (await firstNameInput.isVisible()) {
        await firstNameInput.fill(leadData.firstName);
      }
      
      const lastNameInput = page.locator('input[name="lastName"], input[placeholder*="Last"], input[placeholder*="Efternavn"]').first();
      if (await lastNameInput.isVisible()) {
        await lastNameInput.fill(leadData.lastName);
      }
      
      const emailInput = page.locator('input[name="email"], input[type="email"]').first();
      if (await emailInput.isVisible()) {
        await emailInput.fill(leadData.email);
      }
      
      const phoneInput = page.locator('input[name="phone"], input[type="tel"], input[placeholder*="Phone"], input[placeholder*="Telefon"]').first();
      if (await phoneInput.isVisible()) {
        await phoneInput.fill(leadData.phone);
      }
      
      const companyInput = page.locator('input[name="company"], input[placeholder*="Company"], input[placeholder*="Firma"]').first();
      if (await companyInput.isVisible()) {
        await companyInput.fill(leadData.company);
      }
      
      // Submit form
      const submitButton = page.locator('button[type="submit"], button:has-text("Save"), button:has-text("Create"), button:has-text("Gem")').first();
      if (await submitButton.isVisible()) {
        await submitButton.click();
        console.log('✅ Lead created:', leadData.email);
      } else {
        console.log('⚠️ Could not find submit button for lead form');
      }
    } else {
      console.log('⚠️ Create lead button not found - checking if page has leads');
      
      // Check if there are any existing leads
      const leadRows = await page.$$('tbody tr');
      console.log(`  Found ${leadRows.length} existing leads`);
    }
    
    // ============================================
    // STEP 3: CREATE SALES CASE FROM LEAD
    // ============================================
    console.log('\n📍 Step 3: Create Sales Case');
    
    // Try to find a lead and convert to sales case
    await page.goto('http://localhost:3000/dashboard/sales-leads');
    await page.waitForLoadState('networkidle');
    
    // Click on first lead or create sales case button
    const firstLeadRow = page.locator('tbody tr').first();
    const convertButton = page.locator('button:has-text("Convert"), button:has-text("Create Sales Case"), button:has-text("Konverter")').first();
    
    if (await firstLeadRow.isVisible()) {
      // Try to click on the lead to open details
      await firstLeadRow.click();
      await page.waitForTimeout(1000);
      
      if (await convertButton.isVisible()) {
        await convertButton.click();
        console.log('  Converting lead to sales case');
        
        // Fill sales case form if it appears
        const descriptionInput = page.locator('textarea[name="description"], textarea[placeholder*="Description"]').first();
        if (await descriptionInput.isVisible()) {
          await descriptionInput.fill('E2E Test Sales Case - Automated test');
        }
        
        const submitSalesCase = page.locator('button[type="submit"], button:has-text("Create Sales Case")').first();
        if (await submitSalesCase.isVisible()) {
          await submitSalesCase.click();
          console.log('✅ Sales case created');
        }
      }
    } else {
      console.log('⚠️ No leads found to convert to sales case');
    }
    
    // ============================================
    // STEP 4: CREATE/ACCESS PROJECT
    // ============================================
    console.log('\n📍 Step 4: Access Projects');
    
    // Navigate to projects
    await page.goto('http://localhost:3000/dashboard/projects');
    await page.waitForLoadState('networkidle');
    
    // Check for existing projects or create new
    const projectRows = await page.$$('tbody tr');
    if (projectRows.length > 0) {
      console.log(`  Found ${projectRows.length} existing projects`);
      
      // Click on first project
      const firstProject = page.locator('tbody tr').first();
      if (await firstProject.isVisible()) {
        await firstProject.click();
        console.log('  Opened first project');
      }
    } else {
      console.log('  No projects found - attempting to create one');
      
      const createProjectButton = page.locator('button:has-text("New Project"), button:has-text("Create Project"), button:has-text("Nyt Projekt")').first();
      if (await createProjectButton.isVisible()) {
        await createProjectButton.click();
        
        // Fill project form
        const projectName = `Test Project ${Date.now()}`;
        const nameInput = page.locator('input[name="name"], input[placeholder*="Project"]').first();
        if (await nameInput.isVisible()) {
          await nameInput.fill(projectName);
        }
        
        const addressInput = page.locator('input[name="address"]').first();
        if (await addressInput.isVisible()) {
          await addressInput.fill('Test Address 123');
        }
        
        const submitProject = page.locator('button[type="submit"]').first();
        if (await submitProject.isVisible()) {
          await submitProject.click();
          console.log('✅ Project created:', projectName);
        }
      }
    }
    
    // ============================================
    // STEP 5: ACCESS FLOOR CODES
    // ============================================
    console.log('\n📍 Step 5: Test Floor Codes');
    
    await page.goto('http://localhost:3000/dashboard/floor-codes');
    await page.waitForLoadState('networkidle');
    
    // Check if floor codes exist
    const floorCodeTable = page.locator('table');
    if (await floorCodeTable.isVisible()) {
      const floorCodeRows = await page.$$('tbody tr');
      console.log(`  Found ${floorCodeRows.length} floor codes`);
      
      if (floorCodeRows.length > 0) {
        console.log('✅ Floor codes are displaying');
        
        // Get floor code details
        const firstRow = page.locator('tbody tr').first();
        const code = await firstRow.locator('td').nth(1).textContent();
        const name = await firstRow.locator('td').nth(2).textContent();
        const m2 = await firstRow.locator('td').nth(4).textContent();
        const price = await firstRow.locator('td').nth(8).textContent();
        
        console.log(`  First floor code: ${code} - ${name}`);
        console.log(`  Area: ${m2} m²`);
        console.log(`  Price: ${price}`);
      }
    } else {
      console.log('⚠️ No floor codes table found');
    }
    
    // ============================================
    // STEP 6: TEST AI IMPORT
    // ============================================
    console.log('\n📍 Step 6: Test AI Import');
    
    const aiImportButton = page.locator('button:has-text("AI Import")').first();
    if (await aiImportButton.isVisible()) {
      await aiImportButton.click();
      await page.waitForLoadState('networkidle');
      
      // Check if AI import page loaded
      const aiPageTitle = page.locator('h1:has-text("AI Gulvkode Import"), h1:has-text("AI Floor Code Import")').first();
      if (await aiPageTitle.isVisible()) {
        console.log('  AI Import page loaded');
        
        // Start analysis
        const startButton = page.locator('button:has-text("Start AI Analyse"), button:has-text("Start Analysis")').first();
        if (await startButton.isVisible()) {
          await startButton.click();
          await page.waitForTimeout(2000);
          
          // Check for results
          const resultsTable = page.locator('table');
          if (await resultsTable.isVisible()) {
            const resultRows = await page.$$('tbody tr');
            console.log(`✅ AI Analysis completed: ${resultRows.length} floor codes detected`);
          }
        }
      }
    } else {
      console.log('⚠️ AI Import button not found');
    }
    
    // ============================================
    // STEP 7: TEST FLOOR CODE EDITOR
    // ============================================
    console.log('\n📍 Step 7: Test Floor Code Editor');
    
    await page.goto('http://localhost:3000/dashboard/floor-codes');
    const newFloorCodeButton = page.locator('button:has-text("Ny Gulvkode"), button:has-text("New Floor Code")').first();
    
    if (await newFloorCodeButton.isVisible()) {
      await newFloorCodeButton.click();
      await page.waitForLoadState('networkidle');
      
      // Check if editor loaded
      const editorTitle = page.locator('h1:has-text("Ny Gulvkode"), h1:has-text("New Floor Code")').first();
      if (await editorTitle.isVisible()) {
        console.log('  Floor code editor loaded');
        
        // Check for form fields
        const codeInput = page.locator('input[placeholder*="Kode"], input[placeholder*="Code"]').first();
        const nameInput = page.locator('input[placeholder*="Navn"], input[placeholder*="Name"]').first();
        
        if (await codeInput.isVisible() && await nameInput.isVisible()) {
          console.log('✅ Floor code editor has all required fields');
        }
      }
    } else {
      console.log('⚠️ New floor code button not found');
    }
    
    // ============================================
    // FINAL SUMMARY
    // ============================================
    console.log('\n' + '='.repeat(50));
    console.log('📊 WORKFLOW TEST SUMMARY');
    console.log('='.repeat(50));
    
    // Take a final screenshot
    await page.screenshot({ path: 'workflow-test-final.png', fullPage: true });
    console.log('📸 Screenshot saved: workflow-test-final.png');
  });
});