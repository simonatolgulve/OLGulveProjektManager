'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '../ui/dialog';
import { 
  Workflow,
  Mail,
  MessageSquare,
  Plus,
  Edit,
  Play,
  Pause,
  BarChart3,
  Clock,
  Users,
  Settings,
  X,
  ArrowRight,
  CheckCircle,
  AlertCircle
} from 'lucide-react';

interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  htmlContent: string;
  isActive: boolean;
  language: string;
  priority: string;
}

interface WorkflowStep {
  id: string;
  stepOrder: number;
  name: string;
  delayMinutes: number;
  templateId: string;
  template?: EmailTemplate;
  channel: string;
  priority: string;
  conditions?: any;
  isActive: boolean;
}

interface CommunicationWorkflow {
  id: string;
  name: string;
  description?: string;
  trigger: string;
  isActive: boolean;
  triggerConditions?: any;
  steps: WorkflowStep[];
  _count: {
    executions: number;
  };
}

interface WorkflowFormData {
  name: string;
  description: string;
  trigger: string;
  triggerConditions?: any;
  steps: Omit<WorkflowStep, 'id' | 'template'>[];
}

const CommunicationWorkflowManager: React.FC = () => {
  const [workflows, setWorkflows] = useState<CommunicationWorkflow[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('workflows');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<CommunicationWorkflow | null>(null);

  // Form state
  const [workflowForm, setWorkflowForm] = useState<WorkflowFormData>({
    name: '',
    description: '',
    trigger: '',
    steps: []
  });

  useEffect(() => {
    fetchWorkflows();
    fetchTemplates();
  }, []);

  const fetchWorkflows = async () => {
    try {
      const response = await fetch('/api/customer-communications/workflows');
      if (!response.ok) throw new Error('Failed to fetch workflows');
      const data = await response.json();
      setWorkflows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error fetching workflows');
    }
  };

  const fetchTemplates = async () => {
    try {
      const response = await fetch('/api/customer-communications/templates');
      if (!response.ok) throw new Error('Failed to fetch templates');
      const data = await response.json();
      setTemplates(data);
    } catch (err) {
      console.error('Error fetching templates:', err);
    }
  };

  const triggerOptions = [
    { value: 'LEAD_CREATED', label: 'Lead Created' },
    { value: 'LEAD_QUALIFIED', label: 'Lead Qualified' },
    { value: 'PROJECT_STARTED', label: 'Project Started' },
    { value: 'PROJECT_MILESTONE', label: 'Project Milestone' },
    { value: 'PROJECT_COMPLETED', label: 'Project Completed' },
    { value: 'INVOICE_SENT', label: 'Invoice Sent' },
    { value: 'PAYMENT_RECEIVED', label: 'Payment Received' },
    { value: 'PAYMENT_OVERDUE', label: 'Payment Overdue' },
    { value: 'CUSTOM_EVENT', label: 'Custom Event' },
    { value: 'SCHEDULED', label: 'Scheduled' }
  ];

  const channelOptions = [
    { value: 'EMAIL', label: 'Email' },
    { value: 'SMS', label: 'SMS' },
    { value: 'PUSH', label: 'Push Notification' },
    { value: 'IN_APP', label: 'In-App Message' }
  ];

  const priorityOptions = [
    { value: 'LOW', label: 'Low' },
    { value: 'NORMAL', label: 'Normal' },
    { value: 'HIGH', label: 'High' },
    { value: 'URGENT', label: 'Urgent' }
  ];

  const handleCreateWorkflow = async () => {
    try {
      const response = await fetch('/api/customer-communications/workflows', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(workflowForm)
      });

      if (!response.ok) throw new Error('Failed to create workflow');

      await fetchWorkflows();
      setIsCreateDialogOpen(false);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creating workflow');
    }
  };

  const handleToggleWorkflow = async (workflowId: string, isActive: boolean) => {
    try {
      const response = await fetch(`/api/customer-communications/workflows/${workflowId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ isActive: !isActive })
      });

      if (!response.ok) throw new Error('Failed to update workflow');

      await fetchWorkflows();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error updating workflow');
    }
  };

  const handleTriggerWorkflow = async (workflowId: string) => {
    try {
      const response = await fetch('/api/customer-communications/trigger-workflow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          workflowId,
          triggerData: { manual: true, triggeredBy: 'admin' }
        })
      });

      if (!response.ok) throw new Error('Failed to trigger workflow');

      // Show success message
      alert('Workflow triggered successfully');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error triggering workflow');
    }
  };

  const addWorkflowStep = () => {
    const newStep: Omit<WorkflowStep, 'id' | 'template'> = {
      stepOrder: workflowForm.steps.length + 1,
      name: `Step ${workflowForm.steps.length + 1}`,
      delayMinutes: 0,
      templateId: '',
      channel: 'EMAIL',
      priority: 'NORMAL',
      isActive: true
    };

    setWorkflowForm({
      ...workflowForm,
      steps: [...workflowForm.steps, newStep]
    });
  };

  const removeWorkflowStep = (index: number) => {
    const newSteps = workflowForm.steps.filter((_, i) => i !== index);
    setWorkflowForm({
      ...workflowForm,
      steps: newSteps.map((step, i) => ({ ...step, stepOrder: i + 1 }))
    });
  };

  const updateWorkflowStep = (index: number, field: string, value: any) => {
    const newSteps = [...workflowForm.steps];
    newSteps[index] = { ...newSteps[index], [field]: value };
    setWorkflowForm({ ...workflowForm, steps: newSteps });
  };

  const resetForm = () => {
    setWorkflowForm({
      name: '',
      description: '',
      trigger: '',
      steps: []
    });
    setEditingWorkflow(null);
  };

  const getTriggerLabel = (trigger: string) => {
    const option = triggerOptions.find(opt => opt.value === trigger);
    return option ? option.label : trigger;
  };

  const getChannelColor = (channel: string) => {
    switch (channel) {
      case 'EMAIL':
        return 'bg-blue-100 text-blue-800';
      case 'SMS':
        return 'bg-green-100 text-green-800';
      case 'PUSH':
        return 'bg-purple-100 text-purple-800';
      case 'IN_APP':
        return 'bg-orange-100 text-orange-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/3 mb-6"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white p-6 rounded-lg shadow h-48"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Communication Workflows</h1>
          <p className="text-gray-600 mt-1">Automate customer communications based on triggers</p>
        </div>
        
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Create Workflow
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create Communication Workflow</DialogTitle>
            </DialogHeader>
            
            <div className="space-y-6">
              {/* Basic Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="name">Workflow Name</Label>
                  <Input
                    id="name"
                    value={workflowForm.name}
                    onChange={(e) => setWorkflowForm({ ...workflowForm, name: e.target.value })}
                    placeholder="e.g., Welcome Series"
                  />
                </div>
                <div>
                  <Label htmlFor="trigger">Trigger</Label>
                  <Select value={workflowForm.trigger} onValueChange={(value) => setWorkflowForm({ ...workflowForm, trigger: value })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select trigger" />
                    </SelectTrigger>
                    <SelectContent>
                      {triggerOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={workflowForm.description}
                  onChange={(e) => setWorkflowForm({ ...workflowForm, description: e.target.value })}
                  placeholder="Describe what this workflow does..."
                  rows={3}
                />
              </div>

              {/* Workflow Steps */}
              <div>
                <div className="flex items-center justify-between mb-4">
                  <Label>Workflow Steps</Label>
                  <Button type="button" variant="outline" onClick={addWorkflowStep}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add Step
                  </Button>
                </div>

                {workflowForm.steps.length === 0 ? (
                  <div className="text-center py-8 border-2 border-dashed border-gray-300 rounded-lg">
                    <Workflow className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                    <p className="text-gray-500">No steps added yet. Click "Add Step" to get started.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {workflowForm.steps.map((step, index) => (
                      <div key={index} className="border rounded-lg p-4 bg-gray-50">
                        <div className="flex items-center justify-between mb-4">
                          <h3 className="font-medium">Step {index + 1}</h3>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeWorkflowStep(index)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                          <div>
                            <Label>Step Name</Label>
                            <Input
                              value={step.name}
                              onChange={(e) => updateWorkflowStep(index, 'name', e.target.value)}
                              placeholder="Step name"
                            />
                          </div>
                          <div>
                            <Label>Delay (minutes)</Label>
                            <Input
                              type="number"
                              value={step.delayMinutes}
                              onChange={(e) => updateWorkflowStep(index, 'delayMinutes', parseInt(e.target.value) || 0)}
                              placeholder="0"
                            />
                          </div>
                          <div>
                            <Label>Channel</Label>
                            <Select value={step.channel} onValueChange={(value) => updateWorkflowStep(index, 'channel', value)}>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {channelOptions.map((option) => (
                                  <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label>Template</Label>
                            <Select value={step.templateId} onValueChange={(value) => updateWorkflowStep(index, 'templateId', value)}>
                              <SelectTrigger>
                                <SelectValue placeholder="Select template" />
                              </SelectTrigger>
                              <SelectContent>
                                {templates
                                  .filter(t => t.isActive)
                                  .map((template) => (
                                    <SelectItem key={template.id} value={template.id}>
                                      {template.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleCreateWorkflow} disabled={!workflowForm.name || !workflowForm.trigger}>
                  Create Workflow
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Error message */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Workflows Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {workflows.map((workflow) => (
          <Card key={workflow.id} className="hover:shadow-lg transition-shadow">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <CardTitle className="text-lg">{workflow.name}</CardTitle>
                  {workflow.description && (
                    <p className="text-gray-600 text-sm mt-1">{workflow.description}</p>
                  )}
                </div>
                <div className="flex items-center space-x-2">
                  <Badge variant={workflow.isActive ? 'default' : 'secondary'}>
                    {workflow.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Trigger */}
                <div className="flex items-center text-sm">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                    <span className="font-medium">Trigger:</span>
                    <span className="text-gray-600">{getTriggerLabel(workflow.trigger)}</span>
                  </div>
                </div>

                {/* Steps overview */}
                <div>
                  <p className="text-sm font-medium mb-2">Steps ({workflow.steps.length}):</p>
                  <div className="space-y-2">
                    {workflow.steps.slice(0, 3).map((step, index) => (
                      <div key={step.id} className="flex items-center justify-between text-sm">
                        <div className="flex items-center space-x-2">
                          <span className="w-4 h-4 bg-gray-200 text-xs flex items-center justify-center rounded">
                            {index + 1}
                          </span>
                          <span className="truncate">{step.name}</span>
                        </div>
                        <Badge className={`text-xs ${getChannelColor(step.channel)}`}>
                          {step.channel}
                        </Badge>
                      </div>
                    ))}
                    {workflow.steps.length > 3 && (
                      <p className="text-xs text-gray-500">+{workflow.steps.length - 3} more steps</p>
                    )}
                  </div>
                </div>

                {/* Stats */}
                <div className="flex items-center justify-between text-sm text-gray-600 pt-3 border-t">
                  <div className="flex items-center space-x-1">
                    <BarChart3 className="h-4 w-4" />
                    <span>{workflow._count.executions} executions</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex space-x-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleWorkflow(workflow.id, workflow.isActive)}
                  >
                    {workflow.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    {workflow.isActive ? 'Pause' : 'Activate'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleTriggerWorkflow(workflow.id)}
                    disabled={!workflow.isActive}
                  >
                    <Play className="h-4 w-4" />
                    Test
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingWorkflow(workflow)}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {workflows.length === 0 && (
        <Card>
          <CardContent className="text-center py-12">
            <Workflow className="h-16 w-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">No Workflows Yet</h3>
            <p className="text-gray-600 mb-6">
              Create your first communication workflow to automate customer interactions.
            </p>
            <Button onClick={() => setIsCreateDialogOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Create First Workflow
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default CommunicationWorkflowManager;