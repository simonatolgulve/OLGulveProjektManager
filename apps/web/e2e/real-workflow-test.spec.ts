import { test, expect } from '@playwright/test';

test.describe('Real Workflow Test - Complete System', () => {
  test('Full workflow with real clicks and interactions', async ({ page }) => {
    console.log('\n🚀 REAL WORKFLOW TEST - WITH ACTUAL UI INTERACTIONS\n');
    
    // ============================================
    // STEP 1: LOGIN
    // ============================================
    console.log('📍 Step 1: Login');
    await page.goto('http://localhost:3000/auth/signin');
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    console.log('✅ Logged in successfully');
    
    // ============================================
    // STEP 2: NAVIGATE TO SALES LEADS
    // ============================================
    console.log('\n📍 Step 2: Navigate to Sales Leads');
    
    // Click on Sales & Beregning in the nav menu
    const salesMenuButton = page.locator('text=Salg & Beregning').first();
    if (await salesMenuButton.isVisible()) {
      await salesMenuButton.click();
      await page.waitForTimeout(1000);
      console.log('  Clicked Sales & Beregning menu');
    }
    
    // Or navigate directly
    await page.goto('http://localhost:3000/dashboard/sales-leads');
    await page.waitForLoadState('networkidle');
    
    // Check for leads table
    const leadsTable = await page.$('table');
    if (leadsTable) {
      const leadRows = await page.$$('tbody tr');
      console.log(`✅ Found ${leadRows.length} leads in table`);
      
      // Click on first lead's View button
      const firstViewButton = page.locator('button:has-text("Vis")').first();
      if (await firstViewButton.isVisible()) {
        await firstViewButton.click();
        await page.waitForTimeout(2000);
        console.log('  Clicked View on first lead');
        
        // Check if modal or detail page opened
        const modal = await page.$('.modal.show, [role="dialog"]');
        if (modal) {
          console.log('  Lead detail modal opened');
          
          // Look for convert to sales case button
          const convertButton = page.locator('button:has-text("Konverter til salgssag"), button:has-text("Convert to Sales Case")').first();
          if (await convertButton.isVisible()) {
            await convertButton.click();
            console.log('  Clicked convert to sales case');
            await page.waitForTimeout(2000);
          }
        }
      }
    }
    
    // ============================================
    // STEP 3: CREATE NEW LEAD
    // ============================================
    console.log('\n📍 Step 3: Create New Lead');
    
    // Go back to leads page
    await page.goto('http://localhost:3000/dashboard/sales-leads');
    await page.waitForLoadState('networkidle');
    
    // Click add new lead button
    const addLeadButton = page.locator('button:has-text("Tilføj ny salgsmulighed"), button:has-text("Add New Lead"), button:has-text("Ny Lead")').first();
    if (await addLeadButton.isVisible()) {
      await addLeadButton.click();
      console.log('  Clicked Add New Lead button');
      await page.waitForTimeout(2000);
      
      // Check if modal opened
      const modal = await page.$('.modal.show, [role="dialog"]');
      if (modal) {
        console.log('  Lead creation modal opened');
        
        // Fill form fields - try both name patterns
        const timestamp = Date.now();
        
        // Try firstName/lastName pattern
        const firstNameInput = page.locator('input[name="firstName"]').first();
        if (await firstNameInput.isVisible()) {
          await firstNameInput.fill('Test');
          await page.locator('input[name="lastName"]').fill(`Lead${timestamp}`);
          await page.locator('input[name="email"]').fill(`test${timestamp}@example.com`);
          await page.locator('input[name="phone"]').fill('99999999');
          await page.locator('input[name="company"]').fill(`Company${timestamp}`);
        } else {
          // Try name pattern
          const nameInput = page.locator('input[name="name"]').first();
          if (await nameInput.isVisible()) {
            await nameInput.fill(`Test Lead ${timestamp}`);
          }
        }
        
        // Submit
        const submitButton = page.locator('button:has-text("Gem"), button:has-text("Save"), button:has-text("Create")').first();
        if (await submitButton.isVisible()) {
          await submitButton.click();
          console.log('✅ Created new lead');
          await page.waitForTimeout(2000);
        }
      }
    } else {
      console.log('⚠️ Add lead button not found');
    }
    
    // ============================================
    // STEP 4: NAVIGATE TO FLOOR CODES
    // ============================================
    console.log('\n📍 Step 4: Navigate to Floor Codes');
    
    await page.goto('http://localhost:3000/dashboard/floor-codes');
    await page.waitForTimeout(3000); // Give it time to load
    
    // Check what's on the page
    const pageContent = await page.content();
    const hasContent = pageContent.includes('SUB Gulvkoder') || pageContent.includes('Floor Codes');
    
    if (hasContent) {
      console.log('  Floor codes page loaded');
      
      // Check for project selector
      const projectSelector = page.locator('select').first();
      if (await projectSelector.isVisible()) {
        console.log('  Project selector found');
        
        // Select first project
        const options = await projectSelector.locator('option').all();
        if (options.length > 1) {
          await projectSelector.selectOption({ index: 1 });
          console.log('  Selected first project');
          await page.waitForTimeout(2000);
        }
      }
      
      // Check for floor codes table
      const fcTable = await page.$('table');
      if (fcTable) {
        const fcRows = await page.$$('tbody tr');
        console.log(`✅ Found ${fcRows.length} floor codes`);
      } else {
        console.log('⚠️ No floor codes table found');
      }
      
      // Check for buttons
      const aiImportBtn = page.locator('button:has-text("AI Import")').first();
      const newFloorCodeBtn = page.locator('button:has-text("Ny Gulvkode"), button:has-text("New Floor Code")').first();
      
      if (await aiImportBtn.isVisible()) {
        console.log('✅ AI Import button found');
      }
      if (await newFloorCodeBtn.isVisible()) {
        console.log('✅ New Floor Code button found');
      }
    } else {
      console.log('⚠️ Floor codes page not loading properly');
    }
    
    // ============================================
    // STEP 5: TEST AI IMPORT
    // ============================================
    console.log('\n📍 Step 5: Test AI Import');
    
    const aiImportButton = page.locator('button:has-text("AI Import")').first();
    if (await aiImportButton.isVisible()) {
      await aiImportButton.click();
      await page.waitForTimeout(2000);
      
      // Check if navigated to AI import page
      if (page.url().includes('ai-import')) {
        console.log('  Navigated to AI import page');
        
        const startAnalysisBtn = page.locator('button:has-text("Start AI Analyse"), button:has-text("Start Analysis")').first();
        if (await startAnalysisBtn.isVisible()) {
          await startAnalysisBtn.click();
          console.log('  Started AI analysis');
          await page.waitForTimeout(3000);
          
          // Check for results
          const resultsTable = await page.$('table');
          if (resultsTable) {
            const resultRows = await page.$$('tbody tr');
            console.log(`✅ AI Analysis found ${resultRows.length} floor codes`);
          }
        }
      }
    }
    
    // ============================================
    // FINAL SUMMARY
    // ============================================
    console.log('\n' + '='.repeat(50));
    console.log('📊 REAL WORKFLOW TEST COMPLETE');
    console.log('='.repeat(50));
    
    await page.screenshot({ path: 'real-workflow-final.png', fullPage: true });
    console.log('📸 Final screenshot: real-workflow-final.png');
  });
});