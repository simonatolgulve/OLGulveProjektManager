'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { ProjectSelector } from './ProjectSelector'
import { RoomEstimationCard } from './RoomEstimationCard'
import { EnhancedRoomSpecificationForm } from './EnhancedRoomSpecificationForm'
import { EstimationSummary } from './EstimationSummary'
import { PricebookManagerModal } from './PricebookManagerModal'
import { EstimateHistoryModal } from './EstimateHistoryModal'
import { ManualEstimationEntry } from './ManualEstimationEntry'
import { RoomDataSidebar } from './RoomDataSidebar'
import { formatCurrency } from '@/lib/danish-utils'

interface Project {
  id: string
  name: string
  address?: string
  city?: string
  rooms: Room[]
}

interface Room {
  id: string
  name: string
  roomType: string
  area?: number
  perimeter?: number
  height?: number
}

interface PricebookItem {
  id: string
  sku: string
  name: string
  description?: string
  category: string
  unitOfMeasure: string
  basePrice: number
}

interface RoomSpecification {
  roomId: string
  specType: string
  material: string
  quantity: number
  unitPrice: number
  pricebookItemId?: string
  totalPrice: number
}

interface EnhancedRoomSpecification {
  id?: string
  roomId: string
  specType: string
  material: string
  quantity: number
  unitOfMeasure: string
  unitPrice?: string
  totalPrice?: string
  wasteFactor?: number
  coverage?: number
  calculatedArea?: number
  actualArea?: number
  perimeter?: number
  aiGenerated?: boolean
  confidence?: number
  pricebookItemId?: string
  notes?: string
}

interface CalculationResult {
  roomId: string
  calculations: {
    area: number
    perimeter: number
    adjustedArea: number
    adjustedPerimeter: number
  }
  materialRequirements: Array<{
    specType: string
    material: string
    quantity: number
    unitOfMeasure: string
    unitPrice?: number
    totalPrice?: number
    wasteFactor: number
    coverage?: number
    pricebookItemId?: string
  }>
  lineItems?: Array<{
    description: string
    quantity: number
    unitPrice: number
    totalPrice: number
    category: string
    sourceType: string
    pricebookItemId?: string
  }>
}

interface EstimationData {
  projectId: string
  roomSpecifications: RoomSpecification[]
  subtotal: number
  discount: number
  taxAmount: number
  totalAmount: number
}

