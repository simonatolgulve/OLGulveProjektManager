'use client';

import { useState, useEffect, useCallback } from 'react';
import { Form, Button, Alert, Row, Col, Card, Table } from 'react-bootstrap';

// Type definitions - should come from @olgulve/shared/types but there's a build issue
type ChangeOrderStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

interface ChangeOrderItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  discount?: number;
  notes?: string;
}

interface ChangeOrder {
  id: string;
  changeOrderNumber: string;
  status: ChangeOrderStatus;
  version: number;
  title: string;
  description?: string;
  projectId?: string;
  validUntil?: string;
  items: ChangeOrderItem[];
  subtotal?: string;
  discount?: number;
  taxAmount?: string;
  totalAmount?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

interface CreateChangeOrderDto {
  title: string;
  description?: string;
  projectId: string;
  items: CreateChangeOrderItemDto[];
  discount?: number;
  validUntil?: string;
  notes?: string;
}

interface UpdateChangeOrderDto extends Partial<CreateChangeOrderDto> {
  status?: ChangeOrderStatus;
}

interface CreateChangeOrderItemDto {
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  notes?: string;
}

interface Project {
  id: string;
  name: string;
  address?: string;
}

// Status display mapping
const STATUS_DISPLAY_MAP = {
  'DRAFT': 'Udkast',
  'SENT': 'Sendt',
  'APPROVED': 'Godkendt',
  'REJECTED': 'Afvist',
  'EXPIRED': 'Udløbet'
} as const;

type StatusValue = keyof typeof STATUS_DISPLAY_MAP;

// Form data types
interface FormData {
  title: string;
  description: string;
  projectId: string;
  items: ItemFormData[];
  discount: number;
  validUntil: string;
  notes: string;
  status?: ChangeOrderStatus;
}

interface ItemFormData {
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  notes: string;
}

interface FormErrors {
  title?: string;
  description?: string;
  projectId?: string;
  items?: string;
  discount?: string;
  validUntil?: string;
  notes?: string;
  status?: string;
  general?: string;
}

interface ChangeOrderFormProps {
  mode: 'create' | 'edit';
  initialData?: ChangeOrder;
  projectId?: string;
  projects?: Project[];
  onSuccess: (changeOrder: ChangeOrder) => void;
  onCancel: () => void;
  showStatusField?: boolean;
}

const STATUS_OPTIONS = Object.entries(STATUS_DISPLAY_MAP).map(([value, label]) => ({
  value: value as StatusValue,
  label
}));

export function ChangeOrderForm({ 
  mode, 
  initialData, 
  projectId,
  projects = [],
  onSuccess, 
  onCancel,
  showStatusField = true
}: ChangeOrderFormProps) {
  // Initialize form data
  const getInitialFormData = useCallback((): FormData => ({
    title: initialData?.title || '',
    description: initialData?.description || '',
    projectId: initialData?.projectId || projectId || '',
    items: initialData?.items?.map(item => ({
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discount: item.discount,
      notes: item.notes || ''
    })) || [getEmptyItem()],
    discount: initialData?.discount || 0,
    validUntil: initialData?.validUntil ? 
      new Date(initialData.validUntil).toISOString().split('T')[0] : '',
    notes: initialData?.notes || '',
    status: initialData?.status
  }), [initialData, projectId]);

  const [formData, setFormData] = useState<FormData>(getInitialFormData);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [calculatedTotals, setCalculatedTotals] = useState({
    subtotal: 0,
    taxAmount: 0,
    totalAmount: 0
  });

  // Empty item template
  function getEmptyItem(): ItemFormData {
    return {
      description: '',
      quantity: 1,
      unitPrice: 0,
      discount: 0,
      notes: ''
    };
  }

  // Calculate totals when items change
  useEffect(() => {
    const subtotal = formData.items.reduce((sum, item) => {
      const itemTotal = item.quantity * item.unitPrice * (1 - (item.discount || 0) / 100);
      return sum + itemTotal;
    }, 0);

    const discountedSubtotal = subtotal * (1 - formData.discount / 100);
    const taxAmount = discountedSubtotal * 0.25; // 25% Danish VAT
    const totalAmount = discountedSubtotal + taxAmount;

    setCalculatedTotals({
      subtotal: discountedSubtotal,
      taxAmount,
      totalAmount
    });
  }, [formData.items, formData.discount]);

  // Handle form field changes
  const handleInputChange = (field: keyof FormData, value: string | number) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
    // Clear field error when user starts typing
    if (errors[field]) {
      setErrors(prev => ({
        ...prev,
        [field]: undefined
      }));
    }
  };

