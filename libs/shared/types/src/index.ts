// Shared TypeScript type definitions for OL Gulve Project Manager
// These types are used across the API and web applications
//
// IMPORTANT: Type/DTO Conversion Pattern
// ========================================
// DTOs (Data Transfer Objects) vs Entity Types:
// - DTOs use JavaScript number type for numeric values (sent by clients)
// - Entity types use string for Prisma Decimal fields (API responses)
// 
// Conversion Flow:
// 1. Client sends DTO with numbers (e.g., expectedRevenue: 1000.50)
// 2. API converts numbers to Prisma Decimal for database storage
// 3. API serializes Decimals as strings in responses (e.g., expectedRevenue: "1000.50")
// 
// This ensures precision for financial calculations while maintaining
// JavaScript compatibility for client applications.
//
// IMPORTANT: Date Serialization
// ========================================
// Date fields in TypeScript interfaces are typed as `Date` objects, but when
// transmitted over JSON (API responses/requests), they are serialized as ISO 8601 strings.
// 
// Serialization Flow:
// 1. Client sends dates as ISO strings (e.g., "2024-01-15T10:30:00Z")
// 2. API parses strings to Date objects for processing
// 3. Prisma stores as timestamp/datetime in database
// 4. API serializes Date objects back to ISO strings in responses
// 
// Frontend applications should:
// - Parse ISO strings to Date objects when receiving from API
// - Convert Date objects to ISO strings when sending to API
// - Use libraries like date-fns or native Date methods for conversion

// User and Authentication Types
export interface User {
  id: string;
  email: string;
  name?: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER'
}

