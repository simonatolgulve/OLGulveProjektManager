# OpusPlan 7-9: Operations & Diagnostics Implementation
## Epics 7-9: Operational Excellence, Platform Governance, and Advanced Diagnostics

## Executive Summary
This document covers advanced operational features for production stability and diagnostics:
- **Epic 7**: Operational Excellence (Week 9)
- **Epic 8**: Platform Governance & CI (Week 10)
- **Epic 9**: Advanced Diagnostics & Simulation (Week 11)

These epics focus on production readiness, system reliability, and advanced debugging capabilities.

---

## Epic 7: Operational Excellence

### Story 7.1: Implement Disaster-Recovery Drill Mode
**Priority**: HIGH
**Estimated Time**: 1 day

#### Implementation:
```typescript
// File: apps/api/src/services/disaster-recovery.ts
import { exec } from 'child_process';
import { promisify } from 'util';
import { prisma } from '../lib/prisma';

const execAsync = promisify(exec);

export class DisasterRecoveryService {
  private drillDbUrl = process.env.DR_DRILL_DATABASE_URL;
  
  async runDrill(): Promise<DrillResult> {
    const drillId = `drill-${Date.now()}`;
    const startTime = Date.now();
    
    try {
      // 1. Create drill database
      await this.createDrillDatabase(drillId);
      
      // 2. Get latest backup
      const backupPath = await this.getLatestBackup();
      
      // 3. Restore backup to drill database
      await this.restoreBackup(backupPath, drillId);
      
      // 4. Verify restoration
      const verification = await this.verifyRestoration(drillId);
      
      // 5. Clean up
      await this.cleanupDrillDatabase(drillId);
      
      const endTime = Date.now();
      
      // 6. Save results
      const result = await prisma.drillResult.create({
        data: {
          drillId,
          status: 'SUCCESS',
          duration: endTime - startTime,
          backupSize: verification.size,
          recordCount: verification.recordCount,
          details: JSON.stringify(verification)
        }
      });
      
      return result;
    } catch (error) {
      await prisma.drillResult.create({
        data: {
          drillId,
          status: 'FAILED',
          duration: Date.now() - startTime,
          error: error.message,
          details: JSON.stringify({ stack: error.stack })
        }
      });
      
      throw error;
    }
  }
  
  private async createDrillDatabase(drillId: string) {
    const dbName = `olgulve_drill_${drillId}`;
    await execAsync(`docker exec postgres createdb ${dbName}`);
  }
  
  private async getLatestBackup(): Promise<string> {
    // Get from MinIO or filesystem
    const { stdout } = await execAsync('ls -t /backups/*.sql | head -1');
    return stdout.trim();
  }
  
  private async restoreBackup(backupPath: string, drillId: string) {
    const dbName = `olgulve_drill_${drillId}`;
    await execAsync(`docker exec -i postgres pg_restore -d ${dbName} < ${backupPath}`);
  }
  
  private async verifyRestoration(drillId: string) {
    const dbName = `olgulve_drill_${drillId}`;
    
    // Count records in key tables
    const queries = [
      'SELECT COUNT(*) FROM projects',
      'SELECT COUNT(*) FROM sales_cases',
      'SELECT COUNT(*) FROM documents',
      'SELECT pg_database_size(current_database())'
    ];
    
    const results = {};
    for (const query of queries) {
      const { stdout } = await execAsync(
        `docker exec postgres psql -d ${dbName} -c "${query}"`
      );
      results[query] = stdout;
    }
    
    return {
      recordCount: results,
      size: results['pg_database_size'],
      timestamp: new Date()
    };
  }
  
  private async cleanupDrillDatabase(drillId: string) {
    const dbName = `olgulve_drill_${drillId}`;
    await execAsync(`docker exec postgres dropdb ${dbName}`);
  }
}

// API Endpoint
adminRouter.post('/admin/dr-drill', 
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const drService = new DisasterRecoveryService();
      const result = await drService.runDrill();
      res.json(result);
    } catch (error) {
      res.status(500).json({ 
        error: 'Drill failed', 
        details: error.message 
      });
    }
  }
);

// Admin UI Component
export function DisasterRecoveryPage() {
  const [isRunning, setIsRunning] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  
  const { data: drillHistory } = useQuery({
    queryKey: ['drill-history'],
    queryFn: () => fetch('/api/admin/dr-drills').then(r => r.json())
  });
  
  const runDrill = async () => {
    setIsRunning(true);
    try {
      const response = await fetch('/api/admin/dr-drill', {
        method: 'POST'
      });
      const result = await response.json();
      setLastResult(result);
    } finally {
      setIsRunning(false);
    }
  };
  
  return (
    <Container className="py-4">
      <h2>Disaster Recovery Drills</h2>
      
      <Card className="mb-4">
        <Card.Body>
          <h5>Run DR Drill</h5>
          <p className="text-muted">
            This will create a test database and attempt to restore the latest backup.
            No production data will be affected.
          </p>
          
          <Button 
            size="lg"
            variant="warning"
            onClick={runDrill}
            disabled={isRunning}
          >
            {isRunning ? (
              <>
                <Spinner size="sm" className="me-2" />
                Running Drill...
              </>
            ) : (
              'Start Disaster Recovery Drill'
            )}
          </Button>
          
          {lastResult && (
            <Alert 
              variant={lastResult.status === 'SUCCESS' ? 'success' : 'danger'}
              className="mt-3"
            >
              <h6>Drill {lastResult.status}</h6>
              <p>Duration: {lastResult.duration}ms</p>
              <p>Backup Size: {formatBytes(lastResult.backupSize)}</p>
            </Alert>
          )}
        </Card.Body>
      </Card>
      
      {/* Drill History */}
      <Card>
        <Card.Header>
          <h5>Drill History</h5>
        </Card.Header>
        <Card.Body>
          <Table striped bordered hover>
            <thead>
              <tr>
                <th>Date</th>
                <th>Status</th>
                <th>Duration</th>
                <th>Backup Size</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {drillHistory?.map(drill => (
                <tr key={drill.id}>
                  <td>{new Date(drill.createdAt).toLocaleString()}</td>
                  <td>
                    <Badge bg={drill.status === 'SUCCESS' ? 'success' : 'danger'}>
                      {drill.status}
                    </Badge>
                  </td>
                  <td>{drill.duration}ms</td>
                  <td>{formatBytes(drill.backupSize)}</td>
                  <td>
                    <Button size="sm" variant="outline-primary">
                      View Details
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card.Body>
      </Card>
    </Container>
  );
}
```

