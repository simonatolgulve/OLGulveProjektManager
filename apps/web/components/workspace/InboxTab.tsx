'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Card, Badge, Button, ButtonGroup, Alert, Dropdown, Modal, Spinner, Form, InputGroup } from 'react-bootstrap';
import { PlanViewer } from '../plans/PlanViewer';

interface ReviewItem {
  id: string;
  type: 'DOCUMENT' | 'ROOM_DETECTION' | 'MEASUREMENT' | 'MATERIAL_CLASSIFICATION' | 'OBJECT_DETECTION';
  title: string;
  description: string;
  confidence: number;
  aiSuggestion: string;
  source: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_CLARIFICATION';
  metadata?: Record<string, any>;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  documentId?: string;
  projectId?: string;
  roomId?: string;
  assignedToId?: string;
  document?: {
    id: string;
    filename: string;
    originalName: string;
    status: string;
    rooms?: any[];
  };
  project?: {
    id: string;
    name: string;
    status: string;
  };
  room?: {
    id: string;
    name: string;
    roomType: string;
    area?: number;
    metadata?: any;
  };
  assignedTo?: {
    id: string;
    name: string;
    email: string;
  };
  reviewedBy?: {
    id: string;
    name: string;
    email: string;
  };
}

interface InboxTabProps {
  caseId: string;
  className?: string;
}

const typeConfig = {
  DOCUMENT: { icon: '📄', label: 'Dokument', variant: 'info' as const },
  ROOM_DETECTION: { icon: '🏠', label: 'Rum', variant: 'warning' as const },
  MEASUREMENT: { icon: '📏', label: 'Måling', variant: 'danger' as const },
  MATERIAL_CLASSIFICATION: { icon: '🎨', label: 'Materiale', variant: 'secondary' as const },
  OBJECT_DETECTION: { icon: '🔍', label: 'Objekt', variant: 'primary' as const }
};

const priorityConfig = {
  LOW: { variant: 'secondary' as const, label: 'Lav' },
  MEDIUM: { variant: 'warning' as const, label: 'Mellem' },
  HIGH: { variant: 'danger' as const, label: 'Høj' },
  CRITICAL: { variant: 'danger' as const, label: 'Kritisk', pulse: true }
};

const statusConfig = {
  PENDING: { variant: 'warning' as const, label: 'Ventende' },
  IN_REVIEW: { variant: 'info' as const, label: 'Under gennemgang' },
  APPROVED: { variant: 'success' as const, label: 'Godkendt' },
  REJECTED: { variant: 'danger' as const, label: 'Afvist' },
  NEEDS_CLARIFICATION: { variant: 'secondary' as const, label: 'Kræver afklaring' }
};