export interface Role {
  id: string;
  name: string;
  description?: string;
  permissions: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UserRoleAssignment {
  id: string;
  userId: string;
  roleId: string;
  assignedAt: Date;
  assignedBy?: string;
}

// Project Types
export interface Project {
  id: string;
  name: string;
  description?: string;
  status: ProjectStatus;
  address?: string;
  city?: string;
  postalCode?: string;
  projectType?: string;
  startDate?: Date;
  endDate?: Date;
  userId: string;
  salesCaseId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export enum ProjectStatus {
  PLANNING = 'PLANNING',
  IN_PROGRESS = 'IN_PROGRESS',
  REVIEW = 'REVIEW',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED'
}

// Document Types
export interface Document {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  status: DocumentStatus;
  uploadPath: string;
  metadata?: Record<string, any>;
  projectId?: string;
  estimateId?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Floor Plan AI Results Types
export interface RoomData {
  id: string;
  name: string;
  type: string;
  area: number;
  points: { x: number; y: number }[];
  confidence?: number;
  color?: string;
}

export interface DetectedObject {
  id: string;
  type: 'door' | 'window' | 'fixture';
  bbox: { x: number; y: number; width: number; height: number };
  confidence?: number;
}

export interface FloorPlanAIResults {
  roomCount: number;
  totalArea: number;
  confidence: number;
  rooms: RoomData[];
  objects: DetectedObject[];
}

// Extended Document interface for Floor Plan documents
export interface FloorPlanDocument extends Document {
  aiResults?: FloorPlanAIResults;
  backgroundImageUrl?: string;
}

export enum DocumentStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED'
}

// Lead and Sales Types
export interface Lead {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  company?: string;
  status: LeadStatus;
  notes?: string;
  source?: string;
  assignedToId?: string;
  createdById?: string;
  createdAt: Date;
  updatedAt: Date;
}

export enum LeadStatus {
  NEW = 'NEW',
  CONTACTED = 'CONTACTED',
  QUALIFIED = 'QUALIFIED',
  PROPOSAL = 'PROPOSAL',
  NEGOTIATION = 'NEGOTIATION',
  CLOSED_WON = 'CLOSED_WON',
  CLOSED_LOST = 'CLOSED_LOST'
}

export interface SalesCase {
  id: string;
  caseNumber: string;
  title: string;
  description?: string;
  stage: SalesCaseStage;
  probability: number;
  expectedRevenue?: string;  // Prisma Decimal serialized as string
  actualRevenue?: string;     // Prisma Decimal serialized as string
  closeDate?: Date;
  wonDate?: Date;
  lostReason?: string;
  leadId?: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export enum SalesCaseStage {
  QUALIFICATION = 'QUALIFICATION',
  NEEDS_ANALYSIS = 'NEEDS_ANALYSIS',
  PROPOSAL = 'PROPOSAL',
  NEGOTIATION = 'NEGOTIATION',
  CLOSED_WON = 'CLOSED_WON',
  CLOSED_LOST = 'CLOSED_LOST'
}

// Estimate Types
export interface Estimate {
  id: string;
  estimateNumber: string;
  version: number;
  status: EstimateStatus;
  subtotal: string;      // Prisma Decimal serialized as string
  taxAmount: string;     // Prisma Decimal serialized as string
  totalAmount: string;   // Prisma Decimal serialized as string
  discount: number;      // Changed from string to number for type alignment
  validUntil?: Date;
  notes?: string;
  projectId: string;
  salesCaseId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export enum EstimateStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED'
}

export interface EstimateItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: string;     // Prisma Decimal serialized as string
  totalPrice: string;    // Prisma Decimal serialized as string
  discount: number;      // Changed from string to number for type alignment
  estimateId: string;
  pricebookItemId?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Pricebook Types
export interface PricebookItem {
  id: string;
  sku: string;
  name: string;
  description?: string;
  category: string;
  unitOfMeasure: string;
  basePrice: string;     // Prisma Decimal serialized as string
  isActive: boolean;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

// Room Types
export interface Room {
  id: string;
  name: string;
  roomType: string;
  area?: number;         // Changed from string to number for type alignment
  perimeter?: number;    // Changed from string to number for type alignment
  height?: number;       // Changed from string to number for type alignment
  metadata?: Record<string, any>;
  projectId: string;
  documentId?: string;   // Reference to associated document (floor plan)
  createdAt: Date;
  updatedAt: Date;
}

export interface RoomSpecification {
  id: string;
  specType: string;
  material: string;
  quantity: number;
  unitOfMeasure: string;
  unitPrice?: string;    // Decimal serialized as string
  totalPrice?: string;   // Decimal serialized as string
  wasteFactor?: number;
  coverage?: number;
  calculatedArea?: number;
  actualArea?: number;
  perimeter?: number;
  aiGenerated?: boolean;
  confidence?: number;
  notes?: string;
  roomId: string;
  pricebookItemId?: string;
  createdAt: Date;
  updatedAt: Date;
}

// DTOs (Data Transfer Objects) for API requests/responses
export interface CreateSalesCaseDto {
  title: string;
  description?: string;
  leadId?: string;
  expectedRevenue?: number;
  closeDate?: Date;
}

export interface UpdateSalesCaseDto {
  title?: string;
  description?: string;
  stage?: SalesCaseStage;
  probability?: number;
  expectedRevenue?: number;
  actualRevenue?: number;
  closeDate?: Date;
  wonDate?: Date;
  lostReason?: string;
}

export interface CreateEstimateDto {
  projectId: string;
  salesCaseId?: string;
  items: CreateEstimateItemDto[];
  discount?: number;
  validUntil?: Date;
  notes?: string;
}

export interface CreateEstimateItemDto {
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  pricebookItemId?: string;
}

export interface CreateProjectDto {
  name: string;
  description?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  projectType?: string;
  salesCaseId?: string;
  startDate?: Date;
  endDate?: Date;
}

export interface UpdateProjectDto {
  name?: string;
  description?: string;
  status?: ProjectStatus;
  address?: string;
  city?: string;
  postalCode?: string;
  projectType?: string;
  startDate?: Date;
  endDate?: Date;
}

export interface CreateRoomDto {
  name: string;
  roomType: string;
  area?: number;
  perimeter?: number;
  height?: number;
  metadata?: Record<string, any>;
  projectId: string;
  documentId?: string;
}

export interface CreateRoomSpecificationDto {
  specType: string;
  material: string;
  quantity: number;
  unitOfMeasure: string;
  unitPrice?: number;
  totalPrice?: number;
  wasteFactor?: number;
  coverage?: number;
  calculatedArea?: number;
  actualArea?: number;
  perimeter?: number;
  aiGenerated?: boolean;
  confidence?: number;
  notes?: string;
  pricebookItemId?: string;
}

export interface CreatePricebookItemDto {
  sku: string;
  name: string;
  description?: string;
  category: string;
  unitOfMeasure: string;
  basePrice: number;
  metadata?: Record<string, any>;
}

export interface CreateLeadDto {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  company?: string;
  notes?: string;
  source?: string;
  assignedToId?: string;
}

export interface UpdateLeadDto {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
  status?: LeadStatus;
  notes?: string;
  assignedToId?: string;
  statusChangeReason?: string;
}

// Lead Status History for audit trail
export interface LeadStatusHistory {
  id: string;
  leadId: string;
  fromStatus?: LeadStatus;
  toStatus: LeadStatus;
  changedById?: string;
  reason?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  changedBy?: {
    id: string;
    name?: string;
    email: string;
  };
}

// Lead with related data for detailed views
export interface LeadWithRelations extends Lead {
  assignedTo?: {
    id: string;
    name?: string;
    email: string;
  };
  createdBy?: {
    id: string;
    name?: string;
    email: string;
  };
  statusHistory?: LeadStatusHistory[];
}

// Status transition configuration
export interface StatusTransitions {
  transitions: Record<string, string[]>;
}

// Status transition request
export interface StatusTransitionDto {
  toStatus: LeadStatus;
  reason?: string;
  metadata?: Record<string, any>;
}

// Lead query parameters
export interface LeadQueryParams {
  page?: number;
  limit?: number;
  status?: string;
  assignedToId?: string;
  search?: string;
}

// Lead list response
export interface LeadListResponse {
  leads: Lead[];
  total: number;
  page: number;
  limit: number;
}

// Error handling types
export interface ValidationError {
  field: string;
  message: string;
}

export interface ApiError {
  error: string;
  message?: string;
  status: number;
  details?: ValidationError[];
}

// API Response Types
export interface ApiResponse<T> {
  data?: T;
  error?: string;
  message?: string;
  status: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
}

// File Upload Types
export interface FileUploadResponse {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  uploadPath: string;
}

// Auth Types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: User;
  token: string;
  refreshToken?: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  name?: string;
}

// Dashboard Types
export interface DashboardStatistics {
  activeProjects: number;
  newLeads: number;
  pendingQuotes: number;
  lowConfidenceItems: number;
  completedThisMonth: number;
  totalRevenue: number;
}

export interface DashboardActivity {
  id: string;
  type: 'lead' | 'project' | 'quote' | 'document';
  action: string;
  user: string;
  time: string;
  icon: string;
  status?: string;
}

export interface DashboardActivitiesResponse {
  activities: DashboardActivity[];
}

export interface DashboardRevenueMetrics {
  currentMonth: number;
  lastMonth: number;
  growthPercentage: number;
  projectedRevenue: number;
  currency: string;
}

// Quote Types
export interface Quote {
  id: string;
  quoteNumber: string;
  version: number;
  status: QuoteStatus;
  documentPath: string;
  subtotal: string;      // Prisma Decimal serialized as string
  vatAmount: string;     // Prisma Decimal serialized as string
  totalAmount: string;   // Prisma Decimal serialized as string
  validUntil?: Date;
  notes?: string;
  sentAt?: Date;
  acceptedAt?: Date;
  rejectedAt?: Date;
  projectId: string;
  createdAt: Date;
  updatedAt: Date;
}

export enum QuoteStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED'
}

// Change Order Types (Aftaleseddel)
export interface ChangeOrder {
  id: string;
  changeOrderNumber: string;
  version: number;
  status: ChangeOrderStatus;
  title: string;
  description?: string;
  subtotal: string;       // Prisma Decimal serialized as string
  taxAmount: string;      // Prisma Decimal serialized as string
  totalAmount: string;    // Prisma Decimal serialized as string
  discount: number;
  validUntil?: Date;
  notes?: string;
  documentPath?: string;
  sentAt?: Date;
  approvedAt?: Date;
  rejectedAt?: Date;
  projectId: string;
  createdById: string;
  approvedById?: string;
  createdAt: Date;
  updatedAt: Date;
  items?: ChangeOrderItem[];
}

export enum ChangeOrderStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED'
}

export interface ChangeOrderItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: string;      // Prisma Decimal serialized as string
  totalPrice: string;     // Prisma Decimal serialized as string
  discount: number;
  notes?: string;
  changeOrderId: string;
  createdAt: Date;
  updatedAt: Date;
}

