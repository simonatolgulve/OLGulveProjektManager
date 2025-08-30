import { faker } from '@faker-js/faker';
import { v4 as uuidv4 } from 'uuid';

// Factory for creating test users
export const createTestUser = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  email: faker.internet.email(),
  firstName: faker.person.firstName(),
  lastName: faker.person.lastName(),
  role: faker.helpers.arrayElement(['USER', 'MANAGER', 'ADMIN']),
  hashedPassword: '$2a$10$example.hashed.password',
  emailVerified: faker.date.past(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test leads
export const createTestLead = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  firstName: faker.person.firstName(),
  lastName: faker.person.lastName(),
  email: faker.internet.email(),
  phone: faker.phone.number(),
  company: faker.company.name(),
  status: faker.helpers.arrayElement(['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST']),
  source: faker.helpers.arrayElement(['WEBSITE', 'REFERRAL', 'COLD_CALL', 'EMAIL_CAMPAIGN', 'SOCIAL_MEDIA']),
  estimatedValue: faker.number.int({ min: 10000, max: 100000 }),
  notes: faker.lorem.paragraph(),
  address: faker.location.streetAddress(),
  city: faker.location.city(),
  postalCode: faker.location.zipCode(),
  assignedUserId: uuidv4(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test projects
export const createTestProject = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  name: faker.company.catchPhrase(),
  description: faker.lorem.paragraph(),
  status: faker.helpers.arrayElement(['PLANNING', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED']),
  priority: faker.helpers.arrayElement(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
  startDate: faker.date.soon(),
  endDate: faker.date.future(),
  budget: faker.number.int({ min: 50000, max: 500000 }),
  estimatedCost: faker.number.int({ min: 30000, max: 400000 }),
  actualCost: faker.number.int({ min: 25000, max: 450000 }),
  clientName: faker.company.name(),
  clientEmail: faker.internet.email(),
  clientPhone: faker.phone.number(),
  address: faker.location.streetAddress(),
  city: faker.location.city(),
  postalCode: faker.location.zipCode(),
  projectManagerId: uuidv4(),
  leadId: uuidv4(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test documents
export const createTestDocument = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  filename: faker.system.fileName(),
  originalFilename: faker.system.fileName(),
  mimeType: faker.helpers.arrayElement(['image/jpeg', 'image/png', 'application/pdf']),
  size: faker.number.int({ min: 1000, max: 10000000 }),
  url: faker.internet.url(),
  uploadedBy: uuidv4(),
  projectId: uuidv4(),
  leadId: uuidv4(),
  processed: faker.datatype.boolean(),
  confidence: faker.number.float({ min: 0, max: 1 }),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test estimation templates
export const createTestEstimationTemplate = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  name: faker.commerce.productName(),
  description: faker.lorem.paragraph(),
  category: faker.helpers.arrayElement(['FLOORING', 'TILING', 'PAINTING', 'RENOVATION']),
  unit: faker.helpers.arrayElement(['m2', 'm', 'piece', 'hour']),
  basePrice: faker.number.float({ min: 50, max: 500 }),
  laborCost: faker.number.float({ min: 20, max: 100 }),
  materialCost: faker.number.float({ min: 30, max: 200 }),
  isActive: faker.datatype.boolean(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test quotes
export const createTestQuote = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  quoteNumber: faker.string.alphanumeric(8).toUpperCase(),
  title: faker.company.catchPhrase(),
  description: faker.lorem.paragraph(),
  status: faker.helpers.arrayElement(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED']),
  totalAmount: faker.number.float({ min: 10000, max: 100000 }),
  taxAmount: faker.number.float({ min: 2000, max: 20000 }),
  finalAmount: faker.number.float({ min: 12000, max: 120000 }),
  validUntil: faker.date.future(),
  projectId: uuidv4(),
  createdBy: uuidv4(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test sales cases
export const createTestSalesCase = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  title: faker.company.catchPhrase(),
  description: faker.lorem.paragraph(),
  status: faker.helpers.arrayElement(['DRAFT', 'ACTIVE', 'WON', 'LOST']),
  value: faker.number.int({ min: 25000, max: 200000 }),
  probability: faker.number.int({ min: 10, max: 100 }),
  expectedCloseDate: faker.date.future(),
  leadId: uuidv4(),
  assignedUserId: uuidv4(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test rooms
export const createTestRoom = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  name: faker.helpers.arrayElement(['Living Room', 'Kitchen', 'Bedroom', 'Bathroom', 'Office']),
  type: faker.helpers.arrayElement(['LIVING_ROOM', 'KITCHEN', 'BEDROOM', 'BATHROOM', 'OFFICE']),
  area: faker.number.float({ min: 10, max: 50 }),
  width: faker.number.float({ min: 3, max: 8 }),
  length: faker.number.float({ min: 3, max: 10 }),
  height: faker.number.float({ min: 2.2, max: 3.2 }),
  floorType: faker.helpers.arrayElement(['WOOD', 'TILE', 'CARPET', 'VINYL']),
  wallType: faker.helpers.arrayElement(['DRYWALL', 'BRICK', 'CONCRETE']),
  ceilingType: faker.helpers.arrayElement(['STANDARD', 'VAULTED', 'DROP']),
  projectId: uuidv4(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test AI results
export const createTestAIResult = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  documentId: uuidv4(),
  type: faker.helpers.arrayElement(['ROOM_DETECTION', 'OBJECT_DETECTION', 'TEXT_EXTRACTION']),
  confidence: faker.number.float({ min: 0.7, max: 1 }),
  data: {
    rooms: [
      {
        id: uuidv4(),
        type: 'BEDROOM',
        area: faker.number.float({ min: 15, max: 35 }),
        boundaries: [[0, 0], [5, 0], [5, 7], [0, 7]],
        confidence: faker.number.float({ min: 0.8, max: 1 }),
      },
    ],
    objects: [],
    measurements: [],
  },
  processingTime: faker.number.int({ min: 100, max: 5000 }),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test change orders
export const createTestChangeOrder = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  number: faker.string.alphanumeric(8).toUpperCase(),
  title: faker.lorem.sentence(),
  description: faker.lorem.paragraph(),
  status: faker.helpers.arrayElement(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'IMPLEMENTED']),
  type: faker.helpers.arrayElement(['ADDITION', 'MODIFICATION', 'DELETION']),
  estimatedCost: faker.number.int({ min: 1000, max: 50000 }),
  actualCost: faker.number.int({ min: 800, max: 55000 }),
  estimatedHours: faker.number.int({ min: 8, max: 200 }),
  actualHours: faker.number.int({ min: 6, max: 220 }),
  requestedBy: faker.person.fullName(),
  approvedBy: faker.person.fullName(),
  projectId: uuidv4(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Factory for creating test time entries
export const createTestTimeEntry = (overrides: Partial<any> = {}) => ({
  id: uuidv4(),
  userId: uuidv4(),
  projectId: uuidv4(),
  description: faker.lorem.sentence(),
  hours: faker.number.float({ min: 0.25, max: 12 }),
  date: faker.date.recent(),
  billable: faker.datatype.boolean(),
  hourlyRate: faker.number.float({ min: 50, max: 200 }),
  approved: faker.datatype.boolean(),
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});

// Batch factory for creating multiple items
export const createTestBatch = <T>(factory: () => T, count: number = 5): T[] => {
  return Array.from({ length: count }, factory);
};

// Helper for creating related test data
export const createTestDataSet = () => {
  const users = createTestBatch(() => createTestUser(), 3);
  const leads = createTestBatch(() => createTestLead({ assignedUserId: users[0].id }), 5);
  const salesCases = createTestBatch(() => createTestSalesCase({ 
    leadId: leads[0].id,
    assignedUserId: users[1].id 
  }), 3);
  const projects = createTestBatch(() => createTestProject({ 
    projectManagerId: users[1].id,
    leadId: leads[0].id 
  }), 2);
  const rooms = createTestBatch(() => createTestRoom({ 
    projectId: projects[0].id 
  }), 4);
  const documents = createTestBatch(() => createTestDocument({ 
    projectId: projects[0].id,
    leadId: leads[0].id,
    uploadedBy: users[0].id 
  }), 3);
  const aiResults = createTestBatch(() => createTestAIResult({ 
    documentId: documents[0].id 
  }), 2);
  const estimationTemplates = createTestBatch(() => createTestEstimationTemplate(), 10);
  const quotes = createTestBatch(() => createTestQuote({ 
    projectId: projects[0].id,
    createdBy: users[1].id 
  }), 2);
  const changeOrders = createTestBatch(() => createTestChangeOrder({ 
    projectId: projects[0].id 
  }), 3);
  const timeEntries = createTestBatch(() => createTestTimeEntry({ 
    userId: users[0].id,
    projectId: projects[0].id 
  }), 10);

  return {
    users,
    leads,
    salesCases,
    projects,
    rooms,
    documents,
    aiResults,
    estimationTemplates,
    quotes,
    changeOrders,
    timeEntries,
  };
};

// Specialized factories for specific test scenarios
export const createAuthenticatedTestUser = (role: string = 'USER') => 
  createTestUser({ 
    role, 
    email: `${role.toLowerCase()}@test.com`,
    emailVerified: new Date(),
  });

export const createCompleteTestProject = () => {
  const manager = createAuthenticatedTestUser('MANAGER');
  const lead = createTestLead({ assignedUserId: manager.id });
  const project = createTestProject({ 
    projectManagerId: manager.id, 
    leadId: lead.id,
    status: 'IN_PROGRESS'
  });
  const rooms = createTestBatch(() => createTestRoom({ projectId: project.id }), 3);
  
  return { manager, lead, project, rooms };
};

export const createTestWorkflowData = () => {
  const users = {
    admin: createAuthenticatedTestUser('ADMIN'),
    manager: createAuthenticatedTestUser('MANAGER'),
    user: createAuthenticatedTestUser('USER'),
  };
  
  const lead = createTestLead({ assignedUserId: users.manager.id });
  const salesCase = createTestSalesCase({ leadId: lead.id, assignedUserId: users.manager.id });
  const project = createTestProject({ 
    projectManagerId: users.manager.id, 
    leadId: lead.id 
  });
  
  return { users, lead, salesCase, project };
};