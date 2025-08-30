'use client'

import { useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'

export default function EstimationTestPage() {
  const [projectId, setProjectId] = useState('test-project-123')
  const [floorCodes, setFloorCodes] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  const [newFloorCode, setNewFloorCode] = useState({
    code: 'FC001',
    name: 'Test Gulvkode',
    description: 'Test gulvkode med 25% moms',
    area: 45,
    roomType: 'Stue',
    priority: 'MEDIUM'
  })
  
  const createFloorCode = async () => {
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch('/api/proxy/floor-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...newFloorCode,
          projectId
        })
      })
      
      if (response.ok) {
        const data = await response.json()
        setFloorCodes([...floorCodes, data])
        // Update code for next creation
        setNewFloorCode(prev => ({
          ...prev,
          code: `FC${String(floorCodes.length + 2).padStart(3, '0')}`
        }))
      } else {
        const error = await response.text()
        setError(`Failed to create: ${error}`)
      }
    } catch (err) {
      setError(`Error: ${err}`)
    } finally {
      setLoading(false)
    }
  }
  
  const loadFloorCodes = async () => {
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`/api/proxy/floor-codes/project/${projectId}`)
      
      if (response.ok) {
        const data = await response.json()
        setFloorCodes(data.floorCodes || [])
      } else {
        const error = await response.text()
        setError(`Failed to load: ${error}`)
      }
    } catch (err) {
      setError(`Error: ${err}`)
    } finally {
      setLoading(false)
    }
  }
  
  const calculateFloorCode = async (floorCodeId: string) => {
    try {
      const response = await fetch(`/api/proxy/floor-codes/${floorCodeId}/calculate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          includeLabor: true,
          laborRate: 450
        })
      })
      
      if (response.ok) {
        const data = await response.json()
        alert(`Calculation complete! Total: DKK ${data.calculation?.totalAmount?.toFixed(2) || 0}`)
        loadFloorCodes() // Reload to see updated calculations
      }
    } catch (err) {
      console.error('Calculate error:', err)
    }
  }
  
  return (
    <AppLayout>
      <div className="container-fluid">
        <div className="row">
          <div className="col-12">
            <h1 className="h3 mb-4">🧪 Estimation System Test</h1>
            
            {/* Create Floor Code Form */}
            <div className="card mb-4">
              <div className="card-header bg-primary text-white">
                <h5 className="mb-0">Create New Floor Code</h5>
              </div>
              <div className="card-body">
                <div className="row g-3">
                  <div className="col-md-2">
                    <label className="form-label">Code</label>
                    <input
                      type="text"
                      className="form-control"
                      value={newFloorCode.code}
                      onChange={(e) => setNewFloorCode({...newFloorCode, code: e.target.value})}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label">Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={newFloorCode.name}
                      onChange={(e) => setNewFloorCode({...newFloorCode, name: e.target.value})}
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label">Area (m²)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={newFloorCode.area}
                      onChange={(e) => setNewFloorCode({...newFloorCode, area: Number(e.target.value)})}
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label">Room Type</label>
                    <select
                      className="form-select"
                      value={newFloorCode.roomType}
                      onChange={(e) => setNewFloorCode({...newFloorCode, roomType: e.target.value})}
                    >
                      <option value="Stue">Stue</option>
                      <option value="Soveværelse">Soveværelse</option>
                      <option value="Køkken">Køkken</option>
                      <option value="Badeværelse">Badeværelse</option>
                      <option value="Gang">Gang</option>
                      <option value="Kontor">Kontor</option>
                    </select>
                  </div>
                  <div className="col-md-2">
                    <label className="form-label">Priority</label>
                    <select
                      className="form-select"
                      value={newFloorCode.priority}
                      onChange={(e) => setNewFloorCode({...newFloorCode, priority: e.target.value})}
                    >
                      <option value="LOW">Lav</option>
                      <option value="MEDIUM">Mellem</option>
                      <option value="HIGH">Høj</option>
                      <option value="URGENT">Akut</option>
                    </select>
                  </div>
                </div>
                <div className="row mt-3">
                  <div className="col-12">
                    <label className="form-label">Description</label>
                    <textarea
                      className="form-control"
                      rows={2}
                      value={newFloorCode.description}
                      onChange={(e) => setNewFloorCode({...newFloorCode, description: e.target.value})}
                    />
                  </div>
                </div>
                <div className="mt-3">
                  <button 
                    className="btn btn-primary me-2"
                    onClick={createFloorCode}
                    disabled={loading}
                  >
                    {loading ? 'Creating...' : '➕ Create Floor Code'}
                  </button>
                  <button 
                    className="btn btn-secondary"
                    onClick={loadFloorCodes}
                    disabled={loading}
                  >
                    {loading ? 'Loading...' : '🔄 Load Floor Codes'}
                  </button>
                </div>
              </div>
            </div>
            
            {/* Error Display */}
            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}
            
            {/* Floor Codes List */}
            <div className="card">
              <div className="card-header bg-success text-white">
                <h5 className="mb-0">Floor Codes ({floorCodes.length})</h5>
              </div>
              <div className="card-body">
                {floorCodes.length === 0 ? (
                  <p className="text-muted">No floor codes yet. Create one above!</p>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-hover">
                      <thead>
                        <tr>
                          <th>Code</th>
                          <th>Name</th>
                          <th>Area</th>
                          <th>Room Type</th>
                          <th>Status</th>
                          <th>Priority</th>
                          <th>Components</th>
                          <th>Total (DKK)</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {floorCodes.map((fc) => {
                          const latestCalc = fc.calculations?.find((c: any) => c.isLatest)
                          return (
                            <tr key={fc.id}>
                              <td><strong>{fc.code}</strong></td>
                              <td>{fc.name}</td>
                              <td>{fc.area} m²</td>
                              <td>{fc.roomType}</td>
                              <td>
                                <span className={`badge bg-${fc.status === 'DRAFT' ? 'secondary' : 'primary'}`}>
                                  {fc.status}
                                </span>
                              </td>
                              <td>
                                <span className={`badge bg-${fc.priority === 'HIGH' ? 'warning' : fc.priority === 'URGENT' ? 'danger' : 'info'}`}>
                                  {fc.priority}
                                </span>
                              </td>
                              <td>{fc._count?.components || 0}</td>
                              <td>
                                {latestCalc ? (
                                  <div>
                                    <strong>{latestCalc.totalAmount.toFixed(2)}</strong>
                                    <small className="d-block text-muted">
                                      Excl. VAT: {latestCalc.subtotal.toFixed(2)}
                                    </small>
                                    <small className="d-block text-success">
                                      VAT (25%): {latestCalc.taxAmount.toFixed(2)}
                                    </small>
                                  </div>
                                ) : '-'}
                              </td>
                              <td>
                                <button
                                  className="btn btn-sm btn-outline-primary"
                                  onClick={() => calculateFloorCode(fc.id)}
                                >
                                  📊 Calculate
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
            
            {/* Info Card */}
            <div className="card mt-4 border-info">
              <div className="card-body">
                <h5 className="card-title text-info">ℹ️ System Information</h5>
                <ul className="mb-0">
                  <li><strong>Danish VAT:</strong> 25% automatically applied</li>
                  <li><strong>Labor Rate:</strong> 450 DKK/hour (0.5 hours per m²)</li>
                  <li><strong>Overhead:</strong> 15% of material + labor costs</li>
                  <li><strong>Profit Margin:</strong> 20% added to total</li>
                  <li><strong>Project ID:</strong> {projectId}</li>
                  <li><strong>API Endpoint:</strong> /api/proxy/floor-codes</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  )
}