// Change Order DTOs
export interface CreateChangeOrderDto {
  title: string;
  description?: string;
  projectId: string;
  items: CreateChangeOrderItemDto[];
  discount?: number;
  validUntil?: Date;
  notes?: string;
}

export interface CreateChangeOrderItemDto {
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  notes?: string;
}

export interface UpdateChangeOrderDto {
  title?: string;
  description?: string;
  status?: ChangeOrderStatus;
  items?: CreateChangeOrderItemDto[];
  discount?: number;
  validUntil?: Date;
  notes?: string;
}

// Change Order with relations for detailed views
export interface ChangeOrderWithRelations extends ChangeOrder {
  project: {
    id: string;
    name: string;
    address?: string;
  };
  createdBy: {
    id: string;
    name?: string;
    email: string;
  };
  approvedBy?: {
    id: string;
    name?: string;
    email: string;
  };
  items: ChangeOrderItem[];
}

// Change Order query parameters
export interface ChangeOrderQueryParams {
  page?: number;
  limit?: number;
  status?: ChangeOrderStatus;
  projectId?: string;
  search?: string;
}

// Change Order list response
export interface ChangeOrderListResponse {
  changeOrders: ChangeOrder[];
  total: number;
  page: number;
  limit: number;
}

// QA (Quality Assurance) Types
export interface QAEntry {
  id: string;
  entryNumber: string;
  date: Date;
  areaCompleted: string;
  description?: string;
  notes?: string;
  status: QAEntryStatus;
  completionPercentage: number;
  projectId: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  photos?: QAPhoto[];
  materialUsage?: QAMaterialUsage[];
  user?: {
    id: string;
    name?: string;
    email: string;
  };
  project?: {
    id: string;
    name: string;
  };
}

