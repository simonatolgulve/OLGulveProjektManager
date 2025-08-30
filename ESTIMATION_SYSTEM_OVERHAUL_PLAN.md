# Estimation System Overhaul - Comprehensive Implementation Plan

## Executive Summary

This document outlines a detailed implementation plan for overhauling the OLGulve estimation system to create a professional, template-driven interface that matches Danish market requirements. The system will handle 50+ floor codes with dynamic component loading, real-time calculations, and professional Danish spreadsheet styling.

## Current System Analysis

### Existing Assets to Reuse

1. **Database Schema** (✅ Good foundation)
   - EstimationTemplate, EstimationTemplateComponent, EstimationComponentVariant models
   - FloorCode, FloorCodeComponent, FloorCodeCalculation models
   - Integration with Project, Room, and PricebookItem models

2. **API Infrastructure** (✅ Partially reusable)
   - `/api/estimation-templates` - Complete CRUD operations
   - Template duplication and category management
   - Component and variant management endpoints

3. **Frontend Components** (⚠️ Needs major overhaul)
   - Basic EstimationInterfaceNew component structure
   - ProjectSelector for project context
   - FloorCodeOverview and FloorCodeDetail shells

### Key Gaps to Address

1. **UI/UX**
   - No Danish spreadsheet-style interface
   - Missing color-coded sections
   - No template switching UI
   - Limited mobile responsiveness

2. **Functionality**
   - No real-time calculation engine
   - Missing bulk operations
   - No PDF export matching spreadsheet format
   - Limited search and filtering

3. **Performance**
   - No optimization for 50+ floor codes
   - Missing caching layer
   - No virtualization for large lists

## Implementation Phases

### Phase 1: Foundation & Data Layer (Week 1-2)

#### 1.1 Enhanced Data Model
```typescript
// New interfaces for estimation system
interface EstimationContext {
  project: Project
  templates: EstimationTemplate[]
  floorCodes: FloorCode[]
  calculations: CalculationCache
  settings: EstimationSettings
}

interface EstimationSettings {
  vatRate: number // Danish VAT 25%
  defaultWasteFactor: number
  currencyFormat: 'DKK' | 'EUR'
  decimalPlaces: number
  roundingStrategy: 'up' | 'down' | 'nearest'
}

interface CalculationCache {
  [floorCodeId: string]: {
    subtotal: number
    vat: number
    total: number
    lastCalculated: Date
    components: ComponentCalculation[]
  }
}
```

#### 1.2 API Enhancements
```typescript
// New endpoints needed
POST   /api/floor-codes/bulk          // Bulk create/update
GET    /api/floor-codes/export         // Export to Excel/PDF
POST   /api/floor-codes/import         // Import from Excel
GET    /api/floor-codes/calculations   // Get all calculations
POST   /api/templates/apply            // Apply template to floor codes
GET    /api/estimation/summary         // Project-wide summary
```

#### 1.3 Database Optimizations
```sql
-- Add indexes for performance
CREATE INDEX idx_floor_codes_project_status ON floor_codes(project_id, status);
CREATE INDEX idx_floor_code_components_floor_code ON floor_code_components(floor_code_id);
CREATE INDEX idx_template_components_order ON estimation_template_components(template_id, display_order);

-- Add materialized view for calculations
CREATE MATERIALIZED VIEW mv_floor_code_totals AS
SELECT 
  fc.id,
  fc.project_id,
  SUM(fcc.total_price) as component_total,
  COUNT(fcc.id) as component_count
FROM floor_codes fc
LEFT JOIN floor_code_components fcc ON fc.id = fcc.floor_code_id
GROUP BY fc.id, fc.project_id;
```

### Phase 2: Template System Core (Week 2-3)

#### 2.1 Template Categories (Danish Market)
```typescript
const DANISH_TEMPLATE_CATEGORIES = {
  ISOLERING: {
    name: 'Isolering',
    icon: 'bi-thermometer',
    color: '#FFE5B4',
    subCategories: ['Betonunderlag', 'Træunderlag', 'Klinker']
  },
  LYDGULV: {
    name: 'Lydgulv',
    icon: 'bi-volume-down',
    color: '#E6F3FF',
    subCategories: ['Standard', 'Forstærket', 'Special']
  },
  FUGT: {
    name: 'Fugt',
    icon: 'bi-droplet',
    color: '#E5F5E5',
    subCategories: ['Vådfelt', 'Fugtisolering', 'Dræn']
  },
  VARME: {
    name: 'Varme',
    icon: 'bi-fire',
    color: '#FFE5E5',
    subCategories: ['Gulvvarme', 'Radiator', 'Varmepumpe']
  }
}
```

