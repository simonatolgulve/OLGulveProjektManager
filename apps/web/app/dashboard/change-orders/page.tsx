'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Container, Row, Col, Breadcrumb } from 'react-bootstrap';
import { 
  ChangeOrderForm, 
  ChangeOrderList, 
  ChangeOrderDetail
} from '../../../components/change-orders';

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

interface Project {
  id: string;
  name: string;
  status: string;
}

type ViewMode = 'list' | 'create' | 'edit' | 'detail';

function SearchParamsHandler({ 
  setInitialProjectId,
  setViewMode,
  loadChangeOrder
}: {
  setInitialProjectId: (id: string) => void;
  setViewMode: (mode: ViewMode) => void;
  loadChangeOrder: (id: string) => void;
}) {
  const searchParams = useSearchParams();

  useEffect(() => {
    const projectId = searchParams.get('projectId');
    const changeOrderId = searchParams.get('changeOrderId');
    const mode = searchParams.get('mode') as ViewMode;

    if (projectId) {
      setInitialProjectId(projectId);
    }

    if (mode) {
      setViewMode(mode);
    }

    if (changeOrderId && (mode === 'edit' || mode === 'detail')) {
      loadChangeOrder(changeOrderId);
    } else if (mode === 'create') {
      setViewMode('create');
    }
  }, [searchParams, setInitialProjectId, setViewMode, loadChangeOrder]);

  return null;
}

function ChangeOrdersContent() {
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedChangeOrder, setSelectedChangeOrder] = useState<ChangeOrder | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [initialProjectId, setInitialProjectId] = useState<string | undefined>(undefined);

  // Fetch projects for form dropdown
  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const response = await fetch('/api/proxy/projects');
        if (response.ok) {
          const result = await response.json();
          setProjects(result.data?.projects || []);
        }
      } catch (error) {
        console.error('Error fetching projects:', error);
      }
    };

    fetchProjects();
  }, []);

  const loadChangeOrder = async (changeOrderId: string) => {
    try {
      const response = await fetch(`/api/proxy/change-orders/${changeOrderId}`);
      if (response.ok) {
        const result = await response.json();
        setSelectedChangeOrder(result.data);
      }
    } catch (error) {
      console.error('Error loading change order:', error);
    }
  };

  const handleCreate = () => {
    setSelectedChangeOrder(null);
    setViewMode('create');
  };

  const handleEdit = (changeOrder: ChangeOrder) => {
    setSelectedChangeOrder(changeOrder);
    setViewMode('edit');
  };

  const handleView = (changeOrder: ChangeOrder) => {
    setSelectedChangeOrder(changeOrder);
    setViewMode('detail');
  };

  const handleSuccess = (changeOrder: ChangeOrder) => {
    setSelectedChangeOrder(changeOrder);
    setViewMode('detail');
  };

  const handleCancel = () => {
    setSelectedChangeOrder(null);
    setViewMode('list');
  };

  const handleBack = () => {
    setViewMode('list');
  };

  const renderBreadcrumb = () => (
    <Breadcrumb className="mb-4">
      <Breadcrumb.Item href="/dashboard">Dashboard</Breadcrumb.Item>
      <Breadcrumb.Item active={viewMode === 'list'}>
        Aftalesedler
      </Breadcrumb.Item>
      {viewMode === 'create' && (
        <Breadcrumb.Item active>Ny aftaleseddel</Breadcrumb.Item>
      )}
      {viewMode === 'edit' && selectedChangeOrder && (
        <Breadcrumb.Item active>
          Rediger {selectedChangeOrder.changeOrderNumber}
        </Breadcrumb.Item>
      )}
      {viewMode === 'detail' && selectedChangeOrder && (
        <Breadcrumb.Item active>
          {selectedChangeOrder.changeOrderNumber}
        </Breadcrumb.Item>
      )}
    </Breadcrumb>
  );

  const renderContent = () => {
    switch (viewMode) {
      case 'list':
        return (
          <ChangeOrderList
            onEdit={handleEdit}
            onView={handleView}
            onCreate={handleCreate}
            showCreateButton={true}
          />
        );

      case 'create':
        return (
          <ChangeOrderForm
            mode="create"
            projectId={initialProjectId}
            projects={projects}
            onSuccess={handleSuccess}
            onCancel={handleCancel}
          />
        );

      case 'edit':
        return selectedChangeOrder ? (
          <ChangeOrderForm
            mode="edit"
            initialData={selectedChangeOrder}
            projects={projects}
            onSuccess={handleSuccess}
            onCancel={handleCancel}
          />
        ) : null;

      case 'detail':
        return selectedChangeOrder ? (
          <ChangeOrderDetail
            changeOrderId={selectedChangeOrder.id}
            onEdit={handleEdit}
            onBack={handleBack}
          />
        ) : null;

      default:
        return null;
    }
  };

  return (
    <Container fluid className="py-4">
      <Suspense fallback={<div>Loading...</div>}>
        <SearchParamsHandler 
          setInitialProjectId={setInitialProjectId}
          setViewMode={setViewMode}
          loadChangeOrder={loadChangeOrder}
        />
      </Suspense>
      <Row>
        <Col>
          {renderBreadcrumb()}
          {renderContent()}
        </Col>
      </Row>
    </Container>
  );
}

export default function ChangeOrdersPage() {
  return <ChangeOrdersContent />;
}