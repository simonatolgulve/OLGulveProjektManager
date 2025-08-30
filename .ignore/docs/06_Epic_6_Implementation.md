# Epic 6: Scaling, Governance & Advanced AI - Implementation Details

**Epic Goal:** To implement features for managing the platform at scale, improving governance, and enhancing the AI's capabilities.

---

## **Story 6.1: Implement Role-Based Field Locking**

**As an Administrator, I want to configure which roles can see or edit specific sensitive fields (e.g., prices), so that I can enforce data security.**

### Acceptance Criteria:

1.  An interface exists in the Admin section to manage field-level permissions per role.
2.  The `core-api`'s Centralized Authorization Service is updated to check these permissions.
3.  The `bff-api` automatically strips out fields from its responses that the user is not permitted to see.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, extend the `Role` model with a `permissions` (JSON) field. This field will store rules like `{ "can_view_price": true, "can_edit_estimate": false }`. Run `npx prisma migrate dev`.
2.  **Admin UI:** In the `apps/web-app`, create a new "Roles & Permissions" page in the Admin section. Build a UI that allows an Admin to edit the JSON permissions for each role in a user-friendly way (e.g., with checkboxes).
3.  **Authorization Logic:** In `apps/core-api/`, update the Centralized Authorization Service. Before any data is returned, it must check the logged-in user's role permissions.
4.  **BFF Logic:** The `bff-api` must be updated to act as the enforcement layer. Before sending a response to the frontend, it will filter the object based on the rules from the Authorization Service, removing any fields the user is not permitted to see. This ensures sensitive data never leaves the backend.

---

## **Story 6.2: Implement AI Version Rollback & Shadow Mode**

**As an Administrator, I want to be able to revert to a previous version of an AI model if a new version is underperforming.**

### Acceptance Criteria:

1.  The system versions each AI model.
2.  An admin interface allows an Administrator to see the version history and performance of each model.
3.  The Administrator can select a previous version and set it as the "active" model for production use.
4.  The system supports "shadow mode," where a new model can process production data without affecting user-facing results.

### Implementation Tasks & Dev Notes:

1.  **Model Registry:** In `schema.prisma`, create a `ai_models` table to act as a model registry, storing `model_name`, `version`, `is_active`, and `is_shadow` flags.
2.  **AI Worker Logic:** The AI worker microservices will be updated to first query the `core-api` to determine which version of a model is "active" before loading it for processing.
3.  **Shadow Mode Logic:** The AI workers will also check for any "shadow" models. If one exists, the worker will run it against the same data _after_ the primary processing is complete and save its results to a separate `shadow_results` table for comparison.
4.  **Admin UI:** In `apps/web-app`, create an "AI Model Management" page in the Admin section. This UI will display a list of all models from the registry and allow an Admin to toggle the `is_active` and `is_shadow` flags.

---

## **Story 6.3: Create AI Training Sandbox**

**As an Administrator, I want an isolated environment to test and experiment with new AI models, so that I can improve them safely.**

### Acceptance Criteria:

1.  There is an isolated sandbox environment for AI experimentation.
2.  The sandbox can use anonymized copies of production data.
3.  An Administrator can run experiments, review metrics, and promote a new model version to production.

### Implementation Tasks & Dev Notes:

1.  **Infrastructure:** This will require a new `docker-compose.sandbox.yml` file that defines a separate, isolated stack of containers for the AI pipeline and a dedicated sandbox database.
2.  **Anonymization Script:** Create a new script in `tools/scripts` that connects to the production database, copies relevant data (e.g., from `documents` and `rooms`), anonymizes any PII (like client names), and inserts it into the sandbox database.
3.  **Admin UI:** Build an "AI Sandbox" page in the Admin section of the `web-app`. This UI will provide a button to trigger the anonymization script.
4.  **Experimentation UI:** The Sandbox UI will allow an admin to upload a new model version, run it against the anonymized dataset, and view a comparison of its performance against the current production model.
5.  **Promotion Logic:** Add a "Promote to Production" button. This action will copy the new model to the production model registry (marked as inactive and in shadow mode by default) and make it available for production use.

---

## **Story 6.4: Implement Multi-Project Dashboard Widgets**

**As a user, I want to see cross-project widgets on my dashboard for things like pending approvals, so I can manage my work more efficiently.**

### Acceptance Criteria:

1.  The main dashboard is widget-based.
2.  A widget is available to show all items awaiting the logged-in user's approval.
3.  Users can rearrange their dashboard layout.

### Implementation Tasks & Dev Notes:

