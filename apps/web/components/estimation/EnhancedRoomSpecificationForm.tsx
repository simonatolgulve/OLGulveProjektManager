'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Select from 'react-select'
import { formatCurrency } from '@/lib/danish-utils'

interface Room {
  id: string
  name: string
  roomType: string
  area?: number
  perimeter?: number
  height?: number
  metadata?: {
    polygon?: Array<{ x: number; y: number }>
    confidence?: number
  }
}

interface PricebookItem {
  id: string
  sku: string
  name: string
  description?: string
  category: string
  unitOfMeasure: string
  basePrice: string // Decimal as string
  coverage?: number
  wasteFactor?: number
}

interface EnhancedRoomSpecification {
  id?: string
  roomId: string
  specType: string
  material: string
  quantity: number
  unitOfMeasure: string
  unitPrice?: string // Decimal as string
  totalPrice?: string // Decimal as string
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

interface EnhancedRoomSpecificationFormProps {
  room: Room
  pricebookItems: PricebookItem[]
  specifications: EnhancedRoomSpecification[]
  onSpecificationChange: (specifications: EnhancedRoomSpecification[]) => void
  onCalculateRequirements?: (roomId: string) => Promise<CalculationResult | null>
}

const SPECIFICATION_TYPES = [
  { value: 'flooring', label: 'Gulvbelægning', icon: 'bi-grid-3x3', categories: ['Gulvbelægninger', 'Vinyl', 'Parket', 'Laminat'] },
  { value: 'baseboard', label: 'Fodlister', icon: 'bi-border-all', categories: ['Fodlister', 'Tilbehør', 'List'] },
  { value: 'waterproofing', label: 'Fugtmembran', icon: 'bi-droplet', categories: ['Fugt', 'Membrane', 'Waterproof'] },
  { value: 'subfloor', label: 'Undergulv', icon: 'bi-layers', categories: ['Undergulv', 'Isolering'] },
  { value: 'installation', label: 'Installation', icon: 'bi-tools', categories: ['Installation', 'Arbejde'] },
  { value: 'trim', label: 'Afslutninger', icon: 'bi-scissors', categories: ['Afslutning', 'Tilbehør'] }
]

export function EnhancedRoomSpecificationForm({ 
  room, 
  pricebookItems, 
  specifications, 
  onSpecificationChange,
  onCalculateRequirements 
}: EnhancedRoomSpecificationFormProps) {
  const [localSpecifications, setLocalSpecifications] = useState<EnhancedRoomSpecification[]>(specifications)
  const [isCalculating, setIsCalculating] = useState(false)
  const [calculationResult, setCalculationResult] = useState<CalculationResult | null>(null)
  const [showCalculationDetails, setShowCalculationDetails] = useState(false)
  const [validationErrors, setValidationErrors] = useState<string[]>([])

  useEffect(() => {
    setLocalSpecifications(specifications)
  }, [specifications])

  // Calculate auto-generated specifications
  const handleAutoCalculate = useCallback(async () => {
    if (!onCalculateRequirements) return

    setIsCalculating(true)
    setValidationErrors([])
    
    try {
      const result = await onCalculateRequirements(room.id)
      if (result) {
        setCalculationResult(result)
        
        // Convert calculation result to specifications
        const autoSpecs: EnhancedRoomSpecification[] = result.materialRequirements.map(req => ({
          roomId: room.id,
          specType: req.specType,
          material: req.material,
          quantity: req.quantity,
          unitOfMeasure: req.unitOfMeasure,
          unitPrice: req.unitPrice?.toString(),
          totalPrice: req.totalPrice?.toString(),
          wasteFactor: req.wasteFactor,
          coverage: req.coverage,
          calculatedArea: result.calculations.area,
          actualArea: result.calculations.adjustedArea,
          perimeter: result.calculations.perimeter,
          aiGenerated: true,
          confidence: 0.85,
          pricebookItemId: req.pricebookItemId
        }))

        // Merge with existing manual specifications
        const manualSpecs = localSpecifications.filter(spec => !spec.aiGenerated)
        const mergedSpecs = [...manualSpecs, ...autoSpecs]
        
        setLocalSpecifications(mergedSpecs)
        onSpecificationChange(mergedSpecs)
        setShowCalculationDetails(true)
      }
    } catch (error) {
      console.error('Error calculating requirements:', error)
      setValidationErrors(['Failed to calculate requirements. Please try again.'])
    } finally {
      setIsCalculating(false)
    }
  }, [room.id, onCalculateRequirements, localSpecifications])

  // Handle manual specification changes
  const handleSpecificationChange = (
    specType: string, 
    field: keyof EnhancedRoomSpecification, 
    value: any,
    specId?: string
  ) => {
    const updatedSpecs = localSpecifications.map(spec => {
      if (spec.specType === specType && (specId ? spec.id === specId : true)) {
        const updatedSpec = { ...spec, [field]: value }
        
        // Recalculate total if quantity or unit price changes
        if (field === 'quantity' || field === 'unitPrice') {
          const quantity = field === 'quantity' ? value : spec.quantity
          const unitPrice = field === 'unitPrice' ? parseFloat(value || '0') : parseFloat(spec.unitPrice || '0')
          updatedSpec.totalPrice = (quantity * unitPrice).toString()
        }
        
        return updatedSpec
      }
      return spec
    })

    setLocalSpecifications(updatedSpecs)
    onSpecificationChange(updatedSpecs)
  }

  // Add new specification
  const handleAddSpecification = (specType: string, pricebookItem?: PricebookItem) => {
    const defaultQuantity = getDefaultQuantityForType(specType)
    const unitPrice = pricebookItem ? parseFloat(pricebookItem.basePrice) : 0
    
    const newSpec: EnhancedRoomSpecification = {
      id: `spec-${Date.now()}-${Math.random()}`,
      roomId: room.id,
      specType,
      material: pricebookItem?.name || '',
      quantity: defaultQuantity,
      unitOfMeasure: pricebookItem?.unitOfMeasure || 'm2',
      unitPrice: unitPrice.toString(),
      totalPrice: (defaultQuantity * unitPrice).toString(),
      wasteFactor: pricebookItem?.wasteFactor || 0.05,
      coverage: pricebookItem?.coverage || 1,
      aiGenerated: false,
      pricebookItemId: pricebookItem?.id
    }

    const updatedSpecs = [...localSpecifications, newSpec]
    setLocalSpecifications(updatedSpecs)
    onSpecificationChange(updatedSpecs)
  }

  // Remove specification
  const handleRemoveSpecification = (specId: string) => {
    const updatedSpecs = localSpecifications.filter(spec => spec.id !== specId)
    setLocalSpecifications(updatedSpecs)
    onSpecificationChange(updatedSpecs)
  }

  // Get default quantity based on specification type
  const getDefaultQuantityForType = (specType: string): number => {
    switch (specType) {
      case 'flooring':
      case 'waterproofing':
      case 'subfloor':
        return room.area || 0
      case 'baseboard':
      case 'trim':
        return room.perimeter || 0
      case 'installation':
        return room.area || 0
      default:
        return 1
    }
  }

  // Get material options for a specification type
  const getMaterialOptions = (specType: string) => {
    const specConfig = SPECIFICATION_TYPES.find(type => type.value === specType)
    if (!specConfig) return []

    const relevantItems = pricebookItems.filter(item => 
      specConfig.categories.some(cat => 
        item.category.toLowerCase().includes(cat.toLowerCase())
      )
    )

    return relevantItems.map(item => ({
      value: item.id,
      label: `${item.name} (${formatCurrency(parseFloat(item.basePrice))}/${item.unitOfMeasure})`,
      item
    }))
  }

  // Calculate totals for display
  const getRoomTotal = () => {
    return localSpecifications.reduce((total, spec) => 
      total + parseFloat(spec.totalPrice || '0'), 0
    )
  }

  const getSpecTypeTotal = (specType: string) => {
    return localSpecifications
      .filter(spec => spec.specType === specType)
      .reduce((total, spec) => total + parseFloat(spec.totalPrice || '0'), 0)
  }

  return (
    <div className="card h-100">
      <div className="card-header bg-primary text-white">
        <div className="d-flex justify-content-between align-items-center">
          <div>
            <h6 className="mb-0">{room.name}</h6>
            <small className="opacity-75">{room.roomType}</small>
          </div>
          <div className="text-end">
            {room.area && (
              <div className="small">{room.area.toFixed(1)} m²</div>
            )}
            {room.perimeter && (
              <div className="small">{room.perimeter.toFixed(1)} m omkreds</div>
            )}
          </div>
        </div>
      </div>

      <div className="card-body">
        {/* Auto-calculation section */}
        <div className="mb-3">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h6 className="mb-0">Automatisk beregning</h6>
            <button
              type="button"
              className="btn btn-outline-primary btn-sm"
              onClick={handleAutoCalculate}
              disabled={isCalculating || !onCalculateRequirements}
            >
              {isCalculating ? (
                <><i className="bi bi-arrow-repeat spin me-1"></i>Beregner...</>
              ) : (
                <><i className="bi bi-calculator me-1"></i>Beregn</>
              )}
            </button>
          </div>
          
          {calculationResult && (
            <div className="alert alert-info py-2">
              <div className="d-flex justify-content-between">
                <small>
                  <strong>Beregnet:</strong> {calculationResult.calculations.area.toFixed(1)} m² 
                  ({calculationResult.calculations.adjustedArea.toFixed(1)} m² med spild)
                </small>
                <small>
                  <button 
                    className="btn btn-link btn-sm p-0"
                    onClick={() => setShowCalculationDetails(!showCalculationDetails)}
                  >
                    <i className={`bi bi-chevron-${showCalculationDetails ? 'up' : 'down'}`}></i>
                  </button>
                </small>
              </div>
              
              {showCalculationDetails && (
                <div className="mt-2 pt-2 border-top">
                  <div className="row">
                    <div className="col-6">
                      <strong>Område:</strong> {calculationResult.calculations.area.toFixed(2)} m²<br/>
                      <strong>Justeret:</strong> {calculationResult.calculations.adjustedArea.toFixed(2)} m²
                    </div>
                    <div className="col-6">
                      <strong>Omkreds:</strong> {calculationResult.calculations.perimeter.toFixed(2)} m<br/>
                      <strong>Justeret:</strong> {calculationResult.calculations.adjustedPerimeter.toFixed(2)} m
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Validation errors */}
        {validationErrors.length > 0 && (
          <div className="alert alert-danger py-2">
            {validationErrors.map((error, index) => (
              <div key={index} className="small">{error}</div>
            ))}
          </div>
        )}

        {/* Specification sections */}
        {SPECIFICATION_TYPES.map(specTypeConfig => {
          const specsForType = localSpecifications.filter(spec => spec.specType === specTypeConfig.value)
          const typeTotal = getSpecTypeTotal(specTypeConfig.value)
          const materialOptions = getMaterialOptions(specTypeConfig.value)

          return (
            <div key={specTypeConfig.value} className="mb-4">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <label className="form-label fw-semibold mb-0">
                  <i className={`${specTypeConfig.icon} me-2`}></i>
                  {specTypeConfig.label}
                </label>
                <div className="d-flex align-items-center">
                  {typeTotal > 0 && (
                    <span className="badge bg-success me-2">
                      {formatCurrency(typeTotal)}
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => handleAddSpecification(specTypeConfig.value)}
                  >
                    <i className="bi bi-plus"></i>
                  </button>
                </div>
              </div>

              {/* Existing specifications for this type */}
              {specsForType.map((spec, index) => (
                <div key={spec.id || index} className="border rounded p-3 mb-3 bg-light">
                  <div className="row">
                    <div className="col-md-4 mb-2">
                      <label className="form-label small">Material</label>
                      <Select
                        value={materialOptions.find(opt => opt.value === spec.pricebookItemId)}
                        onChange={(option: any) => {
                          if (option) {
                            handleSpecificationChange(specTypeConfig.value, 'material', option.item.name, spec.id)
                            handleSpecificationChange(specTypeConfig.value, 'pricebookItemId', option.item.id, spec.id)
                            handleSpecificationChange(specTypeConfig.value, 'unitPrice', option.item.basePrice, spec.id)
                            handleSpecificationChange(specTypeConfig.value, 'unitOfMeasure', option.item.unitOfMeasure, spec.id)
                            handleSpecificationChange(specTypeConfig.value, 'wasteFactor', option.item.wasteFactor || 0.05, spec.id)
                            handleSpecificationChange(specTypeConfig.value, 'coverage', option.item.coverage || 1, spec.id)
                          }
                        }}
                        options={materialOptions}
                        placeholder="Vælg material..."
                        className="react-select-sm"
                        styles={{
                          control: (provided: any) => ({
                            ...provided,
                            fontSize: '0.875rem',
                            minHeight: '32px'
                          })
                        }}
                      />
                    </div>
                    
                    <div className="col-md-2 mb-2">
                      <label className="form-label small">Mængde</label>
                      <input
                        type="number"
                        className="form-control form-control-sm"
                        value={spec.quantity}
                        step="0.01"
                        min="0"
                        onChange={(e) => handleSpecificationChange(
                          specTypeConfig.value, 
                          'quantity', 
                          parseFloat(e.target.value) || 0,
                          spec.id
                        )}
                      />
                    </div>
                    
                    <div className="col-md-2 mb-2">
                      <label className="form-label small">Enhedspris</label>
                      <input
                        type="number"
                        className="form-control form-control-sm"
                        value={spec.unitPrice || '0'}
                        step="0.01"
                        min="0"
                        onChange={(e) => handleSpecificationChange(
                          specTypeConfig.value, 
                          'unitPrice', 
                          e.target.value,
                          spec.id
                        )}
                      />
                    </div>
                    
                    <div className="col-md-2 mb-2">
                      <label className="form-label small">Total</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={formatCurrency(parseFloat(spec.totalPrice || '0'))}
                        readOnly
                      />
                    </div>
                    
                    <div className="col-md-2 mb-2 d-flex align-items-end">
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm"
                        onClick={() => handleRemoveSpecification(spec.id!)}
                      >
                        <i className="bi bi-trash"></i>
                      </button>
                      {spec.aiGenerated && (
                        <i className="bi bi-robot ms-2 text-info" title="AI genereret"></i>
                      )}
                    </div>
                  </div>

                  {/* Additional details */}
                  <div className="row mt-2">
                    <div className="col-md-12">
                      <textarea
                        className="form-control form-control-sm"
                        placeholder="Noter (valgfri)..."
                        value={spec.notes || ''}
                        rows={1}
                        onChange={(e) => handleSpecificationChange(
                          specTypeConfig.value, 
                          'notes', 
                          e.target.value,
                          spec.id
                        )}
                      />
                    </div>
                  </div>

                  {/* AI details */}
                  {spec.aiGenerated && spec.confidence && (
                    <div className="row mt-1">
                      <div className="col-md-12">
                        <small className="text-muted">
                          AI tillid: {(spec.confidence * 100).toFixed(0)}% | 
                          Spildfaktor: {((spec.wasteFactor || 0) * 100).toFixed(1)}%
                          {spec.coverage && ` | Dækning: ${spec.coverage} ${spec.unitOfMeasure}/enhed`}
                        </small>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {/* Add material quick button */}
              {materialOptions.length > 0 && (
                <div className="text-center">
                  <div className="dropdown">
                    <button
                      type="button"
                      className="btn btn-link btn-sm dropdown-toggle"
                      data-bs-toggle="dropdown"
                    >
                      Tilføj {specTypeConfig.label.toLowerCase()}
                    </button>
                    <ul className="dropdown-menu">
                      {materialOptions.slice(0, 5).map(option => (
                        <li key={option.value}>
                          <button
                            className="dropdown-item"
                            onClick={() => handleAddSpecification(specTypeConfig.value, option.item)}
                          >
                            {option.item.name}
                          </button>
                        </li>
                      ))}
                      <li><hr className="dropdown-divider"/></li>
                      <li>
                        <button
                          className="dropdown-item"
                          onClick={() => handleAddSpecification(specTypeConfig.value)}
                        >
                          <i className="bi bi-plus me-2"></i>Tilpasset specifikation
                        </button>
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="card-footer bg-light">
        <div className="d-flex justify-content-between align-items-center">
          <div>
            <span className="fw-semibold">Total for rum:</span>
            <small className="text-muted ms-2">
              ({localSpecifications.length} specifikationer)
            </small>
          </div>
          <span className="h6 mb-0 text-primary">{formatCurrency(getRoomTotal())}</span>
        </div>
        
        {localSpecifications.some(spec => spec.aiGenerated) && (
          <div className="text-center mt-2">
            <small className="text-muted">
              <i className="bi bi-robot me-1"></i>
              Inkluderer AI-genererede specifikationer
            </small>
          </div>
        )}
      </div>

      <style jsx>{`
        .spin {
          animation: spin 1s linear infinite;
        }
        
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        
        .react-select-sm .react-select__control {
          min-height: 32px;
          font-size: 0.875rem;
        }
      `}</style>
    </div>
  )
}