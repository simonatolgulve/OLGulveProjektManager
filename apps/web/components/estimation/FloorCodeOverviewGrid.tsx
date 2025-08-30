'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { 
  FileSpreadsheet, Plus, Trash2, Copy, Download, 
  Upload, Search, Filter, Save, Calculator,
  Layers, ChevronDown, ChevronUp, Settings,
  Brain, CheckSquare, Square
} from 'lucide-react'
import './FloorCodeOverviewGrid.css'

interface FloorCodeComponent {
  id: string
  name: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
  totalPrice: number
  category: string
  productVariants?: Array<{
    id: string
    name: string
    price: number
  }>
  selectedVariant?: string
}

interface FloorCode {
  id: string
  code: string
  name: string
  description: string
  category: string
  location?: string
  group?: string
  area: number
  quantity: number
  unit: string
  unitPrice: number
  materialCost: number
  laborCost: number
  laborHours: number
  overheadCost: number
  profitMargin: number
  vatAmount: number
  totalPrice: number
  status: 'draft' | 'active' | 'complete'
  components: FloorCodeComponent[]
  aiSuggested?: boolean
  roomId?: string
  roomName?: string
  templateId?: string
}

interface Template {
  id: string
  name: string
  category: string
  components: FloorCodeComponent[]
}

interface FloorCodeOverviewGridProps {
  projectId: string
  onFloorCodeSelect?: (code: FloorCode) => void
  aiRoomDetections?: Array<{
    id: string
    name: string
    roomType: string
    area: number
  }>
}

