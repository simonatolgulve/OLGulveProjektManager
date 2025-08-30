/**
 * Accounting Integration API Routes
 * Danish accounting systems integration endpoints
 */

import express from 'express';
import { PrismaClient, AccountingProvider } from '@prisma/client';
import { authenticateToken } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { accountingIntegrationService } from '../services/accounting-integration';
import { prisma } from '../lib/prisma';

const router = express.Router();
// Using singleton prisma instance from lib/prisma

/**
 * GET /api/accounting/providers
 * Get supported accounting providers
 */
router.get('/providers', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const providers = [
      {
        id: AccountingProvider.ECONOMIC,
        name: 'e-conomic',
        description: 'Danmarks mest populære regnskabssystem',
        features: ['invoices', 'customers', 'journal_entries', 'vat'],
        website: 'https://www.e-conomic.dk',
        logo: '/logos/economic.png',
        isActive: true,
      },
      {
        id: AccountingProvider.DINERO,
        name: 'Dinero',
        description: 'Enkelt regnskab til små virksomheder',
        features: ['invoices', 'contacts', 'products', 'vat'],
        website: 'https://dinero.dk',
        logo: '/logos/dinero.png',
        isActive: true,
      },
      {
        id: AccountingProvider.FORTNOX,
        name: 'Fortnox',
        description: 'Nordisk regnskabsløsning',
        features: ['invoices', 'customers', 'articles', 'vat'],
        website: 'https://www.fortnox.dk',
        logo: '/logos/fortnox.png',
        isActive: true,
      },
      {
        id: AccountingProvider.BILLY,
        name: 'Billy',
        description: 'Moderne regnskab i skyen',
        features: ['invoices', 'customers', 'time_tracking'],
        website: 'https://www.billy.dk',
        logo: '/logos/billy.png',
        isActive: false, // Coming soon
      },
      {
        id: AccountingProvider.VISMA,
        name: 'Visma eAccounting',
        description: 'Professionel regnskabsløsning',
        features: ['invoices', 'customers', 'inventory', 'payroll'],
        website: 'https://eaccounting.visma.dk',
        logo: '/logos/visma.png',
        isActive: false, // Coming soon
      },
    ];

    res.json({
      success: true,
      data: providers,
    });

  } catch (error) {
    console.error('Error fetching providers:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch accounting providers',
    });
  }
});

/**
 * POST /api/accounting/integrations
 * Set up new accounting integration
 */