### Story 7.2: Processing Retry Queue
**Priority**: HIGH
**Estimated Time**: 2 days

#### RabbitMQ Configuration:
```typescript
// File: apps/api/src/lib/rabbitmq-config.ts
import amqp from 'amqplib';

export class RabbitMQManager {
  private connection: amqp.Connection;
  private channel: amqp.Channel;
  
  async initialize() {
    this.connection = await amqp.connect(process.env.RABBITMQ_URL);
    this.channel = await this.connection.createChannel();
    
    // Setup dead letter exchange
    await this.setupDeadLetterExchange();
    
    // Setup retry queues
    await this.setupRetryQueues();
  }
  
  private async setupDeadLetterExchange() {
    // Create DLX
    await this.channel.assertExchange('dlx', 'direct', { durable: true });
    
    // Create dead letter queue
    await this.channel.assertQueue('failed-jobs', {
      durable: true,
      arguments: {
        'x-message-ttl': 7 * 24 * 60 * 60 * 1000 // 7 days
      }
    });
    
    await this.channel.bindQueue('failed-jobs', 'dlx', 'failed');
  }
  
  private async setupRetryQueues() {
    const retryDelays = [5000, 30000, 300000]; // 5s, 30s, 5m
    
    for (let i = 0; i < retryDelays.length; i++) {
      const delay = retryDelays[i];
      const queueName = `retry-${i + 1}`;
      
      // Create retry queue with TTL
      await this.channel.assertQueue(queueName, {
        durable: true,
        arguments: {
          'x-message-ttl': delay,
          'x-dead-letter-exchange': '',
          'x-dead-letter-routing-key': 'processing'
        }
      });
    }
  }
  
  async publishWithRetry(queue: string, message: any, maxRetries = 3) {
    const messageWithRetry = {
      ...message,
      _retry: {
        count: 0,
        maxRetries,
        originalQueue: queue
      }
    };
    
    await this.channel.sendToQueue(
      queue,
      Buffer.from(JSON.stringify(messageWithRetry)),
      { persistent: true }
    );
  }
  
  async handleFailedMessage(message: any, error: Error) {
    const retryInfo = message._retry || { count: 0, maxRetries: 3 };
    retryInfo.count++;
    
    if (retryInfo.count <= retryInfo.maxRetries) {
      // Send to retry queue
      const retryQueue = `retry-${retryInfo.count}`;
      await this.channel.sendToQueue(
        retryQueue,
        Buffer.from(JSON.stringify({
          ...message,
          _retry: retryInfo,
          _lastError: error.message
        })),
        { persistent: true }
      );
      
      console.log(`Message sent to retry queue ${retryQueue}`);
    } else {
      // Send to dead letter queue
      await this.channel.publish(
        'dlx',
        'failed',
        Buffer.from(JSON.stringify({
          ...message,
          _failedAt: new Date(),
          _error: error.message
        })),
        { persistent: true }
      );
      
      // Save to database for admin visibility
      await prisma.failedJob.create({
        data: {
          queue: retryInfo.originalQueue,
          message: JSON.stringify(message),
          error: error.message,
          retryCount: retryInfo.count,
          failedAt: new Date()
        }
      });
    }
  }
}

// Retry Policy Configuration
// File: apps/api/src/services/retry-policy.ts
export class RetryPolicyService {
  async getPolicy(jobType: string): Promise<RetryPolicy> {
    const policy = await prisma.retryPolicy.findUnique({
      where: { jobType }
    });
    
    return policy || this.getDefaultPolicy();
  }
  
  private getDefaultPolicy(): RetryPolicy {
    return {
      maxRetries: 3,
      delays: [5000, 30000, 300000],
      backoffMultiplier: 2,
      maxDelay: 3600000 // 1 hour
    };
  }
  
  async updatePolicy(jobType: string, policy: Partial<RetryPolicy>) {
    return await prisma.retryPolicy.upsert({
      where: { jobType },
      update: policy,
      create: {
        jobType,
        ...this.getDefaultPolicy(),
        ...policy
      }
    });
  }
}

// Admin UI for Retry Management
export function RetryQueueManagement() {
  const [policies, setPolicies] = useState([]);
  const [failedJobs, setFailedJobs] = useState([]);
  
  const { data: queueStats } = useQuery({
    queryKey: ['queue-stats'],
    queryFn: () => fetch('/api/admin/queue-stats').then(r => r.json())
  });
  
  const retryJob = async (jobId: string) => {
    await fetch(`/api/admin/retry-job/${jobId}`, {
      method: 'POST'
    });
    refetch();
  };
  
  return (
    <Container className="py-4">
      <h2>Retry Queue Management</h2>
      
      {/* Queue Statistics */}
      <Row className="mb-4">
        {queueStats?.queues.map(queue => (
          <Col md={3} key={queue.name}>
            <Card>
              <Card.Body>
                <h6>{queue.name}</h6>
                <h3>{queue.messageCount}</h3>
                <small className="text-muted">messages</small>
              </Card.Body>
            </Card>
          </Col>
        ))}
      </Row>
      
      {/* Retry Policies */}
      <Card className="mb-4">
        <Card.Header>
          <h5>Retry Policies</h5>
        </Card.Header>
        <Card.Body>
          <Table>
            <thead>
              <tr>
                <th>Job Type</th>
                <th>Max Retries</th>
                <th>Delays</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {policies.map(policy => (
                <tr key={policy.jobType}>
                  <td>{policy.jobType}</td>
                  <td>{policy.maxRetries}</td>
                  <td>{policy.delays.join(', ')}ms</td>
                  <td>
                    <Button size="sm" variant="outline-primary">
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card.Body>
      </Card>
      
      {/* Failed Jobs */}
      <Card>
        <Card.Header>
          <h5>Failed Jobs</h5>
        </Card.Header>
        <Card.Body>
          <Table>
            <thead>
              <tr>
                <th>Job ID</th>
                <th>Queue</th>
                <th>Error</th>
                <th>Retry Count</th>
                <th>Failed At</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {failedJobs.map(job => (
                <tr key={job.id}>
                  <td>{job.id}</td>
                  <td>{job.queue}</td>
                  <td>
                    <Badge bg="danger">{job.error}</Badge>
                  </td>
                  <td>{job.retryCount}</td>
                  <td>{new Date(job.failedAt).toLocaleString()}</td>
                  <td>
                    <Button 
                      size="sm" 
                      variant="warning"
                      onClick={() => retryJob(job.id)}
                    >
                      Retry
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card.Body>
      </Card>
    </Container>
  );
}
```