#### 2.2 Component Categories
```typescript
const COMPONENT_CATEGORIES = {
  FLYDDEMATERIEL: {
    name: 'Flyddemateriel',
    displayOrder: 1,
    color: '#F0F8FF',
    components: [
      'Anhydrit støbemasse',
      'Cement støbemasse',
      'Fiber armering',
      'Primer'
    ]
  },
  LACA: {
    name: 'Laca',
    displayOrder: 2,
    color: '#FFF8DC',
    components: [
      'Laca gulvlak',
      'Laca grundbehandling',
      'Laca mellembehandling'
    ]
  },
  ISOLERING_MAT: {
    name: 'Isoleringsmaterialer',
    displayOrder: 3,
    color: '#F5F5DC',
    components: [
      'EPS isolering',
      'XPS isolering',
      'Mineraluld',
      'PIR plader'
    ]
  },
  TILBEHOR: {
    name: 'Tilbehør',
    displayOrder: 4,
    color: '#FAFAFA',
    components: [
      'Kantbånd',
      'Fugebånd',
      'Skruer',
      'Lim'
    ]
  }
}
```

#### 2.3 Template Manager Component
```tsx
// apps/web/components/estimation/TemplateManager.tsx
export function TemplateManager({
  onTemplateSelect,
  onTemplateCreate,
  currentTemplate
}: TemplateManagerProps) {
  return (
    <div className="template-manager">
      <TemplateSelector />
      <TemplateEditor />
      <TemplatePreview />
      <TemplateDuplicator />
    </div>
  )
}
```

### Phase 3: Real-time Calculation Engine (Week 3-4)

#### 3.1 Calculation Service
```typescript
// apps/api/src/services/calculation-engine.ts
export class CalculationEngine {
  private cache: Map<string, CalculationResult>
  
  calculateFloorCode(floorCode: FloorCode): CalculationResult {
    // 1. Calculate component totals
    const componentTotals = this.calculateComponents(floorCode.components)
    
    // 2. Apply discounts
    const discountedTotal = this.applyDiscounts(componentTotals, floorCode.discount)
    
    // 3. Calculate labor costs
    const laborCost = this.calculateLabor(floorCode.area, floorCode.components)
    
    // 4. Add overhead and profit
    const subtotal = discountedTotal + laborCost
    const overhead = subtotal * 0.15 // 15% overhead
    const profit = (subtotal + overhead) * 0.20 // 20% profit margin
    
    // 5. Calculate VAT (Danish 25%)
    const totalBeforeVat = subtotal + overhead + profit
    const vat = totalBeforeVat * 0.25
    
    return {
      componentTotal: componentTotals,
      laborCost,
      overhead,
      profit,
      subtotal: totalBeforeVat,
      vat,
      total: totalBeforeVat + vat,
      breakdown: this.generateBreakdown(floorCode)
    }
  }
  
  calculateProject(projectId: string): ProjectCalculation {
    // Aggregate all floor codes
    // Apply project-level discounts
    // Generate summary
  }
}
```

#### 3.2 WebSocket Real-time Updates
```typescript
// apps/api/src/services/estimation-websocket.ts
export class EstimationWebSocketService {
  handleCalculationUpdate(floorCodeId: string) {
    // 1. Recalculate affected floor code
    const result = this.calculationEngine.calculateFloorCode(floorCodeId)
    
    // 2. Broadcast to all connected clients
    this.broadcast({
      type: 'CALCULATION_UPDATE',
      floorCodeId,
      result
    })
    
    // 3. Update cache
    this.updateCache(floorCodeId, result)
  }
}
```