export function FloorCodeOverviewGrid({ 
  projectId, 
  onFloorCodeSelect,
  aiRoomDetections 
}: FloorCodeOverviewGridProps) {
  const [floorCodes, setFloorCodes] = useState<FloorCode[]>([])
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set())
  const [expandedCode, setExpandedCode] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterCategory, setFilterCategory] = useState('all')
  const [selectedTemplate, setSelectedTemplate] = useState<string>('')
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(false)
  const [bulkMode, setBulkMode] = useState(false)
  
  // Summary calculations
  const [summary, setSummary] = useState({
    totalArea: 0,
    totalMaterial: 0,
    totalLabor: 0,
    totalOverhead: 0,
    totalProfit: 0,
    subtotal: 0,
    totalVat: 0,
    grandTotal: 0,
    dbPercent: 28.57
  })

  // Load floor codes on mount
  useEffect(() => {
    loadFloorCodes()
    loadTemplates()
    if (aiRoomDetections && aiRoomDetections.length > 0) {
      suggestFloorCodesFromAI()
    }
  }, [projectId, aiRoomDetections])

  // Recalculate summary when floor codes change
  useEffect(() => {
    calculateSummary()
  }, [floorCodes])

  const loadFloorCodes = async () => {
    setLoading(true)
    try {
      const response = await fetch(`/api/proxy/floor-codes/project/${projectId}`)
      if (response.ok) {
        const data = await response.json()
        setFloorCodes(data.floorCodes || [])
      }
    } catch (error) {
      console.error('Error loading floor codes:', error)
    } finally {
      setLoading(false)
    }
  }

  const loadTemplates = async () => {
    try {
      const response = await fetch('/api/proxy/estimation-templates')
      if (response.ok) {
        const data = await response.json()
        setTemplates(data.templates || getDefaultTemplates())
      } else {
        setTemplates(getDefaultTemplates())
      }
    } catch (error) {
      console.error('Error loading templates:', error)
      setTemplates(getDefaultTemplates())
    }
  }

  const getDefaultTemplates = (): Template[] => [
    {
      id: 'epoxy-standard',
      name: 'Epoxy Standard (334001)',
      category: 'Epoxy',
      components: [
        { id: '1', name: 'Primer', description: 'Epoxy primer', quantity: 1, unit: 'm²', unitPrice: 45, totalPrice: 45, category: 'Flyddemateriel' },
        { id: '2', name: 'CM920 Spartelmasse', description: 'Selvnivellerende', quantity: 1, unit: 'm²', unitPrice: 76.11, totalPrice: 76.11, category: 'Spartelmasse' },
        { id: '3', name: 'Topcoat', description: 'Epoxy topcoat', quantity: 1, unit: 'm²', unitPrice: 89, totalPrice: 89, category: 'Topcoat' }
      ]
    },
    {
      id: 'natursten-lyd',
      name: 'Natursten Lyddæmpende (334011)',
      category: 'Natursten',
      components: [
        { id: '1', name: 'VP Selvudtørrende', description: 'Lyddæmpende underlag', quantity: 1, unit: 'm²', unitPrice: 112, totalPrice: 112, category: 'Underlag' },
        { id: '2', name: 'CM Lynlim', description: 'Lim til natursten', quantity: 1, unit: 'm²', unitPrice: 54.07, totalPrice: 54.07, category: 'Lim' },
        { id: '3', name: 'Natursten', description: 'Natursten plader', quantity: 1, unit: 'm²', unitPrice: 450, totalPrice: 450, category: 'Sten' },
        { id: '4', name: 'Fuge', description: 'Fugemasse', quantity: 1, unit: 'm²', unitPrice: 28, totalPrice: 28, category: 'Fuge' }
      ]
    },
    {
      id: 'vinyl-click',
      name: 'Vinyl Click (340001)',
      category: 'Vinyl',
      components: [
        { id: '1', name: 'PE Foam Underlag', description: 'Underlag 2mm', quantity: 1, unit: 'm²', unitPrice: 25, totalPrice: 25, category: 'Underlag' },
        { id: '2', name: 'LVT Click Vinyl', description: 'Vinyl planker', quantity: 1, unit: 'm²', unitPrice: 189, totalPrice: 189, category: 'Gulv' }
      ]
    }
  ]

  const suggestFloorCodesFromAI = async () => {
    if (!aiRoomDetections) return
    
    try {
      const response = await fetch('/api/proxy/ai-estimation/suggest-floor-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          rooms: aiRoomDetections
        })
      })
      
      if (response.ok) {
        const data = await response.json()
        // Add AI-suggested floor codes to the list
        const aiCodes = data.suggestions.flatMap((suggestion: any) => 
          suggestion.suggestedFloorCodes.map((code: any) => ({
            ...code,
            id: `ai-${suggestion.roomId}-${code.code}`,
            aiSuggested: true,
            roomId: suggestion.roomId,
            roomName: suggestion.roomName,
            area: suggestion.area,
            status: 'draft' as const
          }))
        )
        setFloorCodes(prev => [...prev, ...aiCodes])
      }
    } catch (error) {
      console.error('Error getting AI suggestions:', error)
    }
  }

  const calculateSummary = () => {
    const totalArea = floorCodes.reduce((sum, code) => sum + (code.area || 0), 0)
    const totalMaterial = floorCodes.reduce((sum, code) => sum + (code.materialCost || 0), 0)
    const totalLabor = floorCodes.reduce((sum, code) => sum + (code.laborCost || 0), 0)
    const totalOverhead = floorCodes.reduce((sum, code) => sum + (code.overheadCost || 0), 0)
    const totalProfit = floorCodes.reduce((sum, code) => sum + (code.profitMargin || 0), 0)
    const subtotal = totalMaterial + totalLabor + totalOverhead + totalProfit
    const totalVat = floorCodes.reduce((sum, code) => sum + (code.vatAmount || 0), 0)
    const grandTotal = subtotal + totalVat
    const dbPercent = subtotal > 0 ? (totalProfit / subtotal) * 100 : 0

    setSummary({
      totalArea,
      totalMaterial,
      totalLabor,
      totalOverhead,
      totalProfit,
      subtotal,
      totalVat,
      grandTotal,
      dbPercent
    })
  }

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplate(templateId)
    const template = templates.find(t => t.id === templateId)
    if (template) {
      // Apply template to selected floor codes or create new one
      if (bulkMode && selectedCodes.size > 0) {
        applyTemplateToSelected(template)
      } else {
        addFloorCodeFromTemplate(template)
      }
    }
  }

  const applyTemplateToSelected = (template: Template) => {
    setFloorCodes(prev => prev.map(code => {
      if (selectedCodes.has(code.id)) {
        const area = code.area || 100
        const materialCost = template.components.reduce((sum, c) => sum + (c.unitPrice * area), 0)
        const laborHours = area * 0.75 // Standard hours per m²
        const laborCost = laborHours * 450 // Danish standard rate
        const overheadCost = materialCost * 0.15
        const profitMargin = (materialCost + laborCost + overheadCost) * 0.20
        const subtotal = materialCost + laborCost + overheadCost + profitMargin
        const vatAmount = subtotal * 0.25
        
        return {
          ...code,
          components: template.components.map(c => ({
            ...c,
            quantity: area,
            totalPrice: c.unitPrice * area
          })),
          materialCost,
          laborCost,
          laborHours,
          overheadCost,
          profitMargin,
          vatAmount,
          totalPrice: subtotal + vatAmount,
          templateId: template.id
        }
      }
      return code
    }))
  }

  const addFloorCodeFromTemplate = (template: Template) => {
    const newCode: FloorCode = {
      id: `fc-${Date.now()}`,
      code: template.id.split('-')[0].toUpperCase(),
      name: template.name,
      description: `Ny ${template.category} gulvkode`,
      category: template.category,
      area: 100, // Default area
      quantity: 100,
      unit: 'm²',
      unitPrice: 0,
      materialCost: 0,
      laborCost: 0,
      laborHours: 0,
      overheadCost: 0,
      profitMargin: 0,
      vatAmount: 0,
      totalPrice: 0,
      status: 'draft',
      components: template.components,
      templateId: template.id
    }
    
    // Calculate prices
    const area = newCode.area
    newCode.materialCost = template.components.reduce((sum, c) => sum + (c.unitPrice * area), 0)
    newCode.laborHours = area * 0.75
    newCode.laborCost = newCode.laborHours * 450
    newCode.overheadCost = newCode.materialCost * 0.15
    newCode.profitMargin = (newCode.materialCost + newCode.laborCost + newCode.overheadCost) * 0.20
    const subtotal = newCode.materialCost + newCode.laborCost + newCode.overheadCost + newCode.profitMargin
    newCode.vatAmount = subtotal * 0.25
    newCode.totalPrice = subtotal + newCode.vatAmount
    newCode.unitPrice = newCode.totalPrice / area
    
    setFloorCodes(prev => [...prev, newCode])
  }

  const handleBulkDelete = () => {
    setFloorCodes(prev => prev.filter(code => !selectedCodes.has(code.id)))
    setSelectedCodes(new Set())
    setBulkMode(false)
  }

  const handleBulkDuplicate = () => {
    const duplicates: FloorCode[] = []
    floorCodes.forEach(code => {
      if (selectedCodes.has(code.id)) {
        duplicates.push({
          ...code,
          id: `fc-${Date.now()}-${Math.random()}`,
          name: `${code.name} (Kopi)`,
          status: 'draft'
        })
      }
    })
    setFloorCodes(prev => [...prev, ...duplicates])
    setSelectedCodes(new Set())
    setBulkMode(false)
  }

  const toggleCodeSelection = (codeId: string) => {
    const newSelection = new Set(selectedCodes)
    if (newSelection.has(codeId)) {
      newSelection.delete(codeId)
    } else {
      newSelection.add(codeId)
    }
    setSelectedCodes(newSelection)
  }

  const filteredCodes = floorCodes.filter(code => {
    const matchesSearch = searchTerm === '' || 
      code.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      code.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      code.description.toLowerCase().includes(searchTerm.toLowerCase())
    
    const matchesFilter = filterCategory === 'all' || code.category === filterCategory
    
    return matchesSearch && matchesFilter
  })

  const getCellClass = (type: string, value?: number) => {
    let className = 'cell-' + type
    if (type === 'currency' && value && value < 0) {
      className += ' negative'
    }
    return className
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('da-DK', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value)
  }

  return (
    <div className="floor-code-overview-grid">
      {/* Header */}
      <div className="grid-header-section">
        <div className="grid-title">
          <FileSpreadsheet size={24} />
          Gulvkode Oversigt - {filteredCodes.length} koder
          {aiRoomDetections && (
            <span style={{ color: '#0066cc', fontSize: '14px' }}>
              <Brain size={16} /> AI-forslag tilgængelig
            </span>
          )}
        </div>
        <div className="grid-actions">
          <button className="btn-action" onClick={() => setBulkMode(!bulkMode)}>
            <CheckSquare size={16} />
            Bulk
          </button>
          <button className="btn-action primary" onClick={() => addFloorCodeFromTemplate(templates[0])}>
            <Plus size={16} />
            Ny Gulvkode
          </button>
          <button className="btn-action">
            <Upload size={16} />
            Import
          </button>
          <button className="btn-action">
            <Download size={16} />
            Export PDF
          </button>
          <button className="btn-action">
            <Save size={16} />
            Gem
          </button>
        </div>
      </div>

      {/* Search and Filter Bar */}
      <div className="search-filter-bar">
        <input
          type="text"
          className="search-input"
          placeholder="Søg gulvkoder..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <select 
          className="filter-dropdown"
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
        >
          <option value="all">Alle kategorier</option>
          <option value="Epoxy">Epoxy</option>
          <option value="Natursten">Natursten</option>
          <option value="Vinyl">Vinyl</option>
          <option value="Træ">Træ</option>
          <option value="Klinker">Klinker</option>
        </select>
        <select
          className="template-dropdown"
          value={selectedTemplate}
          onChange={(e) => handleTemplateChange(e.target.value)}
        >
          <option value="">Vælg skabelon...</option>
          {templates.map(t => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </div>

      {/* Bulk Actions Bar */}
      {bulkMode && selectedCodes.size > 0 && (
        <div className="bulk-actions active">
          <span className="selected-count">{selectedCodes.size} valgt</span>
          <button className="btn-action" onClick={handleBulkDuplicate}>
            <Copy size={16} />
            Dupliker
          </button>
          <button className="btn-action" onClick={handleBulkDelete}>
            <Trash2 size={16} />
            Slet
          </button>
          <button className="btn-action" onClick={() => applyTemplateToSelected(templates[0])}>
            <Layers size={16} />
            Anvend skabelon
          </button>
        </div>
      )}

      {/* Main Grid */}
      <div className="excel-grid-container">
        <table className="excel-grid">
          <thead>
            <tr>
              {bulkMode && <th style={{ width: '30px' }}></th>}
              <th style={{ width: '80px' }}>Gulvkode</th>
              <th style={{ width: '200px' }}>Beskrivelse</th>
              <th style={{ width: '100px' }}>Kategori</th>
              <th style={{ width: '80px' }}>Lokation</th>
              <th style={{ width: '80px' }} className="number-header">Areal m²</th>
              <th style={{ width: '100px' }} className="number-header">Material DKK</th>
              <th style={{ width: '100px' }} className="number-header">Arbejde DKK</th>
              <th style={{ width: '100px' }} className="number-header">Overhead DKK</th>
              <th style={{ width: '100px' }} className="number-header">Profit DKK</th>
              <th style={{ width: '100px' }} className="number-header">Moms DKK</th>
              <th style={{ width: '120px' }} className="number-header">Total DKK</th>
              <th style={{ width: '80px' }}>Status</th>
              <th style={{ width: '40px' }}></th>
            </tr>
          </thead>
          <tbody>
            {filteredCodes.map((code, index) => (
              <React.Fragment key={code.id}>
                <tr className={`
                  ${selectedCodes.has(code.id) ? 'selected-row' : ''}
                  ${code.aiSuggested ? 'ai-suggested' : ''}
                  ${index % 5 === 0 ? 'category-row' : ''}
                `}>
                  {bulkMode && (
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedCodes.has(code.id)}
                        onChange={() => toggleCodeSelection(code.id)}
                      />
                    </td>
                  )}
                  <td className="cell-code" onClick={() => onFloorCodeSelect?.(code)}>
                    {code.code}
                    {code.aiSuggested && <Brain size={12} style={{ marginLeft: 4, color: '#0066cc' }} />}
                  </td>
                  <td>{code.name}</td>
                  <td>{code.category}</td>
                  <td>{code.roomName || code.location || '-'}</td>
                  <td className="cell-number">{formatCurrency(code.area)}</td>
                  <td className={getCellClass('currency', code.materialCost) + ' cell-material'}>
                    {formatCurrency(code.materialCost)}
                  </td>
                  <td className={getCellClass('currency', code.laborCost) + ' cell-labor'}>
                    {formatCurrency(code.laborCost)}
                  </td>
                  <td className={getCellClass('currency', code.overheadCost)}>
                    {formatCurrency(code.overheadCost)}
                  </td>
                  <td className={getCellClass('currency', code.profitMargin)}>
                    {formatCurrency(code.profitMargin)}
                  </td>
                  <td className={getCellClass('currency', code.vatAmount) + ' cell-vat'}>
                    {formatCurrency(code.vatAmount)}
                  </td>
                  <td className={getCellClass('currency', code.totalPrice) + ' cell-total'}>
                    {formatCurrency(code.totalPrice)}
                  </td>
                  <td className="cell-status">
                    <span className={`status-${code.status}`}>
                      {code.status === 'draft' ? 'Kladde' : 
                       code.status === 'active' ? 'Aktiv' : 'Færdig'}
                    </span>
                  </td>
                  <td>
                    <button 
                      className="expand-btn"
                      onClick={() => setExpandedCode(expandedCode === code.id ? null : code.id)}
                    >
                      {expandedCode === code.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </td>
                </tr>
                {expandedCode === code.id && (
                  <tr>
                    <td colSpan={bulkMode ? 14 : 13} style={{ padding: 0 }}>
                      <div className="layer-detail-section active">
                        <div className="layer-visual-container">
                          <div className="layer-diagram">
                            <div className="layer-stack">
                              {code.components.map((comp, idx) => (
                                <div 
                                  key={idx}
                                  className={`layer-item layer-${comp.category?.toLowerCase() || 'default'}`}
                                >
                                  {comp.name}
                                  <span className="layer-thickness">{comp.quantity} {comp.unit}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="component-details">
                            <table className="component-table">
                              <thead>
                                <tr>
                                  <th>Komponent</th>
                                  <th>Beskrivelse</th>
                                  <th>Mængde</th>
                                  <th>Enhed</th>
                                  <th>Pris/enhed</th>
                                  <th>Total</th>
                                  <th>Variant</th>
                                </tr>
                              </thead>
                              <tbody>
                                {code.components.map((comp, idx) => (
                                  <tr key={idx}>
                                    <td>{comp.name}</td>
                                    <td>{comp.description}</td>
                                    <td>{comp.quantity}</td>
                                    <td>{comp.unit}</td>
                                    <td>{formatCurrency(comp.unitPrice)}</td>
                                    <td>{formatCurrency(comp.totalPrice)}</td>
                                    <td>
                                      {comp.productVariants && (
                                        <select defaultValue={comp.selectedVariant}>
                                          {comp.productVariants.map(v => (
                                            <option key={v.id} value={v.id}>{v.name}</option>
                                          ))}
                                        </select>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Summary Footer */}
      <div className="grid-summary">
        <div className="summary-row">
          <div className="summary-item summary-box-yellow">
            <span className="summary-label">Total Areal</span>
            <span className="summary-value">{formatCurrency(summary.totalArea)} m²</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Material</span>
            <span className="summary-value">{formatCurrency(summary.totalMaterial)}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Arbejde</span>
            <span className="summary-value">{formatCurrency(summary.totalLabor)}</span>
          </div>
          <div className="summary-item summary-box-blue">
            <span className="summary-label">Subtotal</span>
            <span className="summary-value">{formatCurrency(summary.subtotal)}</span>
          </div>
          <div className="summary-item summary-box-orange">
            <span className="summary-label">Moms (25%)</span>
            <span className="summary-value">{formatCurrency(summary.totalVat)}</span>
          </div>
          <div className="summary-item summary-box-green">
            <span className="summary-label">Total inkl. moms</span>
            <span className="summary-value">{formatCurrency(summary.grandTotal)}</span>
          </div>
          <div className="summary-item summary-box-green">
            <span className="summary-label">DB %</span>
            <span className="summary-value">{summary.dbPercent.toFixed(2)}%</span>
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="grid-loading">
          <div className="spinner"></div>
          <p>Indlæser gulvkoder...</p>
        </div>
      )}
    </div>
  )
}