### Story 7.3-7.6: Additional Operational Features
**Priority**: MEDIUM
**Estimated Time**: 4 days

#### Feature Dependency Map:
```typescript
// File: apps/web/components/admin/FeatureDependencyMap.tsx
import { useEffect, useRef } from 'react';
import * as d3 from 'd3';

export function FeatureDependencyMap() {
  const svgRef = useRef(null);
  
  const { data: features } = useQuery({
    queryKey: ['features'],
    queryFn: () => fetch('/api/admin/features').then(r => r.json())
  });
  
  useEffect(() => {
    if (!features) return;
    
    const width = 800;
    const height = 600;
    
    const svg = d3.select(svgRef.current)
      .attr('width', width)
      .attr('height', height);
    
    // Create force simulation
    const simulation = d3.forceSimulation(features.nodes)
      .force('link', d3.forceLink(features.edges).id(d => d.id))
      .force('charge', d3.forceManyBody().strength(-300))
      .force('center', d3.forceCenter(width / 2, height / 2));
    
    // Draw edges
    const links = svg.selectAll('.link')
      .data(features.edges)
      .enter().append('line')
      .attr('class', 'link')
      .style('stroke', '#999')
      .style('stroke-width', 2);
    
    // Draw nodes
    const nodes = svg.selectAll('.node')
      .data(features.nodes)
      .enter().append('g')
      .attr('class', 'node')
      .call(d3.drag()
        .on('start', dragstarted)
        .on('drag', dragged)
        .on('end', dragended));
    
    nodes.append('circle')
      .attr('r', 20)
      .style('fill', d => d.enabled ? '#4CAF50' : '#f44336');
    
    nodes.append('text')
      .text(d => d.name)
      .attr('x', 25)
      .attr('y', 5);
    
    // Hover effect
    nodes.on('mouseover', function(event, d) {
      // Highlight dependencies
      const dependentIds = features.edges
        .filter(e => e.source === d.id)
        .map(e => e.target);
      
      nodes.style('opacity', n => 
        n.id === d.id || dependentIds.includes(n.id) ? 1 : 0.3
      );
      
      links.style('opacity', l => 
        l.source.id === d.id ? 1 : 0.3
      );
    });
    
    nodes.on('mouseout', () => {
      nodes.style('opacity', 1);
      links.style('opacity', 1);
    });
    
    simulation.on('tick', () => {
      links
        .attr('x1', d => d.source.x)
        .attr('y1', d => d.source.y)
        .attr('x2', d => d.target.x)
        .attr('y2', d => d.target.y);
      
      nodes
        .attr('transform', d => `translate(${d.x},${d.y})`);
    });
  }, [features]);
  
  return (
    <Card>
      <Card.Header>
        <h5>Feature Dependency Map</h5>
      </Card.Header>
      <Card.Body>
        <svg ref={svgRef}></svg>
        <div className="mt-3">
          <Badge bg="success">Enabled</Badge>
          {' '}
          <Badge bg="danger">Disabled</Badge>
        </div>
      </Card.Body>
    </Card>
  );
}
```

