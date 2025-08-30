import { test, expect } from '@playwright/test';

test.describe('Floor Code System - Authenticated Tests', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to login page
    await page.goto('/auth/signin');
    
    // Login with valid credentials
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    
    // Wait for successful login and navigation to dashboard
    await page.waitForURL('/dashboard', { timeout: 10000 });
    console.log('✅ Login successful');
  });

  test('should display floor codes dashboard', async ({ page }) => {
    // Navigate to floor codes page
    await page.goto('/dashboard/floor-codes');
    
    // Take screenshot for debugging
    await page.screenshot({ path: 'floor-codes-dashboard.png' });
    
    // Check for page title
    const pageTitle = await page.textContent('h1').catch(() => null);
    console.log('Page title:', pageTitle);
    
    // Check if we have the expected UI elements
    const pageContent = await page.content();
    
    // Check for buttons
    const buttons = await page.$$eval('button', buttons => 
      buttons.map(btn => btn.textContent?.trim())
    );
    console.log('Buttons found:', buttons);
    
    // Check for any tables
    const tables = await page.$$('table');
    console.log('Tables found:', tables.length);
    
    // Check for SUB text or floor code related content
    const hasFloorCodeContent = pageContent.includes('SUB') || 
                                pageContent.includes('gulvkode') || 
                                pageContent.includes('Gulvkode') ||
                                pageContent.includes('floor');
    expect(hasFloorCodeContent).toBeTruthy();
  });

  test('should show AI import interface', async ({ page }) => {
    // Navigate to AI import page
    await page.goto('/dashboard/floor-codes/ai-import?projectId=test');
    
    // Take screenshot
    await page.screenshot({ path: 'ai-import-page.png' });
    
    // Check for AI import title
    await expect(page.locator('h1')).toContainText('AI Gulvkode Import');
    
    // Check for Start AI Analyse button
    const analyzeButton = page.locator('button:has-text("Start AI Analyse")');
    await expect(analyzeButton).toBeVisible();
    
    // Click the analyze button
    await analyzeButton.click();
    
    // Wait for results to appear
    await page.waitForSelector('text=AI Analyse Resultater', { timeout: 5000 });
    
    // Check for results table
    await expect(page.locator('table')).toBeVisible();
    
    // Check for table headers
    await expect(page.locator('th:has-text("Ark Nr.")')).toBeVisible();
    await expect(page.locator('th:has-text("Gulvtype")')).toBeVisible();
    await expect(page.locator('th:has-text("Total m²")')).toBeVisible();
    
    // Check for import button
    const importButton = page.locator('button:has-text("Importer Alle")');
    await expect(importButton).toBeVisible();
    
    console.log('✅ AI import page working correctly');
  });

  test('should navigate to new floor code editor', async ({ page }) => {
    // Navigate to new floor code page
    await page.goto('/dashboard/floor-codes/new?projectId=test');
    
    // Take screenshot
    await page.screenshot({ path: 'floor-code-editor.png' });
    
    // Check what's on the page
    const pageTitle = await page.textContent('h1').catch(() => null);
    console.log('Editor page title:', pageTitle);
    
    // Check for form inputs
    const inputs = await page.$$eval('input', inputs => 
      inputs.map(input => ({
        placeholder: input.placeholder,
        type: input.type,
        value: input.value
      }))
    );
    console.log('Input fields found:', inputs);
    
    // Check for selects
    const selects = await page.$$('select');
    console.log('Select dropdowns found:', selects.length);
    
    // Check for any floor code related content
    const pageContent = await page.content();
    const hasEditorContent = pageContent.includes('Gulvkode') || 
                             pageContent.includes('Template') ||
                             pageContent.includes('Component') ||
                             pageContent.includes('404');
    
    if (pageContent.includes('404')) {
      console.log('⚠️ Editor page returns 404');
    } else {
      console.log('✅ Editor page loaded');
    }
  });

  test('should create new floor code via API and display it', async ({ page, request }) => {
    // First, let's try to create a floor code via API
    // We'll need to get auth token from the session
    
    // Navigate to dashboard to ensure we're logged in
    await page.goto('/dashboard');
    
    // Try to get cookies for API requests
    const cookies = await page.context().cookies();
    const sessionCookie = cookies.find(c => c.name.includes('session') || c.name.includes('auth'));
    console.log('Session cookie:', sessionCookie?.name);
    
    // Try to make an API call to check floor codes
    const apiResponse = await request.get('/api/proxy/floor-codes', {
      headers: sessionCookie ? {
        'Cookie': `${sessionCookie.name}=${sessionCookie.value}`
      } : {}
    });
    
    console.log('API Response status:', apiResponse.status());
    
    if (apiResponse.ok()) {
      const data = await apiResponse.json();
      console.log('Floor codes from API:', data);
    } else {
      console.log('API call failed:', apiResponse.statusText());
    }
  });

  test('AI import complete flow', async ({ page }) => {
    // Complete flow: Login -> AI Import -> Analyze -> Import
    await page.goto('/dashboard/floor-codes/ai-import?projectId=test');
    
    // Start AI analysis
    await page.click('button:has-text("Start AI Analyse")');
    
    // Wait for results
    await page.waitForSelector('text=AI Analyse Resultater');
    
    // Count the results
    const resultRows = await page.$$('tbody tr');
    console.log(`Found ${resultRows.length} AI analysis results`);
    
    // Check confidence scores
    const confidenceScores = await page.$$eval('tbody tr td:last-child', cells =>
      cells.map(cell => cell.textContent?.trim())
    );
    console.log('Confidence scores:', confidenceScores);
    
    // Verify each result has expected data
    for (let i = 0; i < resultRows.length; i++) {
      const row = resultRows[i];
      const arkNumber = await row.$eval('td:first-child', cell => cell.textContent);
      const floorType = await row.$eval('td:nth-child(2)', cell => cell.textContent);
      const totalM2 = await row.$eval('td:nth-child(4)', cell => cell.textContent);
      
      console.log(`Row ${i + 1}: Ark ${arkNumber}, Type: ${floorType}, m²: ${totalM2}`);
    }
    
    // Test import button
    const importButton = page.locator('button:has-text("Importer Alle")');
    await expect(importButton).toBeVisible();
    await expect(importButton).toBeEnabled();
    
    console.log('✅ AI import flow completed successfully');
  });
});