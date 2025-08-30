# Epic 5: Financial Tracking & Reporting - Implementation Details

**Epic Goal:** To build the financial management module, including the `Stade` sheet, `e-regnskab` integration, and invoice triggers.

---

## **Story 5.1: Implement `e-regnskab` CSV Import**

**As an Administrator, I want to import a CSV of hours from `e-regnskab`, so that labor costs can be accurately tracked against projects.**

### Acceptance Criteria:

1.  An import interface is available in the Admin section.
2.  The system can parse a CSV file with a predefined format (e.g., `date`, `user_id`, `project_id`, `hours`).
3.  Imported hours are correctly saved to a new `time_entries` table, linked to the relevant project.
4.  The system handles potential errors in the CSV gracefully (e.g., skips bad rows and reports errors).

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create a `time_entries` table with fields for `date` (DateTime), `hours` (Decimal), `user_id` (Int, FK to User), and `project_id` (Int, FK to Project). Run `npx prisma migrate dev`.
2.  **API Endpoint:** In `apps/core-api/`, create a new endpoint: `POST /admin/import-hours`. This endpoint will accept a `multipart/form-data` file upload.
3.  **CSV Parsing Logic:**
    - Use a robust CSV parsing library like `papaparse` to process the uploaded file.
    - The logic must iterate through each row of the CSV. For each row, it must validate that all required fields are present and that the data types are correct.
    - A `try...catch` block should be used to handle parsing errors.
4.  **Database Insertion:** For each valid row, create a new record in the `time_entries` table using `prisma.timeEntry.create()`. Bundle these creations in a Prisma transaction to ensure all or no valid entries are created.
5.  **Error Reporting:** The API response should include a summary of the import, including `totalRows`, `successfulImports`, and an array of `errors` with the row number and a description of the issue.
6.  **UI:** In `apps/web-app`, create a new "Admin" page with a simple file upload form. After the upload, display the success and error summary from the API response to the user.

---

## **Story 5.2: Build the `Stade` (Economic Overview) Module**

**As a Project Manager, I want to view a real-time `Stade` sheet for my projects, so that I can track financial performance.**

### Acceptance Criteria:

1.  A "Stade" tab is available in the Project Workspace.
2.  The view displays a summary of the contract value (from the final Estimate), approved `Aftalesedler`, and total costs (including imported hours and material usage from QA).
3.  The system calculates and displays the current project variance (income vs. cost).

### Implementation Tasks & Dev Notes:

1.  **Create API Endpoint:** In `apps/core-api/`, create a new `GET /projects/{id}/stade` endpoint.
2.  **API Logic (Data Aggregation):** This is a read-heavy endpoint that needs to perform several complex database queries:
    - Fetch the final, locked `Estimate` linked to the `sales_case`. Sum the value of all rooms and line items to get the `contract_value`.
    - Fetch all `Aftalesedler` for the project with an 'Approved' status. Sum the value of all their line items to get the `extras_value`.
    - Fetch all `qa_material_usage` records. Join with `pricebook_items` to calculate the `total_material_cost`.
    - Fetch all `time_entries`. Join with `users` (which needs a new `hourly_rate` field) to calculate the `total_labor_cost`.
    - Return a JSON object with all these calculated values.
3.  **UI Component:** In `apps/web-app`, create a new `StadeView.tsx` component within the Project Workspace's tabbed interface.
4.  **Data Fetching & Display:**
    - The component will use a data fetching library to call the `GET /projects/{id}/stade` endpoint.
    - Display the results in a clean, table-based format using Bootstrap 5.
    - Include a clear "Variance" calculation (`(contract_value + extras_value) - (total_material_cost + total_labor_cost)`).

---

## **Story 5.3: Implement Pump Report Parsing**

**As a Project Manager, I want to upload Combimix pump reports, so that their data can be automatically extracted and linked to my QA and `Stade` sheets.**

### Acceptance Criteria:

1.  A user can upload a Combimix PDF report to a project's QA section.
2.  A new AI microservice parses the PDF to extract key figures like `m²` and material quantities.
3.  The extracted data is saved and linked to the project's QA entries.
4.  The `Stade` sheet is updated with this new data.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create a `pump_report_entries` table with fields for `date`, `area_sqm`, `material_quantity`, etc., linked to the `qa_entries` table.
2.  **Create Microservice:** Use Nx to generate a new Python app: `apps/ai-workers/pump-report-parser`.
3.  **AI Logic:** This service will use a library like `pdfplumber` or `PyPDF2` to extract text and tabular data from the specific, known format of a Combimix report. This is a parsing task, not a complex CV task.
4.  **Workflow:**
    - In the `QAView.tsx` component, add a new file upload for pump reports.
    - The upload will trigger an async job via RabbitMQ with the job type `pump_report.uploaded`.
    - The `pump-report-parser` service will consume these jobs, download the file from MinIO, parse it, and save the structured data via a new `POST /qa-entries/{id}/pump-report` endpoint in the `core-api`.
5.  **Integration:** The `GET /projects/{id}/stade` endpoint logic will be updated to include data from the new `pump_report_entries` tables in its cost calculations.

---

## **Story 5.4: Implement Invoice Trigger from Stade**

**As a Project Manager, I want to trigger an invoice to be created in our financial system, so that I don't have to manually re-enter data.**

### Acceptance Criteria:

1.  A "Ready for Invoice" button is available on the `Stade` view.
2.  Clicking the button marks the current `Stade` period as "Invoiced".
3.  A notification is sent to the finance department with the required data.
4.  The system prevents a period from being marked for invoice more than once.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add a `status` field to the (to be created) `stade_snapshots` table.
2.  **API Endpoint:** In `core-api`, create a `POST /projects/{id}/stade/trigger-invoice` endpoint.
3.  **Logic:** The endpoint will:
    - Verify that the current period has not already been invoiced.
    - Save a snapshot of the current `Stade` data to a new `stade_snapshots` table with a status of 'Invoiced'.
    - **Note:** For the MVP, this will not integrate with a finance system. Instead, it will send a formatted email to a predefined finance email address.
4.  **Email Service:** Create a new shared library in `libs/shared/` for sending emails (e.g., using `Nodemailer`).
5.  **UI:** Add the "Ready for Invoice" button to the `StadeView.tsx` component. The button should be disabled if the current period has already been invoiced.
