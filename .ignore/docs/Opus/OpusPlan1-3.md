# OpusPlan 1-3: MVP Foundation Implementation Guide
## Epics 1-3: Foundation, AI Pipeline, and Interactive Estimation

## Executive Summary
This document provides a comprehensive implementation guide for the MVP of OL Gulve Project Manager, covering:
- **Epic 1**: Foundation & Sales Lead Management (Week 1)
- **Epic 2**: Core AI Processing Pipeline & Review (Weeks 2-3)
- **Epic 3**: Interactive Estimation & Quote Generation (Weeks 4-5)

The MVP establishes the core platform for floor plan project management with AI-driven document processing and quote generation capabilities.

## Current State Analysis

### ✅ Completed Components
```typescript
// Already implemented and tested:
- Nx monorepo structure with Next.js and Express.js
- PostgreSQL with Prisma ORM (comprehensive schema)
- NextAuth.js authentication with database sessions
- Docker infrastructure (PostgreSQL, PgBouncer, RabbitMQ, MinIO)
- Basic lead management API endpoints (POST, GET /api/leads)
- Lead UI components (LeadForm, LeadModal)
- Test infrastructure with Jest
```

### 🚧 Partially Implemented
```typescript
// Needs completion:
- Lead editing functionality (UI exists, needs backend)
- Document upload system (schema exists, needs implementation)
- Error handling middleware (partial implementation)
- CI/CD pipeline (basic GitHub Actions exists)
```

### ❌ Not Started
```typescript
// To be implemented:
- AI processing pipeline
- Interactive floor plan editor
- Quote generation system
- Low-confidence inbox
- Estimation interface
```

---

## Epic 1: Foundation & Sales Lead Management

### Story 1.1: Bootstrap Application & Create First Lead API ✅
**Status**: COMPLETED

### Story 1.2: Build UI for User Login & Lead Creation/Viewing 🚧
**Status**: PARTIALLY COMPLETE

#### Remaining Tasks:
```typescript
// 1. Complete BFF API proxy endpoints
// File: apps/api/src/routes/leads.ts
export const leadRouter = Router();

// Add missing endpoints
leadRouter.get('/leads/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const lead = await prisma.lead.findUnique({
      where: { id },
      include: { assignee: true, creator: true }
    });
    
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }
    
    res.json(lead);
  } catch (error) {
    handleApiError(error, res);
  }
});

// 2. Fix LeadModal component
// File: apps/web/app/dashboard/sales-leads/components/LeadModal.tsx
import { useState } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { useMutation, useQueryClient } from '@tanstack/react-query';

export function LeadModal({ show, onHide, lead = null }) {
  const queryClient = useQueryClient();
  const isEditing = !!lead;
  
  const mutation = useMutation({
    mutationFn: async (data) => {
      const url = isEditing 
        ? `/api/leads/${lead.id}`
        : '/api/leads';
      const method = isEditing ? 'PUT' : 'POST';
      
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      
      if (!response.ok) throw new Error('Failed to save lead');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['leads']);
      onHide();
    }
  });
  
  // Form implementation...
}
```

### Story 1.3: Add Lead Editing & Status Updates
**Priority**: HIGH
**Estimated Time**: 2 days

#### Implementation Tasks:

##### 1. Backend API Endpoints
```typescript
// File: apps/api/src/routes/leads.ts
leadRouter.put('/leads/:id', validateRequest(updateLeadSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    
    // Validate status transition
    const currentLead = await prisma.lead.findUnique({ where: { id } });
    if (!isValidStatusTransition(currentLead.status, updates.status)) {
      return res.status(400).json({ 
        error: 'Invalid status transition' 
      });
    }
    
    const updated = await prisma.lead.update({
      where: { id },
      data: {
        ...updates,
        updatedAt: new Date()
      }
    });
    
    // Log status change
    if (currentLead.status !== updates.status) {
      await prisma.leadStatusHistory.create({
        data: {
          leadId: id,
          fromStatus: currentLead.status,
          toStatus: updates.status,
          changedBy: req.user.id
        }
      });
    }
    
    res.json(updated);
  } catch (error) {
    handleApiError(error, res);
  }
});

// Status validation helper
function isValidStatusTransition(from: LeadStatus, to: LeadStatus): boolean {
  const transitions = {
    NEW: ['CONTACTED', 'CLOSED_LOST'],
    CONTACTED: ['QUALIFIED', 'CLOSED_LOST'],
    QUALIFIED: ['PROPOSAL', 'CLOSED_LOST'],
    PROPOSAL: ['NEGOTIATION', 'CLOSED_LOST'],
    NEGOTIATION: ['CLOSED_WON', 'CLOSED_LOST'],
    CLOSED_WON: [],
    CLOSED_LOST: []
  };
  
  return transitions[from]?.includes(to) ?? false;
}
```

