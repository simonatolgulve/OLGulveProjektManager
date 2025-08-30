'use client';

import { useState, useEffect } from 'react';
import { Row, Col, Card, Form, Button, Alert, Badge, Accordion, ListGroup } from 'react-bootstrap';

interface ProjectSettingsTabProps {
  projectId: string;
  projectHeader: any;
  projectMetrics: any;
  onUpdate: () => void;
}

interface ProjectSettings {
  name: string;
  description: string;
  status: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  startDate: string;
  endDate: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  address: string;
  city: string;
  postalCode: string;
  projectType: string;
  autoProcessing: boolean;
  notificationSettings: {
    emailUpdates: boolean;
    processingComplete: boolean;
    milestoneReminders: boolean;
    errorAlerts: boolean;
  };
  permissions: {
    allowGuestAccess: boolean;
    requireApproval: boolean;
    exportRestricted: boolean;
  };
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'editor' | 'viewer';
  addedAt: string;
  lastAccess?: string;
}

const PROJECT_STATUSES = [
  { value: 'PLANNING', label: 'Planlægning' },
  { value: 'IN_PROGRESS', label: 'I gang' },
  { value: 'REVIEW', label: 'Gennemgang' },
  { value: 'ON_HOLD', label: 'På pause' },
  { value: 'COMPLETED', label: 'Afsluttet' },
  { value: 'CANCELLED', label: 'Annulleret' }
];

const PRIORITY_LEVELS = [
  { value: 'low', label: 'Lav', variant: 'secondary' },
  { value: 'medium', label: 'Medium', variant: 'info' },
  { value: 'high', label: 'Høj', variant: 'warning' },
  { value: 'critical', label: 'Kritisk', variant: 'danger' }
];

const PROJECT_TYPES = [
  'Residential - Single Family',
  'Residential - Multi Family',
  'Commercial - Office',
  'Commercial - Retail',
  'Commercial - Restaurant',
  'Industrial - Warehouse',
  'Other'
];

