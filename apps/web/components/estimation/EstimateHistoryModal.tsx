'use client'

import React, { useState, useEffect } from 'react'
import { formatCurrency } from '@/lib/danish-utils'

interface Estimate {
  id: string
  estimateNumber: string
  version: number
  status: string
  subtotal: number
  taxAmount: number
  totalAmount: number
  discount: number
  validUntil?: string
  notes?: string
  createdAt: string
  updatedAt: string
  items: EstimateItem[]
  project: {
    id: string
    name: string
    address?: string
    city?: string
  }
}

interface EstimateItem {
  id: string
  description: string
  quantity: number
  unitPrice: number
  totalPrice: number
  discount: number
  pricebookItem?: {
    id: string
    name: string
    category: string
    unitOfMeasure: string
  }
}

interface EstimateHistoryModalProps {
  show: boolean
  onHide: () => void
  projectId?: string
}

export function EstimateHistoryModal({ show, onHide, projectId }: EstimateHistoryModalProps) {
  const [estimates, setEstimates] = useState<Estimate[]>([])
  const [selectedEstimate, setSelectedEstimate] = useState<Estimate | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<'list' | 'details'>('list')

  useEffect(() => {
    if (show && projectId) {
      loadEstimates()
    }
  }, [show, projectId])

  const loadEstimates = async () => {
    if (!projectId) return

    setIsLoading(true)
    try {
      const response = await fetch(`/api/proxy/estimates/project/${projectId}`)
      if (response.ok) {
        const data = await response.json()
        setEstimates(data.estimates || [])
      }
    } catch (error) {
      console.error('Error loading estimates:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      DRAFT: { class: 'bg-secondary', label: 'Kladde' },
      SENT: { class: 'bg-primary', label: 'Sendt' },
      APPROVED: { class: 'bg-success', label: 'Godkendt' },
      REJECTED: { class: 'bg-danger', label: 'Afvist' },
      EXPIRED: { class: 'bg-warning text-dark', label: 'Udløbet' }
    }
    
    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.DRAFT
    return <span className={`badge ${config.class}`}>{config.label}</span>
  }

  const handleViewDetails = (estimate: Estimate) => {
    setSelectedEstimate(estimate)
    setActiveTab('details')
  }

  const handleBackToList = () => {
    setSelectedEstimate(null)
    setActiveTab('list')
  }

  const handleClose = () => {
    setActiveTab('list')
    setSelectedEstimate(null)
    onHide()
  }

  const handleDuplicateEstimate = async (estimateId: string) => {
    try {
      const response = await fetch(`/api/proxy/estimates/${estimateId}/duplicate`, {
        method: 'POST'
      })

      if (response.ok) {
        loadEstimates()
        alert('Prisoverslag er blevet duplikeret!')
      }
    } catch (error) {
      console.error('Error duplicating estimate:', error)
      alert('Fejl ved duplikering af prisoverslag')
    }
  }

  const isExpired = (validUntil: string | undefined): boolean => {
    if (!validUntil) return false
    return new Date(validUntil) < new Date()
  }

  if (!show) return null

  return (
    <div className="modal show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
      <div className="modal-dialog modal-xl">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <i className="bi bi-clock-history me-2"></i>
              {activeTab === 'list' ? 'Prisoverslag historie' : 'Prisoverslag detaljer'}
            </h5>
            <button type="button" className="btn-close" onClick={handleClose}></button>
          </div>

          <div className="modal-body">
            {activeTab === 'list' && (
              <div>
                {/* Estimates List */}
                {isLoading ? (
                  <div className="text-center py-4">
                    <div className="spinner-border" role="status"></div>
                    <p className="mt-2">Indlæser prisoverslag...</p>
                  </div>
                ) : estimates.length > 0 ? (
                  <div className="table-responsive">
                    <table className="table table-hover">
                      <thead className="table-light">
                        <tr>
                          <th>Overslag nr.</th>
                          <th>Version</th>
                          <th>Status</th>
                          <th>Total</th>
                          <th>Gyldig til</th>
                          <th>Oprettet</th>
                          <th style={{width: '150px'}}>Handlinger</th>
                        </tr>
                      </thead>
                      <tbody>
                        {estimates.map(estimate => (
                          <tr key={estimate.id}>
                            <td>
                              <div className="fw-semibold">{estimate.estimateNumber}</div>
                              {estimate.notes && (
                                <div className="text-muted small">{estimate.notes}</div>
                              )}
                            </td>
                            <td>
                              <span className="badge bg-light text-dark">v{estimate.version}</span>
                            </td>
                            <td>{getStatusBadge(estimate.status)}</td>
                            <td className="fw-semibold">{formatCurrency(estimate.totalAmount)}</td>
                            <td>
                              {estimate.validUntil ? (
                                <div className={isExpired(estimate.validUntil) ? 'text-danger' : ''}>
                                  {new Date(estimate.validUntil).toLocaleDateString('da-DK')}
                                  {isExpired(estimate.validUntil) && (
                                    <div className="small text-danger">
                                      <i className="bi bi-exclamation-triangle me-1"></i>
                                      Udløbet
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>
                            <td>{new Date(estimate.createdAt).toLocaleDateString('da-DK')}</td>
                            <td>
                              <div className="btn-group btn-group-sm">
                                <button
                                  type="button"
                                  className="btn btn-outline-primary"
                                  onClick={() => handleViewDetails(estimate)}
                                  title="Se detaljer"
                                >
                                  <i className="bi bi-eye"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline-secondary"
                                  onClick={() => handleDuplicateEstimate(estimate.id)}
                                  title="Duplikér"
                                >
                                  <i className="bi bi-copy"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <i className="bi bi-file-earmark-x display-6 text-muted"></i>
                    <p className="text-muted mt-2">Ingen prisoverslag fundet for dette projekt</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'details' && selectedEstimate && (
              <div>
                {/* Estimate Details */}
                <div className="d-flex justify-content-between align-items-center mb-4">
                  <button 
                    type="button" 
                    className="btn btn-outline-secondary"
                    onClick={handleBackToList}
                  >
                    <i className="bi bi-arrow-left me-2"></i>
                    Tilbage til liste
                  </button>
                  <div className="text-end">
                    {getStatusBadge(selectedEstimate.status)}
                  </div>
                </div>

                {/* Estimate Header */}
                <div className="card mb-4">
                  <div className="card-header bg-primary text-white">
                    <div className="row">
                      <div className="col-md-8">
                        <h5 className="mb-0">{selectedEstimate.estimateNumber}</h5>
                        <div className="small opacity-75">
                          Version {selectedEstimate.version} - {selectedEstimate.project.name}
                        </div>
                      </div>
                      <div className="col-md-4 text-end">
                        <div className="h4 mb-0">{formatCurrency(selectedEstimate.totalAmount)}</div>
                        <div className="small opacity-75">Inkl. moms</div>
                      </div>
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-6">
                        <div className="mb-2">
                          <strong>Projekt:</strong> {selectedEstimate.project.name}
                        </div>
                        {selectedEstimate.project.address && (
                          <div className="mb-2">
                            <strong>Adresse:</strong> {selectedEstimate.project.address}
                          </div>
                        )}
                        <div className="mb-2">
                          <strong>Oprettet:</strong> {new Date(selectedEstimate.createdAt).toLocaleDateString('da-DK')}
                        </div>
                      </div>
                      <div className="col-md-6">
                        {selectedEstimate.validUntil && (
                          <div className="mb-2">
                            <strong>Gyldig til:</strong> 
                            <span className={isExpired(selectedEstimate.validUntil) ? 'text-danger ms-2' : 'ms-2'}>
                              {new Date(selectedEstimate.validUntil).toLocaleDateString('da-DK')}
                            </span>
                          </div>
                        )}
                        {selectedEstimate.notes && (
                          <div className="mb-2">
                            <strong>Noter:</strong> {selectedEstimate.notes}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Estimate Items */}
                <div className="card">
                  <div className="card-header">
                    <h6 className="mb-0">Specifikationer</h6>
                  </div>
                  <div className="card-body">
                    <div className="table-responsive">
                      <table className="table table-sm">
                        <thead>
                          <tr>
                            <th>Beskrivelse</th>
                            <th>Antal</th>
                            <th>Enhedspris</th>
                            <th>Rabat</th>
                            <th className="text-end">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedEstimate.items.map(item => (
                            <tr key={item.id}>
                              <td>
                                <div>{item.description}</div>
                                {item.pricebookItem && (
                                  <div className="text-muted small">
                                    {item.pricebookItem.category} - {item.pricebookItem.name}
                                  </div>
                                )}
                              </td>
                              <td>
                                {item.quantity.toFixed(2)} {item.pricebookItem?.unitOfMeasure || 'stk'}
                              </td>
                              <td>{formatCurrency(item.unitPrice)}</td>
                              <td>
                                {item.discount > 0 ? `${(item.discount * 100).toFixed(1)}%` : '-'}
                              </td>
                              <td className="text-end fw-semibold">
                                {formatCurrency(item.totalPrice)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Totals */}
                    <div className="border-top pt-3 mt-3">
                      <div className="row">
                        <div className="col-md-6 offset-md-6">
                          <div className="d-flex justify-content-between mb-2">
                            <span>Subtotal:</span>
                            <span>{formatCurrency(selectedEstimate.subtotal)}</span>
                          </div>
                          {selectedEstimate.discount > 0 && (
                            <div className="d-flex justify-content-between mb-2 text-success">
                              <span>Rabat ({(selectedEstimate.discount * 100).toFixed(1)}%):</span>
                              <span>-{formatCurrency(selectedEstimate.subtotal * selectedEstimate.discount)}</span>
                            </div>
                          )}
                          <div className="d-flex justify-content-between mb-2">
                            <span>Moms (25%):</span>
                            <span>{formatCurrency(selectedEstimate.taxAmount)}</span>
                          </div>
                          <hr />
                          <div className="d-flex justify-content-between fw-bold h5">
                            <span>Total inkl. moms:</span>
                            <span className="text-success">{formatCurrency(selectedEstimate.totalAmount)}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <div className="text-start flex-grow-1">
              {activeTab === 'list' && (
                <small className="text-muted">
                  {estimates.length} prisoverslag fundet
                </small>
              )}
            </div>
            <button type="button" className="btn btn-secondary" onClick={handleClose}>
              Luk
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}