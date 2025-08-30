'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Container, 
  Row, 
  Col, 
  Card, 
  Badge, 
  Button, 
  ButtonGroup,
  Alert,
  Dropdown,
  ProgressBar,
  Modal,
  Spinner,
  Toast,
  ToastContainer
} from 'react-bootstrap';

import { InteractiveDocumentViewer } from './InteractiveDocumentViewer';
import { ConfidenceThresholdConfig } from './ConfidenceThresholdConfig';
import { ProcessingStatusMonitor } from './ProcessingStatusMonitor';
import { useSession } from 'next-auth/react';

// Types matching the real API
interface ReviewItem {
  id: string;
  type: 'DOCUMENT' | 'ROOM_DETECTION' | 'MEASUREMENT' | 'MATERIAL_CLASSIFICATION' | 'OBJECT_DETECTION';
  title: string;
  description: string;
  confidence: number; // 0-100
  aiSuggestion: string;
  source: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_CLARIFICATION';
  metadata?: any;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  documentId?: string | null;
  projectId?: string | null;
  roomId?: string | null;
  assignedToId?: string | null;
  reviewedById?: string | null;
  // Related data
  document?: {
    id: string;
    filename: string;
    originalName: string;
    status: string;
  } | null;
  project?: {
    id: string;
    name: string;
    status: string;
  } | null;
  room?: {
    id: string;
    name: string;
    roomType: string;
    area?: number | null;
    metadata?: any;
  } | null;
  assignedTo?: {
    id: string;
    name?: string | null;
    email: string;
  } | null;
  reviewedBy?: {
    id: string;
    name?: string | null;
    email: string;
  } | null;
}

interface ReviewItemStats {
  total: number;
  pending: number;
  inReview: number;
  approved: number;
  rejected: number;
  byPriority: Record<string, number>;
  byType: Record<string, number>;
}

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
}

// Removed mock data - now using real AI data from the processing pipeline

const typeConfig = {
  'DOCUMENT': { icon: '📄', label: 'Dokument', variant: 'info' as const },
  'ROOM_DETECTION': { icon: '🏠', label: 'Rum', variant: 'warning' as const },
  'MEASUREMENT': { icon: '📏', label: 'Måling', variant: 'danger' as const },
  'MATERIAL_CLASSIFICATION': { icon: '🎨', label: 'Materiale', variant: 'secondary' as const },
  'OBJECT_DETECTION': { icon: '🔍', label: 'Objekt', variant: 'primary' as const }
};

const priorityConfig = {
  'LOW': { variant: 'secondary' as const, label: 'Lav' },
  'MEDIUM': { variant: 'warning' as const, label: 'Mellem' },
  'HIGH': { variant: 'danger' as const, label: 'Høj' },
  'CRITICAL': { variant: 'danger' as const, label: 'Kritisk' }
};

const statusConfig = {
  'PENDING': { variant: 'warning' as const, label: 'Afventer' },
  'IN_REVIEW': { variant: 'primary' as const, label: 'Under gennemgang' },
  'APPROVED': { variant: 'success' as const, label: 'Godkendt' },
  'REJECTED': { variant: 'danger' as const, label: 'Afvist' },
  'NEEDS_CLARIFICATION': { variant: 'info' as const, label: 'Kræver afklaring' }
};

// Default confidence threshold - items below this appear in inbox
const DEFAULT_CONFIDENCE_THRESHOLD = 70;

