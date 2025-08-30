'use client';

import { useState, useEffect, useCallback } from 'react';
import { Container, Row, Col, Card, Breadcrumb, Alert, Spinner, Button } from 'react-bootstrap';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { FloorPlanDocument, RoomData, DetectedObject } from './types';

// Dynamically import Konva components to avoid SSR issues
const ToolsPanel = dynamic(() => import('./ToolsPanel'), { ssr: false });
const CanvasPanel = dynamic(() => import('./CanvasPanel'), { ssr: false });
const DetailsPanel = dynamic(() => import('./DetailsPanel'), { ssr: false });

interface CaseData {
  id: string;
  type: 'lead' | 'project';
  title: string;
  status: string;
  customer: {
    name: string;
    company?: string;
    email?: string;
    phone?: string;
  };
  projectData?: any;
}

interface FloorPlanWorkspaceProps {
  caseId: string;
  documentId?: string;
}

export function FloorPlanWorkspace({ caseId, documentId }: FloorPlanWorkspaceProps) {
  const router = useRouter();
  
  // State management
  const [caseData, setCaseData] = useState<CaseData | null>(null);
  const [documents, setDocuments] = useState<FloorPlanDocument[]>([]);
  const [selectedDocument, setSelectedDocument] = useState<FloorPlanDocument | null>(null);
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [objects, setObjects] = useState<DetectedObject[]>([]);
  const [selectedTool, setSelectedTool] = useState<'select' | 'draw' | 'measure' | 'annotate' | 'shape' | 'edit'>('select');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Panel visibility states
  const [showToolsPanel, setShowToolsPanel] = useState(true);
  const [showDetailsPanel, setShowDetailsPanel] = useState(true);
  
  // Workspace dimensions
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 1200, height: 800 });
  
  // Layer settings for enhanced editing
  const [layerSettings, setLayerSettings] = useState({
    showRooms: true,
    showObjects: true,
    showMeasurements: true,
    showAnnotations: true,
    showGrid: false,
    showDimensions: true
  });

  const selectDocument = useCallback((docId: string) => {
    const doc = documents.find(d => d.id === docId);
    if (doc) {
      setSelectedDocument(doc);
      setRooms(doc.aiResults?.rooms || []);
      setObjects(doc.aiResults?.objects || []);
      
      // Update URL without page reload
      const newUrl = `/dashboard/cases/${caseId}/workspace/floor-plans?documentId=${docId}`;
      window.history.replaceState({}, '', newUrl);
    }
  }, [documents, caseId]);

  useEffect(() => {
    fetchCaseData();
    fetchDocuments();
  }, [caseId]);

  useEffect(() => {
    if (documentId && documents.length > 0) {
      selectDocument(documentId);
    }
  }, [documentId, documents, selectDocument]);

  const fetchCaseData = async () => {
    try {
      // Determine if this is a lead or project based on ID prefix
      const [type, actualId] = caseId.split('-');
      
      if (type === 'lead') {
        const response = await fetch(`/api/proxy/leads?id=${actualId}`);
        const data = await response.json();
        
        if (data.leads && data.leads.length > 0) {
          const lead = data.leads[0];
          setCaseData({
            id: caseId,
            type: 'lead',
            title: `${lead.firstName} ${lead.lastName}${lead.company ? ` - ${lead.company}` : ''}`,
            status: lead.status,
            customer: {
              name: `${lead.firstName} ${lead.lastName}`,
              company: lead.company,
              email: lead.email,
              phone: lead.phone
            }
          });
        }
      } else if (type === 'project') {
        const response = await fetch(`/api/proxy/projects/${actualId}`);
        const project = await response.json();
        
        setCaseData({
          id: caseId,
          type: 'project',
          title: project.name,
          status: project.status,
          customer: {
            name: project.clientName || 'Unknown',
            company: project.clientCompany,
            email: project.clientEmail,
            phone: project.clientPhone
          },
          projectData: project
        });
      }
    } catch (err) {
      console.error('Error fetching case data:', err);
      setError('Kunne ikke indlæse sag data');
    }
  };

  const fetchDocuments = async () => {
    try {
      setDocumentsLoading(true);
      const response = await fetch(`/api/proxy/documents?caseId=${encodeURIComponent(caseId)}`);
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to fetch documents');
      }
      
      const documents = await response.json();
      
      // Transform documents to ensure they have the proper name field
      const transformedDocuments = documents.map((doc: any) => ({
        ...doc,
        name: doc.name || doc.originalName, // Use originalName as fallback for name
        uploadedAt: doc.createdAt || doc.uploadedAt // Ensure uploadedAt field exists
      }));
      
      setDocuments(transformedDocuments);
      setDocumentsLoading(false);
    } catch (err) {
      console.error('Error fetching documents:', err);
      setError('Kunne ikke indlæse dokumenter');
      setDocumentsLoading(false);
    }
  };


  const handleRoomsUpdate = useCallback((updatedRooms: RoomData[]) => {
    setRooms(updatedRooms);
    
    // Update the selected document with new room data
    if (selectedDocument) {
      setSelectedDocument(prev => prev ? {
        ...prev,
        aiResults: {
          ...prev.aiResults!,
          rooms: updatedRooms,
          roomCount: updatedRooms.length,
          totalArea: updatedRooms.reduce((sum, room) => sum + room.area, 0)
        }
      } : null);
    }
  }, [selectedDocument]);
  
  // Handle room updates
  const handleRoomUpdate = useCallback((roomId: string, updates: Partial<RoomData>) => {
    const updatedRooms = rooms.map(room => 
      room.id === roomId ? { ...room, ...updates } : room
    );
    handleRoomsUpdate(updatedRooms);
  }, [rooms, handleRoomsUpdate]);
  
  // Handle room deletion
  const handleRoomDelete = useCallback((roomId: string) => {
    const updatedRooms = rooms.filter(room => room.id !== roomId);
    handleRoomsUpdate(updatedRooms);
    setSelectedRoomId(null);
  }, [rooms, handleRoomsUpdate]);

  const handleObjectsUpdate = useCallback((updatedObjects: DetectedObject[]) => {
    setObjects(updatedObjects);
    
    // Update the selected document with new object data
    if (selectedDocument) {
      setSelectedDocument(prev => prev ? {
        ...prev,
        aiResults: {
          ...prev.aiResults!,
          objects: updatedObjects
        }
      } : null);
    }
  }, [selectedDocument]);

  const calculateCanvasDimensions = useCallback(() => {
    const container = document.querySelector('.canvas-container');
    if (container) {
      const rect = container.getBoundingClientRect();
      setCanvasDimensions({
        width: Math.max(800, rect.width - 40), // Account for padding
        height: Math.max(600, window.innerHeight - 300) // Account for header and toolbar
      });
    }
  }, []);

  useEffect(() => {
    calculateCanvasDimensions();
    window.addEventListener('resize', calculateCanvasDimensions);
    return () => window.removeEventListener('resize', calculateCanvasDimensions);
  }, [calculateCanvasDimensions]);

  if (loading) {
    return (
      <Container fluid className="py-4">
        <div className="text-center py-5">
          <Spinner animation="border" />
          <div className="mt-2">Indlæser plantegnings editor...</div>
        </div>
      </Container>
    );
  }

  if (error || !caseData) {
    return (
      <Container fluid className="py-4">
        <Alert variant="danger">
          {error || 'Kunne ikke indlæse plantegnings editor'}
        </Alert>
      </Container>
    );
  }

  // Show empty state if no documents
  if (!loading && !documentsLoading && documents.length === 0) {
    return (
      <div className="floor-plan-workspace vh-100 d-flex flex-column">
        {/* Header with Breadcrumb */}
        <div className="bg-light border-bottom px-3 py-2">
          <Breadcrumb className="mb-0">
            <Breadcrumb.Item as={Link} href="/dashboard">
              Dashboard
            </Breadcrumb.Item>
            <Breadcrumb.Item as={Link} href="/dashboard/cases">
              Sager
            </Breadcrumb.Item>
            <Breadcrumb.Item as={Link} href={`/dashboard/cases/${caseId}/workspace`}>
              {caseData.title}
            </Breadcrumb.Item>
            <Breadcrumb.Item active>Plantegninger</Breadcrumb.Item>
          </Breadcrumb>
          
          <div className="d-flex justify-content-between align-items-center mt-2">
            <h5 className="mb-0">Plantegnings Editor</h5>
          </div>
        </div>

        {/* Empty State */}
        <div className="flex-fill d-flex align-items-center justify-content-center">
          <div className="text-center">
            <div className="mb-3">
              <i className="bi bi-file-earmark-image" style={{ fontSize: '4rem', color: '#6c757d' }}></i>
            </div>
            <h4>Ingen plantegninger fundet</h4>
            <p className="text-muted mb-4">
              Der er ikke uploadet nogen plantegninger til denne sag endnu.
            </p>
            <Button 
              variant="primary"
              onClick={() => router.push(`/dashboard/cases/${caseId}/workspace`)}
            >
              Gå tilbage til workspace
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="floor-plan-workspace vh-100 d-flex flex-column">
      {/* Header with Breadcrumb */}
      <div className="bg-light border-bottom px-3 py-2">
        <Breadcrumb className="mb-0">
          <Breadcrumb.Item as={Link} href="/dashboard">
            Dashboard
          </Breadcrumb.Item>
          <Breadcrumb.Item as={Link} href="/dashboard/cases">
            Sager
          </Breadcrumb.Item>
          <Breadcrumb.Item as={Link} href={`/dashboard/cases/${caseId}/workspace`}>
            {caseData.title}
          </Breadcrumb.Item>
          <Breadcrumb.Item active>Plantegninger</Breadcrumb.Item>
        </Breadcrumb>
        
        <div className="d-flex justify-content-between align-items-center mt-2">
          <h5 className="mb-0">Plantegnings Editor</h5>
          <div className="d-flex gap-2">
            <Button 
              variant="outline-secondary" 
              size="sm"
              onClick={() => setShowToolsPanel(!showToolsPanel)}
            >
              {showToolsPanel ? '◀ Skjul værktøjer' : '▶ Vis værktøjer'}
            </Button>
            <Button 
              variant="outline-secondary" 
              size="sm"
              onClick={() => setShowDetailsPanel(!showDetailsPanel)}
            >
              {showDetailsPanel ? 'Skjul detaljer ▶' : '◀ Vis detaljer'}
            </Button>
          </div>
        </div>
      </div>

      {/* Three-Panel Layout */}
      <div className="flex-fill d-flex">
        {/* Left Panel - Tools */}
        {showToolsPanel && (
          <div className="border-end" style={{ width: '280px', minWidth: '280px' }}>
            <ToolsPanel
              selectedTool={selectedTool}
              onToolChange={setSelectedTool}
              documents={documents}
              selectedDocument={selectedDocument}
              onDocumentSelect={selectDocument}
              rooms={rooms}
              objects={objects}
              selectedRoomId={selectedRoomId}
              onRoomUpdate={handleRoomUpdate}
              onRoomDelete={handleRoomDelete}
              layerSettings={layerSettings}
              onLayerSettingsChange={setLayerSettings}
            />
          </div>
        )}

        {/* Center Panel - Canvas */}
        <div className="flex-fill d-flex flex-column canvas-container">
          <CanvasPanel
            selectedDocument={selectedDocument}
            rooms={rooms}
            objects={objects}
            selectedTool={selectedTool}
            onRoomsUpdate={handleRoomsUpdate}
            onObjectsUpdate={handleObjectsUpdate}
            width={canvasDimensions.width}
            height={canvasDimensions.height}
            selectedRoomId={selectedRoomId}
            onRoomSelect={setSelectedRoomId}
            layerSettings={layerSettings}
            onLayerSettingsChange={setLayerSettings}
          />
        </div>

        {/* Right Panel - Details */}
        {showDetailsPanel && (
          <div className="border-start" style={{ width: '350px', minWidth: '350px' }}>
            <DetailsPanel
              caseData={caseData}
              selectedDocument={selectedDocument}
              documents={documents}
              rooms={rooms}
              objects={objects}
              onDocumentSelect={selectDocument}
            />
          </div>
        )}
      </div>
    </div>
  );
}