---

## Epic 8: Platform Governance & CI

### Story 8.1: Feature Lifecycle Tracking
**Priority**: MEDIUM
**Estimated Time**: 1 day

#### Implementation:
```typescript
// File: apps/api/src/services/feature-lifecycle.ts
export class FeatureLifecycleService {
  async trackFeature(name: string, status: FeatureStatus) {
    const feature = await prisma.featureToggle.findUnique({
      where: { name }
    });
    
    if (!feature) {
      throw new Error('Feature not found');
    }
    
    // Log status change
    await prisma.featureToggleHistory.create({
      data: {
        featureId: feature.id,
        previousStatus: feature.status,
        newStatus: status,
        changedBy: getCurrentUser().id,
        changedAt: new Date(),
        reason: req.body.reason
      }
    });
    
    // Update feature status
    await prisma.featureToggle.update({
      where: { name },
      data: { status }
    });
    
    // Trigger notifications if needed
    if (status === 'PRODUCTION') {
      await this.notifyStakeholders(feature, status);
    }
  }
  
  async getFeatureHistory(name: string) {
    return await prisma.featureToggleHistory.findMany({
      where: { feature: { name } },
      orderBy: { changedAt: 'desc' },
      include: {
        changedBy: true
      }
    });
  }
  
  async generateLifecycleReport() {
    const features = await prisma.featureToggle.findMany({
      include: {
        history: {
          orderBy: { changedAt: 'desc' }
        }
      }
    });
    
    return features.map(feature => ({
      name: feature.name,
      currentStatus: feature.status,
      timeInCurrentStatus: this.calculateTimeInStatus(feature),
      totalChanges: feature.history.length,
      lifecycle: this.calculateLifecycleMetrics(feature)
    }));
  }
  
  private calculateTimeInStatus(feature: FeatureToggle) {
    const lastChange = feature.history[0];
    if (!lastChange) return 0;
    
    return Date.now() - lastChange.changedAt.getTime();
  }
  
  private calculateLifecycleMetrics(feature: FeatureToggle) {
    const metrics = {
      timeToProduction: null,
      rollbackCount: 0,
      averageTimePerStatus: {}
    };
    
    // Calculate metrics from history
    // ...implementation...
    
    return metrics;
  }
}
```

### Story 8.2-8.3: Release Management
**Priority**: MEDIUM
**Estimated Time**: 2 days

