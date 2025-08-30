# OpusPlan 10-11: Strategic Automation & Collaboration
## Epics 10-11: Advanced Automation and Hyper-Collaboration Features

## Executive Summary
This document covers the most advanced features for strategic business automation:
- **Epic 10**: Strategic Growth & Automation (Week 12-13)
- **Epic 11**: Hyper-Automation & Collaboration (Week 14-15)

These epics leverage collected data and AI to provide strategic advantages through intelligent automation.

---

## Epic 10: Strategic Growth & Automation

### Story 10.1: Implement Adaptive Scheduling AI
**Priority**: HIGH
**Estimated Time**: 3 days

#### Vehicle Routing Problem Implementation:
```typescript
// File: apps/ai-services/src/scheduler/vrp-solver.py
import numpy as np
from ortools.constraint_solver import routing_enums_pb2
from ortools.constraint_solver import pywrapcp
import json
import requests
from typing import List, Dict, Tuple

class AdaptiveScheduler:
    def __init__(self, api_url: str):
        self.api_url = api_url
        
    def create_schedule(self, date_range: Dict) -> Dict:
        """Create optimized schedule for crews and equipment"""
        
        # Fetch data from API
        projects = self.fetch_active_projects(date_range)
        crews = self.fetch_available_crews()
        equipment = self.fetch_equipment()
        
        # Build distance matrix
        distance_matrix = self.build_distance_matrix(projects)
        
        # Create routing model
        solution = self.solve_vrp(
            distance_matrix,
            projects,
            crews,
            equipment
        )
        
        # Format solution
        schedule = self.format_schedule(solution, projects, crews)
        
        return schedule
    
    def build_distance_matrix(self, projects: List[Dict]) -> np.ndarray:
        """Calculate travel times between all project locations"""
        
        n = len(projects) + 1  # +1 for depot
        matrix = np.zeros((n, n))
        
        # Add depot location
        locations = [{'lat': 55.6761, 'lng': 12.5683}]  # Copenhagen depot
        locations.extend([p['location'] for p in projects])
        
        for i in range(n):
            for j in range(n):
                if i != j:
                    matrix[i][j] = self.calculate_travel_time(
                        locations[i],
                        locations[j]
                    )
        
        return matrix
    
    def solve_vrp(self, 
                  distance_matrix: np.ndarray,
                  projects: List[Dict],
                  crews: List[Dict],
                  equipment: List[Dict]) -> Dict:
        """Solve Vehicle Routing Problem using OR-Tools"""
        
        # Create routing index manager
        manager = pywrapcp.RoutingIndexManager(
            len(distance_matrix),
            len(crews),
            0  # depot index
        )
        
        # Create routing model
        routing = pywrapcp.RoutingModel(manager)
        
        # Create distance callback
        def distance_callback(from_index, to_index):
            from_node = manager.IndexToNode(from_index)
            to_node = manager.IndexToNode(to_index)
            return int(distance_matrix[from_node][to_node])
        
        transit_callback_index = routing.RegisterTransitCallback(distance_callback)
        routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)
        
        # Add capacity constraints (crew can handle limited m² per day)
        def demand_callback(from_index):
            from_node = manager.IndexToNode(from_index)
            if from_node == 0:
                return 0
            return projects[from_node - 1]['area']
        
        demand_callback_index = routing.RegisterUnaryTransitCallback(demand_callback)
        
        routing.AddDimensionWithVehicleCapacity(
            demand_callback_index,
            0,  # null capacity slack
            [crew['daily_capacity'] for crew in crews],  # vehicle capacities
            True,  # start cumul to zero
            'Capacity'
        )
        
        # Add time windows
        time_dimension = routing.GetDimensionOrDie('Capacity')
        for project_idx, project in enumerate(projects):
            index = manager.NodeToIndex(project_idx + 1)
            time_dimension.CumulVar(index).SetRange(
                project['earliest_start'],
                project['latest_start']
            )
        
        # Set search parameters
        search_parameters = pywrapcp.DefaultRoutingSearchParameters()
        search_parameters.first_solution_strategy = (
            routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
        )
        search_parameters.local_search_metaheuristic = (
            routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
        )
        search_parameters.time_limit.FromSeconds(30)
        
        # Solve
        solution = routing.SolveWithParameters(search_parameters)
        
        return self.extract_solution(manager, routing, solution, crews)
    
    def extract_solution(self, manager, routing, solution, crews) -> Dict:
        """Extract solution into readable format"""
        
        routes = {}
        for vehicle_id in range(len(crews)):
            index = routing.Start(vehicle_id)
            route = []
            
            while not routing.IsEnd(index):
                node_index = manager.IndexToNode(index)
                if node_index > 0:  # Skip depot
                    route.append(node_index - 1)
                index = solution.Value(routing.NextVar(index))
            
            routes[crews[vehicle_id]['id']] = route
        
        return {
            'routes': routes,
            'total_distance': solution.ObjectiveValue(),
            'optimization_time': 30
        }
    
    def format_schedule(self, 
                       solution: Dict,
                       projects: List[Dict],
                       crews: List[Dict]) -> Dict:
        """Format solution into calendar events"""
        
        events = []
        
        for crew_id, project_indices in solution['routes'].items():
            crew = next(c for c in crews if c['id'] == crew_id)
            current_time = 8 * 60  # Start at 8 AM
            
            for proj_idx in project_indices:
                project = projects[proj_idx]
                
                # Calculate duration based on area and crew efficiency
                duration = (project['area'] / crew['efficiency']) * 60
                
                events.append({
                    'id': f"{crew_id}-{project['id']}",
                    'title': f"{crew['name']} - {project['name']}",
                    'start': self.minutes_to_time(current_time),
                    'end': self.minutes_to_time(current_time + duration),
                    'resourceId': crew_id,
                    'projectId': project['id'],
                    'color': crew['color']
                })
                
                current_time += duration + 30  # Add travel time
        
        return {
            'events': events,
            'totalDistance': solution['total_distance'],
            'utilizationRate': self.calculate_utilization(events, crews)
        }

# TypeScript Frontend Component
// File: apps/web/components/ScheduleOptimizer.tsx
import { useState } from 'react';
import { Calendar, momentLocalizer } from 'react-big-calendar';
import moment from 'moment';
import { useMutation } from '@tanstack/react-query';
import { Card, Button, Alert, Row, Col } from 'react-bootstrap';
import 'react-big-calendar/lib/css/react-big-calendar.css';

const localizer = momentLocalizer(moment);

export function ScheduleOptimizer() {
  const [events, setEvents] = useState([]);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [optimization, setOptimization] = useState(null);
  
  const optimizeMutation = useMutation({
    mutationFn: (dateRange) => 
      fetch('/api/schedule/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dateRange)
      }).then(r => r.json()),
    onSuccess: (data) => {
      setEvents(data.events);
      setOptimization(data);
    }
  });
  
  const confirmSchedule = async () => {
    await fetch('/api/schedule/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events })
    });
    
    toast.success('Schedule confirmed and sent to crews');
  };
  
  const handleEventMove = ({ event, start, end }) => {
    // Allow manual adjustments
    setEvents(events.map(e => 
      e.id === event.id 
        ? { ...e, start, end }
        : e
    ));
  };
  
  return (
    <Container className="py-4">
      <h2>Adaptive Schedule Optimizer</h2>
      
      <Row className="mb-4">
        <Col md={8}>
          <Card>
            <Card.Body>
              <div className="d-flex justify-content-between mb-3">
                <h5>Schedule Calendar</h5>
                <div>
                  <Button 
                    variant="primary"
                    onClick={() => optimizeMutation.mutate({
                      start: moment(selectedDate).startOf('week').toDate(),
                      end: moment(selectedDate).endOf('week').toDate()
                    })}
                  >
                    Optimize Schedule
                  </Button>
                  {' '}
                  <Button 
                    variant="success"
                    onClick={confirmSchedule}
                    disabled={events.length === 0}
                  >
                    Confirm & Send
                  </Button>
                </div>
              </div>
              
              <Calendar
                localizer={localizer}
                events={events}
                startAccessor="start"
                endAccessor="end"
                style={{ height: 600 }}
                onEventDrop={handleEventMove}
                onEventResize={handleEventMove}
                draggableAccessor={() => true}
                resizable
                views={['week', 'day']}
                defaultView="week"
                resources={crews}
                resourceIdAccessor="id"
                resourceTitleAccessor="name"
              />
            </Card.Body>
          </Card>
        </Col>
        
        <Col md={4}>
          {optimization && (
            <Card>
              <Card.Header>
                <h5>Optimization Results</h5>
              </Card.Header>
              <Card.Body>
                <div className="mb-3">
                  <strong>Total Travel Time:</strong>
                  <p>{Math.round(optimization.totalDistance / 60)} hours</p>
                </div>
                
                <div className="mb-3">
                  <strong>Utilization Rate:</strong>
                  <ProgressBar 
                    now={optimization.utilizationRate} 
                    label={`${optimization.utilizationRate}%`}
                    variant={optimization.utilizationRate > 80 ? 'success' : 'warning'}
                  />
                </div>
                
                <div className="mb-3">
                  <strong>Crews Assigned:</strong>
                  <ul>
                    {Object.entries(optimization.crewAssignments).map(([crew, projects]) => (
                      <li key={crew}>
                        {crew}: {projects.length} projects
                      </li>
                    ))}
                  </ul>
                </div>
                
                <Alert variant="info">
                  <small>
                    Schedule optimized to minimize travel time while respecting 
                    crew capacity and project time windows.
                  </small>
                </Alert>
              </Card.Body>
            </Card>
          )}
        </Col>
      </Row>
    </Container>
  );
}
```