##### 2. Frontend Lead Details Page
```typescript
// File: apps/web/app/dashboard/sales-leads/[id]/page.tsx
'use client';

import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Container, Card, Form, Button, Badge } from 'react-bootstrap';
import { useState } from 'react';

export default function LeadDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  
  const { data: lead, isLoading } = useQuery({
    queryKey: ['lead', id],
    queryFn: () => fetch(`/api/leads/${id}`).then(r => r.json())
  });
  
  const updateMutation = useMutation({
    mutationFn: (updates) => 
      fetch(`/api/leads/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      }).then(r => r.json()),
    onSuccess: () => {
      setIsEditing(false);
      queryClient.invalidateQueries(['lead', id]);
    }
  });
  
  if (isLoading) return <div>Loading...</div>;
  
  return (
    <Container className="py-4">
      <Card>
        <Card.Header className="d-flex justify-content-between">
          <h3>Lead Details</h3>
          <Button 
            variant={isEditing ? "success" : "primary"}
            onClick={() => isEditing ? handleSave() : setIsEditing(true)}
          >
            {isEditing ? 'Save' : 'Edit'}
          </Button>
        </Card.Header>
        <Card.Body>
          {/* Lead form fields */}
          <Form>
            <Form.Group className="mb-3">
              <Form.Label>Status</Form.Label>
              <Form.Select 
                value={lead.status}
                onChange={(e) => handleStatusChange(e.target.value)}
                disabled={!isEditing}
              >
                {getValidNextStatuses(lead.status).map(status => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </Form.Select>
            </Form.Group>
            {/* Other fields... */}
          </Form>
        </Card.Body>
      </Card>
    </Container>
  );
}
```

### Story 1.4: Harden Foundation & Finalize CI/CD
**Priority**: HIGH
**Estimated Time**: 2 days

#### Implementation Tasks:

##### 1. Enhanced CI/CD Pipeline
```yaml
# File: .github/workflows/ci.yml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: test
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run linting
        run: npx nx run-many --target=lint --all
      
      - name: Run tests with coverage
        run: npx nx run-many --target=test --all --coverage
        env:
          DATABASE_URL: postgresql://postgres:test@localhost:5432/test
      
      - name: Upload coverage
        uses: codecov/codecov-action@v3
        with:
          files: ./coverage/lcov.info

  build:
    needs: lint-and-test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build applications
        run: npx nx run-many --target=build --all --prod
      
      - name: Build Docker images
        run: |
          docker build -t olgulve/web:${{ github.sha }} -f apps/web/Dockerfile .
          docker build -t olgulve/api:${{ github.sha }} -f apps/api/Dockerfile .
      
      - name: Push to registry
        if: success()
        run: |
          echo ${{ secrets.DOCKER_PASSWORD }} | docker login -u ${{ secrets.DOCKER_USERNAME }} --password-stdin
          docker push olgulve/web:${{ github.sha }}
          docker push olgulve/api:${{ github.sha }}
```

##### 2. Shared Type Library
```typescript
// File: libs/shared/types/src/index.ts
export interface Lead {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  company?: string;
  status: LeadStatus;
  source?: LeadSource;
  estimatedValue?: number;
  notes?: string;
  assigneeId?: string;
  creatorId: string;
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
  hasMore: boolean;
}
```

---

## Epic 2: Core AI Processing Pipeline & Review

### Story 2.1: File Upload & Basic Plan Viewer UI
**Priority**: HIGH
**Estimated Time**: 3 days

#### Implementation Tasks:

##### 1. Document Upload API
```typescript
// File: apps/api/src/routes/documents.ts
import multer from 'multer';
import { Router } from 'express';
import { minioClient } from '../lib/minio';
import { publishMessage } from '../lib/rabbitmq';

const upload = multer({ 
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  }
});

export const documentRouter = Router();

documentRouter.post('/projects/:projectId/documents', 
  upload.single('file'), 
  async (req, res) => {
    try {
      const { projectId } = req.params;
      const file = req.file;
      
      // Upload to MinIO
      const objectName = `${projectId}/${Date.now()}-${file.originalname}`;
      await minioClient.putObject(
        'raw-pdfs',
        objectName,
        file.buffer,
        file.size,
        { 'Content-Type': file.mimetype }
      );
      
      // Save to database
      const document = await prisma.document.create({
        data: {
          projectId,
          filename: objectName,
          originalName: file.originalname,
          mimeType: file.mimetype,
          fileSize: file.size,
          status: 'PENDING',
          uploadPath: `raw-pdfs/${objectName}`
        }
      });
      
      // Publish to queue for processing
      await publishMessage('pdf.uploaded', {
        documentId: document.id,
        projectId,
        path: objectName
      });
      
      res.status(201).json(document);
    } catch (error) {
      handleApiError(error, res);
    }
  }
);
```

##### 2. Plan Viewer Component
```typescript
// File: apps/web/components/PlanViewer.tsx
import { useState, useEffect } from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { useQuery } from '@tanstack/react-query';

