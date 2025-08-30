'use client';

import { useState } from 'react';
import { Form, Button, Alert, Spinner, Row, Col } from 'react-bootstrap';

// Type definitions
type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL' | 'NEGOTIATION' | 'CLOSED_WON' | 'CLOSED_LOST';

interface Lead {
  id: string;
  leadNumber?: string;
  status: LeadStatus;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  squareMeters?: number;
  roomCount?: number;
  floorCount?: number;
  hasElevator?: boolean;
  hasCarpetFloors?: boolean;
  estimatedProjectValue?: number;
  notes?: string;
  assignedToId?: string;
  createdAt: string;
  updatedAt: string;
}

interface LeadFormProps {
  mode: 'create' | 'edit';
  initialData?: Lead;
  onSuccess: (lead: Lead) => void;
  onCancel: () => void;
  showStatusField?: boolean;
  showAssignmentField?: boolean;
}

export function LeadForm({ 
  mode, 
  initialData, 
  onSuccess, 
  onCancel, 
  showStatusField = true,
  showAssignmentField = true 
}: LeadFormProps) {
  const [formData, setFormData] = useState({
    name: initialData?.name || '',
    email: initialData?.email || '',
    phone: initialData?.phone || '',
    address: initialData?.address || '',
    postalCode: initialData?.postalCode || '',
    city: initialData?.city || '',
    squareMeters: initialData?.squareMeters || 0,
    roomCount: initialData?.roomCount || 0,
    floorCount: initialData?.floorCount || 0,
    hasElevator: initialData?.hasElevator || false,
    hasCarpetFloors: initialData?.hasCarpetFloors || false,
    estimatedProjectValue: initialData?.estimatedProjectValue || 0,
    status: initialData?.status || 'NEW' as LeadStatus,
    notes: initialData?.notes || '',
  });
  
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleInputChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.name.trim()) {
      newErrors.name = 'Name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.email)) {
        newErrors.email = 'Please enter a valid email address';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateForm()) return;

    setIsSubmitting(true);
    
    try {
      const url = mode === 'create' 
        ? '/api/proxy/leads' 
        : `/api/proxy/leads/${initialData?.id}`;
      
      const method = mode === 'create' ? 'POST' : 'PUT';
      
      // Split name into firstName and lastName for API
      const [firstName = '', lastName = ''] = formData.name.split(' ', 2);
      const apiData = {
        ...formData,
        firstName: firstName.trim(),
        lastName: lastName.trim() || firstName.trim(), // Use firstName as lastName if only one name provided
        company: formData.address, // Map address to company field
      };
      delete (apiData as any).name; // Remove the combined name field
      
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to save lead');
      }

      const lead = await response.json();
      onSuccess(lead);
    } catch (error) {
      setErrors({ 
        general: error instanceof Error ? error.message : 'Failed to save lead' 
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form onSubmit={handleSubmit}>
      {errors.general && (
        <Alert variant="danger" dismissible onClose={() => setErrors({})}>
          {errors.general}
        </Alert>
      )}

      <Row>
        <Col md={6}>
          <Form.Group className="mb-3">
            <Form.Label>Name *</Form.Label>
            <Form.Control
              type="text"
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              isInvalid={!!errors.name}
              required
            />
            <Form.Control.Feedback type="invalid">
              {errors.name}
            </Form.Control.Feedback>
          </Form.Group>
        </Col>
        
        <Col md={6}>
          <Form.Group className="mb-3">
            <Form.Label>Email *</Form.Label>
            <Form.Control
              type="email"
              value={formData.email}
              onChange={(e) => handleInputChange('email', e.target.value)}
              isInvalid={!!errors.email}
              required
            />
            <Form.Control.Feedback type="invalid">
              {errors.email}
            </Form.Control.Feedback>
          </Form.Group>
        </Col>
      </Row>

      <Row>
        <Col md={6}>
          <Form.Group className="mb-3">
            <Form.Label>Phone</Form.Label>
            <Form.Control
              type="tel"
              value={formData.phone}
              onChange={(e) => handleInputChange('phone', e.target.value)}
            />
          </Form.Group>
        </Col>
        
        {showStatusField && (
          <Col md={6}>
            <Form.Group className="mb-3">
              <Form.Label>Status</Form.Label>
              <Form.Select
                value={formData.status}
                onChange={(e) => handleInputChange('status', e.target.value)}
              >
                <option value="NEW">New</option>
                <option value="CONTACTED">Contacted</option>
                <option value="QUALIFIED">Qualified</option>
                <option value="PROPOSAL">Proposal</option>
                <option value="NEGOTIATION">Negotiation</option>
                <option value="CLOSED_WON">Closed Won</option>
                <option value="CLOSED_LOST">Closed Lost</option>
              </Form.Select>
            </Form.Group>
          </Col>
        )}
      </Row>

      <Row>
        <Col md={12}>
          <Form.Group className="mb-3">
            <Form.Label>Address</Form.Label>
            <Form.Control
              type="text"
              value={formData.address}
              onChange={(e) => handleInputChange('address', e.target.value)}
            />
          </Form.Group>
        </Col>
      </Row>

      <Row>
        <Col md={4}>
          <Form.Group className="mb-3">
            <Form.Label>Postal Code</Form.Label>
            <Form.Control
              type="text"
              value={formData.postalCode}
              onChange={(e) => handleInputChange('postalCode', e.target.value)}
            />
          </Form.Group>
        </Col>
        
        <Col md={8}>
          <Form.Group className="mb-3">
            <Form.Label>City</Form.Label>
            <Form.Control
              type="text"
              value={formData.city}
              onChange={(e) => handleInputChange('city', e.target.value)}
            />
          </Form.Group>
        </Col>
      </Row>

      <Row>
        <Col md={4}>
          <Form.Group className="mb-3">
            <Form.Label>Square Meters</Form.Label>
            <Form.Control
              type="number"
              value={formData.squareMeters}
              onChange={(e) => handleInputChange('squareMeters', Number(e.target.value))}
            />
          </Form.Group>
        </Col>
        
        <Col md={4}>
          <Form.Group className="mb-3">
            <Form.Label>Room Count</Form.Label>
            <Form.Control
              type="number"
              value={formData.roomCount}
              onChange={(e) => handleInputChange('roomCount', Number(e.target.value))}
            />
          </Form.Group>
        </Col>
        
        <Col md={4}>
          <Form.Group className="mb-3">
            <Form.Label>Floor Count</Form.Label>
            <Form.Control
              type="number"
              value={formData.floorCount}
              onChange={(e) => handleInputChange('floorCount', Number(e.target.value))}
            />
          </Form.Group>
        </Col>
      </Row>

      <Row>
        <Col md={6}>
          <Form.Group className="mb-3">
            <Form.Check
              type="checkbox"
              label="Has Elevator"
              checked={formData.hasElevator}
              onChange={(e) => handleInputChange('hasElevator', e.target.checked)}
            />
          </Form.Group>
        </Col>
        
        <Col md={6}>
          <Form.Group className="mb-3">
            <Form.Check
              type="checkbox"
              label="Has Carpet Floors"
              checked={formData.hasCarpetFloors}
              onChange={(e) => handleInputChange('hasCarpetFloors', e.target.checked)}
            />
          </Form.Group>
        </Col>
      </Row>

      <Form.Group className="mb-3">
        <Form.Label>Estimated Project Value</Form.Label>
        <Form.Control
          type="number"
          value={formData.estimatedProjectValue}
          onChange={(e) => handleInputChange('estimatedProjectValue', Number(e.target.value))}
        />
      </Form.Group>

      <Form.Group className="mb-3">
        <Form.Label>Notes</Form.Label>
        <Form.Control
          as="textarea"
          rows={3}
          value={formData.notes}
          onChange={(e) => handleInputChange('notes', e.target.value)}
        />
      </Form.Group>

      <div className="d-flex justify-content-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Spinner animation="border" size="sm" className="me-2" />
              Saving...
            </>
          ) : (
            mode === 'create' ? 'Create Lead' : 'Update Lead'
          )}
        </Button>
      </div>
    </Form>
  );
}