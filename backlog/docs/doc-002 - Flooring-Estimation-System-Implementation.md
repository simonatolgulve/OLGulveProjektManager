---
id: doc-002
title: Flooring Estimation System Implementation
type: other
created_date: '2025-08-25 01:11'
---

# Flooring Estimation System Implementation

## Overview

The OLGulve Manager flooring estimation system is a sophisticated, project-level estimation platform designed to replace traditional Excel-based workflows used by Danish flooring contractors. The system manages standardized floor build-ups (floor codes) applied across entire projects, with three-tier pricing hierarchies and AI-integrated room measurement data.

## Core Concepts

### Project-Level Floor Codes
Unlike room-by-room estimation, the system operates at the project level:

- **Floor Codes**: Represent standardized build-up configurations used across multiple locations within a project
- **Project Application**: Each floor code applies to an entire project area, not individual rooms  
- **Aggregated Data**: AI provides total square meters, average room size, and room count per floor code
- **Efficiency Calculations**: Labor rates vary based on average room size (smaller rooms = more edges = lower m²/hour)

### Three-Tier Pricing Structure

**1. Materials Pricing**
- **Pricebook Defaults**: Master pricing for all materials and components
- **Project Overrides**: Negotiated prices specific to individual projects  
- **Floor Code Overrides**: Specific pricing for individual floor codes within a project
- **Calculation**: Total m² × material coverage rate × unit price

**2. Labor Pricing**
- **Master Templates**: Base labor rates (m²/hour) by template type
- **Project Defaults**: Site-specific adjustments to master rates
- **Floor Code Specific**: Individual floor code labor rate overrides
- **Efficiency Factors**: Rates adjusted based on average room size and complexity

**3. DB Margin Calculations**
- **Percentage-Based**: Configurable margin percentages
- **Amount-Based**: Fixed amount margins  
- **Color-Coded Status**: Visual indicators for margin levels
- **Excel Formula Compatibility**: Exact matching of traditional Excel calculations

## System Architecture

### Database Schema

**Floor Codes Table**
```sql
FloorCode {
  id: String (Primary Key)
  projectId: String (Foreign Key)
  arkNumber: String (Project Reference)
  floorType: String (Floor Code Category)
  location: String (Project Location)
  totalAreaM2: Decimal (Total Square Meters)
  averageRoomSizeM2: Decimal (AI Calculated)
  roomCount: Integer (AI Calculated)
  template: FloorCodeTemplate (Relation)
  layers: FloorCodeLayer[] (Components)
  additionalItems: AdditionalItem[] (Non-layer items)
  overrides: PricingOverride[] (Custom pricing)
}
```

**Estimation Templates**
```sql
EstimationTemplate {
  id: String (Primary Key)
  name: String (Template Name)
  category: String (Opretning, Isolering, etc.)
  components: TemplateComponent[] (Default stack)
  laborRates: LaborRate[] (m²/hour rates)
  isActive: Boolean
}
```

**Pricebook Management**
```sql
PricebookItem {
  id: String (Primary Key)
  category: String (Component category)
  name: String (Product name)
  unit: String (m², m, stk, etc.)
  unitPrice: Decimal (Price per unit)
  coverageRate: Decimal (Coverage per m²)
  laborHours: Decimal (Hours per unit)
  supplier: String
  isActive: Boolean
}
```

### AI Integration Flow

**1. Document Processing**
- PDF floor plans processed through AI services
- Room boundaries detected using YOLO + SAM models
- Area measurements calculated with confidence scoring
- Room groupings identified and categorized

**2. Data Aggregation**
```typescript
interface AIFloorData {
  floorCodeType: string;
  rooms: {
    totalAreaM2: number;
    averageAreaM2: number;
    roomCount: number;
    confidenceScore: number;
  };
  measurements: RoomMeasurement[];
}
```

**3. Estimation Integration**
- AI data mapped to project floor codes
- Total areas feed material calculations
- Average room sizes determine labor efficiency
- Room count influences complexity factors

### Real-Time Calculation Engine

**Material Calculations**
```typescript
const calculateMaterialCost = (
  totalAreaM2: number,
  unitPrice: number,
  coverageRate: number
) => {
  const quantity = totalAreaM2 * coverageRate;
  return quantity * unitPrice;
};
```

**Labor Calculations**
```typescript
const calculateLaborCost = (
  totalAreaM2: number,
  baseM2PerHour: number,
  averageRoomSize: number,
  hourlyRate: number
) => {
  const efficiencyFactor = calculateEfficiencyFactor(averageRoomSize);
  const adjustedM2PerHour = baseM2PerHour * efficiencyFactor;
  const totalHours = totalAreaM2 / adjustedM2PerHour;
  return totalHours * hourlyRate;
};
```

**DB Margin Application**
```typescript
const calculateDBMargin = (
  materialCost: number,
  laborCost: number,
  marginPercentage: number
) => {
  const baseCost = materialCost + laborCost;
  const marginAmount = baseCost * (marginPercentage / 100);
  return {
    baseCost,
    marginAmount,
    totalPrice: baseCost + marginAmount,
    pricePerM2: (baseCost + marginAmount) / totalAreaM2
  };
};
```

## Component Management System

### Layer-Based Building
Each floor code consists of ordered layers:

