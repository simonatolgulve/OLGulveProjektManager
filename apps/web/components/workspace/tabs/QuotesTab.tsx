'use client';

import { Card, Table, Button, Badge, Alert } from 'react-bootstrap';
import { useState } from 'react';

interface QuotesTabProps {
  caseData: any;
  onUpdate: () => void;
}

interface Quote {
  id: string;
  number: string;
  date: string;
  amount: number;
  status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired';
  validUntil: string;
}

export function QuotesTab({ caseData, onUpdate }: QuotesTabProps) {
  const [quotes, setQuotes] = useState<Quote[]>([
    {
      id: '1',
      number: 'T-2024-001',
      date: '2024-01-15',
      amount: 45000,
      status: 'sent',
      validUntil: '2024-02-15'
    }
  ]);

  const getStatusBadge = (status: Quote['status']) => {
    const config = {
      draft: { label: 'Kladde', variant: 'secondary' },
      sent: { label: 'Sendt', variant: 'info' },
      accepted: { label: 'Accepteret', variant: 'success' },
      rejected: { label: 'Afvist', variant: 'danger' },
      expired: { label: 'Udløbet', variant: 'warning' }
    };

    const { label, variant } = config[status];
    return <Badge bg={variant}>{label}</Badge>;
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0
    }).format(value);
  };

  return (
    <div>
      {/* Actions Bar */}
      <Card className="mb-4">
        <Card.Body>
          <div className="d-flex justify-content-between align-items-center">
            <div>
              <h5 className="mb-1">Tilbud</h5>
              <p className="text-muted mb-0">
                Administrer tilbud for denne sag
              </p>
            </div>
            <Button variant="primary">
              ➕ Nyt tilbud
            </Button>
          </div>
        </Card.Body>
      </Card>

      {/* Quotes List */}
      {quotes.length > 0 ? (
        <Card>
          <Card.Body>
            <Table responsive hover>
              <thead>
                <tr>
                  <th>Tilbudsnr.</th>
                  <th>Dato</th>
                  <th>Beløb</th>
                  <th>Status</th>
                  <th>Gyldig til</th>
                  <th>Handlinger</th>
                </tr>
              </thead>
              <tbody>
                {quotes.map(quote => (
                  <tr key={quote.id}>
                    <td>
                      <strong>{quote.number}</strong>
                    </td>
                    <td>{new Date(quote.date).toLocaleDateString('da-DK')}</td>
                    <td>{formatCurrency(quote.amount)}</td>
                    <td>{getStatusBadge(quote.status)}</td>
                    <td>{new Date(quote.validUntil).toLocaleDateString('da-DK')}</td>
                    <td>
                      <div className="d-flex gap-1">
                        <Button variant="outline-primary" size="sm">
                          👁️ Vis
                        </Button>
                        <Button variant="outline-primary" size="sm">
                          📥 Download PDF
                        </Button>
                        {quote.status === 'draft' && (
                          <Button variant="outline-success" size="sm">
                            ✉️ Send
                          </Button>
                        )}
                        {quote.status === 'sent' && (
                          <Button variant="outline-warning" size="sm">
                            🔄 Følg op
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card.Body>
        </Card>
      ) : (
        <Alert variant="info" className="text-center">
          <h5>Ingen tilbud endnu</h5>
          <p>Opret dit første tilbud for denne sag</p>
          <Button variant="primary">
            ➕ Opret tilbud
          </Button>
        </Alert>
      )}

      {/* Quote Templates */}
      <Card className="mt-4">
        <Card.Header>
          <h5 className="mb-0">Tilbudsskabeloner</h5>
        </Card.Header>
        <Card.Body>
          <div className="d-flex gap-2 flex-wrap">
            <Button variant="outline-secondary" size="sm">
              Standard gulvlægning
            </Button>
            <Button variant="outline-secondary" size="sm">
              Erhverv komplet
            </Button>
            <Button variant="outline-secondary" size="sm">
              Renovering pakke
            </Button>
          </div>
        </Card.Body>
      </Card>
    </div>
  );
}