'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { ThreePanelWorkspace } from '@/components/workspace/ThreePanelWorkspace';
import { ProjectWorkspace } from '@/components/workspace/ProjectWorkspace';
import { AppLayout } from '@/components/layout/AppLayout';
import { Alert, Container, Button } from 'react-bootstrap';

export function WorkspaceClient() {
  const searchParams = useSearchParams();
  const projectId = searchParams?.get('project');
  const initialTab = searchParams?.get('tab') || 'overview';
  const [workspaceMode, setWorkspaceMode] = useState<'legacy' | 'project'>('legacy');

  useEffect(() => {
    // Determine workspace mode based on URL parameters
    if (projectId) {
      setWorkspaceMode('project');
    }
  }, [projectId]);

  // Render project-specific workspace if project ID is provided
  if (workspaceMode === 'project' && projectId) {
    return (
      <AppLayout>
        <div className="d-flex flex-column" style={{ height: 'calc(100vh - 80px)' }}>
          <ProjectWorkspace 
            projectId={projectId} 
            initialTab={initialTab}
            className="flex-grow-1"
          />
        </div>
      </AppLayout>
    );
  }

  // Legacy three-panel workspace (existing functionality)
  return (
    <AppLayout>
      <div style={{ height: 'calc(100vh - 80px)', overflow: 'hidden' }}>
        {/* Context Information */}
        <Container fluid className="bg-light border-bottom py-2">
          <div className="d-flex justify-content-between align-items-center">
            <div className="d-flex align-items-center gap-2">
              <Alert variant="info" className="mb-0 py-1 px-2">
                <small>
                  <strong>💡 Tip:</strong> Dette er det generelle workspace. 
                  For at arbejde med specifikke sager, gå til {' '}
                  <a href="/dashboard/sales-leads" className="alert-link">Leads</a> (Salg & Beregning) eller {' '}
                  <a href="/dashboard/projects" className="alert-link">Projekter</a> (Aktive projekter).
                </small>
              </Alert>
            </div>
            <div className="d-flex align-items-center gap-2">
              <Button 
                variant="outline-primary"
                size="sm"
                onClick={() => window.location.href = '/dashboard/sales-leads'}
              >
                🔗 Gå til Leads
              </Button>
              <Button 
                variant="outline-primary"
                size="sm"
                onClick={() => window.location.href = '/dashboard/projects'}
              >
                🔗 Gå til Projekter
              </Button>
            </div>
          </div>
        </Container>
        
        <ThreePanelWorkspace />
      </div>
    </AppLayout>
  );
}