#### 3.3 Frontend Integration
```tsx
// apps/web/hooks/useRealtimeCalculations.ts
export function useRealtimeCalculations(projectId: string) {
  const [calculations, setCalculations] = useState<CalculationCache>({})
  
  useEffect(() => {
    const ws = new WebSocket(`ws://localhost:3001/estimation/${projectId}`)
    
    ws.onmessage = (event) => {
      const update = JSON.parse(event.data)
      if (update.type === 'CALCULATION_UPDATE') {
        setCalculations(prev => ({
          ...prev,
          [update.floorCodeId]: update.result
        }))
      }
    }
    
    return () => ws.close()
  }, [projectId])
  
  return calculations
}
```

### Phase 4: Professional Danish UI (Week 4-5)

#### 4.1 Danish Spreadsheet Styling
```scss
// apps/web/styles/estimation-danish.scss
.estimation-danish {
  // Color scheme matching Danish spreadsheets
  --color-header: #2C5282;
  --color-subheader: #4A90E2;
  --color-row-odd: #F7FAFC;
  --color-row-even: #FFFFFF;
  --color-total: #E6FFFA;
  --color-vat: #FFF5F5;
  --color-grand-total: #C6F6D5;
  
  .floor-code-table {
    border: 2px solid var(--color-header);
    
    thead {
      background: linear-gradient(180deg, #3B6FA3 0%, #2C5282 100%);
      color: white;
      
      th {
        padding: 12px;
        font-weight: 600;
        border-right: 1px solid rgba(255,255,255,0.2);
      }
    }
    
    .component-category {
      background: var(--color-subheader);
      color: white;
      font-weight: 500;
    }
    
    .component-row {
      &:nth-child(odd) {
        background: var(--color-row-odd);
      }
      
      &:hover {
        background: #EBF8FF;
      }
    }
    
    .totals-section {
      border-top: 3px double var(--color-header);
      
      .subtotal-row {
        background: var(--color-total);
      }
      
      .vat-row {
        background: var(--color-vat);
      }
      
      .grand-total-row {
        background: var(--color-grand-total);
        font-weight: bold;
        font-size: 1.1em;
      }
    }
  }
}
```

#### 4.2 Floor Code Overview Component
```tsx
// apps/web/components/estimation/FloorCodeOverviewPro.tsx
export function FloorCodeOverviewPro({ project }: Props) {
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'kanban'>('grid')
  const [filterStatus, setFilterStatus] = useState<FloorCodeStatus | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  
  return (
    <div className="floor-code-overview-pro">
      {/* Toolbar */}
      <div className="toolbar mb-4">
        <div className="row">
          <div className="col-md-3">
            <SearchInput 
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Søg gulvkoder..."
            />
          </div>
          <div className="col-md-2">
            <StatusFilter 
              value={filterStatus}
              onChange={setFilterStatus}
            />
          </div>
          <div className="col-md-2">
            <ViewModeToggle 
              value={viewMode}
              onChange={setViewMode}
            />
          </div>
          <div className="col-md-5 text-end">
            <BulkActions />
          </div>
        </div>
      </div>
      
      {/* Summary Cards */}
      <div className="summary-cards mb-4">
        <div className="row">
          <div className="col-md-3">
            <SummaryCard 
              title="Total gulvkoder"
              value={floorCodes.length}
              icon="bi-grid-3x3"
              color="primary"
            />
          </div>
          <div className="col-md-3">
            <SummaryCard 
              title="Samlet beløb"
              value={formatCurrency(totalAmount)}
              icon="bi-currency-exchange"
              color="success"
            />
          </div>
          <div className="col-md-3">
            <SummaryCard 
              title="Gennemsnit pr. m²"
              value={formatCurrency(avgPerSquareMeter)}
              icon="bi-calculator"
              color="info"
            />
          </div>
          <div className="col-md-3">
            <SummaryCard 
              title="Færdiggørelse"
              value={`${completionRate}%`}
              icon="bi-check-circle"
              color="warning"
            />
          </div>
        </div>
      </div>
      
      {/* Floor Code List with Virtualization */}
      <VirtualizedFloorCodeList 
        floorCodes={filteredFloorCodes}
        viewMode={viewMode}
        onSelect={handleSelect}
      />
    </div>
  )
}
```

#### 4.3 Component Selection with Variants
```tsx
// apps/web/components/estimation/ComponentVariantSelector.tsx
export function ComponentVariantSelector({ 
  component,
  selectedVariant,
  onVariantChange 
}: Props) {
  return (
    <div className="component-variant-selector">
      <div className="row align-items-center">
        <div className="col-md-3">
          <span className="component-name">{component.name}</span>
        </div>
        <div className="col-md-4">
          <Select
            value={selectedVariant}
            onChange={onVariantChange}
            options={component.variants}
            formatOptionLabel={(variant) => (
              <div className="variant-option">
                <span className="variant-name">{variant.name}</span>
                <span className="variant-price">{formatCurrency(variant.unitPrice)}</span>
                {variant.supplier && (
                  <span className="variant-supplier">{variant.supplier}</span>
                )}
              </div>
            )}
          />
        </div>
        <div className="col-md-2">
          <QuantityInput 
            value={component.quantity}
            unit={component.unitOfMeasure}
            formula={component.quantityFormula}
          />
        </div>
        <div className="col-md-2 text-end">
          <span className="component-total">
            {formatCurrency(component.totalPrice)}
          </span>
        </div>
        <div className="col-md-1">
          <ComponentActions component={component} />
        </div>
      </div>
    </div>
  )
}
```

### Phase 5: Advanced Features (Week 5-6)

#### 5.1 Bulk Operations
```typescript
// apps/api/src/services/bulk-operations.ts
export class BulkOperationsService {
  async bulkCreateFloorCodes(
    projectId: string,
    template: EstimationTemplate,
    rooms: Room[]
  ): Promise<FloorCode[]> {
    const floorCodes = []
    
    for (const room of rooms) {
      const code = await this.createFloorCodeFromRoom(room, template)
      floorCodes.push(code)
    }
    
    // Batch insert for performance
    return await prisma.floorCode.createMany({
      data: floorCodes,
      skipDuplicates: true
    })
  }
  
  async bulkUpdatePrices(
    floorCodeIds: string[],
    priceAdjustment: number // percentage
  ) {
    return await prisma.$transaction(
      floorCodeIds.map(id => 
        prisma.floorCodeComponent.updateMany({
          where: { floorCodeId: id },
          data: {
            unitPrice: {
              multiply: 1 + (priceAdjustment / 100)
            }
          }
        })
      )
    )
  }
}
```

#### 5.2 PDF Export Service
```typescript
// apps/api/src/services/pdf-export.ts
import PDFDocument from 'pdfkit'

export class EstimationPDFExporter {
  async generatePDF(project: Project, floorCodes: FloorCode[]): Promise<Buffer> {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 50, bottom: 50, left: 50, right: 50 }
    })
    
    // Danish header
    this.addHeader(doc, project)
    
    // Summary section
    this.addSummarySection(doc, floorCodes)
    
    // Detailed floor codes with Danish formatting
    for (const floorCode of floorCodes) {
      this.addFloorCodeSection(doc, floorCode)
    }
    
    // Totals with VAT
    this.addTotalsSection(doc, floorCodes)
    
    return doc
  }
  
  private addDanishStyling(doc: PDFDocument) {
    // Match Danish spreadsheet colors and formatting
    doc.font('Helvetica')
    doc.fillColor('#2C5282')
    // Add borders, shading, etc.
  }
}
```

#### 5.3 Import/Export Integration
```typescript
// apps/api/src/services/import-export.ts
export class ImportExportService {
  async importFromExcel(file: Buffer): Promise<ImportResult> {
    const workbook = XLSX.read(file)
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    
    // Parse Danish Excel format
    const data = this.parseDanishFormat(sheet)
    
    // Validate and map to database schema
    const validated = await this.validateImportData(data)
    
    // Import to database
    return await this.importToDatabase(validated)
  }
  