1.  **API Endpoints:** In `apps/core-api/`, create new endpoints to fetch aggregated, cross-project data (e.g., `GET /my-pending-approvals`, `GET /my-active-projects`). These endpoints must be highly optimized.
2.  **UI Library:** In `apps/web-app`, install a library like `react-grid-layout` to create a customizable, drag-and-drop dashboard grid.
3.  **UI Components:** Build individual React components for each widget (e.g., `PendingApprovalsWidget.tsx`, `ActiveProjectsWidget.tsx`). Each widget will be responsible for fetching its own data from the API.
4.  **Persistence:** The user's chosen widget layout and configuration will be saved to a new `dashboard_layout` JSON field on the `users` table.

---

## **Story 6.5: Implement One-Click Stade Re-Export**

**As a Project Manager, I want a single button to re-export an approved Stade sheet with updated data, so I can easily issue corrections.**

### Acceptance Criteria:

1. On an approved `Stade` view, a "Re-export as v2" button is visible.
2. Clicking the button archives the old Stade and generates a new version with the latest data.
3. The new version is clearly marked as a revision (e.g., v2).
4. An audit log entry is created for the re-export action.

- **Implementation Tasks & Dev Notes:**
  1. **API Endpoint:** In `core-api`, create `POST /stade/{id}/re-export`.
  2. **Logic:** The endpoint will archive the existing Stade snapshot, trigger a fresh calculation, save a new snapshot with an incremented version number, and generate the new PDF.
  3. **UI:** Add the "Re-export" button to the `StadeView.tsx` component, visible only for approved Stade sheets.

---

## **Story 6.6: Implement Auto-Tagging for Search**

**As a user, I want projects and documents to be automatically tagged with keywords, so I can find them easily.**

### Acceptance Criteria:

1. When a document is processed, the AI extracts key terms (e.g., "BR18", "Underfloor Heating").
2. These terms are saved as searchable tags linked to the project.
3. The main search functionality can filter projects by these tags.

- **Implementation Tasks & Dev Notes:**
  1. **AI Microservice:** Create a new Python service `apps/ai-workers/tagger` that consumes `document.complete` events.
  2. **AI Logic:** Use a library like `spaCy` for keyword and named-entity recognition on the extracted text.
  3. **Data Model:** Add `tags` and `project_tags` tables to `schema.prisma`.
  4. **UI:** Update the "Sager / Cases" list page with a multi-select filter for tags.

---

## **Story 6.7: Implement Quick Project Compare**

**As a Salesperson, I want to select two projects and see a side-by-side comparison of their key metrics, so I can create better estimates.**

### Acceptance Criteria:

1. In the projects list, a user can select two projects to compare.
2. A comparison view shows key data (total m², cost/m², materials used) side-by-side.
3. The comparison highlights the differences between the two projects.

- **Implementation Tasks & Dev Notes:**
  1. **API Endpoint:** In `core-api`, create `GET /compare?projectA={id}&projectB={id}`.
  2. **UI:** Add checkboxes to the project list. When two are checked, a "Compare" button appears.
  3. **Component:** Create a `ComparisonView.tsx` component (e.g., in a modal) that displays the data from the compare endpoint in a two-column layout.

---

## **Story 6.8: Implement Redaction Preview for Exports**

**As a user, I want to preview any client-facing export and redact internal notes before finalizing the PDF, so I can prevent information leaks.**

### Acceptance Criteria:

1. Before final export, the system presents a preview of the document.
2. The preview highlights any fields identified as "internal-only notes".
3. The user has the option to redact (remove) these highlighted fields before generating the final PDF.

- **Implementation Tasks & Dev Notes:**
  1. **Data Model:** Add an `is_internal` boolean flag to fields like `notes` tables.
  2. **PDF Generation Logic:** Update the Puppeteer PDF generation logic. Add a "preview" mode that renders the HTML with internal notes highlighted (e.g., with a yellow background).
  3. **API:** The `generate-pdf` endpoints will take a new parameter, `redact_internal_notes=true/false`.
  4. **UI:** The "Generate PDF" flow will now be a two-step process: first show the preview, then on confirmation, call the API again with the redaction flag set.

---

## **Story 6.9: Implement Tilbud Expiry Reminder**

**As a Salesperson, I want to be reminded when a `Tilbud` I've sent is about to expire, so I can follow up with the client.**

### Acceptance Criteria:

1. When creating a `Tilbud`, a user can set an optional expiry date.
2. A daily scheduled job checks for quotes expiring within the next 7 days.
3. If an expiring quote is found, an in-app notification is created for the salesperson who owns the case.

- **Implementation Tasks & Dev Notes:**
  1. **Data Model:** Add an `expiry_date` field to the `estimates` table.
  2. **Scheduled Job:** Create a new Node.js service `apps/scheduler` that runs a cron job once per day.
  3. **Logic:** The job will query the database for estimates that meet the expiry criteria.
  4. **Notifications:** For each expiring estimate, the job will create a record in a new `notifications` table. A widget on the user's dashboard will display these notifications.
