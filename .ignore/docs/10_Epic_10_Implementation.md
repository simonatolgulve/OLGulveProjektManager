# Epic 10: Strategic Growth & Automation - Implementation Details

**Epic Goal:** To implement advanced automation and intelligent features that provide a strategic advantage by leveraging the platform's collected data.

---

## **Story 10.1: Implement Adaptive Scheduling AI**

**As a Planner, I want the system to suggest an optimized crew and pump schedule, so that I can reduce travel time and maximize resource utilization.**

### Acceptance Criteria:

1.  The system can generate a proposed schedule for crews and equipment based on a list of active projects and their locations.
2.  The proposed schedule minimizes travel time and avoids resource conflicts.
3.  The Planner can view the optimized schedule on a calendar or Gantt chart, make manual adjustments, and confirm it.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create new tables: `crews`, `equipment`, `project_locations` (with lat/long), and `schedules`. Run `npx prisma migrate dev`.
2.  **Create Microservice:** Use Nx to generate a new Python app: `apps/ai-workers/scheduler`.
3.  **AI Logic:**
    - The service will use a library like **Google's OR-Tools** to model this as a Vehicle Routing Problem (VRP).
    - It will fetch all active projects, their locations, required crew/equipment, and time estimates from the `core-api`.
    - It will solve the VRP to produce an optimized route and schedule for each crew/piece of equipment.
4.  **API Endpoints:** In `apps/core-api/`, create `POST /schedule/generate` to trigger a scheduling job and `GET /schedule` to fetch the confirmed schedule.
5.  **UI:**
    - In `apps/web-app`, create a new "Master Schedule" page.
    - Use a library like `FullCalendar` or a Gantt chart library to display the schedule.
    - The UI will allow the Planner to drag and drop to make manual adjustments and then click a "Confirm Schedule" button, which calls a `POST /schedule/confirm` endpoint.

---

## **Story 10.2: Implement Auto-Generation of Method Statements**

**As a Project Manager, I want the system to auto-generate a draft "Method Statement" document, so I can save time on project paperwork.**

### Acceptance Criteria:

1.  From the Project Workspace, a user can trigger the generation of a Method Statement.
2.  The system pulls all relevant project data (materials, m², special requirements) into a predefined template.
3.  The output is a downloadable `.docx` or `.pdf` file.

### Implementation Tasks & Dev Notes:

1.  **Template Creation:** Create a standard Method Statement template in `.docx` format with placeholders (e.g., `{{project_name}}`, `{{list_of_materials}}`).
2.  **API Endpoint:** In `apps/core-api/`, create a new endpoint `GET /projects/{id}/generate-method-statement`.
3.  **API Logic:**
    - The endpoint will fetch all required data for the project.
    - Use a library like `docxtemplater` to programmatically fill in the `.docx` template with the fetched data.
4.  **File Download:** The API will return the generated `.docx` file for the user to download.

---

## **Story 10.3: Implement Predictive Risk Alerts**

**As a Project Manager, I want to be alerted to potential project delays or cost overruns early, so that I can take corrective action.**

### Acceptance Criteria:

1.  A nightly job analyzes active projects for deviations from the plan (e.g., material usage vs. estimate).
2.  If a project's cost or timeline is trending to exceed the budget/deadline by a configurable threshold, an alert is created.
3.  The alert is displayed to the assigned PM on their dashboard.

### Implementation Tasks & Dev Notes:

1.  **Create Service:** Create a new Node.js service `apps/risk-analyzer` that runs a scheduled cron job.
2.  **Logic:** The service will:
    - Fetch all active projects.
    - For each project, compare the actuals (from `qa_material_usage` and `time_entries`) against the original `Estimate`.
    - If the current burn rate suggests the project will exceed its budget, an alert is created.
3.  **Data Model:** In `schema.prisma`, create an `alerts` table with fields for `project_id`, `user_id`, `message`, and `severity`.
4.  **UI:** Create a new "Alerts" widget on the main dashboard (`/`) that displays any active alerts for the logged-in user.

---

## **Story 10.4: Implement Compliance Lock Checklists**

**As an Administrator, I want to create mandatory checklists for compliance (e.g., BR18), so I can ensure all required steps are completed before a project can be closed.**

### Acceptance Criteria:

