'use client'

import React, { useState, useEffect } from 'react'
import { formatCurrency } from '@/lib/danish-utils'

interface Room {
  id: string
  name: string
  type: string
  area: number
  floorType: string
  materials: RoomMaterial[]
  laborHours: number
  notes?: string
}

interface RoomMaterial {
  id: string
  name: string
  quantity: number
  unit: string
  unitPrice: number
  totalPrice: number
}

interface RoomEstimationGridProps {
  projectId: string
  floorCodeId: string
  onCalculationUpdate?: (total: number) => void
}

export function RoomEstimationGrid({ projectId, floorCodeId, onCalculationUpdate }: RoomEstimationGridProps) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [showAddRoom, setShowAddRoom] = useState(false)
  const [editingRoom, setEditingRoom] = useState<string | null>(null)
  
  // Default room types
  const roomTypes = [
    'Badeværelse',
    'Køkken',
    'Stue',
    'Soveværelse',
    'Gang',
    'Entre',
    'Kontor',
    'Bryggers'
  ]
  
  // Default floor types
  const floorTypes = [
    'Vinyl',
    'Laminat',
    'Parket',
    'Klinker',
    'Tæppe',
    'Epoxy',
    'Beton'
  ]

  // Add default room
  useEffect(() => {
    if (rooms.length === 0) {
      setRooms([
        {
          id: 'room-1',
          name: 'Stue',
          type: 'Stue',
          area: 25,
          floorType: 'Vinyl',
          laborHours: 4,
          materials: [
            {
              id: 'mat-1',
              name: 'Vinyl planker',
              quantity: 25,
              unit: 'm²',
              unitPrice: 450,
              totalPrice: 11250
            },
            {
              id: 'mat-2',
              name: 'Underlag',
              quantity: 25,
              unit: 'm²',
              unitPrice: 50,
              totalPrice: 1250
            },
            {
              id: 'mat-3',
              name: 'Lister',
              quantity: 20,
              unit: 'm',
              unitPrice: 35,
              totalPrice: 700
            }
          ]
        }
      ])
    }
  }, [])

  // Calculate totals
  const calculateTotals = () => {
    const materialTotal = rooms.reduce((total, room) => {
      const roomMaterialTotal = room.materials.reduce((sum, mat) => sum + mat.totalPrice, 0)
      return total + roomMaterialTotal
    }, 0)
    
    const laborTotal = rooms.reduce((total, room) => {
      return total + (room.laborHours * 450) // 450 kr/hour labor rate
    }, 0)
    
    const subtotal = materialTotal + laborTotal
    const vat = subtotal * 0.25
    const total = subtotal + vat
    
    if (onCalculationUpdate) {
      onCalculationUpdate(total)
    }
    
    return {
      materials: materialTotal,
      labor: laborTotal,
      subtotal,
      vat,
      total
    }
  }

  const totals = calculateTotals()

  // Add new room
  const addRoom = () => {
    const newRoom: Room = {
      id: `room-${Date.now()}`,
      name: `Rum ${rooms.length + 1}`,
      type: 'Stue',
      area: 0,
      floorType: 'Vinyl',
      laborHours: 0,
      materials: []
    }
    setRooms([...rooms, newRoom])
    setEditingRoom(newRoom.id)
    setShowAddRoom(false)
  }

  // Update room
  const updateRoom = (roomId: string, updates: Partial<Room>) => {
    setRooms(rooms.map(room => 
      room.id === roomId ? { ...room, ...updates } : room
    ))
  }

  // Delete room
  const deleteRoom = (roomId: string) => {
    setRooms(rooms.filter(room => room.id !== roomId))
  }

  // Add material to room
  const addMaterial = (roomId: string) => {
    const room = rooms.find(r => r.id === roomId)
    if (!room) return
    
    const newMaterial: RoomMaterial = {
      id: `mat-${Date.now()}`,
      name: 'Nyt materiale',
      quantity: 0,
      unit: 'm²',
      unitPrice: 0,
      totalPrice: 0
    }
    
    updateRoom(roomId, {
      materials: [...room.materials, newMaterial]
    })
  }

  // Update material
  const updateMaterial = (roomId: string, materialId: string, updates: Partial<RoomMaterial>) => {
    const room = rooms.find(r => r.id === roomId)
    if (!room) return
    
    const updatedMaterials = room.materials.map(mat => {
      if (mat.id === materialId) {
        const updated = { ...mat, ...updates }
        // Recalculate total if quantity or price changed
        if ('quantity' in updates || 'unitPrice' in updates) {
          updated.totalPrice = updated.quantity * updated.unitPrice
        }
        return updated
      }
      return mat
    })
    
    updateRoom(roomId, { materials: updatedMaterials })
  }

  // Delete material
  const deleteMaterial = (roomId: string, materialId: string) => {
    const room = rooms.find(r => r.id === roomId)
    if (!room) return
    
    updateRoom(roomId, {
      materials: room.materials.filter(mat => mat.id !== materialId)
    })
  }

  return (
    <div className="room-estimation-grid">
      {/* Header */}
      <div className="d-flex justify-content-between align-items-center mb-4">
        <h4>Rum-for-rum Estimering</h4>
        <button 
          className="btn btn-primary"
          onClick={() => setShowAddRoom(true)}
        >
          <i className="bi bi-plus-circle me-2"></i>
          Tilføj Rum
        </button>
      </div>

      {/* Rooms List */}
      <div className="accordion" id="roomsAccordion">
        {rooms.map((room, index) => (
          <div key={room.id} className="accordion-item">
            <h2 className="accordion-header">
              <button 
                className="accordion-button"
                type="button"
                data-bs-toggle="collapse"
                data-bs-target={`#room-${room.id}`}
              >
                <div className="d-flex justify-content-between w-100 me-3">
                  <span>
                    <strong>{room.name}</strong> - {room.type} ({room.area} m²)
                  </span>
                  <span>
                    {formatCurrency(
                      room.materials.reduce((sum, mat) => sum + mat.totalPrice, 0) +
                      room.laborHours * 450
                    )}
                  </span>
                </div>
              </button>
            </h2>
            <div 
              id={`room-${room.id}`}
              className="accordion-collapse collapse show"
              data-bs-parent="#roomsAccordion"
            >
              <div className="accordion-body">
                {/* Room Details */}
                <div className="row mb-3">
                  <div className="col-md-3">
                    <label className="form-label">Rum navn</label>
                    <input
                      type="text"
                      className="form-control"
                      value={room.name}
                      onChange={(e) => updateRoom(room.id, { name: e.target.value })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label">Type</label>
                    <select
                      className="form-select"
                      value={room.type}
                      onChange={(e) => updateRoom(room.id, { type: e.target.value })}
                    >
                      {roomTypes.map(type => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-2">
                    <label className="form-label">Areal (m²)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={room.area}
                      onChange={(e) => updateRoom(room.id, { area: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label">Gulvtype</label>
                    <select
                      className="form-select"
                      value={room.floorType}
                      onChange={(e) => updateRoom(room.id, { floorType: e.target.value })}
                    >
                      {floorTypes.map(type => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-2">
                    <label className="form-label">Timer</label>
                    <input
                      type="number"
                      className="form-control"
                      value={room.laborHours}
                      onChange={(e) => updateRoom(room.id, { laborHours: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                </div>

                {/* Materials Table */}
                <div className="materials-section">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <h6>Materialer</h6>
                    <button 
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => addMaterial(room.id)}
                    >
                      <i className="bi bi-plus"></i> Tilføj Materiale
                    </button>
                  </div>
                  
                  <table className="table table-sm">
                    <thead>
                      <tr>
                        <th>Materiale</th>
                        <th width="100">Mængde</th>
                        <th width="80">Enhed</th>
                        <th width="120">Enhedspris</th>
                        <th width="120">Total</th>
                        <th width="50"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {room.materials.map(material => (
                        <tr key={material.id}>
                          <td>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={material.name}
                              onChange={(e) => updateMaterial(room.id, material.id, { name: e.target.value })}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              className="form-control form-control-sm"
                              value={material.quantity}
                              onChange={(e) => updateMaterial(room.id, material.id, { quantity: parseFloat(e.target.value) || 0 })}
                            />
                          </td>
                          <td>
                            <select
                              className="form-select form-select-sm"
                              value={material.unit}
                              onChange={(e) => updateMaterial(room.id, material.id, { unit: e.target.value })}
                            >
                              <option value="m²">m²</option>
                              <option value="m">m</option>
                              <option value="stk">stk</option>
                              <option value="kg">kg</option>
                              <option value="L">L</option>
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              className="form-control form-control-sm"
                              value={material.unitPrice}
                              onChange={(e) => updateMaterial(room.id, material.id, { unitPrice: parseFloat(e.target.value) || 0 })}
                            />
                          </td>
                          <td className="text-end">
                            {formatCurrency(material.totalPrice)}
                          </td>
                          <td>
                            <button
                              className="btn btn-sm btn-link text-danger"
                              onClick={() => deleteMaterial(room.id, material.id)}
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          </td>
                        </tr>
                      ))}
                      {room.materials.length === 0 && (
                        <tr>
                          <td colSpan={6} className="text-center text-muted">
                            Ingen materialer tilføjet
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Room Actions */}
                <div className="mt-3 d-flex justify-content-end">
                  <button 
                    className="btn btn-sm btn-outline-danger"
                    onClick={() => deleteRoom(room.id)}
                  >
                    <i className="bi bi-trash me-1"></i>
                    Slet Rum
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Summary */}
      <div className="card mt-4">
        <div className="card-body">
          <h5 className="card-title">Opsummering</h5>
          <div className="row">
            <div className="col-md-6">
              <table className="table table-sm">
                <tbody>
                  <tr>
                    <td>Total areal:</td>
                    <td className="text-end">{rooms.reduce((sum, r) => sum + r.area, 0)} m²</td>
                  </tr>
                  <tr>
                    <td>Antal rum:</td>
                    <td className="text-end">{rooms.length}</td>
                  </tr>
                  <tr>
                    <td>Total arbejdstimer:</td>
                    <td className="text-end">{rooms.reduce((sum, r) => sum + r.laborHours, 0)} timer</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="col-md-6">
              <table className="table table-sm">
                <tbody>
                  <tr>
                    <td>Materialer:</td>
                    <td className="text-end">{formatCurrency(totals.materials)}</td>
                  </tr>
                  <tr>
                    <td>Arbejdsløn:</td>
                    <td className="text-end">{formatCurrency(totals.labor)}</td>
                  </tr>
                  <tr>
                    <td>Subtotal:</td>
                    <td className="text-end">{formatCurrency(totals.subtotal)}</td>
                  </tr>
                  <tr>
                    <td>Moms (25%):</td>
                    <td className="text-end">{formatCurrency(totals.vat)}</td>
                  </tr>
                  <tr className="fw-bold">
                    <td>Total:</td>
                    <td className="text-end">{formatCurrency(totals.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Add Room Modal */}
      {showAddRoom && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Tilføj Nyt Rum</h5>
                <button 
                  type="button" 
                  className="btn-close"
                  onClick={() => setShowAddRoom(false)}
                ></button>
              </div>
              <div className="modal-body">
                <p>Klik "Tilføj" for at oprette et nyt rum til estimering.</p>
              </div>
              <div className="modal-footer">
                <button 
                  type="button" 
                  className="btn btn-secondary"
                  onClick={() => setShowAddRoom(false)}
                >
                  Annuller
                </button>
                <button 
                  type="button" 
                  className="btn btn-primary"
                  onClick={addRoom}
                >
                  Tilføj
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}