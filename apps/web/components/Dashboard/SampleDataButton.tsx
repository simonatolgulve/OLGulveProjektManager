'use client';

import { useState } from 'react';
import { Button, Alert, Spinner } from 'react-bootstrap';

interface SampleDataButtonProps {
  onSuccess?: () => void;
  variant?: string;
  size?: 'sm' | 'lg';
  className?: string;
}

export function SampleDataButton({ 
  onSuccess, 
  variant = 'outline-secondary',
  size,
  className 
}: SampleDataButtonProps) {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generateSampleData = async () => {
    setLoading(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch('/api/dashboard/generate-samples', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Server error: ${response.status}`);
      }

      const result = await response.json();
      
      setSuccess(true);
      
      // Call onSuccess callback if provided
      if (onSuccess) {
        onSuccess();
      }

      // Clear success message after 3 seconds
      setTimeout(() => {
        setSuccess(false);
      }, 3000);

    } catch (err) {
      console.error('Error generating sample data:', err);
      setError(err instanceof Error ? err.message : 'Failed to generate sample data');
      
      // Clear error message after 5 seconds
      setTimeout(() => {
        setError(null);
      }, 5000);
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <Alert variant="success" className="mb-0">
        <div className="d-flex align-items-center">
          <span className="me-2">✅</span>
          <strong>Sample data genereret!</strong>
          <small className="ms-2 text-success">Opdaterer dashboard...</small>
        </div>
      </Alert>
    );
  }

  if (error) {
    return (
      <Alert variant="danger" className="mb-0">
        <div className="d-flex align-items-center justify-content-between">
          <div>
            <span className="me-2">⚠️</span>
            <strong>Fejl:</strong> {error}
          </div>
          <Button 
            variant="outline-danger" 
            size="sm"
            onClick={generateSampleData}
            disabled={loading}
          >
            Prøv igen
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      onClick={generateSampleData}
      disabled={loading}
    >
      {loading && <Spinner animation="border" size="sm" className="me-2" />}
      {loading ? 'Genererer...' : '🎲 Generer demo data'}
    </Button>
  );
}

// Compact version for use in cards
export function CompactSampleDataButton({ onSuccess }: { onSuccess?: () => void }) {
  return (
    <SampleDataButton 
      onSuccess={onSuccess}
      variant="outline-primary"
      size="sm"
      className="w-100"
    />
  );
}

// Full featured version with explanation
export function DetailedSampleDataButton({ onSuccess }: { onSuccess?: () => void }) {
  return (
    <div className="text-center py-3">
      <div className="mb-3">
        <h6>Vil du prøve systemet?</h6>
        <p className="text-muted small mb-0">
          Generer sample data med eksempel projekter, leads og dokumenter
        </p>
      </div>
      <SampleDataButton 
        onSuccess={onSuccess}
        variant="primary"
        className="px-4"
      />
    </div>
  );
}