'use client'

import React, { useState } from 'react'
import { formatCurrency } from '@/lib/danish-utils'

interface EstimationLine {
  id: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
  totalPrice: number
  category?: string
  roomReference?: string
}

interface ManualEstimationEntryProps {
  estimationLines: EstimationLine[]
  onLinesChange: (lines: EstimationLine[]) => void
  pricebookItems?: any[]
}

export function ManualEstimationEntry({ 
  estimationLines, 
  onLinesChange,
  pricebookItems = []
}: ManualEstimationEntryProps) {
  const [newLine, setNewLine] = useState<Partial<EstimationLine>>({
    description: '',
    quantity: 1,
    unit: 'm²',
    unitPrice: 0,
    category: 'Gulvarbejde'
  })

  const categories = [
    'Gulvarbejde',
    'Forberedelse',
    'Materialer',
    'Finish',
    'Transport',
    'Andet'
  ]

  const units = ['m²', 'stk', 'lbm', 'time', 'kg', 'l']

  const addLine = () => {
    if (newLine.description && newLine.quantity && newLine.unitPrice) {
      const line: EstimationLine = {
        id: `line-${Date.now()}`,
        description: newLine.description || '',
        quantity: newLine.quantity || 1,
        unit: newLine.unit || 'm²',
        unitPrice: newLine.unitPrice || 0,
        totalPrice: (newLine.quantity || 1) * (newLine.unitPrice || 0),
        category: newLine.category,
        roomReference: newLine.roomReference
      }
      
      onLinesChange([...estimationLines, line])
      
      // Reset form
      setNewLine({
        description: '',
        quantity: 1,
        unit: 'm²',
        unitPrice: 0,
        category: 'Gulvarbejde'
      })
    }
  }

  const updateLine = (id: string, updates: Partial<EstimationLine>) => {
    const updatedLines = estimationLines.map(line => {
      if (line.id === id) {
        const updated = { ...line, ...updates }
        updated.totalPrice = updated.quantity * updated.unitPrice
        return updated
      }
      return line
    })
    onLinesChange(updatedLines)
  }

  const removeLine = (id: string) => {
    onLinesChange(estimationLines.filter(line => line.id !== id))
  }

  const importFromPricebook = (item: any) => {
    setNewLine({
      description: item.name,
      quantity: 1,
      unit: item.unitOfMeasure,
      unitPrice: item.basePrice,
      category: item.category
    })
  }

  const groupedLines = estimationLines.reduce((acc, line) => {
    const category = line.category || 'Andet'
    if (!acc[category]) acc[category] = []
    acc[category].push(line)
    return acc
  }, {} as Record<string, EstimationLine[]>)

  const calculateCategoryTotal = (lines: EstimationLine[]) => {
    return lines.reduce((sum, line) => sum + line.totalPrice, 0)
  }

  return (
    <div className="manual-estimation-entry">
      {/* Add New Line Form */}
      <div className="card mb-4">
        <div className="card-header bg-primary text-white">
          <h5 className="mb-0">Tilføj Estimatlinje</h5>
        </div>
        <div className="card-body">
          <div className="row g-3">
            <div className="col-md-6">
              <label className="form-label">Beskrivelse</label>
              <input
                type="text"
                className="form-control"
                value={newLine.description}
                onChange={(e) => setNewLine({ ...newLine, description: e.target.value })}
                placeholder="Fx. Gulvslibning, egetræsparket..."
              />
            </div>
            
            <div className="col-md-2">
              <label className="form-label">Kategori</label>
              <select
                className="form-select"
                value={newLine.category}
                onChange={(e) => setNewLine({ ...newLine, category: e.target.value })}
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="col-md-2">
              <label className="form-label">Rum (valgfrit)</label>
              <input
                type="text"
                className="form-control"
                value={newLine.roomReference}
                onChange={(e) => setNewLine({ ...newLine, roomReference: e.target.value })}
                placeholder="Fx. Stue"
              />
            </div>

            <div className="col-md-2">
              <label className="form-label">Antal</label>
              <input
                type="number"
                className="form-control"
                value={newLine.quantity}
                onChange={(e) => setNewLine({ ...newLine, quantity: parseFloat(e.target.value) || 0 })}
                step="0.01"
              />
            </div>

            <div className="col-md-2">
              <label className="form-label">Enhed</label>
              <select
                className="form-select"
                value={newLine.unit}
                onChange={(e) => setNewLine({ ...newLine, unit: e.target.value })}
              >
                {units.map(unit => (
                  <option key={unit} value={unit}>{unit}</option>
                ))}
              </select>
            </div>

            <div className="col-md-3">
              <label className="form-label">Pris pr. enhed (DKK)</label>
              <input
                type="number"
                className="form-control"
                value={newLine.unitPrice}
                onChange={(e) => setNewLine({ ...newLine, unitPrice: parseFloat(e.target.value) || 0 })}
                step="0.01"
              />
            </div>

            <div className="col-md-3">
              <label className="form-label">Total</label>
              <div className="form-control bg-light">
                {formatCurrency((newLine.quantity || 0) * (newLine.unitPrice || 0))}
              </div>
            </div>

            <div className="col-md-4 d-flex align-items-end">
              <button
                className="btn btn-success w-100"
                onClick={addLine}
                disabled={!newLine.description || !newLine.quantity || !newLine.unitPrice}
              >
                <i className="bi bi-plus-circle me-2"></i>
                Tilføj Linje
              </button>
            </div>
          </div>

          {/* Quick Import from Pricebook */}
          {pricebookItems.length > 0 && (
            <div className="mt-3">
              <label className="form-label text-muted">Hurtig import fra prisliste:</label>
              <select 
                className="form-select form-select-sm"
                onChange={(e) => {
                  const item = pricebookItems.find(i => i.id === e.target.value)
                  if (item) importFromPricebook(item)
                }}
                value=""
              >
                <option value="">-- Vælg fra prisliste --</option>
                {pricebookItems.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name} - {formatCurrency(item.basePrice)}/{item.unitOfMeasure}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Estimation Lines by Category */}
      {Object.keys(groupedLines).length > 0 ? (
        Object.entries(groupedLines).map(([category, lines]) => (
          <div key={category} className="card mb-3">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h6 className="mb-0">{category}</h6>
              <span className="badge bg-primary">
                {formatCurrency(calculateCategoryTotal(lines))}
              </span>
            </div>
            <div className="card-body p-0">
              <div className="table-responsive">
                <table className="table table-sm mb-0">
                  <thead>
                    <tr>
                      <th>Beskrivelse</th>
                      <th>Rum</th>
                      <th className="text-end">Antal</th>
                      <th>Enhed</th>
                      <th className="text-end">Pris/enhed</th>
                      <th className="text-end">Total</th>
                      <th style={{width: "50px"}}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map(line => (
                      <tr key={line.id}>
                        <td>
                          <input
                            type="text"
                            className="form-control form-control-sm border-0"
                            value={line.description}
                            onChange={(e) => updateLine(line.id, { description: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="form-control form-control-sm border-0"
                            value={line.roomReference || ''}
                            onChange={(e) => updateLine(line.id, { roomReference: e.target.value })}
                            placeholder="-"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="form-control form-control-sm border-0 text-end"
                            value={line.quantity}
                            onChange={(e) => updateLine(line.id, { quantity: parseFloat(e.target.value) || 0 })}
                            step="0.01"
                          />
                        </td>
                        <td>
                          <select
                            className="form-select form-select-sm border-0"
                            value={line.unit}
                            onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                          >
                            {units.map(unit => (
                              <option key={unit} value={unit}>{unit}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            type="number"
                            className="form-control form-control-sm border-0 text-end"
                            value={line.unitPrice}
                            onChange={(e) => updateLine(line.id, { unitPrice: parseFloat(e.target.value) || 0 })}
                            step="0.01"
                          />
                        </td>
                        <td className="text-end fw-semibold">
                          {formatCurrency(line.totalPrice)}
                        </td>
                        <td>
                          <button
                            className="btn btn-sm btn-link text-danger p-0"
                            onClick={() => removeLine(line.id)}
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
          </div>
        ))
      ) : (
        <div className="alert alert-info">
          <i className="bi bi-info-circle me-2"></i>
          Ingen estimatlinjer endnu. Brug formularen ovenfor til at tilføje linjer.
        </div>
      )}
    </div>
  )
}