interface PlanViewerProps {
  documentId: string;
  onRoomSelect?: (roomId: string) => void;
}

export function PlanViewer({ documentId, onRoomSelect }: PlanViewerProps) {
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [overlays, setOverlays] = useState({ rooms: [], objects: [] });
  
  // Fetch document and processed images
  const { data: document } = useQuery({
    queryKey: ['document', documentId],
    queryFn: async () => {
      const response = await fetch(`/api/documents/${documentId}`);
      return response.json();
    }
  });
  
  // Fetch AI results
  const { data: aiResults } = useQuery({
    queryKey: ['ai-results', documentId],
    queryFn: async () => {
      const [rooms, objects] = await Promise.all([
        fetch(`/api/documents/${documentId}/rooms`).then(r => r.json()),
        fetch(`/api/documents/${documentId}/objects`).then(r => r.json())
      ]);
      return { rooms, objects };
    },
    enabled: document?.status === 'COMPLETED'
  });
  
  return (
    <div className="plan-viewer">
      <TransformWrapper
        initialScale={1}
        minScale={0.5}
        maxScale={4}
        centerOnInit
      >
        <TransformComponent>
          <div className="canvas-container">
            {document?.processedImages?.map((image, index) => (
              <div key={index} className="page-container">
                <img src={image.url} alt={`Page ${index + 1}`} />
                
                {/* Room overlays */}
                <svg className="overlay-svg">
                  {aiResults?.rooms?.map(room => (
                    <polygon
                      key={room.id}
                      points={room.polygon}
                      className={`room-polygon ${selectedRoom?.id === room.id ? 'selected' : ''}`}
                      onClick={() => handleRoomClick(room)}
                    />
                  ))}
                  
                  {/* Door/Window markers */}
                  {aiResults?.objects?.map(obj => (
                    <rect
                      key={obj.id}
                      x={obj.bbox.x}
                      y={obj.bbox.y}
                      width={obj.bbox.width}
                      height={obj.bbox.height}
                      className={`object-marker ${obj.type}`}
                    />
                  ))}
                </svg>
              </div>
            ))}
          </div>
        </TransformComponent>
      </TransformWrapper>
      
      {/* Properties panel */}
      {selectedRoom && (
        <div className="properties-panel">
          <h4>{selectedRoom.name || 'Unnamed Room'}</h4>
          <p>Area: {selectedRoom.area} m²</p>
          <p>Confidence: {(selectedRoom.confidence * 100).toFixed(1)}%</p>
        </div>
      )}
    </div>
  );
}
```

### Story 2.2-2.4: AI Processing Pipeline
**Priority**: HIGH
**Estimated Time**: 5 days

#### Python AI Worker Template
```python
# File: apps/ai-services/src/base_worker.py
import pika
import json
import logging
from abc import ABC, abstractmethod
from minio import Minio
import os

class BaseWorker(ABC):
    def __init__(self, queue_name: str, worker_name: str):
        self.queue_name = queue_name
        self.worker_name = worker_name
        self.setup_logging()
        self.setup_connections()
    
    def setup_logging(self):
        logging.basicConfig(
            level=logging.INFO,
            format=f'[{self.worker_name}] %(asctime)s - %(message)s'
        )
        self.logger = logging.getLogger(self.worker_name)
    
    def setup_connections(self):
        # RabbitMQ connection
        self.rabbit_conn = pika.BlockingConnection(
            pika.ConnectionParameters(os.getenv('RABBITMQ_HOST', 'localhost'))
        )
        self.channel = self.rabbit_conn.channel()
        self.channel.queue_declare(queue=self.queue_name, durable=True)
        
        # MinIO connection
        self.minio_client = Minio(
            os.getenv('MINIO_ENDPOINT', 'localhost:9000'),
            access_key=os.getenv('MINIO_ACCESS_KEY'),
            secret_key=os.getenv('MINIO_SECRET_KEY'),
            secure=False
        )
    
    @abstractmethod
    def process(self, message: dict) -> dict:
        """Process the message and return results"""
        pass
    
    def callback(self, ch, method, properties, body):
        try:
            message = json.loads(body)
            self.logger.info(f"Processing document {message.get('documentId')}")
            
            # Process the message
            result = self.process(message)
            
            # Send results to API
            self.send_results(result)
            
            # Acknowledge message
            ch.basic_ack(delivery_tag=method.delivery_tag)
            
        except Exception as e:
            self.logger.error(f"Error processing: {e}")
            # Reject and requeue
            ch.basic_nack(delivery_tag=method.delivery_tag, requeue=True)
    
    def send_results(self, result: dict):
        """Send results back to the API"""
        import requests
        api_url = os.getenv('API_URL', 'http://localhost:3333')
        endpoint = f"{api_url}/ai-results"
        
        response = requests.post(endpoint, json=result)
        response.raise_for_status()
    
    def start(self):
        self.logger.info(f"Starting {self.worker_name}...")
        self.channel.basic_consume(
            queue=self.queue_name,
            on_message_callback=self.callback
        )
        self.channel.start_consuming()