router.post('/integrations', authenticateToken, requirePermission('financial:admin'), async (req, res) => {
  try {
    const {
      projectId,
      provider,
      credentials,
      chartOfAccounts,
      syncSettings = {
        autoSync: true,
        syncInvoices: true,
        syncTransactions: false,
        syncCustomers: true,
      },
    } = req.body;

    // Validate required fields
    if (!projectId || !provider || !credentials) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: projectId, provider, credentials',
      });
    }

    // Validate provider
    if (!Object.values(AccountingProvider).includes(provider)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid accounting provider',
      });
    }

    // Set default chart of accounts if not provided
    const defaultChartOfAccounts = {
      revenue: '3000',
      materials: '4000',
      labor: '4100',
      equipment: '4200',
      overhead: '4300',
      vat: '2510',
      ...chartOfAccounts,
    };

    const config = {
      provider,
      credentials,
      chartOfAccounts: defaultChartOfAccounts,
      defaultVatRate: 25.0, // Danish standard VAT
      syncSettings,
    };

    const integrationId = await accountingIntegrationService.setupIntegration(projectId, config);

    // Fetch the created integration
    const integration = await prisma.accountingIntegration.findUnique({
      where: { id: integrationId },
      include: {
        project: {
          select: { id: true, name: true },
        },
      },
    });

    res.status(201).json({
      success: true,
      data: integration,
      message: 'Accounting integration set up successfully',
    });

  } catch (error) {
    console.error('Error setting up integration:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to set up accounting integration',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/accounting/integrations
 * Get accounting integrations for projects
 */
router.get('/integrations', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { projectId, provider, isActive } = req.query;

    const integrations = await prisma.accountingIntegration.findMany({
      where: {
        ...(projectId && { projectId: projectId as string }),
        ...(provider && { provider: provider as AccountingProvider }),
        ...(isActive !== undefined && { isActive: isActive === 'true' }),
      },
      include: {
        project: {
          select: { id: true, name: true, status: true },
        },
        syncLogs: {
          orderBy: { syncedAt: 'desc' },
          take: 5,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    // Remove sensitive data before sending
    const safeIntegrations = integrations.map(integration => ({
      ...integration,
      accessToken: undefined,
      refreshToken: undefined,
      config: {
        ...integration.config,
        credentials: {
          clientId: integration.config?.credentials?.clientId || null,
          baseUrl: integration.config?.credentials?.baseUrl || null,
          // Hide sensitive credentials
        },
      },
    }));

    res.json({
      success: true,
      data: safeIntegrations,
    });

  } catch (error) {
    console.error('Error fetching integrations:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch accounting integrations',
    });
  }
});

/**
 * PUT /api/accounting/integrations/:integrationId
 * Update accounting integration settings
 */
router.put('/integrations/:integrationId', authenticateToken, requirePermission('financial:admin'), async (req, res) => {
  try {
    const { integrationId } = req.params;
    const { chartOfAccounts, syncSettings, isActive } = req.body;

    const integration = await prisma.accountingIntegration.findUnique({
      where: { id: integrationId },
    });

    if (!integration) {
      return res.status(404).json({
        success: false,
        error: 'Integration not found',
      });
    }

    const updatedConfig = {
      ...integration.config,
      ...(chartOfAccounts && { chartOfAccounts }),
      ...(syncSettings && { syncSettings }),
    };

    const updatedIntegration = await prisma.accountingIntegration.update({
      where: { id: integrationId },
      data: {
        ...(chartOfAccounts && { mapping: chartOfAccounts }),
        ...(isActive !== undefined && { isActive }),
        config: updatedConfig,
      },
      include: {
        project: {
          select: { id: true, name: true },
        },
      },
    });

    res.json({
      success: true,
      data: updatedIntegration,
      message: 'Integration updated successfully',
    });

  } catch (error) {
    console.error('Error updating integration:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update integration',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/accounting/integrations/:integrationId/test
 * Test accounting system connection
 */
router.post('/integrations/:integrationId/test', authenticateToken, requirePermission('financial:admin'), async (req, res) => {
  try {
    const { integrationId } = req.params;

    const result = await accountingIntegrationService.testConnection(integrationId);

    res.json({
      success: result.success,
      data: result,
      message: result.success ? 'Connection test successful' : 'Connection test failed',
    });

  } catch (error) {
    console.error('Error testing connection:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to test connection',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/accounting/sync/invoice/:invoiceId
 * Sync specific invoice to accounting system
 */
router.post('/sync/invoice/:invoiceId', authenticateToken, requirePermission('financial:write'), async (req, res) => {
  try {
    const { invoiceId } = req.params;
    const { integrationId, force = false } = req.body;

    // Get invoice details
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        project: {
          include: {
            accountingIntegrations: {
              where: {
                ...(integrationId && { id: integrationId }),
                isActive: true,
              },
            },
          },
        },
      },
    });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        error: 'Invoice not found',
      });
    }

    // Check if already synced
    if (invoice.accountingRef && !force) {
      return res.status(400).json({
        success: false,
        error: 'Invoice already synced. Use force=true to resync.',
        data: { accountingRef: invoice.accountingRef },
      });
    }

    // Find integration to use
    const integration = integrationId 
      ? invoice.project.accountingIntegrations.find(i => i.id === integrationId)
      : invoice.project.accountingIntegrations[0];

    if (!integration) {
      return res.status(400).json({
        success: false,
        error: 'No active accounting integration found for this project',
      });
    }

    const result = await accountingIntegrationService.syncInvoice(invoiceId, integration.id);

    res.json({
      success: result.success,
      data: result,
      message: result.success ? 'Invoice synced successfully' : 'Failed to sync invoice',
    });

  } catch (error) {
    console.error('Error syncing invoice:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to sync invoice',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/accounting/sync/transaction/:transactionId
 * Sync financial transaction to accounting system
 */
router.post('/sync/transaction/:transactionId', authenticateToken, requirePermission('financial:write'), async (req, res) => {
  try {
    const { transactionId } = req.params;
    const { integrationId } = req.body;

    const transaction = await prisma.financialTransaction.findUnique({
      where: { id: transactionId },
      include: {
        project: {
          include: {
            accountingIntegrations: {
              where: {
                ...(integrationId && { id: integrationId }),
                isActive: true,
              },
            },
          },
        },
      },
    });

    if (!transaction) {
      return res.status(404).json({
        success: false,
        error: 'Transaction not found',
      });
    }

    // Check if already synced
    if (transaction.accountingRef) {
      return res.status(400).json({
        success: false,
        error: 'Transaction already synced',
        data: { accountingRef: transaction.accountingRef },
      });
    }

    const integration = integrationId 
      ? transaction.project.accountingIntegrations.find(i => i.id === integrationId)
      : transaction.project.accountingIntegrations[0];

    if (!integration) {
      return res.status(400).json({
        success: false,
        error: 'No active accounting integration found for this project',
      });
    }

    const result = await accountingIntegrationService.syncTransaction(transactionId, integration.id);

    res.json({
      success: result.success,
      data: result,
      message: result.success ? 'Transaction synced successfully' : 'Failed to sync transaction',
    });

  } catch (error) {
    console.error('Error syncing transaction:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to sync transaction',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/accounting/vat/calculate
 * Calculate Danish VAT for amount
 */
router.post('/vat/calculate', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { amount, vatRate = 25 } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Valid amount is required',
      });
    }

    const vatCalculation = accountingIntegrationService.calculateDanishVAT(amount, vatRate);

    res.json({
      success: true,
      data: {
        netAmount: amount,
        vatRate: vatRate,
        vatAmount: vatCalculation.vatAmount,
        totalAmount: vatCalculation.totalAmount,
        currency: 'DKK',
      },
    });

  } catch (error) {
    console.error('Error calculating VAT:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to calculate VAT',
    });
  }
});

/**
 * POST /api/accounting/vat/validate
 * Validate Danish VAT number (CVR)
 */
router.post('/vat/validate', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { vatNumber } = req.body;

    if (!vatNumber) {
      return res.status(400).json({
        success: false,
        error: 'VAT number is required',
      });
    }

    const isValid = accountingIntegrationService.validateDanishVAT(vatNumber);

    res.json({
      success: true,
      data: {
        vatNumber: vatNumber,
        isValid: isValid,
        country: 'Denmark',
        format: 'XXXXXXXX (8 digits)',
      },
    });

  } catch (error) {
    console.error('Error validating VAT:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to validate VAT number',
    });
  }
});

/**
 * GET /api/accounting/sync/logs/:integrationId
 * Get sync logs for integration
 */
router.get('/sync/logs/:integrationId', authenticateToken, requirePermission('financial:read'), async (req, res) => {
  try {
    const { integrationId } = req.params;
    const { limit = '50', offset = '0', status, operation } = req.query;

    const logs = await prisma.accountingSyncLog.findMany({
      where: {
        integrationId,
        ...(status && { status: status as any }),
        ...(operation && { operation: operation as any }),
      },
      orderBy: {
        syncedAt: 'desc',
      },
      take: parseInt(limit as string),
      skip: parseInt(offset as string),
    });

    const total = await prisma.accountingSyncLog.count({
      where: {
        integrationId,
        ...(status && { status: status as any }),
        ...(operation && { operation: operation as any }),
      },
    });

    res.json({
      success: true,
      data: logs,
      pagination: {
        total,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
        hasMore: parseInt(offset as string) + logs.length < total,
      },
    });

  } catch (error) {
    console.error('Error fetching sync logs:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch sync logs',
    });
  }
});

/**
 * DELETE /api/accounting/integrations/:integrationId
 * Delete accounting integration
 */
router.delete('/integrations/:integrationId', authenticateToken, requirePermission('financial:admin'), async (req, res) => {
  try {
    const { integrationId } = req.params;

    const integration = await prisma.accountingIntegration.findUnique({
      where: { id: integrationId },
      include: {
        syncLogs: true,
      },
    });

    if (!integration) {
      return res.status(404).json({
        success: false,
        error: 'Integration not found',
      });
    }

    // Soft delete - deactivate instead of hard delete to preserve sync history
    await prisma.accountingIntegration.update({
      where: { id: integrationId },
      data: {
        isActive: false,
        accessToken: null,
        refreshToken: null,
      },
    });

    res.json({
      success: true,
      message: 'Integration deactivated successfully',
      data: { id: integrationId, syncLogsCount: integration.syncLogs.length },
    });

  } catch (error) {
    console.error('Error deleting integration:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete integration',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;