  // Handle item changes
  const handleItemChange = (index: number, field: keyof ItemFormData, value: string | number) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.map((item, i) => 
        i === index ? { ...item, [field]: value } : item
      )
    }));
  };

  // Add new item
  const addItem = () => {
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, getEmptyItem()]
    }));
  };

  // Remove item
  const removeItem = (index: number) => {
    if (formData.items.length > 1) {
      setFormData(prev => ({
        ...prev,
        items: prev.items.filter((_, i) => i !== index)
      }));
    }
  };

  // Validate form
  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.title.trim()) {
      newErrors.title = 'Titel er påkrævet';
    }

    if (!formData.projectId) {
      newErrors.projectId = 'Projekt er påkrævet';
    }

    if (formData.items.length === 0) {
      newErrors.items = 'Mindst en linje skal tilføjes';
    } else {
      const hasInvalidItems = formData.items.some(item => 
        !item.description.trim() || item.quantity <= 0 || item.unitPrice < 0
      );
      if (hasInvalidItems) {
        newErrors.items = 'Alle linjer skal have gyldig beskrivelse, antal og pris';
      }
    }

    if (formData.discount < 0 || formData.discount > 100) {
      newErrors.discount = 'Rabat skal være mellem 0 og 100%';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateForm()) return;

    setIsSubmitting(true);
    setErrors({});

    try {
      const items: CreateChangeOrderItemDto[] = formData.items.map(item => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: item.discount || 0,
        notes: item.notes || undefined
      }));

      if (mode === 'create') {
        const createDto: CreateChangeOrderDto = {
          title: formData.title,
          description: formData.description || undefined,
          projectId: formData.projectId,
          items,
          discount: formData.discount || 0,
          validUntil: formData.validUntil || undefined,
          notes: formData.notes || undefined
        };

        const response = await fetch('/api/proxy/change-orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(createDto)
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'Failed to create change order');
        }

        const result = await response.json();
        onSuccess(result.data);
      } else {
        const updateDto: UpdateChangeOrderDto = {
          title: formData.title,
          description: formData.description || undefined,
          status: formData.status,
          items,
          discount: formData.discount || 0,
          validUntil: formData.validUntil || undefined,
          notes: formData.notes || undefined
        };

        const response = await fetch(`/api/proxy/change-orders/${initialData?.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updateDto)
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'Failed to update change order');
        }

        const result = await response.json();
        onSuccess(result.data);
      }
    } catch (error) {
      console.error('Error submitting change order:', error);
      setErrors({ 
        general: error instanceof Error ? error.message : 'An error occurred' 
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK'
    }).format(amount);
  };

  return (
    <Form onSubmit={handleSubmit}>
      {errors.general && (
        <Alert variant="danger" className="mb-4">
          {errors.general}
        </Alert>
      )}

      <Row>
        <Col md={8}>
          {/* Basic Information */}
          <Card className="mb-4">
            <Card.Header>
              <h5 className="mb-0">Grundlæggende oplysninger</h5>
            </Card.Header>
            <Card.Body>
              <Row>
                <Col md={6}>
                  <Form.Group className="mb-3">
                    <Form.Label>
                      Titel <span className="text-danger">*</span>
                    </Form.Label>
                    <Form.Control
                      type="text"
                      value={formData.title}
                      onChange={(e) => handleInputChange('title', e.target.value)}
                      isInvalid={!!errors.title}
                      placeholder="Indtast aftaleseddel titel"
                    />
                    <Form.Control.Feedback type="invalid">
                      {errors.title}
                    </Form.Control.Feedback>
                  </Form.Group>
                </Col>
                <Col md={6}>
                  <Form.Group className="mb-3">
                    <Form.Label>
                      Projekt <span className="text-danger">*</span>
                    </Form.Label>
                    <Form.Select
                      value={formData.projectId}
                      onChange={(e) => handleInputChange('projectId', e.target.value)}
                      isInvalid={!!errors.projectId}
                      disabled={!!projectId} // Disable if projectId is provided
                    >
                      <option value="">Vælg projekt...</option>
                      {projects.map(project => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </Form.Select>
                    <Form.Control.Feedback type="invalid">
                      {errors.projectId}
                    </Form.Control.Feedback>
                  </Form.Group>
                </Col>
              </Row>

              <Form.Group className="mb-3">
                <Form.Label>Beskrivelse</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={3}
                  value={formData.description}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  placeholder="Indtast beskrivelse af ændringerne..."
                />
              </Form.Group>

              <Row>
                <Col md={6}>
                  <Form.Group className="mb-3">
                    <Form.Label>Gyldig til</Form.Label>
                    <Form.Control
                      type="date"
                      value={formData.validUntil}
                      onChange={(e) => handleInputChange('validUntil', e.target.value)}
                    />
                  </Form.Group>
                </Col>
                {showStatusField && mode === 'edit' && (
                  <Col md={6}>
                    <Form.Group className="mb-3">
                      <Form.Label>Status</Form.Label>
                      <Form.Select
                        value={formData.status || 'DRAFT'}
                        onChange={(e) => handleInputChange('status', e.target.value)}
                      >
                        {STATUS_OPTIONS.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Form.Select>
                    </Form.Group>
                  </Col>
                )}
              </Row>
            </Card.Body>
          </Card>

          {/* Line Items */}
          <Card className="mb-4">
            <Card.Header className="d-flex justify-content-between align-items-center">
              <h5 className="mb-0">Linjer</h5>
              <Button variant="outline-primary" size="sm" onClick={addItem}>
                Tilføj linje
              </Button>
            </Card.Header>
            <Card.Body>
              {errors.items && (
                <Alert variant="danger" className="mb-3">
                  {errors.items}
                </Alert>
              )}

              <Table responsive>
                <thead>
                  <tr>
                    <th style={{width: '30%'}}>Beskrivelse *</th>
                    <th style={{width: '10%'}}>Antal *</th>
                    <th style={{width: '15%'}}>Enhedspris *</th>
                    <th style={{width: '10%'}}>Rabat (%)</th>
                    <th style={{width: '15%'}}>Total</th>
                    <th style={{width: '20%'}}>Bemærkninger</th>
                    <th style={{width: '5%'}}></th>
                  </tr>
                </thead>
                <tbody>
                  {formData.items.map((item, index) => {
                    const itemTotal = item.quantity * item.unitPrice * (1 - ((item.discount || 0) / 100));
                    
                    return (
                      <tr key={index}>
                        <td>
                          <Form.Control
                            size="sm"
                            type="text"
                            value={item.description}
                            onChange={(e) => handleItemChange(index, 'description', e.target.value)}
                            placeholder="Beskrivelse..."
                          />
                        </td>
                        <td>
                          <Form.Control
                            size="sm"
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.quantity}
                            onChange={(e) => handleItemChange(index, 'quantity', parseFloat(e.target.value) || 0)}
                          />
                        </td>
                        <td>
                          <Form.Control
                            size="sm"
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) => handleItemChange(index, 'unitPrice', parseFloat(e.target.value) || 0)}
                          />
                        </td>
                        <td>
                          <Form.Control
                            size="sm"
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={item.discount}
                            onChange={(e) => handleItemChange(index, 'discount', parseFloat(e.target.value) || 0)}
                          />
                        </td>
                        <td>
                          <strong className="text-primary">
                            {formatCurrency(itemTotal)}
                          </strong>
                        </td>
                        <td>
                          <Form.Control
                            size="sm"
                            type="text"
                            value={item.notes}
                            onChange={(e) => handleItemChange(index, 'notes', e.target.value)}
                            placeholder="Bemærkninger..."
                          />
                        </td>
                        <td>
                          {formData.items.length > 1 && (
                            <Button
                              variant="outline-danger"
                              size="sm"
                              onClick={() => removeItem(index)}
                            >
                              ×
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Card.Body>
          </Card>

          {/* Notes */}
          <Card className="mb-4">
            <Card.Header>
              <h5 className="mb-0">Bemærkninger</h5>
            </Card.Header>
            <Card.Body>
              <Form.Group>
                <Form.Control
                  as="textarea"
                  rows={4}
                  value={formData.notes}
                  onChange={(e) => handleInputChange('notes', e.target.value)}
                  placeholder="Indtast eventulle bemærkninger..."
                />
              </Form.Group>
            </Card.Body>
          </Card>
        </Col>

        <Col md={4}>
          {/* Totals */}
          <Card className="mb-4 sticky-top" style={{ top: '20px' }}>
            <Card.Header>
              <h5 className="mb-0">Totaler</h5>
            </Card.Header>
            <Card.Body>
              <Row className="mb-3">
                <Col md={6}>
                  <Form.Label>Samlet rabat (%)</Form.Label>
                  <Form.Control
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={formData.discount}
                    onChange={(e) => handleInputChange('discount', parseFloat(e.target.value) || 0)}
                    isInvalid={!!errors.discount}
                  />
                  <Form.Control.Feedback type="invalid">
                    {errors.discount}
                  </Form.Control.Feedback>
                </Col>
              </Row>

              <hr />

              <div className="d-flex justify-content-between mb-2">
                <span>Subtotal (ekskl. moms):</span>
                <strong>{formatCurrency(calculatedTotals.subtotal)}</strong>
              </div>
              <div className="d-flex justify-content-between mb-2">
                <span>Moms (25%):</span>
                <strong>{formatCurrency(calculatedTotals.taxAmount)}</strong>
              </div>
              <hr />
              <div className="d-flex justify-content-between">
                <span className="h5">Total (inkl. moms):</span>
                <strong className="h5 text-primary">
                  {formatCurrency(calculatedTotals.totalAmount)}
                </strong>
              </div>
            </Card.Body>
          </Card>

          {/* Actions */}
          <Card>
            <Card.Body>
              <div className="d-grid gap-2">
                <Button 
                  type="submit" 
                  variant="primary"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" />
                      {mode === 'create' ? 'Opretter...' : 'Gemmer...'}
                    </>
                  ) : (
                    mode === 'create' ? 'Opret aftaleseddel' : 'Gem ændringer'
                  )}
                </Button>
                <Button 
                  variant="outline-secondary" 
                  onClick={onCancel}
                  disabled={isSubmitting}
                >
                  Annuller
                </Button>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Form>
  );
}