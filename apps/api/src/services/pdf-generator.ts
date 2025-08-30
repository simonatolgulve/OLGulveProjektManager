import puppeteer, { Browser, Page } from 'puppeteer';
import * as handlebars from 'handlebars';
import { promises as fs } from 'fs';
import * as path from 'path';

// Register Handlebars helpers
handlebars.registerHelper('eq', function(a, b) {
  return a === b;
});

handlebars.registerHelper('gt', function(a, b) {
  return a > b;
});

export interface QuoteRoom {
  id: string;
  name: string;
  area: number;
  materials: Array<{
    name: string;
    unitPrice: number;
    category: string;
  }>;
  pricePerSqm: number;
  subtotal: number;
}

export interface QuoteData {
  quoteNumber: string;
  clientName: string;
  clientAddress: string;
  clientCity?: string;
  clientPostalCode?: string;
  projectName: string;
  projectDescription?: string;
  rooms: QuoteRoom[];
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  validUntil: string;
  notes?: string;
  companyInfo: {
    name: string;
    address: string;
    phone: string;
    email: string;
    cvr?: string;
  };
}

export interface ChangeOrderItem {
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  discount: number;
  notes?: string;
}

export interface ChangeOrderData {
  changeOrderNumber: string;
  version: number;
  title: string;
  description?: string;
  projectName: string;
  projectAddress?: string;
  projectCity?: string;
  projectPostalCode?: string;
  items: ChangeOrderItem[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  discount: number;
  validUntil?: string;
  notes?: string;
  status: string;
  createdAt: string;
  createdBy: string;
  approvedBy?: string;
  companyInfo: {
    name: string;
    address: string;
    postalCode: string;
    city: string;
    phone: string;
    email: string;
    cvr: string;
  };
}

export class PDFGenerator {
  private browser: Browser | null = null;
  
  async initialize(): Promise<void> {
    try {
      this.browser = await puppeteer.launch({
        headless: 'new',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--single-process',
          '--disable-gpu'
        ],
        executablePath: process.env.CHROMIUM_PATH || undefined
      });
      console.log('PDF Generator initialized successfully');
    } catch (error) {
      console.error('Failed to initialize PDF Generator:', error);
      throw error;
    }
  }
  
  async generateQuote(data: QuoteData): Promise<Buffer> {
    if (!this.browser) {
      throw new Error('PDF Generator not initialized. Call initialize() first.');
    }

    let page: Page | null = null;
    
    try {
      // Load and compile template
      const templatePath = path.join(__dirname, '../templates/quote.hbs');
      const templateSource = await this.loadTemplate(templatePath);
      const template = handlebars.compile(templateSource);
      
      // Prepare template data with Danish formatting
      const templateData = {
        ...data,
        generatedDate: new Date().toLocaleDateString('da-DK', {
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        }),
        vatRatePercent: (data.vatRate * 100).toFixed(0),
        // Format currency values
        subtotalFormatted: this.formatCurrency(data.subtotal),
        vatAmountFormatted: this.formatCurrency(data.vatAmount),
        totalAmountFormatted: this.formatCurrency(data.totalAmount),
        rooms: data.rooms.map(room => ({
          ...room,
          areaFormatted: room.area.toFixed(2),
          pricePerSqmFormatted: this.formatCurrency(room.pricePerSqm),
          subtotalFormatted: this.formatCurrency(room.subtotal)
        }))
      };
      
      // Generate HTML
      const html = template(templateData);
      
      // Create PDF
      page = await this.browser.newPage();
      await page.setContent(html, { 
        waitUntil: 'networkidle0',
        timeout: 30000
      });
      
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: false,
        margin: {
          top: '20mm',
          right: '15mm',
          bottom: '20mm',
          left: '15mm'
        },
        preferCSSPageSize: true
      });
      