#### Release Notes Dashboard:
```typescript
// File: apps/web/app/dashboard/admin/release-notes/page.tsx
export function ReleaseNotesPage() {
  const [dateRange, setDateRange] = useState({
    start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
    end: new Date()
  });
  
  const { data: releaseData } = useQuery({
    queryKey: ['release-notes', dateRange],
    queryFn: () => 
      fetch(`/api/reports/release-notes?start=${dateRange.start}&end=${dateRange.end}`)
        .then(r => r.json())
  });
  
  const generateMarkdown = () => {
    const markdown = `# Release Notes - ${dateRange.start.toLocaleDateString()} to ${dateRange.end.toLocaleDateString()}

## New Features
${releaseData.newFeatures.map(f => `- **${f.name}**: ${f.description}`).join('\n')}

## Improvements
${releaseData.improvements.map(i => `- ${i.description}`).join('\n')}

## Bug Fixes
${releaseData.bugFixes.map(b => `- Fixed: ${b.description}`).join('\n')}

## Breaking Changes
${releaseData.breakingChanges.map(c => `- ⚠️ ${c.description}`).join('\n')}
`;
    
    navigator.clipboard.writeText(markdown);
    toast.success('Release notes copied to clipboard');
  };
  
  return (
    <Container className="py-4">
      <h2>Release Notes Generator</h2>
      
      <Card className="mb-4">
        <Card.Body>
          <Row>
            <Col md={4}>
              <Form.Group>
                <Form.Label>Start Date</Form.Label>
                <Form.Control
                  type="date"
                  value={dateRange.start.toISOString().split('T')[0]}
                  onChange={(e) => setDateRange({
                    ...dateRange,
                    start: new Date(e.target.value)
                  })}
                />
              </Form.Group>
            </Col>
            <Col md={4}>
              <Form.Group>
                <Form.Label>End Date</Form.Label>
                <Form.Control
                  type="date"
                  value={dateRange.end.toISOString().split('T')[0]}
                  onChange={(e) => setDateRange({
                    ...dateRange,
                    end: new Date(e.target.value)
                  })}
                />
              </Form.Group>
            </Col>
            <Col md={4} className="d-flex align-items-end">
              <Button onClick={generateMarkdown}>
                Generate & Copy
              </Button>
            </Col>
          </Row>
        </Card.Body>
      </Card>
      
      {releaseData && (
        <>
          <Card className="mb-3">
            <Card.Header bg="success">
              <h5>New Features ({releaseData.newFeatures.length})</h5>
            </Card.Header>
            <Card.Body>
              {releaseData.newFeatures.map(feature => (
                <div key={feature.id} className="mb-2">
                  <strong>{feature.name}</strong>
                  <p className="mb-0">{feature.description}</p>
                  <small className="text-muted">
                    Enabled on {new Date(feature.enabledAt).toLocaleDateString()}
                  </small>
                </div>
              ))}
            </Card.Body>
          </Card>
          
          {/* Similar sections for improvements, bug fixes, etc. */}
        </>
      )}
    </Container>
  );
}

// Change Freeze Implementation
export class ChangeFreezeService {
  async enableFreeze(reason: string, endDate?: Date) {
    await prisma.globalSettings.upsert({
      where: { key: 'change_freeze' },
      update: {
        value: JSON.stringify({
          active: true,
          reason,
          startDate: new Date(),
          endDate,
          enabledBy: getCurrentUser().id
        })
      },
      create: {
        key: 'change_freeze',
        value: JSON.stringify({
          active: true,
          reason,
          startDate: new Date(),
          endDate,
          enabledBy: getCurrentUser().id
        })
      }
    });
    
    // Update CI/CD pipeline
    await this.updateCIPipeline(true);
    
    // Notify team
    await this.notifyTeam('Change freeze enabled', reason);
  }
  
  private async updateCIPipeline(frozen: boolean) {
    // Update GitHub Actions environment variable
    const octokit = new Octokit({
      auth: process.env.GITHUB_TOKEN
    });
    
    await octokit.rest.actions.updateRepoVariable({
      owner: 'olgulve',
      repo: 'project-manager',
      name: 'CHANGE_FREEZE',
      value: frozen.toString()
    });
  }
}
```

### Story 8.4-8.7: Additional Governance
**Priority**: LOW
**Estimated Time**: 3 days