  async exportToExcel(projectId: string): Promise<Buffer> {
    const data = await this.fetchProjectData(projectId)
    
    // Create workbook with Danish formatting
    const workbook = XLSX.utils.book_new()
    const worksheet = this.createDanishWorksheet(data)
    
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Prisberegning')
    
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
  }
}
```

### Phase 6: Performance Optimization (Week 6-7)

#### 6.1 Virtual Scrolling for Large Lists
```tsx
// apps/web/components/estimation/VirtualizedFloorCodeList.tsx
import { FixedSizeList } from 'react-window'

export function VirtualizedFloorCodeList({ floorCodes }: Props) {
  const Row = ({ index, style }) => (
    <div style={style}>
      <FloorCodeRow floorCode={floorCodes[index]} />
    </div>
  )
  
  return (
    <FixedSizeList
      height={600}
      itemCount={floorCodes.length}
      itemSize={80}
      width="100%"
    >
      {Row}
    </FixedSizeList>
  )
}
```

#### 6.2 Caching Strategy
```typescript
// apps/api/src/services/estimation-cache.ts
export class EstimationCacheService {
  private redis: Redis
  
  async getCachedCalculation(floorCodeId: string): Promise<Calculation | null> {
    const cached = await this.redis.get(`calc:${floorCodeId}`)
    return cached ? JSON.parse(cached) : null
  }
  