export enum QAEntryStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED'
}

export interface QAPhoto {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  uploadPath: string;
  thumbnailPath?: string;
  description?: string;
  metadata?: Record<string, any>;
  qaEntryId: string;
  createdAt: Date;
}

export interface QAMaterialUsage {
  id: string;
  quantity: number;
  unitOfMeasure: string;
  notes?: string;
  actualCost?: string;  // Prisma Decimal serialized as string
  qaEntryId: string;
  pricebookItemId?: string;
  createdAt: Date;
  updatedAt: Date;
  pricebookItem?: PricebookItem;
}

export interface QAReport {
  id: string;
  reportNumber: string;
  reportType: QAReportType;
  title: string;
  description?: string;
  filePath: string;
  fileSize: number;
  status: QAReportStatus;
  generatedAt?: Date;
  projectId: string;
  generatedBy: string;
  createdAt: Date;
  updatedAt: Date;
  user?: {
    id: string;
    name?: string;
    email: string;
  };
  project?: {
    id: string;
    name: string;
  };
}

export enum QAReportType {
  PROGRESS_SUMMARY = 'PROGRESS_SUMMARY',
  MATERIAL_USAGE = 'MATERIAL_USAGE',
  PHOTO_DOCUMENTATION = 'PHOTO_DOCUMENTATION',
  COMPLETION_REPORT = 'COMPLETION_REPORT',
  DAILY_LOG = 'DAILY_LOG'
}

export enum QAReportStatus {
  GENERATING = 'GENERATING',
  READY = 'READY',
  FAILED = 'FAILED'
}