### Story 10.2: Auto-Generation of Method Statements
**Priority**: MEDIUM
**Estimated Time**: 1 day

#### Document Template Engine:
```typescript
// File: apps/api/src/services/document-generator.ts
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import fs from 'fs/promises';
import path from 'path';

export class DocumentGenerator {
  async generateMethodStatement(projectId: string): Promise<Buffer> {
    // Fetch project data
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        rooms: {
          include: {
            specifications: {
              include: { pricebookItem: true }
            }
          }
        },
        salesCase: true,
        documents: true
      }
    });
    
    // Load template
    const templatePath = path.join(
      __dirname,
      '../templates/method-statement.docx'
    );
    const templateContent = await fs.readFile(templatePath, 'binary');
    
    // Prepare data
    const data = {
      project_name: project.name,
      client_name: project.salesCase.clientName,
      address: project.address,
      start_date: project.startDate.toLocaleDateString('da-DK'),
      end_date: project.endDate.toLocaleDateString('da-DK'),
      
      // Scope of work
      total_area: project.rooms.reduce((sum, r) => sum + r.area, 0),
      room_count: project.rooms.length,
      rooms: project.rooms.map(room => ({
        name: room.name,
        area: room.area,
        materials: room.specifications.map(s => s.pricebookItem.name).join(', ')
      })),
      
      // Materials list
      materials: this.aggregateMaterials(project.rooms),
      
      // Work methodology
      preparation_steps: [
        'Site inspection and measurement verification',
        'Protection of existing surfaces',
        'Substrate preparation and priming'
      ],
      
      installation_steps: [
        'Material acclimatization (24-48 hours)',
        'Subfloor installation as per manufacturer specifications',
        'Quality control checks at each stage'
      ],
      
      // Safety measures
      safety_equipment: [
        'Personal protective equipment (PPE)',
        'Dust extraction systems',
        'First aid kit on site'
      ],
      
      // Quality control
      quality_checks: [
        'Moisture content testing',
        'Level tolerance verification',
        'Final inspection with client'
      ]
    };
    
    // Generate document
    const zip = new PizZip(templateContent);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true
    });
    
    doc.setData(data);
    doc.render();
    
    const buffer = doc.getZip().generate({
      type: 'nodebuffer',
      compression: 'DEFLATE'
    });
    
    return buffer;
  }
  
  private aggregateMaterials(rooms: any[]) {
    const materials = new Map();
    
    for (const room of rooms) {
      for (const spec of room.specifications) {
        const item = spec.pricebookItem;
        const quantity = room.area * spec.quantity;
        
        if (materials.has(item.id)) {
          materials.get(item.id).quantity += quantity;
        } else {
          materials.set(item.id, {
            name: item.name,
            unit: item.unit,
            quantity
          });
        }
      }
    }
    
    return Array.from(materials.values());
  }
}
```

