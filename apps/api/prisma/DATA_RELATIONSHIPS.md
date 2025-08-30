# Phase 2 Data Relationships Diagram

This document describes the comprehensive data relationships created by the Phase 2 seeding process.

## Entity Relationship Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                         PHASE 2 DATA ARCHITECTURE                  │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│    USERS    │    │    LEADS    │    │  PROJECTS   │    │ PRICEBOOK   │
│             │    │             │    │             │    │             │
│ • id        │◄──┐│ • id        │    │ • id        │    │ • sku       │
│ • email     │   ││ • firstName │    │ • name      │    │ • name      │
│ • role      │   ││ • lastName  │    │ • status    │    │ • basePrice │
│ • name      │   ││ • email     │    │ • address   │    │ • category  │
│             │   ││ • status    │    │ • totalValue│    │ • isActive  │
│             │   ││ • assignedTo├──┐ │ • userId    ├───►│             │
│             │   ││ • createdBy ├─┘│ │             │    │             │
└─────────────┘   │└─────────────┘  │ └─────────────┘    └─────────────┘
                  │                  │        │                  │
                  │                  │        │                  │
                  │                  │        ▼                  │
                  │                  │ ┌─────────────┐           │
                  │                  │ │   ROOMS     │           │
                  │                  │ │             │           │
                  │                  │ │ • id        │           │
                  │                  │ │ • name      │           │
                  │                  │ │ • area      │           │
                  │                  │ │ • projectId │           │
                  │                  │ └─────────────┘           │
                  │                  │        │                  │
                  │                  │        ▼                  │
┌─────────────┐   │                  │ ┌─────────────┐           │
│  DOCUMENTS  │   │                  │ │ROOM_SPECS   │           │
│             │   │                  │ │             │           │
│ • id        │   │                  │ │ • roomId    │           │
│ • filename  │   │                  │ │ • materialId├──────────┘
│ • mimeType  │   │                  │ │ • quantity  │
│ • projectId ├───┘                  │ │ • unitPrice │
│ • uploaderId├──────────────────────┘ └─────────────┘
│ • status    │
│ • metadata  │
└─────────────┘
       │
       ▼
┌─────────────┐
│ AI_RESULTS  │
│             │
│ • id        │
│ • documentId│
│ • projectId │
│ • analysisType│
│ • confidence │
│ • results    │
│ • metadata   │
└─────────────┘
```

## Financial Data Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│                      FINANCIAL ARCHITECTURE                        │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│  PROJECTS   │    │   BUDGETS   │    │TRANSACTIONS │
│             │    │             │    │             │
│ • id        ├───►│ • projectId │◄───┤ • projectId │
│ • totalValue│    │ • totalBudget│   │ • amount    │
│             │    │ • materials │    │ • type      │
│             │    │ • labor     │    │ • vatAmount │
│             │    │ • overhead  │    │ • currency  │
│             │    │ • profit    │    │ • status    │
│             │    │ • currency  │    │             │
└─────────────┘    └─────────────┘    └─────────────┘
                           │                   │
                           ▼                   ▼
                   ┌─────────────┐    ┌─────────────┐
                   │   INVOICES  │    │CASH_FLOW    │
                   │             │    │             │
                   │ • projectId │    │ • projectId │
                   │ • amount    │    │ • amount    │
                   │ • vatAmount │    │ • date      │
                   │ • dueDate   │    │ • type      │
                   └─────────────┘    └─────────────┘
```

## Data Volumes Created

| Entity | Count | Description |
|--------|-------|-------------|
| **Leads** | 120+ | Danish companies and individuals |
| **Projects** | 55+ | Various project types and statuses |
| **Documents** | 200+ | Floor plans, photos, specifications |
| **AI Analysis Results** | 50+ | Computer vision analysis |
| **Pricebook Items** | 80+ | Materials, labor, accessories |
| **Financial Transactions** | 300+ | Invoices, payments, expenses |
| **Project Budgets** | 35+ | Detailed cost breakdowns |
| **Currency Rates** | 5 | DKK exchange rates |

## Danish-Specific Data Features

### Address Data
- **Real Danish postal codes** (1000-9999)
- **Authentic Danish cities** (København, Århus, Odense, etc.)
- **Danish street naming conventions**

### Contact Information
- **Danish phone numbers** (+45 format)
- **Danish company suffixes** (A/S, ApS)
- **Common Danish names** (first and last)

### Financial Data
- **Danish Kroner (DKK)** as base currency
- **25% VAT (moms)** calculations
- **Danish labor rates** (400-500 DKK/hour)
- **Market-realistic material prices**

### Language & Terminology
- **Danish product names** (Eg Massivparket, Vinyl Plank)
- **Danish business terminology**
- **Local supplier references**

## Data Relationships & Dependencies

### 1. User Dependencies
```
Users → Leads (assignedTo, createdBy)
Users → Projects (userId)
Users → Documents (uploaderId)
```

### 2. Project Hierarchies
```
Projects → Rooms → RoomSpecifications → PricebookItems
Projects → Documents → AIAnalysisResults
Projects → FinancialTransactions
Projects → ProjectBudgets
```

### 3. Business Process Flow
```
Lead → SalesCase → Project → Estimate → Quote → Invoice
                     ↓
                  Documents → AI Analysis
                     ↓
                Financial Transactions
```

### 4. Referential Integrity
- **Cascading deletes** for project-related data
- **Foreign key constraints** maintained
- **Orphaned record prevention**

## Data Quality Features

### 1. Realistic Distributions
- **Lead Status**: More NEW/CONTACTED than CLOSED
- **Project Status**: More IN_PROGRESS than COMPLETED
- **Document Types**: Varied but realistic mix

### 2. Temporal Consistency
- **Creation dates** follow logical order
- **Status progression** respects business rules
- **Financial transactions** align with project timelines

### 3. Business Rule Compliance
- **VAT calculations** at 25% for Danish market
- **Project values** realistic for scope
- **Material prices** reflect current Danish market

### 4. Data Interconnections
- **AI results** only for processed documents
- **Budgets** align with project values
- **Transactions** follow invoice/payment patterns

## Usage Guidelines

### 1. Development
```bash
# Full Phase 2 seeding
npm run seed:phase2

# Individual components
npm run seed:leads-projects
npm run seed:documents-ai
npm run seed:pricebook-financial

# Data validation
npm run validate:seed-data
```

### 2. Testing Scenarios
- **CRM workflows** with lead progression
- **Project management** with multiple statuses
- **Document processing** with AI analysis
- **Financial reporting** with Danish VAT
- **Quote generation** with realistic prices

### 3. Demo Data
- **Sales presentations** with real Danish context
- **Feature demonstrations** with comprehensive data
- **User training** with familiar Danish scenarios

## Maintenance & Updates

### 1. Price Updates
- Material prices should be updated quarterly
- Labor rates adjusted for inflation
- Volume discounts reviewed annually

### 2. Data Refresh
- Run validation scripts monthly
- Regenerate test data as needed
- Update Danish address database

### 3. Schema Evolution
- New entity relationships documented here
- Migration scripts preserve existing data
- Validation rules updated accordingly

---

*This documentation is automatically updated when schema changes occur.*
*Last updated: $(date)*