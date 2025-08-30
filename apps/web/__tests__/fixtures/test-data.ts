/**
 * Test data fixtures for comprehensive testing
 * Centralized test data management for all test suites
 */

import { LeadStatus } from '@olgulve/shared/types';

// User test data
export const mockUsers = {
  admin: {
    id: '1',
    email: 'admin@olgulve.dk',
    name: 'Admin User',
    role: 'ADMIN' as const,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  },
  manager: {
    id: '2',
    email: 'manager@olgulve.dk',
    name: 'Project Manager',
    role: 'MANAGER' as const,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  },
  employee: {
    id: '3',
    email: 'employee@olgulve.dk',
    name: 'Employee User',
    role: 'EMPLOYEE' as const,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  }
};

// Sales leads test data
export const mockLeads = {
  newLead: {
    id: 'lead_001',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john.doe@example.com',
    phone: '+45 12 34 56 78',
    company: 'Example Corp',
    status: 'NEW' as LeadStatus,
    notes: 'Initial contact from website',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  },
  qualifiedLead: {
    id: 'lead_002',
    firstName: 'Jane',
    lastName: 'Smith',
    email: 'jane.smith@acme.com',
    phone: '+45 98 76 54 32',
    company: 'Acme Inc',
    status: 'QUALIFIED' as LeadStatus,
    notes: 'Qualified lead with budget confirmed',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-02T00:00:00Z'
  },
  closedWonLead: {
    id: 'lead_003',
    firstName: 'Bob',
    lastName: 'Johnson',
    email: 'bob.johnson@company.dk',
    phone: '+45 11 22 33 44',
    company: 'Company A/S',
    status: 'CLOSED_WON' as LeadStatus,
    notes: 'Successfully converted to project',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-03T00:00:00Z'
  }
};

// Project test data
export const mockProjects = {
  activeProject: {
    id: 'proj_001',
    name: 'Office Renovation',
    description: 'Complete office flooring renovation',
    status: 'ACTIVE',
    leadId: 'lead_002',
    lead: mockLeads.qualifiedLead,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  },
  completedProject: {
    id: 'proj_002',
    name: 'Warehouse Flooring',
    description: 'Industrial warehouse flooring installation',
    status: 'COMPLETED',
    leadId: 'lead_003',
    lead: mockLeads.closedWonLead,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-03T00:00:00Z'
  }
};

// Document test data
export const mockDocuments = {
  completedDocument: {
    id: 'doc_001',
    filename: 'floor-plan-office.pdf',
    originalName: 'Office Floor Plan.pdf',
    mimeType: 'application/pdf',
    fileSize: 1024000,
    status: 'COMPLETED',
    uploadPath: '/uploads/documents/floor-plan-office.pdf',
    projectId: 'proj_001',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    metadata: {
      aiResults: {
        roomCount: 4,
        totalArea: 150.5,
        confidence: 92,
        rooms: [
          {
            id: 'room_001',
            name: 'Reception',
            area: 25.0,
            confidence: 95,
            floorType: 'VINYL',
            coordinates: { x: 10, y: 10, width: 50, height: 50 }
          },
          {
            id: 'room_002',
            name: 'Office 1',
            area: 45.5,
            confidence: 90,
            floorType: 'CARPET',
            coordinates: { x: 70, y: 10, width: 70, height: 65 }
          }
        ],
        objects: [
          {
            id: 'obj_001',
            type: 'DOOR',
            confidence: 98,
            coordinates: { x: 60, y: 10, width: 10, height: 5 }
          }
        ]
      },
      processedImagePath: '/uploads/processed/floor-plan-office.jpg'
    }
  },
  processingDocument: {
    id: 'doc_002',
    filename: 'warehouse-plan.pdf',
    originalName: 'Warehouse Plan.pdf',
    mimeType: 'application/pdf',
    fileSize: 2048000,
    status: 'PROCESSING',
    uploadPath: '/uploads/documents/warehouse-plan.pdf',
    projectId: 'proj_002',
    createdAt: '2024-01-02T00:00:00Z',
    updatedAt: '2024-01-02T00:00:00Z',
    metadata: null
  }
};

// Room specifications test data
export const mockRoomSpecs = {
  receptionSpec: {
    id: 'spec_001',
    roomId: 'room_001',
    projectId: 'proj_001',
    roomName: 'Reception',
    floorType: 'VINYL',
    area: 25.0,
    pricePerSqm: 450.0,
    totalPrice: 11250.0,
    notes: 'High-traffic area requiring durable flooring',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  },
  officeSpec: {
    id: 'spec_002',
    roomId: 'room_002',
    projectId: 'proj_001',
    roomName: 'Office 1',
    floorType: 'CARPET',
    area: 45.5,
    pricePerSqm: 320.0,
    totalPrice: 14560.0,
    notes: 'Quiet workspace requiring sound-absorbing flooring',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  }
};

