import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

interface ValidationResult {
  entity: string;
  count: number;
  valid: boolean;
  issues: string[];
  checks: {
    referentialIntegrity: boolean;
    dataQuality: boolean;
    businessRules: boolean;
  };
}

export async function validateSeedData(): Promise<ValidationResult[]> {
  console.log('🔍 Starting data validation...');
  const results: ValidationResult[] = [];

  // Validate Users
  const userValidation = await validateUsers();
  results.push(userValidation);

  // Validate Leads
  const leadValidation = await validateLeads();
  results.push(leadValidation);

  // Validate Projects
  const projectValidation = await validateProjects();
  results.push(projectValidation);

  // Validate Documents
  const documentValidation = await validateDocuments();
  results.push(documentValidation);

  // Validate AI Analysis Results
  const aiValidation = await validateAIAnalysisResults();
  results.push(aiValidation);

  // Validate Pricebook Items
  const pricebookValidation = await validatePricebookItems();
  results.push(pricebookValidation);

  // Validate Financial Transactions
  const transactionValidation = await validateFinancialTransactions();
  results.push(transactionValidation);

  // Validate Project Budgets
  const budgetValidation = await validateProjectBudgets();
  results.push(budgetValidation);

  // Print summary
  console.log('\n📊 Validation Summary:');
  console.log('═'.repeat(80));
  
  let totalIssues = 0;
  for (const result of results) {
    const status = result.valid ? '✅' : '❌';
    console.log(`${status} ${result.entity}: ${result.count} records`);
    
    if (result.issues.length > 0) {
      totalIssues += result.issues.length;
      result.issues.forEach(issue => console.log(`   ⚠️  ${issue}`));
    }
    
    console.log(`   📋 Referential Integrity: ${result.checks.referentialIntegrity ? '✅' : '❌'}`);
    console.log(`   📋 Data Quality: ${result.checks.dataQuality ? '✅' : '❌'}`);
    console.log(`   📋 Business Rules: ${result.checks.businessRules ? '✅' : '❌'}`);
    console.log('');
  }

  console.log(`🎯 Total Issues Found: ${totalIssues}`);
  
  const overallValid = results.every(r => r.valid);
  console.log(`🏁 Overall Status: ${overallValid ? '✅ PASSED' : '❌ FAILED'}`);

  return results;
}

async function validateUsers(): Promise<ValidationResult> {
  const users = await prisma.user.findMany();
  const issues: string[] = [];
  
  // Check for required users
  const requiredRoles = ['ADMIN', 'MANAGER', 'USER'];
  for (const role of requiredRoles) {
    const userWithRole = users.find(u => u.role === role);
    if (!userWithRole) {
      issues.push(`Missing user with role: ${role}`);
    }
  }

  // Check email uniqueness
  const emails = users.map(u => u.email);
  const duplicateEmails = emails.filter((email, index) => emails.indexOf(email) !== index);
  if (duplicateEmails.length > 0) {
    issues.push(`Duplicate emails found: ${duplicateEmails.join(', ')}`);
  }

  return {
    entity: 'Users',
    count: users.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: true,
      dataQuality: users.every(u => u.email && u.name),
      businessRules: users.length >= 3 && requiredRoles.every(role => users.some(u => u.role === role))
    }
  };
}

