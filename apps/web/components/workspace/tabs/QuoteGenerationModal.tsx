'use client';

import { useState } from 'react';
import { Modal, Button, Form, Alert, Spinner } from 'react-bootstrap';

interface QuoteGenerationModalProps {
  show: boolean;
  onHide: () => void;
  projectId: string;
  totalAmount: number;
}

interface QuoteFormData {
  clientName: string;
  clientAddress: string;
  clientCity: string;
  clientPostalCode: string;
  notes: string;
  validityDays: number;
}

export function QuoteGenerationModal({ show, onHide, projectId, totalAmount }: QuoteGenerationModalProps) {
  const [formData, setFormData] = useState<QuoteFormData>({
    clientName: '',
    clientAddress: '',
    clientCity: '',
    clientPostalCode: '',
    notes: '',
    validityDays: 30
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleInputChange = (field: keyof QuoteFormData, value: string | number) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
    setError(null);
    setSuccess(null);
  };

  const validateForm = (): boolean => {
    if (!formData.clientName.trim()) {
      setError('Kundens navn er påkrævet');
      return false;
    }
    if (!formData.clientAddress.trim()) {
      setError('Kundens adresse er påkrævet');
      return false;
    }
    if (formData.validityDays < 1 || formData.validityDays > 365) {
      setError('Gyldighedsperiode skal være mellem 1 og 365 dage');
      return false;
    }
    return true;
  };

  const handleGenerateQuote = async () => {
    if (!validateForm()) return;

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch(`/api/proxy/quotes/project/${projectId}/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.details || 'Failed to generate quote');
      }

      const data = await response.json();
      setSuccess(`Tilbud genereret succesfuldt! Quote nummer: ${data.quote?.quoteNumber}`);

      // Auto-download the PDF
      if (data.downloadUrl) {
        const downloadResponse = await fetch(data.downloadUrl);
        if (downloadResponse.ok) {
          const blob = await downloadResponse.blob();
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${data.quote?.quoteNumber || 'tilbud'}.pdf`;
          document.body.appendChild(a);
          a.click();
          window.URL.revokeObjectURL(url);
          document.body.removeChild(a);
        }
      }

      // Close modal after successful generation
      setTimeout(() => {
        onHide();
        resetForm();
      }, 2000);

    } catch (err) {
      console.error('Error generating quote:', err);
      setError(err instanceof Error ? err.message : 'Ukendt fejl opstod');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({
      clientName: '',
      clientAddress: '',
      clientCity: '',
      clientPostalCode: '',
      notes: '',
      validityDays: 30
    });
    setError(null);
    setSuccess(null);
  };

  const handleClose = () => {
    resetForm();
    onHide();
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0
    }).format(value);
  };

  return (
    <Modal show={show} onHide={handleClose} size="lg">
      <Modal.Header closeButton>
        <Modal.Title>Generer Tilbud PDF</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {/* Quote Summary */}
        <div className="alert alert-info mb-4">
          <h6 className="mb-2">Tilbuds Oversigt</h6>
          <div className="d-flex justify-content-between">
            <span>Total beløb:</span>
            <strong>{formatCurrency(totalAmount)}</strong>
          </div>
        </div>

        {error && (
          <Alert variant="danger" className="mb-3">
            {error}
          </Alert>
        )}

        {success && (
          <Alert variant="success" className="mb-3">
            {success}
          </Alert>
        )}

        {/* Quote Form */}
        <Form>
          <div className="row g-3 mb-3">
            <div className="col-md-6">
              <Form.Group>
                <Form.Label>Kundens navn <span className="text-danger">*</span></Form.Label>
                <Form.Control
                  type="text"
                  value={formData.clientName}
                  onChange={(e) => handleInputChange('clientName', e.target.value)}
                  placeholder="Indtast kundens fulde navn"
                  disabled={loading}
                />
              </Form.Group>
            </div>
            <div className="col-md-6">
              <Form.Group>
                <Form.Label>Gyldighedsperiode (dage)</Form.Label>
                <Form.Control
                  type="number"
                  min="1"
                  max="365"
                  value={formData.validityDays}
                  onChange={(e) => handleInputChange('validityDays', parseInt(e.target.value) || 30)}
                  disabled={loading}
                />
              </Form.Group>
            </div>
          </div>

          <Form.Group className="mb-3">
            <Form.Label>Kundens adresse <span className="text-danger">*</span></Form.Label>
            <Form.Control
              type="text"
              value={formData.clientAddress}
              onChange={(e) => handleInputChange('clientAddress', e.target.value)}
              placeholder="Indtast kundens adresse"
              disabled={loading}
            />
          </Form.Group>

          <div className="row g-3 mb-3">
            <div className="col-md-8">
              <Form.Group>
                <Form.Label>By</Form.Label>
                <Form.Control
                  type="text"
                  value={formData.clientCity}
                  onChange={(e) => handleInputChange('clientCity', e.target.value)}
                  placeholder="Indtast by"
                  disabled={loading}
                />
              </Form.Group>
            </div>
            <div className="col-md-4">
              <Form.Group>
                <Form.Label>Postnummer</Form.Label>
                <Form.Control
                  type="text"
                  value={formData.clientPostalCode}
                  onChange={(e) => handleInputChange('clientPostalCode', e.target.value)}
                  placeholder="0000"
                  disabled={loading}
                />
              </Form.Group>
            </div>
          </div>

          <Form.Group className="mb-3">
            <Form.Label>Bemærkninger</Form.Label>
            <Form.Control
              as="textarea"
              rows={3}
              value={formData.notes}
              onChange={(e) => handleInputChange('notes', e.target.value)}
              placeholder="Tilføj eventuelle bemærkninger til tilbuddet..."
              disabled={loading}
            />
          </Form.Group>
        </Form>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={handleClose} disabled={loading}>
          Annuller
        </Button>
        <Button
          variant="primary"
          onClick={handleGenerateQuote}
          disabled={loading}
        >
          {loading ? (
            <>
              <Spinner as="span" animation="border" size="sm" className="me-2" />
              Genererer...
            </>
          ) : (
            <>
              📄 Generer Tilbud PDF
            </>
          )}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}