// Quote test data
export const mockQuotes = {
  draftQuote: {
    id: 'quote_001',
    projectId: 'proj_001',
    title: 'Office Renovation Quote',
    description: 'Complete flooring solution for office renovation',
    status: 'DRAFT',
    totalAmount: 25810.0,
    vatAmount: 6452.5,
    grandTotal: 32262.5,
    validUntil: '2024-02-01T00:00:00Z',
    items: [
      {
        id: 'item_001',
        description: 'Reception Area - Vinyl Flooring',
        quantity: 25.0,
        unit: 'sqm',
        unitPrice: 450.0,
        totalPrice: 11250.0
      },
      {
        id: 'item_002',
        description: 'Office 1 - Carpet Installation',
        quantity: 45.5,
        unit: 'sqm',
        unitPrice: 320.0,
        totalPrice: 14560.0
      }
    ],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  },
  sentQuote: {
    id: 'quote_002',
    projectId: 'proj_002',
    title: 'Warehouse Flooring Quote',
    description: 'Industrial flooring installation',
    status: 'SENT',
    totalAmount: 45000.0,
    vatAmount: 11250.0,
    grandTotal: 56250.0,
    validUntil: '2024-02-15T00:00:00Z',
    sentAt: '2024-01-05T00:00:00Z',
    items: [
      {
        id: 'item_003',
        description: 'Warehouse Floor - Industrial Coating',
        quantity: 500.0,
        unit: 'sqm',
        unitPrice: 90.0,
        totalPrice: 45000.0
      }
    ],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-05T00:00:00Z'
  }
};

// API response mocks
export const mockApiResponses = {
  leads: {
    success: {
      data: [mockLeads.newLead, mockLeads.qualifiedLead, mockLeads.closedWonLead],
      total: 3,
      page: 1,
      limit: 10
    },
    empty: {
      data: [],
      total: 0,
      page: 1,
      limit: 10
    },
    error: {
      error: 'Failed to fetch leads',
      message: 'Database connection error'
    }
  },
  projects: {
    success: {
      data: [mockProjects.activeProject, mockProjects.completedProject],
      total: 2,
      page: 1,
      limit: 10
    }
  },
  documents: {
    success: [mockDocuments.completedDocument, mockDocuments.processingDocument]
  },
  auth: {
    session: {
      user: mockUsers.manager,
      expires: '2024-12-31T23:59:59Z'
    },
    noSession: null
  }
};

// Error scenarios
export const mockErrors = {
  networkError: new Error('Network request failed'),
  validationError: {
    error: 'Validation failed',
    details: {
      email: 'Invalid email format',
      phone: 'Phone number required'
    }
  },
  authError: {
    error: 'Unauthorized',
    message: 'Please sign in to continue'
  },
  notFoundError: {
    error: 'Not found',
    message: 'Resource not found'
  }
};

// File upload test data
export const mockFiles = {
  validPDF: {
    name: 'test-floor-plan.pdf',
    size: 1024000,
    type: 'application/pdf',
    lastModified: Date.now()
  },
  validImage: {
    name: 'floor-plan.jpg',
    size: 512000,
    type: 'image/jpeg',
    lastModified: Date.now()
  },
  invalidFile: {
    name: 'document.txt',
    size: 1000,
    type: 'text/plain',
    lastModified: Date.now()
  },
  oversizedFile: {
    name: 'huge-plan.pdf',
    size: 50 * 1024 * 1024, // 50MB
    type: 'application/pdf',
    lastModified: Date.now()
  }
};

// Performance test data
export const performanceScenarios = {
  lightLoad: {
    users: 10,
    duration: '30s',
    rampUp: '5s'
  },
  normalLoad: {
    users: 50,
    duration: '2m',
    rampUp: '30s'
  },
  heavyLoad: {
    users: 200,
    duration: '5m',
    rampUp: '1m'
  },
  stressTest: {
    users: 500,
    duration: '10m',
    rampUp: '2m'
  }
};

// Security test scenarios
export const securityScenarios = {
  sqlInjection: [
    "'; DROP TABLE users; --",
    "1' OR '1'='1",
    "admin'--",
    "'; INSERT INTO users (username, password) VALUES ('hacker', 'password'); --"
  ],
  xss: [
    '<script>alert("XSS")</script>',
    '<img src="x" onerror="alert(1)">',
    'javascript:alert(1)',
    '<svg onload="alert(1)">'
  ],
  pathTraversal: [
    '../../../etc/passwd',
    '..\\..\\..\\windows\\system32\\drivers\\etc\\hosts',
    '....//....//....//etc/passwd'
  ],
  invalidAuth: [
    'Bearer invalid-token',
    'Bearer ',
    'Invalid token-format',
    ''
  ]
};

// Accessibility test data
export const accessibilityScenarios = {
  keyboardNavigation: [
    'Tab',
    'Shift+Tab',
    'Enter',
    'Space',
    'Escape',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight'
  ],
  screenReaderLabels: [
    'aria-label',
    'aria-labelledby',
    'aria-describedby',
    'alt',
    'title'
  ],
  colorContrast: {
    minimumRatio: 4.5,
    largeTextRatio: 3.0
  }
};

export default {
  mockUsers,
  mockLeads,
  mockProjects,
  mockDocuments,
  mockRoomSpecs,
  mockQuotes,
  mockApiResponses,
  mockErrors,
  mockFiles,
  performanceScenarios,
  securityScenarios,
  accessibilityScenarios
};