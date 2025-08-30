# OLGulve Phase 2 Data Seeding System

## Overview

This comprehensive seeding system creates realistic Danish flooring company data for development, testing, and demonstration purposes. The system generates over 800 interconnected records with proper business relationships and Danish-specific data.

## Quick Start

```bash
# Complete seeding from scratch
npm run seed:all

# Just Phase 2 comprehensive data
npm run seed:phase2

# Force regenerate existing data
npm run seed:phase2:force

# Validate existing data integrity
npm run validate:seed-data
```

## Architecture

### Phase 1 - Basic Data
- **Users**: Admin, Manager, User roles
- **Basic projects**: Simple project structure
- **Foundation**: Core entities for relationships

### Phase 2 - Comprehensive Data
1. **Leads & Projects** (120+ leads, 55+ projects)
2. **Documents & AI** (200+ documents, 50+ AI results)
3. **Pricebook & Financial** (80+ materials, 300+ transactions)
4. **Validation** (Data integrity verification)

## Seeding Commands

### Master Commands
```bash
npm run seed:all           # Complete seeding process
npm run seed:basic         # Phase 1 only (basic data)
npm run seed:phase2        # Phase 2 only (comprehensive)
npm run seed:phase2:force  # Force regenerate Phase 2
```

### Individual Components
```bash
npm run seed:leads-projects      # Leads and projects only
npm run seed:documents-ai        # Documents and AI analysis
npm run seed:pricebook-financial # Pricebook and financial data
```

### Validation
```bash
npm run validate:seed-data       # Run data integrity checks
```

## Generated Data

### 📋 Leads (120+ records)
- **Danish companies**: Real company types and names
- **Contact information**: Danish phone numbers (+45), addresses
- **Lead progression**: Realistic status distribution
- **Attribution data**: UTM tracking, referral sources
- **Status history**: Lead progression tracking

### 🏗️ Projects (55+ records)
- **Project types**: Office, warehouse, retail, healthcare, etc.
- **Danish addresses**: Real postal codes and cities
- **Realistic values**: Market-appropriate pricing (DKK)
- **Status progression**: Planning → In Progress → Completed
- **Temporal consistency**: Logical date relationships

### 📄 Documents (200+ records)
- **Floor plans**: PDF, DWG technical drawings
- **Photos**: JPEG documentation images
- **Specifications**: Excel measurement sheets
- **Realistic metadata**: File sizes, MIME types, timestamps
- **Project relationships**: Linked to appropriate projects

### 🤖 AI Analysis Results (50+ records)
- **Floor plan analysis**: Room detection, area calculation
- **Condition assessment**: Damage detection, repair estimates
- **Confidence scores**: 75-99% realistic confidence levels
- **Processing metadata**: Analysis timestamps, model versions
- **Structured results**: JSON results with Danish terminology

### 💰 Pricebook Items (80+ records)
- **Flooring materials**: Parket, vinyl, laminat, fliser, etc.
- **Danish pricing**: Market-realistic DKK pricing
- **Labor rates**: 400-500 DKK/hour specialist rates
- **Volume discounts**: Tiered pricing structures
- **Technical specs**: Installation requirements, warranties

### 💳 Financial Data (300+ records)
- **Project budgets**: Materials, labor, overhead breakdown
- **Transactions**: Invoices, payments, expenses
- **Danish VAT**: 25% moms calculations
- **Currency**: DKK base with EUR/USD/SEK rates
- **Cash flow**: Realistic payment patterns

## Danish-Specific Features

### 🇩🇰 Localization
- **Language**: Danish product names and terminology
- **Addresses**: Real Danish postal codes (1000-9999)
- **Names**: Common Danish first and last names
- **Companies**: Authentic Danish company formats (A/S, ApS)

### 💱 Financial Standards
- **Currency**: Danish Kroner (DKK) as base
- **VAT**: 25% moms (Danish sales tax)
- **Labor rates**: Danish union wage standards
- **Material prices**: Current Danish market rates

### 📞 Contact Standards
- **Phone numbers**: +45 Danish mobile format
- **Email domains**: Mix of Danish (.dk) and international
- **Business hours**: Danish working patterns

