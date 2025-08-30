'use client'

import React, { useState, useEffect } from 'react'
import Select from 'react-select'
import { formatCurrency } from '@/lib/danish-utils'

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

interface MaterialOption {
  value: string
  label: string
  item: PricebookItem
}

interface RoomEstimationCardProps {
  room: Room
  pricebookItems: PricebookItem[]
  specifications: RoomSpecification[]
  onSpecificationChange: (specifications: RoomSpecification[]) => void
}

const SPEC_TYPES = [
  { value: 'subfloor', label: 'Undergulv', icon: 'bi-layers' },
  { value: 'flooring', label: 'Gulvbelægning', icon: 'bi-grid-3x3' },
  { value: 'baseboards', label: 'Fodlister', icon: 'bi-border-all' },
  { value: 'installation', label: 'Installation', icon: 'bi-tools' }
]

export function RoomEstimationCard({ room, pricebookItems, specifications, onSpecificationChange }: RoomEstimationCardProps) {
  const [selectedMaterials, setSelectedMaterials] = useState<{[key: string]: MaterialOption[]}>({})
  const [customQuantities, setCustomQuantities] = useState<{[key: string]: number}>({})

  // Group pricebook items by category
  const itemsByCategory = pricebookItems.reduce((acc, item) => {
    if (!acc[item.category]) {
      acc[item.category] = []
    }
    acc[item.category].push(item)
    return acc
  }, {} as {[key: string]: PricebookItem[]})

  // Initialize selected materials from existing specifications
  useEffect(() => {
    const materialsBySpecType: {[key: string]: MaterialOption[]} = {}
    const quantitiesBySpec: {[key: string]: number} = {}

    specifications.forEach(spec => {
      const item = pricebookItems.find(item => item.id === spec.pricebookItemId)
      if (item) {
        if (!materialsBySpecType[spec.specType]) {
          materialsBySpecType[spec.specType] = []
        }
        materialsBySpecType[spec.specType].push({
          value: item.id,
          label: item.name,
          item
        })
        
        const specKey = `${spec.specType}-${item.id}`
        quantitiesBySpec[specKey] = spec.quantity
      }
    })

    setSelectedMaterials(materialsBySpecType)
    setCustomQuantities(quantitiesBySpec)
  }, [specifications, pricebookItems])

  const handleMaterialSelection = (specType: string, selectedOptions: MaterialOption[] | null) => {
    const newSelectedMaterials = {
      ...selectedMaterials,
      [specType]: selectedOptions || []
    }
    setSelectedMaterials(newSelectedMaterials)
    updateSpecifications(newSelectedMaterials, customQuantities)
  }

  const handleQuantityChange = (specType: string, itemId: string, quantity: number) => {
    const key = `${specType}-${itemId}`
    const newQuantities = {
      ...customQuantities,
      [key]: quantity
    }
    setCustomQuantities(newQuantities)
    updateSpecifications(selectedMaterials, newQuantities)
  }

  const getDefaultQuantity = (specType: string, item: PricebookItem): number => {
    const key = `${specType}-${item.id}`
    if (customQuantities[key] !== undefined) {
      return customQuantities[key]
    }

    // Calculate default quantity based on room dimensions and spec type
    switch (specType) {
      case 'subfloor':
      case 'flooring':
        return room.area || 0
      case 'baseboards':
        return room.perimeter || 0
      case 'installation':
        return room.area || 0
      default:
        return 1
    }
  }

  const updateSpecifications = (materials: {[key: string]: MaterialOption[]}, quantities: {[key: string]: number}) => {
    const newSpecifications: RoomSpecification[] = []

    Object.entries(materials).forEach(([specType, materialOptions]) => {
      materialOptions.forEach(option => {
        const quantity = getDefaultQuantity(specType, option.item)
        const finalQuantity = quantities[`${specType}-${option.item.id}`] || quantity
        const totalPrice = finalQuantity * option.item.basePrice

        newSpecifications.push({
          roomId: room.id,
          specType,
          material: option.item.name,
          quantity: finalQuantity,
          unitPrice: option.item.basePrice,
          pricebookItemId: option.item.id,
          totalPrice
        })
      })
    })

    onSpecificationChange(newSpecifications)
  }

  const getSpecificationTotal = (specType: string): number => {
    return specifications
      .filter(spec => spec.specType === specType)
      .reduce((total, spec) => total + spec.totalPrice, 0)
  }

  const getTotalForRoom = (): number => {
    return specifications.reduce((total, spec) => total + spec.totalPrice, 0)
  }

  const createMaterialOptions = (category: string): MaterialOption[] => {
    if (!itemsByCategory[category]) return []
    
    return itemsByCategory[category].map(item => ({
      value: item.id,
      label: `${item.name} (${formatCurrency(item.basePrice)}/${item.unitOfMeasure})`,
      item
    }))
  }

  const customSelectStyles = {
    control: (provided: any, state: any) => ({
      ...provided,
      minHeight: '38px',
      fontSize: '0.875rem',
      borderColor: state.isFocused ? '#86b7fe' : '#dee2e6',
      boxShadow: state.isFocused ? '0 0 0 0.125rem rgba(13, 110, 253, 0.25)' : 'none'
    }),
    menu: (provided: any) => ({
      ...provided,
      zIndex: 9999,
      fontSize: '0.875rem'
    }),
    multiValue: (provided: any) => ({
      ...provided,
      backgroundColor: '#e9ecef',
      fontSize: '0.8rem'
    }),
    multiValueLabel: (provided: any) => ({
      ...provided,
      color: '#495057',
      fontSize: '0.8rem'
    })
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
        {SPEC_TYPES.map(specType => {
          const relevantCategories = specType.value === 'subfloor' ? ['Undergulv'] :
                                   specType.value === 'flooring' ? ['Gulvbelægninger', 'Vinyl', 'Parket', 'Fliser'] :
                                   specType.value === 'baseboards' ? ['Fodlister', 'Tilbehør'] :
                                   specType.value === 'installation' ? ['Installation', 'Arbejde'] :
                                   []

          const availableOptions = relevantCategories.flatMap(cat => createMaterialOptions(cat))
          const selectedForThisType = selectedMaterials[specType.value] || []
          const specTotal = getSpecificationTotal(specType.value)

          return (
            <div key={specType.value} className="mb-4">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <label className="form-label fw-semibold mb-0">
                  <i className={`${specType.icon} me-2`}></i>
                  {specType.label}
                </label>
                {specTotal > 0 && (
                  <span className="badge bg-success">
                    {formatCurrency(specTotal)}
                  </span>
                )}
              </div>

              <Select
                isMulti
                value={selectedForThisType}
                onChange={(options) => handleMaterialSelection(specType.value, options as MaterialOption[])}
                options={availableOptions}
                placeholder={`Vælg ${specType.label.toLowerCase()}...`}
                noOptionsMessage={() => "Ingen materialer fundet"}
                styles={customSelectStyles}
                className="mb-2"
              />

              {/* Quantity inputs for selected materials */}
              {selectedForThisType.map(option => {
                const quantity = getDefaultQuantity(specType.value, option.item)
                const currentQuantity = customQuantities[`${specType.value}-${option.item.id}`] || quantity
                const itemTotal = currentQuantity * option.item.basePrice

                return (
                  <div key={option.value} className="d-flex align-items-center mb-2 p-2 bg-light rounded">
                    <div className="flex-grow-1">
                      <div className="small fw-semibold">{option.item.name}</div>
                      <div className="text-muted small">
                        {formatCurrency(option.item.basePrice)}/{option.item.unitOfMeasure}
                      </div>
                    </div>
                    <div className="d-flex align-items-center">
                      <input
                        type="number"
                        className="form-control form-control-sm me-2"
                        style={{ width: '80px' }}
                        value={currentQuantity}
                        min="0"
                        step={specType.value === 'installation' ? '1' : '0.1'}
                        onChange={(e) => handleQuantityChange(
                          specType.value, 
                          option.item.id, 
                          parseFloat(e.target.value) || 0
                        )}
                      />
                      <span className="text-muted small me-2">{option.item.unitOfMeasure}</span>
                      <span className="fw-semibold">{formatCurrency(itemTotal)}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>

      <div className="card-footer bg-light">
        <div className="d-flex justify-content-between align-items-center">
          <span className="fw-semibold">Total for rum:</span>
          <span className="h6 mb-0 text-primary">{formatCurrency(getTotalForRoom())}</span>
        </div>
      </div>
    </div>
  )
}