// Estimation System Types
export interface EstimationTemplate {
  id: string;
  name: string;
  description?: string;
  category: string;
  subCategory?: string;
  isDefault: boolean;
  isActive: boolean;
  metadata?: any;
  createdAt: string;
  updatedAt: string;
  createdById?: string;
  components?: EstimationTemplateComponent[];
  _count?: {
    components: number;
    floorCodes: number;
  };
}

export interface EstimationTemplateComponent {
  id: string;
  name: string;
  category: string;
  displayOrder: number;
  isRequired: boolean;
  defaultQuantity?: number;
  quantityFormula?: string;
  unitOfMeasure: string;
  notes?: string;
  metadata?: any;
  createdAt: string;
  updatedAt: string;
  templateId: string;
  template?: EstimationTemplate;
  variants?: EstimationComponentVariant[];
  _count?: {
    variants: number;
  };
}

export interface EstimationComponentVariant {
  id: string;
  name: string;
  sku?: string;
  description?: string;
  unitPrice: number;
  isDefault: boolean;
  isActive: boolean;
  supplier?: string;
  leadTime?: number;
  notes?: string;
  metadata?: any;
  createdAt: string;
  updatedAt: string;
  componentId: string;
  pricebookItemId?: string;
  component?: EstimationTemplateComponent;
  pricebookItem?: PricebookItem;
}

export interface FloorCode {
  id: string;
  code: string;
  name: string;
  description?: string;
  area?: number;
  roomType?: string;
  status: FloorCodeStatus;
  priority: FloorCodePriority;
  notes?: string;
  metadata?: any;
  createdAt: string;
  updatedAt: string;
  lastCalculatedAt?: string;
  projectId: string;
  templateId?: string;
  project?: Project;
  template?: EstimationTemplate;
  components?: FloorCodeComponent[];
  calculations?: FloorCodeCalculation[];
  _count?: {
    components: number;
    calculations: number;
  };
}

export interface FloorCodeComponent {
  id: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  discount: number;
  notes?: string;
  isCustom: boolean;
  customName?: string;
  customUnit?: string;
  metadata?: any;
  createdAt: string;
  updatedAt: string;
  floorCodeId: string;
  componentId?: string;
  variantId?: string;
  floorCode?: FloorCode;
  component?: EstimationTemplateComponent;
  variant?: EstimationComponentVariant;
}

export interface FloorCodeCalculation {
  id: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  laborCost?: number;
  materialCost?: number;
  equipmentCost?: number;
  overheadCost?: number;
  profitMargin?: number;
  calculatedAt: string;
  isLatest: boolean;
  notes?: string;
  metadata?: any;
  floorCodeId: string;
  floorCode?: FloorCode;
}

export enum FloorCodeStatus {
  DRAFT = 'DRAFT',
  IN_PROGRESS = 'IN_PROGRESS',
  REVIEW = 'REVIEW',
  APPROVED = 'APPROVED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED'
}

export enum FloorCodePriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT'
}

// Supporting types
export interface Project {
  id: string;
  name: string;
  description?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  projectType?: string;
  startDate?: string;
  endDate?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  userId: string;
  salesCaseId?: string;
}

export interface PricebookItem {
  id: string;
  sku: string;
  name: string;
  description?: string;
  category: string;
  unitOfMeasure: string;
  basePrice: number;
  isActive: boolean;
  metadata?: any;
  createdAt: string;
  updatedAt: string;
}

// UI State Types
export interface EstimationViewState {
  selectedProject?: Project;
  selectedFloorCode?: FloorCode;
  activeTemplate?: EstimationTemplate;
  viewMode: 'overview' | 'detail';
  isLoading: boolean;
  error?: string;
}

export interface TemplateCategory {
  category: string;
  count: number;
  subCategories?: {
    subCategory: string;
    count: number;
  }[];
}

// Form types
export interface CreateFloorCodeData {
  code: string;
  name: string;
  description?: string;
  area?: number;
  roomType?: string;
  priority?: FloorCodePriority;
  notes?: string;
  projectId: string;
  templateId?: string;
  metadata?: any;
}

export interface UpdateFloorCodeData {
  code?: string;
  name?: string;
  description?: string;
  area?: number;
  roomType?: string;
  status?: FloorCodeStatus;
  priority?: FloorCodePriority;
  notes?: string;
  templateId?: string;
  metadata?: any;
}

export interface FloorCodeComponentData {
  quantity: number;
  unitPrice: number;
  discount?: number;
  notes?: string;
  isCustom?: boolean;
  customName?: string;
  customUnit?: string;
  componentId?: string;
  variantId?: string;
  metadata?: any;
}

// API Response types
export interface FloorCodesResponse {
  floorCodes: FloorCode[];
}

export interface EstimationTemplatesResponse {
  templates: EstimationTemplate[];
}

export interface TemplateCategoriesResponse {
  categories: TemplateCategory[];
}

// Danish UI Labels
export const DanishLabels = {
  // Status labels
  status: {
    DRAFT: 'Kladde',
    IN_PROGRESS: 'I gang',
    REVIEW: 'Til gennemgang',
    APPROVED: 'Godkendt',
    COMPLETED: 'Afsluttet',
    CANCELLED: 'Annulleret'
  },
  
  // Priority labels
  priority: {
    LOW: 'Lav',
    MEDIUM: 'Mellem',
    HIGH: 'Høj',
    URGENT: 'Akut'
  },
  
  // Common terms
  terms: {
    floorCode: 'Gulvkode',
    floorCodes: 'Gulvkoder',
    template: 'Skabelon',
    templates: 'Skabeloner',
    component: 'Komponent',
    components: 'Komponenter',
    variant: 'Variant',
    variants: 'Varianter',
    quantity: 'Antal',
    unitPrice: 'Enhedspris',
    totalPrice: 'Total pris',
    discount: 'Rabat',
    subtotal: 'Subtotal',
    vat: 'Moms',
    total: 'Total',
    area: 'Areal',
    roomType: 'Rumtype',
    notes: 'Noter',
    calculation: 'Beregning',
    overview: 'Overblik',
    details: 'Detaljer',
    create: 'Opret',
    edit: 'Rediger',
    delete: 'Slet',
    save: 'Gem',
    cancel: 'Annuller',
    search: 'Søg',
    filter: 'Filter',
    export: 'Eksporter',
    import: 'Importer'
  }
} as const;