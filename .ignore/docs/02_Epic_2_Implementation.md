# Epic 2: Core AI Processing Pipeline & Review - Implementation Details

**Epic Goal:** Build the end-to-end AI pipeline that can accept an uploaded floor plan, process it through the various AI models, and present the results in a basic viewer and the "Low-Confidence Inbox."

---

## **Story 2.1: File Upload & Basic Plan Viewer UI**

**As a Salesperson, I want to upload a PDF and view it in the app, so that I can confirm it's ready for processing.**

### Acceptance Criteria:

1.  An authenticated user can upload a multi-page PDF to a project.
2.  The system converts the PDF to images and displays them in a pannable and zoomable web viewer.
3.  The viewer UI is established as the main canvas for all subsequent AI results.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add a `documents` table to the `schema.prisma` file, linking it to the `estimates` table. Include fields for `file_name`, `storage_path`, and a `status` enum (`Uploaded`, `Processing`, `Complete`, `Failed`).
2.  **Frontend Component:** In `apps/web-app`, create a `FileUpload.tsx` component. Use a standard `<input type="file" accept="application/pdf">` styled with Bootstrap.
3.  **Frontend Logic:** On file selection, use the `fetch` API to send a `multipart/form-data` POST request to `/api/bff/estimates/{id}/documents`.
4.  **BFF API:** Create the corresponding endpoint in `apps/bff-api`. It will handle the file stream and proxy the request to the `core-api`.
5.  **Core API Logic:** In `apps/core-api`, the endpoint will:
    - Stream the uploaded PDF directly to a MinIO bucket (e.g., `raw-pdfs`).
    - Create a new record in the `documents` table with the MinIO path and a status of `Uploaded`.
    - Publish a `pdf.uploaded` message to the RabbitMQ queue, containing the `document.id`.
6.  **Pre-Processing Microservice:**
    - Create a new Python service `apps/ai-workers/pre-processor`.
    - This service consumes `pdf.uploaded` messages from RabbitMQ.
    - Upon receiving a job, it downloads the PDF from MinIO, uses a library like `pdf2image` to convert each page to a high-res PNG, and uploads these images back to a different MinIO bucket (e.g., `processed-images`).
    - Finally, it publishes a `images.ready` message to RabbitMQ.
7.  **Viewer Component:**
    - Create a `PlanViewer.tsx` component in `apps/web-app`.
    - It will take a `document.id` as a prop. It fetches the document details from a new `GET /documents/{id}` endpoint, which will include the URLs to the processed images in MinIO.
    - Use a library like `react-zoom-pan-pinch` to render the images in a pannable/zoomable interface.

---

## **Story 2.2: Implement & Display Room Segmentation**

**As a Salesperson, I want to see the AI's detected room boundaries overlaid on my plan, so that I can get the first and most important piece of analysis.**

### Acceptance Criteria:

1.  The room segmentation AI model is integrated into the backend processing pipeline.
2.  Detected room polygons are displayed as clickable overlays in the Plan Viewer.
3.  Clicking a polygon displays its calculated m².

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add a `rooms` table to `schema.prisma` with fields for `document_id`, a `polygon_data` (JSON), and `area_sqm` (Decimal).
2.  **Create Microservice:** Use Nx to generate a new Python app: `apps/ai-workers/segmenter`.
3.  **Message Consumer:** In `segmenter`, implement a RabbitMQ consumer for the `images.ready` message queue.
4.  **AI Logic:**
    - The service will download the relevant images from MinIO.
    - It will process the images with the SAM (Segment Anything Model) to detect room polygons.
    - It will calculate the area of each polygon based on the scale extracted from the document.
    - The results will be formatted as a JSON payload.
5.  **Core API Endpoint:** In `apps/core-api`, create a `POST /documents/{id}/rooms` endpoint to receive and save the room polygon and area data. The AI worker will call this endpoint upon completion.
6.  **Update UI:**
    - In `apps/web-app`, create a `GET /documents/{id}/rooms` endpoint in the BFF/Core API.
    - Update `PlanViewer.tsx` to fetch the room data.
    - Render the polygons as interactive SVG overlays on top of the image canvas.
    - Add a click handler to each SVG polygon that displays its `area_sqm` in a tooltip or the properties panel.

---

## **Story 2.3: Implement & Display Door & Window Detection**

