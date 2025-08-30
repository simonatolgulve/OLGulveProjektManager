'use client'

import React, { useState, useEffect } from 'react'
import { ProjectSelector } from './ProjectSelector'
import { FloorCodeOverview } from './FloorCodeOverview'
import { FloorCodeDetail } from './FloorCodeDetail'
import { CreateFloorCodeModal } from './CreateFloorCodeModal'
import { FloorCode, EstimationViewState } from '@/lib/types/estimation'
import { Alert, Spinner } from 'react-bootstrap'

// Match the Project type from ProjectSelector exactly
interface Room {
  id: string
  name: string
  roomType: string
  area?: number
  perimeter?: number
  height?: number
}

interface Project {
  id: string
  name: string
  address?: string
  city?: string
  status?: string
  rooms: Room[]
}

interface EstimationInterfaceNewProps {
  leadId?: string
}

export function EstimationInterfaceNew({ leadId }: EstimationInterfaceNewProps) {
  // Use local state type to match the Project interface
  const [viewState, setViewState] = useState<{
    selectedProject?: Project;
    selectedFloorCode?: FloorCode;
    viewMode: 'overview' | 'detail';
    isLoading: boolean;
    error?: string;
  }>({
    viewMode: 'overview',
    isLoading: true
  })
  
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [leadInfo, setLeadInfo] = useState<{ name: string; email: string } | null>(null)

  // Fetch project associated with the lead
  useEffect(() => {
    const fetchLeadProject = async () => {
      if (!leadId) {
        setViewState(prev => ({ ...prev, isLoading: false, error: 'No lead ID provided' }))
        return
      }

      try {
        setViewState(prev => ({ ...prev, isLoading: true, error: undefined }))
        
        // First fetch the lead details
        const leadResponse = await fetch(`/api/proxy/leads/${leadId}`)
        if (!leadResponse.ok) {
          throw new Error('Failed to fetch lead details')
        }
        const leadData = await leadResponse.json()
        
        setLeadInfo({
          name: leadData.name || `${leadData.firstName || ''} ${leadData.lastName || ''}`.trim() || leadData.email,
          email: leadData.email
        })

        // Check if lead has an associated project
        if (leadData.projectId) {
          const projectResponse = await fetch(`/api/proxy/projects/${leadData.projectId}`)
          if (projectResponse.ok) {
            const projectData = await projectResponse.json()
            setViewState(prev => ({
              ...prev,
              selectedProject: projectData,
              isLoading: false
            }))
            return
          }
        }

        // If no project exists, create one from lead data
        const newProject = {
          id: `temp-${leadId}`,
          name: `Project for ${leadData.name || leadData.email}`,
          address: leadData.address,
          city: leadData.city,
          status: 'PLANNING',
          rooms: []
        }
        
        setViewState(prev => ({
          ...prev,
          selectedProject: newProject,
          isLoading: false
        }))
      } catch (error) {
        console.error('Error fetching lead project:', error)
        setViewState(prev => ({
          ...prev,
          isLoading: false,
          error: error instanceof Error ? error.message : 'Failed to load project'
        }))
      }
    }

    fetchLeadProject()
  }, [leadId])

  // Handle project selection (kept for compatibility but not used with leadId)
  const handleProjectSelect = (project: Project | null) => {
    setViewState(prev => ({
      ...prev,
      selectedProject: project || undefined,
      selectedFloorCode: undefined,
      viewMode: 'overview'
    }))
  }

  // Handle floor code selection for detail view
  const handleSelectFloorCode = (floorCode: FloorCode) => {
    setViewState(prev => ({
      ...prev,
      selectedFloorCode: floorCode,
      viewMode: 'detail'
    }))
  }

  // Handle back to overview
  const handleBackToOverview = () => {
    setViewState(prev => ({
      ...prev,
      selectedFloorCode: undefined,
      viewMode: 'overview'
    }))
  }

  // Handle floor code update
  const handleFloorCodeUpdate = (updatedFloorCode: FloorCode) => {
    setViewState(prev => ({
      ...prev,
      selectedFloorCode: updatedFloorCode
    }))
  }

  // Handle create floor code
  const handleCreateFloorCode = () => {
    setShowCreateModal(true)
  }

  const handleFloorCodeCreated = (newFloorCode: FloorCode) => {
    setShowCreateModal(false)
    // Optionally navigate to the new floor code
    handleSelectFloorCode(newFloorCode)
  }

  // Show loading state
  if (viewState.isLoading) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Indlæser...</span>
        </Spinner>
        <p className="mt-3 text-muted">Indlæser projekt information...</p>
      </div>
    )
  }

  // Show error state
  if (viewState.error) {
    return (
      <Alert variant="danger">
        <Alert.Heading>Fejl</Alert.Heading>
        <p>{viewState.error}</p>
      </Alert>
    )
  }

  return (
    <div className="estimation-interface-new">
      {/* Header with lead info instead of project selector */}
      <div className="row mb-4">
        <div className="col-md-8">
          {leadInfo && (
            <div className="card">
              <div className="card-body py-2">
                <div className="d-flex align-items-center">
                  <div>
                    <h6 className="mb-0">Lead: {leadInfo.name}</h6>
                    <small className="text-muted">{leadInfo.email}</small>
                  </div>
                  {viewState.selectedProject && (
                    <div className="ms-auto">
                      <span className="badge bg-primary">
                        {viewState.selectedProject.name}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="col-md-4 text-end">
          {viewState.selectedProject && (
            <div className="btn-group" role="group">
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={() => {
                  // TODO: Open template manager
                }}
              >
                <i className="bi bi-layout-text-window-reverse me-2"></i>
                Skabeloner
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => {
                  // TODO: Open export modal
                }}
              >
                <i className="bi bi-download me-2"></i>
                Eksporter
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main content area */}
      {!viewState.selectedProject ? (
        <div className="text-center py-5">
          <i className="bi bi-calculator display-1 text-muted"></i>
          <h3 className="mt-3 text-muted">Ingen projekt fundet</h3>
          <p className="text-muted">
            Der blev ikke fundet et projekt tilknyttet denne lead.
          </p>
        </div>
      ) : viewState.viewMode === 'overview' ? (
        <FloorCodeOverview
          project={{
            ...viewState.selectedProject,
            status: viewState.selectedProject.status || 'ACTIVE',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            userId: 'current-user' // This will be replaced with actual user ID from session
          }}
          onSelectFloorCode={handleSelectFloorCode}
          onCreateFloorCode={handleCreateFloorCode}
        />
      ) : viewState.selectedFloorCode ? (
        <FloorCodeDetail
          floorCode={viewState.selectedFloorCode}
          onBack={handleBackToOverview}
          onUpdate={handleFloorCodeUpdate}
        />
      ) : null}

      {/* Create floor code modal */}
      {viewState.selectedProject && (
        <CreateFloorCodeModal
          show={showCreateModal}
          project={{
            ...viewState.selectedProject,
            status: viewState.selectedProject.status || 'ACTIVE',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            userId: 'current-user' // This will be replaced with actual user ID from session
          }}
          onHide={() => setShowCreateModal(false)}
          onFloorCodeCreated={handleFloorCodeCreated}
        />
      )}
    </div>
  )
}