#### Automated Testing & Monitoring:
```typescript
// File: apps/api/src/services/platform-monitoring.ts
export class PlatformMonitoringService {
  async trackUptime() {
    const healthChecks = await prisma.healthCheck.findMany({
      where: {
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
        }
      }
    });
    
    const totalChecks = healthChecks.length;
    const successfulChecks = healthChecks.filter(c => c.status === 'UP').length;
    const uptime = (successfulChecks / totalChecks) * 100;
    
    await prisma.uptimeReport.create({
      data: {
        date: new Date(),
        uptime,
        totalChecks,
        successfulChecks,
        incidents: totalChecks - successfulChecks
      }
    });
    
    return uptime;
  }
  
  async runRegressionTests() {
    const tests = await this.loadRegressionTests();
    const results = [];
    
    for (const test of tests) {
      const startTime = Date.now();
      let status = 'PASS';
      let error = null;
      
      try {
        await this.executeTest(test);
      } catch (e) {
        status = 'FAIL';
        error = e.message;
      }
      
      results.push({
        testId: test.id,
        name: test.name,
        status,
        duration: Date.now() - startTime,
        error
      });
    }
    
    // Save results
    await prisma.regressionRun.create({
      data: {
        timestamp: new Date(),
        totalTests: tests.length,
        passed: results.filter(r => r.status === 'PASS').length,
        failed: results.filter(r => r.status === 'FAIL').length,
        results: JSON.stringify(results)
      }
    });
    
    return results;
  }
}
```

---

## Epic 9: Advanced Diagnostics & Simulation

### Story 9.1: Interactive Processing Logs
**Priority**: HIGH
**Estimated Time**: 2 days

#### WebSocket Log Streaming:
```typescript
// File: apps/api/src/services/log-streaming.ts
import { Server as SocketIOServer } from 'socket.io';

export class LogStreamingService {
  private io: SocketIOServer;
  
  initialize(server: any) {
    this.io = new SocketIOServer(server, {
      cors: {
        origin: process.env.FRONTEND_URL,
        credentials: true
      }
    });
    
    this.io.on('connection', (socket) => {
      console.log('Client connected for log streaming');
      
      socket.on('subscribe', (documentId) => {
        socket.join(`document-${documentId}`);
        console.log(`Client subscribed to document ${documentId}`);
      });
      
      socket.on('unsubscribe', (documentId) => {
        socket.leave(`document-${documentId}`);
      });
    });
  }
  
  async streamLog(documentId: string, service: string, message: string, level = 'info') {
    const logEntry = {
      documentId,
      service,
      message,
      level,
      timestamp: new Date(),
      color: this.getServiceColor(service)
    };
    
    // Save to database
    await prisma.processingLog.create({
      data: logEntry
    });
    
    // Stream to connected clients
    this.io.to(`document-${documentId}`).emit('log', logEntry);
  }
  
  private getServiceColor(service: string) {
    const colors = {
      'preprocessor': '#2196F3',
      'segmenter': '#4CAF50',
      'object-detector': '#FF9800',
      'ocr': '#9C27B0',
      'synthesizer': '#00BCD4'
    };
    return colors[service] || '#757575';
  }
}

// React Component for Log Viewer
export function LiveLogViewer({ documentId }) {
  const [logs, setLogs] = useState([]);
  const [socket, setSocket] = useState(null);
  const logContainerRef = useRef(null);
  
  useEffect(() => {
    const newSocket = io(process.env.NEXT_PUBLIC_WS_URL);
    
    newSocket.on('connect', () => {
      console.log('Connected to log stream');
      newSocket.emit('subscribe', documentId);
    });
    
    newSocket.on('log', (logEntry) => {
      setLogs(prev => [...prev, logEntry]);
      
      // Auto-scroll to bottom
      if (logContainerRef.current) {
        logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
      }
    });
    
    setSocket(newSocket);
    
    return () => {
      newSocket.emit('unsubscribe', documentId);
      newSocket.close();
    };
  }, [documentId]);
  
  return (
    <Card>
      <Card.Header>
        <h5>Live Processing Logs</h5>
      </Card.Header>
      <Card.Body>
        <div 
          ref={logContainerRef}
          style={{ 
            height: '400px', 
            overflowY: 'auto',
            backgroundColor: '#1e1e1e',
            padding: '10px',
            fontFamily: 'monospace',
            fontSize: '12px'
          }}
        >
          {logs.map((log, index) => (
            <div 
              key={index}
              style={{ 
                color: log.color,
                marginBottom: '5px'
              }}
            >
              <span style={{ color: '#888' }}>
                [{new Date(log.timestamp).toLocaleTimeString()}]
              </span>
              {' '}
              <span style={{ fontWeight: 'bold' }}>
                [{log.service}]
              </span>
              {' '}
              <span className={`log-${log.level}`}>
                {log.message}
              </span>
            </div>
          ))}
        </div>
      </Card.Body>
    </Card>
  );
}
```

### Story 9.2-9.3: Replay & Config Snapshot
**Priority**: MEDIUM
**Estimated Time**: 2 days