export function LowConfidenceInbox() {
  const { data: session } = useSession();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [stats, setStats] = useState<ReviewItemStats | null>(null);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<'all' | ReviewItem['type']>('all');
  const [selectedItem, setSelectedItem] = useState<ReviewItem | null>(null);
  const [showDocumentViewer, setShowDocumentViewer] = useState(false);
  const [showThresholdConfig, setShowThresholdConfig] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confidenceThreshold, setConfidenceThreshold] = useState(DEFAULT_CONFIDENCE_THRESHOLD);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const itemsPerPage = 20;

  const filteredItems = useMemo(() => 
    items.filter(item => filter === 'all' || item.type === filter),
    [items, filter]
  );

  const pendingCount = useMemo(() => 
    stats ? stats.pending + stats.inReview : 0,
    [stats]
  );

  // Load review items from API
  const loadReviewItems = async (page = 1, typeFilter?: string) => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams({
        page: page.toString(),
        limit: itemsPerPage.toString(),
        status: 'PENDING,IN_REVIEW' // Only show items that need review
      });
      
      if (typeFilter && typeFilter !== 'all') {
        params.append('type', typeFilter);
      }

      const response = await fetch(`/api/proxy/review-items?${params}`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const data = await response.json();
      setItems(data.items || []);
      setTotalPages(data.pagination?.pages || 1);
      setTotalItems(data.pagination?.total || 0);
      setCurrentPage(page);
      setError(null);
    } catch (err) {
      console.error('Failed to load review items:', err);
      setError(err instanceof Error ? err.message : 'Failed to load review items');
      addToast('error', 'Fejl', 'Kunne ikke indlæse gennemgangselementer');
    } finally {
      setIsLoading(false);
    }
  };

  // Load statistics
  const loadStats = async () => {
    try {
      const response = await fetch('/api/proxy/review-items/stats');
      if (response.ok) {
        const data = await response.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  };

  // Load data on component mount and when filter changes
  useEffect(() => {
    loadReviewItems(1, filter === 'all' ? undefined : filter);
    loadStats();
  }, [filter]);

  // Toast management
  const addToast = (type: ToastMessage['type'], title: string, message: string) => {
    const id = Date.now().toString();
    const toast = { id, type, title, message };
    setToasts(prev => [...prev, toast]);
    
    // Auto-remove after 5 seconds
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5000);
  };

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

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
    if (confidence < 50) return 'danger';
    if (confidence < 70) return 'warning';
    return 'success';
  };

  const handleItemAction = async (itemId: string, action: 'approve' | 'reject' | 'review') => {
    try {
      setIsSaving(true);
      
      let status: ReviewItem['status'];
      let reviewedById: string | undefined;
      
      switch (action) {
        case 'approve':
          status = 'APPROVED';
          reviewedById = (session?.user as any)?.id || null;
          break;
        case 'reject':
          status = 'REJECTED';
          reviewedById = (session?.user as any)?.id || null;
          break;
        case 'review':
          status = 'IN_REVIEW';
          break;
        default:
          throw new Error('Unknown action');
      }
      
      const response = await fetch(`/api/proxy/review-items/${itemId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, reviewedById }),
      });
      
      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Unknown error' }));
        throw new Error(error.message || `HTTP ${response.status}`);
      }
      
      // Update local state
      setItems(prevItems => 
        prevItems.map(item => 
          item.id === itemId 
            ? { ...item, status, reviewedById, reviewedAt: new Date().toISOString() }
            : item
        )
      );
      
      // Remove from selection
      setSelectedItems(prev => {
        const newSet = new Set(prev);
        newSet.delete(itemId);
        return newSet;
      });
      
      // Show success message
      const actionText = action === 'approve' ? 'godkendt' : action === 'reject' ? 'afvist' : 'sat til gennemgang';
      addToast('success', 'Handling fuldført', `Element blev ${actionText}`);
      
      // Reload stats
      loadStats();
      
    } catch (error) {
      console.error('Action failed:', error);
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      addToast('error', 'Handling fejlede', `Kunne ikke udføre handlingen: ${errorMsg}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleBulkAction = async (action: 'approve' | 'reject') => {
    if (selectedItems.size === 0) return;
    
    try {
      setIsSaving(true);
      
      let status: ReviewItem['status'];
      let reviewedById: string | undefined;
      
      switch (action) {
        case 'approve':
          status = 'APPROVED';
          reviewedById = (session?.user as any)?.id || null;
          break;
        case 'reject':
          status = 'REJECTED';
          reviewedById = (session?.user as any)?.id || null;
          break;
        default:
          throw new Error('Unknown action');
      }
      
      const response = await fetch('/api/proxy/review-items/bulk', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          itemIds: Array.from(selectedItems),
          updates: { status, reviewedById }
        }),
      });
      
      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Unknown error' }));
        throw new Error(error.message || `HTTP ${response.status}`);
      }
      
      const result = await response.json();
      
      // Update local state
      setItems(prevItems => 
        prevItems.map(item => 
          selectedItems.has(item.id)
            ? { ...item, status, reviewedById, reviewedAt: new Date().toISOString() }
            : item
        )
      );
      
      // Clear selection
      setSelectedItems(new Set());
      
      // Show success message
      const actionText = action === 'approve' ? 'godkendt' : 'afvist';
      addToast('success', 'Massehandling fuldført', `${result.updated} elementer blev ${actionText}`);
      
      // Reload stats
      loadStats();
      
    } catch (error) {
      console.error('Bulk action failed:', error);
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      addToast('error', 'Massehandling fejlede', `Kunne ikke udføre handlingen: ${errorMsg}`);
    } finally {
      setIsSaving(false);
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

  const handleDocumentView = (item: ReviewItem) => {
    setSelectedItem(item);
    setShowDocumentViewer(true);
  };

  const handleThresholdChange = (newThreshold: number) => {
    setConfidenceThreshold(newThreshold);
    // In a real implementation, this would also trigger a reload of review items
    // based on the new threshold criteria
    addToast('info', 'Tærskel opdateret', `Konfidenstærskel sat til ${newThreshold}%`);
  };

  const handleNewProcessingResults = () => {
    // Refresh the inbox when new AI results are available
    loadReviewItems(currentPage, filter === 'all' ? undefined : filter);
    loadStats();
    addToast('info', 'Nye resultater', 'AI-behandling fuldført - inbox opdateret');
  };

  const renderInboxItem = (item: ReviewItem) => {
    const typeConf = typeConfig[item.type];
    const priorityConf = priorityConfig[item.priority];
    const isSelected = selectedItems.has(item.id);

    return (
      <Card 
        key={item.id}
        className={`mb-3 ${isSelected ? 'border-primary' : ''}`}
        style={{ 
          border: isSelected ? '2px solid var(--bs-primary)' : '1px solid #dee2e6',
          transition: 'all 0.2s ease'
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
                disabled={isSaving}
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
                <div className="d-flex align-items-center gap-2">
                  <h6 className="mb-0">{item.title}</h6>
                  <Badge bg={typeConf.variant}>{typeConf.label}</Badge>
                  <Badge bg={priorityConf.variant}>{priorityConf.label}</Badge>
                  {item.status !== 'PENDING' && (
                    <Badge bg={statusConfig[item.status].variant}>{statusConfig[item.status].label}</Badge>
                  )}
                </div>
                <div className="text-end">
                  <div style={{ fontSize: '0.75rem', color: '#6c757d' }}>
                    {formatDate(item.createdAt)}
                  </div>
                  {item.reviewedAt && (
                    <div style={{ fontSize: '0.7rem', color: '#6c757d' }}>
                      Gennemgået {formatDate(item.reviewedAt)}
                    </div>
                  )}
                </div>
              </div>

              <p className="text-muted mb-2" style={{ fontSize: '0.875rem' }}>
                {item.description}
              </p>

              {/* Related entities info */}
              {(item.document || item.project || item.room) && (
                <div className="mb-2" style={{ fontSize: '0.8rem' }}>
                  {item.document && (
                    <div className="text-muted">
                      📄 Dokument: {item.document.originalName}
                    </div>
                  )}
                  {item.project && (
                    <div className="text-muted">
                      🏗️ Projekt: {item.project.name}
                    </div>
                  )}
                  {item.room && (
                    <div className="text-muted">
                      🏠 Rum: {item.room.name} ({item.room.roomType})
                    </div>
                  )}
                </div>
              )}

              {/* AI Confidence */}
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span style={{ fontSize: '0.75rem', fontWeight: '600' }}>
                    AI Tillid
                  </span>
                  <span style={{ fontSize: '0.75rem', fontWeight: '600' }}>
                    {Math.round(item.confidence)}%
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

              {/* Source and assignments */}
              <div className="mb-3" style={{ fontSize: '0.75rem', color: '#6c757d' }}>
                <div><span className="fw-semibold">Kilde:</span> {item.source}</div>
                {item.assignedTo && (
                  <div><span className="fw-semibold">Tildelt:</span> {item.assignedTo.name || item.assignedTo.email}</div>
                )}
                {item.reviewedBy && (
                  <div><span className="fw-semibold">Gennemgået af:</span> {item.reviewedBy.name || item.reviewedBy.email}</div>
                )}
              </div>

              {/* Actions */}
              <div className="d-flex gap-2">
                <Button
                  variant="success"
                  size="sm"
                  onClick={() => handleItemAction(item.id, 'approve')}
                  disabled={isSaving || item.status === 'APPROVED'}
                >
                  {isSaving ? <Spinner size="sm" className="me-1" /> : '✅'} Godkend
                </Button>
                
                {item.type === 'ROOM_DETECTION' && item.document && (
                  <Button
                    variant="outline-primary"
                    size="sm"
                    onClick={() => handleDocumentView(item)}
                    disabled={isSaving}
                  >
                    👁️ Se plan
                  </Button>
                )}
                
                <Button
                  variant="outline-warning"
                  size="sm"
                  onClick={() => handleItemAction(item.id, 'review')}
                  disabled={isSaving}
                >
                  🔄 Gennemgå
                </Button>
                
                <Button
                  variant="outline-danger"
                  size="sm"
                  onClick={() => handleItemAction(item.id, 'reject')}
                  disabled={isSaving || item.status === 'REJECTED'}
                >
                  {isSaving ? <Spinner size="sm" className="me-1" /> : '❌'} Afvis
                </Button>
                
                <Dropdown>
                  <Dropdown.Toggle 
                    variant="outline-secondary" 
                    size="sm"
                    className="border-0"
                    disabled={isSaving}
                  >
                    ⋯
                  </Dropdown.Toggle>
                  <Dropdown.Menu>
                    <Dropdown.Item disabled>
                      📋 Vis detaljer
                    </Dropdown.Item>
                    <Dropdown.Item disabled>
                      📤 Eksporter
                    </Dropdown.Item>
                  </Dropdown.Menu>
                </Dropdown>
              </div>
            </div>
          </div>
        </Card.Body>
      </Card>
    );
  };

  return (
    <>
      <Container fluid className="py-4">
      {/* Header */}
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-start">
            <div>
              <h1 className="mb-1">Low-Confidence Inbox</h1>
              <p className="text-muted mb-0">
                Elementer som kræver manuel gennemgang fra AI-systemet
              </p>
            </div>
            <div className="d-flex align-items-center gap-2">
              <Badge 
                bg={pendingCount > 0 ? 'danger' : 'success'}
                style={{ fontSize: '0.875rem', padding: '0.5rem 1rem' }}
              >
                {pendingCount} ventende
              </Badge>
            </div>
          </div>
        </Col>
      </Row>

      {/* Filters and Bulk Actions */}
      {filteredItems.length > 0 && (
        <Row className="mb-4">
          <Col>
            <Card style={{ border: '1px solid var(--border-default)' }}>
              <Card.Body className="p-3">
                <div className="d-flex justify-content-between align-items-center">
                  <div className="d-flex align-items-center gap-3">
                    <div className="d-flex align-items-center gap-2">
                      <span style={{ fontSize: '0.875rem', fontWeight: '500' }}>
                        Filter:
                      </span>
                      <ButtonGroup size="sm">
                        <Button
                          variant={filter === 'all' ? 'primary' : 'outline-secondary'}
                          onClick={() => setFilter('all')}
                        >
                          Alle ({items.length})
                        </Button>
                        {Object.entries(typeConfig).map(([type, config]) => {
                          const count = items.filter(item => item.type === type).length;
                          return (
                            <Button
                              key={type}
                              variant={filter === type ? 'primary' : 'outline-secondary'}
                              onClick={() => setFilter(type as ReviewItem['type'])}
                            >
                              {config.icon} {config.label} ({count})
                            </Button>
                          );
                        })}
                      </ButtonGroup>
                    </div>
                  </div>

                  {selectedItems.size > 0 && (
                    <div className="d-flex align-items-center gap-2">
                      <span style={{ fontSize: '0.875rem' }}>
                        {selectedItems.size} valgt
                      </span>
                      <ButtonGroup size="sm">
                        <Button
                          variant="success"
                          onClick={() => handleBulkAction('approve')}
                        >
                          Godkend alle
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => handleBulkAction('reject')}
                        >
                          Afvis alle
                        </Button>
                      </ButtonGroup>
                    </div>
                  )}
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      )}

        {/* Content */}
        <Row>
          <Col>
            {filteredItems.length === 0 ? (
              <Alert variant="success" className="text-center py-5">
                <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>
                  {error ? '⚠️' : '✨'}
                </div>
                <h4>{error ? 'Ingen data tilgængelig' : 'Inbox er tom!'}</h4>
                <p>
                  {error 
                    ? 'Der opstod en fejl ved indlæsning af data. Prøv at genindlæse siden.'
                    : filter === 'all' 
                      ? 'Alle elementer er blevet behandlet. Godt arbejde!'
                      : `Ingen ${typeConfig[filter as ReviewItem['type']]?.label.toLowerCase()} elementer kræver opmærksomhed.`
                  }
                </p>
                {error && (
                  <Button 
                    variant="primary" 
                    onClick={() => loadReviewItems(1, filter === 'all' ? undefined : filter)}
                    disabled={isLoading}
                  >
                    {isLoading && <Spinner size="sm" className="me-1" />}
                    Prøv igen
                  </Button>
                )}
              </Alert>
            ) : (
              <div>
                {filteredItems.map(renderInboxItem)}
              </div>
            )}
          </Col>
        </Row>

        {/* Document Viewer Modal */}
        <Modal 
          show={showDocumentViewer} 
          onHide={() => setShowDocumentViewer(false)} 
          size="xl"
          fullscreen="lg-down"
        >
          <Modal.Header closeButton>
            <Modal.Title>
              👁️ {selectedItem?.title}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-0">
            {selectedItem?.document && (
              <InteractiveDocumentViewer
                documentId={selectedItem.document.id}
                selectedRoomId={selectedItem.roomId || undefined}
                highlightLowConfidence={true}
                confidenceThreshold={confidenceThreshold / 100}
              />
            )}
          </Modal.Body>
          <Modal.Footer>
            <div className="d-flex justify-content-between w-100">
              <div>
                {selectedItem && (
                  <div className="d-flex align-items-center gap-2">
                    <Badge bg={getConfidenceColor(selectedItem.confidence)}>
                      {Math.round(selectedItem.confidence)}% tillid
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
                  onClick={() => setShowDocumentViewer(false)}
                  disabled={isSaving}
                >
                  Luk
                </Button>
                <Button 
                  variant="outline-danger"
                  onClick={() => {
                    if (selectedItem) {
                      handleItemAction(selectedItem.id, 'reject');
                      setShowDocumentViewer(false);
                    }
                  }}
                  disabled={isSaving}
                >
                  {isSaving && <Spinner size="sm" className="me-1" />}
                  ❌ Afvis
                </Button>
                <Button 
                  variant="success"
                  onClick={() => {
                    if (selectedItem) {
                      handleItemAction(selectedItem.id, 'approve');
                      setShowDocumentViewer(false);
                    }
                  }}
                  disabled={isSaving}
                >
                  {isSaving && <Spinner size="sm" className="me-1" />}
                  ✅ Godkend
                </Button>
              </div>
            </div>
          </Modal.Footer>
        </Modal>
      </Container>
      
      {/* Toast messages */}
      <ToastContainer position="top-end" className="p-3">
        {toasts.map(toast => (
          <Toast
            key={toast.id}
            onClose={() => removeToast(toast.id)}
            show
            autohide
            delay={5000}
            bg={toast.type === 'success' ? 'success' : toast.type === 'error' ? 'danger' : toast.type === 'warning' ? 'warning' : 'info'}
          >
            <Toast.Header>
              <strong className="me-auto">{toast.title}</strong>
            </Toast.Header>
            <Toast.Body className="text-white">
              {toast.message}
            </Toast.Body>
          </Toast>
        ))}
      </ToastContainer>
    </>
  );
}