export function InboxTab({ caseId, className }: InboxTabProps) {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<'all' | ReviewItem['type'] | ReviewItem['status']>('all');
  const [selectedItem, setSelectedItem] = useState<ReviewItem | null>(null);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string | undefined>(undefined);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'created' | 'priority' | 'confidence'>('created');
  const [error, setError] = useState<string | null>(null);

  // Extract project ID from case ID
  const projectId = caseId.startsWith('project-') ? caseId.replace('project-', '') : null;

  const fetchItems = async () => {
    if (!projectId) {
      setItems([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      
      const params = new URLSearchParams({
        projectId,
        status: 'PENDING,IN_REVIEW,NEEDS_CLARIFICATION',
        page: '1',
        limit: '100'
      });

      const response = await fetch(`/api/proxy/review-items?${params}`);
      
      if (!response.ok) {
        throw new Error(`Failed to fetch review items: ${response.status}`);
      }

      const data = await response.json();
      setItems(data.items || []);
    } catch (error) {
      console.error('Error fetching review items:', error);
      setError(error instanceof Error ? error.message : 'Failed to load review items');
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, [projectId]);

  const filteredItems = useMemo(() => {
    let filtered = items;

    // Apply type/status filter
    if (filter !== 'all') {
      if (['PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'NEEDS_CLARIFICATION'].includes(filter)) {
        filtered = filtered.filter(item => item.status === filter);
      } else {
        filtered = filtered.filter(item => item.type === filter);
      }
    }

    // Apply search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(item => 
        item.title.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term) ||
        item.aiSuggestion.toLowerCase().includes(term) ||
        item.source.toLowerCase().includes(term)
      );
    }

    // Apply sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'priority':
          const priorityOrder = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
          return priorityOrder[b.priority] - priorityOrder[a.priority];
        case 'confidence':
          return a.confidence - b.confidence; // Low confidence first
        case 'created':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });

    return filtered;
  }, [items, filter, searchTerm, sortBy]);

  const pendingCount = useMemo(() => 
    items.filter(item => item.status === 'PENDING' || item.status === 'IN_REVIEW').length,
    [items]
  );

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence < 30) return 'danger';
    if (confidence < 50) return 'warning';
    if (confidence < 70) return 'info';
    return 'success';
  };

  const handleItemAction = async (itemId: string, action: 'approve' | 'reject' | 'review') => {
    try {
      let status: ReviewItem['status'];
      switch (action) {
        case 'approve':
          status = 'APPROVED';
          break;
        case 'reject':
          status = 'REJECTED';
          break;
        case 'review':
          status = 'IN_REVIEW';
          break;
        default:
          return;
      }

      const response = await fetch(`/api/proxy/review-items/${itemId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
      });

      if (!response.ok) {
        throw new Error(`Failed to update item: ${response.status}`);
      }

      // Update local state
      setItems(prevItems => 
        prevItems.map(item => 
          item.id === itemId 
            ? { ...item, status, reviewedAt: new Date().toISOString() }
            : item
        )
      );
      
      setSelectedItems(prev => {
        const newSet = new Set(prev);
        newSet.delete(itemId);
        return newSet;
      });
    } catch (error) {
      console.error('Action failed:', error);
      alert('Failed to update item. Please try again.');
    }
  };

  const handleBulkAction = async (action: 'approve' | 'reject') => {
    if (selectedItems.size === 0) return;

    try {
      const status = action === 'approve' ? 'APPROVED' : 'REJECTED';
      
      const response = await fetch('/api/proxy/review-items/bulk', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          itemIds: Array.from(selectedItems),
          updates: { status }
        }),
      });

      if (!response.ok) {
        throw new Error(`Failed to bulk update: ${response.status}`);
      }

      // Update local state
      setItems(prevItems => 
        prevItems.map(item => 
          selectedItems.has(item.id)
            ? { ...item, status, reviewedAt: new Date().toISOString() }
            : item
        )
      );
      
      setSelectedItems(new Set());
    } catch (error) {
      console.error('Bulk action failed:', error);
      alert('Failed to update items. Please try again.');
    }
  };

  const toggleItemSelection = (itemId: string) => {
    setSelectedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(itemId)) {
        newSet.delete(itemId);
      } else {
        newSet.add(itemId);
      }
      return newSet;
    });
  };

  const handleItemReview = (item: ReviewItem) => {
    setSelectedItem(item);
    if (item.document && item.roomId) {
      setSelectedRoomId(item.roomId);
    }
    setShowReviewModal(true);
  };

  const handleRoomSelect = (room: any) => {
    setSelectedRoomId(room.id);
  };

  const renderInboxItem = (item: ReviewItem) => {
    const typeConf = typeConfig[item.type];
    const priorityConf = priorityConfig[item.priority];
    const statusConf = statusConfig[item.status];
    const isSelected = selectedItems.has(item.id);

    return (
      <Card 
        key={item.id}
        className={`mb-3 ${isSelected ? 'border-primary' : ''} ${(priorityConf as any).pulse ? 'border-danger border-2' : ''}`}
        style={{ 
          border: isSelected ? '2px solid var(--bs-primary)' : undefined,
          transition: 'all 0.2s ease',
          animation: (priorityConf as any).pulse ? 'pulse-border 2s infinite' : undefined
        }}
      >
        <Card.Body>
          <div className="d-flex align-items-start gap-3">
            {/* Selection Checkbox */}
            <div className="form-check">
              <input
                className="form-check-input"
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleItemSelection(item.id)}
                id={`item-${item.id}`}
              />
            </div>

            {/* Type Icon */}
            <div 
              className="d-flex align-items-center justify-content-center flex-shrink-0"
              style={{
                width: '48px',
                height: '48px',
                backgroundColor: '#f8f9fa',
                borderRadius: '8px',
                fontSize: '1.5rem'
              }}
            >
              {typeConf.icon}
            </div>

            {/* Content */}
            <div className="flex-grow-1">
              <div className="d-flex justify-content-between align-items-start mb-2">
                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <h6 className="mb-0">{item.title}</h6>
                  <Badge bg={typeConf.variant}>{typeConf.label}</Badge>
                  <Badge bg={priorityConf.variant}>{priorityConf.label}</Badge>
                  <Badge bg={statusConf.variant}>{statusConf.label}</Badge>
                </div>
                <div className="text-end">
                  <div style={{ fontSize: '0.75rem', color: '#6c757d' }}>
                    {formatDate(item.createdAt)}
                  </div>
                </div>
              </div>

              <p className="text-muted mb-2" style={{ fontSize: '0.875rem' }}>
                {item.description}
              </p>

              {/* AI Confidence */}
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span style={{ fontSize: '0.75rem', fontWeight: '600' }}>
                    AI Tillid
                  </span>
                  <span style={{ fontSize: '0.75rem', fontWeight: '600' }}>
                    {item.confidence}%
                  </span>
                </div>
                <div className="progress" style={{ height: '6px' }}>
                  <div 
                    className={`progress-bar bg-${getConfidenceColor(item.confidence)}`}
                    style={{ width: `${item.confidence}%` }}
                  />
                </div>
              </div>

              {/* AI Suggestion */}
              <div 
                className="p-3 rounded mb-3"
                style={{ backgroundColor: '#f8f9fa' }}
              >
                <div 
                  className="d-flex align-items-center gap-2 mb-1"
                  style={{ fontSize: '0.75rem', fontWeight: '600', color: '#6c757d' }}
                >
                  <span>🤖</span>
                  AI FORSLAG
                </div>
                <div style={{ fontSize: '0.875rem' }}>
                  {item.aiSuggestion}
                </div>
              </div>

              {/* Source */}
              <div className="mb-3" style={{ fontSize: '0.75rem', color: '#6c757d' }}>
                <span className="fw-semibold">Kilde:</span> {item.source}
              </div>

              {/* Actions */}
              <div className="d-flex gap-2 flex-wrap">
                <Button
                  variant="success"
                  size="sm"
                  onClick={() => handleItemAction(item.id, 'approve')}
                  disabled={item.status !== 'PENDING' && item.status !== 'IN_REVIEW'}
                >
                  ✅ Godkend
                </Button>
                <Button
                  variant="outline-primary"
                  size="sm"
                  onClick={() => handleItemReview(item)}
                >
                  👁️ Gennemgå
                </Button>
                <Button
                  variant="outline-danger"
                  size="sm"
                  onClick={() => handleItemAction(item.id, 'reject')}
                  disabled={item.status !== 'PENDING' && item.status !== 'IN_REVIEW'}
                >
                  ❌ Afvis
                </Button>
                <Dropdown>
                  <Dropdown.Toggle 
                    variant="outline-secondary" 
                    size="sm"
                    className="border-0"
                  >
                    ⋯
                  </Dropdown.Toggle>
                  <Dropdown.Menu>
                    <Dropdown.Item onClick={() => handleItemReview(item)}>
                      📝 Rediger
                    </Dropdown.Item>
                    <Dropdown.Item onClick={() => handleItemAction(item.id, 'review')}>
                      🔄 Marker som under gennemgang
                    </Dropdown.Item>
                    <Dropdown.Item>📋 Vis detaljer</Dropdown.Item>
                  </Dropdown.Menu>
                </Dropdown>
              </div>
            </div>
          </div>
        </Card.Body>
      </Card>
    );
  };

  if (loading) {
    return (
      <div className={`d-flex justify-content-center align-items-center py-5 ${className}`}>
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Indlæser...</span>
        </Spinner>
      </div>
    );
  }

  if (error) {
    return (
      <div className={className}>
        <Alert variant="danger">
          <Alert.Heading>Fejl ved indlæsning</Alert.Heading>
          <p>{error}</p>
          <Button variant="outline-danger" onClick={fetchItems}>
            Prøv igen
          </Button>
        </Alert>
      </div>
    );
  }

  return (
    <div className={className}>
      {/* Header */}
      <div className="d-flex justify-content-between align-items-start mb-4">
        <div>
          <h4 className="mb-1">Gennemgang</h4>
          <p className="text-muted mb-0">
            AI detektioner som kræver manuel gennemgang og godkendelse
          </p>
        </div>
        <div className="d-flex align-items-center gap-2">
          <Badge 
            bg={pendingCount > 0 ? 'danger' : 'success'}
            style={{ fontSize: '0.875rem', padding: '0.5rem 1rem' }}
          >
            {pendingCount} ventende
          </Badge>
          <Button variant="outline-secondary" size="sm" onClick={fetchItems}>
            🔄 Opdater
          </Button>
        </div>
      </div>

      {/* Search and Filters */}
      <Card className="mb-4">
        <Card.Body className="py-3">
          <div className="row g-3">
            {/* Search */}
            <div className="col-md-4">
              <InputGroup size="sm">
                <InputGroup.Text>🔍</InputGroup.Text>
                <Form.Control
                  type="text"
                  placeholder="Søg i elementer..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </InputGroup>
            </div>

            {/* Sort */}
            <div className="col-md-3">
              <Form.Select 
                size="sm" 
                value={sortBy} 
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              >
                <option value="created">Senest først</option>
                <option value="priority">Prioritet</option>
                <option value="confidence">Laveste tillid først</option>
              </Form.Select>
            </div>

            {/* Type Filter */}
            <div className="col-md-5">
              <ButtonGroup size="sm" className="w-100">
                <Button
                  variant={filter === 'all' ? 'primary' : 'outline-secondary'}
                  onClick={() => setFilter('all')}
                >
                  Alle ({items.length})
                </Button>
                <Button
                  variant={filter === 'PENDING' ? 'primary' : 'outline-secondary'}
                  onClick={() => setFilter('PENDING')}
                >
                  ⏳ Ventende ({items.filter(i => i.status === 'PENDING').length})
                </Button>
                <Button
                  variant={filter === 'IN_REVIEW' ? 'primary' : 'outline-secondary'}
                  onClick={() => setFilter('IN_REVIEW')}
                >
                  👁️ Under gennemgang ({items.filter(i => i.status === 'IN_REVIEW').length})
                </Button>
              </ButtonGroup>
            </div>
          </div>

          {/* Bulk Actions */}
          {selectedItems.size > 0 && (
            <div className="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
              <span style={{ fontSize: '0.875rem' }}>
                {selectedItems.size} valgt
              </span>
              <ButtonGroup size="sm">
                <Button
                  variant="success"
                  onClick={() => handleBulkAction('approve')}
                >
                  ✅ Godkend alle
                </Button>
                <Button
                  variant="danger"
                  onClick={() => handleBulkAction('reject')}
                >
                  ❌ Afvis alle
                </Button>
              </ButtonGroup>
            </div>
          )}
        </Card.Body>
      </Card>

      {/* Content */}
      {filteredItems.length === 0 ? (
        <Alert variant="success" className="text-center py-5">
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>
            ✨
          </div>
          <h4>
            {items.length === 0 ? 'Ingen elementer kræver gennemgang!' : 'Ingen resultater fundet'}
          </h4>
          <p>
            {items.length === 0 
              ? 'Alle AI detektioner har tilstrækkelig tillid eller er allerede behandlet.'
              : `Prøv at justere søgningen eller filteret. Der er ${items.length} elementer i alt.`
            }
          </p>
        </Alert>
      ) : (
        <div>
          {filteredItems.map(renderInboxItem)}
          
          {filteredItems.length < items.length && (
            <Alert variant="info" className="mt-3">
              Viser {filteredItems.length} af {items.length} elementer. 
              Juster filtre for at se flere.
            </Alert>
          )}
        </div>
      )}

      {/* Review Modal */}
      <Modal 
        show={showReviewModal} 
        onHide={() => setShowReviewModal(false)} 
        size="xl"
        fullscreen="lg-down"
      >
        <Modal.Header closeButton>
          <Modal.Title>
            Gennemgå: {selectedItem?.title}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ height: '80vh' }}>
          {selectedItem?.document && (
            <PlanViewer
              document={{
                ...selectedItem.document,
                fileName: (selectedItem.document as any).fileName || selectedItem.document.filename,
                status: (selectedItem.document.status as any) || 'COMPLETED'
              }}
              editable={true}
              selectedRoomId={selectedRoomId}
              onRoomSelect={handleRoomSelect}
              className="h-100"
            />
          )}
        </Modal.Body>
        <Modal.Footer>
          <div className="d-flex justify-content-between w-100">
            <div>
              {selectedItem && (
                <div className="d-flex align-items-center gap-2">
                  <Badge bg={getConfidenceColor(selectedItem.confidence)}>
                    {selectedItem.confidence}% tillid
                  </Badge>
                  <span className="text-muted small">
                    {selectedItem.aiSuggestion}
                  </span>
                </div>
              )}
            </div>
            <div className="d-flex gap-2">
              <Button 
                variant="outline-secondary" 
                onClick={() => setShowReviewModal(false)}
              >
                Luk
              </Button>
              <Button 
                variant="outline-danger"
                onClick={() => {
                  if (selectedItem) {
                    handleItemAction(selectedItem.id, 'reject');
                    setShowReviewModal(false);
                  }
                }}
              >
                ❌ Afvis
              </Button>
              <Button 
                variant="success"
                onClick={() => {
                  if (selectedItem) {
                    handleItemAction(selectedItem.id, 'approve');
                    setShowReviewModal(false);
                  }
                }}
              >
                ✅ Godkend
              </Button>
            </div>
          </div>
        </Modal.Footer>
      </Modal>

      <style jsx>{`
        @keyframes pulse-border {
          0% { border-color: var(--bs-danger); }
          50% { border-color: transparent; }
          100% { border-color: var(--bs-danger); }
        }
      `}</style>
    </div>
  );
}