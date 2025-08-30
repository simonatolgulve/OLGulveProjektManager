'use client';

import { Card, Button, Alert } from 'react-bootstrap';
import Link from 'next/link';

interface EmptyStateProps {
  icon: string;
  title: string;
  description: string;
  actionText?: string;
  actionHref?: string;
  onAction?: () => void;
  variant?: 'info' | 'warning' | 'secondary';
}

function EmptyState({ 
  icon, 
  title, 
  description, 
  actionText, 
  actionHref, 
  onAction,
  variant = 'info' 
}: EmptyStateProps) {
  return (
    <div className="text-center py-5">
      <div className="mb-4" style={{ fontSize: '4rem' }}>
        {icon}
      </div>
      <h4 className="mb-3">{title}</h4>
      <p className="text-muted mb-4" style={{ maxWidth: '400px', margin: '0 auto' }}>
        {description}
      </p>
      {(actionText && (actionHref || onAction)) && (
        <div className="d-flex gap-2 justify-content-center">
          {actionHref ? (
            <Link href={actionHref} passHref>
              <Button variant={variant === 'info' ? 'primary' : variant}>
                {actionText}
              </Button>
            </Link>
          ) : (
            <Button 
              variant={variant === 'info' ? 'primary' : variant} 
              onClick={onAction}
            >
              {actionText}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function EmptyProjectsCard() {
  return (
    <Card className="border-0 shadow-sm h-100">
      <Card.Body>
        <EmptyState
          icon="🏗️"
          title="Ingen aktive projekter"
          description="Du har ingen aktive projekter endnu. Opret dit første projekt for at komme i gang med at administrere dine gulvlægningsprojekter."
          actionText="Opret nyt projekt"
          actionHref="/dashboard/cases/new"
          variant="info"
        />
      </Card.Body>
    </Card>
  );
}

export function EmptyLeadsCard() {
  return (
    <Card className="border-0 shadow-sm h-100">
      <Card.Body>
        <EmptyState
          icon="👥"
          title="Ingen nye leads"
          description="Der er ingen nye leads at behandle lige nu. Leads vil automatisk blive importeret fra dine salgskanaler, eller du kan oprette dem manuelt."
          actionText="Tilføj lead manuelt"
          actionHref="/dashboard/sales-leads"
          variant="info"
        />
      </Card.Body>
    </Card>
  );
}

export function EmptyFinancialsCard() {
  return (
    <Card className="border-0 shadow-sm h-100">
      <Card.Body>
        <EmptyState
          icon="💰"
          title="Ingen omsætningsdata"
          description="Når du har gennemført dine første projekter og lukket salg, vil din omsætning blive vist her. Dette giver dig et overblik over din økonomiske præstation."
          actionText="Se finansiel oversigt"
          actionHref="/dashboard/financial-overview"
          variant="secondary"
        />
      </Card.Body>
    </Card>
  );
}

export function EmptyDocumentsCard() {
  return (
    <Card className="border-0 shadow-sm h-100">
      <Card.Body>
        <EmptyState
          icon="📄"
          title="Ingen dokumenter uploadet"
          description="Upload dine første plantegninger for at begynde at bruge AI-assisteret analyse og automatisk estimering. Systemet understøtter PDF, JPG og PNG filer."
          actionText="Upload plantegning"
          actionHref="/dashboard/documents/upload"
          variant="info"
        />
      </Card.Body>
    </Card>
  );
}

export function EmptyActivitiesCard() {
  return (
    <Card className="border-0 shadow-sm h-100">
      <Card.Header className="bg-white border-bottom">
        <h5 className="mb-0">Seneste Aktivitet</h5>
      </Card.Header>
      <Card.Body>
        <EmptyState
          icon="📋"
          title="Ingen aktivitet endnu"
          description="Når du begynder at oprette projekter, leads og dokumenter, vil al aktivitet blive vist her så du kan holde styr på hvad der sker i systemet."
          variant="secondary"
        />
      </Card.Body>
    </Card>
  );
}

export function EmptyInboxCard() {
  return (
    <Card className="border-0 shadow-sm h-100">
      <Card.Body>
        <Alert variant="success" className="mb-3">
          <Alert.Heading className="h6">✅ Alt er opdateret!</Alert.Heading>
          <p className="mb-0 small">
            Der er ingen elementer der kræver din opmærksomhed lige nu.
          </p>
        </Alert>
        <EmptyState
          icon="📥"
          title="Inbox er tom"
          description="Når AI-systemet behandler dine dokumenter og finder elementer med lav konfidensrate, vil de blive vist her til gennemgang."
          actionText="Gå til inbox"
          actionHref="/dashboard/inbox"
          variant="info"
        />
      </Card.Body>
    </Card>
  );
}

// Loading skeleton components
export function LoadingSkeleton({ height = '120px' }: { height?: string }) {
  return (
    <Card className="border-0 shadow-sm h-100">
      <Card.Body>
        <div className="d-flex align-items-center justify-content-center" style={{ height }}>
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Indlæser...</span>
          </div>
        </div>
      </Card.Body>
    </Card>
  );
}

export function StatCardSkeleton() {
  return (
    <Card className="border-0 shadow-sm">
      <Card.Body>
        <div className="d-flex justify-content-between align-items-center">
          <div className="flex-grow-1">
            <div className="placeholder-glow">
              <span className="placeholder col-6 mb-2"></span>
              <span className="placeholder col-4 h3"></span>
            </div>
          </div>
          <div className="placeholder bg-secondary" style={{ 
            width: '48px', 
            height: '48px', 
            borderRadius: '12px' 
          }}></div>
        </div>
        <div className="mt-3">
          <div className="placeholder w-100" style={{ height: '4px' }}></div>
        </div>
      </Card.Body>
    </Card>
  );
}

// Onboarding card for getting started
export function OnboardingCard() {
  return (
    <Card className="border-primary shadow-sm mb-4">
      <Card.Header className="bg-primary bg-gradient text-white">
        <div className="d-flex align-items-center">
          <span className="me-2" style={{ fontSize: '1.5rem' }}>🚀</span>
          <h5 className="mb-0">Kom godt i gang</h5>
        </div>
      </Card.Header>
      <Card.Body>
        <p className="mb-3">
          Velkommen til OLGulve Manager! Her er nogle forslag til at komme i gang:
        </p>
        <div className="row g-2">
          <div className="col-md-6">
            <div className="d-grid">
              <Link href="/dashboard/cases/new" passHref>
                <Button variant="outline-primary" size="sm">
                  📁 Opret din første sag
                </Button>
              </Link>
            </div>
          </div>
          <div className="col-md-6">
            <div className="d-grid">
              <Link href="/dashboard/documents/upload" passHref>
                <Button variant="outline-primary" size="sm">
                  📄 Upload plantegning
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </Card.Body>
    </Card>
  );
}