async function validateLeads(): Promise<ValidationResult> {
  const leads = await prisma.lead.findMany({
    include: {
      assignedTo: true,
      createdBy: true,
      statusHistory: true
    }
  });
  const issues: string[] = [];

  // Check referential integrity
  const orphanedLeads = leads.filter(l => l.assignedToId && !l.assignedTo);
  if (orphanedLeads.length > 0) {
    issues.push(`${orphanedLeads.length} leads with invalid assignedToId`);
  }

  const orphanedCreatedBy = leads.filter(l => l.createdById && !l.createdBy);
  if (orphanedCreatedBy.length > 0) {
    issues.push(`${orphanedCreatedBy.length} leads with invalid createdById`);
  }

  // Check email uniqueness
  const emails = leads.map(l => l.email);
  const duplicateEmails = emails.filter((email, index) => emails.indexOf(email) !== index);
  if (duplicateEmails.length > 0) {
    issues.push(`Duplicate lead emails: ${duplicateEmails.length} found`);
  }

  // Check Danish phone numbers
  const invalidPhones = leads.filter(l => l.phone && !l.phone.startsWith('+45'));
  if (invalidPhones.length > 0) {
    issues.push(`${invalidPhones.length} leads with non-Danish phone numbers`);
  }

  // Check status distribution
  const statusCounts = leads.reduce((acc, lead) => {
    acc[lead.status] = (acc[lead.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const hasReasonableDistribution = statusCounts['NEW'] >= 10 && statusCounts['CONTACTED'] >= 10;
  if (!hasReasonableDistribution) {
    issues.push('Lead status distribution seems unrealistic');
  }

  return {
    entity: 'Leads',
    count: leads.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: orphanedLeads.length === 0 && orphanedCreatedBy.length === 0,
      dataQuality: leads.every(l => l.firstName && l.lastName && l.email),
      businessRules: leads.length >= 100 && hasReasonableDistribution
    }
  };
}

async function validateProjects(): Promise<ValidationResult> {
  const projects = await prisma.project.findMany({
    include: {
      user: true,
      rooms: true,
      documents: true
    }
  });
  const issues: string[] = [];

  // Check referential integrity
  const orphanedProjects = projects.filter(p => !p.user);
  if (orphanedProjects.length > 0) {
    issues.push(`${orphanedProjects.length} projects with invalid userId`);
  }

  // Check Danish addresses
  const invalidPostalCodes = projects.filter(p => 
    p.postalCode && (!/^\d{4}$/.test(p.postalCode) || parseInt(p.postalCode) < 1000 || parseInt(p.postalCode) > 9999)
  );
  if (invalidPostalCodes.length > 0) {
    issues.push(`${invalidPostalCodes.length} projects with invalid Danish postal codes`);
  }

  // Check project values
  const invalidValues = projects.filter(p => p.totalValue && (p.totalValue <= 0 || p.totalValue > 10000000));
  if (invalidValues.length > 0) {
    issues.push(`${invalidValues.length} projects with unrealistic total values`);
  }

  // Check date consistency
  const invalidDates = projects.filter(p => 
    (p.startDate && p.endDate && p.startDate > p.endDate) ||
    (p.completedAt && p.createdAt && p.completedAt < p.createdAt)
  );
  if (invalidDates.length > 0) {
    issues.push(`${invalidDates.length} projects with inconsistent dates`);
  }

  return {
    entity: 'Projects',
    count: projects.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: orphanedProjects.length === 0,
      dataQuality: projects.every(p => p.name && p.userId),
      businessRules: projects.length >= 50 && invalidDates.length === 0
    }
  };
}

async function validateDocuments(): Promise<ValidationResult> {
  const documents = await prisma.document.findMany({
    include: {
      project: true
    }
  });
  const issues: string[] = [];

  // Check file extensions vs MIME types
  const mimeTypeMapping: Record<string, string[]> = {
    'application/pdf': ['pdf'],
    'image/jpeg': ['jpg', 'jpeg'],
    'image/png': ['png'],
    'image/tiff': ['tiff', 'tif'],
    'application/vnd.ms-excel': ['xls', 'xlsx'],
    'text/plain': ['txt']
  };

  const invalidMimeTypes = documents.filter(doc => {
    const extension = doc.originalName.split('.').pop()?.toLowerCase();
    const expectedExtensions = mimeTypeMapping[doc.mimeType] || [];
    return extension && !expectedExtensions.includes(extension);
  });

  if (invalidMimeTypes.length > 0) {
    issues.push(`${invalidMimeTypes.length} documents with mismatched MIME types and extensions`);
  }

  // Check file sizes
  const unrealisticSizes = documents.filter(doc => doc.fileSize <= 0 || doc.fileSize > 100 * 1024 * 1024); // > 100MB
  if (unrealisticSizes.length > 0) {
    issues.push(`${unrealisticSizes.length} documents with unrealistic file sizes`);
  }

  // Check upload paths
  const invalidPaths = documents.filter(doc => !doc.uploadPath.startsWith('uploads/'));
  if (invalidPaths.length > 0) {
    issues.push(`${invalidPaths.length} documents with invalid upload paths`);
  }

  // Check orphaned project references
  const orphanedProjects = documents.filter(doc => doc.projectId && !doc.project);
  if (orphanedProjects.length > 0) {
    issues.push(`${orphanedProjects.length} documents with invalid projectId references`);
  }

  return {
    entity: 'Documents',
    count: documents.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: orphanedProjects.length === 0,
      dataQuality: documents.every(d => d.filename && d.originalName && d.mimeType),
      businessRules: documents.length >= 150 && unrealisticSizes.length === 0
    }
  };
}

async function validateAIAnalysisResults(): Promise<ValidationResult> {
  const aiResults = await prisma.aIAnalysisResult.findMany({
    include: {
      document: true,
      project: true
    }
  });
  const issues: string[] = [];

  // Check referential integrity
  const orphanedDocuments = aiResults.filter(ai => ai.documentId && !ai.document);
  if (orphanedDocuments.length > 0) {
    issues.push(`${orphanedDocuments.length} AI results with invalid document references`);
  }

  const orphanedProjects = aiResults.filter(ai => ai.projectId && !ai.project);
  if (orphanedProjects.length > 0) {
    issues.push(`${orphanedProjects.length} AI results with invalid project references`);
  }

  // Check confidence scores
  const invalidConfidence = aiResults.filter(ai => ai.confidence < 0 || ai.confidence > 1);
  if (invalidConfidence.length > 0) {
    issues.push(`${invalidConfidence.length} AI results with invalid confidence scores`);
  }

  // Check processing times
  const invalidProcessingTime = aiResults.filter(ai => ai.processingTimeMs < 0 || ai.processingTimeMs > 300000); // > 5 minutes
  if (invalidProcessingTime.length > 0) {
    issues.push(`${invalidProcessingTime.length} AI results with unrealistic processing times`);
  }

  // Check results structure
  const invalidResults = aiResults.filter(ai => !ai.results || typeof ai.results !== 'object');
  if (invalidResults.length > 0) {
    issues.push(`${invalidResults.length} AI results with invalid results structure`);
  }

  return {
    entity: 'AI Analysis Results',
    count: aiResults.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: orphanedDocuments.length === 0 && orphanedProjects.length === 0,
      dataQuality: aiResults.every(ai => ai.analysisType && ai.confidence >= 0),
      businessRules: aiResults.length >= 30 && invalidConfidence.length === 0
    }
  };
}

