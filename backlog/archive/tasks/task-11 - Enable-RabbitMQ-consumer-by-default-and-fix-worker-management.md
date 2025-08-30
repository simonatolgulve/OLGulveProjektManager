---
id: task-11
title: Enable RabbitMQ consumer by default and fix worker management
status: To Do
assignee: []
created_date: '2025-08-17 20:04'
labels:
  - epic2
  - infrastructure
  - workers
  - critical
dependencies: []
priority: high
---

## Description

RabbitMQ consumer is disabled by default, preventing AI processing jobs from being executed. Worker process management is missing, causing AI pipeline to fail in processing documents.

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 RabbitMQ consumer is enabled by default in production,Worker processes start automatically with AI services,Job queue processing works reliably for all AI tasks,Worker health monitoring and automatic restart,Failed job retry logic is implemented,Worker scaling based on queue load
<!-- AC:END -->