### Story 10.3: Predictive Risk Alerts
**Priority**: HIGH
**Estimated Time**: 2 days

#### Risk Prediction Engine:
```typescript
// File: apps/api/src/services/risk-predictor.ts
import * as tf from '@tensorflow/tfjs-node';

export class RiskPredictor {
  private model: tf.LayersModel;
  
  async initialize() {
    // Load pre-trained model or create new one
    try {
      this.model = await tf.loadLayersModel('file://./models/risk-model/model.json');
    } catch {
      this.model = this.createModel();
    }
  }
  
  private createModel() {
    const model = tf.sequential({
      layers: [
        tf.layers.dense({ inputShape: [10], units: 64, activation: 'relu' }),
        tf.layers.dropout({ rate: 0.2 }),
        tf.layers.dense({ units: 32, activation: 'relu' }),
        tf.layers.dense({ units: 3, activation: 'softmax' }) // Low, Medium, High risk
      ]
    });
    
    model.compile({
      optimizer: 'adam',
      loss: 'categoricalCrossentropy',
      metrics: ['accuracy']
    });
    
    return model;
  }
  
  async predictProjectRisk(projectId: string): Promise<RiskAssessment> {
    const features = await this.extractFeatures(projectId);
    const prediction = this.model.predict(tf.tensor2d([features])) as tf.Tensor;
    const probabilities = await prediction.data();
    
    const riskLevel = this.getRiskLevel(probabilities);
    const factors = await this.identifyRiskFactors(projectId, features);
    
    return {
      projectId,
      riskLevel,
      probability: Math.max(...probabilities),
      factors,
      recommendations: this.generateRecommendations(factors)
    };
  }
  
  private async extractFeatures(projectId: string): Promise<number[]> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        qaEntries: true,
        timeEntries: true,
        aftalesedler: true
      }
    });
    
    const now = Date.now();
    const projectDuration = project.endDate.getTime() - project.startDate.getTime();
    const elapsed = now - project.startDate.getTime();
    const progressRate = elapsed / projectDuration;
    
    // Calculate feature vector
    return [
      progressRate,                                    // Time progress
      this.calculateCompletionRate(project),          // Work completion
      this.calculateCostOverrun(project),             // Cost variance
      this.calculateScheduleVariance(project),        // Schedule variance
      project.aftalesedler.length / 10,               // Change order frequency
      this.calculateQualityScore(project),            // Quality metrics
      this.calculateResourceUtilization(project),     // Resource usage
      this.calculateMaterialVariance(project),        // Material consumption
      this.getWeatherImpact(),                        // External factors
      this.getSeasonalFactor()                        // Seasonal impact
    ];
  }
  
  private calculateCompletionRate(project: any): number {
    const totalArea = project.rooms?.reduce((sum, r) => sum + r.area, 0) || 1;
    const completedArea = project.qaEntries?.reduce((sum, e) => 
      sum + parseFloat(e.areaCompleted || 0), 0
    ) || 0;
    
    return completedArea / totalArea;
  }
  
  private calculateCostOverrun(project: any): number {
    const budgetedCost = project.contractValue || 0;
    const actualCost = project.timeEntries?.reduce((sum, e) => 
      sum + e.totalCost, 0
    ) || 0;
    
    return (actualCost - budgetedCost) / budgetedCost;
  }
  
  private async identifyRiskFactors(projectId: string, features: number[]): Promise<RiskFactor[]> {
    const factors = [];
    
    if (features[2] > 0.1) { // Cost overrun > 10%
      factors.push({
        type: 'COST_OVERRUN',
        severity: 'HIGH',
        value: features[2],
        description: 'Project costs exceeding budget by ' + (features[2] * 100).toFixed(1) + '%'
      });
    }
    
    if (features[0] > 0.8 && features[1] < 0.7) { // Behind schedule
      factors.push({
        type: 'SCHEDULE_DELAY',
        severity: 'HIGH',
        value: features[0] - features[1],
        description: 'Project behind schedule - only ' + (features[1] * 100).toFixed(1) + '% complete'
      });
    }
    
    if (features[5] < 0.8) { // Quality issues
      factors.push({
        type: 'QUALITY_CONCERN',
        severity: 'MEDIUM',
        value: features[5],
        description: 'Quality score below threshold'
      });
    }
    
    return factors;
  }
  
  private generateRecommendations(factors: RiskFactor[]): string[] {
    const recommendations = [];
    
    for (const factor of factors) {
      switch (factor.type) {
        case 'COST_OVERRUN':
          recommendations.push('Review and control material usage');
          recommendations.push('Optimize crew allocation');
          break;
        case 'SCHEDULE_DELAY':
          recommendations.push('Consider adding additional crews');
          recommendations.push('Review and streamline work processes');
          break;
        case 'QUALITY_CONCERN':
          recommendations.push('Increase QA inspections');
          recommendations.push('Provide additional training to crews');
          break;
      }
    }
    
    return recommendations;
  }
}

// Scheduled Risk Analysis Job
export class RiskAnalysisJob {
  async run() {
    const predictor = new RiskPredictor();
    await predictor.initialize();
    
    // Get all active projects
    const projects = await prisma.project.findMany({
      where: { status: 'IN_PROGRESS' }
    });
    
    for (const project of projects) {
      const assessment = await predictor.predictProjectRisk(project.id);
      
      if (assessment.riskLevel === 'HIGH') {
        // Create alert
        await prisma.alert.create({
          data: {
            projectId: project.id,
            type: 'RISK_ALERT',
            severity: 'HIGH',
            title: 'High Risk Detected',
            message: `Project ${project.name} has high risk factors`,
            details: JSON.stringify(assessment),
            status: 'UNREAD'
          }
        });
        
        // Send notification
        await notificationService.send({
          to: project.managerId,
          subject: 'High Risk Alert',
          body: `Project ${project.name} requires immediate attention`,
          data: assessment
        });
      }
    }
  }
}
```

