# OpusPlan 4-6: Project Management & Advanced Features
## Epics 4-6: Core PM Tools, Financial Tracking, and Platform Scaling

## Executive Summary
This document covers the post-MVP features that transform the system into a complete project management platform:
- **Epic 4**: Core Project Management & QA (Week 6)
- **Epic 5**: Financial Tracking & Reporting (Week 7)
- **Epic 6**: Scaling, Governance & Advanced AI (Week 8)

These epics build upon the MVP foundation to deliver enterprise-grade project management capabilities.

---

## Epic 4: Core Project Management & QA

### Story 4.1: Convert "Won" Case to a Project
**Priority**: HIGH
**Estimated Time**: 1 day

#### Database Schema Updates:
```sql
-- Add to schema.prisma
model Project {
  // ... existing fields ...
  aftalesedler    Aftaleseddel[]
  qaEntries       QAEntry[]
  timeEntries     TimeEntry[]
  stadeSnapshots  StadeSnapshot[]
}

model Aftaleseddel {
  id          String              @id @default(cuid())
  projectId   String
  project     Project             @relation(fields: [projectId], references: [id])
  number      String              @unique
  description String?
  status      AftaleseddelStatus  @default(DRAFT)
  items       AftaleseddelItem[]
  totalAmount Decimal             @db.Decimal(10, 2)
  createdAt   DateTime            @default(now())
  updatedAt   DateTime            @updatedAt
  approvedAt  DateTime?
  approvedBy  String?
  
  @@index([projectId])
  @@map("aftalesedler")
}

model AftaleseddelItem {
  id             String        @id @default(cuid())
  aftaleseddelId String
  aftaleseddel   Aftaleseddel  @relation(fields: [aftaleseddelId], references: [id])
  description    String
  quantity       Decimal       @db.Decimal(10, 2)
  unitPrice      Decimal       @db.Decimal(10, 2)
  totalPrice     Decimal       @db.Decimal(10, 2)
  
  @@index([aftaleseddelId])
  @@map("aftaleseddel_items")
}

enum AftaleseddelStatus {
  DRAFT
  SENT
  APPROVED
  REJECTED
}
```

#### API Implementation:
```typescript
// File: apps/api/src/routes/projects.ts
import { Router } from 'express';
import { prisma } from '../lib/prisma';

export const projectRouter = Router();

// Convert sales case to project
projectRouter.post('/sales-cases/:id/convert-to-project', async (req, res) => {
  const { id } = req.params;
  
  try {
    // Use transaction to ensure atomicity
    const result = await prisma.$transaction(async (tx) => {
      // Get sales case
      const salesCase = await tx.salesCase.findUnique({
        where: { id },
        include: { 
          estimates: {
            orderBy: { version: 'desc' },
            take: 1
          }
        }
      });
      
      if (!salesCase) {
        throw new Error('Sales case not found');
      }
      
      if (salesCase.status !== 'CLOSED_WON') {
        throw new Error('Only won cases can be converted to projects');
      }
      
      // Create project
      const project = await tx.project.create({
        data: {
          name: `Project - ${salesCase.clientName}`,
          description: salesCase.notes,
          status: 'PLANNING',
          address: salesCase.address,
          city: salesCase.city,
          postalCode: salesCase.postalCode,
          salesCaseId: id,
          userId: req.user.id,
          startDate: new Date(),
          endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) // +90 days
        }
      });
      
      // Lock the latest estimate
      if (salesCase.estimates[0]) {
        await tx.estimate.update({
          where: { id: salesCase.estimates[0].id },
          data: { status: 'LOCKED' }
        });
      }
      
      // Update sales case status
      await tx.salesCase.update({
        where: { id },
        data: { status: 'ARCHIVED' }
      });
      
      return project;
    });
    
    res.status(201).json(result);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Get project details
projectRouter.get('/projects/:id', async (req, res) => {
  const { id } = req.params;
  
  try {
    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        salesCase: {
          include: {
            estimates: {
              where: { status: 'LOCKED' }
            }
          }
        },
        documents: true,
        rooms: true,
        aftalesedler: {
          include: { items: true }
        },
        qaEntries: {
          orderBy: { createdAt: 'desc' },
          take: 10
        }
      }
    });
    
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    
    res.json(project);
  } catch (error) {
    handleApiError(error, res);
  }
});
```

### Story 4.2: Build the Project Management Workspace
**Priority**: HIGH
**Estimated Time**: 2 days

