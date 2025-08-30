---
id: task-011.01
title: Implement sales case to project conversion system
status: Closed
assignee: []
created_date: '2025-08-17 20:12'
labels:
  - epic4
  - backend
  - business-logic
  - critical
dependencies: []
parent_task_id: task-011
priority: high
---

## Description

The project management module lacks the core business logic to convert won sales cases into active projects. This is a critical missing piece for the project workflow.

## CLOSED - DUPLICATE OF TASK-011
The backend API for sales case to project conversion is FULLY IMPLEMENTED at `/api/sales-cases/{id}/convert-to-project` with transaction safety and all business logic. Only the frontend button is missing, which is already tracked in task-011's Known Limitations section.

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Won sales cases can be converted to projects with one click
- [ ] #2 Project data inherits relevant information from sales case
- [ ] #3 Project workspace is automatically created with initial data
- [ ] #4 Customer information is properly transferred to project
- [ ] #5 Project status tracking begins after conversion
- [ ] #6 Integration with existing project management UI
<!-- AC:END -->