### Story 10.4-10.8: Additional Strategic Features
**Priority**: MEDIUM
**Estimated Time**: 5 days

#### Compliance & Advanced Analytics:
```typescript
// File: apps/api/src/services/compliance-manager.ts
export class ComplianceManager {
  async createComplianceChecklist(projectId: string, type: string) {
    const template = await this.getChecklistTemplate(type);
    
    const checklist = await prisma.complianceChecklist.create({
      data: {
        projectId,
        type,
        items: {
          create: template.items.map(item => ({
            description: item.description,
            required: item.required,
            category: item.category,
            status: 'PENDING'
          }))
        }
      }
    });
    
    return checklist;
  }
  
  async lockForCompliance(projectId: string, reason: string) {
    await prisma.project.update({
      where: { id: projectId },
      data: {
        status: 'COMPLIANCE_HOLD',
        complianceLock: {
          create: {
            reason,
            lockedBy: getCurrentUser().id,
            lockedAt: new Date()
          }
        }
      }
    });
    
    // Notify stakeholders
    await this.notifyComplianceLock(projectId, reason);
  }
}

// Cost Driver Analysis
export class CostAnalyzer {
  async analyzeCostDrivers(projectId: string) {
    const data = await this.collectProjectData(projectId);
    
    // Perform regression analysis
    const factors = [
      { name: 'Labor', impact: 0, data: [] },
      { name: 'Materials', impact: 0, data: [] },
      { name: 'Equipment', impact: 0, data: [] },
      { name: 'Subcontractors', impact: 0, data: [] },
      { name: 'Overhead', impact: 0, data: [] }
    ];
    
    // Calculate correlation with total cost
    for (const factor of factors) {
      factor.impact = this.calculateCorrelation(
        factor.data,
        data.totalCosts
      );
    }
    
    // Sort by impact
    factors.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
    
    return {
      topDrivers: factors.slice(0, 3),
      analysis: this.generateAnalysis(factors),
      recommendations: this.generateCostRecommendations(factors)
    };
  }
}
```