#### Job Replay System:
```typescript
// File: apps/api/src/services/job-replay.ts
export class JobReplayService {
  async replayJob(jobId: string) {
    // Get failed job
    const failedJob = await prisma.failedJob.findUnique({
      where: { id: jobId }
    });
    
    if (!failedJob) {
      throw new Error('Job not found');
    }
    
    const originalMessage = JSON.parse(failedJob.message);
    
    // Create replay message
    const replayMessage = {
      ...originalMessage,
      _replay: {
        originalJobId: jobId,
        replayedAt: new Date(),
        replayedBy: getCurrentUser().id
      }
    };
    
    // Publish to original queue
    await rabbitmq.publish(failedJob.queue, replayMessage);
    
    // Track replay
    await prisma.jobReplay.create({
      data: {
        originalJobId: jobId,
        status: 'PENDING',
        replayedBy: getCurrentUser().id
      }
    });
    
    return { success: true, replayId: replayMessage._replay.id };
  }
  
  async compareResults(originalJobId: string, replayJobId: string) {
    const [original, replay] = await Promise.all([
      prisma.jobResult.findUnique({ where: { jobId: originalJobId } }),
      prisma.jobResult.findUnique({ where: { jobId: replayJobId } })
    ]);
    
    return {
      original: original.result,
      replay: replay.result,
      differences: this.findDifferences(original.result, replay.result),
      improvement: this.calculateImprovement(original, replay)
    };
  }
}

// Config Snapshot Service
export class ConfigSnapshotService {
  async captureSnapshot(context: string) {
    const snapshot = {
      timestamp: new Date(),
      context,
      config: {
        features: await this.getFeatureStates(),
        aiModels: await this.getAIModelVersions(),
        environment: this.getEnvironmentVariables(),
        systemInfo: await this.getSystemInfo()
      }
    };
    
    const saved = await prisma.configSnapshot.create({
      data: {
        context,
        snapshot: JSON.stringify(snapshot)
      }
    });
    
    return saved;
  }
  
  private async getFeatureStates() {
    return await prisma.featureToggle.findMany({
      select: {
        name: true,
        status: true,
        enabled: true
      }
    });
  }
  
  private async getAIModelVersions() {
    return await prisma.aiModel.findMany({
      where: { isActive: true },
      select: {
        modelType: true,
        version: true,
        endpoint: true
      }
    });
  }
}
```

### Story 9.4-9.7: Advanced Simulation
**Priority**: LOW
**Estimated Time**: 3 days

#### What-If Scenario Runner:
```typescript
// File: apps/api/src/services/scenario-runner.ts
export class ScenarioRunner {
  async runScenario(scenario: Scenario) {
    const sandbox = await this.createSandbox();
    
    try {
      // Apply scenario configuration
      await this.applyConfiguration(sandbox, scenario.config);
      
      // Run test data through sandbox
      const results = [];
      for (const testCase of scenario.testCases) {
        const result = await this.executeTestCase(sandbox, testCase);
        results.push(result);
      }
      
      // Analyze results
      const analysis = await this.analyzeResults(results, scenario.expectedOutcomes);
      
      return {
        scenarioId: scenario.id,
        results,
        analysis,
        recommendations: this.generateRecommendations(analysis)
      };
    } finally {
      await this.cleanupSandbox(sandbox);
    }
  }
  
  private async createSandbox() {
    // Create isolated environment
    const sandboxId = `sandbox-${Date.now()}`;
    
    // Spin up temporary containers
    await execAsync(`docker-compose -f docker-compose.sandbox.yml up -d`);
    
    return {
      id: sandboxId,
      apiUrl: `http://localhost:4000`,
      dbUrl: `postgresql://sandbox:sandbox@localhost:5433/sandbox`
    };
  }
  
  private async applyConfiguration(sandbox: Sandbox, config: Config) {
    // Apply feature toggles
    for (const [feature, enabled] of Object.entries(config.features)) {
      await this.setFeatureToggle(sandbox, feature, enabled);
    }
    
    // Apply AI model versions
    for (const [model, version] of Object.entries(config.aiModels)) {
      await this.setAIModel(sandbox, model, version);
    }
    
    // Apply system settings
    for (const [key, value] of Object.entries(config.settings)) {
      await this.setSetting(sandbox, key, value);
    }
  }
}