# File: apps/ai-services/src/preprocessor.py
from base_worker import BaseWorker
import pdf2image
import io

class PreprocessorWorker(BaseWorker):
    def __init__(self):
        super().__init__('pdf.uploaded', 'Preprocessor')
    
    def process(self, message: dict) -> dict:
        document_id = message['documentId']
        pdf_path = message['path']
        
        # Download PDF from MinIO
        pdf_data = self.minio_client.get_object('raw-pdfs', pdf_path)
        
        # Convert to images
        images = pdf2image.convert_from_bytes(pdf_data.read())
        
        # Upload images back to MinIO
        image_urls = []
        for i, image in enumerate(images):
            img_buffer = io.BytesIO()
            image.save(img_buffer, format='PNG')
            img_buffer.seek(0)
            
            img_name = f"{document_id}/page_{i}.png"
            self.minio_client.put_object(
                'processed-images',
                img_name,
                img_buffer,
                len(img_buffer.getvalue())
            )
            image_urls.append(img_name)
        
        # Publish next message
        self.channel.basic_publish(
            exchange='',
            routing_key='images.ready',
            body=json.dumps({
                'documentId': document_id,
                'images': image_urls
            })
        )
        
        return {
            'documentId': document_id,
            'status': 'preprocessed',
            'imageCount': len(images)
        }

if __name__ == '__main__':
    worker = PreprocessorWorker()
    worker.start()
```

### Story 2.5: Low-Confidence Inbox
**Priority**: MEDIUM
**Estimated Time**: 2 days

#### Implementation:
```typescript
// File: apps/web/app/dashboard/inbox/page.tsx
'use client';

import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Container, Card, Button, Badge, Row, Col } from 'react-bootstrap';

interface LowConfidenceItem {
  id: string;
  documentId: string;
  type: 'room' | 'object';
  confidence: number;
  data: any;
  status: 'pending' | 'approved' | 'rejected';
}

