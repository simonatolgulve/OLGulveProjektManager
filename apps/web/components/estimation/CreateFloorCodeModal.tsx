'use client'

import React, { useState, useEffect } from 'react'
import { 
  Project, 
  FloorCode, 
  EstimationTemplate, 
  FloorCodePriority,
  CreateFloorCodeData,
  DanishLabels
} from '@/lib/types/estimation'

interface CreateFloorCodeModalProps {
  show: boolean
  project: Project
  onHide: () => void
  onFloorCodeCreated: (floorCode: FloorCode) => void
}

export function CreateFloorCodeModal({ 
  show, 
  project, 
  onHide, 
  onFloorCodeCreated 
}: CreateFloorCodeModalProps) {
  const [formData, setFormData] = useState<CreateFloorCodeData>({
    code: '',
    name: '',
    description: '',
    area: undefined,
    roomType: '',
    priority: FloorCodePriority.MEDIUM,
    notes: '',
    projectId: project.id,
    templateId: undefined
  })
  
  const [availableTemplates, setAvailableTemplates] = useState<EstimationTemplate[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

  // Load templates
  useEffect(() => {
    if (show) {
      loadTemplates()
      // Generate suggested code
      generateSuggestedCode()
    }
  }, [show])

  const loadTemplates = async () => {
    setIsLoading(true)
    try {
      const response = await fetch('/api/proxy/estimation-templates?isActive=true')
      if (!response.ok) {
        throw new Error('Failed to load templates')
      }
      
      const data = await response.json()
      setAvailableTemplates(data.templates || [])
    } catch (err) {
      console.error('Error loading templates:', err)
    } finally {
      setIsLoading(false)
    }
  }

  const generateSuggestedCode = async () => {
    try {
      // Get existing floor codes to generate a unique code
      const response = await fetch(`/api/proxy/floor-codes/project/${project.id}`)
      if (response.ok) {
        const data = await response.json()
        const existingCodes = Array.isArray(data) ? data.map((fc: FloorCode) => fc.code) : []
        
        // Generate next available code
        let counter = 1
        let suggestedCode = ''
        
        do {
          suggestedCode = `GULV-${String(counter).padStart(3, '0')}`
          counter++
        } while (existingCodes.includes(suggestedCode))
        
        setFormData(prev => ({ ...prev, code: suggestedCode }))
      }
    } catch (err) {
      console.error('Error generating suggested code:', err)
    }
  }

  // Form validation
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {}
    
    if (!formData.code.trim()) {
      errors.code = 'Gulvkode er påkrævet'
    } else if (formData.code.length < 3) {
      errors.code = 'Gulvkode skal være mindst 3 tegn'
    }
    
    if (!formData.name.trim()) {
      errors.name = 'Navn er påkrævet'
    } else if (formData.name.length < 2) {
      errors.name = 'Navn skal være mindst 2 tegn'
    }
    
    if (formData.area !== undefined && formData.area < 0) {
      errors.area = 'Areal kan ikke være negativt'
    }
    
    setValidationErrors(errors)
    return Object.keys(errors).length === 0
  }

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!validateForm()) {
      return
    }
    
    setIsSaving(true)
    setError(null)
    
    try {
      const response = await fetch('/api/proxy/floor-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(formData)
      })
      
      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.message || 'Failed to create floor code')
      }
      
      const newFloorCode = await response.json()
      onFloorCodeCreated(newFloorCode)
      
      // Reset form
      setFormData({
        code: '',
        name: '',
        description: '',
        area: undefined,
        roomType: '',
        priority: FloorCodePriority.MEDIUM,
        notes: '',
        projectId: project.id,
        templateId: undefined
      })
      setValidationErrors({})
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setIsSaving(false)
    }
  }

  // Handle form field changes
  const handleFieldChange = (field: keyof CreateFloorCodeData, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }))
    
    // Clear validation error for this field
    if (validationErrors[field]) {
      setValidationErrors(prev => {
        const newErrors = { ...prev }
        delete newErrors[field]
        return newErrors
      })
    }
  }

  const roomTypes = [
    'Badevær else',
    'Køkken',
    'Stue',
    'Soveværelse',
    'Gang',
    'Entre',
    'Kontor',
    'Lager',
    'Toilette',
    'Bryggers',
    'Kælder',
    'Andet'
  ]

  if (!show) return null

  return (
    <div className="modal show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
      <div className="modal-dialog modal-lg">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <i className="bi bi-plus-circle me-2"></i>
              Opret Ny Gulvkode
            </h5>
            <button 
              type="button" 
              className="btn-close" 
              onClick={onHide}
              disabled={isSaving}
            ></button>
          </div>
          
          <form onSubmit={handleSubmit}>
            <div className="modal-body">
              {error && (
                <div className="alert alert-danger" role="alert">
                  {error}
                </div>
              )}
              
              <div className="row">
                {/* Basic Information */}
                <div className="col-md-6">
                  <h6 className="border-bottom pb-2 mb-3">Grundoplysninger</h6>
                  
                  <div className="mb-3">
                    <label htmlFor="code" className="form-label">
                      Gulvkode <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      id="code"
                      className={`form-control ${validationErrors.code ? 'is-invalid' : ''}`}
                      value={formData.code}
                      onChange={(e) => handleFieldChange('code', e.target.value)}
                      placeholder="f.eks. GULV-001"
                      disabled={isSaving}
                    />
                    {validationErrors.code && (
                      <div className="invalid-feedback">{validationErrors.code}</div>
                    )}
                  </div>
                  
                  <div className="mb-3">
                    <label htmlFor="name" className="form-label">
                      Navn <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      id="name"
                      className={`form-control ${validationErrors.name ? 'is-invalid' : ''}`}
                      value={formData.name}
                      onChange={(e) => handleFieldChange('name', e.target.value)}
                      placeholder="f.eks. Badevær else gulv"
                      disabled={isSaving}
                    />
                    {validationErrors.name && (
                      <div className="invalid-feedback">{validationErrors.name}</div>
                    )}
                  </div>
                  
                  <div className="mb-3">
                    <label htmlFor="description" className="form-label">Beskrivelse</label>
                    <textarea
                      id="description"
                      className="form-control"
                      rows={3}
                      value={formData.description || ''}
                      onChange={(e) => handleFieldChange('description', e.target.value)}
                      placeholder="Valgfri beskrivelse af gulvkoden..."
                      disabled={isSaving}
                    />
                  </div>
                </div>
                
                {/* Room Details */}
                <div className="col-md-6">
                  <h6 className="border-bottom pb-2 mb-3">Rumoplysninger</h6>
                  
                  <div className="mb-3">
                    <label htmlFor="roomType" className="form-label">Rumtype</label>
                    <select
                      id="roomType"
                      className="form-select"
                      value={formData.roomType || ''}
                      onChange={(e) => handleFieldChange('roomType', e.target.value)}
                      disabled={isSaving}
                    >
                      <option value="">Vælg rumtype...</option>
                      {roomTypes.map(type => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </div>
                  
                  <div className="mb-3">
                    <label htmlFor="area" className="form-label">Areal (m²)</label>
                    <input
                      type="number"
                      id="area"
                      className={`form-control ${validationErrors.area ? 'is-invalid' : ''}`}
                      min="0"
                      step="0.01"
                      value={formData.area || ''}
                      onChange={(e) => handleFieldChange('area', parseFloat(e.target.value) || undefined)}
                      placeholder="f.eks. 25.5"
                      disabled={isSaving}
                    />
                    {validationErrors.area && (
                      <div className="invalid-feedback">{validationErrors.area}</div>
                    )}
                  </div>
                  
                  <div className="mb-3">
                    <label htmlFor="priority" className="form-label">Prioritet</label>
                    <select
                      id="priority"
                      className="form-select"
                      value={formData.priority}
                      onChange={(e) => handleFieldChange('priority', e.target.value as FloorCodePriority)}
                      disabled={isSaving}
                    >
                      {Object.entries(DanishLabels.priority).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              
              {/* Template Selection */}
              <div className="row">
                <div className="col-12">
                  <h6 className="border-bottom pb-2 mb-3">Skabelon</h6>
                  
                  <div className="mb-3">
                    <label htmlFor="template" className="form-label">Vælg skabelon (valgfri)</label>
                    {isLoading ? (
                      <div className="d-flex align-items-center">
                        <div className="spinner-border spinner-border-sm me-2" role="status">
                          <span className="visually-hidden">Indlæser skabeloner...</span>
                        </div>
                        Indlæser skabeloner...
                      </div>
                    ) : (
                      <>
                        <select
                          id="template"
                          className="form-select"
                          value={formData.templateId || ''}
                          onChange={(e) => handleFieldChange('templateId', e.target.value || undefined)}
                          disabled={isSaving}
                        >
                          <option value="">Ingen skabelon - start fra bunden</option>
                          {availableTemplates.map(template => (
                            <option key={template.id} value={template.id}>
                              {template.name} ({template.category})
                              {template._count && ` - ${template._count.components} komponenter`}
                            </option>
                          ))}
                        </select>
                        <div className="form-text">
                          Vælg en skabelon for at få foruddefinerede komponenter og materialer.
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
              
              {/* Notes */}
              <div className="row">
                <div className="col-12">
                  <div className="mb-3">
                    <label htmlFor="notes" className="form-label">Noter</label>
                    <textarea
                      id="notes"
                      className="form-control"
                      rows={2}
                      value={formData.notes || ''}
                      onChange={(e) => handleFieldChange('notes', e.target.value)}
                      placeholder="Valgfrie noter til gulvkoden..."
                      disabled={isSaving}
                    />
                  </div>
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={onHide}
                disabled={isSaving}
              >
                Annuller
              </button>
              <button 
                type="submit" 
                className="btn btn-primary"
                disabled={isSaving}
              >
                {isSaving ? (
                  <>
                    <div className="spinner-border spinner-border-sm me-2" role="status">
                      <span className="visually-hidden">Opretter...</span>
                    </div>
                    Opretter...
                  </>
                ) : (
                  <>
                    <i className="bi bi-check-circle me-2"></i>
                    Opret Gulvkode
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}