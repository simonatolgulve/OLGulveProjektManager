# Epic 7: Operational Excellence - Implementation Details

**Epic Goal:** To implement features that ensure the platform is robust, safe, and easy to manage in a production environment.

---

## **Story 7.1: Implement Disaster-Recovery Drill Mode**

**As an Administrator, I want a "Drill Mode" that simulates a database failure, so I can test our backup and recovery procedures safely.**

### Acceptance Criteria:

1.  An Administrator can trigger a "Disaster Recovery Drill" from the Admin panel.
2.  The drill creates a fresh, empty test database.
3.  The system automatically attempts to restore the latest production backup into the test database.
4.  A report is generated showing the success or failure of the restore, and the time it took.
5.  The drill has no impact on the live production database.

### Implementation Tasks & Dev Notes:

1.  **Infrastructure:** Update the `docker-compose.yml` to include a new, separate PostgreSQL container service named `db-drill`.
2.  **Backup Script:** Create a script in `tools/scripts` that can take the latest production backup file (from MinIO or a local volume) and restore it to the `db-drill` container using `pg_restore`.
3.  **API Endpoint:** In `apps/core-api/`, create a new Admin-only endpoint `POST /admin/dr-drill`.
4.  **Logic:** The endpoint will execute the backup restoration script as a background job. It will log the entire process.
5.  **UI:** In the `apps/web-app`, create a new "Disaster Recovery" page in the Admin section. Add a button to trigger the drill and a view to display the results and logs from the latest drill.

---

## **Story 7.2: Implement Processing Retry Queue with Strategy Profiles**

**As an Administrator, I want to configure automatic retry strategies for failed AI jobs, so the system can self-heal from temporary errors.**

### Acceptance Criteria:

1.  When an AI processing job fails, it is automatically moved to a "retry" queue instead of being discarded.
2.  An Administrator can configure retry policies (e.g., "retry 3 times, with a 5-minute delay").
3.  Different retry policies can be applied to different job types.
4.  An interface shows the jobs currently in the retry queue.

### Implementation Tasks & Dev Notes:

1.  **Message Queue Setup:** In RabbitMQ, configure a Dead Letter Exchange (DLX). Any message that is rejected from a main queue will be routed to a corresponding "wait" queue.
2.  **Retry Logic:** A new consumer service will listen on the "wait" queue. When a message arrives, it will check its retry count. If it's below the configured limit, it will hold the message for the configured delay and then move it back to the main queue for another attempt.
3.  **Data Model:** In `schema.prisma`, create a `retry_policies` table to store the configuration (e.g., `job_type`, `max_retries`, `delay_minutes`).
4.  **Admin UI:** Create a "Retry Policies" page in the Admin section for managing these configurations.
5.  **Monitoring UI:** Create a "Failed Jobs" page that shows the contents of the retry and final "dead-letter" queues.

---

## **Story 7.3: Create Visual Feature-Dependency Map**

**As an Administrator, I want to see a visual map of how features depend on each other, so I can understand the impact of disabling a toggle.**

### Acceptance Criteria:

1.  A new page in the Admin section displays a dependency graph.
2.  The graph shows each feature toggle as a node.
3.  Edges between nodes represent dependencies (e.g., "Stade Sheet" depends on "QA Module").
4.  If a user hovers over a toggle, all dependent features are highlighted.

### Implementation Tasks & Dev Notes:

1.  **Dependency Definition:** The dependencies will be defined in a simple JSON file in the codebase, not in the database, as they are tied to the code itself. Example: `{ "stade_sheet": ["qa_module", "aftaleseddel_module"] }`.
2.  **API Endpoint:** In `apps/core-api/`, create a `GET /admin/feature-dependencies` endpoint that reads and returns this JSON file.
3.  **UI Library:** In `apps/web-app`, install a graph visualization library like `react-flow`.
4.  **UI Component:** Create a `DependencyMapView.tsx` component. It will fetch the dependency data and use the library to render it as an interactive node-based graph.

---

## **Story 7.4: Implement Automated Data-Integrity Checker**

**As an Administrator, I want a scheduled job that checks for data inconsistencies, so I can catch bugs or data corruption early.**

### Acceptance Criteria:

1.  A nightly job scans the database for known data integrity issues.
2.  Examples of issues include "orphan" records (e.g., a `room_specification` that points to a non-existent `room`).
3.  If an issue is found, a high-priority alert is created for the Administrator.

### Implementation Tasks & Dev Notes:

1.  **Create Service:** Create a new Node.js service `apps/integrity-checker`.
2.  **Scheduled Job:** Configure this service to run once per night using a cron job.
3.  **Logic:** The service will contain a series of Prisma queries that check for data anomalies. For example:
    - Find all `room_specifications` where `room_id` is not in the `rooms` table.
    - Find all `projects` that are linked to a `sales_case` that was not marked as 'Won'.
4.  **Alerting:** If any of these queries return results, the service will create a record in the `alerts` table with a 'critical' severity.

---

## **Story 7.5: Implement Full Config-Change Audit Log**

**As an Administrator, I want every change to a system configuration to be logged, so I have a full audit trail.**

### Acceptance Criteria:

1.  Any change made in the Admin panel is logged.
2.  The log entry includes the user who made the change, the timestamp, the old value, and the new value.
3.  A new page in the Admin panel allows viewing and searching of this audit log.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create an `audit_logs` table with fields for `user_id`, `timestamp`, `action`, `old_value` (JSON), and `new_value` (JSON).
2.  **Create Service:** Create a new shared library `libs/shared/audit-logger`. This service will provide a simple function, e.g., `logChange(user, action, old, new)`.
3.  **Integration:** Every API endpoint that modifies a configuration setting (e.g., updating a `Role`, changing a `RetryPolicy`) must now call this `logChange` function before saving the data.
4.  **UI:** Create a new "Audit Log" page in the Admin section that fetches and displays the contents of the `audit_logs` table in a searchable and filterable data grid.

---

## **Story 7.6: Implement Conditional Pre-Flight Rules for Exports**

**As an Administrator, I want to define rules that must be true before a document can be exported, so I can enforce business processes.**

### Acceptance Criteria:

1.  An Admin can create "pre-flight" rules (e.g., "A `Tilbud` cannot be exported if any room has a confidence score below 70%").
2.  Before a user can generate a PDF, the system checks these rules.
3.  If a rule fails, the export is blocked, and the user is shown a clear error message explaining why.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create a `preflight_rules` table to store the rule definitions.
2.  **Rule Engine:** Create a new `RuleEngine` service in the `core-api`. This service will be able to fetch all active rules and evaluate them against a given project's data.
3.  **Integration:** The `generate-pdf` endpoints for `Tilbud`, `Aftaleseddel`, etc., will now first call the `RuleEngine` service.
4.  **Logic:** If the `RuleEngine` returns any failures, the API will return a `400 Bad Request` error with a list of the failed rules, which the frontend will display to the user.
5.  **Admin UI:** Create a new "Pre-Flight Rules" page in the Admin section for managing these rules.
