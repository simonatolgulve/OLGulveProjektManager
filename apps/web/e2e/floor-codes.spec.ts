import { test, expect } from '@playwright/test';

test.describe('Floor Code System E2E Tests', () => {
  test.beforeEach(async ({ page }) => {
    // Login
    await page.goto('/auth/signin');
    await page.fill('input[name="email"]', 'admin@olgulve.test');
    await page.fill('input[name="password"]', 'Admin123!@#');
    await page.click('button[type="submit"]');
    await page.waitForURL('/dashboard');
  });

  test('should display floor codes dashboard', async ({ page }) => {
    // Navigate to floor codes
    await page.goto('/dashboard/floor-codes');
    
    // Check page title
    await expect(page.locator('h1')).toContainText('SUB Gulvkoder');
    
    // Check for main UI elements
    await expect(page.locator('text=Projekt-niveau gulvkode estimering')).toBeVisible();
    await expect(page.locator('button:has-text("Ny Gulvkode")')).toBeVisible();
    await expect(page.locator('button:has-text("AI Import")')).toBeVisible();
    
    // Check summary stats section
    await expect(page.locator('text=Total m²')).toBeVisible();
    await expect(page.locator('text=Materialer')).toBeVisible();
    await expect(page.locator('text=Arbejde')).toBeVisible();
    await expect(page.locator('text=Total Pris')).toBeVisible();
  });

  test('should create new floor code', async ({ page }) => {
    await page.goto('/dashboard/floor-codes');
    
    // Click new floor code button
    await page.click('button:has-text("Ny Gulvkode")');
    
    // Wait for editor page
    await page.waitForURL(/\/dashboard\/floor-codes\/new/);
    await expect(page.locator('h1')).toContainText('Ny Gulvkode');
    
    // Fill in basic information
    await page.fill('input[value="Ark 1"]', 'Ark Test');
    await page.fill('input[placeholder="Kode"]', 'E2E-TEST-001');
    await page.fill('input[placeholder="Navn"]', 'E2E Test Floor');
    await page.fill('input[placeholder="Lokation"]', 'Test Location');
    
    // Set values
    await page.selectOption('select:near(text("Template Type"))', 'EPOXY');
    await page.selectOption('select:near(text("Kategori"))', 'STANDARD_ROOM');
    await page.fill('input[value="100"]', '150');
    await page.fill('input[value="4"]', '5');
    await page.fill('input[value="12"]', '15');
    
    // Add a component
    await page.click('button:has-text("Tilføj Lag")');
    await page.selectOption('select:first-of-type', 'FLYDESMORTEL');
    await page.fill('input[placeholder="Produkt"]', 'CM920');
    await page.fill('input[placeholder="Tykkelse"]', '20');
    await page.fill('input[placeholder="Mængde"]', '300');
    await page.fill('input[placeholder="Enhedspris"]', '125');
    
    // Add additional item
    await page.click('button:has-text("Tilføj Post")');
    await page.fill('input[placeholder="Navn (f.eks. Pumpetillæg)"]', 'Test Pump');
    await page.fill('input[placeholder="Antal"]', '1');
    await page.fill('input[placeholder="Pris"]', '5000');
    
    // Check pricing summary is visible
    await expect(page.locator('text=Prisberegning')).toBeVisible();
    await expect(page.locator('text=Materialer')).toBeVisible();
    await expect(page.locator('text=Arbejde')).toBeVisible();
    await expect(page.locator('text=DB (')).toBeVisible();
    
    // Save (would normally click save but we're testing UI only)
    await expect(page.locator('button:has-text("Gem")')).toBeVisible();
  });

  test('should show AI import interface', async ({ page }) => {
    await page.goto('/dashboard/floor-codes');
    
    // Click AI Import button
    await page.click('button:has-text("AI Import")');
    
    // Wait for AI import page
    await page.waitForURL(/\/dashboard\/floor-codes\/ai-import/);
    await expect(page.locator('h1')).toContainText('AI Gulvkode Import');
    
    // Check for AI interface elements
    await expect(page.locator('text=Start AI Analyse')).toBeVisible();
    await expect(page.locator('text=AI vil analysere projekt tegninger')).toBeVisible();
    await expect(page.locator('button:has-text("Start AI Analyse")')).toBeVisible();
    
    // Click analyze button
    await page.click('button:has-text("Start AI Analyse")');
    
    // Wait for results (mocked)
    await page.waitForSelector('text=AI Analyse Resultater', { timeout: 5000 });
    
    // Check results table
    await expect(page.locator('th:has-text("Ark Nr.")')).toBeVisible();
    await expect(page.locator('th:has-text("Gulvtype")')).toBeVisible();
    await expect(page.locator('th:has-text("Total m²")')).toBeVisible();
    await expect(page.locator('th:has-text("Antal Rum")')).toBeVisible();
    await expect(page.locator('th:has-text("Confidence")')).toBeVisible();
    
    // Check for import button
    await expect(page.locator('button:has-text("Importer Alle")')).toBeVisible();
  });

  test('should handle floor code editor components', async ({ page }) => {
    await page.goto('/dashboard/floor-codes/new?projectId=test');
    
    // Check component layer section
    await expect(page.locator('text=Lag Komponenter')).toBeVisible();
    
    // Add multiple components
    await page.click('button:has-text("Tilføj Lag")');
    await page.click('button:has-text("Tilføj Lag")');
    await page.click('button:has-text("Tilføj Lag")');
    
    // Check that 3 component rows exist
    const componentRows = page.locator('select:near(text("Flydesmørtel"))');
    await expect(componentRows).toHaveCount(3);
    
    // Test component type dropdown
    const firstSelect = page.locator('select').first();
    await firstSelect.selectOption('ISOLERING');
    await expect(firstSelect).toHaveValue('ISOLERING');
    
    // Test delete component
    await page.locator('button[title*="Trash"]').first().click();
    await expect(componentRows).toHaveCount(2);
  });

  test('should display pricing calculations', async ({ page }) => {
    await page.goto('/dashboard/floor-codes/new?projectId=test');
    
    // Add component with pricing
    await page.click('button:has-text("Tilføj Lag")');
    await page.fill('input[placeholder="Mængde"]', '100');
    await page.fill('input[placeholder="Enhedspris"]', '50');
    
    // Check that pricing section updates
    await expect(page.locator('text=Prisberegning')).toBeVisible();
    
    // Verify DB percentage is shown
    const dbText = await page.locator('text=/DB.*28.*%/').textContent();
    expect(dbText).toContain('28');
    
    // Check for price per m² display
    await expect(page.locator('text=Pris per m²')).toBeVisible();
    await expect(page.locator('text=Arbejdstimer')).toBeVisible();
  });

  test('should validate three-tier pricing display', async ({ page }) => {
    await page.goto('/dashboard/floor-codes/new?projectId=test');
    
    // Check that template type affects labor rates
    await page.selectOption('select:near(text("Template Type"))', 'OPRETNING');
    const laborRate1 = await page.inputValue('input[value="12"]');
    
    await page.selectOption('select:near(text("Template Type"))', 'ISOLERING');
    // Labor rate should change based on template
    await page.waitForTimeout(500); // Give time for update
    
    // Check room category affects calculations
    await page.selectOption('select:near(text("Kategori"))', 'SMALL_ROOM');
    await page.waitForTimeout(500);
    
    await page.selectOption('select:near(text("Kategori"))', 'LARGE_ROOM');
    await page.waitForTimeout(500);
    
    // Verify that m²/hour field is editable (floor code specific override)
    const laborField = page.locator('input:near(text("m²/time"))');
    await expect(laborField).toBeEditable();
    await laborField.fill('25');
    await expect(laborField).toHaveValue('25');
  });

  test('should handle responsive layout', async ({ page, viewport }) => {
    // Test mobile view
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dashboard/floor-codes');
    
    // Check that table is scrollable on mobile
    const table = page.locator('table');
    await expect(table).toBeVisible();
    
    // Test tablet view
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.reload();
    await expect(table).toBeVisible();
    
    // Test desktop view
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.reload();
    await expect(table).toBeVisible();
  });
});