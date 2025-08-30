'use client';

import { Suspense } from 'react';
import { Container, Card, Breadcrumb, Spinner } from 'react-bootstrap';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';

// Dynamically import the AI Floor Plan Editor to avoid SSR issues
const AiFloorPlanEditor = dynamic(
  () => import('@/components/floor-plan-editor/AiFloorPlanEditor'), 
  { 
    ssr: false,
    loading: () => (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '400px' }}>
        <div className="text-center">
          <Spinner animation="border" />
          <div className="mt-2">Loading AI Floor Plan Editor...</div>
        </div>
      </div>
    )
  }
);

function FloorPlanEditorContent() {
  const searchParams = useSearchParams();
  const documentId = searchParams.get('documentId');
  const projectId = searchParams.get('projectId');
  const readOnly = searchParams.get('readOnly') === 'true';

  if (!documentId) {
    return (
      <Container className="py-4">
        <Card className="text-center">
          <Card.Body>
            <Card.Title>Missing Document ID</Card.Title>
            <Card.Text>
              Please provide a document ID to load the floor plan editor.
            </Card.Text>
            <Link href="/dashboard" className="btn btn-primary">
              Back to Dashboard
            </Link>
          </Card.Body>
        </Card>
      </Container>
    );
  }

  return (
    <div className="vh-100 d-flex flex-column">
      {/* Header */}
      <div className="bg-light border-bottom px-3 py-2">
        <Breadcrumb className="mb-0">
          <Breadcrumb.Item as={Link} href="/dashboard">
            Dashboard
          </Breadcrumb.Item>
          <Breadcrumb.Item active>
            AI Floor Plan Editor
          </Breadcrumb.Item>
        </Breadcrumb>
        
        <div className="d-flex justify-content-between align-items-center mt-2">
          <div>
            <h5 className="mb-0">AI-Powered Floor Plan Editor</h5>
            <small className="text-muted">
              Document: {documentId.slice(-8)}
              {projectId && ` • Project: ${projectId.slice(-8)}`}
              {readOnly && ' • Read Only'}
            </small>
          </div>
        </div>
      </div>

      {/* AI Floor Plan Editor */}
      <div className="flex-fill p-3">
        <AiFloorPlanEditor
          documentId={documentId}
          projectId={projectId || undefined}
          readOnly={readOnly}
          width={1400}
          height={900}
          onRoomsChange={(rooms) => {
            console.log('Rooms updated:', rooms.length);
          }}
          onObjectsChange={(objects) => {
            console.log('Objects updated:', objects.length);
          }}
          onProcessingComplete={(results) => {
            console.log('AI processing completed:', {
              rooms: results.rooms.length,
              objects: results.objects.length
            });
          }}
          onError={(error) => {
            console.error('Floor plan editor error:', error);
          }}
        />
      </div>
    </div>
  );
}

export default function FloorPlanEditorPage() {
  return (
    <Suspense fallback={
      <div className="d-flex justify-content-center align-items-center vh-100">
        <div className="text-center">
          <Spinner animation="border" size="sm" />
          <div className="mt-3">Loading Floor Plan Editor...</div>
        </div>
      </div>
    }>
      <FloorPlanEditorContent />
    </Suspense>
  );
}