// Bottleneck Detector
export class BottleneckDetector {
  async analyze(projectId: string) {
    const metrics = await this.collectMetrics(projectId);
    const bottlenecks = [];
    
    // Analyze processing times
    const processingTimes = metrics.processingSteps.map(step => ({
      name: step.name,
      avgTime: step.totalTime / step.count,
      maxTime: step.maxTime,
      throughput: step.count / (step.totalTime / 1000)
    }));
    
    // Find slowest steps
    const slowestSteps = processingTimes
      .sort((a, b) => b.avgTime - a.avgTime)
      .slice(0, 3);
    
    bottlenecks.push({
      type: 'PROCESSING_SPEED',
      severity: 'HIGH',
      components: slowestSteps,
      recommendation: 'Consider optimizing or parallelizing these steps'
    });
    
    // Analyze queue depths
    const queueDepths = await this.getQueueDepths();
    const congestedQueues = queueDepths.filter(q => q.depth > q.threshold);
    
    if (congestedQueues.length > 0) {
      bottlenecks.push({
        type: 'QUEUE_CONGESTION',
        severity: 'MEDIUM',
        queues: congestedQueues,
        recommendation: 'Scale up workers or optimize processing'
      });
    }
    
    // Analyze resource usage
    const resourceUsage = await this.getResourceUsage();
    if (resourceUsage.cpu > 80) {
      bottlenecks.push({
        type: 'CPU_BOTTLENECK',
        severity: 'HIGH',
        usage: resourceUsage.cpu,
        recommendation: 'Add more CPU cores or optimize algorithms'
      });
    }
    
    return {
      projectId,
      timestamp: new Date(),
      bottlenecks,
      overallHealth: this.calculateHealth(bottlenecks)
    };
  }
}
```

---

## Testing Strategy

### Operational Tests
```typescript
describe('Disaster Recovery', () => {
  it('should successfully restore backup', async () => {
    const drService = new DisasterRecoveryService();
    const result = await drService.runDrill();
    
    expect(result.status).toBe('SUCCESS');
    expect(result.duration).toBeLessThan(300000); // 5 minutes
  });
});

describe('Retry Queue', () => {
  it('should retry failed jobs', async () => {
    const failedJob = await createFailedJob();
    
    await retryService.retryJob(failedJob.id);
    
    // Wait for retry
    await new Promise(resolve => setTimeout(resolve, 6000));
    
    const job = await prisma.failedJob.findUnique({
      where: { id: failedJob.id }
    });
    
    expect(job.retryCount).toBe(1);
  });
});
```

### Governance Tests
```typescript
describe('Feature Lifecycle', () => {
  it('should track feature status changes', async () => {
    const feature = await createTestFeature();
    
    await lifecycleService.trackFeature(feature.name, 'PRODUCTION');
    
    const history = await lifecycleService.getFeatureHistory(feature.name);
    
    expect(history[0].newStatus).toBe('PRODUCTION');
    expect(history[0].changedBy).toBeDefined();
  });
});

describe('Change Freeze', () => {
  it('should block deployments when frozen', async () => {
    await changeFreezeService.enableFreeze('Holiday period');
    
    const canDeploy = await deploymentService.canDeploy();
    
    expect(canDeploy).toBe(false);
  });
});
```

---

## Performance Optimization

### Log Streaming Optimization
```typescript
// Batch log messages for efficiency
class LogBatcher {
  private buffer = [];
  private timer = null;
  
  add(logEntry) {
    this.buffer.push(logEntry);
    
    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), 100);
    }
    
    if (this.buffer.length >= 50) {
      this.flush();
    }
  }
  
  flush() {
    if (this.buffer.length > 0) {
      io.emit('logs:batch', this.buffer);
      this.buffer = [];
    }
    
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
```

---

## Deployment & Monitoring

### Monitoring Setup
```yaml
# prometheus.yml
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: 'node-exporter'
    static_configs:
      - targets: ['localhost:9100']
  
  - job_name: 'postgres-exporter'
    static_configs:
      - targets: ['localhost:9187']
  
  - job_name: 'rabbitmq-exporter'
    static_configs:
      - targets: ['localhost:15692']
```

### Grafana Dashboards
```json
{
  "dashboard": {
    "title": "OL Gulve Operations",
    "panels": [
      {
        "title": "System Uptime",
        "targets": [
          {
            "expr": "up{job='node-exporter'}"
          }
        ]
      },
      {
        "title": "Queue Depths",
        "targets": [
          {
            "expr": "rabbitmq_queue_messages"
          }
        ]
      },
      {
        "title": "Processing Times",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, processing_duration_seconds_bucket)"
          }
        ]
      }
    ]
  }
}
```

---

## Success Metrics

### Epic 7 Completion
- ✅ DR drill mode operational
- ✅ Retry queue with configurable policies
- ✅ Feature dependency visualization
- ✅ Data integrity checker
- ✅ Config audit log

### Epic 8 Completion
- ✅ Feature lifecycle tracking
- ✅ Automated release notes
- ✅ Change freeze mode
- ✅ Uptime/SLA tracking
- ✅ Regression testing

### Epic 9 Completion
- ✅ Live log streaming
- ✅ Job replay capability
- ✅ Config snapshots
- ✅ What-if scenarios
- ✅ Bottleneck detection