// QA DTOs
export interface CreateQAEntryDto {
  date: Date;
  areaCompleted: string;
  description?: string;
  notes?: string;
  projectId: string;
  completionPercentage?: number;
  materialUsage?: CreateQAMaterialUsageDto[];
}

export interface UpdateQAEntryDto {
  date?: Date;
  areaCompleted?: string;
  description?: string;
  notes?: string;
  status?: QAEntryStatus;
  completionPercentage?: number;
}

export interface CreateQAMaterialUsageDto {
  pricebookItemId?: string;
  quantity: number;
  unitOfMeasure: string;
  notes?: string;
  actualCost?: number;
}

export interface GenerateQAReportDto {
  reportType: QAReportType;
  title: string;
  description?: string;
  projectId: string;
  dateRange?: {
    startDate: Date;
    endDate: Date;
  };
}

// QA Progress and Statistics Types
export interface QAProgressSummary {
  project: {
    id: string;
    name: string;
  };
  progress: {
    overallCompletion: number;
    completionRate: number;
    approvalRate: number;
    totalEntries: number;
    completedEntries: number;
    approvedEntries: number;
    recentActivity: number;
  };
  materialUsage: {
    totalItems: number;
    totalCost: number;
    totalQuantityRecords: number;
  };
  recentEntries: QAEntry[];
}