export default function InboxPage() {
  const [selectedItem, setSelectedItem] = useState<LowConfidenceItem | null>(null);
  
  const { data: items = [] } = useQuery({
    queryKey: ['inbox-items'],
    queryFn: () => fetch('/api/inbox').then(r => r.json())
  });
  
  const reviewMutation = useMutation({
    mutationFn: ({ id, action, corrections }) => 
      fetch(`/api/inbox/${id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, corrections })
      }),
    onSuccess: () => {
      queryClient.invalidateQueries(['inbox-items']);
      setSelectedItem(null);
    }
  });
  
  const pendingItems = items.filter(i => i.status === 'pending');
  
  return (
    <Container className="py-4">
      <h2>Low Confidence Inbox ({pendingItems.length} items)</h2>
      
      <Row>
        <Col md={4}>
          <Card>
            <Card.Header>Items for Review</Card.Header>
            <Card.Body className="p-0">
              <div className="list-group list-group-flush">
                {pendingItems.map(item => (
                  <button
                    key={item.id}
                    className={`list-group-item list-group-item-action ${
                      selectedItem?.id === item.id ? 'active' : ''
                    }`}
                    onClick={() => setSelectedItem(item)}
                  >
                    <div className="d-flex justify-content-between">
                      <span>{item.type === 'room' ? '🏠' : '🚪'} {item.type}</span>
                      <Badge bg="warning">
                        {(item.confidence * 100).toFixed(0)}%
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            </Card.Body>
          </Card>
        </Col>
        
        <Col md={8}>
          {selectedItem && (
            <Card>
              <Card.Header>Review Item</Card.Header>
              <Card.Body>
                <PlanViewer 
                  documentId={selectedItem.documentId}
                  highlightItem={selectedItem}
                />
                
                <div className="mt-3">
                  <Button 
                    variant="success"
                    onClick={() => reviewMutation.mutate({ 
                      id: selectedItem.id, 
                      action: 'approve' 
                    })}
                  >
                    Approve
                  </Button>
                  {' '}
                  <Button 
                    variant="danger"
                    onClick={() => reviewMutation.mutate({ 
                      id: selectedItem.id, 
                      action: 'reject' 
                    })}
                  >
                    Reject
                  </Button>
                  {' '}
                  <Button 
                    variant="warning"
                    onClick={() => handleCorrect()}
                  >
                    Correct
                  </Button>
                </div>
              </Card.Body>
            </Card>
          )}
        </Col>
      </Row>
    </Container>
  );
}
```

---

## Epic 3: Interactive Estimation & Quote Generation

### Story 3.1: Implement Interactive Editing
**Priority**: HIGH
**Estimated Time**: 4 days

#### Canvas Editor Implementation:
```typescript
// File: apps/web/components/FloorPlanEditor.tsx
import { useEffect, useRef, useState } from 'react';
import { fabric } from 'fabric';
import { Button, ButtonGroup } from 'react-bootstrap';
import { useMutation } from '@tanstack/react-query';

interface FloorPlanEditorProps {
  documentId: string;
  rooms: Room[];
  objects: DetectedObject[];
  onUpdate: () => void;
}

export function FloorPlanEditor({ 
  documentId, 
  rooms, 
  objects, 
  onUpdate 
}: FloorPlanEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvas, setCanvas] = useState<fabric.Canvas | null>(null);
  const [mode, setMode] = useState<'select' | 'draw'>('select');
  const [selectedObject, setSelectedObject] = useState(null);
  
  // Initialize Fabric.js canvas
  useEffect(() => {
    if (!canvasRef.current) return;
    
    const fabricCanvas = new fabric.Canvas(canvasRef.current, {
      width: 1200,
      height: 800,
      selection: true
    });
    
    // Load background image
    fabric.Image.fromURL(`/api/documents/${documentId}/image`, (img) => {
      fabricCanvas.setBackgroundImage(img, fabricCanvas.renderAll.bind(fabricCanvas));
    });
    
    // Add existing rooms
    rooms.forEach(room => {
      const polygon = new fabric.Polygon(room.points, {
        fill: 'rgba(100, 150, 200, 0.3)',
        stroke: '#2196F3',
        strokeWidth: 2,
        selectable: true,
        hasControls: true,
        hasBorders: true,
        transparentCorners: false,
        cornerColor: '#2196F3',
        cornerSize: 8,
        id: room.id,
        type: 'room'
      });
      
      fabricCanvas.add(polygon);
    });
    
    // Add event listeners
    fabricCanvas.on('object:modified', handleObjectModified);
    fabricCanvas.on('selection:created', (e) => setSelectedObject(e.selected[0]));
    fabricCanvas.on('selection:cleared', () => setSelectedObject(null));
    
    setCanvas(fabricCanvas);
    
    return () => {
      fabricCanvas.dispose();
    };
  }, [documentId]);
  
  // API mutation for updates
  const updateMutation = useMutation({
    mutationFn: async ({ type, id, data }) => {
      const endpoint = type === 'room' 
        ? `/api/rooms/${id}`
        : `/api/objects/${id}`;
      
      return fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    },
    onSuccess: onUpdate
  });
  
  // Debounced update handler
  const handleObjectModified = useDebounce((e) => {
    const obj = e.target;
    
    if (obj.type === 'room') {
      const points = obj.getCoords();
      const area = calculatePolygonArea(points);
      
      updateMutation.mutate({
        type: 'room',
        id: obj.id,
        data: { points, area }
      });
      
      // Update area display
      updateAreaDisplay(obj.id, area);
    }
  }, 500);
  
  // Drawing mode for new rooms
  const startDrawingMode = () => {
    if (!canvas) return;
    
    const points = [];
    let polygon = null;
    
    canvas.on('mouse:down', (o) => {
      const pointer = canvas.getPointer(o.e);
      points.push(pointer);
      
      if (points.length === 1) {
        // Start drawing
        polygon = new fabric.Polygon(points, {
          fill: 'rgba(100, 200, 100, 0.3)',
          stroke: '#4CAF50',
          strokeWidth: 2,
          selectable: false
        });
        canvas.add(polygon);
      } else {
        // Update polygon
        polygon.set({ points });
        canvas.renderAll();
      }
    });
    
    canvas.on('mouse:dblclick', () => {
      // Finish drawing
      if (points.length > 2) {
        createNewRoom(points);
      }
      canvas.off('mouse:down');
      canvas.off('mouse:dblclick');
      setMode('select');
    });
  };
  
  const deleteSelected = () => {
    if (!canvas || !selectedObject) return;
    
    if (confirm('Delete this object?')) {
      canvas.remove(selectedObject);
      
      updateMutation.mutate({
        type: selectedObject.type,
        id: selectedObject.id,
        data: { deleted: true }
      });
    }
  };
  
  return (
    <div className="editor-container">
      <div className="toolbar">
        <ButtonGroup>
          <Button 
            variant={mode === 'select' ? 'primary' : 'outline-primary'}
            onClick={() => setMode('select')}
          >
            Select
          </Button>
          <Button 
            variant={mode === 'draw' ? 'primary' : 'outline-primary'}
            onClick={() => {
              setMode('draw');
              startDrawingMode();
            }}
          >
            Draw Room
          </Button>
        </ButtonGroup>
        
        <Button 
          variant="danger" 
          onClick={deleteSelected}
          disabled={!selectedObject}
        >
          Delete
        </Button>
        
        <Button variant="outline-secondary" onClick={handleUndo}>
          Undo
        </Button>
        
        <Button variant="outline-secondary" onClick={handleRedo}>
          Redo
        </Button>
      </div>
      
      <canvas ref={canvasRef} />
      
      {selectedObject && (
        <div className="properties-panel">
          <h5>Properties</h5>
          <p>Type: {selectedObject.type}</p>
          {selectedObject.type === 'room' && (
            <>
              <p>Area: <span id={`area-${selectedObject.id}`}>
                {calculatePolygonArea(selectedObject.getCoords())} m²
              </span></p>
              <input 
                type="text" 
                placeholder="Room name"
                defaultValue={selectedObject.name}
                onChange={(e) => handleNameChange(selectedObject.id, e.target.value)}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Helper functions
function calculatePolygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  return Math.abs(area / 2) * 0.01; // Convert to m²
}

function useDebounce(fn, delay) {
  const timeoutRef = useRef(null);
  
  return (...args) => {
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => fn(...args), delay);
  };
}
```

### Story 3.2: Build the Estimation Interface
**Priority**: HIGH
**Estimated Time**: 3 days

#### Implementation:
```typescript
// File: apps/web/app/dashboard/estimation/page.tsx
'use client';

import { useState, useMemo } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Container, Table, Form, Badge, Card } from 'react-bootstrap';
import Select from 'react-select';

export default function EstimationPage({ projectId }) {
  const [specifications, setSpecifications] = useState({});
  
  // Fetch rooms and pricebook
  const { data: rooms = [] } = useQuery({
    queryKey: ['rooms', projectId],
    queryFn: () => fetch(`/api/projects/${projectId}/rooms`).then(r => r.json())
  });
  
  const { data: pricebook = [] } = useQuery({
    queryKey: ['pricebook'],
    queryFn: () => fetch('/api/pricebook').then(r => r.json())
  });
  
  // Save specifications
  const saveMutation = useMutation({
    mutationFn: (specs) => 
      fetch(`/api/projects/${projectId}/specifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(specs)
      })
  });
  
  // Calculate totals
  const totals = useMemo(() => {
    let grandTotal = 0;
    const roomTotals = {};
    
    rooms.forEach(room => {
      const specs = specifications[room.id] || [];
      const roomTotal = specs.reduce((sum, spec) => {
        const item = pricebook.find(p => p.id === spec.itemId);
        return sum + (item?.price || 0) * room.area;
      }, 0);
      
      roomTotals[room.id] = roomTotal;
      grandTotal += roomTotal;
    });
    
    return { roomTotals, grandTotal };
  }, [rooms, specifications, pricebook]);
  
  const handleSpecChange = (roomId, selectedItems) => {
    setSpecifications(prev => ({
      ...prev,
      [roomId]: selectedItems
    }));
    
    // Auto-save after change
    saveMutation.mutate({
      roomId,
      items: selectedItems
    });
  };
  
  const pricebookOptions = pricebook.map(item => ({
    value: item.id,
    label: `${item.name} - ${item.price} kr/m²`,
    price: item.price,
    category: item.category
  }));
  
  return (
    <Container className="py-4">
      <h2>Project Estimation</h2>
      
      <Card className="mb-4">
        <Card.Body>
          <h5>Total Project Value</h5>
          <h3 className="text-primary">
            {totals.grandTotal.toLocaleString('da-DK')} kr
          </h3>
        </Card.Body>
      </Card>
      
      <Table striped bordered hover>
        <thead>
          <tr>
            <th>Room</th>
            <th>Area (m²)</th>
            <th>Subfloor Systems</th>
            <th>Price/m²</th>
            <th>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {rooms.map(room => (
            <tr key={room.id}>
              <td>
                <strong>{room.name || `Room ${room.id}`}</strong>
                {room.confidence < 0.8 && (
                  <Badge bg="warning" className="ms-2">
                    Low Confidence
                  </Badge>
                )}
              </td>
              <td>{room.area.toFixed(2)}</td>
              <td style={{ width: '40%' }}>
                <Select
                  isMulti
                  options={pricebookOptions}
                  value={specifications[room.id] || []}
                  onChange={(selected) => handleSpecChange(room.id, selected)}
                  placeholder="Select materials..."
                  className="basic-multi-select"
                  classNamePrefix="select"
                />
              </td>
              <td>
                {specifications[room.id]?.reduce((sum, spec) => 
                  sum + spec.price, 0
                ) || 0} kr/m²
              </td>
              <td>
                <strong>
                  {(totals.roomTotals[room.id] || 0).toLocaleString('da-DK')} kr
                </strong>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={4}>Grand Total</th>
            <th>{totals.grandTotal.toLocaleString('da-DK')} kr</th>
          </tr>
        </tfoot>
      </Table>
    </Container>
  );
}
```

### Story 3.3-3.4: Quote Generation
**Priority**: HIGH
**Estimated Time**: 3 days

#### PDF Generation Service:
```typescript
// File: apps/api/src/services/pdf-generator.ts
import puppeteer from 'puppeteer';
import handlebars from 'handlebars';
import fs from 'fs/promises';
import path from 'path';

export class PDFGenerator {
  private browser: puppeteer.Browser;
  
  async initialize() {
    this.browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
  }
  
  async generateQuote(data: QuoteData): Promise<Buffer> {
    // Load template
    const templatePath = path.join(__dirname, '../templates/quote.hbs');
    const templateSource = await fs.readFile(templatePath, 'utf-8');
    const template = handlebars.compile(templateSource);
    
    // Generate HTML
    const html = template({
      ...data,
      generatedDate: new Date().toLocaleDateString('da-DK'),
      validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        .toLocaleDateString('da-DK')
    });
    
    // Create PDF
    const page = await this.browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20mm',
        right: '20mm',
        bottom: '20mm',
        left: '20mm'
      }
    });
    
    await page.close();
    return pdf;
  }
  
  async cleanup() {
    if (this.browser) {
      await this.browser.close();
    }
  }
}

