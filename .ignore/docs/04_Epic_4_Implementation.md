# Epic 4: Core Project Management & QA - Implementation Details

**Epic Goal:** To build the essential tools for a Project Manager to run a live project, handle change orders (`Aftaleseddel`), and allow QA staff to input their on-site data for QA Reports.

---

## **Story 4.1: Convert "Won" Case to a Project**

**As a Project Manager, I want to officially convert a "Won" Sales Case into an active Project, so that I can begin managing the execution phase.**

### Acceptance Criteria:

1.  A "Convert to Project" button is available on Sales Cases with a "Won" status.
2.  Clicking the button creates a new `Project` record in the database, linked to the original `Sales Case`.
3.  The final `Estimate` from the sales phase is locked and cannot be edited.
4.  The case's status in the unified list changes to "Active Project".

### Implementation Tasks & Dev Notes:

1.  **Frontend Logic:** In the `apps/web-app`'s `SalesCaseView.tsx` component, add a "Convert to Project" button. This button's visibility should be conditional, only appearing if `salesCase.status === 'Won'`.
2.  **API Endpoint:** In `apps/core-api/`, create a new endpoint: `POST /sales-cases/{id}/convert-to-project`. Create a corresponding proxy endpoint in the `bff-api`.
3.  **Core API Logic:** The endpoint will perform the following actions within a single Prisma transaction:
    - Create a new record in the `projects` table, linking it to the `sales_case_id`.
    - Update the `sales_cases` record's status to 'Archived' (or a similar final state).
    - Find the latest `Estimate` associated with the `sales_case_id` and update its status to 'Locked'.
4.  **UI Redirect:** After a successful API response, the frontend will use the Next.js router (`useRouter`) to automatically redirect the user to the newly created project's workspace page (e.g., `/projects/[newProjectId]`).

---

## **Story 4.2: Build the Project Management Workspace**

**As a Project Manager, I want a dedicated workspace for my active projects, so that I can access all the PM tools and see the project's status at a glance.**

### Acceptance Criteria:

1.  Opening an "Active Project" from the list takes the user to a new Project Workspace UI.
2.  The workspace displays key project information (name, client, start date).
3.  The workspace has clear navigation (e.g., tabs) for "Aftaleseddel," "QA," and "Stade."

### Implementation Tasks & Dev Notes:

1.  **Routing:** In `apps/web-app/`, create a new dynamic route and page: `pages/projects/[projectId].tsx`.
2.  **API Endpoint:** In `apps/core-api/`, create a new `GET /projects/{id}` endpoint that fetches all data related to a single active project, including its associated sales case details. Create the proxy endpoint in the `bff-api`.
3.  **UI Layout:** Create a `ProjectWorkspace.tsx` component. Use `react-bootstrap`'s `Tabs` and `Tab` components to create the main navigation for the different modules (`Aftaleseddel`, `QA`, `Stade`).
4.  **Data Display:** The main view of the workspace should display the key project information fetched from the API in a clear header section.

---

## **Story 4.3: Implement the `Aftaleseddel` (Change Order) Module**

**As a Project Manager, I want to create and manage `Aftaleseddel` documents, so that I can formally track and get approval for any extra work.**

### Acceptance Criteria:

1.  From the Project Workspace, a PM can create a new `Aftaleseddel`.
2.  The user can add line items (description, cost) to the document.
3.  The system can generate a professional `Aftaleseddel` PDF for client approval.
4.  The `Aftaleseddel` has its own approval status within the system.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create the `aftalesedler` and `aftaleseddel_items` tables as previously defined. Run `npx prisma migrate dev`.
2.  **API Endpoints:** In `apps/core-api/`, create full CRUD (Create, Read, Update, Delete) endpoints for `/projects/{id}/aftalesedler` and `/aftalesedler/{id}/items`. Create the BFF proxies.
3.  **UI Component:** In `apps/web-app`, create an `AftaleseddelView.tsx` component to be displayed within a tab in the Project Workspace.
4.  **Functionality:** This component will fetch and display a list of all `Aftalesedler` for the project. Implement a Bootstrap Modal form to create/edit an `Aftaleseddel` and its line items.
5.  **PDF Generation:** Add a "Generate PDF" button that calls a new `POST /aftalesedler/{id}/generate-pdf` endpoint. This will use the same Puppeteer-based PDF generation logic as the `Tilbud` quote.

---

## **Story 4.4: Implement the QA Data Entry Module**

**As a QA Staff member, I want a simple interface to log my on-site data, so that project actuals can be tracked accurately.**

### Acceptance Criteria:

1.  From the Project Workspace, a user with QA permissions can access the QA module.
2.  The interface is designed with a "touch-first" approach for tablet use.
3.  The user can input key data points, such as actual materials used and `m²` completed, and upload site photos.
4.  All submitted QA data is saved and linked to the project.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create the `qa_entries`, `qa_material_usage`, and `qa_photos` tables. Run `npx prisma migrate dev`.
2.  **API Endpoints:** In `apps/core-api/`, create new endpoints for creating `qa_entries`, logging material usage, and uploading `qa_photos` to MinIO.
3.  **UI Component:** In `apps/web-app`, create a `QAView.tsx` component.
4.  **Touch-First Design:** This component's CSS must be designed with large buttons, simple controls, and high contrast, following our "touch-first" design principle. Use Bootstrap's responsive grid and utility classes to ensure a good mobile/tablet experience.
5.  **Functionality:** Implement a simple form for QA data entry and a file upload component for photos. Ensure photos are correctly linked to the QA entry.

---

## **Story 4.5: Generate QA Report PDF**

**As a Project Manager, I want to generate a formal QA Report from the collected data, so that I can provide the client with project updates.**

### Acceptance Criteria:

1.  From the Project Workspace, a PM can generate a QA Report PDF.
2.  The report summarizes all the data entered by the QA staff for a given period.
3.  The report includes any photos uploaded by the QA staff.

### Implementation Tasks & Dev Notes:

1.  **API Endpoint:** In `apps/core-api/`, create a new endpoint `GET /projects/{id}/qa-report`.
2.  **API Logic:** The endpoint logic will fetch all `qa_entries`, `qa_material_usage`, and `qa_photos` for the project within a specified date range.
3.  **PDF Generation:** Create a new HTML template for the QA Report. Use Puppeteer to populate this template with the fetched data (including rendering the images) and return the resulting PDF to the user for download.
