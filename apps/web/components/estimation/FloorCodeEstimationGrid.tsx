'use client'

import React, { useState, useEffect } from 'react'
import { ChevronDown, ChevronRight, Save, Calculator, Layers, FileSpreadsheet } from 'lucide-react'
import './FloorCodeEstimationGrid.css'

interface FloorLayer {
  name: string
  type: string
  thickness: number
  material: string
  pricePerM2: number
  color?: string
}

interface FloorCode {
  id: string
  code: string
  name: string
  description: string
  category: string
  area: number
  layers: FloorLayer[]
  materialCost: number
  laborCost: number
  laborHours: number
  totalPrice: number
  selected?: boolean
  roomName?: string
}

interface Room {
  id: string
  name: string
  roomType: string
  area: number
  suggestedFloorCodes?: FloorCode[]
}

interface FloorCodeEstimationGridProps {
  projectId: string
  rooms: Room[]
  onSave?: (selections: any[]) => void
}

export function FloorCodeEstimationGrid({ projectId, rooms, onSave }: FloorCodeEstimationGridProps) {
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const [selections, setSelections] = useState<Map<string, string>>(new Map())
  const [floorCodes, setFloorCodes] = useState<FloorCode[]>([])
  const [loading, setLoading] = useState(false)
  const [totals, setTotals] = useState({
    materialCost: 0,
    laborCost: 0,
    totalArea: 0,
    totalPrice: 0,
    vatAmount: 0,
    dbPercent: 28.57 // Default DB%
  })

  useEffect(() => {
    if (rooms.length > 0) {
      fetchSuggestions()
    }
  }, [rooms])

  const fetchSuggestions = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/proxy/ai-estimation/suggest-floor-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, rooms })
      })
      
      if (response.ok) {
        const data = await response.json()
        processFloorCodes(data.suggestions)
      }
    } catch (error) {
      console.error('Error fetching suggestions:', error)
    } finally {
      setLoading(false)
    }
  }

  const processFloorCodes = (suggestions: any[]) => {
    const codes: FloorCode[] = []
    
    suggestions.forEach(suggestion => {
      suggestion.suggestedFloorCodes.forEach((code: any) => {
        codes.push({
          ...code,
          id: `${suggestion.roomId}-${code.code}`,
          roomName: suggestion.roomName,
          area: suggestion.area
        })
      })
    })
    
    setFloorCodes(codes)
    calculateTotals(codes)
  }

  const calculateTotals = (codes: FloorCode[]) => {
    const selectedCodes = codes.filter(c => c.selected !== false)
    
    const materialCost = selectedCodes.reduce((sum, c) => sum + (c.materialCost || 0), 0)
    const laborCost = selectedCodes.reduce((sum, c) => sum + (c.laborCost || 0), 0)
    const totalArea = selectedCodes.reduce((sum, c) => sum + (c.area || 0), 0)
    const subtotal = materialCost + laborCost
    const overhead = subtotal * 0.15
    const profit = (subtotal + overhead) * 0.20
    const totalBeforeVat = subtotal + overhead + profit
    const vatAmount = totalBeforeVat * 0.25
    const totalPrice = totalBeforeVat + vatAmount
    const dbPercent = (profit / totalBeforeVat) * 100

    setTotals({
      materialCost,
      laborCost,
      totalArea,
      totalPrice,
      vatAmount,
      dbPercent
    })
  }

  const toggleRow = (rowId: string) => {
    const newExpanded = new Set(expandedRows)
    if (newExpanded.has(rowId)) {
      newExpanded.delete(rowId)
    } else {
      newExpanded.add(rowId)
    }
    setExpandedRows(newExpanded)
  }

  const selectFloorCode = (roomId: string, codeId: string) => {
    const newSelections = new Map(selections)
    newSelections.set(roomId, codeId)
    setSelections(newSelections)
    
    // Update selected state
    const updatedCodes = floorCodes.map(code => ({
      ...code,
      selected: code.id === codeId || selections.has(code.id)
    }))
    setFloorCodes(updatedCodes)
    calculateTotals(updatedCodes)
  }

  const handleSave = async () => {
    const selectedItems = Array.from(selections.entries()).map(([roomId, codeId]) => {
      const code = floorCodes.find(c => c.id === codeId)
      return {
        roomId: roomId.split('-')[0],
        floorCode: code?.code,
        adjustments: {}
      }
    })
    
    if (onSave) {
      onSave(selectedItems)
    }
    
    // Apply to backend
    try {
      const response = await fetch('/api/proxy/ai-estimation/apply-floor-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          selections: selectedItems
        })
      })
      
      if (response.ok) {
        console.log('Floor codes applied successfully')
      }
    } catch (error) {
      console.error('Error applying floor codes:', error)
    }
  }

  const renderFloorLayers = (layers: FloorLayer[]) => {
    const maxThickness = Math.max(...layers.map(l => l.thickness))
    
    return (
      <div className="floor-layers-visual">
        <div className="layers-container">
          {layers.map((layer, index) => (
            <div
              key={index}
              className="layer"
              style={{
                backgroundColor: layer.color || '#ccc',
                height: `${Math.max(20, (layer.thickness / maxThickness) * 60)}px`
              }}
              title={`${layer.name} - ${layer.thickness}mm`}
            >
              <span className="layer-label">{layer.name}</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="floor-code-estimation-grid">
      <div className="grid-header">
        <h3>
          <FileSpreadsheet className="icon" />
          Gulvkode Estimering - AI Forslag
        </h3>
        <button className="btn-save" onClick={handleSave}>
          <Save size={16} />
          Gem Valg
        </button>
      </div>

      <div className="grid-table">
        <table>
          <thead>
            <tr>
              <th style={{ width: '30px' }}></th>
              <th style={{ width: '100px' }}>Gulvkode</th>
              <th style={{ width: '150px' }}>Rum</th>
              <th>Beskrivelse</th>
              <th style={{ width: '80px' }}>Areal m²</th>
              <th style={{ width: '100px' }}>Material DKK</th>
              <th style={{ width: '100px' }}>Arbejde DKK</th>
              <th style={{ width: '120px' }}>Total DKK</th>
              <th style={{ width: '80px' }}>Vælg</th>
            </tr>
          </thead>
          <tbody>
            {floorCodes.map((code) => (
              <React.Fragment key={code.id}>
                <tr className={`main-row ${code.selected ? 'selected' : ''}`}>
                  <td>
                    <button
                      className="expand-btn"
                      onClick={() => toggleRow(code.id)}
                    >
                      {expandedRows.has(code.id) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                  </td>
                  <td className="code-cell">{code.code}</td>
                  <td className="room-cell">{code.roomName}</td>
                  <td>{code.name}</td>
                  <td className="number-cell">{code.area.toFixed(2)}</td>
                  <td className="number-cell currency">{code.materialCost.toFixed(2)}</td>
                  <td className="number-cell currency">{code.laborCost.toFixed(2)}</td>
                  <td className="number-cell currency total">{code.totalPrice.toFixed(2)}</td>
                  <td>
                    <input
                      type="radio"
                      name={`room-${code.roomName}`}
                      checked={code.selected}
                      onChange={() => selectFloorCode(code.id.split('-')[0], code.id)}
                    />
                  </td>
                </tr>
                {expandedRows.has(code.id) && (
                  <tr className="detail-row">
                    <td colSpan={9}>
                      <div className="detail-content">
                        <div className="layer-visualization">
                          <h4>
                            <Layers size={16} />
                            Lag Opbygning
                          </h4>
                          {renderFloorLayers(code.layers)}
                        </div>
                        <div className="layer-details">
                          <table className="components-table">
                            <thead>
                              <tr>
                                <th>Komponent</th>
                                <th>Material</th>
                                <th>Tykkelse</th>
                                <th>Pris/m²</th>
                                <th>Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {code.layers.map((layer, idx) => (
                                <tr key={idx}>
                                  <td>{layer.name}</td>
                                  <td>{layer.material}</td>
                                  <td>{layer.thickness} mm</td>
                                  <td>{layer.pricePerM2.toFixed(2)} kr</td>
                                  <td>{(layer.pricePerM2 * code.area).toFixed(2)} kr</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr className="totals-row">
              <td colSpan={4}>TOTAL</td>
              <td className="number-cell">{totals.totalArea.toFixed(2)} m²</td>
              <td className="number-cell currency">{totals.materialCost.toFixed(2)}</td>
              <td className="number-cell currency">{totals.laborCost.toFixed(2)}</td>
              <td className="number-cell currency total">{totals.totalPrice.toFixed(2)}</td>
              <td></td>
            </tr>
            <tr className="summary-row">
              <td colSpan={9}>
                <div className="summary-boxes">
                  <div className="summary-box blue">
                    <span>Salgspris m² (vælg afrunding)</span>
                    <strong>{(totals.totalPrice / totals.totalArea || 0).toFixed(2)} kr</strong>
                  </div>
                  <div className="summary-box green">
                    <span>DB sum:</span>
                    <strong>{((totals.totalPrice - totals.vatAmount) * 0.2857).toFixed(2)} kr</strong>
                  </div>
                  <div className="summary-box green">
                    <span>DB %:</span>
                    <strong>{totals.dbPercent.toFixed(2)}%</strong>
                  </div>
                  <div className="summary-box orange">
                    <span>Moms (25%):</span>
                    <strong>{totals.vatAmount.toFixed(2)} kr</strong>
                  </div>
                </div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {loading && (
        <div className="loading-overlay">
          <Calculator className="spinning" />
          <p>Beregner gulvkode forslag...</p>
        </div>
      )}
    </div>
  )
}