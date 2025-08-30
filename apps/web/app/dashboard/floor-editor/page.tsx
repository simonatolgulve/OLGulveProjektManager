'use client';

import React, { useState, useEffect } from 'react';
import { Container, Card, Alert, Button, Spinner, Badge } from 'react-bootstrap';
import { useSession } from 'next-auth/react';
import FloorPlanEditor, { RoomData, DetectedObject } from '../../../components/floor-plan-editor/FloorPlanEditor';

interface FloorPlanData {
  id: string;
  documentId: string;
  backgroundImageUrl?: string;
  rooms: RoomData[];
  objects: DetectedObject[];
  createdAt: string;
  updatedAt: string;
}

const FloorEditorPage: React.FC = () => {
  const { data: session, status } = useSession();
  const [floorPlan, setFloorPlan] = useState<FloorPlanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  // Load floor plan data
  useEffect(() => {
    const loadFloorPlan = async () => {
      try {
        setLoading(true);
        setError(null);

        // For demo purposes, use a fixed floor plan ID
        const floorPlanId = '1';
        const response = await fetch(`/api/floor-plans/${floorPlanId}`);
        
        if (!response.ok) {
          throw new Error('Failed to load floor plan');
        }

        const data: FloorPlanData = await response.json();
        setFloorPlan(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    if (status === 'authenticated') {
      loadFloorPlan();
    }
  }, [status]);

  // Handle room updates
  const handleRoomsUpdate = async (updatedRooms: RoomData[]) => {
    if (!floorPlan) return;

    try {
      setSaving(true);
      
      const response = await fetch(`/api/floor-plans/${floorPlan.id}/rooms`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ rooms: updatedRooms }),
      });

      if (!response.ok) {
        throw new Error('Failed to save rooms');
      }

      // Update local state
      setFloorPlan(prev => prev ? {
        ...prev,
        rooms: updatedRooms,
        updatedAt: new Date().toISOString()
      } : prev);
      
      setLastSaved(new Date());
    } catch (err) {
      console.error('Error saving rooms:', err);
      setError('Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  // Handle object updates
  const handleObjectsUpdate = async (updatedObjects: DetectedObject[]) => {
    if (!floorPlan) return;

    try {
      setSaving(true);
      
      const response = await fetch(`/api/floor-plans/${floorPlan.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          ...floorPlan,
          objects: updatedObjects 
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to save objects');
      }

      setFloorPlan(prev => prev ? {
        ...prev,
        objects: updatedObjects,
        updatedAt: new Date().toISOString()
      } : prev);
      
      setLastSaved(new Date());
    } catch (err) {
      console.error('Error saving objects:', err);
      setError('Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  // Loading state
  if (status === 'loading' || loading) {
    return (
      <Container className="py-4">
        <div className="text-center">
          <Spinner animation="border" role="status" className="mb-3">
            <span className="visually-hidden">Loading...</span>
          </Spinner>
          <p>Loading floor plan editor...</p>
        </div>
      </Container>
    );
  }

  // Authentication required
  if (status === 'unauthenticated') {
    return (
      <Container className="py-4">
        <Alert variant="warning">
          <Alert.Heading>Authentication Required</Alert.Heading>
          <p>Please sign in to access the floor plan editor.</p>
        </Alert>
      </Container>
    );
  }

  // Error state
  if (error) {
    return (
      <Container className="py-4">
        <Alert variant="danger">
          <Alert.Heading>Error</Alert.Heading>
          <p>{error}</p>
          <Button variant="outline-danger" onClick={() => window.location.reload()}>
            Retry
          </Button>
        </Alert>
      </Container>
    );
  }

  // No floor plan loaded
  if (!floorPlan) {
    return (
      <Container className="py-4">
        <Alert variant="info">
          <Alert.Heading>No Floor Plan</Alert.Heading>
          <p>No floor plan data available.</p>
        </Alert>
      </Container>
    );
  }

  return (
    <div style={{ padding: '20px', minHeight: '100vh', backgroundColor: '#f8f9fa' }}>
      {/* Header */}
      <Container fluid className="mb-4">
        <div className="d-flex justify-content-between align-items-center">
          <div>
            <h1 className="h3 mb-1">Floor Plan Editor</h1>
            <p className="text-muted mb-0">
              Interactive room boundary editing with AI detection
            </p>
          </div>
          
          <div className="d-flex align-items-center gap-3">
            {/* Save status */}
            {saving && (
              <div className="d-flex align-items-center">
                <Spinner animation="border" size="sm" className="me-2" />
                <span className="small text-muted">Saving...</span>
              </div>
            )}
            
            {lastSaved && !saving && (
              <Badge bg="success" className="fs-6">
                Saved {lastSaved.toLocaleTimeString()}
              </Badge>
            )}
            
            {/* Room count */}
            <Badge bg="primary" className="fs-6">
              {floorPlan.rooms.length} rooms
            </Badge>
            
            {/* Object count */}
            <Badge bg="secondary" className="fs-6">
              {floorPlan.objects.length} objects
            </Badge>
          </div>
        </div>
      </Container>

      {/* Editor */}
      <Container fluid>
        <Card className="shadow-sm">
          <Card.Body className="p-0">
            <FloorPlanEditor
              documentId={floorPlan.documentId}
              rooms={floorPlan.rooms}
              objects={floorPlan.objects}
              backgroundImageUrl={floorPlan.backgroundImageUrl}
              onRoomsUpdate={handleRoomsUpdate}
              onObjectsUpdate={handleObjectsUpdate}
              width={1400}
              height={900}
            />
          </Card.Body>
        </Card>
      </Container>

      {/* Footer info */}
      <Container fluid className="mt-4">
        <div className="small text-muted text-center">
          <p className="mb-1">
            Floor Plan ID: {floorPlan.id} | Document ID: {floorPlan.documentId}
          </p>
          <p className="mb-0">
            Created: {new Date(floorPlan.createdAt).toLocaleString()} | 
            Updated: {new Date(floorPlan.updatedAt).toLocaleString()}
          </p>
        </div>
      </Container>
    </div>
  );
};

export default FloorEditorPage;