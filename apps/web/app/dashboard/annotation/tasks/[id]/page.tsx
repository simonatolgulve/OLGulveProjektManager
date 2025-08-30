'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Container, Row, Col, Card, Button, Badge, Alert, Form, Modal, Table, ProgressBar } from 'react-bootstrap';
import { ArrowLeft, Play, Pause, CheckCircle, Clock, Users, FileText, Save } from 'lucide-react';
import AnnotationCanvas from '../../../../components/annotation/AnnotationCanvas';

interface AnnotationTask {
  id: string;
  name: string;
  description?: string;
  status: string;
  priority: string;
  dueDate?: string;
  requiresConsensus: boolean;
  minAnnotations: number;
  maxAnnotations: number;
  confidenceThreshold?: number;
  metadata?: any;
  project: {
    id: string;
    name: string;
  };
  document: {
    id: string;
    filename: string;
    originalName: string;
    uploadPath: string;
  };
  assignments: Array<{
    id: string;
    status: string;
    annotator: {
      id: string;
      name: string;
      email: string;
    };
    annotations: Array<{
      id: string;
      type: string;
      data: any;
      confidence: number;
      notes?: string;
      createdAt: string;
      annotator: {
        id: string;
        name: string;
      };
      validator?: {
        id: string;
        name: string;
      };
      isValidated: boolean;
    }>;
  }>;
  agreements: Array<{
    id: string;
    annotationType: string;
    agreementLevel: string;
    confidence: number;
    participantCount: number;
    consensusData?: any;
  }>;
}