**As a Salesperson, I want to see detected doors and windows, so I can verify the AI is correctly identifying openings.**

### Acceptance Criteria:

1.  The door and window detection AI model is integrated into the backend pipeline.
2.  Detected doors and windows are displayed as distinct icons or overlays in the Plan Viewer.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add a `detected_objects` table to `schema.prisma` with fields for `document_id`, `object_type` (Enum: `Door`, `Window`), and `bounding_box` (JSON).
2.  **Create Microservice:** Use Nx to generate a new Python app: `apps/ai-workers/object-detector`.
3.  **Message Consumer:** In `object-detector`, implement a RabbitMQ consumer for the `images.ready` queue.
4.  **AI Logic:**
    - The service will download images from MinIO.
    - It will process them with the YOLOv8 model to detect doors and windows.
    - Results will be formatted as a JSON payload of bounding boxes.
5.  **Core API Endpoint:** In `apps/core-api`, create a `POST /documents/{id}/objects` endpoint to receive and save the bounding box data.
6.  **Update UI:**
    - In `apps/web-app`, update the BFF/Core API and `PlanViewer.tsx` to fetch the detected object data.
    - Render the objects as distinct, styled rectangles or icons on top of the image canvas.

---

## **Story 2.4: Implement OCR & Synthesize All AI Data**

**As a System, I want to run OCR and synthesize all AI data, so that a complete, unified analysis of the plan is available.**

### Acceptance Criteria:

1.  The OCR model is integrated to extract text and labels from the plan.
2.  A backend process links OCR'd text to the correct segmented rooms.
3.  A confidence score is calculated for all linked data.
4.  The final, unified data is saved to the database.

### Implementation Tasks & Dev Notes:

1.  **Create OCR Microservice:**
    - Create a new Python app: `apps/ai-workers/ocr` that consumes `images.ready` messages.
    - The service uses `EasyOCR` to extract all text blocks with their coordinates and saves them to a new `raw_text` table via a `core-api` endpoint.
2.  **Create Synthesis Service:**
    - Create a new Node.js service: `apps/synthesis-service`.
    - This service will consume `segmentation.complete`, `detection.complete`, and `ocr.complete` events from RabbitMQ.
3.  **Synthesis Logic:**
    - Once all three events are received for a document, the synthesis job begins.
    - It fetches all the raw polygon, object, and text data from the database.
    - It implements geometric "point-in-polygon" logic to determine which text labels belong to which rooms.
    - It calculates a confidence score for each association based on proximity and other heuristics.
4.  **Save & Notify:**
    - The service updates the `rooms` table with the associated `room_name` and confidence score.
    - It updates the `documents` table status to `Complete`.
    - It publishes the final `processing.complete` message to the WebSocket notification service.

---

## **Story 2.5: Display Final Data & Build Low-Confidence Inbox**

**As a Salesperson, I want to see the final room labels and have a dedicated inbox for items needing review, so I can efficiently check the AI's work.**

### Acceptance Criteria:

1.  The Plan Viewer is updated to display the final, synthesized room labels (e.g., "Living Room - 25.4 m²").
2.  A new "Low-Confidence Inbox" UI is created that lists all items below the confidence threshold.
3.  Clicking an item in the inbox highlights the corresponding item in the Plan Viewer.

### Implementation Tasks & Dev Notes:

1.  **Update UI:**
    - Update the `PlanViewer.tsx` component to fetch the updated room data, including the `room_name`.
    - Render the room name and area as a label in the center of each room polygon.
2.  **Create Inbox Page:**
    - Create a new page `pages/inbox.tsx` in the `web-app`.
3.  **Core API Endpoint:**
    - Create a `GET /inbox` endpoint in the `core-api`.
    - The logic will query for any rooms, objects, or other data points with a confidence score below a globally configured threshold, filtered for the currently logged-in user.
4.  **Data Fetching:** The `inbox.tsx` page will fetch data from this endpoint and display it in a table.
5.  **UI Linking:**
    - Each item in the inbox table will be a link (using Next.js's `<Link>` component).
    - The link will navigate to the Plan Viewer for that project (e.g., `/projects/{id}/editor`).
    - The link will include URL query parameters to identify the specific object to highlight (e.g., `?highlight=room_101`).
    - The `PlanViewer.tsx` component will be updated to read these query parameters and apply a distinct visual style (e.g., a bright border) to the highlighted object on load.