---

## Epic 11: Hyper-Automation & Collaboration

### Story 11.1: Automated Project Closeout
**Priority**: HIGH
**Estimated Time**: 2 days

#### Closeout Automation Service:
```typescript
// File: apps/api/src/services/project-closeout.ts
import archiver from 'archiver';
import { Dropbox } from 'dropbox';

export class ProjectCloseoutService {
  private dropbox: Dropbox;
  
  constructor() {
    this.dropbox = new Dropbox({
      accessToken: process.env.DROPBOX_ACCESS_TOKEN
    });
  }
  
  async executeCloseout(projectId: string) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        documents: true,
        qaEntries: true,
        aftalesedler: true
      }
    });
    
    try {
      // Step 1: Generate final documents
      const documents = await this.generateFinalDocuments(project);
      
      // Step 2: Create archive
      const archive = await this.createProjectArchive(project, documents);
      
      // Step 3: Upload to Dropbox
      const dropboxPath = await this.uploadToDropbox(project, archive);
      
      // Step 4: Archive project data
      await this.archiveProjectData(projectId);
      
      // Step 5: Send notifications
      await this.sendCloseoutNotifications(project, dropboxPath);
      
      // Log completion
      await prisma.projectCloseout.create({
        data: {
          projectId,
          completedAt: new Date(),
          archivePath: dropboxPath,
          documents: JSON.stringify(documents.map(d => d.name))
        }
      });
      
      return {
        success: true,
        archivePath: dropboxPath,
        documentsGenerated: documents.length
      };
    } catch (error) {
      await prisma.closeoutError.create({
        data: {
          projectId,
          error: error.message,
          stack: error.stack
        }
      });
      
      throw error;
    }
  }
  
  private async generateFinalDocuments(project: any) {
    const documents = [];
    
    // Generate final Stade
    const stadeGenerator = new StadeReportGenerator();
    const stadePdf = await stadeGenerator.generate(project.id);
    documents.push({
      name: 'final-stade.pdf',
      buffer: stadePdf
    });
    
    // Generate QA summary
    const qaGenerator = new QAReportGenerator();
    const qaReport = await qaGenerator.generateSummary(project.id);
    documents.push({
      name: 'qa-summary.pdf',
      buffer: qaReport
    });
    
    // Generate project summary
    const summaryGenerator = new ProjectSummaryGenerator();
    const summary = await summaryGenerator.generate(project);
    documents.push({
      name: 'project-summary.pdf',
      buffer: summary
    });
    
    return documents;
  }
  
  private async createProjectArchive(project: any, documents: any[]) {
    return new Promise<Buffer>((resolve, reject) => {
      const archive = archiver('zip', {
        zlib: { level: 9 }
      });
      
      const chunks = [];
      archive.on('data', chunk => chunks.push(chunk));
      archive.on('end', () => resolve(Buffer.concat(chunks)));
      archive.on('error', reject);
      
      // Add documents
      for (const doc of documents) {
        archive.append(doc.buffer, { name: doc.name });
      }
      
      // Add project files from MinIO
      for (const file of project.documents) {
        const stream = await minioClient.getObject('documents', file.uploadPath);
        archive.append(stream, { name: `documents/${file.filename}` });
      }
      
      // Add photos
      const photos = await prisma.qaPhoto.findMany({
        where: { projectId: project.id }
      });
      
      for (const photo of photos) {
        const stream = await minioClient.getObject('photos', photo.path);
        archive.append(stream, { name: `photos/${photo.filename}` });
      }
      
      archive.finalize();
    });
  }
  
  private async uploadToDropbox(project: any, archive: Buffer) {
    const date = new Date().toISOString().split('T')[0];
    const path = `/Projects/${project.name}/Archive_${date}.zip`;
    
    const response = await this.dropbox.filesUpload({
      path,
      contents: archive,
      mode: 'add',
      autorename: true
    });
    
    return response.result.path_display;
  }
  
  private async archiveProjectData(projectId: string) {
    await prisma.$transaction([
      // Mark project as archived
      prisma.project.update({
        where: { id: projectId },
        data: { status: 'ARCHIVED' }
      }),
      
      // Lock all related data
      prisma.document.updateMany({
        where: { projectId },
        data: { status: 'ARCHIVED' }
      }),
      
      prisma.qaEntry.updateMany({
        where: { projectId },
        data: { status: 'ARCHIVED' }
      })
    ]);
  }
}
```