export function ProjectSettingsTab({
  projectId,
  projectHeader,
  projectMetrics,
  onUpdate
}: ProjectSettingsTabProps) {
  const [settings, setSettings] = useState<ProjectSettings>({
    name: '',
    description: '',
    status: 'PLANNING',
    priority: 'medium',
    startDate: '',
    endDate: '',
    clientName: '',
    clientCompany: '',
    clientEmail: '',
    clientPhone: '',
    address: '',
    city: '',
    postalCode: '',
    projectType: '',
    autoProcessing: true,
    notificationSettings: {
      emailUpdates: true,
      processingComplete: true,
      milestoneReminders: true,
      errorAlerts: true
    },
    permissions: {
      allowGuestAccess: false,
      requireApproval: false,
      exportRestricted: false
    }
  });

  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Load project settings
  useEffect(() => {
    loadProjectSettings();
    loadTeamMembers();
  }, [projectId]);

  const loadProjectSettings = async () => {
    setIsLoading(true);
    try {
      // Initialize with current project data
      setSettings(prev => ({
        ...prev,
        name: projectHeader.name || '',
        status: projectHeader.status || 'PLANNING',
        clientName: projectHeader.clientName || '',
        clientCompany: projectHeader.clientCompany || '',
        startDate: projectHeader.startDate ? new Date(projectHeader.startDate).toISOString().split('T')[0] : '',
        endDate: projectHeader.endDate ? new Date(projectHeader.endDate).toISOString().split('T')[0] : ''
      }));

      // In real app, fetch additional settings from API
      // const response = await fetch(`/api/proxy/projects/${projectId}/settings`);
      // const settingsData = await response.json();
      // setSettings(settingsData);
    } catch (error) {
      console.error('Failed to load settings:', error);
      setMessage({ type: 'danger', text: 'Kunne ikke indlæse projekt indstillinger' });
    } finally {
      setIsLoading(false);
    }
  };

  const loadTeamMembers = async () => {
    try {
      // Simulate team members - in real app would fetch from API
      const mockTeam: TeamMember[] = [
        {
          id: '1',
          name: 'Current User',
          email: 'user@example.com',
          role: 'owner',
          addedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
          lastAccess: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString()
        }
      ];
      setTeamMembers(mockTeam);
    } catch (error) {
      console.error('Failed to load team members:', error);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setMessage(null);
    
    try {
      // In real app, save to API
      // const response = await fetch(`/api/proxy/projects/${projectId}/settings`, {
      //   method: 'PUT',
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify(settings)
      // });
      
      // if (!response.ok) throw new Error('Failed to save settings');
      
      // Simulate success
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      setMessage({ type: 'success', text: 'Indstillinger gemt successfully!' });
      onUpdate();
    } catch (error) {
      console.error('Failed to save settings:', error);
      setMessage({ type: 'danger', text: 'Kunne ikke gemme indstillinger' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!showDeleteConfirm) {
      setShowDeleteConfirm(true);
      return;
    }

    try {
      // In real app, delete project
      // await fetch(`/api/proxy/projects/${projectId}`, { method: 'DELETE' });
      console.log('Delete project:', projectId);
      // Redirect to projects list after deletion
      window.location.href = '/dashboard/projects';
    } catch (error) {
      console.error('Failed to delete project:', error);
      setMessage({ type: 'danger', text: 'Kunne ikke slette projekt' });
    }
  };

  const getRoleBadge = (role: string) => {
    const variants = {
      owner: 'success',
      editor: 'primary',
      viewer: 'secondary'
    };
    return variants[role as keyof typeof variants] || 'secondary';
  };

  return (
    <div className="project-settings-tab p-4">
      {message && (
        <Alert 
          variant={message.type} 
          dismissible 
          onClose={() => setMessage(null)}
          className="mb-4"
        >
          {message.text}
        </Alert>
      )}

      <Accordion defaultActiveKey={['0', '1']} alwaysOpen>
        {/* Basic Information */}
        <Accordion.Item eventKey="0">
          <Accordion.Header>📋 Basic Information</Accordion.Header>
          <Accordion.Body>
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Project Name *</Form.Label>
                  <Form.Control
                    type="text"
                    value={settings.name}
                    onChange={(e) => setSettings(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Enter project name"
                  />
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>Status</Form.Label>
                  <Form.Select
                    value={settings.status}
                    onChange={(e) => setSettings(prev => ({ ...prev, status: e.target.value }))}
                  >
                    {PROJECT_STATUSES.map(status => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>Priority</Form.Label>
                  <Form.Select
                    value={settings.priority}
                    onChange={(e) => setSettings(prev => ({ ...prev, priority: e.target.value as any }))}
                  >
                    {PRIORITY_LEVELS.map(priority => (
                      <option key={priority.value} value={priority.value}>
                        {priority.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>Project Type</Form.Label>
                  <Form.Select
                    value={settings.projectType}
                    onChange={(e) => setSettings(prev => ({ ...prev, projectType: e.target.value }))}
                  >
                    <option value="">Select project type</option>
                    {PROJECT_TYPES.map(type => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>

              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Description</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={3}
                    value={settings.description}
                    onChange={(e) => setSettings(prev => ({ ...prev, description: e.target.value }))}
                    placeholder="Project description..."
                  />
                </Form.Group>

                <Row>
                  <Col sm={6}>
                    <Form.Group className="mb-3">
                      <Form.Label>Start Date</Form.Label>
                      <Form.Control
                        type="date"
                        value={settings.startDate}
                        onChange={(e) => setSettings(prev => ({ ...prev, startDate: e.target.value }))}
                      />
                    </Form.Group>
                  </Col>
                  <Col sm={6}>
                    <Form.Group className="mb-3">
                      <Form.Label>End Date</Form.Label>
                      <Form.Control
                        type="date"
                        value={settings.endDate}
                        onChange={(e) => setSettings(prev => ({ ...prev, endDate: e.target.value }))}
                      />
                    </Form.Group>
                  </Col>
                </Row>
              </Col>
            </Row>
          </Accordion.Body>
        </Accordion.Item>

        {/* Client Information */}
        <Accordion.Item eventKey="1">
          <Accordion.Header>👤 Client Information</Accordion.Header>
          <Accordion.Body>
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Client Name *</Form.Label>
                  <Form.Control
                    type="text"
                    value={settings.clientName}
                    onChange={(e) => setSettings(prev => ({ ...prev, clientName: e.target.value }))}
                    placeholder="Client full name"
                  />
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>Company</Form.Label>
                  <Form.Control
                    type="text"
                    value={settings.clientCompany}
                    onChange={(e) => setSettings(prev => ({ ...prev, clientCompany: e.target.value }))}
                    placeholder="Company name (optional)"
                  />
                </Form.Group>
              </Col>

              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Email</Form.Label>
                  <Form.Control
                    type="email"
                    value={settings.clientEmail}
                    onChange={(e) => setSettings(prev => ({ ...prev, clientEmail: e.target.value }))}
                    placeholder="client@example.com"
                  />
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>Phone</Form.Label>
                  <Form.Control
                    type="tel"
                    value={settings.clientPhone}
                    onChange={(e) => setSettings(prev => ({ ...prev, clientPhone: e.target.value }))}
                    placeholder="+45 12 34 56 78"
                  />
                </Form.Group>
              </Col>
            </Row>

            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>Address</Form.Label>
                  <Form.Control
                    type="text"
                    value={settings.address}
                    onChange={(e) => setSettings(prev => ({ ...prev, address: e.target.value }))}
                    placeholder="Street address"
                  />
                </Form.Group>
              </Col>
              <Col md={3}>
                <Form.Group className="mb-3">
                  <Form.Label>City</Form.Label>
                  <Form.Control
                    type="text"
                    value={settings.city}
                    onChange={(e) => setSettings(prev => ({ ...prev, city: e.target.value }))}
                    placeholder="City"
                  />
                </Form.Group>
              </Col>
              <Col md={3}>
                <Form.Group className="mb-3">
                  <Form.Label>Postal Code</Form.Label>
                  <Form.Control
                    type="text"
                    value={settings.postalCode}
                    onChange={(e) => setSettings(prev => ({ ...prev, postalCode: e.target.value }))}
                    placeholder="1234"
                  />
                </Form.Group>
              </Col>
            </Row>
          </Accordion.Body>
        </Accordion.Item>

        {/* Processing Settings */}
        <Accordion.Item eventKey="2">
          <Accordion.Header>⚙️ Processing Settings</Accordion.Header>
          <Accordion.Body>
            <Form.Group className="mb-3">
              <Form.Check
                type="switch"
                id="auto-processing"
                label="Auto-process uploaded documents"
                checked={settings.autoProcessing}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  autoProcessing: e.target.checked 
                }))}
              />
              <Form.Text className="text-muted">
                Automatically start AI processing when new documents are uploaded
              </Form.Text>
            </Form.Group>
          </Accordion.Body>
        </Accordion.Item>

        {/* Notifications */}
        <Accordion.Item eventKey="3">
          <Accordion.Header>🔔 Notification Settings</Accordion.Header>
          <Accordion.Body>
            <Form.Group className="mb-3">
              <Form.Check
                type="switch"
                id="email-updates"
                label="Email updates"
                checked={settings.notificationSettings.emailUpdates}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  notificationSettings: {
                    ...prev.notificationSettings,
                    emailUpdates: e.target.checked
                  }
                }))}
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Check
                type="switch"
                id="processing-complete"
                label="Processing complete notifications"
                checked={settings.notificationSettings.processingComplete}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  notificationSettings: {
                    ...prev.notificationSettings,
                    processingComplete: e.target.checked
                  }
                }))}
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Check
                type="switch"
                id="milestone-reminders"
                label="Milestone reminders"
                checked={settings.notificationSettings.milestoneReminders}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  notificationSettings: {
                    ...prev.notificationSettings,
                    milestoneReminders: e.target.checked
                  }
                }))}
              />
            </Form.Group>

            <Form.Group className="mb-0">
              <Form.Check
                type="switch"
                id="error-alerts"
                label="Error alerts"
                checked={settings.notificationSettings.errorAlerts}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  notificationSettings: {
                    ...prev.notificationSettings,
                    errorAlerts: e.target.checked
                  }
                }))}
              />
            </Form.Group>
          </Accordion.Body>
        </Accordion.Item>

        {/* Team Access */}
        <Accordion.Item eventKey="4">
          <Accordion.Header>👥 Team Access</Accordion.Header>
          <Accordion.Body>
            <div className="mb-3">
              <Button variant="primary" size="sm" className="mb-3">
                ➕ Invite Team Member
              </Button>
              
              <ListGroup>
                {teamMembers.map((member) => (
                  <ListGroup.Item key={member.id} className="d-flex justify-content-between align-items-center">
                    <div>
                      <div className="fw-medium">{member.name}</div>
                      <small className="text-muted">{member.email}</small>
                      {member.lastAccess && (
                        <div>
                          <small className="text-muted">
                            Last access: {new Date(member.lastAccess).toLocaleDateString('da-DK')}
                          </small>
                        </div>
                      )}
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <Badge bg={getRoleBadge(member.role)}>
                        {member.role}
                      </Badge>
                      {member.role !== 'owner' && (
                        <Button variant="outline-danger" size="sm">
                          Remove
                        </Button>
                      )}
                    </div>
                  </ListGroup.Item>
                ))}
              </ListGroup>
            </div>

            <hr />

            <h6 className="mb-3">Access Permissions</h6>
            
            <Form.Group className="mb-3">
              <Form.Check
                type="switch"
                id="guest-access"
                label="Allow guest access via link"
                checked={settings.permissions.allowGuestAccess}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  permissions: {
                    ...prev.permissions,
                    allowGuestAccess: e.target.checked
                  }
                }))}
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Check
                type="switch"
                id="require-approval"
                label="Require approval for changes"
                checked={settings.permissions.requireApproval}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  permissions: {
                    ...prev.permissions,
                    requireApproval: e.target.checked
                  }
                }))}
              />
            </Form.Group>

            <Form.Group className="mb-0">
              <Form.Check
                type="switch"
                id="export-restricted"
                label="Restrict data export"
                checked={settings.permissions.exportRestricted}
                onChange={(e) => setSettings(prev => ({ 
                  ...prev, 
                  permissions: {
                    ...prev.permissions,
                    exportRestricted: e.target.checked
                  }
                }))}
              />
            </Form.Group>
          </Accordion.Body>
        </Accordion.Item>

        {/* Danger Zone */}
        <Accordion.Item eventKey="5">
          <Accordion.Header className="text-danger">⚠️ Danger Zone</Accordion.Header>
          <Accordion.Body>
            <Alert variant="warning">
              <Alert.Heading>⚠️ Dangerous Actions</Alert.Heading>
              <p className="mb-0">
                These actions are permanent and cannot be undone. Please proceed with caution.
              </p>
            </Alert>

            <div className="d-grid gap-2">
              <Button 
                variant={showDeleteConfirm ? "danger" : "outline-danger"}
                onClick={handleDeleteProject}
                className="d-flex align-items-center justify-content-center gap-2"
              >
                🗑️ {showDeleteConfirm ? "Confirm Delete Project" : "Delete Project"}
              </Button>
              
              {showDeleteConfirm && (
                <div className="text-center">
                  <small className="text-muted">
                    This will permanently delete the project and all associated data.
                    <br />
                    Click again to confirm.
                  </small>
                  <div className="mt-2">
                    <Button 
                      variant="secondary" 
                      size="sm"
                      onClick={() => setShowDeleteConfirm(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Accordion.Body>
        </Accordion.Item>
      </Accordion>

      {/* Save Button */}
      <div className="d-flex justify-content-end gap-2 mt-4 pt-4 border-top">
        <Button variant="secondary" onClick={() => window.location.reload()}>
          Reset Changes
        </Button>
        <Button 
          variant="primary" 
          onClick={handleSave}
          disabled={isSaving}
          className="d-flex align-items-center gap-2"
        >
          {isSaving && <span className="spinner-border spinner-border-sm" />}
          💾 Save Settings
        </Button>
      </div>
    </div>
  );
}