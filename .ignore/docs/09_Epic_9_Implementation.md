# Epic 9: Advanced Diagnostics & Simulation - Implementation Details

**Epic Goal:** To provide administrators and power users with advanced tools for diagnostics, debugging, and "what-if" analysis.

---

## **Story 9.1: Implement Interactive Processing Logs**

**As an Administrator, I want to see a real-time, color-coded log of the AI pipeline as it processes a document, so I can easily diagnose issues.**

### Acceptance Criteria:

1.  From a document's workspace, an Admin can open a "Live Log" view.
2.  The view displays log messages from all AI microservices as they are generated for that specific document.
3.  Logs are color-coded by service (e.g., Pre-processor is blue, Segmenter is green).
4.  The view automatically scrolls as new messages arrive.

### Implementation Tasks & Dev Notes:

1.  **WebSocket Integration:** The `Real-Time Notification Service` will be the hub for this.
2.  **AI Worker Logging:** Update the logging configuration in each Python AI microservice. In addition to logging to `stdout`, each service will now also publish its log messages to a specific RabbitMQ topic (e.g., `logs.document.<document_id>`).
3.  **Log Forwarding Service:** Create a new Node.js service `apps/log-forwarder`. This service will subscribe to the `logs.*` topics on RabbitMQ. When it receives a log message, it will immediately publish it to the `Real-Time Notification Service`.
4.  **UI Component:** In `apps/web-app`, create a `LiveLogViewer.tsx` component.
5.  **UI Logic:** When the component mounts, it will connect to the WebSocket server and subscribe to the specific channel for the document being viewed. It will then render incoming log messages to the screen.

---

## **Story 9.2: Implement Replay Mode for AI Decisions**

**As a Developer, I want to "replay" the input data for a failed AI job against a new version of the model, so I can debug and test fixes.**

### Acceptance Criteria:

1.  In the Admin panel, on a view of failed AI jobs, there is a "Replay Job" button.
2.  Clicking the button re-sends the original input data to the appropriate AI microservice.
3.  The job is processed using the currently deployed version of the AI model.
4.  The results of the replay are clearly marked and can be compared to the original failed result.

### Implementation Tasks & Dev Notes:

1.  **Data Persistence:** When an AI job fails and is moved to the final "dead-letter" queue, the input message (containing the `document_id`, etc.) must be saved to a `failed_jobs` table in the database.
2.  **Admin UI:** Create a "Failed Jobs" page in the Admin section that displays data from the `failed_jobs` table. Add a "Replay" button to each row.
3.  **API Endpoint:** In `apps/core-api/`, create a new endpoint `POST /admin/replay-job/{id}`.
4.  **API Logic:** The endpoint will fetch the failed job's data from the database, create a fresh job message, and publish it to the primary RabbitMQ queue, effectively restarting the process.

---

## **Story 9.3: Implement Config Snapshot on Export**

**As an Administrator, I want a snapshot of all relevant system configurations to be saved with every client-facing export, so we have a fully auditable record.**

### Acceptance Criteria:

1.  When a user generates a final `Tilbud` or `Aftaleseddel`, the system saves a snapshot of key configurations.
2.  The snapshot includes the versions of all AI models used and the values of all relevant feature toggles.
3.  This snapshot is linked to the specific exported document.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create a `export_snapshots` table with fields for `document_id`, and a `config_data` (JSON) field.
2.  **Create Service:** In `apps/core-api/`, create a new `ConfigSnapshotService`. This service will have a method like `createSnapshot()` which fetches all the relevant data (AI model versions from the registry, feature toggle statuses, etc.) and compiles it into a single JSON object.
3.  **Integration:** Update all `generate-pdf` endpoints in the `core-api`. Before generating the PDF, they must call the `ConfigSnapshotService` to create and save a snapshot. The ID of the snapshot should be stamped onto the PDF footer for traceability.

---

## **Story 9.4: Create "What-If" Scenario Runner**

**As a Salesperson, I want to create a temporary "what-if" scenario for an estimate without overwriting my primary version, so I can explore different options for a client.**

