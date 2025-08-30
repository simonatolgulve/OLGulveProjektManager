'use client';

import { Modal } from 'react-bootstrap';
import { LeadForm } from './LeadForm';
// Type definition - should come from @olgulve/shared/types but there's a build issue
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

interface LeadModalProps {
  show: boolean;
  mode: 'create' | 'edit';
  leadData?: Lead;
  onSuccess: (lead: Lead) => void;
  onClose: () => void;
}

export function LeadModal({ show, mode, leadData, onSuccess, onClose }: LeadModalProps) {
  const handleSuccess = (lead: Lead) => {
    onSuccess(lead);
    onClose();
  };

  const modalTitle = mode === 'create' ? 'Create New Lead' : 'Edit Lead';

  return (
    <Modal 
      show={show} 
      onHide={onClose}
      backdrop="static"
      keyboard={true}
      centered
      size="lg"
    >
      <Modal.Header closeButton>
        <Modal.Title>{modalTitle}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <LeadForm
          mode={mode}
          initialData={leadData}
          onSuccess={handleSuccess}
          onCancel={onClose}
        />
      </Modal.Body>
    </Modal>
  );
}