// Quote template (quote.hbs)
const quoteTemplate = `
<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; }
    .header { background: #1976d2; color: white; padding: 20px; }
    .logo { font-size: 24px; font-weight: bold; }
    .client-info { margin: 20px 0; }
    .room-table { width: 100%; border-collapse: collapse; }
    .room-table th { background: #f5f5f5; padding: 10px; text-align: left; }
    .room-table td { padding: 10px; border-bottom: 1px solid #ddd; }
    .total-row { font-weight: bold; font-size: 18px; }
    .footer { margin-top: 40px; padding: 20px; background: #f5f5f5; }
  </style>
</head>
<body>
  <div class="header">
    <div class="logo">OL Gulve ApS</div>
    <div>Tilbud #{{quoteNumber}}</div>
  </div>
  
  <div class="client-info">
    <h2>{{clientName}}</h2>
    <p>{{clientAddress}}</p>
    <p>Projekt: {{projectName}}</p>
  </div>
  
  <table class="room-table">
    <thead>
      <tr>
        <th>Rum</th>
        <th>Areal (m²)</th>
        <th>Materialer</th>
        <th>Pris/m²</th>
        <th>Subtotal</th>
      </tr>
    </thead>
    <tbody>
      {{#each rooms}}
      <tr>
        <td>{{name}}</td>
        <td>{{area}}</td>
        <td>
          {{#each materials}}
          <div>{{name}}</div>
          {{/each}}
        </td>
        <td>{{pricePerSqm}} kr</td>
        <td>{{subtotal}} kr</td>
      </tr>
      {{/each}}
    </tbody>
    <tfoot>
      <tr class="total-row">
        <td colspan="4">Total ekskl. moms</td>
        <td>{{totalExVat}} kr</td>
      </tr>
      <tr>
        <td colspan="4">Moms (25%)</td>
        <td>{{vat}} kr</td>
      </tr>
      <tr class="total-row">
        <td colspan="4">Total inkl. moms</td>
        <td>{{totalIncVat}} kr</td>
      </tr>
    </tfoot>
  </table>
  
  <div class="footer">
    <p>Tilbuddet er gældende til: {{validUntil}}</p>
    <p>Ved accept, kontakt os på tlf: 12 34 56 78</p>
  </div>
</body>
</html>
`;