### Story 11.2: Internal Knowledge Base
**Priority**: MEDIUM
**Estimated Time**: 2 days

#### Knowledge Base Implementation:
```typescript
// File: apps/web/components/KnowledgeBase.tsx
import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import SimpleMDE from 'react-simplemde-editor';
import { Container, Row, Col, Card, Form, Button, Badge } from 'react-bootstrap';
import 'easymde/dist/easymde.min.css';

export function KnowledgeBase() {
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  const { data: articles = [] } = useQuery({
    queryKey: ['kb-articles', searchQuery],
    queryFn: () => 
      fetch(`/api/kb/search?q=${searchQuery}`).then(r => r.json())
  });
  
  const { data: categories } = useQuery({
    queryKey: ['kb-categories'],
    queryFn: () => fetch('/api/kb/categories').then(r => r.json())
  });
  
  const saveMutation = useMutation({
    mutationFn: (article) => 
      fetch(`/api/kb/articles/${article.id || ''}`, {
        method: article.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(article)
      }),
    onSuccess: () => {
      queryClient.invalidateQueries(['kb-articles']);
      setIsEditing(false);
    }
  });
  
  return (
    <Container fluid className="py-4">
      <Row>
        {/* Sidebar */}
        <Col md={3}>
          <Card>
            <Card.Header>
              <Form.Control
                type="search"
                placeholder="Search knowledge base..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </Card.Header>
            <Card.Body className="p-0">
              {/* Categories */}
              <div className="p-3">
                <h6>Categories</h6>
                {categories?.map(cat => (
                  <Badge 
                    key={cat.id}
                    bg="secondary"
                    className="me-1 mb-1 cursor-pointer"
                    onClick={() => setSearchQuery(cat.name)}
                  >
                    {cat.name} ({cat.count})
                  </Badge>
                ))}
              </div>
              
              {/* Article List */}
              <div className="list-group list-group-flush">
                {articles.map(article => (
                  <button
                    key={article.id}
                    className={`list-group-item list-group-item-action ${
                      selectedArticle?.id === article.id ? 'active' : ''
                    }`}
                    onClick={() => setSelectedArticle(article)}
                  >
                    <div className="d-flex justify-content-between">
                      <strong>{article.title}</strong>
                      {article.isPinned && <Badge bg="warning">Pinned</Badge>}
                    </div>
                    <small className="text-muted">
                      {article.author.name} • {new Date(article.updatedAt).toLocaleDateString()}
                    </small>
                  </button>
                ))}
              </div>
            </Card.Body>
          </Card>
        </Col>
        
        {/* Content */}
        <Col md={9}>
          {selectedArticle ? (
            <Card>
              <Card.Header>
                <div className="d-flex justify-content-between">
                  <h3>{selectedArticle.title}</h3>
                  <div>
                    <Button 
                      variant="outline-primary"
                      onClick={() => setIsEditing(!isEditing)}
                    >
                      {isEditing ? 'Cancel' : 'Edit'}
                    </Button>
                  </div>
                </div>
              </Card.Header>
              <Card.Body>
                {isEditing ? (
                  <ArticleEditor 
                    article={selectedArticle}
                    onSave={(data) => saveMutation.mutate(data)}
                  />
                ) : (
                  <ArticleViewer article={selectedArticle} />
                )}
              </Card.Body>
            </Card>
          ) : (
            <Card>
              <Card.Body className="text-center py-5">
                <h4>Welcome to the Knowledge Base</h4>
                <p>Select an article from the left or create a new one</p>
                <Button onClick={() => {
                  setSelectedArticle({ title: '', content: '' });
                  setIsEditing(true);
                }}>
                  Create New Article
                </Button>
              </Card.Body>
            </Card>
          )}
        </Col>
      </Row>
    </Container>
  );
}

function ArticleViewer({ article }) {
  return (
    <div className="article-content">
      <div className="mb-3">
        {article.tags?.map(tag => (
          <Badge key={tag} bg="info" className="me-1">
            {tag}
          </Badge>
        ))}
      </div>
      
      <ReactMarkdown>{article.content}</ReactMarkdown>
      
      <hr />
      
      <div className="text-muted">
        <small>
          Last updated by {article.author.name} on{' '}
          {new Date(article.updatedAt).toLocaleString()}
        </small>
      </div>
    </div>
  );
}

function ArticleEditor({ article, onSave }) {
  const [formData, setFormData] = useState(article);
  
  return (
    <Form onSubmit={(e) => {
      e.preventDefault();
      onSave(formData);
    }}>
      <Form.Group className="mb-3">
        <Form.Label>Title</Form.Label>
        <Form.Control
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          required
        />
      </Form.Group>
      
      <Form.Group className="mb-3">
        <Form.Label>Tags</Form.Label>
        <Form.Control
          value={formData.tags?.join(', ') || ''}
          onChange={(e) => setFormData({ 
            ...formData, 
            tags: e.target.value.split(',').map(t => t.trim()) 
          })}
          placeholder="tag1, tag2, tag3"
        />
      </Form.Group>
      
      <Form.Group className="mb-3">
        <Form.Label>Content</Form.Label>
        <SimpleMDE
          value={formData.content}
          onChange={(value) => setFormData({ ...formData, content: value })}
          options={{
            spellChecker: false,
            autosave: {
              enabled: true,
              uniqueId: `kb-article-${article.id}`,
              delay: 1000
            }
          }}
        />
      </Form.Group>
      
      <Button type="submit" variant="primary">
        Save Article
      </Button>
    </Form>
  );
}
```

