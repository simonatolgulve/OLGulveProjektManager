---
id: task-006.02
title: Enable RabbitMQ consumer by default and fix worker management
status: Done
assignee: []
created_date: '2025-08-17 20:13'
updated_date: '2025-08-23 19:52'
labels:
  - epic2
  - infrastructure
  - workers
  - critical
dependencies: []
parent_task_id: task-006
priority: high
---

## Description

RabbitMQ consumer is disabled by default, preventing AI processing jobs from being executed. Worker process management is missing, causing AI pipeline to fail in processing documents.

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 RabbitMQ consumer enabled by default in AI services
- [ ] #2 Worker process lifecycle management implemented
- [ ] #3 Queue monitoring and health checks working
- [ ] #4 Failed job retry logic properly configured
- [ ] #5 Worker scaling based on queue depth
- [ ] #6 Integration with AI pipeline monitoring
<!-- AC:END -->
