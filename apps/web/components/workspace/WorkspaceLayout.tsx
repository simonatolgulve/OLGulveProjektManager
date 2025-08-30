'use client';

import { useState, useEffect } from 'react';
import { Container, Nav, Tab, Breadcrumb, Spinner, Alert, Badge } from 'react-bootstrap';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WorkspaceHeader } from './WorkspaceHeader';
import { LeadDetailsTab } from './tabs/LeadDetailsTab';
import { FloorPlansTab } from './tabs/FloorPlansTab';
import { EstimationTab } from './tabs/EstimationTab';
import { QuotesTab } from './tabs/QuotesTab';
import { InboxTab } from './InboxTab';

interface WorkspaceLayoutProps {
  caseId: string;
}

interface CaseData {
  id: string;
  type: 'lead' | 'project';
  title: string;
  status: string;
  customer: {
    name: string;
    company?: string;
    email?: string;
    phone?: string;
  };
  leadData?: any;
  projectData?: any;
}

interface WorkspaceTab {
  key: string;
  label: string;
  icon: string;
  count?: number;
}

export function WorkspaceLayout({ caseId }: WorkspaceLayoutProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('details');
  const [caseData, setCaseData] = useState<CaseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inboxCount, setInboxCount] = useState(0);

  useEffect(() => {
    fetchCaseData();
    fetchInboxCount();
  }, [caseId]);

  const fetchInboxCount = async () => {
    try {
      // Extract project ID from case ID
      const projectId = caseId.startsWith('project-') ? caseId.replace('project-', '') : null;
      if (!projectId) return;

      const params = new URLSearchParams({
        projectId,
        status: 'PENDING,IN_REVIEW,NEEDS_CLARIFICATION'
      });

      const response = await fetch(`/api/proxy/review-items/stats?${params}`);
      if (response.ok) {
        const stats = await response.json();
        setInboxCount(stats.pending + stats.inReview);
      }
    } catch (error) {
      console.error('Error fetching inbox count:', error);
    }
  };

  const fetchCaseData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Determine if this is a lead or project based on ID prefix
      const [type, actualId] = caseId.split('-');
      
      if (type === 'lead') {
        const response = await fetch(`/api/proxy/leads?id=${actualId}`);
        const data = await response.json();
        
        if (data.leads && data.leads.length > 0) {
          const lead = data.leads[0];
          setCaseData({
            id: caseId,
            type: 'lead',
            title: `${lead.firstName} ${lead.lastName}${lead.company ? ` - ${lead.company}` : ''}`,
            status: lead.status,
            customer: {
              name: `${lead.firstName} ${lead.lastName}`,
              company: lead.company,
              email: lead.email,
              phone: lead.phone
            },
            leadData: lead
          });
        }
      } else if (type === 'project') {
        const response = await fetch(`/api/proxy/projects/${actualId}`);
        const project = await response.json();
        
        setCaseData({
          id: caseId,
          type: 'project',
          title: project.name,
          status: project.status,
          customer: {
            name: project.clientName || 'Unknown',
            company: project.clientCompany,
            email: project.clientEmail,
            phone: project.clientPhone
          },
          projectData: project
        });
      }
    } catch (err) {
      console.error('Error fetching case data:', err);
      setError('Kunne ikke indlæse sag data');
    } finally {
      setLoading(false);
    }
  };

  // Determine which tabs to show based on case type and status
  const getAvailableTabs = (): WorkspaceTab[] => {
    if (!caseData) return [];

    const tabs: WorkspaceTab[] = [];

    // Sales Case workflow (leads in sales phase)
    if (caseData.type === 'lead') {
      // Lead Details tab is always available for leads
      tabs.push({ key: 'details', label: 'Lead Detaljer', icon: '📋' });
      
      // Only add estimation and quote tabs for qualified leads in sales phase
      if (['QUALIFIED', 'PROPOSAL', 'NEGOTIATION'].includes(caseData.status)) {
        tabs.push(
          { key: 'floorplans', label: 'Plantegninger', icon: '📐' },
          { key: 'estimation', label: 'Estimering', icon: '💰' },
          { key: 'quotes', label: 'Tilbud', icon: '📄' }
        );
      }
      
      // Note: No inbox or other project management tools for sales cases
    } 
    // Active Project workflow (converted from lead to project)
    else if (caseData.type === 'project') {
      tabs.push(
        { key: 'details', label: 'Projekt Detaljer', icon: '📋' },
        { key: 'documents', label: 'Dokumenter', icon: '📁' },
        { key: 'qa', label: 'Kvalitetssikring', icon: '✅' },
        { key: 'economy', label: 'Økonomi/Stade', icon: '💰' },
        { key: 'inbox', label: 'Gennemgang', icon: '📥', count: inboxCount }
      );
      
      // Note: Floor plans and estimation are NOT available in project phase
      // as these should have been completed during the sales phase
    }

    return tabs;
  };

  if (loading) {
    return (
      <Container fluid className="py-4">
        <div className="text-center py-5">
          <Spinner animation="border" />
          <div className="mt-2">Indlæser workspace...</div>
        </div>
      </Container>
    );
  }

  if (error || !caseData) {
    return (
      <Container fluid className="py-4">
        <Alert variant="danger">
          {error || 'Sag ikke fundet'}
        </Alert>
      </Container>
    );
  }

  const availableTabs = getAvailableTabs();

  return (
    <Container fluid className="workspace-container py-4">
      {/* Breadcrumb Navigation */}
      <Breadcrumb className="mb-4">
        <Breadcrumb.Item as={Link} href="/dashboard">
          Dashboard
        </Breadcrumb.Item>
        <Breadcrumb.Item as={Link} href="/dashboard/cases">
          Sager
        </Breadcrumb.Item>
        <Breadcrumb.Item active>{caseData.title}</Breadcrumb.Item>
      </Breadcrumb>

      {/* Workspace Header */}
      <WorkspaceHeader caseData={caseData} onRefresh={fetchCaseData} />

      {/* Tab Navigation */}
      <Tab.Container activeKey={activeTab} onSelect={(k) => setActiveTab(k || 'details')}>
        <Nav variant="tabs" className="mb-4">
          {availableTabs.map(tab => (
            <Nav.Item key={tab.key}>
              <Nav.Link eventKey={tab.key}>
                <span className="me-2">{tab.icon}</span>
                {tab.label}
                {tab.key === 'floorplans' && caseData.projectData?.documents?.length > 0 && (
                  <Badge bg="primary" className="ms-2">
                    {caseData.projectData.documents.length}
                  </Badge>
                )}
                {tab.key === 'inbox' && tab.count && tab.count > 0 && (
                  <Badge bg={tab.count > 0 ? 'danger' : 'secondary'} className="ms-2">
                    {tab.count}
                  </Badge>
                )}
              </Nav.Link>
            </Nav.Item>
          ))}
        </Nav>

        <Tab.Content>
          <Tab.Pane eventKey="details">
            <LeadDetailsTab caseData={caseData} onUpdate={fetchCaseData} />
          </Tab.Pane>
          
          {availableTabs.some(t => t.key === 'floorplans') && (
            <Tab.Pane eventKey="floorplans">
              <FloorPlansTab caseData={caseData} onUpdate={fetchCaseData} />
            </Tab.Pane>
          )}
          
          {availableTabs.some(t => t.key === 'estimation') && (
            <Tab.Pane eventKey="estimation">
              <EstimationTab caseData={caseData} onUpdate={fetchCaseData} />
            </Tab.Pane>
          )}
          
          {availableTabs.some(t => t.key === 'quotes') && (
            <Tab.Pane eventKey="quotes">
              <QuotesTab caseData={caseData} onUpdate={fetchCaseData} />
            </Tab.Pane>
          )}
          
          {availableTabs.some(t => t.key === 'documents') && (
            <Tab.Pane eventKey="documents">
              <div className="p-4">
                <h4>📁 Projekt Dokumenter</h4>
                <p>Her vises alle projektdokumenter, tegninger og specifikationer.</p>
                <Alert variant="info">
                  Plantegninger og estimater fra salgsfasen er arkiveret og kan ikke redigeres.
                </Alert>
              </div>
            </Tab.Pane>
          )}
          
          {availableTabs.some(t => t.key === 'qa') && (
            <Tab.Pane eventKey="qa">
              <div className="p-4">
                <h4>✅ Kvalitetssikring</h4>
                <p>Kvalitetskontrol og godkendelsesprocesser for projektet.</p>
                <ul>
                  <li>Checklister</li>
                  <li>Inspektioner</li>
                  <li>Godkendelser</li>
                  <li>Afvigelser</li>
                </ul>
              </div>
            </Tab.Pane>
          )}
          
          {availableTabs.some(t => t.key === 'economy') && (
            <Tab.Pane eventKey="economy">
              <div className="p-4">
                <h4>💰 Økonomi/Stade</h4>
                <p>Projektøkonomi og fremskridtsrapportering.</p>
                <ul>
                  <li>Budget vs. forbrug</li>
                  <li>Fremskridt/stade</li>
                  <li>Faktureringsstatus</li>
                  <li>Ændringsordrer</li>
                </ul>
              </div>
            </Tab.Pane>
          )}
          
          {availableTabs.some(t => t.key === 'inbox') && (
            <Tab.Pane eventKey="inbox">
              <InboxTab caseId={caseId} />
            </Tab.Pane>
          )}
        </Tab.Content>
      </Tab.Container>
    </Container>
  );
}