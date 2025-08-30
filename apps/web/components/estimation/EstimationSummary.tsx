'use client'

import React from 'react'
import { formatCurrency } from '@/lib/danish-utils'

interface RoomSpecification {
  roomId: string
  specType: string
  material: string
  quantity: number
  unitPrice: number
  pricebookItemId?: string
  totalPrice: number
}

interface EstimationData {
  projectId: string
  roomSpecifications: RoomSpecification[]
  subtotal: number
  discount: number
  taxAmount: number
  totalAmount: number
}

interface EstimationSummaryProps {
  projectName: string
  estimationData: EstimationData
  onCreateEstimate: () => void
  onSaveSpecifications: () => void
  isSaving: boolean
  hasSpecifications: boolean
}

export function EstimationSummary({ 
  projectName, 
  estimationData, 
  onCreateEstimate, 
  onSaveSpecifications,
  isSaving,
  hasSpecifications 
}: EstimationSummaryProps) {
  
  const getSpecificationsByType = () => {
    const byType: {[key: string]: RoomSpecification[]} = {}
    
    estimationData.roomSpecifications.forEach(spec => {
      if (!byType[spec.specType]) {
        byType[spec.specType] = []
      }
      byType[spec.specType].push(spec)
    })
    
    return byType
  }

  const specsByType = getSpecificationsByType()

  const getSpecTypeLabel = (specType: string) => {
    switch (specType) {
      case 'subfloor': return 'Undergulv'
      case 'flooring': return 'Gulvbelægning'
      case 'baseboards': return 'Fodlister'
      case 'installation': return 'Installation'
      default: return specType
    }
  }

  const getSpecTypeIcon = (specType: string) => {
    switch (specType) {
      case 'subfloor': return 'bi-layers'
      case 'flooring': return 'bi-grid-3x3'
      case 'baseboards': return 'bi-border-all'
      case 'installation': return 'bi-tools'
      default: return 'bi-circle'
    }
  }

  return (
    <div className="card">
      <div className="card-header bg-success text-white">
        <h5 className="mb-0">
          <i className="bi bi-calculator me-2"></i>
          Prisbereregning
        </h5>
        <div className="small opacity-75">{projectName}</div>
      </div>

      <div className="card-body">
        {hasSpecifications ? (
          <>
            {/* Breakdown by specification type */}
            <div className="mb-4">
              <h6 className="fw-semibold mb-3">Opgørning:</h6>
              {Object.entries(specsByType).map(([specType, specs]) => {
                const typeTotal = specs.reduce((total, spec) => total + spec.totalPrice, 0)
                
                return (
                  <div key={specType} className="d-flex justify-content-between align-items-center mb-2">
                    <div className="d-flex align-items-center">
                      <i className={`${getSpecTypeIcon(specType)} me-2 text-muted`}></i>
                      <span>{getSpecTypeLabel(specType)}</span>
                      <span className="badge bg-light text-dark ms-2">{specs.length}</span>
                    </div>
                    <span className="fw-semibold">{formatCurrency(typeTotal)}</span>
                  </div>
                )
              })}
            </div>

            <hr />

            {/* Financial breakdown */}
            <div className="mb-4">
              <div className="d-flex justify-content-between mb-2">
                <span>Subtotal:</span>
                <span>{formatCurrency(estimationData.subtotal)}</span>
              </div>
              
              {estimationData.discount > 0 && (
                <div className="d-flex justify-content-between mb-2 text-success">
                  <span>Rabat ({(estimationData.discount * 100).toFixed(1)}%):</span>
                  <span>-{formatCurrency(estimationData.subtotal * estimationData.discount)}</span>
                </div>
              )}
              
              <div className="d-flex justify-content-between mb-2">
                <span>Moms (25%):</span>
                <span>{formatCurrency(estimationData.taxAmount)}</span>
              </div>
              
              <hr />
              
              <div className="d-flex justify-content-between fw-bold h5">
                <span>Total inkl. moms:</span>
                <span className="text-success">{formatCurrency(estimationData.totalAmount)}</span>
              </div>
            </div>

            {/* Summary statistics */}
            <div className="mb-4 p-3 bg-light rounded">
              <div className="row text-center">
                <div className="col-6">
                  <div className="h6 mb-0">{estimationData.roomSpecifications.length}</div>
                  <div className="small text-muted">Specifikationer</div>
                </div>
                <div className="col-6">
                  <div className="h6 mb-0">
                    {estimationData.roomSpecifications.reduce((total, spec) => total + spec.quantity, 0).toFixed(1)}
                  </div>
                  <div className="small text-muted">Total enheder</div>
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div className="d-grid gap-2">
              <button
                type="button"
                className="btn btn-success"
                onClick={onCreateEstimate}
                disabled={isSaving}
              >
                {isSaving ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                    Opretter...
                  </>
                ) : (
                  <>
                    <i className="bi bi-file-earmark-text me-2"></i>
                    Opret prisoverslag
                  </>
                )}
              </button>
              
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={onSaveSpecifications}
                disabled={isSaving}
              >
                {isSaving ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                    Gemmer...
                  </>
                ) : (
                  <>
                    <i className="bi bi-save me-2"></i>
                    Gem specifikationer
                  </>
                )}
              </button>
            </div>

            {/* Additional info */}
            <div className="mt-3">
              <small className="text-muted">
                <i className="bi bi-info-circle me-1"></i>
                Prisoverslag gælder i 30 dage fra oprettelse. 
                Alle priser er inkl. dansk moms på 25%.
              </small>
            </div>
          </>
        ) : (
          <div className="text-center py-4">
            <i className="bi bi-clipboard-x display-6 text-muted"></i>
            <p className="text-muted mt-2 mb-0">
              Tilføj materialer til rum for at se prisberegning
            </p>
          </div>
        )}
      </div>

      {hasSpecifications && (
        <div className="card-footer bg-light">
          <div className="row text-center">
            <div className="col-4">
              <div className="small text-muted">Pris pr. m²</div>
              <div className="fw-semibold">
                {estimationData.roomSpecifications.length > 0 ? 
                  formatCurrency(estimationData.totalAmount / estimationData.roomSpecifications.reduce((total, spec) => {
                    return spec.specType === 'flooring' || spec.specType === 'subfloor' ? total + spec.quantity : total
                  }, 1)) : 
                  formatCurrency(0)
                }
              </div>
            </div>
            <div className="col-4">
              <div className="small text-muted">Materialer</div>
              <div className="fw-semibold">
                {formatCurrency(estimationData.subtotal - estimationData.roomSpecifications
                  .filter(spec => spec.specType === 'installation')
                  .reduce((total, spec) => total + spec.totalPrice, 0)
                )}
              </div>
            </div>
            <div className="col-4">
              <div className="small text-muted">Arbejde</div>
              <div className="fw-semibold">
                {formatCurrency(estimationData.roomSpecifications
                  .filter(spec => spec.specType === 'installation')
                  .reduce((total, spec) => total + spec.totalPrice, 0)
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}