// API endpoint
app.post('/api/projects/:id/generate-quote', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Fetch all project data
    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        salesCase: true,
        rooms: {
          include: {
            specifications: {
              include: { pricebookItem: true }
            }
          }
        }
      }
    });
    
    // Prepare data for template
    const quoteData = {
      quoteNumber: `Q-${Date.now()}`,
      clientName: project.salesCase.clientName,
      clientAddress: project.address,
      projectName: project.name,
      rooms: project.rooms.map(room => ({
        name: room.name,
        area: room.area,
        materials: room.specifications.map(s => s.pricebookItem),
        pricePerSqm: room.specifications.reduce((sum, s) => 
          sum + s.pricebookItem.price, 0
        ),
        subtotal: room.area * room.specifications.reduce((sum, s) => 
          sum + s.pricebookItem.price, 0
        )
      })),
      totalExVat: calculateTotal(project.rooms),
      vat: calculateTotal(project.rooms) * 0.25,
      totalIncVat: calculateTotal(project.rooms) * 1.25
    };
    
    // Generate PDF
    const pdfGenerator = new PDFGenerator();
    await pdfGenerator.initialize();
    const pdfBuffer = await pdfGenerator.generateQuote(quoteData);
    await pdfGenerator.cleanup();
    
    // Save to database
    const quote = await prisma.quote.create({
      data: {
        projectId: id,
        documentPath: `quotes/${id}-${Date.now()}.pdf`,
        totalAmount: quoteData.totalIncVat,
        status: 'DRAFT'
      }
    });
    
    // Upload to MinIO
    await minioClient.putObject(
      'quotes',
      quote.documentPath,
      pdfBuffer
    );
    
    res.json({ 
      success: true, 
      quoteId: quote.id,
      downloadUrl: `/api/quotes/${quote.id}/download`
    });
    
  } catch (error) {
    handleApiError(error, res);
  }
});
```

---

## Testing Strategy

### Unit Tests
```typescript
// File: apps/api/src/routes/leads.test.ts
describe('Lead API', () => {
  it('should create a new lead', async () => {
    const lead = {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      status: 'NEW'
    };
    
    const response = await request(app)
      .post('/api/leads')
      .send(lead)
      .expect(201);
    
    expect(response.body).toMatchObject(lead);
    expect(response.body.id).toBeDefined();
  });
  
  it('should validate status transitions', async () => {
    const lead = await createTestLead({ status: 'NEW' });
    
    // Valid transition
    await request(app)
      .put(`/api/leads/${lead.id}`)
      .send({ status: 'CONTACTED' })
      .expect(200);
    
    // Invalid transition
    await request(app)
      .put(`/api/leads/${lead.id}`)
      .send({ status: 'CLOSED_WON' })
      .expect(400);
  });
});
```

### Integration Tests
```typescript
// File: apps/web/e2e/lead-workflow.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Lead Management Workflow', () => {
  test('complete lead lifecycle', async ({ page }) => {
    // Login
    await page.goto('/auth/signin');
    await page.fill('[name="email"]', 'test@example.com');
    await page.fill('[name="password"]', 'password');
    await page.click('button[type="submit"]');
    
    // Create lead
    await page.goto('/dashboard/sales-leads');
    await page.click('button:has-text("New Lead")');
    await page.fill('[name="firstName"]', 'Test');
    await page.fill('[name="lastName"]', 'Lead');
    await page.fill('[name="email"]', 'test.lead@example.com');
    await page.click('button:has-text("Save")');
    
    // Verify creation
    await expect(page.locator('text=Test Lead')).toBeVisible();
    
    // Update status
    await page.click('text=Test Lead');
    await page.selectOption('select[name="status"]', 'CONTACTED');
    await page.click('button:has-text("Save")');
    
    // Verify update
    await expect(page.locator('text=CONTACTED')).toBeVisible();
  });
});
```

---

## Deployment Checklist

### Pre-Deployment
- [ ] All tests passing (>80% coverage)
- [ ] Database migrations tested
- [ ] Environment variables configured
- [ ] Docker images built and tested
- [ ] API documentation updated
- [ ] Security scan completed

### Deployment Steps
```bash
# 1. Build and test
npm run test:all
npm run build:all