// QA List Response Types
export interface QAEntryListResponse {
  entries: QAEntry[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface QAReportListResponse {
  reports: QAReport[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// QA Query Parameters
export interface QAEntryQueryParams {
  page?: number;
  limit?: number;
  projectId?: string;
  status?: QAEntryStatus;
  startDate?: string;
  endDate?: string;
}

export interface QAReportQueryParams {
  page?: number;
  limit?: number;
  projectId?: string;
  reportType?: QAReportType;
}

// QA Photo Upload Response
export interface QAPhotoUploadResponse {
  message: string;
  photos: QAPhoto[];
}

// Time Tracking Types (Task-015)
export interface TimeEntry {
  id: string;
  date: Date;
  startTime: Date;
  endTime: Date;
  hoursWorked: number;
  description?: string;
  hourlyRate?: string;  // Prisma Decimal serialized as string
  totalCost?: string;   // Prisma Decimal serialized as string
  isApproved: boolean;
  userId: string;
  projectId: string;
  importId?: string;
  createdAt: Date;
  updatedAt: Date;
  user?: {
    id: string;
    name?: string;
    email: string;
  };
  project?: {
    id: string;
    name: string;
  };
}

export interface TimeImport {
  id: string;
  filename: string;
  originalName: string;
  fileSize: number;
  status: TimeImportStatus;
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  errorReport?: Record<string, any>;
  summary?: Record<string, any>;
  processedAt?: Date;
  uploadedById: string;
  createdAt: Date;
  updatedAt: Date;
  uploadedBy?: {
    id: string;
    name?: string;
    email: string;
  };
  timeEntries?: TimeEntry[];
}

export enum TimeImportStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  PARTIAL = 'PARTIAL'
}

// Platform Governance Types (Task-019)
export interface Feature {
  id: string;
  key: string;
  name: string;
  description?: string;
  category: string;
  status: FeatureStatus;
  version: string;
  releaseDate?: Date;
  rollbackDate?: Date;
  metadata?: Record<string, any>;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: {
    id: string;
    name?: string;
    email: string;
  };
  statusHistory?: FeatureStatusHistory[];
  dependencies?: FeatureDependency[];
  dependents?: FeatureDependency[];
  releases?: ReleaseFeature[];
  testResults?: TestResult[];
}

export enum FeatureStatus {
  DEVELOPMENT = 'DEVELOPMENT',
  TESTING = 'TESTING',
  STAGING = 'STAGING',
  PRODUCTION = 'PRODUCTION',
  DEPRECATED = 'DEPRECATED',
  ROLLBACK = 'ROLLBACK'
}

export interface FeatureStatusHistory {
  id: string;
  featureId: string;
  fromStatus?: FeatureStatus;
  toStatus: FeatureStatus;
  reason?: string;
  metadata?: Record<string, any>;
  changedById?: string;
  createdAt: Date;
  changedBy?: {
    id: string;
    name?: string;
    email: string;
  };
}

export interface FeatureDependency {
  id: string;
  featureId: string;
  dependsOnId: string;
  dependencyType: DependencyType;
  version?: string;
  description?: string;
  createdAt: Date;
}

export enum DependencyType {
  REQUIRED = 'REQUIRED',
  OPTIONAL = 'OPTIONAL',
  CONFLICTING = 'CONFLICTING'
}

export interface Release {
  id: string;
  version: string;
  title: string;
  description?: string;
  status: ReleaseStatus;
  releaseType: ReleaseType;
  targetDate?: Date;
  actualDate?: Date;
  rollbackDate?: Date;
  changelogPath?: string;
  metadata?: Record<string, any>;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: {
    id: string;
    name?: string;
    email: string;
  };
  features?: ReleaseFeature[];
  approvals?: ReleaseApproval[];
}

export enum ReleaseStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  TESTING = 'TESTING',
  READY = 'READY',
  DEPLOYED = 'DEPLOYED',
  ROLLED_BACK = 'ROLLED_BACK',
  CANCELLED = 'CANCELLED'
}

export enum ReleaseType {
  MAJOR = 'MAJOR',
  MINOR = 'MINOR',
  PATCH = 'PATCH',
  HOTFIX = 'HOTFIX'
}

export interface ReleaseFeature {
  id: string;
  releaseId: string;
  featureId: string;
  included: boolean;
  notes?: string;
  createdAt: Date;
  release?: Release;
  feature?: Feature;
}

export interface ReleaseApproval {
  id: string;
  releaseId?: string;
  featureId?: string;
  type: ApprovalType;
  status: ApprovalStatus;
  approvedById?: string;
  rejectedById?: string;
  reason?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  approvedAt?: Date;
  rejectedAt?: Date;
  approvedBy?: {
    id: string;
    name?: string;
    email: string;
  };
  rejectedBy?: {
    id: string;
    name?: string;
    email: string;
  };
}

export enum ApprovalType {
  TECHNICAL = 'TECHNICAL',
  BUSINESS = 'BUSINESS',
  SECURITY = 'SECURITY',
  COMPLIANCE = 'COMPLIANCE'
}

export enum ApprovalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED'
}

export interface ChangeFreeze {
  id: string;
  title: string;
  description?: string;
  reason: string;
  startDate: Date;
  endDate: Date;
  status: FreezeStatus;
  exemptions?: string[];  // Array of feature keys that are exempt
  metadata?: Record<string, any>;
  createdById: string;
  approvedById?: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: {
    id: string;
    name?: string;
    email: string;
  };
  approvedBy?: {
    id: string;
    name?: string;
    email: string;
  };
}

export enum FreezeStatus {
  PLANNED = 'PLANNED',
  ACTIVE = 'ACTIVE',
  ENDED = 'ENDED',
  CANCELLED = 'CANCELLED'
}

export interface TestResult {
  id: string;
  featureId: string;
  testSuite: string;
  testType: TestType;
  status: TestStatus;
  coverage?: number;  // Percentage
  duration?: number;  // Milliseconds
  details?: Record<string, any>;
  artifactUrl?: string;
  buildId?: string;
  commitSha?: string;
  createdAt: Date;
  feature?: Feature;
}

export enum TestType {
  UNIT = 'UNIT',
  INTEGRATION = 'INTEGRATION',
  E2E = 'E2E',
  PERFORMANCE = 'PERFORMANCE',
  SECURITY = 'SECURITY',
  ACCESSIBILITY = 'ACCESSIBILITY'
}

export enum TestStatus {
  PASSED = 'PASSED',
  FAILED = 'FAILED',
  SKIPPED = 'SKIPPED',
  ERROR = 'ERROR'
}

export interface RollbackHistory {
  id: string;
  releaseId?: string;
  featureId?: string;
  reason: string;
  fromVersion: string;
  toVersion: string;
  status: RollbackStatus;
  executedAt?: Date;
  completedAt?: Date;
  metadata?: Record<string, any>;
  createdAt: Date;
  executedById?: string;
  executedBy?: {
    id: string;
    name?: string;
    email: string;
  };
}

export enum RollbackStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED'
}