async function validatePricebookItems(): Promise<ValidationResult> {
  const pricebookItems = await prisma.pricebookItem.findMany();
  const issues: string[] = [];

  // Check SKU uniqueness
  const skus = pricebookItems.map(p => p.sku);
  const duplicateSkus = skus.filter((sku, index) => skus.indexOf(sku) !== index);
  if (duplicateSkus.length > 0) {
    issues.push(`Duplicate SKUs found: ${duplicateSkus.join(', ')}`);
  }

  // Check price validity
  const invalidPrices = pricebookItems.filter(p => p.basePrice <= 0 || p.basePrice > 10000);
  if (invalidPrices.length > 0) {
    issues.push(`${invalidPrices.length} items with invalid base prices`);
  }

  // Check coverage and waste factors
  const invalidCoverage = pricebookItems.filter(p => 
    p.coverage && (p.coverage <= 0 || p.coverage > 100)
  );
  if (invalidCoverage.length > 0) {
    issues.push(`${invalidCoverage.length} items with invalid coverage values`);
  }

  const invalidWasteFactor = pricebookItems.filter(p => 
    p.wasteFactor && (p.wasteFactor < 0 || p.wasteFactor > 0.5)
  );
  if (invalidWasteFactor.length > 0) {
    issues.push(`${invalidWasteFactor.length} items with invalid waste factors`);
  }

  // Check category distribution
  const categories = pricebookItems.reduce((acc, item) => {
    acc[item.category] = (acc[item.category] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const expectedCategories = ['PARKET', 'LAMINAT', 'VINYL', 'FLISER', 'ARBEJDSLØN'];
  const missingCategories = expectedCategories.filter(cat => !categories[cat]);
  if (missingCategories.length > 0) {
    issues.push(`Missing categories: ${missingCategories.join(', ')}`);
  }

  return {
    entity: 'Pricebook Items',
    count: pricebookItems.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: true,
      dataQuality: pricebookItems.every(p => p.sku && p.name && p.basePrice > 0),
      businessRules: pricebookItems.length >= 50 && missingCategories.length === 0
    }
  };
}

async function validateFinancialTransactions(): Promise<ValidationResult> {
  const transactions = await prisma.financialTransaction.findMany({
    include: {
      project: true
    }
  });
  const issues: string[] = [];

  // Check referential integrity
  const orphanedProjects = transactions.filter(t => t.projectId && !t.project);
  if (orphanedProjects.length > 0) {
    issues.push(`${orphanedProjects.length} transactions with invalid project references`);
  }

  // Check amounts
  const zeroAmounts = transactions.filter(t => t.amount === 0);
  if (zeroAmounts.length > 0) {
    issues.push(`${zeroAmounts.length} transactions with zero amounts`);
  }

  // Check currency
  const nonDKK = transactions.filter(t => t.currency && t.currency !== 'DKK');
  if (nonDKK.length > 0) {
    issues.push(`${nonDKK.length} transactions with non-DKK currency`);
  }

  // Check VAT calculations for invoices
  const invalidVAT = transactions.filter(t => 
    t.type === 'INVOICE' && t.vatAmount && 
    Math.abs(t.vatAmount - (Math.abs(t.amount) * 0.25)) > 1
  );
  if (invalidVAT.length > 0) {
    issues.push(`${invalidVAT.length} invoices with incorrect VAT calculations`);
  }

  // Check date consistency
  const futureDates = transactions.filter(t => t.transactionDate > new Date());
  if (futureDates.length > 0) {
    issues.push(`${futureDates.length} transactions with future dates`);
  }

  return {
    entity: 'Financial Transactions',
    count: transactions.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: orphanedProjects.length === 0,
      dataQuality: transactions.every(t => t.amount !== 0 && t.description && t.currency),
      businessRules: transactions.length >= 100 && invalidVAT.length === 0
    }
  };
}

async function validateProjectBudgets(): Promise<ValidationResult> {
  const budgets = await prisma.projectBudget.findMany({
    include: {
      project: true
    }
  });
  const issues: string[] = [];

  // Check referential integrity
  const orphanedProjects = budgets.filter(b => !b.project);
  if (orphanedProjects.length > 0) {
    issues.push(`${orphanedProjects.length} budgets with invalid project references`);
  }

  // Check budget totals
  const invalidTotals = budgets.filter(b => {
    const calculatedTotal = Number(b.materialsCost || 0) + Number(b.laborCost || 0) + 
                          Number(b.overheadCost || 0) + Number(b.profitMargin || 0);
    const totalBudget = Number(b.totalBudget);
    return Math.abs(calculatedTotal - totalBudget) > 100; // Allow 100 DKK difference for rounding
  });
  
  if (invalidTotals.length > 0) {
    issues.push(`${invalidTotals.length} budgets with inconsistent total calculations`);
  }

  // Check positive values
  const negativeValues = budgets.filter(b => 
    Number(b.totalBudget) <= 0 || 
    Number(b.materialsCost || 0) < 0 || 
    Number(b.laborCost || 0) < 0
  );
  if (negativeValues.length > 0) {
    issues.push(`${negativeValues.length} budgets with negative or zero values`);
  }

  // Check contingency percentages
  const invalidContingency = budgets.filter(b => 
    b.contingencyPercent && (b.contingencyPercent < 0 || b.contingencyPercent > 50)
  );
  if (invalidContingency.length > 0) {
    issues.push(`${invalidContingency.length} budgets with invalid contingency percentages`);
  }

  return {
    entity: 'Project Budgets',
    count: budgets.length,
    valid: issues.length === 0,
    issues,
    checks: {
      referentialIntegrity: orphanedProjects.length === 0,
      dataQuality: budgets.every(b => Number(b.totalBudget) > 0 && b.currency),
      businessRules: budgets.length >= 30 && invalidTotals.length === 0
    }
  };
}

// Export validation report to JSON
export async function saveValidationReport(results: ValidationResult[]) {
  const report = {
    timestamp: new Date().toISOString(),
    overall: {
      totalEntities: results.length,
      passedValidation: results.filter(r => r.valid).length,
      failedValidation: results.filter(r => !r.valid).length,
      totalRecords: results.reduce((sum, r) => sum + r.count, 0),
      totalIssues: results.reduce((sum, r) => sum + r.issues.length, 0)
    },
    results
  };

  const reportPath = path.join(__dirname, 'validation-report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`📄 Validation report saved to: ${reportPath}`);
  
  return reportPath;
}

if (require.main === module) {
  validateSeedData()
    .then(async (results) => {
      await saveValidationReport(results);
      const allValid = results.every(r => r.valid);
      console.log(`\n🎯 Validation ${allValid ? 'PASSED' : 'FAILED'}`);
      process.exit(allValid ? 0 : 1);
    })
    .catch((error) => {
      console.error('❌ Validation failed:', error);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}