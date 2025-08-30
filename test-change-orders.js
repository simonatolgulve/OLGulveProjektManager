#!/usr/bin/env node

/**
 * Change Orders Module Test Script
 * Tests the complete functionality of the change orders system
 */

const baseUrl = 'http://localhost:3000';
const apiUrl = 'http://localhost:3333';

// Test data
const testData = {
  title: 'Test Aftaleseddel',
  description: 'Test beskrivelse af ændringer',
  items: [
    {
      description: 'Ekstra gulvmateriale',
      quantity: 25,
      unitPrice: 350,
      discount: 0,
      notes: 'Eksklusive materiale'
    },
    {
      description: 'Ekstra arbejdstimer',
      quantity: 8,
      unitPrice: 550,
      discount: 10,
      notes: 'Weekend arbejde'
    }
  ],
  discount: 5,
  notes: 'Vigtig bemærkning til aftalesedlen'
};

// Manual testing instructions
console.log(`
🧪 CHANGE ORDERS MODULE TEST

Frontend tests to perform manually:

1. Navigation Test:
   ✅ Visit: ${baseUrl}/dashboard
   ✅ Check that "Aftalesedler" appears in the "Projekter" navigation dropdown
   ✅ Click on "Aftalesedler" - should navigate to ${baseUrl}/dashboard/change-orders

2. Change Orders List Page:
   ✅ Should show "Aftalesedler" page with search and filter functionality
   ✅ Should show "Ny aftaleseddel" button
   ✅ Search field should work (try searching)
   ✅ Status filter dropdown should work
   ✅ If no change orders exist, should show "Ingen aftalesedler fundet" message

3. Create Change Order:
   ✅ Click "Ny aftaleseddel" button
   ✅ Should show form with following fields:
      - Titel (required)
      - Projekt (required dropdown)
      - Beskrivelse (optional)
      - Gyldig til (date picker)
      - Linjer table with: Beskrivelse, Antal, Enhedspris, Rabat, Total, Bemærkninger
      - Samlet rabat (%)
      - Bemærkninger
   ✅ Should show totals sidebar with:
      - Subtotal (ekskl. moms)
      - Moms (25%)
      - Total (inkl. moms)
   ✅ "Tilføj linje" button should add new line items
   ✅ "×" button should remove line items (minimum 1 line required)
   ✅ Calculations should update automatically
   ✅ Form validation should work:
      - Titel required
      - Projekt required
      - At least one line item required
      - Line items need description, quantity > 0, price >= 0

4. Test Data to Use:
   - Titel: "${testData.title}"
   - Beskrivelse: "${testData.description}"
   - Linjer:
     * "${testData.items[0].description}" - ${testData.items[0].quantity} × ${testData.items[0].unitPrice} DKK (${testData.items[0].discount}% rabat)
     * "${testData.items[1].description}" - ${testData.items[1].quantity} × ${testData.items[1].unitPrice} DKK (${testData.items[1].discount}% rabat)
   - Samlet rabat: ${testData.discount}%
   - Bemærkninger: "${testData.notes}"

   Expected calculations:
   - Linje 1 total: ${testData.items[0].quantity * testData.items[0].unitPrice * (1 - testData.items[0].discount/100)} DKK
   - Linje 2 total: ${testData.items[1].quantity * testData.items[1].unitPrice * (1 - testData.items[1].discount/100)} DKK
   - Subtotal before global discount: ${testData.items[0].quantity * testData.items[0].unitPrice * (1 - testData.items[0].discount/100) + testData.items[1].quantity * testData.items[1].unitPrice * (1 - testData.items[1].discount/100)} DKK
   - After ${testData.discount}% global discount + 25% moms

5. Save and View Change Order:
   ✅ Click "Opret aftaleseddel" - should create and navigate to detail view
   ✅ Detail view should show:
      - Change order number and status badge
      - All entered information
      - Line items table
      - Totals summary
      - Timeline/history section
      - Action buttons based on status

6. Status Workflow:
   ✅ Draft status should show:
      - "Rediger" button
      - "Send til godkendelse" button
      - "Download PDF" button
   ✅ Click "Send til godkendelse" - status should change to "Sendt"
   ✅ Sent status should show:
      - "Godkend" button
      - "Afvis" button
      - "Download PDF" button
   ✅ Test approval and rejection workflows

7. PDF Generation:
   ✅ "Download PDF" button should work in all statuses
   ✅ Should generate and download a professional PDF
   ✅ PDF should contain all change order information

8. Edit Functionality:
   ✅ Only draft change orders should be editable
   ✅ Edit form should be pre-populated with existing data
   ✅ Changes should save correctly

9. List Integration:
   ✅ Return to list view - created change order should appear
   ✅ Search should find the change order
   ✅ Status filter should work
   ✅ Actions dropdown should show appropriate options:
      - "Vis detaljer" (always)
      - "Rediger" (only for draft)
      - "Download PDF" (always)
      - "Slet" (only for draft)

10. Project Integration:
    ✅ Navigate to a specific project page
    ✅ Check "Aftalesedler" tab - should show change orders for that project
    ✅ "Ny aftaleseddel" button should pre-select the project

11. Error Handling:
    ✅ Network errors should show proper error messages
    ✅ Validation errors should be clear and helpful
    ✅ Loading states should be visible during operations

Expected Results:
- All navigation works correctly
- Forms work with proper validation
- Calculations are accurate
- Status workflow functions properly
- PDF generation works
- Integration with projects works
- Error handling is graceful

API Endpoints that should work:
- GET /api/proxy/change-orders (list with pagination, search, filters)
- POST /api/proxy/change-orders (create)
- GET /api/proxy/change-orders/:id (get single)
- PUT /api/proxy/change-orders/:id (update)
- DELETE /api/proxy/change-orders/:id (delete draft only)
- POST /api/proxy/change-orders/:id/send (send for approval)
- POST /api/proxy/change-orders/:id/approve (approve)
- POST /api/proxy/change-orders/:id/reject (reject)
- POST /api/proxy/change-orders/:id/generate-pdf (generate PDF)

🎯 SUCCESS CRITERIA:
- Users can create, edit, view, and manage change orders
- Status workflow works correctly (Draft → Sent → Approved/Rejected)
- PDF generation produces professional documents
- Search and filtering work properly
- Integration with projects is seamless
- All calculations are accurate
- Error handling is robust

Start testing at: ${baseUrl}/dashboard/change-orders
`);

// Check if servers are running
fetch(baseUrl).catch(() => {
  console.log(`⚠️  Web server not running at ${baseUrl}`);
  console.log('   Run: npm run web:dev');
});

fetch(`${apiUrl}/health`).catch(() => {
  console.log(`⚠️  API server not running at ${apiUrl}`);
  console.log('   Run: npm run api:dev');
});