// Diagnostics and Monitoring Types (Task-020)
export interface SystemUptime {
  id: string;
  timestamp: Date;
  service: string;  // api, web, ai-services, database, etc.
  status: UptimeStatus;
  responseTime?: number;  // Milliseconds
  errorRate?: number;     // Percentage
  metadata?: Record<string, any>;
  incident?: string;      // Reference to incident ID if applicable
}

export enum UptimeStatus {
  UP = 'UP',
  DOWN = 'DOWN',
  DEGRADED = 'DEGRADED',
  MAINTENANCE = 'MAINTENANCE'
}

// Governance DTOs
export interface CreateFeatureDto {
  key: string;
  name: string;
  description?: string;
  category: string;
  version?: string;
  metadata?: Record<string, any>;
}

export interface UpdateFeatureDto {
  name?: string;
  description?: string;
  category?: string;
  version?: string;
  metadata?: Record<string, any>;
}

export interface UpdateFeatureStatusDto {
  status: FeatureStatus;
  reason?: string;
  metadata?: Record<string, any>;
}

export interface CreateReleaseDto {
  version: string;
  title: string;
  description?: string;
  releaseType: ReleaseType;
  targetDate?: Date;
  metadata?: Record<string, any>;
  featureIds?: string[];
}

export interface UpdateReleaseDto {
  title?: string;
  description?: string;
  status?: ReleaseStatus;
  targetDate?: Date;
  actualDate?: Date;
  metadata?: Record<string, any>;
}

export interface CreateChangeFreezeDto {
  title: string;
  description?: string;
  reason: string;
  startDate: Date;
  endDate: Date;
  exemptions?: string[];
  metadata?: Record<string, any>;
}

// Time Tracking DTOs
export interface CreateTimeEntryDto {
  date: Date;
  startTime: Date;
  endTime: Date;
  description?: string;
  projectId: string;
  hourlyRate?: number;
}

export interface UpdateTimeEntryDto {
  date?: Date;
  startTime?: Date;
  endTime?: Date;
  description?: string;
  isApproved?: boolean;
  hourlyRate?: number;
}

export interface TimeImportDto {
  filename: string;
  fileSize: number;
}

// Room Calculation and Integration Types
export interface RoomCalculationResult {
  roomId: string;
  calculations: {
    area: number;
    perimeter: number;
    adjustedArea: number;
    adjustedPerimeter: number;
  };
  materialRequirements: Array<{
    specType: string;
    material: string;
    quantity: number;
    unitOfMeasure: string;
    unitPrice?: number;
    totalPrice?: number;
    wasteFactor: number;
    coverage?: number;
    pricebookItemId?: string;
  }>;
  lineItems?: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    category: string;
    sourceType: string;
    pricebookItemId?: string;
  }>;
}

export interface CalculateRoomRequirementsDto {
  roomId?: string;
  projectId?: string;
  includeLineItems?: boolean;
  recalculate?: boolean;
}

export interface EstimateLineItemDto {
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  discount?: number;
  category: string;
  sourceType: 'manual' | 'room_spec' | 'ai_generated';
  roomSpecificationId?: string;
  pricebookItemId?: string;
}

export interface ProjectSpecificationsSummary {
  project: {
    id: string;
    name: string;
  };
  summary: {
    totalRooms: number;
    totalArea: number;
    totalPerimeter: number;
    totalValue: number;
    totalSpecifications: number;
  };
  specificationsByType: Record<string, Array<{
    material: string;
    quantity: number;
    unitOfMeasure: string;
    totalPrice: number;
    rooms: string[];
  }>>;
  materialSummary: Record<string, {
    quantity: number;
    unitOfMeasure: string;
    totalPrice: number;
    rooms: string[];
  }>;
}

// Validation Helper Types
export type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>;