1.  An Admin can create checklist templates with a series of required items.
2.  A checklist can be attached to a project, creating a unique copy for that project.
3.  A Project Manager cannot move a project to "Completed" status until all items on the attached checklist are marked as complete.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create `checklist_templates` and `project_checklists` tables.
2.  **Admin UI:** Create a new "Checklist Templates" page in the Admin section for managing the templates.
3.  **Project UI:** In the Project Workspace, add a "Checklists" tab. A PM can attach a template here and check off items.
4.  **API Logic:** Update the `PUT /projects/{id}` endpoint. If a user tries to set the status to 'Completed', the API must first check if there are any incomplete checklists attached to the project. If so, it will return an error.

---

## **Story 10.5: Implement Geo-Tagged Photos for QA**

**As a QA Staff member, I want my uploaded photos to be automatically geo-tagged, so we have a precise record of where and when the photo was taken.**

### Acceptance Criteria:

1.  When uploading a QA photo from a mobile device, the web app requests permission to access location data.
2.  If permission is granted, the photo's latitude and longitude are saved with the photo record.
3.  The location is displayed on a map next to the photo in the QA view.

### Implementation Tasks & Dev Notes:

1.  **Frontend Logic:** In the `QAView.tsx` component, update the photo upload logic. Before the upload, use the browser's **`navigator.geolocation.getCurrentPosition()`** API to get the user's coordinates.
2.  **API:** Update the `POST /qa-entries/{id}/photos` endpoint to accept optional `latitude` and `longitude` fields.
3.  **Data Model:** Add `latitude` and `longitude` fields (Decimal) to the `qa_photos` table.
4.  **UI:** In the QA view, next to each photo that has coordinates, use a library like `react-leaflet` to display a small map with a pin at the photo's location.

---

## **Story 10.6: Implement Cost Driver Analysis**

**As a Project Manager, I want to see an analysis of what drives costs on my projects, so I can identify areas for improvement.**

### Acceptance Criteria:

1.  A new "Cost Analysis" report is available in the Project Workspace.
2.  The report shows a breakdown of costs by category (e.g., Materials, Labor).
3.  The report visualizes the data, for example, with a pie chart.

### Implementation Tasks & Dev Notes:

1.  **API Endpoint:** In `apps/core-api/`, create a new endpoint `GET /projects/{id}/cost-analysis`.
2.  **API Logic:** This endpoint will perform the same data aggregation as the `Stade` sheet but will group the costs into distinct categories.
3.  **UI Library:** In `apps/web-app`, install a chart library like `Recharts`.
4.  **UI:** Create a new "Cost Analysis" page that fetches data from the API and uses `Recharts` to display it as a pie chart and a summary table.

---

## **Story 10.7: Implement Client Profile Performance Dashboard**

**As a Salesperson, I want to see a performance profile for a client, so I can understand their historical profitability and project patterns.**

### Acceptance Criteria:

1.  A new "Client Performance" dashboard is available.
2.  A user can select a client and see a summary of all their past projects.
3.  The dashboard shows aggregated metrics like total revenue, average project profitability, and most commonly used materials.

### Implementation Tasks & Dev Notes:

1.  **API Endpoint:** In `apps/core-api/`, create a new endpoint `GET /reports/client-performance?clientName=<name>`.
2.  **API Logic:** This endpoint will perform a complex query to find all projects for a given client and aggregate the financial and material data across all of them.
3.  **UI:** Create a new "Client Performance" page. It will have a dropdown to select a client. On selection, it will call the API and display the aggregated metrics and charts.

---

## **Story 10.8: Implement Tender Intake Pipeline from Email**

**As a Salesperson, I want the system to automatically watch an email inbox for new tenders, so that leads are created automatically.**

### Acceptance Criteria:

1.  The system can connect to a specified email inbox (e.g., via IMAP).
2.  When a new email with attachments arrives from a whitelisted sender, a new `SalesCase` is created in a "Draft" state.
3.  The email attachments are automatically uploaded to the new case.
4.  The assigned salesperson is notified.

### Implementation Tasks & Dev Notes:

1.  **Create Service:** Create a new Node.js service `apps/tender-intake` that runs as a persistent background process.
2.  **Email Logic:** Use a library like `imap-simple` or `Nodemailer`'s IMAP capabilities to connect to and poll the specified email inbox.
3.  **Workflow:**
    - When a new email is found, check the sender against a whitelist.
    - If the sender is valid, call the `core-api`'s `POST /sales-cases` endpoint to create the new `SalesCase`.
    - Download the email attachments and use the `core-api`'s file upload endpoint to add them to the new case.
    - Create an in-app notification for the sales team.
4.  **Admin UI:** Create an admin page for configuring the inbox connection details (server, username, password) and the sender whitelist.
