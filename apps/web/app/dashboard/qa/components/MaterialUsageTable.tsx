'use client';

import { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Alert, Spinner, Badge } from 'react-bootstrap';

// Type definitions - these should come from @olgulve/shared/types but there's a build issue
interface QAMaterialUsage {
  id: string;
  qaEntryId: string;
  pricebookItemId: string;
  quantity: number;
  actualCost?: string;
  unitOfMeasure?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  pricebookItem?: PricebookItem;
}

interface PricebookItem {
  id: string;
  itemNumber: string;
  name: string;
  description: string;
  unit: string;
  unitPrice: number;
  basePrice?: string;
  category?: string;
  sku?: string;
}

interface CreateQAMaterialUsageDto {
  qaEntryId: string;
  pricebookItemId: string;
  quantity: number;
  unitOfMeasure?: string;
  actualCost?: string;
  notes?: string;
}

interface MaterialUsageTableProps {
  qaEntryId: string;
  materialUsage: QAMaterialUsage[];
  onMaterialsUpdated: () => void;
}

export function MaterialUsageTable({ qaEntryId, materialUsage, onMaterialsUpdated }: MaterialUsageTableProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<QAMaterialUsage | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingMaterialId, setDeletingMaterialId] = useState<string | null>(null);

  const handleAddMaterial = () => {
    setShowAddModal(true);
  };

  const handleEditMaterial = (material: QAMaterialUsage) => {
    setEditingMaterial(material);
    setShowEditModal(true);
  };

  const handleDeleteMaterial = async (materialId: string) => {
    if (!confirm('Are you sure you want to delete this material usage entry?')) return;

    try {
      setDeletingMaterialId(materialId);
      
      const response = await fetch(`/api/proxy/qa/materials/${materialId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Delete failed');
      }

      onMaterialsUpdated();
    } catch (err) {
      console.error('Delete error:', err);
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeletingMaterialId(null);
    }
  };

  const formatCost = (cost: string | undefined) => {
    if (!cost) return '-';
    return `${parseFloat(cost).toLocaleString('da-DK', { minimumFractionDigits: 2 })} DKK`;
  };

  const formatQuantity = (quantity: number, unitOfMeasure?: string) => {
    return `${quantity.toLocaleString('da-DK')} ${unitOfMeasure || ''}`;
  };

  const getTotalCost = () => {
    return materialUsage.reduce((total, material) => {
      return total + (material.actualCost ? parseFloat(material.actualCost) : 0);
    }, 0);
  };

  return (
    <div>
      {/* Header */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h6 className="mb-0">Material Usage ({materialUsage.length})</h6>
          {materialUsage.length > 0 && (
            <small className="text-muted">
              Total Cost: <strong>{formatCost(getTotalCost().toString())}</strong>
            </small>
          )}
        </div>
        <Button variant="primary" size="sm" onClick={handleAddMaterial}>
          <i className="bi bi-plus-circle me-2"></i>
          Add Material
        </Button>
      </div>

      {error && (
        <Alert variant="danger" className="mb-3" dismissible onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Materials Table */}
      {materialUsage.length === 0 ? (
        <div className="text-center py-5">
          <i className="bi bi-box display-1 text-muted"></i>
          <h5 className="mt-3 text-muted">No materials recorded</h5>
          <p className="text-muted">Add material usage to track costs and inventory.</p>
        </div>
      ) : (
        <div className="table-responsive">
          <Table className="mb-0">
            <thead className="table-light">
              <tr>
                <th>Material</th>
                <th>Quantity</th>
                <th>Unit Cost</th>
                <th>Total Cost</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {materialUsage.map((material) => (
                <tr key={material.id}>
                  <td>
                    {material.pricebookItem ? (
                      <div>
                        <div className="fw-semibold">{material.pricebookItem.name}</div>
                        <small className="text-muted">
                          SKU: {material.pricebookItem.sku} | {material.pricebookItem.category}
                        </small>
                      </div>
                    ) : (
                      <div>
                        <div className="text-muted">Custom Material</div>
                        <small>Unit: {material.unitOfMeasure}</small>
                      </div>
                    )}
                  </td>
                  <td>
                    <Badge bg="info">
                      {formatQuantity(material.quantity, material.unitOfMeasure)}
                    </Badge>
                  </td>
                  <td>
                    {material.pricebookItem?.basePrice && (
                      <small className="text-muted">
                        Base: {formatCost(material.pricebookItem.basePrice)}
                      </small>
                    )}
                  </td>
                  <td>
                    <div className="fw-semibold">
                      {formatCost(material.actualCost)}
                    </div>
                  </td>
                  <td>
                    {material.notes ? (
                      <div className="text-truncate" style={{ maxWidth: '200px' }}>
                        {material.notes}
                      </div>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                  <td>
                    <div className="d-flex gap-1">
                      <Button
                        variant="outline-primary"
                        size="sm"
                        onClick={() => handleEditMaterial(material)}
                      >
                        <i className="bi bi-pencil"></i>
                      </Button>
                      <Button
                        variant="outline-danger"
                        size="sm"
                        onClick={() => handleDeleteMaterial(material.id)}
                        disabled={deletingMaterialId === material.id}
                      >
                        {deletingMaterialId === material.id ? (
                          <Spinner animation="border" size="sm" />
                        ) : (
                          <i className="bi bi-trash"></i>
                        )}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {/* Add Material Modal */}
      <MaterialUsageModal
        show={showAddModal}
        onHide={() => setShowAddModal(false)}
        qaEntryId={qaEntryId}
        onSuccess={() => {
          setShowAddModal(false);
          onMaterialsUpdated();
        }}
      />

      {/* Edit Material Modal */}
      {editingMaterial && (
        <MaterialUsageModal
          show={showEditModal}
          onHide={() => {
            setShowEditModal(false);
            setEditingMaterial(null);
          }}
          qaEntryId={qaEntryId}
          materialUsage={editingMaterial}
          onSuccess={() => {
            setShowEditModal(false);
            setEditingMaterial(null);
            onMaterialsUpdated();
          }}
        />
      )}
    </div>
  );
}

// Modal for adding/editing material usage
interface MaterialUsageModalProps {
  show: boolean;
  onHide: () => void;
  qaEntryId: string;
  materialUsage?: QAMaterialUsage;
  onSuccess: () => void;
}

function MaterialUsageModal({ 
  show, 
  onHide, 
  qaEntryId, 
  materialUsage, 
  onSuccess 
}: MaterialUsageModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pricebookItems, setPricebookItems] = useState<PricebookItem[]>([]);
  const [formData, setFormData] = useState<CreateQAMaterialUsageDto>({
    qaEntryId: qaEntryId,
    pricebookItemId: '',
    quantity: 1,
    unitOfMeasure: '',
    notes: '',
    actualCost: undefined
  });

  const isEditing = !!materialUsage;

  useEffect(() => {
    if (show) {
      loadPricebookItems();
      
      if (isEditing && materialUsage) {
        setFormData({
          qaEntryId: qaEntryId,
          pricebookItemId: materialUsage.pricebookItemId || '',
          quantity: materialUsage.quantity,
          unitOfMeasure: materialUsage.unitOfMeasure,
          notes: materialUsage.notes || '',
          actualCost: materialUsage.actualCost || undefined
        });
      } else {
        resetForm();
      }
    }
  }, [show, isEditing, materialUsage]);

  const resetForm = () => {
    setFormData({
      qaEntryId: qaEntryId,
      pricebookItemId: '',
      quantity: 1,
      unitOfMeasure: '',
      notes: '',
      actualCost: undefined
    });
    setError(null);
  };

  const loadPricebookItems = async () => {
    try {
      const response = await fetch('/api/proxy/pricebook?isActive=true&limit=1000');
      if (!response.ok) return;
      
      const data = await response.json();
      setPricebookItems(data.items || []);
    } catch (err) {
      console.error('Error loading pricebook items:', err);
    }
  };

  const handlePricebookItemChange = (itemId: string) => {
    const item = pricebookItems.find(i => i.id === itemId);
    setFormData(prev => ({
      ...prev,
      pricebookItemId: itemId,
      unitOfMeasure: item?.unit || prev.unitOfMeasure,
      actualCost: item?.basePrice || prev.actualCost
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.unitOfMeasure) {
      setError('Unit of measure is required');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const url = isEditing 
        ? `/api/proxy/qa/materials/${materialUsage!.id}`
        : `/api/proxy/qa/entries/${qaEntryId}/materials`;

      const method = isEditing ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || `${isEditing ? 'Update' : 'Add'} failed`);
      }

      onSuccess();
    } catch (err) {
      console.error(`${isEditing ? 'Update' : 'Add'} error:`, err);
      setError(err instanceof Error ? err.message : `${isEditing ? 'Update' : 'Add'} failed`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton>
        <Modal.Title>
          {isEditing ? 'Edit Material Usage' : 'Add Material Usage'}
        </Modal.Title>
      </Modal.Header>

      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          {error && (
            <Alert variant="danger" className="mb-3">
              {error}
            </Alert>
          )}

          <Form.Group className="mb-3">
            <Form.Label>Pricebook Item (Optional)</Form.Label>
            <Form.Select
              value={formData.pricebookItemId}
              onChange={(e) => handlePricebookItemChange(e.target.value)}
            >
              <option value="">Select a pricebook item...</option>
              {pricebookItems.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name} - {item.sku} ({item.unit})
                </option>
              ))}
            </Form.Select>
            <Form.Text className="text-muted">
              Select from pricebook or leave empty for custom material
            </Form.Text>
          </Form.Group>

          <div className="row">
            <div className="col-md-6">
              <Form.Group className="mb-3">
                <Form.Label>Quantity *</Form.Label>
                <Form.Control
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={formData.quantity}
                  onChange={(e) => setFormData(prev => ({
                    ...prev,
                    quantity: parseFloat(e.target.value) || 0
                  }))}
                  required
                />
              </Form.Group>
            </div>
            <div className="col-md-6">
              <Form.Group className="mb-3">
                <Form.Label>Unit of Measure *</Form.Label>
                <Form.Control
                  type="text"
                  value={formData.unitOfMeasure}
                  onChange={(e) => setFormData(prev => ({
                    ...prev,
                    unitOfMeasure: e.target.value
                  }))}
                  placeholder="e.g., m², pieces, kg"
                  required
                />
              </Form.Group>
            </div>
          </div>

          <Form.Group className="mb-3">
            <Form.Label>Actual Cost (DKK)</Form.Label>
            <Form.Control
              type="number"
              step="0.01"
              min="0"
              value={formData.actualCost || ''}
              onChange={(e) => setFormData(prev => ({
                ...prev,
                actualCost: e.target.value || undefined
              }))}
              placeholder="Enter actual cost incurred"
            />
          </Form.Group>

          <Form.Group className="mb-3">
            <Form.Label>Notes</Form.Label>
            <Form.Control
              as="textarea"
              rows={3}
              value={formData.notes}
              onChange={(e) => setFormData(prev => ({
                ...prev,
                notes: e.target.value
              }))}
              placeholder="Additional notes about this material usage..."
            />
          </Form.Group>
        </Modal.Body>

        <Modal.Footer>
          <Button variant="secondary" onClick={onHide} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={loading}>
            {loading ? (
              <>
                <Spinner animation="border" size="sm" className="me-2" />
                {isEditing ? 'Updating...' : 'Adding...'}
              </>
            ) : (
              isEditing ? 'Update Material' : 'Add Material'
            )}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}