#### Frontend Implementation:
```typescript
// File: apps/web/app/dashboard/projects/[id]/page.tsx
'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Container, Nav, Tab, Card, Badge, Row, Col } from 'react-bootstrap';
import { AftaleseddelModule } from '@/components/modules/AftaleseddelModule';
import { QAModule } from '@/components/modules/QAModule';
import { StadeModule } from '@/components/modules/StadeModule';
import { DocumentsModule } from '@/components/modules/DocumentsModule';

export default function ProjectWorkspace() {
  const { id } = useParams();
  const [activeTab, setActiveTab] = useState('overview');
  
  const { data: project, isLoading } = useQuery({
    queryKey: ['project', id],
    queryFn: () => fetch(`/api/projects/${id}`).then(r => r.json())
  });
  
  if (isLoading) return <div>Loading project...</div>;
  if (!project) return <div>Project not found</div>;
  
  return (
    <Container fluid className="py-4">
      {/* Project Header */}
      <Card className="mb-4">
        <Card.Body>
          <Row>
            <Col md={8}>
              <h2>{project.name}</h2>
              <p className="text-muted mb-2">{project.description}</p>
              <div>
                <Badge bg={getStatusColor(project.status)} className="me-2">
                  {project.status}
                </Badge>
                <span className="text-muted">
                  Start: {new Date(project.startDate).toLocaleDateString('da-DK')}
                  {' - '}
                  End: {new Date(project.endDate).toLocaleDateString('da-DK')}
                </span>
              </div>
            </Col>
            <Col md={4} className="text-end">
              <div className="mb-2">
                <small className="text-muted">Contract Value</small>
                <h4>{project.contractValue?.toLocaleString('da-DK')} kr</h4>
              </div>
              <div>
                <small className="text-muted">Progress</small>
                <div className="progress">
                  <div 
                    className="progress-bar" 
                    style={{ width: `${project.progress || 0}%` }}
                  >
                    {project.progress || 0}%
                  </div>
                </div>
              </div>
            </Col>
          </Row>
        </Card.Body>
      </Card>
      
      {/* Tabbed Interface */}
      <Tab.Container activeKey={activeTab} onSelect={setActiveTab}>
        <Card>
          <Card.Header>
            <Nav variant="tabs">
              <Nav.Item>
                <Nav.Link eventKey="overview">Overview</Nav.Link>
              </Nav.Item>
              <Nav.Item>
                <Nav.Link eventKey="documents">Documents</Nav.Link>
              </Nav.Item>
              <Nav.Item>
                <Nav.Link eventKey="aftaleseddel">
                  Aftaleseddel
                  {project.aftalesedler?.length > 0 && (
                    <Badge bg="primary" className="ms-2">
                      {project.aftalesedler.length}
                    </Badge>
                  )}
                </Nav.Link>
              </Nav.Item>
              <Nav.Item>
                <Nav.Link eventKey="qa">
                  QA
                  {project.qaEntries?.filter(e => e.status === 'PENDING').length > 0 && (
                    <Badge bg="warning" className="ms-2">
                      {project.qaEntries.filter(e => e.status === 'PENDING').length}
                    </Badge>
                  )}
                </Nav.Link>
              </Nav.Item>
              <Nav.Item>
                <Nav.Link eventKey="stade">Stade</Nav.Link>
              </Nav.Item>
            </Nav>
          </Card.Header>
          
          <Card.Body>
            <Tab.Content>
              <Tab.Pane eventKey="overview">
                <ProjectOverview project={project} />
              </Tab.Pane>
              
              <Tab.Pane eventKey="documents">
                <DocumentsModule projectId={id} documents={project.documents} />
              </Tab.Pane>
              
              <Tab.Pane eventKey="aftaleseddel">
                <AftaleseddelModule projectId={id} />
              </Tab.Pane>
              
              <Tab.Pane eventKey="qa">
                <QAModule projectId={id} />
              </Tab.Pane>
              
              <Tab.Pane eventKey="stade">
                <StadeModule projectId={id} />
              </Tab.Pane>
            </Tab.Content>
          </Card.Body>
        </Card>
      </Tab.Container>
    </Container>
  );
}

function getStatusColor(status: string) {
  const colors = {
    PLANNING: 'info',
    IN_PROGRESS: 'primary',
    REVIEW: 'warning',
    COMPLETED: 'success',
    CANCELLED: 'danger'
  };
  return colors[status] || 'secondary';
}
```

### Story 4.3: Implement the Aftaleseddel Module
**Priority**: HIGH
**Estimated Time**: 2 days