**Standard Components**
- **Flydesmørtel**: Self-leveling compound with thickness options
- **Støjreduktion**: Sound reduction materials  
- **Lydmåtte**: Sound insulation layers
- **Isolering**: Thermal insulation options
- **Kantbånd**: Edge banding materials
- **Primer**: Surface preparation primers
- **Renhøvling**: Cleaning and preparation
- **Nivelering**: Leveling compounds
- **Varmegulv**: Underfloor heating systems

**Additional Items**
- **Pumpetillæg**: Pump surcharges for material transport
- **Special Charges**: Project-specific additional costs
- **Equipment Rental**: Tool and equipment charges
- **Site Access**: Special access or preparation fees

### Component Selection Interface

**Dropdown Architecture**
```typescript
interface ComponentDropdown {
  category: string;
  products: PricebookItem[];
  selectedProduct: PricebookItem;
  thickness?: number;
  customPrice?: number;
  laborOverride?: number;
}
```

**Quick Product Switching**
- Dropdown menus for each layer component
- Instant product variant switching
- Real-time price updates on selection
- Maintains layer order and dependencies

### Template System

**Template Categories**
- **Opretning**: Base leveling templates
- **Isolering**: Insulation templates  
- **Lyddug**: Sound insulation templates
- **Varmegulv**: Heated floor templates
- **Epoxy**: Industrial coating templates

**Template Customization**
- Templates provide starting configurations
- Full customization per floor code
- Component addition/removal
- Layer reordering with drag-drop
- Save custom configurations as new templates

## Pricing Hierarchy Implementation

### 1. Pricebook (Master Pricing)
- Default prices for all materials and labor
- Supplier-specific pricing tiers
- Volume discount structures
- Regular price updates and maintenance

### 2. Project-Level Overrides
- Negotiated prices for specific projects
- Site condition adjustments
- Client-specific discount agreements  
- Labor rate modifications for location/complexity

### 3. Floor Code-Specific Overrides
- Individual floor code pricing adjustments
- Component-specific negotiated prices
- Complexity-based labor modifications
- Special material requirements

### Override Cascade Logic
```typescript
const getEffectivePrice = (
  item: PricebookItem,
  projectOverride?: PriceOverride,
  floorCodeOverride?: PriceOverride
) => {
  return floorCodeOverride?.price || 
         projectOverride?.price || 
         item.unitPrice;
};
```

## Performance Optimization

### Real-Time Updates
- WebSocket connections for live calculation updates
- Optimistic UI updates with rollback capability
- Debounced calculation triggers (300ms delay)
- Background recalculation for dependent floor codes

### Caching Strategy
- **Template Cache**: 24-hour TTL for estimation templates
- **Pricebook Cache**: 12-hour TTL with smart invalidation
- **Project Cache**: 5-minute TTL for active projects
- **Calculation Cache**: 2-minute TTL for complex calculations

### Database Performance
- Indexed queries on projectId + floorType
- Optimized joins for component lookups  
- Pagination for large project floor code lists
- Background aggregation for reporting queries

## Excel Formula Compatibility

The system maintains exact compatibility with existing Excel formulas:

**Quantity Calculations**
```
Material Quantity = Area (m²) × Coverage Rate
Labor Hours = Area (m²) ÷ (m²/hour × Efficiency Factor)
```

**Pricing Calculations**  
```
Material Cost = Quantity × Unit Price
Labor Cost = Hours × Hourly Rate  
Subtotal = Material Cost + Labor Cost
DB Amount = Subtotal × (DB% ÷ 100)
Total Price = Subtotal + DB Amount
Price per m² = Total Price ÷ Area
```

**Rounding Rules**
- Quantities rounded to 2 decimal places
- Costs rounded to 2 decimal places (Danish kroner)
- Percentages calculated to 4 decimal places internally
- Display rounded to 1 decimal place for percentages

## Integration Points

### AI Services Integration
```typescript
// Endpoint: POST /api/ai-floor-estimation
interface AIEstimationRequest {
  projectId: string;
  documentId: string;
  aiResults: AIFloorData[];
}
```

### WebSocket Real-Time Updates
```typescript
// Real-time calculation updates
socket.emit('floorCodeUpdate', {
  projectId,
  floorCodeId,
  calculations: {
    materialCost,
    laborCost, 
    totalPrice,
    pricePerM2
  }
});
```

### Export Capabilities
- **PDF Generation**: Professional estimate reports
- **Excel Export**: Compatible with existing workflows
- **CSV Export**: For accounting system integration  
- **Print Formatting**: Optimized for physical document requirements

## Quality Assurance

### Data Validation
- Area measurements validated against AI confidence scores
- Price calculations verified against Excel reference formulas
- Component compatibility checking (e.g., primer requirements)
- Cross-floor code consistency validation

### Audit Trail
- All price changes logged with timestamps
- Historical pricing maintained for analysis
- User attribution for all modifications
- Version control for template changes

### Error Handling
- Graceful degradation when AI data unavailable
- Manual override capabilities for all calculations
- Validation warnings for unusual values
- Automatic backup of calculation states

This implementation provides a comprehensive, professional-grade estimation system that maintains compatibility with traditional Excel workflows while adding modern web-based capabilities, AI integration, and real-time collaboration features.
