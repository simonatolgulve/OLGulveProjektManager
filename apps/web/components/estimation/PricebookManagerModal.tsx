'use client'

import React, { useState, useEffect } from 'react'
import { formatCurrency } from '@/lib/danish-utils'

interface PricebookItem {
  id: string
  sku: string
  name: string
  description?: string
  category: string
  unitOfMeasure: string
  basePrice: number
  createdAt: string
  updatedAt: string
}

interface PricebookManagerModalProps {
  show: boolean
  onHide: () => void
  onItemsChange: () => void
}

interface NewItemForm {
  sku: string
  name: string
  description: string
  category: string
  unitOfMeasure: string
  basePrice: number
}

const PREDEFINED_CATEGORIES = [
  'Undergulv',
  'Gulvbelægninger',
  'Vinyl',
  'Parket',
  'Fliser',
  'Fodlister',
  'Tilbehør',
  'Installation',
  'Arbejde'
]

const UNITS_OF_MEASURE = [
  { value: 'm2', label: 'm² (kvadratmeter)' },
  { value: 'lm', label: 'lm (løbende meter)' },
  { value: 'stk', label: 'stk (stykker)' },
  { value: 'timer', label: 'timer' },
  { value: 'pkg', label: 'pakke' },
  { value: 'liter', label: 'liter' }
]

