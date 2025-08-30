'use client'

import React, { useState, useEffect } from 'react'
import Select from 'react-select'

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

interface ProjectOption {
  value: string
  label: string
  project: Project
}

interface ProjectSelectorProps {
  selectedProject: Project | null
  onProjectSelect: (project: Project | null) => void
  isLoading?: boolean
  mode?: 'projects' | 'leads'  // Add mode to determine what to fetch
}

export function ProjectSelector({ selectedProject, onProjectSelect, isLoading, mode = 'leads' }: ProjectSelectorProps) {
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadProjects()
  }, [mode])

  const loadProjects = async () => {
    setIsLoadingProjects(true)
    setError(null)
    
    try {
      if (mode === 'leads') {
        // Fetch all active sales leads for estimation (exclude only CLOSED_WON and CLOSED_LOST)
        const response = await fetch('/api/proxy/leads?limit=100')
        if (response.ok) {
          const data = await response.json()
          // Filter out closed leads and transform to project format
          const activeLeads = (data.leads || []).filter((lead: any) => 
            !['CLOSED_WON', 'CLOSED_LOST'].includes(lead.status)
          )
          const transformedProjects = activeLeads.map((lead: any) => ({
            id: `lead-${lead.id}`,
            name: `${lead.firstName} ${lead.lastName}${lead.company ? ` - ${lead.company}` : ''}`,
            address: lead.address,
            city: lead.city,
            status: lead.status, // Keep status for display
            rooms: [] // Leads don't have rooms yet, they will be added during estimation
          }))
          setProjects(transformedProjects)
        } else {
          setError('Kunne ikke indlæse leads')
        }
      } else {
        // Original project fetching logic
        const response = await fetch('/api/proxy/projects?include=rooms&pageSize=100')
        if (response.ok) {
          const data = await response.json()
          setProjects(data.projects || [])
        } else {
          setError('Kunne ikke indlæse projekter')
        }
      }
    } catch (error) {
      console.error('Error loading projects/leads:', error)
      setError('Fejl ved indlæsning af data')
    } finally {
      setIsLoadingProjects(false)
    }
  }

  const projectOptions: ProjectOption[] = projects.map(project => ({
    value: project.id,
    label: `${project.name}${project.address ? ` - ${project.address}` : ''}`,
    project
  }))

  const selectedOption = selectedProject ? {
    value: selectedProject.id,
    label: `${selectedProject.name}${selectedProject.address ? ` - ${selectedProject.address}` : ''}`,
    project: selectedProject
  } : null

  const handleProjectChange = (option: ProjectOption | null) => {
    onProjectSelect(option ? option.project : null)
  }

  const customStyles = {
    control: (provided: any, state: any) => ({
      ...provided,
      minHeight: '42px',
      borderColor: state.isFocused ? '#86b7fe' : '#dee2e6',
      boxShadow: state.isFocused ? '0 0 0 0.25rem rgba(13, 110, 253, 0.25)' : 'none',
      '&:hover': {
        borderColor: state.isFocused ? '#86b7fe' : '#b6d7ff'
      }
    }),
    menu: (provided: any) => ({
      ...provided,
      zIndex: 9999
    }),
    option: (provided: any, state: any) => ({
      ...provided,
      backgroundColor: state.isSelected 
        ? '#0d6efd' 
        : state.isFocused 
        ? '#f8f9fa' 
        : 'white',
      color: state.isSelected ? 'white' : '#212529',
      '&:hover': {
        backgroundColor: state.isSelected ? '#0d6efd' : '#e9ecef'
      }
    })
  }

  const formatOptionLabel = (option: ProjectOption) => (
    <div>
      <div className="fw-semibold">{option.project.name}</div>
      {option.project.address && (
        <div className="text-muted small">{option.project.address}</div>
      )}
      {mode === 'leads' ? (
        <div className="text-muted small">
          {option.project.city && <span>{option.project.city}</span>}
          {option.project.status && (
            <span className={`badge ms-2 ${
              option.project.status === 'NEW' ? 'bg-secondary' :
              option.project.status === 'CONTACTED' ? 'bg-info' :
              option.project.status === 'QUALIFIED' ? 'bg-primary' :
              option.project.status === 'PROPOSAL' ? 'bg-warning' :
              option.project.status === 'NEGOTIATION' ? 'bg-success' :
              'bg-secondary'
            }`}>
              {option.project.status === 'NEW' ? 'Ny' :
               option.project.status === 'CONTACTED' ? 'Kontaktet' :
               option.project.status === 'QUALIFIED' ? 'Kvalificeret' :
               option.project.status === 'PROPOSAL' ? 'Tilbud' :
               option.project.status === 'NEGOTIATION' ? 'Forhandling' :
               option.project.status}
            </span>
          )}
        </div>
      ) : (
        <div className="text-muted small">
          {option.project.rooms.length} rum
          {option.project.rooms.length > 0 && (
            <span className="ms-2">
              ({option.project.rooms.reduce((total, room) => total + (room.area || 0), 0).toFixed(1)} m²)
            </span>
          )}
        </div>
      )}
    </div>
  )

  if (error) {
    return (
      <div className="alert alert-danger">
        <i className="bi bi-exclamation-triangle me-2"></i>
        {error}
        <button 
          className="btn btn-sm btn-outline-danger ms-2"
          onClick={loadProjects}
        >
          Prøv igen
        </button>
      </div>
    )
  }

  return (
    <div className="project-selector">
      <label htmlFor="project-select" className="form-label fw-semibold">
        {mode === 'leads' ? 'Vælg salgslead' : 'Vælg projekt'}
      </label>
      
      <Select
        id="project-select"
        value={selectedOption}
        onChange={handleProjectChange}
        options={projectOptions}
        isLoading={isLoadingProjects || isLoading}
        isDisabled={isLoadingProjects || isLoading}
        isClearable
        placeholder={mode === 'leads' ? "Vælg et salgslead..." : "Vælg et projekt..."}
        noOptionsMessage={() => mode === 'leads' ? "Ingen aktive leads fundet" : "Ingen projekter fundet"}
        loadingMessage={() => mode === 'leads' ? "Indlæser leads..." : "Indlæser projekter..."}
        formatOptionLabel={formatOptionLabel}
        styles={customStyles}
        className="react-select-container"
        classNamePrefix="react-select"
      />
      
      {selectedProject && (
        <div className="mt-2 p-3 bg-light rounded">
          <div className="d-flex justify-content-between align-items-start">
            <div>
              <h6 className="mb-1">{selectedProject.name}</h6>
              {selectedProject.address && (
                <p className="text-muted mb-1 small">{selectedProject.address}</p>
              )}
              {selectedProject.city && (
                <p className="text-muted mb-1 small">{selectedProject.city}</p>
              )}
            </div>
            {mode === 'leads' ? (
              <span className="badge bg-info">Sales Lead</span>
            ) : (
              <span className="badge bg-primary">
                {selectedProject.rooms.length} rum
              </span>
            )}
          </div>
          
          {mode === 'leads' ? (
            <div className="mt-2">
              <small className="text-muted">
                Du kan nu oprette rum og estimater for dette lead
              </small>
            </div>
          ) : (
            selectedProject.rooms.length > 0 && (
              <div className="mt-2">
                <small className="text-muted">
                  Total areal: {selectedProject.rooms.reduce((total, room) => total + (room.area || 0), 0).toFixed(1)} m²
                </small>
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
}