### Story 11.3-11.7: Advanced Collaboration
**Priority**: LOW
**Estimated Time**: 5 days

#### @Mentions and Notifications:
```typescript
// File: apps/api/src/services/collaboration.ts
export class CollaborationService {
  async processMentions(text: string, contextId: string, contextType: string) {
    const mentionRegex = /@(\w+)/g;
    const mentions = [];
    let match;
    
    while ((match = mentionRegex.exec(text)) !== null) {
      const username = match[1];
      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { username },
            { name: { contains: username, mode: 'insensitive' } }
          ]
        }
      });
      
      if (user) {
        mentions.push(user);
        
        // Create notification
        await prisma.notification.create({
          data: {
            userId: user.id,
            type: 'MENTION',
            title: `You were mentioned in a ${contextType}`,
            message: text.substring(Math.max(0, match.index - 50), match.index + 50),
            contextId,
            contextType,
            status: 'UNREAD'
          }
        });
        
        // Send real-time notification
        await this.sendRealtimeNotification(user.id, {
          type: 'mention',
          from: getCurrentUser().name,
          context: contextType,
          preview: text.substring(0, 100)
        });
      }
    }
    
    return mentions;
  }
  
  async tagExpert(projectId: string, expertise: string) {
    // Find experts based on past performance
    const experts = await prisma.$queryRaw`
      SELECT 
        u.id,
        u.name,
        COUNT(DISTINCT p.id) as project_count,
        AVG(p.quality_score) as avg_quality
      FROM users u
      JOIN projects p ON p.user_id = u.id
      WHERE p.tags @> ARRAY[${expertise}]
        AND p.status = 'COMPLETED'
        AND p.quality_score > 0.8
      GROUP BY u.id, u.name
      ORDER BY avg_quality DESC, project_count DESC
      LIMIT 5
    `;
    
    return experts;
  }
}

// Calendar Sync
export class CalendarSyncService {
  async syncWithOutlook(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { outlookAuth: true }
    });
    
    if (!user.outlookAuth) {
      throw new Error('Outlook not connected');
    }
    
    const client = Client.init({
      authProvider: (done) => {
        done(null, user.outlookAuth.accessToken);
      }
    });
    
    // Get user's projects
    const projects = await prisma.project.findMany({
      where: {
        OR: [
          { userId },
          { team: { some: { userId } } }
        ]
      }
    });
    
    // Sync each project as calendar event
    for (const project of projects) {
      const event = {
        subject: `Project: ${project.name}`,
        body: {
          contentType: 'HTML',
          content: `<p>${project.description}</p>`
        },
        start: {
          dateTime: project.startDate.toISOString(),
          timeZone: 'Europe/Copenhagen'
        },
        end: {
          dateTime: project.endDate.toISOString(),
          timeZone: 'Europe/Copenhagen'
        },
        location: {
          displayName: project.address
        }
      };
      
      await client.api('/me/events').post(event);
    }
  }
}

// AI Chat Assistant
export class AIAssistant {
  async processQuery(query: string, context: any) {
    // Analyze query intent
    const intent = await this.classifyIntent(query);
    
    switch (intent) {
      case 'PROJECT_STATUS':
        return await this.getProjectStatus(context.projectId);
        
      case 'FIND_EXPERT':
        return await this.findExpert(query);
        
      case 'GENERATE_REPORT':
        return await this.generateReport(context);
        
      case 'SCHEDULE_HELP':
        return await this.provideSchedulingHelp(query);
        
      default:
        return await this.generalAssistance(query);
    }
  }
  
  private async classifyIntent(query: string) {
    const intents = {
      PROJECT_STATUS: ['status', 'progress', 'how is', 'update'],
      FIND_EXPERT: ['expert', 'who knows', 'specialist', 'help with'],
      GENERATE_REPORT: ['report', 'generate', 'create document'],
      SCHEDULE_HELP: ['schedule', 'when', 'available', 'book']
    };
    
    for (const [intent, keywords] of Object.entries(intents)) {
      if (keywords.some(keyword => query.toLowerCase().includes(keyword))) {
        return intent;
      }
    }
    
    return 'GENERAL';
  }
}
```