  async setCachedCalculation(
    floorCodeId: string, 
    calculation: Calculation
  ): Promise<void> {
    await this.redis.setex(
      `calc:${floorCodeId}`,
      300, // 5 minute TTL
      JSON.stringify(calculation)
    )
  }
  
  async invalidateProjectCache(projectId: string): Promise<void> {
    const keys = await this.redis.keys(`calc:${projectId}:*`)
    if (keys.length > 0) {
      await this.redis.del(...keys)
    }
  }
}
```

#### 6.3 Database Query Optimization
```typescript
// apps/api/src/repositories/floor-code-repository.ts
export class FloorCodeRepository {
  async getOptimizedFloorCodes(projectId: string) {
    // Use single query with all relations
    return await prisma.floorCode.findMany({
      where: { projectId },
      include: {
        template: {
          include: {
            components: {
              include: {
                variants: true
              }
            }
          }
        },
        components: {
          include: {
            variant: true,
            component: true
          }
        },
        calculations: {
          where: { isLatest: true },
          take: 1
        }
      },
      orderBy: { code: 'asc' }
    })
  }
}
```

### Phase 7: Mobile Optimization (Week 7-8)

#### 7.1 Responsive Design
```scss
// apps/web/styles/estimation-mobile.scss
@media (max-width: 768px) {
  .floor-code-detail {
    .component-row {
      flex-direction: column;
      
      .variant-selector {
        width: 100%;
        margin-bottom: 1rem;
      }
      
      .quantity-input {
        width: 100%;
        margin-bottom: 1rem;
      }
    }
  }
  
  .floor-code-overview {
    .summary-cards {
      .col-md-3 {
        width: 50%;
        margin-bottom: 1rem;
      }
    }
  }
}

// Tablet optimizations
@media (min-width: 768px) and (max-width: 1024px) {
  .estimation-interface {
    .sidebar {
      width: 250px;
    }
    
    .main-content {
      margin-left: 250px;
    }
  }
}
```

#### 7.2 Touch-Optimized Components
```tsx
// apps/web/components/estimation/TouchOptimizedInput.tsx
export function TouchOptimizedInput({ 
  value, 
  onChange,
  type = 'number' 
}: Props) {
  return (
    <div className="touch-input">
      <button 
        className="btn-decrement"
        onTouchStart={() => handleDecrement()}
      >
        <i className="bi bi-dash-circle"></i>
      </button>
      <input
        type={type}
        value={value}
        onChange={onChange}
        inputMode="numeric"
        pattern="[0-9]*"
        className="form-control text-center"
      />
      <button 
        className="btn-increment"
        onTouchStart={() => handleIncrement()}
      >
        <i className="bi bi-plus-circle"></i>
      </button>
    </div>
  )
}
```

### Phase 8: Testing & Deployment (Week 8)

#### 8.1 Testing Strategy
```typescript
// apps/web/__tests__/estimation/calculation.test.ts
describe('Estimation Calculations', () => {
  it('should calculate Danish VAT correctly', () => {
    const subtotal = 10000
    const vat = calculateVAT(subtotal)
    expect(vat).toBe(2500) // 25% VAT
  })
  
  it('should handle 50+ floor codes efficiently', async () => {
    const start = performance.now()
    const result = await calculateProject(largeProject)
    const duration = performance.now() - start
    
    expect(duration).toBeLessThan(1000) // Under 1 second
    expect(result.floorCodes).toHaveLength(50)
  })
})
```

#### 8.2 Performance Testing
```typescript
// apps/api/__tests__/performance/estimation.perf.test.ts
describe('Estimation Performance', () => {
  it('should handle concurrent calculations', async () => {
    const promises = Array(100).fill(null).map((_, i) => 
      calculateFloorCode(`floor-code-${i}`)
    )
    
    const start = Date.now()
    await Promise.all(promises)
    const duration = Date.now() - start
    
    expect(duration).toBeLessThan(5000) // Under 5 seconds for 100 calculations
  })
})
```

## Technical Architecture

### System Architecture
```
┌─────────────────────────────────────────────────────────┐
│                     Frontend (Next.js)                   │
├─────────────────────────────────────────────────────────┤
│  EstimationInterface │ TemplateManager │ CalculationView│
│  FloorCodeOverview   │ ComponentSelector│ ExportManager │
├─────────────────────────────────────────────────────────┤
│                  State Management (Zustand)              │
├─────────────────────────────────────────────────────────┤
│              WebSocket │ REST API │ Cache Layer         │
└─────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────┐
│                    Backend (Express)                     │
├─────────────────────────────────────────────────────────┤
│  CalculationEngine │ TemplateService │ BulkOperations  │
│  ImportExport      │ PDFGenerator    │ CacheService    │
├─────────────────────────────────────────────────────────┤
│                  Database (PostgreSQL)                   │
├─────────────────────────────────────────────────────────┤
│  Optimized Indexes │ Materialized Views │ Partitioning  │
└─────────────────────────────────────────────────────────┘
```

### Data Flow
```
User Input → Validation → Calculation → Cache → Database
     ↓                                      ↓