#### Component Implementation:
```typescript
// File: apps/web/components/modules/AftaleseddelModule.tsx
import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { 
  Table, Button, Modal, Form, Badge, 
  InputGroup, Card 
} from 'react-bootstrap';
import { Plus, FileText, Check, X } from 'lucide-react';

export function AftaleseddelModule({ projectId }) {
  const [showModal, setShowModal] = useState(false);
  const [selectedAftaleseddel, setSelectedAftaleseddel] = useState(null);
  const [items, setItems] = useState([]);
  
  const { data: aftalesedler = [], refetch } = useQuery({
    queryKey: ['aftalesedler', projectId],
    queryFn: () => fetch(`/api/projects/${projectId}/aftalesedler`).then(r => r.json())
  });
  
  const createMutation = useMutation({
    mutationFn: (data) => 
      fetch(`/api/projects/${projectId}/aftalesedler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      }).then(r => r.json()),
    onSuccess: () => {
      refetch();
      setShowModal(false);
      resetForm();
    }
  });
  
  const generatePDFMutation = useMutation({
    mutationFn: (id) => 
      fetch(`/api/aftalesedler/${id}/generate-pdf`, {
        method: 'POST'
      }).then(r => r.json())
  });
  
  const addItem = () => {
    setItems([
      ...items,
      { 
        id: Date.now(), 
        description: '', 
        quantity: 1, 
        unitPrice: 0 
      }
    ]);
  };
  
  const updateItem = (id, field, value) => {
    setItems(items.map(item => 
      item.id === id 
        ? { ...item, [field]: value }
        : item
    ));
  };
  
  const removeItem = (id) => {
    setItems(items.filter(item => item.id !== id));
  };
  
  const calculateTotal = () => {
    return items.reduce((sum, item) => 
      sum + (item.quantity * item.unitPrice), 0
    );
  };
  
  const handleSubmit = (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    
    createMutation.mutate({
      description: formData.get('description'),
      items: items.map(({ id, ...item }) => ({
        ...item,
        totalPrice: item.quantity * item.unitPrice
      })),
      totalAmount: calculateTotal()
    });
  };
  
  const resetForm = () => {
    setItems([]);
    setSelectedAftaleseddel(null);
  };
  
  return (
    <div>
      <div className="d-flex justify-content-between mb-4">
        <h4>Change Orders (Aftaleseddel)</h4>
        <Button onClick={() => setShowModal(true)}>
          <Plus size={16} className="me-2" />
          New Aftaleseddel
        </Button>
      </div>
      
      {/* List of Aftalesedler */}
      <Table striped bordered hover>
        <thead>
          <tr>
            <th>Number</th>
            <th>Description</th>
            <th>Status</th>
            <th>Amount</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {aftalesedler.map(aftaleseddel => (
            <tr key={aftaleseddel.id}>
              <td>{aftaleseddel.number}</td>
              <td>{aftaleseddel.description}</td>
              <td>
                <Badge bg={getStatusBadge(aftaleseddel.status)}>
                  {aftaleseddel.status}
                </Badge>
              </td>
              <td>{aftaleseddel.totalAmount.toLocaleString('da-DK')} kr</td>
              <td>{new Date(aftaleseddel.createdAt).toLocaleDateString('da-DK')}</td>
              <td>
                <Button 
                  size="sm" 
                  variant="outline-primary"
                  onClick={() => generatePDFMutation.mutate(aftaleseddel.id)}
                >
                  <FileText size={16} />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      
      {/* Create/Edit Modal */}
      <Modal 
        show={showModal} 
        onHide={() => setShowModal(false)}
        size="lg"
      >
        <Form onSubmit={handleSubmit}>
          <Modal.Header closeButton>
            <Modal.Title>
              {selectedAftaleseddel ? 'Edit' : 'New'} Aftaleseddel
            </Modal.Title>
          </Modal.Header>
          
          <Modal.Body>
            <Form.Group className="mb-3">
              <Form.Label>Description</Form.Label>
              <Form.Control
                name="description"
                as="textarea"
                rows={2}
                placeholder="Describe the change order..."
                required
              />
            </Form.Group>
            
            <div className="mb-3">
              <div className="d-flex justify-content-between mb-2">
                <h6>Line Items</h6>
                <Button size="sm" variant="outline-primary" onClick={addItem}>
                  Add Item
                </Button>
              </div>
              
              {items.length > 0 && (
                <Table size="sm">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th width="100">Quantity</th>
                      <th width="120">Unit Price</th>
                      <th width="120">Total</th>
                      <th width="50"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(item => (
                      <tr key={item.id}>
                        <td>
                          <Form.Control
                            size="sm"
                            value={item.description}
                            onChange={(e) => updateItem(item.id, 'description', e.target.value)}
                            placeholder="Item description"
                            required
                          />
                        </td>
                        <td>
                          <Form.Control
                            size="sm"
                            type="number"
                            value={item.quantity}
                            onChange={(e) => updateItem(item.id, 'quantity', parseFloat(e.target.value))}
                            min="0"
                            step="0.01"
                            required
                          />
                        </td>
                        <td>
                          <Form.Control
                            size="sm"
                            type="number"
                            value={item.unitPrice}
                            onChange={(e) => updateItem(item.id, 'unitPrice', parseFloat(e.target.value))}
                            min="0"
                            step="0.01"
                            required
                          />
                        </td>
                        <td className="text-end">
                          {(item.quantity * item.unitPrice).toLocaleString('da-DK')} kr
                        </td>
                        <td>
                          <Button
                            size="sm"
                            variant="outline-danger"
                            onClick={() => removeItem(item.id)}
                          >
                            <X size={14} />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th colSpan={3}>Total</th>
                      <th className="text-end">
                        {calculateTotal().toLocaleString('da-DK')} kr
                      </th>
                      <th></th>
                    </tr>
                  </tfoot>
                </Table>
              )}
            </div>
          </Modal.Body>
          
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create Aftaleseddel
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </div>
  );
}

function getStatusBadge(status) {
  const badges = {
    DRAFT: 'secondary',
    SENT: 'info',
    APPROVED: 'success',
    REJECTED: 'danger'
  };
  return badges[status] || 'secondary';
}
```

### Story 4.4-4.5: QA Module & Reports
**Priority**: HIGH
**Estimated Time**: 3 days

#### QA Module Implementation:
```typescript
// File: apps/web/components/modules/QAModule.tsx
import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { 
  Card, Form, Button, Table, Alert, 
  ProgressBar, Badge 
} from 'react-bootstrap';
import { Camera, Upload, Save } from 'lucide-react';

export function QAModule({ projectId }) {
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    areaCompleted: '',
    materials: [],
    notes: '',
    photos: []
  });
  
  const { data: qaEntries = [], refetch } = useQuery({
    queryKey: ['qa-entries', projectId],
    queryFn: () => fetch(`/api/projects/${projectId}/qa-entries`).then(r => r.json())
  });
  
  const { data: materials = [] } = useQuery({
    queryKey: ['materials'],
    queryFn: () => fetch('/api/pricebook').then(r => r.json())
  });
  
  const submitMutation = useMutation({
    mutationFn: async (data) => {
      const formData = new FormData();
      Object.keys(data).forEach(key => {
        if (key === 'photos') {
          data.photos.forEach(photo => formData.append('photos', photo));
        } else if (key === 'materials') {
          formData.append('materials', JSON.stringify(data.materials));
        } else {
          formData.append(key, data[key]);
        }
      });
      
      return fetch(`/api/projects/${projectId}/qa-entries`, {
        method: 'POST',
        body: formData
      }).then(r => r.json());
    },
    onSuccess: () => {
      refetch();
      resetForm();
      showSuccess('QA entry saved successfully');
    }
  });
  
  const generateReportMutation = useMutation({
    mutationFn: (period) => 
      fetch(`/api/projects/${projectId}/qa-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period })
      }).then(r => r.json())
  });
  
  const handlePhotoUpload = (e) => {
    const files = Array.from(e.target.files);
    setFormData(prev => ({
      ...prev,
      photos: [...prev.photos, ...files]
    }));
  };
  
  const handleMaterialUsage = (materialId, quantity) => {
    setFormData(prev => ({
      ...prev,
      materials: [
        ...prev.materials.filter(m => m.id !== materialId),
        { id: materialId, quantity }
      ]
    }));
  };
  
  const handleSubmit = (e) => {
    e.preventDefault();
    submitMutation.mutate(formData);
  };
  
  const resetForm = () => {
    setFormData({
      date: new Date().toISOString().split('T')[0],
      areaCompleted: '',
      materials: [],
      notes: '',
      photos: []
    });
  };
  
  // Calculate project progress
  const totalArea = 500; // Should come from project data
  const completedArea = qaEntries.reduce((sum, entry) => 
    sum + parseFloat(entry.areaCompleted || 0), 0
  );
  const progress = (completedArea / totalArea) * 100;
  
  return (
    <div>
      <Row className="mb-4">
        <Col md={8}>
          <h4>Quality Assurance</h4>
        </Col>
        <Col md={4} className="text-end">
          <Button 
            variant="outline-primary"
            onClick={() => generateReportMutation.mutate('current')}
          >
            Generate QA Report
          </Button>
        </Col>
      </Row>
      
      {/* Progress Overview */}
      <Card className="mb-4">
        <Card.Body>
          <h6>Project Progress</h6>
          <ProgressBar now={progress} label={`${progress.toFixed(1)}%`} />
          <small className="text-muted">
            {completedArea.toFixed(2)} m² of {totalArea} m² completed
          </small>
        </Card.Body>
      </Card>
      
      {/* QA Entry Form */}
      <Card className="mb-4">
        <Card.Header>
          <h5>New QA Entry</h5>
        </Card.Header>
        <Card.Body>
          <Form onSubmit={handleSubmit}>
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Date</Form.Label>
                  <Form.Control
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({
                      ...formData,
                      date: e.target.value
                    })}
                    required
                  />
                </Form.Group>
              </Col>
              
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Area Completed (m²)</Form.Label>
                  <Form.Control
                    type="number"
                    value={formData.areaCompleted}
                    onChange={(e) => setFormData({
                      ...formData,
                      areaCompleted: e.target.value
                    })}
                    min="0"
                    step="0.01"
                    required
                  />
                </Form.Group>
              </Col>
            </Row>
            
            {/* Material Usage */}
            <Form.Group className="mb-3">
              <Form.Label>Materials Used</Form.Label>
              <Table size="sm">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th width="150">Quantity (units)</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map(material => (
                    <tr key={material.id}>
                      <td>{material.name}</td>
                      <td>
                        <Form.Control
                          size="sm"
                          type="number"
                          placeholder="0"
                          onChange={(e) => handleMaterialUsage(
                            material.id,
                            parseFloat(e.target.value || 0)
                          )}
                          min="0"
                          step="0.01"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Form.Group>
            
            {/* Photos */}
            <Form.Group className="mb-3">
              <Form.Label>Site Photos</Form.Label>
              <div className="d-flex gap-2 flex-wrap mb-2">
                {formData.photos.map((photo, index) => (
                  <div key={index} className="position-relative">
                    <img
                      src={URL.createObjectURL(photo)}
                      alt={`Photo ${index + 1}`}
                      style={{ 
                        width: '100px', 
                        height: '100px', 
                        objectFit: 'cover' 
                      }}
                      className="rounded"
                    />
                    <Button
                      size="sm"
                      variant="danger"
                      className="position-absolute top-0 end-0"
                      style={{ padding: '2px 6px' }}
                      onClick={() => setFormData(prev => ({
                        ...prev,
                        photos: prev.photos.filter((_, i) => i !== index)
                      }))}
                    >
                      ×
                    </Button>
                  </div>
                ))}
              </div>
              <Form.Control
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoUpload}
              />
              <Form.Text>Upload site photos for documentation</Form.Text>
            </Form.Group>
            
            {/* Notes */}
            <Form.Group className="mb-3">
              <Form.Label>Notes</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                value={formData.notes}
                onChange={(e) => setFormData({
                  ...formData,
                  notes: e.target.value
                })}
                placeholder="Any observations or issues..."
              />
            </Form.Group>
            
            <Button type="submit" size="lg" className="w-100">
              <Save className="me-2" />
              Save QA Entry
            </Button>
          </Form>
        </Card.Body>
      </Card>
      
      {/* Recent Entries */}
      <Card>
        <Card.Header>
          <h5>Recent QA Entries</h5>
        </Card.Header>
        <Card.Body>
          <Table striped bordered hover>
            <thead>
              <tr>
                <th>Date</th>
                <th>Area (m²)</th>
                <th>Materials</th>
                <th>Photos</th>
                <th>Notes</th>
                <th>Entered By</th>
              </tr>
            </thead>
            <tbody>
              {qaEntries.map(entry => (
                <tr key={entry.id}>
                  <td>{new Date(entry.date).toLocaleDateString('da-DK')}</td>
                  <td>{entry.areaCompleted}</td>
                  <td>
                    {entry.materials?.map(m => (
                      <Badge key={m.id} bg="secondary" className="me-1">
                        {m.name}: {m.quantity}
                      </Badge>
                    ))}
                  </td>
                  <td>
                    {entry.photos?.length > 0 && (
                      <Badge bg="info">
                        <Camera size={14} className="me-1" />
                        {entry.photos.length}
                      </Badge>
                    )}
                  </td>
                  <td>{entry.notes}</td>
                  <td>{entry.user?.name}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card.Body>
      </Card>
    </div>
  );
}
```

---

## Epic 5: Financial Tracking & Reporting

### Story 5.1: Implement e-regnskab CSV Import
**Priority**: MEDIUM
**Estimated Time**: 1 day

#### Implementation:
```typescript
// File: apps/api/src/routes/admin.ts
import { Router } from 'express';
import multer from 'multer';
import { parse } from 'papaparse';
import { prisma } from '../lib/prisma';

const upload = multer({ memory: true });
export const adminRouter = Router();

adminRouter.post('/admin/import-hours', 
  upload.single('file'),
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const file = req.file;
      const csvText = file.buffer.toString('utf-8');
      
      // Parse CSV
      const { data, errors } = parse(csvText, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (header) => header.trim().toLowerCase()
      });
      
      if (errors.length > 0) {
        return res.status(400).json({
          error: 'CSV parsing errors',
          details: errors
        });
      }
      
      // Validate and import
      const results = {
        success: 0,
        failed: [],
        total: data.length
      };
      
      for (const row of data) {
        try {
          // Validate required fields
          if (!row.date || !row.hours || !row.project_id || !row.user_email) {
            throw new Error('Missing required fields');
          }
          
          // Find user by email
          const user = await prisma.user.findUnique({
            where: { email: row.user_email }
          });
          
          if (!user) {
            throw new Error(`User not found: ${row.user_email}`);
          }
          
          // Create time entry
          await prisma.timeEntry.create({
            data: {
              date: new Date(row.date),
              hours: parseFloat(row.hours),
              description: row.description || '',
              projectId: row.project_id,
              userId: user.id,
              hourlyRate: user.hourlyRate || 500, // Default rate
              totalCost: parseFloat(row.hours) * (user.hourlyRate || 500)
            }
          });
          
          results.success++;
        } catch (error) {
          results.failed.push({
            row: results.success + results.failed.length + 1,
            error: error.message,
            data: row
          });
        }
      }
      
      res.json(results);
    } catch (error) {
      handleApiError(error, res);
    }
  }
);

// Admin UI Component
// File: apps/web/app/dashboard/admin/import-hours/page.tsx
export function ImportHoursPage() {
  const [file, setFile] = useState(null);
  const [results, setResults] = useState(null);
  
  const handleImport = async () => {
    const formData = new FormData();
    formData.append('file', file);
    
    const response = await fetch('/api/admin/import-hours', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    setResults(data);
  };
  
  return (
    <Container className="py-4">
      <h2>Import Hours from e-regnskab</h2>
      
      <Card>
        <Card.Body>
          <Form>
            <Form.Group className="mb-3">
              <Form.Label>CSV File</Form.Label>
              <Form.Control
                type="file"
                accept=".csv"
                onChange={(e) => setFile(e.target.files[0])}
              />
              <Form.Text>
                Format: date, user_email, project_id, hours, description
              </Form.Text>
            </Form.Group>
            
            <Button onClick={handleImport} disabled={!file}>
              Import Hours
            </Button>
          </Form>
          
          {results && (
            <Alert variant={results.failed.length > 0 ? 'warning' : 'success'} className="mt-3">
              <h5>Import Results</h5>
              <p>Success: {results.success} / {results.total}</p>
              {results.failed.length > 0 && (
                <details>
                  <summary>Failed rows ({results.failed.length})</summary>
                  <pre>{JSON.stringify(results.failed, null, 2)}</pre>
                </details>
              )}
            </Alert>
          )}
        </Card.Body>
      </Card>
    </Container>
  );
}
```

### Story 5.2: Build the Stade Module
**Priority**: HIGH
**Estimated Time**: 2 days

#### Implementation:
```typescript
// File: apps/web/components/modules/StadeModule.tsx
import { useQuery } from '@tanstack/react-query';
import { Card, Table, Row, Col, Badge, Button } from 'react-bootstrap';
import { TrendingUp, TrendingDown, DollarSign } from 'lucide-react';

export function StadeModule({ projectId }) {
  const { data: stade, isLoading } = useQuery({
    queryKey: ['stade', projectId],
    queryFn: () => fetch(`/api/projects/${projectId}/stade`).then(r => r.json())
  });
  
  if (isLoading) return <div>Loading financial data...</div>;
  
  const variance = stade.totalIncome - stade.totalCost;
  const margin = (variance / stade.totalIncome) * 100;
  const isPositive = variance >= 0;
  
  return (
    <div>
      <Row className="mb-4">
        <Col md={8}>
          <h4>Stade - Economic Overview</h4>
        </Col>
        <Col md={4} className="text-end">
          <Button variant="outline-primary">
            Export to Excel
          </Button>
          <Button variant="primary" className="ms-2">
            Ready for Invoice
          </Button>
        </Col>
      </Row>
      
      {/* Summary Cards */}
      <Row className="mb-4">
        <Col md={3}>
          <Card>
            <Card.Body>
              <h6 className="text-muted">Contract Value</h6>
              <h4>{stade.contractValue.toLocaleString('da-DK')} kr</h4>
            </Card.Body>
          </Card>
        </Col>
        
        <Col md={3}>
          <Card>
            <Card.Body>
              <h6 className="text-muted">Extras (Aftalesedler)</h6>
              <h4>{stade.extrasValue.toLocaleString('da-DK')} kr</h4>
            </Card.Body>
          </Card>
        </Col>
        
        <Col md={3}>
          <Card>
            <Card.Body>
              <h6 className="text-muted">Total Costs</h6>
              <h4>{stade.totalCost.toLocaleString('da-DK')} kr</h4>
            </Card.Body>
          </Card>
        </Col>
        
        <Col md={3}>
          <Card bg={isPositive ? 'success' : 'danger'} text="white">
            <Card.Body>
              <h6>Variance</h6>
              <h4 className="d-flex align-items-center">
                {isPositive ? <TrendingUp /> : <TrendingDown />}
                {Math.abs(variance).toLocaleString('da-DK')} kr
              </h4>
              <small>Margin: {margin.toFixed(1)}%</small>
            </Card.Body>
          </Card>
        </Col>
      </Row>
      
      {/* Detailed Breakdown */}
      <Card>
        <Card.Header>
          <h5>Financial Breakdown</h5>
        </Card.Header>
        <Card.Body>
          <Table striped bordered>
            <thead>
              <tr>
                <th>Category</th>
                <th className="text-end">Amount (kr)</th>
                <th className="text-end">% of Total</th>
              </tr>
            </thead>
            <tbody>
              <tr className="table-success">
                <td colSpan={3}><strong>Income</strong></td>
              </tr>
              <tr>
                <td className="ps-4">Contract Value</td>
                <td className="text-end">{stade.contractValue.toLocaleString('da-DK')}</td>
                <td className="text-end">
                  {((stade.contractValue / stade.totalIncome) * 100).toFixed(1)}%
                </td>
              </tr>
              <tr>
                <td className="ps-4">Approved Aftalesedler</td>
                <td className="text-end">{stade.extrasValue.toLocaleString('da-DK')}</td>
                <td className="text-end">
                  {((stade.extrasValue / stade.totalIncome) * 100).toFixed(1)}%
                </td>
              </tr>
              <tr className="table-info">
                <td><strong>Total Income</strong></td>
                <td className="text-end"><strong>{stade.totalIncome.toLocaleString('da-DK')}</strong></td>
                <td className="text-end"><strong>100%</strong></td>
              </tr>
              
              <tr className="table-danger">
                <td colSpan={3}><strong>Costs</strong></td>
              </tr>
              <tr>
                <td className="ps-4">Materials</td>
                <td className="text-end">{stade.materialCost.toLocaleString('da-DK')}</td>
                <td className="text-end">
                  {((stade.materialCost / stade.totalCost) * 100).toFixed(1)}%
                </td>
              </tr>
              <tr>
                <td className="ps-4">Labor</td>
                <td className="text-end">{stade.laborCost.toLocaleString('da-DK')}</td>
                <td className="text-end">
                  {((stade.laborCost / stade.totalCost) * 100).toFixed(1)}%
                </td>
              </tr>
              <tr>
                <td className="ps-4">Subcontractors</td>
                <td className="text-end">{stade.subcontractorCost.toLocaleString('da-DK')}</td>
                <td className="text-end">
                  {((stade.subcontractorCost / stade.totalCost) * 100).toFixed(1)}%
                </td>
              </tr>
              <tr>
                <td className="ps-4">Equipment</td>
                <td className="text-end">{stade.equipmentCost.toLocaleString('da-DK')}</td>
                <td className="text-end">
                  {((stade.equipmentCost / stade.totalCost) * 100).toFixed(1)}%
                </td>
              </tr>
              <tr className="table-info">
                <td><strong>Total Costs</strong></td>
                <td className="text-end"><strong>{stade.totalCost.toLocaleString('da-DK')}</strong></td>
                <td className="text-end"><strong>100%</strong></td>
              </tr>
              
              <tr className={isPositive ? 'table-success' : 'table-danger'}>
                <td><strong>Net Result</strong></td>
                <td className="text-end">
                  <strong>{variance.toLocaleString('da-DK')}</strong>
                </td>
                <td className="text-end">
                  <strong>{margin.toFixed(1)}%</strong>
                </td>
              </tr>
            </tbody>
          </Table>
        </Card.Body>
      </Card>
    </div>
  );
}
```

---

## Epic 6: Scaling, Governance & Advanced AI

### Story 6.1: Role-Based Field Locking
**Priority**: MEDIUM
**Estimated Time**: 2 days

#### Implementation:
```typescript
// File: apps/api/src/middleware/field-security.ts
export function applyFieldSecurity(role: string, data: any, operation: 'read' | 'write') {
  const permissions = getRolePermissions(role);
  
  if (operation === 'read') {
    // Remove fields user cannot see
    const filtered = { ...data };
    permissions.hiddenFields.forEach(field => {
      delete filtered[field];
    });
    return filtered;
  } else {
    // Prevent writing to protected fields
    const filtered = { ...data };
    permissions.readOnlyFields.forEach(field => {
      delete filtered[field];
    });
    return filtered;
  }
}

function getRolePermissions(role: string) {
  const permissions = {
    ADMIN: {
      hiddenFields: [],
      readOnlyFields: []
    },
    MANAGER: {
      hiddenFields: ['internalCost'],
      readOnlyFields: ['contractValue']
    },
    USER: {
      hiddenFields: ['internalCost', 'margin', 'laborCost'],
      readOnlyFields: ['contractValue', 'status']
    }
  };
  
  return permissions[role] || permissions.USER;
}
```

### Story 6.2-6.3: AI Model Management
**Priority**: LOW
**Estimated Time**: 3 days

#### Model Registry Implementation:
```typescript
// File: apps/api/src/services/ai-model-registry.ts
export class AIModelRegistry {
  async getActiveModel(modelType: string) {
    return await prisma.aiModel.findFirst({
      where: {
        modelType,
        isActive: true
      }
    });
  }
  
  async runShadowModel(modelType: string, input: any) {
    const shadowModel = await prisma.aiModel.findFirst({
      where: {
        modelType,
        isShadow: true
      }
    });
    
    if (shadowModel) {
      // Run in background, don't wait
      this.processShadow(shadowModel, input).catch(console.error);
    }
  }
  
  private async processShadow(model: AIModel, input: any) {
    try {
      // Call AI service with shadow model
      const result = await callAIService(model.endpoint, input);
      
      // Save shadow results for comparison
      await prisma.shadowResult.create({
        data: {
          modelId: model.id,
          input: JSON.stringify(input),
          output: JSON.stringify(result),
          timestamp: new Date()
        }
      });
    } catch (error) {
      console.error('Shadow processing failed:', error);
    }
  }
  
  async rollback(modelType: string, version: string) {
    await prisma.$transaction([
      // Deactivate current
      prisma.aiModel.updateMany({
        where: { modelType, isActive: true },
        data: { isActive: false }
      }),
      // Activate previous version
      prisma.aiModel.update({
        where: { modelType_version: { modelType, version } },
        data: { isActive: true }
      })
    ]);
  }
}
```

---

## Testing Requirements

### Project Management Tests
```typescript
describe('Project Management', () => {
  it('should convert won case to project', async () => {
    const salesCase = await createTestSalesCase({ status: 'CLOSED_WON' });
    
    const response = await request(app)
      .post(`/api/sales-cases/${salesCase.id}/convert-to-project`)
      .expect(201);
    
    expect(response.body.salesCaseId).toBe(salesCase.id);
    expect(response.body.status).toBe('PLANNING');
    
    // Verify sales case is archived
    const updatedCase = await prisma.salesCase.findUnique({
      where: { id: salesCase.id }
    });
    expect(updatedCase.status).toBe('ARCHIVED');
  });
  
  it('should create aftaleseddel with line items', async () => {
    const project = await createTestProject();
    
    const aftaleseddel = {
      description: 'Extra work',
      items: [
        { description: 'Item 1', quantity: 2, unitPrice: 100 },
        { description: 'Item 2', quantity: 1, unitPrice: 200 }
      ]
    };
    
    const response = await request(app)
      .post(`/api/projects/${project.id}/aftalesedler`)
      .send(aftaleseddel)
      .expect(201);
    
    expect(response.body.totalAmount).toBe(400);
    expect(response.body.items).toHaveLength(2);
  });
});
```

### Financial Module Tests
```typescript
describe('Financial Tracking', () => {
  it('should calculate stade correctly', async () => {
    const project = await createTestProject();
    
    // Add test data
    await prisma.timeEntry.create({
      data: {
        projectId: project.id,
        userId: testUser.id,
        hours: 8,
        hourlyRate: 500,
        totalCost: 4000,
        date: new Date()
      }
    });
    
    const response = await request(app)
      .get(`/api/projects/${project.id}/stade`)
      .expect(200);
    
    expect(response.body.laborCost).toBe(4000);
    expect(response.body.variance).toBeDefined();
  });
  
  it('should import hours from CSV', async () => {
    const csv = `date,user_email,project_id,hours,description
2024-01-01,test@example.com,${testProject.id},8,Work done`;
    
    const response = await request(app)
      .post('/api/admin/import-hours')
      .attach('file', Buffer.from(csv), 'hours.csv')
      .expect(200);
    
    expect(response.body.success).toBe(1);
    expect(response.body.failed).toHaveLength(0);
  });
});
```

---

## Deployment Notes

### Database Migrations
```bash
# Epic 4 migrations
npx prisma migrate dev --name add_project_management_tables

# Epic 5 migrations
npx prisma migrate dev --name add_financial_tracking_tables

# Epic 6 migrations
npx prisma migrate dev --name add_governance_tables
```

### Environment Variables
```env
# Add to .env
RABBITMQ_HOST=localhost
MINIO_ENDPOINT=localhost:9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin

# PDF Generation
PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=false
PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
```

### Docker Services
```yaml
# Add to docker-compose.yml
services:
  chrome:
    image: browserless/chrome:latest
    ports:
      - "3001:3000"
    environment:
      - CONNECTION_TIMEOUT=60000
      - MAX_CONCURRENT_SESSIONS=10
```

---

## Success Metrics

### Epic 4 Completion
- ✅ Sales case to project conversion working
- ✅ Project workspace with tabbed interface
- ✅ Aftaleseddel CRUD with PDF generation
- ✅ QA module with touch-friendly UI
- ✅ QA report generation

### Epic 5 Completion
- ✅ CSV import for time entries
- ✅ Stade calculation with all cost categories
- ✅ Pump report parsing (can be mocked)
- ✅ Invoice trigger mechanism

### Epic 6 Completion
- ✅ Role-based field security
- ✅ AI model versioning and rollback
- ✅ Shadow mode for testing
- ✅ AI training sandbox (infrastructure)