### Acceptance Criteria:

1.  In the Estimation interface, there is a "Create What-If Scenario" button.
2.  This creates a temporary, non-saved clone of the current estimate.
3.  The user can change materials and line items in this scenario. The total cost updates in real-time.
4.  The user can either discard the scenario or choose to save it as a new, official version of the estimate.

### Implementation Tasks & Dev Notes:

1.  **State Management:** This feature will be implemented almost entirely on the frontend. Use Zustand to create a `scenarioStore`.
2.  **UI Logic:** When the "Create What-If" button is clicked, the current estimate data will be deep-cloned into the `scenarioStore`. The UI will then be re-rendered to display and edit the data from this temporary store instead of the primary data.
3.  **Save/Discard:**
    - A "Discard" button will simply clear the `scenarioStore` and re-render the UI with the original data.
    - A "Save as New Version" button will trigger a `POST /sales-cases/{id}/estimates` API call, sending the data from the `scenarioStore` to create a new, official version of the estimate.

---

## **Story 9.5: Create Queued Task Inspector**

**As an Administrator, I want to see a real-time view of all jobs currently in the message queue, so I can monitor the system's workload.**

### Acceptance Criteria:

1.  A new "Queue Inspector" page is available in the Admin panel.
2.  The page shows the number of messages currently in each RabbitMQ queue.
3.  An Admin can see the contents of a message.
4.  An Admin can manually remove a "stuck" message from a queue.

### Implementation Tasks & Dev Notes:

1.  **RabbitMQ Management Plugin:** The most robust way to implement this is to enable the `rabbitmq_management` plugin in our RabbitMQ Docker container. This provides a powerful web UI and a management API out of the box.
2.  **API Wrapper (Optional but Recommended):** In `apps/core-api/`, create a new set of endpoints (e.g., `GET /admin/queues`) that act as a secure proxy to the RabbitMQ Management API. This is more secure than exposing the RabbitMQ API directly.
3.  **UI:** In `apps/web-app`, create the "Queue Inspector" page. It will call the new API endpoints to fetch and display the queue data. Add buttons that call the API to perform actions like deleting a message.

---

## **Story 9.6: Implement Model Performance Comparison Dashboard**

**As an Administrator, I want to see a dashboard comparing the performance of my shadow models against my active models, so I can make data-driven decisions about promoting new AI versions.**

### Acceptance Criteria:

1.  A "Model Performance" dashboard is available in the Admin panel.
2.  The dashboard shows side-by-side metrics (e.g., accuracy, processing time) for the active and shadow models.
3.  The data is sourced from the `shadow_results` table.

### Implementation Tasks & Dev Notes:

1.  **API Endpoint:** In `apps/core-api/`, create a new endpoint `GET /admin/model-performance?modelName=<name>`.
2.  **API Logic:** The endpoint will query the production `results` and `shadow_results` tables, aggregate the data for the requested model, and calculate comparison metrics.
3.  **UI Library:** In `apps/web-app`, install a chart library like `Recharts` or `Chart.js`.
4.  **UI:** Create the "Model Performance" page. It will use the chart library to create visualizations (e.g., bar charts, line graphs) of the performance data fetched from the API.

---

## **Story 9.7: Create Bottleneck Detector**

**As an Administrator, I want the system to automatically detect and alert me to performance bottlenecks in the AI pipeline, so I can proactively address scaling issues.**

### Acceptance Criteria:

1.  The system tracks the time each AI microservice takes to process a job.
2.  A scheduled job analyzes this timing data.
3.  If the average processing time for any service exceeds a predefined threshold, an alert is created.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add a `processing_time_seconds` field to the results tables for each AI microservice.
2.  **Logging:** When an AI worker finishes a job, it will log the time it took.
3.  **Create Service:** Create a new Node.js service `apps/bottleneck-detector` that runs a scheduled cron job.
4.  **Logic:** The service will query the results tables to calculate the average processing time for each service over the last 24 hours. If any average exceeds a configurable threshold, it will create an alert in the `alerts` table.