const AnnotationTaskPage: React.FC = () => {
  const params = useParams();
  const router = useRouter();
  const taskId = params.id as string;

  const [task, setTask] = useState<AnnotationTask | null>(null);
  const [documentUrl, setDocumentUrl] = useState<string>('');
  const [currentAssignment, setCurrentAssignment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [showStartModal, setShowStartModal] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [completionNotes, setCompletionNotes] = useState('');
  const [timeSpent, setTimeSpent] = useState(0);
  const [startTime, setStartTime] = useState<Date | null>(null);

  useEffect(() => {
    loadTask();
  }, [taskId]);

  const loadTask = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/proxy/annotations/tasks/${taskId}`);
      const data = await response.json();

      if (response.ok) {
        setTask(data);
        setDocumentUrl(data.documentUrl || '');
        
        // Find current user's assignment
        const userAssignment = data.assignments.find((a: any) => 
          a.annotator.id === getCurrentUserId() // You'll need to implement this
        );
        setCurrentAssignment(userAssignment);
      } else {
        setError(data.message || 'Failed to load task');
      }
    } catch (error) {
      setError('Error loading annotation task');
      console.error('Error loading task:', error);
    } finally {
      setLoading(false);
    }
  };

  const getCurrentUserId = () => {
    // This would come from your auth context/session
    return 'current-user-id'; // Placeholder
  };

  const handleStartAssignment = async () => {
    if (!currentAssignment) return;

    try {
      const response = await fetch(`/api/proxy/annotations/assignments/${currentAssignment.id}/start`, {
        method: 'POST'
      });

      if (response.ok) {
        setStartTime(new Date());
        setShowStartModal(false);
        loadTask(); // Refresh to get updated status
      } else {
        setError('Failed to start assignment');
      }
    } catch (error) {
      setError('Error starting assignment');
      console.error('Error starting assignment:', error);
    }
  };

  const handleCompleteAssignment = async () => {
    if (!currentAssignment || !startTime) return;

    try {
      const totalTime = Math.floor((new Date().getTime() - startTime.getTime()) / 1000);
      
      const response = await fetch(`/api/proxy/annotations/assignments/${currentAssignment.id}/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          timeSpent: totalTime,
          notes: completionNotes
        })
      });

      if (response.ok) {
        setShowCompleteModal(false);
        loadTask(); // Refresh to get updated status
      } else {
        setError('Failed to complete assignment');
      }
    } catch (error) {
      setError('Error completing assignment');
      console.error('Error completing assignment:', error);
    }
  };

  const handleAnnotationCreate = async (annotation: any) => {
    try {
      const response = await fetch('/api/proxy/annotations/annotations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          taskId,
          assignmentId: currentAssignment?.id,
          ...annotation
        })
      });

      if (response.ok) {
        loadTask(); // Refresh to get updated annotations
      } else {
        setError('Failed to create annotation');
      }
    } catch (error) {
      setError('Error creating annotation');
      console.error('Error creating annotation:', error);
    }
  };

  const handleAnnotationUpdate = async (id: string, annotation: any) => {
    try {
      const response = await fetch(`/api/proxy/annotations/annotations/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(annotation)
      });

      if (response.ok) {
        loadTask(); // Refresh to get updated annotations
      } else {
        setError('Failed to update annotation');
      }
    } catch (error) {
      setError('Error updating annotation');
      console.error('Error updating annotation:', error);
    }
  };

  const handleAnnotationDelete = async (id: string) => {
    try {
      const response = await fetch(`/api/proxy/annotations/annotations/${id}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        loadTask(); // Refresh to get updated annotations
      } else {
        setError('Failed to delete annotation');
      }
    } catch (error) {
      setError('Error deleting annotation');
      console.error('Error deleting annotation:', error);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, string> = {
      'PENDING': 'secondary',
      'IN_PROGRESS': 'warning',
      'REVIEW': 'info',
      'COMPLETED': 'success',
      'CANCELLED': 'danger'
    };
    return <Badge bg={variants[status] || 'secondary'}>{status}</Badge>;
  };

  const getPriorityBadge = (priority: string) => {
    const variants: Record<string, string> = {
      'LOW': 'success',
      'MEDIUM': 'warning',
      'HIGH': 'danger',
      'URGENT': 'danger'
    };
    return <Badge bg={variants[priority] || 'secondary'}>{priority}</Badge>;
  };

  const calculateProgress = () => {
    if (!task) return 0;
    
    const totalAnnotations = task.assignments.reduce((sum, assignment) => 
      sum + assignment.annotations.length, 0
    );
    const validatedAnnotations = task.assignments.reduce((sum, assignment) => 
      sum + assignment.annotations.filter(ann => ann.isValidated).length, 0
    );
    
    return totalAnnotations > 0 ? (validatedAnnotations / totalAnnotations) * 100 : 0;
  };

  const getAllAnnotations = () => {
    if (!task) return [];
    
    return task.assignments.flatMap(assignment => 
      assignment.annotations.map(annotation => ({
        ...annotation,
        assignmentId: assignment.id
      }))
    );
  };

  if (loading) {
    return (
      <Container fluid className="py-4">
        <div className="d-flex justify-content-center">
          <div className="spinner-border" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
      </Container>
    );
  }

  if (!task) {
    return (
      <Container fluid className="py-4">
        <Alert variant="danger">
          Task not found or you don't have permission to access it.
        </Alert>
      </Container>
    );
  }

  const canAnnotate = currentAssignment && currentAssignment.status === 'IN_PROGRESS';
  const canStart = currentAssignment && currentAssignment.status === 'ASSIGNED';
  const isCompleted = currentAssignment && currentAssignment.status === 'COMPLETED';

  return (
    <Container fluid className="py-4">
      {/* Header */}
      <div className="d-flex align-items-center mb-4">
        <Button
          variant="outline-secondary"
          onClick={() => router.push('/dashboard/annotation')}
          className="me-3"
        >
          <ArrowLeft size={20} />
        </Button>
        <div className="flex-grow-1">
          <div className="d-flex align-items-center gap-2 mb-1">
            <h1 className="h3 mb-0">{task.name}</h1>
            {getStatusBadge(task.status)}
            {getPriorityBadge(task.priority)}
          </div>
          <div className="text-muted">
            {task.project.name} • Document: {task.document.originalName}
          </div>
          {task.description && (
            <div className="text-muted small mt-1">{task.description}</div>
          )}
        </div>
        
        {/* Action Buttons */}
        <div className="d-flex gap-2">
          {canStart && (
            <Button
              variant="success"
              onClick={() => setShowStartModal(true)}
              className="d-flex align-items-center gap-2"
            >
              <Play size={16} />
              Start Annotation
            </Button>
          )}
          
          {canAnnotate && (
            <Button
              variant="primary"
              onClick={() => setShowCompleteModal(true)}
              className="d-flex align-items-center gap-2"
            >
              <CheckCircle size={16} />
              Complete Assignment
            </Button>
          )}
          
          {isCompleted && (
            <Badge bg="success" className="px-3 py-2">
              <CheckCircle size={16} className="me-1" />
              Completed
            </Badge>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="danger" className="mb-4">
          {error}
        </Alert>
      )}

      <Row className="g-4">
        {/* Main Canvas */}
        <Col lg={8}>
          {documentUrl ? (
            <AnnotationCanvas
              documentUrl={documentUrl}
              taskId={taskId}
              assignmentId={currentAssignment?.id}
              existingAnnotations={getAllAnnotations()}
              onAnnotationCreate={handleAnnotationCreate}
              onAnnotationUpdate={handleAnnotationUpdate}
              onAnnotationDelete={handleAnnotationDelete}
              readOnly={!canAnnotate}
            />
          ) : (
            <Card className="h-100 d-flex align-items-center justify-content-center">
              <div className="text-center">
                <FileText size={48} className="text-muted mb-3" />
                <h6>Document Loading...</h6>
                <p className="text-muted">Please wait while the document is being loaded.</p>
              </div>
            </Card>
          )}
        </Col>

        {/* Sidebar */}
        <Col lg={4}>
          {/* Task Info */}
          <Card className="mb-4">
            <Card.Header>
              <h6 className="mb-0">Task Information</h6>
            </Card.Header>
            <Card.Body>
              <Row className="g-2">
                <Col sm={6}>
                  <div className="text-muted small">Priority</div>
                  <div>{getPriorityBadge(task.priority)}</div>
                </Col>
                <Col sm={6}>
                  <div className="text-muted small">Status</div>
                  <div>{getStatusBadge(task.status)}</div>
                </Col>
                <Col sm={6}>
                  <div className="text-muted small">Min Annotations</div>
                  <div>{task.minAnnotations}</div>
                </Col>
                <Col sm={6}>
                  <div className="text-muted small">Max Annotations</div>
                  <div>{task.maxAnnotations}</div>
                </Col>
                {task.confidenceThreshold && (
                  <Col sm={6}>
                    <div className="text-muted small">Min Confidence</div>
                    <div>{(task.confidenceThreshold * 100).toFixed(0)}%</div>
                  </Col>
                )}
                {task.dueDate && (
                  <Col sm={6}>
                    <div className="text-muted small">Due Date</div>
                    <div>{new Date(task.dueDate).toLocaleDateString()}</div>
                  </Col>
                )}
              </Row>
              
              {task.requiresConsensus && (
                <Alert variant="info" className="mt-3 mb-0">
                  <small>
                    <strong>Consensus Required:</strong> This task requires agreement 
                    between multiple annotators.
                  </small>
                </Alert>
              )}
            </Card.Body>
          </Card>

          {/* Progress */}
          <Card className="mb-4">
            <Card.Header>
              <h6 className="mb-0">Progress</h6>
            </Card.Header>
            <Card.Body>
              <div className="mb-2">
                <div className="d-flex justify-content-between small text-muted mb-1">
                  <span>Validation Progress</span>
                  <span>{calculateProgress().toFixed(0)}%</span>
                </div>
                <ProgressBar now={calculateProgress()} variant="success" />
              </div>
              
              <Row className="g-2 text-center">
                <Col>
                  <div className="text-muted small">Annotations</div>
                  <div className="fw-medium">{getAllAnnotations().length}</div>
                </Col>
                <Col>
                  <div className="text-muted small">Validated</div>
                  <div className="fw-medium">
                    {getAllAnnotations().filter(ann => ann.isValidated).length}
                  </div>
                </Col>
                <Col>
                  <div className="text-muted small">Agreements</div>
                  <div className="fw-medium">{task.agreements.length}</div>
                </Col>
              </Row>
            </Card.Body>
          </Card>

          {/* Assignments */}
          <Card>
            <Card.Header>
              <h6 className="mb-0">Assignments</h6>
            </Card.Header>
            <Card.Body className="p-0">
              <Table size="sm" className="mb-0">
                <tbody>
                  {task.assignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <td>
                        <div className="fw-medium">{assignment.annotator.name}</div>
                        <div className="text-muted small">{assignment.annotator.email}</div>
                      </td>
                      <td className="text-center">
                        <Badge bg={assignment.status === 'COMPLETED' ? 'success' : 
                                  assignment.status === 'IN_PROGRESS' ? 'warning' : 'secondary'}>
                          {assignment.status}
                        </Badge>
                      </td>
                      <td className="text-center">
                        <Badge bg="light" text="dark">
                          {assignment.annotations.length}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Start Assignment Modal */}
      <Modal show={showStartModal} onHide={() => setShowStartModal(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Start Annotation Task</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>
            You are about to start working on this annotation task. 
            Time tracking will begin once you confirm.
          </p>
          <Alert variant="info">
            <strong>Task Requirements:</strong>
            <ul className="mb-0 mt-2">
              <li>Minimum {task.minAnnotations} annotations required</li>
              <li>Maximum {task.maxAnnotations} annotations allowed</li>
              {task.confidenceThreshold && (
                <li>Minimum confidence: {(task.confidenceThreshold * 100).toFixed(0)}%</li>
              )}
              {task.requiresConsensus && (
                <li>Consensus validation required</li>
              )}
            </ul>
          </Alert>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowStartModal(false)}>
            Cancel
          </Button>
          <Button variant="success" onClick={handleStartAssignment}>
            Start Working
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Complete Assignment Modal */}
      <Modal show={showCompleteModal} onHide={() => setShowCompleteModal(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Complete Assignment</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>
            Mark this assignment as completed. Please add any notes about your annotation work.
          </p>
          
          <Form.Group className="mb-3">
            <Form.Label>Notes (Optional)</Form.Label>
            <Form.Control
              as="textarea"
              rows={4}
              value={completionNotes}
              onChange={(e) => setCompletionNotes(e.target.value)}
              placeholder="Add any notes about the annotations you created, challenges faced, or suggestions for improvement..."
            />
          </Form.Group>
          
          <Alert variant="success">
            <strong>Assignment Summary:</strong>
            <ul className="mb-0 mt-2">
              <li>Annotations created: {currentAssignment?.annotations.length || 0}</li>
              <li>Time spent: {startTime ? 
                Math.floor((new Date().getTime() - startTime.getTime()) / 60000) : 0} minutes</li>
            </ul>
          </Alert>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowCompleteModal(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleCompleteAssignment}>
            Complete Assignment
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
};

export default AnnotationTaskPage;