# 2. Build Docker images
docker build -t olgulve/web:latest -f apps/web/Dockerfile .
docker build -t olgulve/api:latest -f apps/api/Dockerfile .

# 3. Run migrations
docker-compose exec api npx prisma migrate deploy

# 4. Deploy
docker-compose up -d --scale api=2

# 5. Verify
curl http://localhost:3000/health
curl http://localhost:3333/health
```

### Post-Deployment
- [ ] Smoke tests passing
- [ ] Monitoring alerts configured
- [ ] Backup verified
- [ ] Documentation updated
- [ ] Team notified

---

## Success Metrics

### MVP Completion Criteria
- ✅ Complete lead management system with CRUD operations
- ✅ Working document upload and processing pipeline
- ✅ AI processing (can be mocked initially)
- ✅ Interactive floor plan editor with room editing
- ✅ Estimation interface with pricebook
- ✅ Quote PDF generation
- ✅ 80% test coverage on critical paths
- ✅ Deployment-ready with CI/CD

### Performance Targets
- API response time: <200ms for CRUD operations
- File upload: Handle up to 50MB PDFs
- Canvas rendering: 60fps for editing operations
- Quote generation: <5 seconds for complex projects
- AI processing: <30 seconds per page (mocked: instant)

### Quality Metrics
- Zero critical security vulnerabilities
- <1% error rate in production
- 99.9% uptime during business hours
- All user stories passing acceptance criteria