---

## Integration Testing

### Automation Tests
```typescript
describe('Strategic Automation', () => {
  describe('Adaptive Scheduling', () => {
    it('should optimize crew routes', async () => {
      const projects = await createTestProjects(10);
      const crews = await createTestCrews(3);
      
      const schedule = await schedulerService.optimize({
        projects,
        crews,
        dateRange: { start: new Date(), end: addDays(new Date(), 7) }
      });
      
      expect(schedule.utilizationRate).toBeGreaterThan(0.7);
      expect(schedule.totalDistance).toBeLessThan(1000); // km
    });
  });
  
  describe('Risk Prediction', () => {
    it('should identify high-risk projects', async () => {
      const project = await createTestProject({
        progress: 0.8,
        completion: 0.4,
        costOverrun: 0.2
      });
      
      const assessment = await riskPredictor.predict(project.id);
      
      expect(assessment.riskLevel).toBe('HIGH');
      expect(assessment.factors).toContainEqual(
        expect.objectContaining({ type: 'SCHEDULE_DELAY' })
      );
    });
  });
});

describe('Collaboration', () => {
  describe('Project Closeout', () => {
    it('should complete full closeout routine', async () => {
      const project = await createCompletedProject();
      
      const result = await closeoutService.execute(project.id);
      
      expect(result.success).toBe(true);
      expect(result.archivePath).toContain('Dropbox');
      
      // Verify project is archived
      const archived = await prisma.project.findUnique({
        where: { id: project.id }
      });
      expect(archived.status).toBe('ARCHIVED');
    });
  });
  
  describe('Knowledge Base', () => {
    it('should search articles with full-text search', async () => {
      await createTestArticle({ 
        title: 'Floor Preparation Guide',
        content: 'Best practices for subfloor preparation...'
      });
      
      const results = await kbService.search('subfloor');
      
      expect(results).toHaveLength(1);
      expect(results[0].title).toContain('Floor Preparation');
    });
  });
});
```

---

## Performance Considerations

### Schedule Optimization Caching
```typescript
class ScheduleCache {
  private cache = new Map();
  
  getCacheKey(params) {
    return JSON.stringify({
      projects: params.projects.map(p => p.id).sort(),
      crews: params.crews.map(c => c.id).sort(),
      date: params.dateRange.start.toISOString()
    });
  }
  
  get(params) {
    const key = this.getCacheKey(params);
    const cached = this.cache.get(key);
    
    if (cached && Date.now() - cached.timestamp < 3600000) {
      return cached.data;
    }
    
    return null;
  }
  
  set(params, data) {
    const key = this.getCacheKey(params);
    this.cache.set(key, {
      data,
      timestamp: Date.now()
    });
  }
}
```

### Risk Prediction Optimization
```typescript
// Batch predictions for efficiency
async function batchPredictRisks(projectIds: string[]) {
  const features = await Promise.all(
    projectIds.map(id => extractFeatures(id))
  );
  
  const predictions = model.predict(tf.tensor2d(features));
  const results = await predictions.data();
  
  return projectIds.map((id, i) => ({
    projectId: id,
    risk: results.slice(i * 3, (i + 1) * 3)
  }));
}
```

---

## Deployment Configuration

### ML Model Deployment
```dockerfile
# Dockerfile for AI services
FROM tensorflow/tensorflow:2.10.0

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY models/ ./models/
COPY src/ ./src/

CMD ["python", "src/risk_predictor.py"]
```

### Scheduled Jobs
```yaml
# kubernetes/cronjobs.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: risk-analysis
spec:
  schedule: "0 6 * * *"  # Daily at 6 AM
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: risk-analyzer
            image: olgulve/risk-analyzer:latest
            command: ["python", "-m", "jobs.risk_analysis"]
```

---

## Success Metrics

### Epic 10 Completion
- ✅ Adaptive scheduling with route optimization
- ✅ Automated method statement generation
- ✅ Predictive risk alerts with ML
- ✅ Compliance checklists and locks
- ✅ Cost driver analysis
- ✅ Client performance tracking

### Epic 11 Completion
- ✅ Automated project closeout with archiving
- ✅ Internal knowledge base with search
- ✅ @mentions and expert tagging
- ✅ Calendar synchronization
- ✅ Auto-approval escalation
- ✅ AI chat assistant

### Overall Platform Metrics
- Schedule optimization: >30% travel time reduction
- Risk prediction accuracy: >85%
- Closeout automation: <10 minutes per project
- Knowledge base utilization: >50% of team
- Calendar sync adoption: >80% of PMs