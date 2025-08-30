import { PrismaClient } from '@prisma/client';
import { seedLeadsAndProjects } from './seed-phase2-leads-projects';
import { seedDocumentsAndAI } from './seed-phase2-documents-ai';
import { seedPricebookAndFinancial } from './seed-phase2-pricebook-financial';
import { validateSeedData, saveValidationReport } from './validate-seed-data';

const prisma = new PrismaClient();

interface SeedingOptions {
  skipValidation?: boolean;
  force?: boolean;
  onlyValidate?: boolean;
}

interface SeedingResult {
  success: boolean;
  duration: number;
  results: {
    leads?: any;
    projects?: any;
    documents?: any;
    aiResults?: any;
    pricebookItems?: any;
    transactions?: any;
    budgets?: any;
    validation?: any;
  };
  errors: string[];
}

export async function runPhase2Seeding(options: SeedingOptions = {}): Promise<SeedingResult> {
  const startTime = Date.now();
  const errors: string[] = [];
  const results: any = {};

  console.log('🚀 Starting Phase 2 Comprehensive Data Seeding');
  console.log('═'.repeat(60));
  console.log(`📅 Started at: ${new Date().toISOString()}`);
  console.log('');

  try {
    // Check if database has basic data
    if (!options.onlyValidate) {
      const userCount = await prisma.user.count();
      if (userCount === 0) {
        const error = 'No users found. Please run basic seed first (npm run seed:basic)';
        console.error(`❌ ${error}`);
        errors.push(error);
        return {
          success: false,
          duration: Date.now() - startTime,
          results,
          errors
        };
      }

      // Check if data already exists (unless force is true)
      if (!options.force) {
        const existingData = await checkExistingData();
        if (existingData.hasData) {
          console.log('⚠️  Existing Phase 2 data detected:');
          Object.entries(existingData.counts).forEach(([entity, count]) => {
            console.log(`   📊 ${entity}: ${count} records`);
          });
          console.log('');
          console.log('💡 Use --force flag to recreate data or --only-validate to skip seeding');
          
          if (!options.skipValidation) {
            console.log('🔍 Running validation on existing data...');
            const validationResults = await validateSeedData();
            results.validation = validationResults;
            await saveValidationReport(validationResults);
          }
          
          return {
            success: true,
            duration: Date.now() - startTime,
            results,
            errors
          };
        }
      }

      // Phase 1: Seed Leads and Projects
      console.log('📋 Phase 1: Seeding Leads and Projects');
      console.log('-'.repeat(40));
      try {
        const leadsProjectsResult = await seedLeadsAndProjects();
        results.leads = leadsProjectsResult.leads.length;
        results.projects = leadsProjectsResult.projects.length;
        console.log(`✅ Phase 1 completed: ${results.leads} leads, ${results.projects} projects`);
      } catch (error) {
        const errorMsg = `Phase 1 failed: ${error.message}`;
        console.error(`❌ ${errorMsg}`);
        errors.push(errorMsg);
      }
      console.log('');

      // Phase 2: Seed Documents and AI Results
      console.log('📄 Phase 2: Seeding Documents and AI Results');
      console.log('-'.repeat(40));
      try {
        const documentsAIResult = await seedDocumentsAndAI();
        results.documents = documentsAIResult.documents.length;
        results.aiResults = documentsAIResult.aiResults;
        console.log(`✅ Phase 2 completed: ${results.documents} documents, ${results.aiResults} AI results`);
      } catch (error) {
        const errorMsg = `Phase 2 failed: ${error.message}`;
        console.error(`❌ ${errorMsg}`);
        errors.push(errorMsg);
      }
      console.log('');

      // Phase 3: Seed Pricebook and Financial Data
      console.log('💰 Phase 3: Seeding Pricebook and Financial Data');
      console.log('-'.repeat(40));
      try {
        const financialResult = await seedPricebookAndFinancial();
        results.pricebookItems = financialResult.pricebookItems.length;
        results.transactions = financialResult.transactions.length;
        results.budgets = financialResult.budgets.length;
        results.currencyRates = financialResult.currencyRates;
        console.log(`✅ Phase 3 completed: ${results.pricebookItems} pricebook items, ${results.transactions} transactions, ${results.budgets} budgets`);
      } catch (error) {
        const errorMsg = `Phase 3 failed: ${error.message}`;
        console.error(`❌ ${errorMsg}`);
        errors.push(errorMsg);
      }
      console.log('');
    }

    // Phase 4: Data Validation (unless skipped)
    if (!options.skipValidation) {
      console.log('🔍 Phase 4: Data Validation');
      console.log('-'.repeat(40));
      try {
        const validationResults = await validateSeedData();
        results.validation = validationResults;
        
        const reportPath = await saveValidationReport(validationResults);
        console.log(`✅ Validation completed and saved to: ${reportPath}`);
        
        const failedValidations = validationResults.filter(r => !r.valid);
        if (failedValidations.length > 0) {
          failedValidations.forEach(v => {
            errors.push(`Validation failed for ${v.entity}: ${v.issues.join(', ')}`);
          });
        }
      } catch (error) {
        const errorMsg = `Validation failed: ${error.message}`;
        console.error(`❌ ${errorMsg}`);
        errors.push(errorMsg);
      }
      console.log('');
    }

    const duration = Date.now() - startTime;
    const success = errors.length === 0;

    // Print final summary
    console.log('🎯 Phase 2 Seeding Summary');
    console.log('═'.repeat(60));
    console.log(`⏱️  Duration: ${Math.round(duration / 1000)}s`);
    console.log(`📊 Status: ${success ? '✅ SUCCESS' : '❌ FAILED'}`);
    
    if (!options.onlyValidate) {
      console.log('\n📈 Data Created:');
      Object.entries(results).forEach(([key, value]) => {
        if (key !== 'validation' && typeof value === 'number') {
          console.log(`   ${key}: ${value}`);
        }
      });
    }
    
    if (errors.length > 0) {
      console.log('\n❌ Errors:');
      errors.forEach(error => console.log(`   • ${error}`));
    }
    
    console.log('\n🏁 Phase 2 seeding completed!');
    
    return {
      success,
      duration,
      results,
      errors
    };

  } catch (error) {
    const errorMsg = `Fatal error: ${error.message}`;
    console.error(`💥 ${errorMsg}`);
    errors.push(errorMsg);
    
    return {
      success: false,
      duration: Date.now() - startTime,
      results,
      errors
    };
  }
}

async function checkExistingData() {
  const counts = {
    leads: await prisma.lead.count(),
    projects: await prisma.project.count(),
    documents: await prisma.document.count(),
    aiResults: await prisma.aIAnalysisResult.count(),
    pricebookItems: await prisma.pricebookItem.count(),
    transactions: await prisma.financialTransaction.count(),
    budgets: await prisma.projectBudget.count()
  };

  const totalRecords = Object.values(counts).reduce((sum, count) => sum + count, 0);
  
  return {
    hasData: totalRecords > 50, // Threshold for considering data as existing
    counts,
    totalRecords
  };
}

// CLI Interface
if (require.main === module) {
  const args = process.argv.slice(2);
  const options: SeedingOptions = {
    skipValidation: args.includes('--skip-validation'),
    force: args.includes('--force'),
    onlyValidate: args.includes('--only-validate')
  };

  runPhase2Seeding(options)
    .then((result) => {
      console.log(`\n🎲 Exit code: ${result.success ? 0 : 1}`);
      process.exit(result.success ? 0 : 1);
    })
    .catch((error) => {
      console.error('💥 Fatal error during seeding:', error);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

export default runPhase2Seeding;