export function EstimationInterface() {
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [pricebookItems, setPricebookItems] = useState<PricebookItem[]>([])
  const [roomSpecifications, setRoomSpecifications] = useState<RoomSpecification[]>([])
  const [enhancedSpecifications, setEnhancedSpecifications] = useState<EnhancedRoomSpecification[]>([])
  const [estimationLines, setEstimationLines] = useState<any[]>([])
  const [useEnhancedMode, setUseEnhancedMode] = useState(false)
  const [showPricebookModal, setShowPricebookModal] = useState(false)
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [viewMode, setViewMode] = useState<'manual' | 'rooms'>('manual')

  // Load pricebook items on component mount
  useEffect(() => {
    loadPricebookItems()
  }, [])

  // Auto-save functionality
  useEffect(() => {
    if (selectedProject && roomSpecifications.length > 0) {
      const timeoutId = setTimeout(() => {
        saveEstimation()
      }, 2000) // Auto-save after 2 seconds of inactivity

      return () => clearTimeout(timeoutId)
    }
  }, [selectedProject, roomSpecifications])

  const loadPricebookItems = async () => {
    try {
      const response = await fetch('/api/proxy/pricebook?pageSize=100&sortBy=category')
      if (response.ok) {
        const data = await response.json()
        setPricebookItems(data.items || [])
      }
    } catch (error) {
      console.error('Error loading pricebook items:', error)
    }
  }

  const loadProjectEstimation = async (project: Project) => {
    setIsLoading(true)
    try {
      // Load existing room specifications for this project
      const response = await fetch(`/api/proxy/room-specifications/project/${project.id}`)
      if (response.ok) {
        const data = await response.json()
        setRoomSpecifications(data.specifications || [])
      }
    } catch (error) {
      console.error('Error loading project estimation:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleProjectSelect = (project: Project | null) => {
    setSelectedProject(project)
    setRoomSpecifications([])
    setEstimationLines([])
    if (project) {
      loadProjectEstimation(project)
    }
  }

  const handleCopyRoomData = (roomData: any) => {
    // Add room data as a new estimation line
    const newLine = {
      id: `line-${Date.now()}`,
      description: roomData.description,
      quantity: roomData.quantity,
      unit: roomData.unit,
      unitPrice: roomData.unitPrice || 0,
      totalPrice: roomData.quantity * (roomData.unitPrice || 0),
      category: roomData.category,
      roomReference: roomData.roomReference
    }
    setEstimationLines([...estimationLines, newLine])
  }

  const handleRoomSpecificationChange = (roomId: string, specifications: RoomSpecification[]) => {
    setRoomSpecifications(prev => {
      // Remove existing specifications for this room
      const withoutRoom = prev.filter(spec => spec.roomId !== roomId)
      // Add new specifications for this room
      return [...withoutRoom, ...specifications]
    })
  }

  const handleEnhancedSpecificationChange = (roomId: string, specifications: EnhancedRoomSpecification[]) => {
    setEnhancedSpecifications(prev => {
      // Remove existing specifications for this room
      const withoutRoom = prev.filter(spec => spec.roomId !== roomId)
      // Add new specifications for this room
      return [...withoutRoom, ...specifications]
    })
  }

  const handleCalculateRoomRequirements = async (roomId: string): Promise<CalculationResult | null> => {
    try {
      const response = await fetch('/api/proxy/room-specifications/calculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId,
          includeLineItems: true,
          recalculate: true
        })
      })

      if (response.ok) {
        const data = await response.json()
        return data.results?.[0] || null
      }
    } catch (error) {
      console.error('Error calculating room requirements:', error)
    }
    return null
  }

  const saveEstimation = async () => {
    if (!selectedProject || roomSpecifications.length === 0) return

    setIsSaving(true)
    try {
      const estimationData = calculateEstimationTotals()
      
      const response = await fetch('/api/proxy/room-specifications/bulk-save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId: selectedProject.id,
          specifications: roomSpecifications
        }),
      })

      if (response.ok) {
        setLastSaved(new Date())
      }
    } catch (error) {
      console.error('Error saving estimation:', error)
    } finally {
      setIsSaving(false)
    }
  }

  const calculateEstimationTotals = useCallback((): EstimationData => {
    // Calculate from both room specifications and manual lines
    const roomSubtotal = roomSpecifications.reduce((total, spec) => total + spec.totalPrice, 0)
    const manualSubtotal = estimationLines.reduce((total, line) => total + (line.totalPrice || 0), 0)
    const subtotal = roomSubtotal + manualSubtotal
    
    const discount = 0 // Can be configurable
    const discountAmount = subtotal * discount
    const subtotalAfterDiscount = subtotal - discountAmount
    const taxAmount = subtotalAfterDiscount * 0.25 // Danish VAT 25%
    const totalAmount = subtotalAfterDiscount + taxAmount

    return {
      projectId: selectedProject?.id || '',
      roomSpecifications,
      subtotal,
      discount,
      taxAmount,
      totalAmount
    }
  }, [selectedProject, roomSpecifications, estimationLines])

  const createEstimate = async () => {
    if (!selectedProject || (roomSpecifications.length === 0 && estimationLines.length === 0)) return

    setIsSaving(true)
    try {
      const estimationData = calculateEstimationTotals()
      
      // Convert room specifications and manual lines to estimate items
      const roomItems = roomSpecifications.map(spec => ({
        description: `${spec.material} - ${selectedProject.rooms?.find(r => r.id === spec.roomId)?.name || 'Unknown'}`,
        quantity: spec.quantity,
        unitPrice: spec.unitPrice,
        pricebookItemId: spec.pricebookItemId,
        discount: 0
      }))
      
      const manualItems = estimationLines.map(line => ({
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        pricebookItemId: null,
        discount: 0
      }))
      
      const items = [...roomItems, ...manualItems]

      const response = await fetch('/api/proxy/estimates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId: selectedProject.id,
          items,
          discount: estimationData.discount,
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days
          notes: 'Automatisk genereret fra prisberegningsinterface'
        }),
      })

      if (response.ok) {
        const estimate = await response.json()
        alert(`Prisoverslag ${estimate.estimateNumber} er oprettet!`)
        setShowHistoryModal(true)
      }
    } catch (error) {
      console.error('Error creating estimate:', error)
      alert('Fejl ved oprettelse af prisoverslag')
    } finally {
      setIsSaving(false)
    }
  }

  const estimationData = calculateEstimationTotals()

  return (
    <div className="estimation-interface">
      {/* Header Actions */}
      <div className="row mb-4">
        <div className="col-md-8">
          <ProjectSelector
            selectedProject={selectedProject}
            onProjectSelect={handleProjectSelect}
            isLoading={isLoading}
            mode="leads"
          />
        </div>
        <div className="col-md-4 text-end">
          <div className="btn-group" role="group">
            <button
              type="button"
              className="btn btn-outline-primary"
              onClick={() => setShowPricebookModal(true)}
            >
              <i className="bi bi-journal-text me-2"></i>
              Prisliste
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={() => setShowHistoryModal(true)}
              disabled={!selectedProject}
            >
              <i className="bi bi-clock-history me-2"></i>
              Historie
            </button>
          </div>
        </div>
      </div>

      {/* Auto-save indicator */}
      {(isSaving || lastSaved) && (
        <div className="row mb-3">
          <div className="col-12">
            <div className="alert alert-info py-2">
              {isSaving ? (
                <><i className="bi bi-arrow-repeat spin me-2"></i>Gemmer...</>
              ) : (
                <><i className="bi bi-check-circle me-2"></i>Sidst gemt: {lastSaved?.toLocaleTimeString('da-DK')}</>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      {selectedProject ? (
        <div className="row">
          {/* Main Estimation Area */}
          <div className="col-lg-8">
            {/* View Mode Toggle */}
            <div className="btn-group mb-3" role="group">
              <button
                className={`btn ${viewMode === 'manual' ? 'btn-primary' : 'btn-outline-primary'}`}
                onClick={() => setViewMode('manual')}
              >
                <i className="bi bi-pencil-square me-2"></i>
                Manuel Indtastning
              </button>
              {selectedProject.rooms && selectedProject.rooms.length > 0 && (
                <button
                  className={`btn ${viewMode === 'rooms' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setViewMode('rooms')}
                >
                  <i className="bi bi-house-door me-2"></i>
                  Rum Baseret ({selectedProject.rooms.length})
                </button>
              )}
            </div>

            {viewMode === 'manual' ? (
              <ManualEstimationEntry
                estimationLines={estimationLines}
                onLinesChange={setEstimationLines}
                pricebookItems={pricebookItems}
              />
            ) : (
              <>
                {/* Enhanced/Legacy mode toggle */}
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <div className="form-check form-switch">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="enhancedMode"
                      checked={useEnhancedMode}
                      onChange={(e) => setUseEnhancedMode(e.target.checked)}
                    />
                    <label className="form-check-label" htmlFor="enhancedMode">
                      <i className="bi bi-robot me-2"></i>
                      Forbedret beregningsmode (AI-integration)
                    </label>
                  </div>
                  
                  {useEnhancedMode && (
                    <small className="text-muted">
                      Inkluderer automatiske beregninger og spildfaktorer
                    </small>
                  )}
                </div>

                <div className="row">
                  {selectedProject.rooms.map(room => (
                    <div key={room.id} className="col-md-6 mb-4">
                      {useEnhancedMode ? (
                        <EnhancedRoomSpecificationForm
                          room={room}
                          pricebookItems={pricebookItems.map(item => ({
                            ...item,
                            basePrice: item.basePrice.toString()
                          }))}
                          specifications={enhancedSpecifications.filter(spec => spec.roomId === room.id)}
                          onSpecificationChange={(specs) => handleEnhancedSpecificationChange(room.id, specs)}
                          onCalculateRequirements={handleCalculateRoomRequirements}
                        />
                      ) : (
                        <RoomEstimationCard
                          room={room}
                          pricebookItems={pricebookItems}
                          specifications={roomSpecifications.filter(spec => spec.roomId === room.id)}
                          onSpecificationChange={(specs) => handleRoomSpecificationChange(room.id, specs)}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {viewMode === 'rooms' && selectedProject.rooms.length === 0 && (
              <div className="alert alert-info">
                <i className="bi bi-info-circle me-2"></i>
                <strong>Ingen rum defineret endnu.</strong>
                <p className="mb-0 mt-2">
                  Rum data bliver tilgængelig når plantegninger uploades og analyseres.
                  Du kan bruge <strong>Manuel Indtastning</strong> til at oprette estimater uden rum.
                </p>
              </div>
            )}
          </div>

          {/* Estimation Summary */}
          <div className="col-lg-4">
            <div className="sticky-top" style={{ top: '1rem' }}>
              <EstimationSummary
                projectName={selectedProject.name}
                estimationData={estimationData}
                onCreateEstimate={createEstimate}
                onSaveSpecifications={saveEstimation}
                isSaving={isSaving}
                hasSpecifications={
                  roomSpecifications.length > 0 || 
                  enhancedSpecifications.length > 0 || 
                  estimationLines.length > 0
                }
              />
            </div>
          </div>

          {/* Room Data Sidebar */}
          <RoomDataSidebar
            leadId={selectedProject.id}
            onCopyToEstimation={handleCopyRoomData}
          />
        </div>
      ) : (
        <div className="text-center py-5">
          <i className="bi bi-calculator display-1 text-muted"></i>
          <h3 className="mt-3 text-muted">Vælg et projekt for at starte prisberegning</h3>
          <p className="text-muted">
            Vælg et projekt ovenfor for at se rum og begynde at tilføje materialer og priser.
          </p>
        </div>
      )}

      {/* Modals */}
      <PricebookManagerModal
        show={showPricebookModal}
        onHide={() => setShowPricebookModal(false)}
        onItemsChange={loadPricebookItems}
      />

      <EstimateHistoryModal
        show={showHistoryModal}
        onHide={() => setShowHistoryModal(false)}
        projectId={selectedProject?.id}
      />

      <style jsx>{`
        .spin {
          animation: spin 1s linear infinite;
        }
        
        @keyframes spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        
        .sticky-top {
          position: sticky;
          top: 1rem;
          z-index: 1020;
        }
      `}</style>
    </div>
  )
}