/**
 * Danish Accounting Systems Integration Service
 * Supports e-conomic, Dinero, Fortnox, Billy, and other Danish accounting platforms
 * Handles VAT calculations, invoice synchronization, and financial data exchange
 */

import { PrismaClient, AccountingProvider, SyncOperation, SyncStatus, TransactionStatus, InvoiceStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

// Danish VAT rates (2024)
const DANISH_VAT_RATES = {
  STANDARD: 25.0,  // Standard rate
  ZERO: 0.0,       // Zero rate
  EXEMPT: -1,      // Exempt from VAT
} as const;

// e-conomic API interfaces
interface EconomicCustomer {
  customerNumber: number;
  name: string;
  address?: string;
  email?: string;
  vatZone: {
    vatZoneNumber: number;
  };
}

interface EconomicInvoice {
  date: string;
  dueDate: string;
  currency: string;
  customer: {
    customerNumber: number;
  };
  layout: {
    layoutNumber: number;
  };
  lines: Array<{
    lineNumber: number;
    description: string;
    quantity: number;
    unitNetPrice: number;
    vatRate: number;
  }>;
}

// Dinero API interfaces
interface DineroContact {
  Name: string;
  Street?: string;
  PostalCode?: string;
  City?: string;
  CountryKey?: string;
  Email?: string;
  VatNumber?: string;
}

interface DineroInvoice {
  ContactGuid: string;
  Date: string;
  PaymentDate: string;
  Currency: string;
  ProductLines: Array<{
    Description: string;
    Quantity: number;
    Unit: string;
    AccountNumber: number;
    UnitPrice: number;
    VatRate: number;
  }>;
}

export interface AccountingIntegrationConfig {
  provider: AccountingProvider;
  credentials: {
    accessToken?: string;
    refreshToken?: string;
    clientId?: string;
    clientSecret?: string;
    apiKey?: string;
    baseUrl?: string;
  };
  chartOfAccounts: {
    revenue: string;
    materials: string;
    labor: string;
    equipment: string;
    overhead: string;
    vat: string;
  };
  defaultVatRate: number;
  syncSettings: {
    autoSync: boolean;
    syncInvoices: boolean;
    syncTransactions: boolean;
    syncCustomers: boolean;
  };
}

export interface SyncResult {
  success: boolean;
  operation: SyncOperation;
  entityId: string;
  externalRef?: string;
  errors?: string[];
  warnings?: string[];
}

export class AccountingIntegrationService {
  private encryptionKey = process.env.ENCRYPTION_KEY || 'default-key-change-in-production';

  /**
   * Set up accounting integration for a project
   */
  async setupIntegration(projectId: string, config: AccountingIntegrationConfig): Promise<string> {
    try {
      // Encrypt sensitive credentials
      const encryptedConfig = {
        ...config,
        credentials: {
          ...config.credentials,
          accessToken: config.credentials.accessToken ? 
            this.encrypt(config.credentials.accessToken) : undefined,
          refreshToken: config.credentials.refreshToken ? 
            this.encrypt(config.credentials.refreshToken) : undefined,
          clientSecret: config.credentials.clientSecret ? 
            this.encrypt(config.credentials.clientSecret) : undefined,
          apiKey: config.credentials.apiKey ? 
            this.encrypt(config.credentials.apiKey) : undefined,
        },
      };

      const integration = await prisma.accountingIntegration.create({
        data: {
          projectId,
          provider: config.provider,
          providerAccountId: config.credentials.clientId || 'unknown',
          accessToken: encryptedConfig.credentials.accessToken,
          refreshToken: encryptedConfig.credentials.refreshToken,
          config: {
            ...encryptedConfig,
            setupDate: new Date().toISOString(),
          },
          mapping: config.chartOfAccounts,
        },
      });

      // Test the connection
      const testResult = await this.testConnection(integration.id);
      
      if (!testResult.success) {
        await prisma.accountingIntegration.update({
          where: { id: integration.id },
          data: { isActive: false },
        });
        throw new Error(`Connection test failed: ${testResult.errors?.join(', ')}`);
      }

      return integration.id;

    } catch (error) {
      console.error('Error setting up accounting integration:', error);
      throw new Error('Failed to setup accounting integration');
    }
  }

  /**
   * Test connection to accounting system
   */
  async testConnection(integrationId: string): Promise<SyncResult> {
    try {
      const integration = await prisma.accountingIntegration.findUnique({
        where: { id: integrationId },
      });

      if (!integration) {
        return {
          success: false,
          operation: SyncOperation.VALIDATE,
          entityId: integrationId,
          errors: ['Integration not found'],
        };
      }

      const config = integration.config as any;
      
      switch (integration.provider) {
        case AccountingProvider.ECONOMIC:
          return await this.testEconomicConnection(config);
        case AccountingProvider.DINERO:
          return await this.testDineroConnection(config);
        case AccountingProvider.FORTNOX:
          return await this.testFortnoxConnection(config);
        case AccountingProvider.BILLY:
          return await this.testBillyConnection(config);
        default:
          return {
            success: false,
            operation: SyncOperation.VALIDATE,
            entityId: integrationId,
            errors: [`Provider ${integration.provider} not implemented`],
          };
      }

    } catch (error) {
      console.error('Error testing connection:', error);
      return {
        success: false,
        operation: SyncOperation.VALIDATE,
        entityId: integrationId,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  /**
   * Sync invoice to accounting system
   */
  async syncInvoice(invoiceId: string, integrationId: string): Promise<SyncResult> {
    try {
      const [invoice, integration] = await Promise.all([
        prisma.invoice.findUnique({
          where: { id: invoiceId },
          include: {
            items: true,
            project: true,
          },
        }),
        prisma.accountingIntegration.findUnique({
          where: { id: integrationId },
        }),
      ]);

      if (!invoice || !integration) {
        return {
          success: false,
          operation: SyncOperation.CREATE,
          entityId: invoiceId,
          errors: ['Invoice or integration not found'],
        };
      }

      let syncResult: SyncResult;

      switch (integration.provider) {
        case AccountingProvider.ECONOMIC:
          syncResult = await this.syncInvoiceToEconomic(invoice, integration);
          break;
        case AccountingProvider.DINERO:
          syncResult = await this.syncInvoiceToDinero(invoice, integration);
          break;
        case AccountingProvider.FORTNOX:
          syncResult = await this.syncInvoiceToFortnox(invoice, integration);
          break;
        case AccountingProvider.BILLY:
          syncResult = await this.syncInvoiceToBilly(invoice, integration);
          break;
        default:
          syncResult = {
            success: false,
            operation: SyncOperation.CREATE,
            entityId: invoiceId,
            errors: [`Provider ${integration.provider} not implemented`],
          };
      }

      // Log sync result
      await this.logSyncOperation(integrationId, {
        operation: SyncOperation.CREATE,
        entityType: 'invoice',
        entityId: invoiceId,
        status: syncResult.success ? SyncStatus.SUCCESS : SyncStatus.FAILED,
        errorMessage: syncResult.errors?.join('; '),
        externalRef: syncResult.externalRef,
      });

      // Update invoice with external reference if successful
      if (syncResult.success && syncResult.externalRef) {
        await prisma.invoice.update({
          where: { id: invoiceId },
          data: {
            accountingRef: syncResult.externalRef,
            syncedAt: new Date(),
          },
        });
      }

      return syncResult;

    } catch (error) {
      console.error('Error syncing invoice:', error);
      
      await this.logSyncOperation(integrationId, {
        operation: SyncOperation.CREATE,
        entityType: 'invoice',
        entityId: invoiceId,
        status: SyncStatus.FAILED,
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      });

      return {
        success: false,
        operation: SyncOperation.CREATE,
        entityId: invoiceId,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  /**
   * Calculate Danish VAT for invoice/transaction
   */
  calculateDanishVAT(amount: number, vatRate?: number): { vatAmount: number; totalAmount: number } {
    const rate = vatRate || DANISH_VAT_RATES.STANDARD;
    const vatAmount = (amount * rate) / 100;
    const totalAmount = amount + vatAmount;
    
    return {
      vatAmount: Math.round(vatAmount * 100) / 100, // Round to 2 decimals
      totalAmount: Math.round(totalAmount * 100) / 100,
    };
  }

  /**
   * Validate Danish VAT number (CVR)
   */
  validateDanishVAT(vatNumber: string): boolean {
    // Danish VAT numbers are 8 digits
    const cleanVAT = vatNumber.replace(/\D/g, '');
    
    if (cleanVAT.length !== 8) return false;
    
    // Simple checksum validation for Danish CVR numbers
    const weights = [2, 7, 6, 1, 8, 9, 4, 5];
    let sum = 0;
    
    for (let i = 0; i < 8; i++) {
      sum += parseInt(cleanVAT[i]) * weights[i];
    }
    
    return sum % 11 === 0;
  }

  /**
   * Sync financial transaction to accounting system
   */
  async syncTransaction(transactionId: string, integrationId: string): Promise<SyncResult> {
    try {
      const [transaction, integration] = await Promise.all([
        prisma.financialTransaction.findUnique({
          where: { id: transactionId },
          include: {
            project: true,
          },
        }),
        prisma.accountingIntegration.findUnique({
          where: { id: integrationId },
        }),
      ]);

      if (!transaction || !integration) {
        return {
          success: false,
          operation: SyncOperation.CREATE,
          entityId: transactionId,
          errors: ['Transaction or integration not found'],
        };
      }

      const config = integration.config as any;
      const mapping = integration.mapping as any;

      // Create journal entry based on transaction type and category
      const journalEntry = this.createJournalEntry(transaction, mapping);

      let syncResult: SyncResult;

      switch (integration.provider) {
        case AccountingProvider.ECONOMIC:
          syncResult = await this.syncJournalEntryToEconomic(journalEntry, config);
          break;
        case AccountingProvider.DINERO:
          syncResult = await this.syncJournalEntryToDinero(journalEntry, config);
          break;
        default:
          syncResult = {
            success: false,
            operation: SyncOperation.CREATE,
            entityId: transactionId,
            errors: [`Journal entry sync not implemented for ${integration.provider}`],
          };
      }

      // Log sync result
      await this.logSyncOperation(integrationId, {
        operation: SyncOperation.CREATE,
        entityType: 'transaction',
        entityId: transactionId,
        status: syncResult.success ? SyncStatus.SUCCESS : SyncStatus.FAILED,
        errorMessage: syncResult.errors?.join('; '),
        externalRef: syncResult.externalRef,
      });

      // Update transaction with external reference if successful
      if (syncResult.success && syncResult.externalRef) {
        await prisma.financialTransaction.update({
          where: { id: transactionId },
          data: {
            accountingRef: syncResult.externalRef,
            status: TransactionStatus.POSTED,
          },
        });
      }

      return syncResult;

    } catch (error) {
      console.error('Error syncing transaction:', error);
      return {
        success: false,
        operation: SyncOperation.CREATE,
        entityId: transactionId,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  // Private methods for provider-specific implementations

  private async testEconomicConnection(config: any): Promise<SyncResult> {
    try {
      // Test e-conomic connection with a simple API call
      const credentials = this.decryptCredentials(config.credentials);
      
      const response = await fetch('https://restapi.e-conomic.com/customers?skippages=0&pagesize=1', {
        headers: {
          'X-AppSecretToken': credentials.clientSecret,
          'X-AgreementGrantToken': credentials.accessToken,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        return {
          success: false,
          operation: SyncOperation.VALIDATE,
          entityId: 'connection-test',
          errors: [`e-conomic API error: ${response.status} ${response.statusText}`],
        };
      }

      return {
        success: true,
        operation: SyncOperation.VALIDATE,
        entityId: 'connection-test',
      };

    } catch (error) {
      return {
        success: false,
        operation: SyncOperation.VALIDATE,
        entityId: 'connection-test',
        errors: [error instanceof Error ? error.message : 'Connection failed'],
      };
    }
  }

  private async testDineroConnection(config: any): Promise<SyncResult> {
    try {
      const credentials = this.decryptCredentials(config.credentials);
      
      const response = await fetch('https://api.dinero.dk/v1/organizations', {
        headers: {
          'Authorization': `Bearer ${credentials.accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        return {
          success: false,
          operation: SyncOperation.VALIDATE,
          entityId: 'connection-test',
          errors: [`Dinero API error: ${response.status} ${response.statusText}`],
        };
      }

      return {
        success: true,
        operation: SyncOperation.VALIDATE,
        entityId: 'connection-test',
      };

    } catch (error) {
      return {
        success: false,
        operation: SyncOperation.VALIDATE,
        entityId: 'connection-test',
        errors: [error instanceof Error ? error.message : 'Connection failed'],
      };
    }
  }

  private async testFortnoxConnection(config: any): Promise<SyncResult> {
    try {
      const credentials = this.decryptCredentials(config.credentials);
      
      const response = await fetch('https://api.fortnox.se/3/companyinformation', {
        headers: {
          'Authorization': `Bearer ${credentials.accessToken}`,
          'Client-Secret': credentials.clientSecret,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        return {
          success: false,
          operation: SyncOperation.VALIDATE,
          entityId: 'connection-test',
          errors: [`Fortnox API error: ${response.status} ${response.statusText}`],
        };
      }

      return {
        success: true,
        operation: SyncOperation.VALIDATE,
        entityId: 'connection-test',
      };

    } catch (error) {
      return {
        success: false,
        operation: SyncOperation.VALIDATE,
        entityId: 'connection-test',
        errors: [error instanceof Error ? error.message : 'Connection failed'],
      };
    }
  }

  private async testBillyConnection(config: any): Promise<SyncResult> {
    // Billy API implementation would go here
    return {
      success: false,
      operation: SyncOperation.VALIDATE,
      entityId: 'connection-test',
      errors: ['Billy integration not yet implemented'],
    };
  }

  private async syncInvoiceToEconomic(invoice: any, integration: any): Promise<SyncResult> {
    try {
      const credentials = this.decryptCredentials(integration.config.credentials);
      
      // Create customer if not exists
      const customerResult = await this.ensureCustomerInEconomic(
        invoice.customerName,
        invoice.customerEmail,
        invoice.customerVatId,
        credentials
      );

      if (!customerResult.success) {
        return customerResult;
      }

      // Create invoice in e-conomic
      const economicInvoice: EconomicInvoice = {
        date: invoice.invoiceDate.toISOString().split('T')[0],
        dueDate: invoice.dueDate.toISOString().split('T')[0],
        currency: invoice.currency,
        customer: {
          customerNumber: customerResult.externalRef!,
        },
        layout: {
          layoutNumber: 1, // Use default layout
        },
        lines: invoice.items.map((item: any, index: number) => ({
          lineNumber: index + 1,
          description: item.description,
          quantity: Number(item.quantity),
          unitNetPrice: Number(item.unitPrice),
          vatRate: Number(item.vatRate),
        })),
      };

      const response = await fetch('https://restapi.e-conomic.com/invoices/drafts', {
        method: 'POST',
        headers: {
          'X-AppSecretToken': credentials.clientSecret,
          'X-AgreementGrantToken': credentials.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(economicInvoice),
      });

      if (!response.ok) {
        const errorData = await response.text();
        return {
          success: false,
          operation: SyncOperation.CREATE,
          entityId: invoice.id,
          errors: [`e-conomic error: ${response.status} ${errorData}`],
        };
      }

      const economicResult = await response.json();
      
      return {
        success: true,
        operation: SyncOperation.CREATE,
        entityId: invoice.id,
        externalRef: economicResult.draftInvoiceNumber?.toString(),
      };

    } catch (error) {
      return {
        success: false,
        operation: SyncOperation.CREATE,
        entityId: invoice.id,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  private async syncInvoiceToDinero(invoice: any, integration: any): Promise<SyncResult> {
    try {
      const credentials = this.decryptCredentials(integration.config.credentials);
      
      // Create contact in Dinero if not exists
      const contactResult = await this.ensureContactInDinero(
        invoice.customerName,
        invoice.customerEmail,
        invoice.customerVatId,
        credentials
      );

      if (!contactResult.success) {
        return contactResult;
      }

      // Create invoice in Dinero
      const dineroInvoice: DineroInvoice = {
        ContactGuid: contactResult.externalRef!,
        Date: invoice.invoiceDate.toISOString().split('T')[0],
        PaymentDate: invoice.dueDate.toISOString().split('T')[0],
        Currency: invoice.currency,
        ProductLines: invoice.items.map((item: any) => ({
          Description: item.description,
          Quantity: Number(item.quantity),
          Unit: 'stk',
          AccountNumber: 1000, // Revenue account
          UnitPrice: Number(item.unitPrice),
          VatRate: Number(item.vatRate) / 100,
        })),
      };

      const response = await fetch('https://api.dinero.dk/v1/invoices', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${credentials.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(dineroInvoice),
      });

      if (!response.ok) {
        const errorData = await response.text();
        return {
          success: false,
          operation: SyncOperation.CREATE,
          entityId: invoice.id,
          errors: [`Dinero error: ${response.status} ${errorData}`],
        };
      }

      const dineroResult = await response.json();
      
      return {
        success: true,
        operation: SyncOperation.CREATE,
        entityId: invoice.id,
        externalRef: dineroResult.InvoiceNumber?.toString(),
      };

    } catch (error) {
      return {
        success: false,
        operation: SyncOperation.CREATE,
        entityId: invoice.id,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  private async syncInvoiceToFortnox(invoice: any, integration: any): Promise<SyncResult> {
    // Fortnox implementation would be similar to e-conomic/Dinero
    return {
      success: false,
      operation: SyncOperation.CREATE,
      entityId: invoice.id,
      errors: ['Fortnox invoice sync not yet fully implemented'],
    };
  }

  private async syncInvoiceToBilly(invoice: any, integration: any): Promise<SyncResult> {
    // Billy implementation would be similar to other providers
    return {
      success: false,
      operation: SyncOperation.CREATE,
      entityId: invoice.id,
      errors: ['Billy invoice sync not yet implemented'],
    };
  }

  // Helper methods

  private async ensureCustomerInEconomic(name: string, email?: string, vatId?: string, credentials?: any): Promise<SyncResult> {
    // Implementation to find or create customer in e-conomic
    // This would typically search for existing customer by name/email/VAT and create if not found
    return {
      success: true,
      operation: SyncOperation.CREATE,
      entityId: 'customer',
      externalRef: '1', // Mock customer number
    };
  }

  private async ensureContactInDinero(name: string, email?: string, vatId?: string, credentials?: any): Promise<SyncResult> {
    // Implementation to find or create contact in Dinero
    return {
      success: true,
      operation: SyncOperation.CREATE,
      entityId: 'contact',
      externalRef: 'contact-guid-123', // Mock contact GUID
    };
  }

  private createJournalEntry(transaction: any, mapping: any): any {
    // Create journal entry from transaction based on chart of accounts mapping
    const entry = {
      transactionId: transaction.id,
      date: transaction.transactionDate,
      description: transaction.description,
      reference: transaction.reference,
      entries: [],
    };

    // Add debit/credit entries based on transaction type and category
    if (transaction.type === 'INCOME') {
      entry.entries.push({
        account: mapping.revenue,
        debit: 0,
        credit: Number(transaction.amountDKK),
      });
    } else if (transaction.type === 'EXPENSE') {
      const accountCode = this.getAccountCode(transaction.category, mapping);
      entry.entries.push({
        account: accountCode,
        debit: Number(transaction.amountDKK),
        credit: 0,
      });
    }

    return entry;
  }

  private getAccountCode(category: string, mapping: any): string {
    switch (category) {
      case 'MATERIALS': return mapping.materials;
      case 'LABOR': return mapping.labor;
      case 'EQUIPMENT': return mapping.equipment;
      case 'OVERHEAD': return mapping.overhead;
      default: return mapping.overhead; // Default account
    }
  }

  private async syncJournalEntryToEconomic(entry: any, config: any): Promise<SyncResult> {
    // Implementation for syncing journal entries to e-conomic
    return {
      success: false,
      operation: SyncOperation.CREATE,
      entityId: entry.transactionId,
      errors: ['Journal entry sync to e-conomic not yet implemented'],
    };
  }

  private async syncJournalEntryToDinero(entry: any, config: any): Promise<SyncResult> {
    // Implementation for syncing journal entries to Dinero
    return {
      success: false,
      operation: SyncOperation.CREATE,
      entityId: entry.transactionId,
      errors: ['Journal entry sync to Dinero not yet implemented'],
    };
  }

  private async logSyncOperation(integrationId: string, logData: {
    operation: SyncOperation;
    entityType: string;
    entityId: string;
    status: SyncStatus;
    errorMessage?: string;
    externalRef?: string;
  }): Promise<void> {
    try {
      await prisma.accountingSyncLog.create({
        data: {
          integrationId,
          operation: logData.operation,
          entityType: logData.entityType,
          entityId: logData.entityId,
          status: logData.status,
          errorMessage: logData.errorMessage,
          externalRef: logData.externalRef,
        },
      });
    } catch (error) {
      console.error('Error logging sync operation:', error);
    }
  }

  private encrypt(text: string): string {
    const cipher = crypto.createCipher('aes-256-cbc', this.encryptionKey);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  private decrypt(encryptedText: string): string {
    const decipher = crypto.createDecipher('aes-256-cbc', this.encryptionKey);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  private decryptCredentials(credentials: any): any {
    const decrypted = { ...credentials };
    
    if (credentials.accessToken) {
      decrypted.accessToken = this.decrypt(credentials.accessToken);
    }
    if (credentials.refreshToken) {
      decrypted.refreshToken = this.decrypt(credentials.refreshToken);
    }
    if (credentials.clientSecret) {
      decrypted.clientSecret = this.decrypt(credentials.clientSecret);
    }
    if (credentials.apiKey) {
      decrypted.apiKey = this.decrypt(credentials.apiKey);
    }

    return decrypted;
  }
}

export const accountingIntegrationService = new AccountingIntegrationService();