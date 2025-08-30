# Epic 3: Interactive Estimation & Quote Generation - Implementation Details

**Epic Goal:** Create the high-performance interactive floor plan editor, the estimation interface for applying pricebooks, and the final `Tilbud` (Quote) PDF generation.

---

## **Story 3.1: Implement Interactive Editing**

**As a Salesperson, I want to edit the AI's output on the floor plan, so that I can correct any mistakes and ensure 100% accuracy.**

### Acceptance Criteria:

1.  A user can select a room polygon in the Plan Viewer and resize its boundaries.
2.  The `m²` for the edited room must update in real-time on the UI.
3.  A user can delete an incorrectly identified door or window.
4.  A user can add a new, missing room by manually tracing its boundaries.
5.  All user edits are successfully saved to the database.

### Implementation Tasks & Dev Notes:

1.  **Install Canvas Library:**
    - In `apps/web-app/`, install a robust canvas library like `Fabric.js` or `Konva.js` and its React wrapper. `Fabric.js` is recommended for its powerful object model.
2.  **Refactor Plan Viewer:**
    - Refactor the `PlanViewer.tsx` component to use a `fabric.Canvas`.
    - Load the floor plan image as the static background of the canvas.
    - When room and object data is fetched, create `fabric.Polygon` and `fabric.Rect` objects and add them to the canvas instead of SVGs. Ensure objects are configured to be selectable and movable.
3.  **Enable Editing Controls:**
    - Enable the built-in corner controls for the `fabric.Polygon` objects to allow resizing.
    - Add a "Delete" button to the properties panel that appears when an object is selected. This button will call `canvas.remove(canvas.getActiveObject())`.
4.  **Implement Drawing Mode:**
    - Add a "Draw Room" button to the editor's toolbar.
    - When clicked, this tool will listen for a series of clicks on the canvas, creating a new `fabric.Polygon` from the clicked points.
5.  **Create API Endpoints:**
    - In `apps/core-api/`, create `PUT /rooms/{id}`, `DELETE /detected-objects/{id}`, and `POST /rooms` endpoints.
6.  **Event Handling & API Calls:**
    - Add event listeners to the `fabric.Canvas` for `object:modified`, `object:removed`, and when a new polygon is completed.
    - These event handlers will trigger API calls to the appropriate endpoints to save the changes to the database.
    - **Crucially, these API calls must be debounced** (e.g., using a 500ms delay) to prevent overwhelming the server with requests while a user is actively dragging or resizing an object.
7.  **Real-time `m²` Update:**
    - On the `object:modified` event for a room polygon, recalculate its area on the frontend and update the value in the properties panel instantly. This provides the real-time feedback required by the acceptance criteria.

---

## **Story 3.2: Build the Estimation Interface**

**As a Salesperson, I want to apply costs from a pricebook to the measured rooms, so that I can calculate the project's base price.**

### Acceptance Criteria:

1.  A new "Estimation" UI is created in the project workspace.
2.  The UI displays a list of all rooms and their final, corrected `m²`.
3.  For each room, a user can select subfloor systems from the project-specific pricebook.
4.  The system calculates and displays the subtotal for each room and a running grand total for the project.

### Implementation Tasks & Dev Notes:

1.  **Data Model:**
    - Create the `pricebook_items` and `room_specifications` tables in `schema.prisma` as defined in our final data model.
2.  **Create UI Component:**
    - In `apps/web-app`, create a new `EstimationView.tsx` component. This will be a new tab in the Project Workspace.
3.  **Create API Endpoints:**
    - In `apps/core-api/`, create `GET /estimates/{id}/rooms` to fetch all rooms for an estimate.
    - Create `GET /pricebook-items` to fetch all available materials.
    - Create `POST /room-specifications` to link a material to a room (creating a layer).
4.  **UI Table:**
    - The `EstimationView` will render a table of all rooms. Each room will be a row.
5.  **Multi-Select Component:**
    - For each room row, add a multi-select dropdown component (e.g., using `react-select`). This dropdown will be populated with the items from the pricebook.
6.  **Event Handling:**
    - When a user adds or removes a material layer from a room using the multi-select, an API call will be made to the `POST /room-specifications` endpoint to save the change.
7.  **Real-time Calculation:**
    - The frontend will calculate the subtotal for each room ( `area_sqm` \* `sum of layer prices`) and the grand total in real-time as the user makes changes. Use a state management library like Zustand to manage the running totals.

---

## **Story 3.3: Add Manual Line Items to Quote**

**As a Salesperson, I want to add manual line items, adjustments, or discounts to a quote, so that I can account for costs not related to area.**

### Acceptance Criteria:

1.  The Estimation interface has a feature to add, edit, and delete manual line items.
2.  Each line item has a description and a price (positive or negative).
3.  Manual line items are correctly included in the grand total calculation.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add an `estimate_line_items` table to `schema.prisma`, linked to the `estimates` table, with `description` and `price` fields.
2.  **API Endpoints:** In `apps/core-api/`, create full CRUD endpoints for `/estimates/{id}/line-items`.
3.  **UI Component:** Create a `ManualLineItems.tsx` component within the `EstimationView`.
4.  **UI Form & List:** The component will have a simple form to add a new item and a list to display the existing items with edit and delete buttons.
5.  **State Management:** The list of line items will be managed in a local state (e.g., using Zustand) that is synchronized with the backend.
6.  **Totaling:** The grand total calculation in the `EstimationView` will be updated to include the sum of the manual line items from the state store.

---

## **Story 3.4: Generate `Tilbud` (Quote) PDF**

**As a Salesperson, I want to generate a professional `Tilbud` (Quote) PDF, so that I can send it to the client.**

### Acceptance Criteria:

1.  A "Generate Tilbud" button is available in the Estimation interface.
2.  Clicking the button generates a PDF document that can be downloaded.
3.  The PDF includes all project details, room breakdowns with costs, manual line items, and the final total.
4.  The PDF follows a professional Danish template.

### Implementation Tasks & Dev Notes:

1.  **Install PDF Library:** In `apps/core-api/`, install `Puppeteer`.
2.  **Create API Endpoint:** Create a new endpoint: `POST /estimates/{id}/generate-quote`.
3.  **HTML Template:**
    - Create a well-structured HTML file with placeholders for data (e.g., `{{client_name}}`, `{{total_cost}}`). This template will live within the `core-api` app.
    - Style the template with CSS to match the professional Danish format required.
4.  **Endpoint Logic:**
    - The endpoint will fetch all the necessary data for the estimate (case details, rooms, specifications, line items).
    - It will read the HTML template file.
    - It will use a simple templating engine (like replacing the `{{placeholders}}`) to inject the data into the HTML.
    - It will use Puppeteer to launch a headless browser, set the content to the generated HTML, and print the page to a PDF buffer.
5.  **File Download:**
    - The API will return the PDF buffer with the correct `Content-Type` header (`application/pdf`).
    - The BFF will stream this response to the frontend.
    - The frontend `fetch` call will handle the response as a blob and trigger a browser download for the user.
