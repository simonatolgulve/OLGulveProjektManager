'use client'

import React, { useState, useEffect } from 'react'
import { formatCurrency } from '@/lib/danish-utils'

interface RoomData {
  id: string
  name: string
  type: string
  area: number
  floorCode?: string
  materials?: any[]
}

interface RoomDataSidebarProps {
  leadId?: string
  onCopyToEstimation?: (data: any) => void
}

export function RoomDataSidebar({ leadId, onCopyToEstimation }: RoomDataSidebarProps) {
  const [roomData, setRoomData] = useState<RoomData[]>([])
  const [floorPlans, setFloorPlans] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)

  useEffect(() => {
    if (leadId && leadId.startsWith('lead-')) {
      loadRoomData()
    }
  }, [leadId])

  const loadRoomData = async () => {
    if (!leadId) return
    
    setIsLoading(true)
    try {
      // Try to load floor plans and room data for this lead
      const actualLeadId = leadId.replace('lead-', '')
      
      // Check if there are any documents/floor plans for this lead
      const docsResponse = await fetch(`/api/proxy/documents?leadId=${actualLeadId}`)
      if (docsResponse.ok) {
        const docs = await docsResponse.json()
        setFloorPlans(docs.documents || [])
      }

      // Check if there are any rooms defined (from floor plan analysis)
      const roomsResponse = await fetch(`/api/proxy/rooms/lead/${actualLeadId}`)
      if (roomsResponse.ok) {
        const rooms = await roomsResponse.json()
        setRoomData(rooms.rooms || [])
      }
    } catch (error) {
      console.error('Error loading room data:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const copyRoomToEstimation = (room: RoomData) => {
    if (onCopyToEstimation) {
      // Create estimation lines from room data
      const estimationData = {
        description: `${room.name} - ${room.type}`,
        quantity: room.area || 1,
        unit: 'm²',
        unitPrice: 0, // User needs to set price
        category: 'Gulvarbejde',
        roomReference: room.name,
        floorCode: room.floorCode
      }
      
      onCopyToEstimation(estimationData)
    }
  }

  const copyAllRooms = () => {
    if (onCopyToEstimation && roomData.length > 0) {
      roomData.forEach(room => copyRoomToEstimation(room))
    }
  }

  if (!leadId || !leadId.startsWith('lead-')) {
    return null
  }

  return (
    <div className={`room-data-sidebar ${isExpanded ? 'expanded' : 'collapsed'}`}>
      {/* Toggle Button */}
      <button
        className="btn btn-sm btn-outline-primary sidebar-toggle"
        onClick={() => setIsExpanded(!isExpanded)}
        title={isExpanded ? 'Skjul rumdata' : 'Vis rumdata'}
      >
        {isExpanded ? (
          <>
            <i className="bi bi-chevron-right me-1"></i>
            Skjul
          </>
        ) : (
          <>
            <i className="bi bi-house-door me-1"></i>
            Rumdata
          </>
        )}
      </button>

      {/* Sidebar Content */}
      {isExpanded && (
        <div className="sidebar-content">
          <div className="sidebar-header">
            <h6 className="mb-0">Tilgængelige Rumdata</h6>
            <button
              className="btn-close btn-sm"
              onClick={() => setIsExpanded(false)}
            />
          </div>

          <div className="sidebar-body">
            {isLoading ? (
              <div className="text-center py-3">
                <div className="spinner-border spinner-border-sm" />
                <div className="small mt-2">Indlæser...</div>
              </div>
            ) : roomData.length > 0 ? (
              <>
                <div className="mb-3">
                  <button
                    className="btn btn-sm btn-success w-100"
                    onClick={copyAllRooms}
                  >
                    <i className="bi bi-clipboard-plus me-2"></i>
                    Kopiér alle rum
                  </button>
                </div>

                <div className="room-list">
                  {roomData.map(room => (
                    <div key={room.id} className="room-card">
                      <div className="d-flex justify-content-between align-items-start">
                        <div className="flex-grow-1">
                          <h6 className="mb-1">{room.name}</h6>
                          <div className="small text-muted">
                            Type: {room.type}
                          </div>
                          {room.area && (
                            <div className="small text-muted">
                              Areal: {room.area.toFixed(2)} m²
                            </div>
                          )}
                          {room.floorCode && (
                            <div className="small">
                              <span className="badge bg-secondary">
                                {room.floorCode}
                              </span>
                            </div>
                          )}
                        </div>
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => copyRoomToEstimation(room)}
                          title="Kopiér til estimat"
                        >
                          <i className="bi bi-clipboard-plus"></i>
                        </button>
                      </div>
                      
                      {room.materials && room.materials.length > 0 && (
                        <div className="mt-2 pt-2 border-top">
                          <div className="small fw-semibold mb-1">Materialer:</div>
                          {room.materials.map((material: any, idx: number) => (
                            <div key={idx} className="small text-muted">
                              • {material.name}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="alert alert-info small">
                <i className="bi bi-info-circle me-2"></i>
                Ingen rumdata tilgængelig for dette lead.
                <hr />
                <small>
                  Rumdata bliver tilgængelig når:
                  <ul className="mb-0 mt-2">
                    <li>Plantegninger uploades</li>
                    <li>Rum defineres manuelt</li>
                    <li>AI-analyse udføres</li>
                  </ul>
                </small>
              </div>
            )}

            {floorPlans.length > 0 && (
              <div className="mt-3 pt-3 border-top">
                <h6 className="small text-muted mb-2">Plantegninger ({floorPlans.length})</h6>
                {floorPlans.map((plan: any) => (
                  <div key={plan.id} className="small mb-1">
                    <i className="bi bi-file-earmark-pdf me-1"></i>
                    {plan.name}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <style jsx>{`
        .room-data-sidebar {
          position: fixed;
          right: 0;
          top: 50%;
          transform: translateY(-50%);
          z-index: 1030;
          transition: all 0.3s ease;
        }

        .room-data-sidebar.collapsed {
          width: auto;
        }

        .room-data-sidebar.expanded {
          width: 320px;
          background: white;
          border: 1px solid #dee2e6;
          border-radius: 0.5rem 0 0 0.5rem;
          box-shadow: -2px 0 10px rgba(0,0,0,0.1);
        }

        .sidebar-toggle {
          position: absolute;
          left: -100px;
          top: 20px;
          border-radius: 0.5rem 0 0 0.5rem;
          padding: 0.5rem 1rem;
          background: white;
          border-right: none;
        }

        .sidebar-content {
          height: 500px;
          display: flex;
          flex-direction: column;
        }

        .sidebar-header {
          padding: 1rem;
          border-bottom: 1px solid #dee2e6;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .sidebar-body {
          flex: 1;
          overflow-y: auto;
          padding: 1rem;
        }

        .room-card {
          background: #f8f9fa;
          border-radius: 0.375rem;
          padding: 0.75rem;
          margin-bottom: 0.75rem;
        }

        .room-list {
          max-height: 350px;
          overflow-y: auto;
        }
      `}</style>
    </div>
  )
}