WebSocket Broadcast ← Real-time Update ← Trigger
```

## Implementation Checklist

### Week 1-2: Foundation
- [ ] Enhance database schema with indexes
- [ ] Create calculation service architecture
- [ ] Build API endpoints for bulk operations
- [ ] Set up Redis caching layer
- [ ] Create base TypeScript interfaces

### Week 2-3: Template System
- [ ] Build template manager UI
- [ ] Implement template switching logic
- [ ] Create component category system
- [ ] Add variant selection dropdowns
- [ ] Build template duplication feature

### Week 3-4: Calculation Engine
- [ ] Implement real-time calculation service
- [ ] Set up WebSocket infrastructure
- [ ] Create calculation caching strategy
- [ ] Build frontend calculation hooks
- [ ] Add calculation validation

### Week 4-5: Danish UI
- [ ] Apply Danish spreadsheet styling
- [ ] Create color-coded sections
- [ ] Build professional layouts
- [ ] Implement data tables with sorting
- [ ] Add summary cards and KPIs

### Week 5-6: Advanced Features
- [ ] Implement bulk operations
- [ ] Build PDF export with Danish format
- [ ] Create Excel import/export
- [ ] Add search and filtering
- [ ] Implement quick navigation

### Week 6-7: Performance
- [ ] Add virtual scrolling
- [ ] Implement lazy loading
- [ ] Optimize database queries
- [ ] Set up query caching
- [ ] Add request batching

### Week 7-8: Mobile & Testing
- [ ] Create responsive layouts
- [ ] Add touch-optimized inputs
- [ ] Write unit tests
- [ ] Perform integration testing
- [ ] Load testing with 50+ floor codes

## Risk Mitigation

### Performance Risks
- **Risk**: Slow calculations with 50+ floor codes
- **Mitigation**: Implement caching, use Web Workers for calculations, add pagination

### Data Integrity Risks
- **Risk**: Calculation errors affecting quotes
- **Mitigation**: Add validation layers, implement audit logging, create rollback mechanism

### User Experience Risks
- **Risk**: Complex UI overwhelming users
- **Mitigation**: Progressive disclosure, user onboarding, contextual help

## Success Metrics

### Performance KPIs
- Page load time < 2 seconds
- Calculation update < 500ms
- Support 100+ concurrent users
- Handle 50+ floor codes smoothly

### Business KPIs
- 50% reduction in estimation time
- 90% accuracy in calculations
- 30% increase in quote generation
- 95% user satisfaction score

## Migration Strategy

### Phase 1: Parallel Running
1. Deploy new system alongside existing
2. Allow users to opt-in to new interface
3. Gather feedback and iterate

### Phase 2: Gradual Migration
1. Migrate power users first
2. Provide training sessions
3. Monitor usage patterns

### Phase 3: Full Deployment
1. Migrate all users
2. Deprecate old system
3. Archive legacy data

## Conclusion

This comprehensive plan provides a roadmap for transforming the OLGulve estimation system into a professional, Danish-market-ready solution. The phased approach ensures system stability while delivering incremental value. Focus on performance optimization and Danish UI requirements will ensure market fit and user adoption.