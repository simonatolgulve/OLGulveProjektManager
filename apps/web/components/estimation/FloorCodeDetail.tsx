'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { 
  FloorCode, 
  EstimationTemplate,
  EstimationTemplateComponent,
  EstimationComponentVariant,
  FloorCodeComponent,
  FloorCodeComponentData,
  DanishLabels
} from '@/lib/types/estimation'
import { formatCurrency } from '@/lib/danish-utils'
import { RoomEstimationGrid } from './RoomEstimationGrid'

interface FloorCodeDetailProps {
  floorCode: FloorCode
  onBack: () => void
  onUpdate: (floorCode: FloorCode) => void
}

interface ComponentRow {
  id?: string
  category: string
  name: string
  quantity: number
  unit: string
  variants: EstimationComponentVariant[]
  selectedVariantId?: string
  unitPrice: number
  discount: number
  totalPrice: number
  notes?: string
  isCustom: boolean
  componentId?: string
  variantId?: string
}

export function FloorCodeDetail({ floorCode, onBack, onUpdate }: FloorCodeDetailProps) {
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  // Template and component state
  const [availableTemplates, setAvailableTemplates] = useState<EstimationTemplate[]>([])
  const [selectedTemplate, setSelectedTemplate] = useState<EstimationTemplate | null>(null)
  const [componentRows, setComponentRows] = useState<ComponentRow[]>([])
  
  // Calculation state
  const [totals, setTotals] = useState({
    subtotal: 0,
    discountAmount: 0,
    taxAmount: 0,
    totalAmount: 0
  })

  // Load templates
  const loadTemplates = useCallback(async () => {
    try {
      const response = await fetch('/api/proxy/estimation-templates?includeComponents=true')
      if (!response.ok) {
        throw new Error('Failed to load templates')
      }
      
      const data = await response.json()
      setAvailableTemplates(data.templates || [])
      
      // Set current template if floor code has one
      if (floorCode.templateId) {
        const currentTemplate = data.templates.find((t: EstimationTemplate) => t.id === floorCode.templateId)
        if (currentTemplate) {
          setSelectedTemplate(currentTemplate)
        }
      }
    } catch (err) {
      console.error('Error loading templates:', err)
    }
  }, [floorCode.templateId])

  // Load floor code details
  const loadFloorCodeDetails = useCallback(async () => {
    if (!floorCode.id) return
    
    setIsLoading(true)
    try {
      const response = await fetch(`/api/proxy/floor-codes/${floorCode.id}`)
      if (!response.ok) {
        throw new Error('Failed to load floor code details')
      }
      
      const data = await response.json()
      
      // Convert existing components to component rows
      const rows: ComponentRow[] = []
      
      if (data.components && data.components.length > 0) {
        data.components.forEach((comp: FloorCodeComponent) => {
          rows.push({
            id: comp.id,
            category: comp.component?.category || 'Custom',
            name: comp.isCustom ? comp.customName || 'Custom Item' : comp.component?.name || 'Unknown',
            quantity: comp.quantity,
            unit: comp.isCustom ? comp.customUnit || 'stk' : comp.component?.unitOfMeasure || 'stk',
            variants: comp.component?.variants || [],
            selectedVariantId: comp.variantId,
            unitPrice: comp.unitPrice,
            discount: comp.discount,
            totalPrice: comp.totalPrice,
            notes: comp.notes,
            isCustom: comp.isCustom,
            componentId: comp.componentId,
            variantId: comp.variantId
          })
        })
      } else if (selectedTemplate && selectedTemplate.components) {
        // Initialize from template if no existing components
        selectedTemplate.components.forEach(comp => {
          const defaultVariant = comp.variants?.find(v => v.isDefault) || comp.variants?.[0]
          const quantity = comp.defaultQuantity || 0
          const unitPrice = defaultVariant ? Number(defaultVariant.unitPrice) : 0
          
          rows.push({
            category: comp.category,
            name: comp.name,
            quantity,
            unit: comp.unitOfMeasure,
            variants: comp.variants || [],
            selectedVariantId: defaultVariant?.id,
            unitPrice,
            discount: 0,
            totalPrice: quantity * unitPrice,
            isCustom: false,
            componentId: comp.id,
            variantId: defaultVariant?.id
          })
        })
      }
      
      setComponentRows(rows)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setIsLoading(false)
    }
  }, [floorCode.id, selectedTemplate])

  // Calculate totals
  const calculateTotals = useCallback(() => {
    const subtotal = componentRows.reduce((sum, row) => sum + row.totalPrice, 0)
    const discountAmount = 0 // Could be applied at floor code level
    const taxAmount = subtotal * 0.25 // Danish VAT 25%
    const totalAmount = subtotal + taxAmount
    
    setTotals({
      subtotal,
      discountAmount,
      taxAmount,
      totalAmount
    })
  }, [componentRows])

  // Template change handler
  const handleTemplateChange = async (templateId: string) => {
    if (!templateId) {
      setSelectedTemplate(null)
      setComponentRows([])
      return
    }
    
    try {
      const response = await fetch(`/api/proxy/estimation-templates/${templateId}`)
      if (!response.ok) {
        throw new Error('Failed to load template')
      }
      
      const template = await response.json()
      setSelectedTemplate(template)
      
      // Reset component rows with template components
      const rows: ComponentRow[] = []
      
      if (template.components) {
        template.components.forEach((comp: EstimationTemplateComponent) => {
          const defaultVariant = comp.variants?.find((v: EstimationComponentVariant) => v.isDefault) || comp.variants?.[0]
          const quantity = comp.defaultQuantity || 0
          const unitPrice = defaultVariant ? Number(defaultVariant.unitPrice) : 0
          
          rows.push({
            category: comp.category,
            name: comp.name,
            quantity,
            unit: comp.unitOfMeasure,
            variants: comp.variants || [],
            selectedVariantId: defaultVariant?.id,
            unitPrice,
            discount: 0,
            totalPrice: quantity * unitPrice,
            isCustom: false,
            componentId: comp.id,
            variantId: defaultVariant?.id
          })
        })
      }
      
      setComponentRows(rows)
    } catch (err) {
      console.error('Error loading template:', err)
    }
  }

  // Component row update handlers
  const updateComponentRow = (index: number, updates: Partial<ComponentRow>) => {
    setComponentRows(prev => {
      const newRows = [...prev]
      const row = { ...newRows[index], ...updates }
      
      // Recalculate total price
      row.totalPrice = row.quantity * row.unitPrice * (1 - row.discount)
      
      newRows[index] = row
      return newRows
    })
  }

  const handleVariantChange = (index: number, variantId: string) => {
    const row = componentRows[index]
    const selectedVariant = row.variants.find(v => v.id === variantId)
    
    if (selectedVariant) {
      updateComponentRow(index, {
        selectedVariantId: variantId,
        variantId: variantId,
        unitPrice: Number(selectedVariant.unitPrice)
      })
    }
  }

  const addCustomComponent = () => {
    const newRow: ComponentRow = {
      category: 'Custom',
      name: 'Tilpasset komponent',
      quantity: 1,
      unit: 'stk',
      variants: [],
      unitPrice: 0,
      discount: 0,
      totalPrice: 0,
      isCustom: true
    }
    
    setComponentRows(prev => [...prev, newRow])
  }

  const removeComponent = (index: number) => {
    setComponentRows(prev => prev.filter((_, i) => i !== index))
  }

  // Save components
  const saveComponents = async () => {
    setIsSaving(true)
    setError(null)
    
    try {
      // Convert component rows to API format
      const componentsData: FloorCodeComponentData[] = componentRows.map(row => ({
        quantity: row.quantity,
        unitPrice: row.unitPrice,
        discount: row.discount,
        notes: row.notes,
        isCustom: row.isCustom,
        customName: row.isCustom ? row.name : undefined,
        customUnit: row.isCustom ? row.unit : undefined,
        componentId: row.componentId,
        variantId: row.variantId
      }))

      const response = await fetch(`/api/proxy/floor-codes/${floorCode.id}/components`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ components: componentsData })
      })

      if (!response.ok) {
        throw new Error('Failed to save components')
      }

      const updatedFloorCode = await response.json()
      onUpdate(updatedFloorCode)
      
      // Show success message
      alert('Komponenter er gemt!')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setIsSaving(false)
    }
  }

  // Effects
  useEffect(() => {
    loadTemplates()
  }, [loadTemplates])

  useEffect(() => {
    loadFloorCodeDetails()
  }, [loadFloorCodeDetails])

  useEffect(() => {
    calculateTotals()
  }, [calculateTotals])

  // Group components by category
  const groupedComponents = componentRows.reduce((groups, row, index) => {
    const category = row.category
    if (!groups[category]) {
      groups[category] = []
    }
    groups[category].push({ ...row, index })
    return groups
  }, {} as Record<string, (ComponentRow & { index: number })[]>)

  return (
    <div className="floor-code-detail">
      {/* Header */}
      <div className="row mb-4">
        <div className="col-md-8">
          <nav aria-label="breadcrumb">
            <ol className="breadcrumb">
              <li className="breadcrumb-item">
                <button className="btn btn-link p-0" onClick={onBack}>
                  <i className="bi bi-arrow-left me-1"></i>
                  Gulvkoder
                </button>
              </li>
              <li className="breadcrumb-item active" aria-current="page">
                {floorCode.code} - {floorCode.name}
              </li>
            </ol>
          </nav>
          <h2 className="mb-1">{floorCode.code} - {floorCode.name}</h2>
          {floorCode.description && (
            <p className="text-muted">{floorCode.description}</p>
          )}
        </div>
        <div className="col-md-4 text-end">
          <div className="btn-group" role="group">
            <button 
              className="btn btn-success"
              onClick={saveComponents}
              disabled={isSaving}
            >
              {isSaving ? (
                <>
                  <div className="spinner-border spinner-border-sm me-2" role="status">
                    <span className="visually-hidden">Gemmer...</span>
                  </div>
                  Gemmer...
                </>
              ) : (
                <>
                  <i className="bi bi-check-circle me-2"></i>
                  Gem Ændringer
                </>
              )}
            </button>
            <button className="btn btn-outline-secondary" onClick={onBack}>
              Annuller
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}

      {/* Template selection */}
      <div className="card mb-4">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="bi bi-layout-text-window-reverse me-2"></i>
            Skabelon Type
          </h5>
        </div>
        <div className="card-body">
          <div className="row">
            <div className="col-md-6">
              <label htmlFor="templateSelect" className="form-label">
                Vælg skabelon type
              </label>
              <select
                id="templateSelect"
                className="form-select"
                value={selectedTemplate?.id || ''}
                onChange={(e) => handleTemplateChange(e.target.value)}
              >
                <option value="">Vælg skabelon...</option>
                {availableTemplates.map(template => (
                  <option key={template.id} value={template.id}>
                    {template.name} ({template.category})
                  </option>
                ))}
              </select>
            </div>
            {selectedTemplate && (
              <div className="col-md-6">
                <div className="border rounded p-3 bg-light">
                  <h6 className="mb-1">{selectedTemplate.name}</h6>
                  <p className="mb-1 text-muted">{selectedTemplate.description}</p>
                  <small className="text-muted">
                    Kategori: {selectedTemplate.category}
                    {selectedTemplate.subCategory && ` > ${selectedTemplate.subCategory}`}
                  </small>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Components section */}
      <div className="card mb-4">
        <div className="card-header d-flex justify-content-between align-items-center">
          <h5 className="mb-0">
            <i className="bi bi-puzzle me-2"></i>
            Komponenter
          </h5>
          <button className="btn btn-outline-primary btn-sm" onClick={addCustomComponent}>
            <i className="bi bi-plus-circle me-1"></i>
            Tilføj Komponent
          </button>
        </div>
        <div className="card-body">
          {isLoading ? (
            <div className="text-center py-4">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">Indlæser...</span>
              </div>
            </div>
          ) : componentRows.length === 0 ? (
            <div className="text-center py-4">
              <i className="bi bi-puzzle display-1 text-muted"></i>
              <h4 className="text-muted mt-3">Ingen komponenter</h4>
              <p className="text-muted">Vælg en skabelon eller tilføj komponenter manuelt</p>
            </div>
          ) : (
            <div>
              {Object.entries(groupedComponents).map(([category, components]) => (
                <div key={category} className="mb-4">
                  <h6 className="border-bottom pb-2 mb-3 text-primary">
                    {category}
                  </h6>
                  <div className="table-responsive">
                    <table className="table table-sm">
                      <thead className="table-light">
                        <tr>
                          <th style={{ width: '25%' }}>Komponent</th>
                          <th style={{ width: '20%' }}>Variant</th>
                          <th style={{ width: '10%' }}>Antal</th>
                          <th style={{ width: '10%' }}>Enhed</th>
                          <th style={{ width: '12%' }}>Enhedspris</th>
                          <th style={{ width: '8%' }}>Rabat</th>
                          <th style={{ width: '12%' }}>Total</th>
                          <th style={{ width: '3%' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {components.map(({ index, ...row }) => (
                          <tr key={index}>
                            <td>
                              {row.isCustom ? (
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={row.name}
                                  onChange={(e) => updateComponentRow(index, { name: e.target.value })}
                                />
                              ) : (
                                <span>{row.name}</span>
                              )}
                            </td>
                            <td>
                              {row.isCustom ? (
                                <span className="text-muted">-</span>
                              ) : (
                                <select
                                  className="form-select form-select-sm"
                                  value={row.selectedVariantId || ''}
                                  onChange={(e) => handleVariantChange(index, e.target.value)}
                                >
                                  <option value="">Vælg variant...</option>
                                  {row.variants.map(variant => (
                                    <option key={variant.id} value={variant.id}>
                                      {variant.name} ({formatCurrency(variant.unitPrice)})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td>
                              <input
                                type="number"
                                className="form-control form-control-sm"
                                min="0"
                                step="0.01"
                                value={row.quantity}
                                onChange={(e) => updateComponentRow(index, { 
                                  quantity: parseFloat(e.target.value) || 0 
                                })}
                              />
                            </td>
                            <td>
                              {row.isCustom ? (
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={row.unit}
                                  onChange={(e) => updateComponentRow(index, { unit: e.target.value })}
                                />
                              ) : (
                                <span>{row.unit}</span>
                              )}
                            </td>
                            <td>
                              <input
                                type="number"
                                className="form-control form-control-sm"
                                min="0"
                                step="0.01"
                                value={row.unitPrice}
                                onChange={(e) => updateComponentRow(index, { 
                                  unitPrice: parseFloat(e.target.value) || 0 
                                })}
                                disabled={!row.isCustom && !!row.selectedVariantId}
                              />
                            </td>
                            <td>
                              <div className="input-group input-group-sm">
                                <input
                                  type="number"
                                  className="form-control"
                                  min="0"
                                  max="100"
                                  step="1"
                                  value={row.discount * 100}
                                  onChange={(e) => updateComponentRow(index, { 
                                    discount: parseFloat(e.target.value) / 100 || 0 
                                  })}
                                />
                                <span className="input-group-text">%</span>
                              </div>
                            </td>
                            <td>
                              <strong>{formatCurrency(row.totalPrice)}</strong>
                            </td>
                            <td>
                              <button 
                                className="btn btn-outline-danger btn-sm"
                                onClick={() => removeComponent(index)}
                              >
                                <i className="bi bi-trash"></i>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Totals summary */}
      <div className="card">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="bi bi-calculator me-2"></i>
            Beregning
          </h5>
        </div>
        <div className="card-body">
          <div className="row">
            <div className="col-md-8">
              <div className="row">
                <div className="col-md-6">
                  <p><strong>Antal komponenter:</strong> {componentRows.length}</p>
                  <p><strong>Total enheder:</strong> {componentRows.reduce((sum, row) => sum + row.quantity, 0)}</p>
                </div>
                <div className="col-md-6">
                  {floorCode.area && (
                    <p><strong>Areal:</strong> {floorCode.area} m²</p>
                  )}
                  {floorCode.roomType && (
                    <p><strong>Rumtype:</strong> {floorCode.roomType}</p>
                  )}
                </div>
              </div>
            </div>
            <div className="col-md-4">
              <div className="border rounded p-3 bg-light">
                <div className="d-flex justify-content-between mb-2">
                  <span>Subtotal:</span>
                  <span>{formatCurrency(totals.subtotal)}</span>
                </div>
                {totals.discountAmount > 0 && (
                  <div className="d-flex justify-content-between mb-2">
                    <span>Rabat:</span>
                    <span className="text-danger">-{formatCurrency(totals.discountAmount)}</span>
                  </div>
                )}
                <div className="d-flex justify-content-between mb-2">
                  <span>Moms (25%):</span>
                  <span>{formatCurrency(totals.taxAmount)}</span>
                </div>
                <hr className="my-2" />
                <div className="d-flex justify-content-between">
                  <strong>Total:</strong>
                  <strong className="text-primary">{formatCurrency(totals.totalAmount)}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Room-by-Room Estimation Grid */}
      <div className="card">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="bi bi-grid-3x3-gap me-2"></i>
            Rum Estimering
          </h5>
        </div>
        <div className="card-body">
          <RoomEstimationGrid 
            projectId={floorCode.projectId || 'default'}
            floorCodeId={floorCode.id || 'default'}
            onCalculationUpdate={(total) => {
              console.log('Room estimation total:', total)
            }}
          />
        </div>
      </div>
    </div>
  )
}