      console.log(`Generated PDF quote ${data.quoteNumber} (${pdf.length} bytes)`);
      return Buffer.from(pdf);
      
    } catch (error) {
      console.error('Error generating PDF:', error);
      throw error;
    } finally {
      if (page) {
        await page.close();
      }
    }
  }

  async generateChangeOrder(params: { changeOrder: any; companyInfo: any }): Promise<Buffer> {
    if (!this.browser) {
      throw new Error('PDF Generator not initialized. Call initialize() first.');
    }

    const { changeOrder, companyInfo } = params;
    let page: Page | null = null;
    
    try {
      // Prepare data for template
      const data: ChangeOrderData = {
        changeOrderNumber: changeOrder.changeOrderNumber,
        version: changeOrder.version,
        title: changeOrder.title,
        description: changeOrder.description,
        projectName: changeOrder.project?.name || 'Unknown Project',
        projectAddress: changeOrder.project?.address,
        projectCity: changeOrder.project?.city,
        projectPostalCode: changeOrder.project?.postalCode,
        items: changeOrder.items.map((item: any) => ({
          description: item.description,
          quantity: item.quantity,
          unitPrice: parseFloat(item.unitPrice),
          totalPrice: parseFloat(item.totalPrice),
          discount: item.discount,
          notes: item.notes
        })),
        subtotal: parseFloat(changeOrder.subtotal),
        taxAmount: parseFloat(changeOrder.taxAmount),
        totalAmount: parseFloat(changeOrder.totalAmount),
        discount: changeOrder.discount,
        validUntil: changeOrder.validUntil?.toLocaleDateString('da-DK') || '',
        notes: changeOrder.notes,
        status: changeOrder.status,
        createdAt: changeOrder.createdAt.toLocaleDateString('da-DK'),
        createdBy: changeOrder.createdBy?.name || changeOrder.createdBy?.email || 'Unknown',
        approvedBy: changeOrder.approvedBy?.name || changeOrder.approvedBy?.email,
        companyInfo
      };
      
      // Prepare template data with Danish formatting
      const templateData = {
        ...data,
        generatedDate: new Date().toLocaleDateString('da-DK', {
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        }),
        // Format currency values
        subtotalFormatted: this.formatCurrency(data.subtotal),
        taxAmountFormatted: this.formatCurrency(data.taxAmount),
        totalAmountFormatted: this.formatCurrency(data.totalAmount),
        items: data.items.map(item => ({
          ...item,
          unitPriceFormatted: this.formatCurrency(item.unitPrice),
          totalPriceFormatted: this.formatCurrency(item.totalPrice),
          quantityFormatted: item.quantity.toLocaleString('da-DK'),
          discountFormatted: item.discount > 0 ? `${item.discount}%` : ''
        }))
      };
      
      // Generate HTML using change order template
      const html = this.getChangeOrderTemplate(templateData);
      
      // Create PDF
      page = await this.browser.newPage();
      await page.setContent(html, { 
        waitUntil: 'networkidle0',
        timeout: 30000
      });
      
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: false,
        margin: {
          top: '20mm',
          right: '15mm',
          bottom: '20mm',
          left: '15mm'
        },
        preferCSSPageSize: true
      });
      
      console.log(`Generated PDF change order ${data.changeOrderNumber} (${pdf.length} bytes)`);
      return Buffer.from(pdf);
      
    } catch (error) {
      console.error('Error generating change order PDF:', error);
      throw error;
    } finally {
      if (page) {
        await page.close();
      }
    }
  }
  
  private async loadTemplate(templatePath: string): Promise<string> {
    try {
      return await fs.readFile(templatePath, 'utf-8');
    } catch (error) {
      // If template file doesn't exist, use inline template
      console.warn('Template file not found, using inline template');
      return this.getInlineTemplate();
    }
  }
  
  private formatCurrency(amount: number): string {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 2
    }).format(amount);
  }
  
  private getInlineTemplate(): string {
    return `
<!DOCTYPE html>
<html lang="da">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tilbud {{quoteNumber}}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      line-height: 1.6;
      color: #333;
      font-size: 14px;
    }
    
    .container {
      max-width: 210mm;
      margin: 0 auto;
      padding: 0;
    }
    
    .header {
      background: linear-gradient(135deg, #1976d2, #1565c0);
      color: white;
      padding: 30px 20px;
      margin-bottom: 30px;
    }
    
    .header-content {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    
    .logo {
      font-size: 28px;
      font-weight: bold;
      text-shadow: 0 2px 4px rgba(0,0,0,0.2);
    }
    
    .quote-info {
      text-align: right;
    }
    
    .quote-number {
      font-size: 20px;
      font-weight: bold;
      margin-bottom: 5px;
    }
    
    .quote-date {
      font-size: 14px;
      opacity: 0.9;
    }
    
    .content {
      padding: 0 20px;
    }
    
    .client-info {
      background: #f8f9fa;
      border-left: 4px solid #1976d2;
      padding: 20px;
      margin-bottom: 30px;
      border-radius: 0 8px 8px 0;
    }
    
    .client-info h2 {
      color: #1976d2;
      margin-bottom: 10px;
      font-size: 20px;
    }
    
    .project-info {
      margin-top: 15px;
      padding-top: 15px;
      border-top: 1px solid #dee2e6;
    }
    
    .project-info strong {
      color: #1976d2;
    }
    
    .rooms-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 30px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      border-radius: 8px;
      overflow: hidden;
    }
    
    .rooms-table th {
      background: #1976d2;
      color: white;
      padding: 15px 12px;
      text-align: left;
      font-weight: 600;
      border: none;
    }
    
    .rooms-table td {
      padding: 12px;
      border-bottom: 1px solid #dee2e6;
      vertical-align: top;
    }
    
    .rooms-table tbody tr:hover {
      background-color: #f8f9fa;
    }
    
    .room-name {
      font-weight: 600;
      color: #1976d2;
    }
    
    .materials-list {
      margin: 0;
      padding-left: 0;
      list-style: none;
    }
    
    .materials-list li {
      padding: 2px 0;
      font-size: 13px;
      color: #666;
    }
    
    .materials-list li:before {
      content: "• ";
      color: #1976d2;
      font-weight: bold;
    }
    
    .price-cell {
      text-align: right;
      font-weight: 600;
    }
    
    .totals-section {
      background: #f8f9fa;
      border: 2px solid #1976d2;
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 30px;
    }
    
    .totals-table {
      width: 100%;
      border-collapse: collapse;
    }
    
    .totals-table td {
      padding: 8px 0;
      border: none;
    }
    
    .totals-table .label {
      font-weight: 600;
      color: #333;
    }
    
    .totals-table .amount {
      text-align: right;
      font-weight: 600;
      width: 150px;
    }
    
    .total-row {
      border-top: 2px solid #1976d2;
      font-size: 18px;
      font-weight: bold;
      color: #1976d2;
    }
    
    .total-row td {
      padding-top: 15px;
    }
    
    .terms {
      background: #fff3cd;
      border: 1px solid #ffeaa7;
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 30px;
    }
    
    .terms h3 {
      color: #856404;
      margin-bottom: 15px;
      font-size: 16px;
    }
    
    .terms p {
      margin-bottom: 10px;
      color: #856404;
      font-size: 13px;
    }
    
    .footer {
      background: #f8f9fa;
      border-top: 3px solid #1976d2;
      padding: 25px 20px;
      margin-top: 40px;
      text-align: center;
    }
    
    .company-info {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
      margin-bottom: 20px;
    }
    
    .company-info div {
      text-align: center;
    }
    
    .company-info strong {
      color: #1976d2;
      display: block;
      margin-bottom: 5px;
    }
    
    .signature-line {
      margin-top: 30px;
      text-align: right;
      border-top: 1px solid #dee2e6;
      padding-top: 20px;
    }
    
    @media print {
      .container {
        margin: 0;
        padding: 0;
      }
      
      .header {
        break-inside: avoid;
      }
      
      .rooms-table {
        break-inside: auto;
      }
      
      .rooms-table tr {
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="header-content">
        <div class="logo">{{companyInfo.name}}</div>
        <div class="quote-info">
          <div class="quote-number">Tilbud {{quoteNumber}}</div>
          <div class="quote-date">{{generatedDate}}</div>
        </div>
      </div>
    </div>
    
    <div class="content">
      <div class="client-info">
        <h2>{{clientName}}</h2>
        <div>{{clientAddress}}</div>
        {{#if clientPostalCode}}
        <div>{{clientPostalCode}} {{clientCity}}</div>
        {{/if}}
        
        <div class="project-info">
          <div><strong>Projekt:</strong> {{projectName}}</div>
          {{#if projectDescription}}
          <div><strong>Beskrivelse:</strong> {{projectDescription}}</div>
          {{/if}}
        </div>
      </div>
      
      <table class="rooms-table">
        <thead>
          <tr>
            <th style="width: 25%;">Rum</th>
            <th style="width: 15%;">Areal (m²)</th>
            <th style="width: 35%;">Materialer & Specifikationer</th>
            <th style="width: 15%;">Pris/m²</th>
            <th style="width: 15%;">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {{#each rooms}}
          <tr>
            <td>
              <div class="room-name">{{name}}</div>
            </td>
            <td class="price-cell">{{areaFormatted}}</td>
            <td>
              {{#if materials}}
              <ul class="materials-list">
                {{#each materials}}
                <li>{{name}} ({{category}})</li>
                {{/each}}
              </ul>
              {{else}}
              <em>Ingen materialer specificeret</em>
              {{/if}}
            </td>
            <td class="price-cell">{{pricePerSqmFormatted}}</td>
            <td class="price-cell">{{subtotalFormatted}}</td>
          </tr>
          {{/each}}
        </tbody>
      </table>
      
      <div class="totals-section">
        <table class="totals-table">
          <tr>
            <td class="label">Subtotal (ekskl. moms):</td>
            <td class="amount">{{subtotalFormatted}}</td>
          </tr>
          <tr>
            <td class="label">Moms ({{vatRatePercent}}%):</td>
            <td class="amount">{{vatAmountFormatted}}</td>
          </tr>
          <tr class="total-row">
            <td class="label">Total (inkl. moms):</td>
            <td class="amount">{{totalAmountFormatted}}</td>
          </tr>
        </table>
      </div>
      
      <div class="terms">
        <h3>Vilkår og betingelser</h3>
        <p><strong>Gyldighedsperiode:</strong> Dette tilbud er gyldigt til {{validUntil}}</p>
        <p><strong>Betalingsbetingelser:</strong> Netto 30 dage fra fakturadato</p>
        <p><strong>Arbejdsomfang:</strong> Prisen inkluderer materialer og installation som specificeret</p>
        <p><strong>Garanti:</strong> 2 års garanti på arbejde, materialegaranti efter producents vilkår</p>
        {{#if notes}}
        <p><strong>Bemærkninger:</strong> {{notes}}</p>
        {{/if}}
      </div>
      
      <div class="signature-line">
        <p>Med venlig hilsen,<br>{{companyInfo.name}}</p>
      </div>
    </div>
    
    <div class="footer">
      <div class="company-info">
        <div>
          <strong>Adresse</strong>
          {{companyInfo.address}}
        </div>
        <div>
          <strong>Telefon</strong>
          {{companyInfo.phone}}
        </div>
        <div>
          <strong>E-mail</strong>
          {{companyInfo.email}}
        </div>
        {{#if companyInfo.cvr}}
        <div>
          <strong>CVR</strong>
          {{companyInfo.cvr}}
        </div>
        {{/if}}
      </div>
    </div>
  </div>
</body>
</html>
    `;
  }

  private getChangeOrderTemplate(data: any): string {
    const template = handlebars.compile(`
<!DOCTYPE html>
<html lang="da">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Aftaleseddel {{changeOrderNumber}}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      line-height: 1.6;
      color: #333;
      font-size: 14px;
    }
    
    .container {
      max-width: 210mm;
      margin: 0 auto;
      padding: 0;
    }
    
    .header {
      background: linear-gradient(135deg, #d32f2f, #c62828);
      color: white;
      padding: 30px 20px;
      margin-bottom: 30px;
    }
    
    .header-content {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    
    .logo {
      font-size: 28px;
      font-weight: bold;
      text-shadow: 0 2px 4px rgba(0,0,0,0.2);
    }
    
    .document-info {
      text-align: right;
    }
    
    .document-number {
      font-size: 20px;
      font-weight: bold;
      margin-bottom: 5px;
    }
    
    .document-date {
      font-size: 14px;
      opacity: 0.9;
    }
    
    .status-badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 12px;
      font-size: 12px;
      font-weight: bold;
      margin-top: 5px;
      {{#if (eq status 'DRAFT')}}
      background: #ff9800;
      {{else if (eq status 'SENT')}}
      background: #2196f3;
      {{else if (eq status 'APPROVED')}}
      background: #4caf50;
      {{else if (eq status 'REJECTED')}}
      background: #f44336;
      {{else}}
      background: #9e9e9e;
      {{/if}}
    }
    
    .content {
      padding: 0 20px;
    }
    
    .project-info {
      background: #f8f9fa;
      border-left: 4px solid #d32f2f;
      padding: 20px;
      margin-bottom: 30px;
      border-radius: 0 8px 8px 0;
    }
    
    .project-info h2 {
      color: #d32f2f;
      margin-bottom: 10px;
      font-size: 20px;
    }
    
    .change-order-details {
      margin-top: 15px;
      padding-top: 15px;
      border-top: 1px solid #dee2e6;
    }
    
    .change-order-details strong {
      color: #d32f2f;
    }
    
    .items-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 30px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      border-radius: 8px;
      overflow: hidden;
    }
    
    .items-table th {
      background: #d32f2f;
      color: white;
      padding: 15px 12px;
      text-align: left;
      font-weight: 600;
      border: none;
    }
    
    .items-table td {
      padding: 12px;
      border-bottom: 1px solid #dee2e6;
      vertical-align: top;
    }
    
    .items-table tbody tr:hover {
      background-color: #f8f9fa;
    }
    
    .item-description {
      font-weight: 600;
      color: #d32f2f;
    }
    
    .item-notes {
      font-size: 12px;
      color: #666;
      margin-top: 5px;
      font-style: italic;
    }
    
    .price-cell {
      text-align: right;
      font-weight: 600;
    }
    
    .quantity-cell {
      text-align: center;
    }
    
    .totals-section {
      background: #f8f9fa;
      border: 2px solid #d32f2f;
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 30px;
    }
    
    .totals-table {
      width: 100%;
      border-collapse: collapse;
    }
    
    .totals-table td {
      padding: 8px 0;
      border: none;
    }
    
    .totals-table .label {
      font-weight: 600;
      color: #333;
    }
    
    .totals-table .amount {
      text-align: right;
      font-weight: 600;
      width: 150px;
    }
    
    .total-row {
      border-top: 2px solid #d32f2f;
      font-size: 18px;
      font-weight: bold;
      color: #d32f2f;
    }
    
    .total-row td {
      padding-top: 15px;
    }
    
    .terms {
      background: #fff3cd;
      border: 1px solid #ffeaa7;
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 30px;
    }
    
    .terms h3 {
      color: #856404;
      margin-bottom: 15px;
      font-size: 16px;
    }
    
    .terms p {
      margin-bottom: 10px;
      color: #856404;
      font-size: 13px;
    }
    
    .signatures {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid #dee2e6;
    }
    
    .signature-block {
      text-align: center;
    }
    
    .signature-line {
      border-bottom: 1px solid #333;
      height: 40px;
      margin-bottom: 10px;
    }
    
    .footer {
      background: #f8f9fa;
      border-top: 3px solid #d32f2f;
      padding: 25px 20px;
      margin-top: 40px;
      text-align: center;
    }
    
    .company-info {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
      margin-bottom: 20px;
    }
    
    .company-info div {
      text-align: center;
    }
    
    .company-info strong {
      color: #d32f2f;
      display: block;
      margin-bottom: 5px;
    }
    
    @media print {
      .container {
        margin: 0;
        padding: 0;
      }
      
      .header {
        break-inside: avoid;
      }
      
      .items-table {
        break-inside: auto;
      }
      
      .items-table tr {
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="header-content">
        <div class="logo">{{companyInfo.name}}</div>
        <div class="document-info">
          <div class="document-number">Aftaleseddel {{changeOrderNumber}}</div>
          <div class="document-date">{{generatedDate}}</div>
          <div class="status-badge">{{status}}</div>
        </div>
      </div>
    </div>
    
    <div class="content">
      <div class="project-info">
        <h2>{{title}}</h2>
        {{#if description}}
        <div>{{description}}</div>
        {{/if}}
        
        <div class="change-order-details">
          <div><strong>Projekt:</strong> {{projectName}}</div>
          {{#if projectAddress}}
          <div><strong>Adresse:</strong> {{projectAddress}}</div>
          {{/if}}
          {{#if projectPostalCode}}
          <div><strong>Postnummer & By:</strong> {{projectPostalCode}} {{projectCity}}</div>
          {{/if}}
          <div><strong>Version:</strong> {{version}}</div>
          <div><strong>Oprettet:</strong> {{createdAt}} af {{createdBy}}</div>
          {{#if approvedBy}}
          <div><strong>Godkendt af:</strong> {{approvedBy}}</div>
          {{/if}}
          {{#if validUntil}}
          <div><strong>Gyldig til:</strong> {{validUntil}}</div>
          {{/if}}
        </div>
      </div>
      
      <table class="items-table">
        <thead>
          <tr>
            <th style="width: 40%;">Beskrivelse</th>
            <th style="width: 10%;">Antal</th>
            <th style="width: 15%;">Enhedspris</th>
            <th style="width: 10%;">Rabat</th>
            <th style="width: 15%;">Total</th>
          </tr>
        </thead>
        <tbody>
          {{#each items}}
          <tr>
            <td>
              <div class="item-description">{{description}}</div>
              {{#if notes}}
              <div class="item-notes">{{notes}}</div>
              {{/if}}
            </td>
            <td class="quantity-cell">{{quantityFormatted}}</td>
            <td class="price-cell">{{unitPriceFormatted}}</td>
            <td class="quantity-cell">{{discountFormatted}}</td>
            <td class="price-cell">{{totalPriceFormatted}}</td>
          </tr>
          {{/each}}
        </tbody>
      </table>
      
      <div class="totals-section">
        <table class="totals-table">
          <tr>
            <td class="label">Subtotal (ekskl. moms):</td>
            <td class="amount">{{subtotalFormatted}}</td>
          </tr>
          {{#if (gt discount 0)}}
          <tr>
            <td class="label">Rabat ({{discount}}%):</td>
            <td class="amount">-{{discountAmountFormatted}}</td>
          </tr>
          {{/if}}
          <tr>
            <td class="label">Moms (25%):</td>
            <td class="amount">{{taxAmountFormatted}}</td>
          </tr>
          <tr class="total-row">
            <td class="label">Total (inkl. moms):</td>
            <td class="amount">{{totalAmountFormatted}}</td>
          </tr>
        </table>
      </div>
      
      {{#if notes}}
      <div class="terms">
        <h3>Bemærkninger</h3>
        <p>{{notes}}</p>
      </div>
      {{/if}}
      
      <div class="terms">
        <h3>Vilkår og betingelser</h3>
        {{#if validUntil}}
        <p><strong>Gyldighedsperiode:</strong> Denne aftaleseddel er gyldig til {{validUntil}}</p>
        {{/if}}
        <p><strong>Betalingsbetingelser:</strong> Netto 30 dage fra fakturadato</p>
        <p><strong>Arbejdsomfang:</strong> Prisen inkluderer materialer og arbejde som specificeret</p>
        <p><strong>Godkendelse:</strong> Begge parter skal underskrive for at aktivere aftalesedlen</p>
      </div>
      
      <div class="signatures">
        <div class="signature-block">
          <div class="signature-line"></div>
          <div><strong>{{companyInfo.name}}</strong></div>
          <div>Dato: _______________</div>
        </div>
        <div class="signature-block">
          <div class="signature-line"></div>
          <div><strong>Kunde</strong></div>
          <div>Dato: _______________</div>
        </div>
      </div>
    </div>
    
    <div class="footer">
      <div class="company-info">
        <div>
          <strong>Adresse</strong>
          {{companyInfo.address}}, {{companyInfo.postalCode}} {{companyInfo.city}}
        </div>
        <div>
          <strong>Telefon</strong>
          {{companyInfo.phone}}
        </div>
        <div>
          <strong>E-mail</strong>
          {{companyInfo.email}}
        </div>
        <div>
          <strong>CVR</strong>
          {{companyInfo.cvr}}
        </div>
      </div>
    </div>
  </div>
</body>
</html>
    `);

    return template(data);
  }
  
  async cleanup(): Promise<void> {
    if (this.browser) {
      try {
        await this.browser.close();
        this.browser = null;
        console.log('PDF Generator cleaned up successfully');
      } catch (error) {
        console.error('Error cleaning up PDF Generator:', error);
      }
    }
  }
}

// Singleton instance for reuse
let pdfGeneratorInstance: PDFGenerator | null = null;

export async function getPDFGenerator(): Promise<PDFGenerator> {
  if (!pdfGeneratorInstance) {
    pdfGeneratorInstance = new PDFGenerator();
    await pdfGeneratorInstance.initialize();
  }
  return pdfGeneratorInstance;
}

export async function cleanupPDFGenerator(): Promise<void> {
  if (pdfGeneratorInstance) {
    await pdfGeneratorInstance.cleanup();
    pdfGeneratorInstance = null;
  }
}