'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { 
  FloorCode, 
  FloorCodeStatus, 
  FloorCodePriority, 
  DanishLabels,
  Project,
  EstimationTemplate
} from '@/lib/types/estimation'
import { formatCurrency } from '@/lib/danish-utils'

interface FloorCodeOverviewProps {
  project: Project
  onSelectFloorCode: (floorCode: FloorCode) => void
  onCreateFloorCode: () => void
}

export function FloorCodeOverview({ 
  project, 
  onSelectFloorCode, 
  onCreateFloorCode 
}: FloorCodeOverviewProps) {
  const [floorCodes, setFloorCodes] = useState<FloorCode[]>([])
  const [filteredFloorCodes, setFilteredFloorCodes] = useState<FloorCode[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  
  // Filter and search state
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<FloorCodeStatus | 'ALL'>('ALL')
  const [priorityFilter, setPriorityFilter] = useState<FloorCodePriority | 'ALL'>('ALL')
  const [sortBy, setSortBy] = useState<'code' | 'name' | 'status' | 'priority' | 'updated'>('code')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')

  // Summary calculations
  const [summary, setSummary] = useState({
    totalCodes: 0,
    totalAmount: 0,
    byStatus: {} as Record<FloorCodeStatus, number>,
    byPriority: {} as Record<FloorCodePriority, number>
  })

  // Load floor codes
  const loadFloorCodes = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`/api/proxy/floor-codes/project/${project.id}`)
      if (!response.ok) {
        throw new Error('Failed to load floor codes')
      }
      
      const data = await response.json()
      setFloorCodes(data.floorCodes || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setIsLoading(false)
    }
  }, [project.id])

  // Calculate summary
  const calculateSummary = useCallback((codes: FloorCode[]) => {
    const byStatus = {} as Record<FloorCodeStatus, number>
    const byPriority = {} as Record<FloorCodePriority, number>
    let totalAmount = 0

    // Initialize counters
    Object.values(FloorCodeStatus).forEach(status => {
      byStatus[status] = 0
    })
    Object.values(FloorCodePriority).forEach(priority => {
      byPriority[priority] = 0
    })

    codes.forEach(code => {
      byStatus[code.status]++
      byPriority[code.priority]++
      
      // Add latest calculation total
      if (code.calculations && code.calculations.length > 0) {
        const latestCalculation = code.calculations.find(calc => calc.isLatest)
        if (latestCalculation) {
          totalAmount += latestCalculation.totalAmount
        }
      }
    })

    setSummary({
      totalCodes: codes.length,
      totalAmount,
      byStatus,
      byPriority
    })
  }, [])

  // Filter and sort floor codes
  const applyFiltersAndSort = useCallback(() => {
    let filtered = [...floorCodes]

    // Apply search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      filtered = filtered.filter(code => 
        code.code.toLowerCase().includes(term) ||
        code.name.toLowerCase().includes(term) ||
        code.description?.toLowerCase().includes(term) ||
        code.roomType?.toLowerCase().includes(term)
      )
    }

    // Apply status filter
    if (statusFilter !== 'ALL') {
      filtered = filtered.filter(code => code.status === statusFilter)
    }

    // Apply priority filter
    if (priorityFilter !== 'ALL') {
      filtered = filtered.filter(code => code.priority === priorityFilter)
    }

    // Apply sorting
    filtered.sort((a, b) => {
      let aValue: any
      let bValue: any

      switch (sortBy) {
        case 'code':
          aValue = a.code
          bValue = b.code
          break
        case 'name':
          aValue = a.name
          bValue = b.name
          break
        case 'status':
          aValue = a.status
          bValue = b.status
          break
        case 'priority':
          aValue = a.priority
          bValue = b.priority
          break
        case 'updated':
          aValue = new Date(a.updatedAt)
          bValue = new Date(b.updatedAt)
          break
        default:
          aValue = a.code
          bValue = b.code
      }

      if (sortOrder === 'asc') {
        return aValue < bValue ? -1 : aValue > bValue ? 1 : 0
      } else {
        return aValue > bValue ? -1 : aValue < bValue ? 1 : 0
      }
    })

    setFilteredFloorCodes(filtered)
    calculateSummary(filtered)
  }, [floorCodes, searchTerm, statusFilter, priorityFilter, sortBy, sortOrder, calculateSummary])

  // Effects
  useEffect(() => {
    loadFloorCodes()
  }, [loadFloorCodes])

  useEffect(() => {
    applyFiltersAndSort()
  }, [applyFiltersAndSort])

  // Handle sort change
  const handleSort = (field: typeof sortBy) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(field)
      setSortOrder('asc')
    }
  }

  // Get status badge class
  const getStatusBadgeClass = (status: FloorCodeStatus) => {
    switch (status) {
      case FloorCodeStatus.DRAFT:
        return 'badge bg-secondary'
      case FloorCodeStatus.IN_PROGRESS:
        return 'badge bg-primary'
      case FloorCodeStatus.REVIEW:
        return 'badge bg-warning'
      case FloorCodeStatus.APPROVED:
        return 'badge bg-success'
      case FloorCodeStatus.COMPLETED:
        return 'badge bg-info'
      case FloorCodeStatus.CANCELLED:
        return 'badge bg-danger'
      default:
        return 'badge bg-secondary'
    }
  }

  // Get priority badge class
  const getPriorityBadgeClass = (priority: FloorCodePriority) => {
    switch (priority) {
      case FloorCodePriority.LOW:
        return 'badge bg-light text-dark'
      case FloorCodePriority.MEDIUM:
        return 'badge bg-info'
      case FloorCodePriority.HIGH:
        return 'badge bg-warning'
      case FloorCodePriority.URGENT:
        return 'badge bg-danger'
      default:
        return 'badge bg-light text-dark'
    }
  }

  if (isLoading) {
    return (
      <div className="d-flex justify-content-center align-items-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Indlæser...</span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="alert alert-danger" role="alert">
        <h4 className="alert-heading">Fejl!</h4>
        <p className="mb-0">{error}</p>
        <hr />
        <button className="btn btn-outline-danger" onClick={loadFloorCodes}>
          Prøv igen
        </button>
      </div>
    )
  }

  return (
    <div className="floor-code-overview">
      {/* Header with project info and actions */}
      <div className="row mb-4">
        <div className="col-md-8">
          <h2 className="mb-1">Gulvkoder for {project.name}</h2>
          <p className="text-muted mb-0">
            {project.address && `${project.address}, `}
            {project.city}
          </p>
        </div>
        <div className="col-md-4 text-end">
          <button 
            className="btn btn-primary"
            onClick={onCreateFloorCode}
          >
            <i className="bi bi-plus-circle me-2"></i>
            Ny Gulvkode
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="row mb-4">
        <div className="col-md-3">
          <div className="card bg-primary text-white">
            <div className="card-body">
              <div className="d-flex justify-content-between">
                <div>
                  <h6 className="card-title mb-0">Total Gulvkoder</h6>
                  <h3 className="mb-0">{summary.totalCodes}</h3>
                </div>
                <div className="align-self-center">
                  <i className="bi bi-grid-3x3-gap-fill h3 mb-0"></i>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card bg-success text-white">
            <div className="card-body">
              <div className="d-flex justify-content-between">
                <div>
                  <h6 className="card-title mb-0">Total Beløb</h6>
                  <h3 className="mb-0">{formatCurrency(summary.totalAmount)}</h3>
                </div>
                <div className="align-self-center">
                  <i className="bi bi-currency-exchange h3 mb-0"></i>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card bg-warning text-dark">
            <div className="card-body">
              <div className="d-flex justify-content-between">
                <div>
                  <h6 className="card-title mb-0">I Gang</h6>
                  <h3 className="mb-0">{summary.byStatus[FloorCodeStatus.IN_PROGRESS] || 0}</h3>
                </div>
                <div className="align-self-center">
                  <i className="bi bi-play-circle h3 mb-0"></i>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card bg-info text-white">
            <div className="card-body">
              <div className="d-flex justify-content-between">
                <div>
                  <h6 className="card-title mb-0">Afsluttet</h6>
                  <h3 className="mb-0">{summary.byStatus[FloorCodeStatus.COMPLETED] || 0}</h3>
                </div>
                <div className="align-self-center">
                  <i className="bi bi-check-circle h3 mb-0"></i>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters and search */}
      <div className="card mb-4">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="bi bi-funnel me-2"></i>
            Filter og Søgning
          </h5>
        </div>
        <div className="card-body">
          <div className="row">
            <div className="col-md-4">
              <label htmlFor="search" className="form-label">Søg</label>
              <input
                type="text"
                id="search"
                className="form-control"
                placeholder="Søg i kode, navn, beskrivelse..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="col-md-2">
              <label htmlFor="statusFilter" className="form-label">Status</label>
              <select
                id="statusFilter"
                className="form-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as FloorCodeStatus | 'ALL')}
              >
                <option value="ALL">Alle</option>
                {Object.entries(DanishLabels.status).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div className="col-md-2">
              <label htmlFor="priorityFilter" className="form-label">Prioritet</label>
              <select
                id="priorityFilter"
                className="form-select"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as FloorCodePriority | 'ALL')}
              >
                <option value="ALL">Alle</option>
                {Object.entries(DanishLabels.priority).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div className="col-md-2">
              <label htmlFor="sortBy" className="form-label">Sorter efter</label>
              <select
                id="sortBy"
                className="form-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              >
                <option value="code">Kode</option>
                <option value="name">Navn</option>
                <option value="status">Status</option>
                <option value="priority">Prioritet</option>
                <option value="updated">Sidst opdateret</option>
              </select>
            </div>
            <div className="col-md-2">
              <label htmlFor="sortOrder" className="form-label">Rækkefølge</label>
              <select
                id="sortOrder"
                className="form-select"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'asc' | 'desc')}
              >
                <option value="asc">Stigende</option>
                <option value="desc">Faldende</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Floor codes table */}
      <div className="card">
        <div className="card-header d-flex justify-content-between align-items-center">
          <h5 className="mb-0">
            Gulvkoder ({filteredFloorCodes.length})
          </h5>
          <div className="btn-group" role="group">
            <button className="btn btn-outline-secondary btn-sm">
              <i className="bi bi-download me-1"></i>
              Eksporter
            </button>
            <button className="btn btn-outline-secondary btn-sm" onClick={loadFloorCodes}>
              <i className="bi bi-arrow-clockwise me-1"></i>
              Opdater
            </button>
          </div>
        </div>
        <div className="card-body p-0">
          {filteredFloorCodes.length === 0 ? (
            <div className="text-center py-5">
              <i className="bi bi-grid-3x3-gap display-1 text-muted"></i>
              <h4 className="text-muted mt-3">Ingen gulvkoder fundet</h4>
              <p className="text-muted">
                {floorCodes.length === 0 
                  ? 'Kom i gang ved at oprette din første gulvkode'
                  : 'Prøv at justere dine filtre eller søgekriterier'
                }
              </p>
              {floorCodes.length === 0 && (
                <button className="btn btn-primary" onClick={onCreateFloorCode}>
                  <i className="bi bi-plus-circle me-2"></i>
                  Opret Gulvkode
                </button>
              )}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead className="table-light">
                  <tr>
                    <th 
                      scope="col" 
                      className="cursor-pointer"
                      onClick={() => handleSort('code')}
                    >
                      Kode
                      {sortBy === 'code' && (
                        <i className={`bi bi-sort-${sortOrder === 'asc' ? 'up' : 'down'} ms-1`}></i>
                      )}
                    </th>
                    <th 
                      scope="col" 
                      className="cursor-pointer"
                      onClick={() => handleSort('name')}
                    >
                      Navn
                      {sortBy === 'name' && (
                        <i className={`bi bi-sort-${sortOrder === 'asc' ? 'up' : 'down'} ms-1`}></i>
                      )}
                    </th>
                    <th scope="col">Rumtype</th>
                    <th scope="col">Areal</th>
                    <th 
                      scope="col" 
                      className="cursor-pointer"
                      onClick={() => handleSort('status')}
                    >
                      Status
                      {sortBy === 'status' && (
                        <i className={`bi bi-sort-${sortOrder === 'asc' ? 'up' : 'down'} ms-1`}></i>
                      )}
                    </th>
                    <th 
                      scope="col" 
                      className="cursor-pointer"
                      onClick={() => handleSort('priority')}
                    >
                      Prioritet
                      {sortBy === 'priority' && (
                        <i className={`bi bi-sort-${sortOrder === 'asc' ? 'up' : 'down'} ms-1`}></i>
                      )}
                    </th>
                    <th scope="col">Beløb</th>
                    <th scope="col">Komponenter</th>
                    <th scope="col">Handlinger</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFloorCodes.map(floorCode => {
                    const latestCalculation = floorCode.calculations?.find(calc => calc.isLatest)
                    
                    return (
                      <tr 
                        key={floorCode.id}
                        className="cursor-pointer"
                        onClick={() => onSelectFloorCode(floorCode)}
                      >
                        <td>
                          <strong>{floorCode.code}</strong>
                        </td>
                        <td>
                          <div>
                            {floorCode.name}
                            {floorCode.description && (
                              <small className="d-block text-muted">
                                {floorCode.description}
                              </small>
                            )}
                          </div>
                        </td>
                        <td>
                          {floorCode.roomType || '-'}
                        </td>
                        <td>
                          {floorCode.area ? `${floorCode.area} m²` : '-'}
                        </td>
                        <td>
                          <span className={getStatusBadgeClass(floorCode.status)}>
                            {DanishLabels.status[floorCode.status]}
                          </span>
                        </td>
                        <td>
                          <span className={getPriorityBadgeClass(floorCode.priority)}>
                            {DanishLabels.priority[floorCode.priority]}
                          </span>
                        </td>
                        <td>
                          {latestCalculation 
                            ? formatCurrency(latestCalculation.totalAmount)
                            : '-'
                          }
                        </td>
                        <td>
                          <span className="badge bg-light text-dark">
                            {floorCode._count?.components || 0}
                          </span>
                        </td>
                        <td>
                          <div className="btn-group btn-group-sm" role="group">
                            <button 
                              className="btn btn-outline-primary"
                              onClick={(e) => {
                                e.stopPropagation()
                                onSelectFloorCode(floorCode)
                              }}
                            >
                              <i className="bi bi-eye"></i>
                            </button>
                            <button 
                              className="btn btn-outline-secondary"
                              onClick={(e) => {
                                e.stopPropagation()
                                // TODO: Open edit modal
                              }}
                            >
                              <i className="bi bi-pencil"></i>
                            </button>
                            <button 
                              className="btn btn-outline-danger"
                              onClick={(e) => {
                                e.stopPropagation()
                                // TODO: Confirm and delete
                              }}
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          </div>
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

      <style jsx>{`
        .cursor-pointer {
          cursor: pointer;
        }
        
        .cursor-pointer:hover {
          background-color: rgba(0, 0, 0, 0.02);
        }
        
        tr.cursor-pointer:hover {
          background-color: rgba(0, 123, 255, 0.1) !important;
        }
      `}</style>
    </div>
  )
}