## Data Relationships

```
Users ──┐
        ├── Leads ──→ Projects ──┐
        └── Documents ────────────┼── AI Analysis
                                 │
                                 └── Financial Data
                                     ├── Budgets
                                     ├── Transactions
                                     └── Invoices

Pricebook Items ──→ Room Specifications ──→ Estimates
```

## Validation System

The validation system checks:

### 🔗 Referential Integrity
- Foreign key relationships
- Orphaned record detection
- Cascade consistency

### 📊 Data Quality
- Required field completeness
- Format validation (emails, phones)
- Range validation (prices, dates)

### 📋 Business Rules
- Danish postal code format (4 digits)
- VAT calculations (25%)
- Realistic value ranges
- Date consistency

### 📈 Distribution Checks
- Lead status distribution
- Project phase representation
- Document type variety

## File Structure

```
prisma/
├── fixtures/                     # Base data files
│   ├── danish-addresses.json     # Real Danish addresses
│   ├── danish-companies.json     # Company types and names
│   ├── danish-names.json         # First and last names
│   ├── flooring-materials-dk.json # Danish flooring products
│   └── labor-rates-dk.json       # Danish labor rates
│
├── seed-phase2-leads-projects.ts      # Leads and projects
├── seed-phase2-documents-ai.ts        # Documents and AI
├── seed-phase2-pricebook-financial.ts # Pricebook and financial
├── seed-phase2-master.ts              # Orchestration script
├── validate-seed-data.ts              # Validation system
│
├── DATA_RELATIONSHIPS.md              # This documentation
└── validation-report.json             # Latest validation results
```

## Usage Examples

### Development Setup
```bash
# Clean start
npm run seed:all

# Check data quality
npm run validate:seed-data
```

### Testing Scenarios
```bash
# Test CRM workflows
npm run seed:leads-projects

# Test document processing
npm run seed:documents-ai

# Test financial reporting
npm run seed:pricebook-financial
```

### Demo Preparation
```bash
# Full demonstration data
npm run seed:phase2:force

# Verify everything is working
npm run validate:seed-data
```

## Customization

### Adding New Materials
Edit `fixtures/flooring-materials-dk.json`:
```json
{
  "sku": "NEW001",
  "name": "New Material Name",
  "category": "CATEGORY",
  "basePrice": 450.00,
  "unitOfMeasure": "m2"
}
```

### Modifying Address Data
Update `fixtures/danish-addresses.json` with new locations:
```json
{
  "address": "New Street 123",
  "city": "New City",
  "postalCode": "1234"
}
```

### Adjusting Data Volumes
Modify count variables in seed scripts:
```typescript
// Change lead count
for (let i = 0; i < 200; i++) { // Was 120
```

## Troubleshooting

### Common Issues

**"No users found"**
```bash
# Run basic seed first
npm run seed:basic
```

**"Validation failed"**
```bash
# Check validation report
cat prisma/validation-report.json

# Force recreate data
npm run seed:phase2:force
```

**"Foreign key constraint failed"**
```bash
# Reset database and reseed
npx prisma db push --force-reset
npm run seed:all
```

### Performance Considerations

- **Batch processing**: Scripts use batching for large datasets
- **Memory usage**: Large datasets processed incrementally
- **Execution time**: Full seeding takes 2-5 minutes

### Data Consistency

- **Transaction safety**: Scripts use database transactions
- **Rollback support**: Failed seeding can be rolled back
- **Validation reports**: Detailed integrity checking

## Maintenance

### Regular Tasks

**Monthly**:
- Run validation scripts
- Update material prices
- Review data distribution

**Quarterly**:
- Update labor rates
- Refresh address data
- Review Danish market rates

**Annually**:
- Update company database
- Review VAT rates
- Update technical specifications

### Updates

When adding new entity types:
1. Update validation scripts
2. Add fixture data if needed
3. Update relationship documentation
4. Test with existing data

## Support

For issues or questions:
1. Check validation report
2. Review console output
3. Examine generated data structure
4. Check relationship constraints

---

**Generated with comprehensive Danish flooring industry data**  
*Last updated: $(date)*