export function PricebookManagerModal({ show, onHide, onItemsChange }: PricebookManagerModalProps) {
  const [activeTab, setActiveTab] = useState<'browse' | 'add'>('browse')
  const [items, setItems] = useState<PricebookItem[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string>('')
  const [searchTerm, setSearchTerm] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  
  const [newItem, setNewItem] = useState<NewItemForm>({
    sku: '',
    name: '',
    description: '',
    category: '',
    unitOfMeasure: 'm2',
    basePrice: 0
  })

  const [errors, setErrors] = useState<{[key: string]: string}>({})

  useEffect(() => {
    if (show) {
      loadItems()
      loadCategories()
    }
  }, [show])

  const loadItems = async () => {
    setIsLoading(true)
    try {
      const params = new URLSearchParams({
        pageSize: '100',
        ...(selectedCategory && { category: selectedCategory }),
        ...(searchTerm && { search: searchTerm })
      })
      
      const response = await fetch(`/api/proxy/pricebook?${params}`)
      if (response.ok) {
        const data = await response.json()
        setItems(data.items || [])
      } else {
        const errorData = await response.json()
        console.error('Failed to load pricebook items:', errorData)
        if (errorData.error === 'Unauthorized') {
          alert('Session udløbet - genindlæs siden')
        }
      }
    } catch (error) {
      console.error('Error loading pricebook items:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const loadCategories = async () => {
    try {
      const response = await fetch('/api/proxy/pricebook/categories')
      if (response.ok) {
        const data = await response.json()
        setCategories(data.categories || [])
      }
    } catch (error) {
      console.error('Error loading categories:', error)
    }
  }

  const validateForm = (): boolean => {
    const newErrors: {[key: string]: string} = {}

    if (!newItem.sku.trim()) newErrors.sku = 'SKU er påkrævet'
    if (!newItem.name.trim()) newErrors.name = 'Navn er påkrævet'
    if (!newItem.category.trim()) newErrors.category = 'Kategori er påkrævet'
    if (!newItem.unitOfMeasure.trim()) newErrors.unitOfMeasure = 'Enhed er påkrævet'
    if (newItem.basePrice <= 0) newErrors.basePrice = 'Pris skal være større end 0'

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSaveItem = async () => {
    if (!validateForm()) return

    setIsSaving(true)
    try {
      const response = await fetch('/api/proxy/pricebook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(newItem),
      })

      if (response.ok) {
        const savedItem = await response.json()
        console.log('Item saved successfully:', savedItem)
        
        setNewItem({
          sku: '',
          name: '',
          description: '',
          category: '',
          unitOfMeasure: 'm2',
          basePrice: 0
        })
        setErrors({})
        setActiveTab('browse')
        loadItems()
        loadCategories()
        onItemsChange()
      } else {
        const errorData = await response.json()
        console.error('Save failed:', errorData)
        
        if (errorData.error?.includes('SKU already exists') || errorData.message?.includes('SKU already exists')) {
          setErrors({ sku: 'SKU findes allerede' })
        } else {
          alert(`Fejl: ${errorData.error || errorData.details || 'Kunne ikke gemme element'}`)
        }
      }
    } catch (error) {
      console.error('Error saving item:', error)
      alert('Netværksfejl - prøv igen')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteItem = async (itemId: string) => {
    if (!confirm('Er du sikker på, at du vil slette dette element?')) return

    try {
      const response = await fetch(`/api/proxy/pricebook/${itemId}`, {
        method: 'DELETE'
      })

      if (response.ok) {
        loadItems()
        onItemsChange()
      }
    } catch (error) {
      console.error('Error deleting item:', error)
    }
  }

  const filteredItems = items.filter(item => {
    const matchesCategory = !selectedCategory || item.category === selectedCategory
    const matchesSearch = !searchTerm || 
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchTerm.toLowerCase()))
    
    return matchesCategory && matchesSearch
  })

  const handleClose = () => {
    setActiveTab('browse')
    setSearchTerm('')
    setSelectedCategory('')
    setErrors({})
    onHide()
  }

  if (!show) return null

  return (
    <div className="modal show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
      <div className="modal-dialog modal-xl">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <i className="bi bi-journal-text me-2"></i>
              Prisliste administration
            </h5>
            <button type="button" className="btn-close" onClick={handleClose}></button>
          </div>

          <div className="modal-body">
            {/* Tabs */}
            <ul className="nav nav-tabs mb-4">
              <li className="nav-item">
                <button 
                  className={`nav-link ${activeTab === 'browse' ? 'active' : ''}`}
                  onClick={() => setActiveTab('browse')}
                >
                  <i className="bi bi-list-ul me-2"></i>
                  Gennemse prisliste
                </button>
              </li>
              <li className="nav-item">
                <button 
                  className={`nav-link ${activeTab === 'add' ? 'active' : ''}`}
                  onClick={() => setActiveTab('add')}
                >
                  <i className="bi bi-plus-circle me-2"></i>
                  Tilføj element
                </button>
              </li>
            </ul>

            {/* Browse Tab */}
            {activeTab === 'browse' && (
              <div>
                {/* Filters */}
                <div className="row mb-3">
                  <div className="col-md-6">
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Søg efter navn, SKU eller beskrivelse..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <div className="col-md-4">
                    <select
                      className="form-select"
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                    >
                      <option value="">Alle kategorier</option>
                      {categories.map(category => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-2">
                    <button
                      className="btn btn-outline-primary w-100"
                      onClick={loadItems}
                      disabled={isLoading}
                    >
                      {isLoading ? 'Søger...' : 'Søg'}
                    </button>
                  </div>
                </div>

                {/* Items List */}
                <div className="table-responsive" style={{ maxHeight: '400px', overflowY: 'auto' }}>
                  <table className="table table-hover">
                    <thead className="table-light sticky-top">
                      <tr>
                        <th>SKU</th>
                        <th>Navn</th>
                        <th>Kategori</th>
                        <th>Pris</th>
                        <th>Enhed</th>
                        <th style={{width: "100px"}}>Handlinger</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredItems.map(item => (
                        <tr key={item.id}>
                          <td>
                            <code className="small">{item.sku}</code>
                          </td>
                          <td>
                            <div className="fw-semibold">{item.name}</div>
                            {item.description && (
                              <div className="text-muted small">{item.description}</div>
                            )}
                          </td>
                          <td>
                            <span className="badge bg-secondary">{item.category}</span>
                          </td>
                          <td className="fw-semibold">
                            {formatCurrency(item.basePrice)}
                          </td>
                          <td>{item.unitOfMeasure}</td>
                          <td>
                            <button
                              className="btn btn-sm btn-outline-danger"
                              onClick={() => handleDeleteItem(item.id)}
                              title="Slet element"
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {filteredItems.length === 0 && !isLoading && (
                    <div className="text-center py-4">
                      <i className="bi bi-inbox display-6 text-muted"></i>
                      <p className="text-muted mt-2">Ingen elementer fundet</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Add Tab */}
            {activeTab === 'add' && (
              <div>
                <form onSubmit={(e) => { e.preventDefault(); handleSaveItem(); }}>
                  <div className="row">
                    <div className="col-md-6">
                      <div className="mb-3">
                        <label className="form-label">SKU *</label>
                        <input
                          type="text"
                          className={`form-control ${errors.sku ? 'is-invalid' : ''}`}
                          value={newItem.sku}
                          onChange={(e) => setNewItem(prev => ({ ...prev, sku: e.target.value }))}
                          placeholder="f.eks. UG-001"
                        />
                        {errors.sku && <div className="invalid-feedback">{errors.sku}</div>}
                      </div>
                    </div>
                    <div className="col-md-6">
                      <div className="mb-3">
                        <label className="form-label">Navn *</label>
                        <input
                          type="text"
                          className={`form-control ${errors.name ? 'is-invalid' : ''}`}
                          value={newItem.name}
                          onChange={(e) => setNewItem(prev => ({ ...prev, name: e.target.value }))}
                          placeholder="Produktnavn"
                        />
                        {errors.name && <div className="invalid-feedback">{errors.name}</div>}
                      </div>
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label">Beskrivelse</label>
                    <textarea
                      className="form-control"
                      rows={2}
                      value={newItem.description}
                      onChange={(e) => setNewItem(prev => ({ ...prev, description: e.target.value }))}
                      placeholder="Valgfri beskrivelse af produktet"
                    />
                  </div>

                  <div className="row">
                    <div className="col-md-6">
                      <div className="mb-3">
                        <label className="form-label">Kategori *</label>
                        <select
                          className={`form-select ${errors.category ? 'is-invalid' : ''}`}
                          value={newItem.category}
                          onChange={(e) => setNewItem(prev => ({ ...prev, category: e.target.value }))}
                        >
                          <option value="">Vælg kategori</option>
                          {PREDEFINED_CATEGORIES.map(category => (
                            <option key={category} value={category}>{category}</option>
                          ))}
                        </select>
                        {errors.category && <div className="invalid-feedback">{errors.category}</div>}
                      </div>
                    </div>
                    <div className="col-md-6">
                      <div className="mb-3">
                        <label className="form-label">Enhed *</label>
                        <select
                          className={`form-select ${errors.unitOfMeasure ? 'is-invalid' : ''}`}
                          value={newItem.unitOfMeasure}
                          onChange={(e) => setNewItem(prev => ({ ...prev, unitOfMeasure: e.target.value }))}
                        >
                          {UNITS_OF_MEASURE.map(unit => (
                            <option key={unit.value} value={unit.value}>{unit.label}</option>
                          ))}
                        </select>
                        {errors.unitOfMeasure && <div className="invalid-feedback">{errors.unitOfMeasure}</div>}
                      </div>
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label">Basispris (DKK) *</label>
                    <div className="input-group">
                      <input
                        type="number"
                        className={`form-control ${errors.basePrice ? 'is-invalid' : ''}`}
                        value={newItem.basePrice || ''}
                        onChange={(e) => setNewItem(prev => ({ 
                          ...prev, 
                          basePrice: parseFloat(e.target.value) || 0 
                        }))}
                        placeholder="0.00"
                        step="0.01"
                        min="0"
                      />
                      <span className="input-group-text">DKK</span>
                      {errors.basePrice && <div className="invalid-feedback">{errors.basePrice}</div>}
                    </div>
                  </div>

                  <div className="d-flex justify-content-end gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setActiveTab('browse')}
                    >
                      Annuller
                    </button>
                    <button
                      type="submit"
                      className="btn btn-success"
                      disabled={isSaving}
                    >
                      {isSaving ? (
                        <>
                          <span className="spinner-border spinner-border-sm me-2"></span>
                          Gemmer...
                        </>
                      ) : (
                        <>
                          <i className="bi bi-save me-2"></i>
                          Gem element
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <div className="text-start flex-grow-1">
              <small className="text-muted">
                {filteredItems.length} element(er) i prislisten
              </small>
            </div>
            <button type="button" className="btn btn-secondary" onClick={handleClose}>
              Luk
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}