# OL Gulve Sales & Project Manager Platform Product Requirements Document (PRD)

## Goals and Background Context

### Goals

The primary goals of this project are to:

- **Increase Operational Efficiency:** Reduce time spent on manual data entry and calculations for quotes, project management, and QA.
- **Improve Estimation Accuracy:** Leverage AI to create more accurate and consistent sales quotes (`Tilbud`), targeting a `m²` calculation accuracy of over 98%.
- **Centralize Project Data:** Create a single source of truth for all project information, from initial lead to final invoice, eliminating reliance on disconnected spreadsheets and lists.
- **Enhance Business Intelligence:** Establish a foundation for tracking KPIs and analyzing historical data to improve future bidding and project planning.
- **Ensure System Stability & Security:** Build a stable, secure, and maintainable platform through robust features like daily data backups, immutable audit logs, health checks, and configurable feature toggles.

### Background Context

This project addresses the operational inefficiencies and potential for error in OL Gulve's current project lifecycle, which relies on disconnected manual tools like Excel and Microsoft Lists. By creating a custom, centralized platform with a bespoke AI processing engine, the solution aims to automate floor plan analysis and quote generation. This will provide a single source of truth from sales to project management and ensure data integrity through a robust, human-in-the-loop workflow.

### Change Log

| Date       | Version | Description                                   | Author    |
| ---------- | ------- | --------------------------------------------- | --------- |
| 2025-08-13 | 1.0     | Initial PRD draft created from Project Brief. | John (PM) |

---

## Requirements

### Functional

- **FR1:** The system must provide an interface for creating and managing sales leads.
- **FR2:** Users must be able to create a project and upload PDF floor plans and Danish work descriptions in a single step.
- **FR3:** The system's AI pipeline must process uploaded floor plans to identify and measure rooms, doors, and windows.
- **FR4:** The system's AI pipeline must analyze floor plans and work descriptions to identify subfloor types by reading legends, text labels (OCR), and visual patterns.
- **FR5:** The system must provide a fast and interactive web interface for users to visually review, edit, and correct the AI's output on the floor plan.
- **FR6:** The system must provide an estimation interface where a user can review AI-processed measurements, apply costs from a pricebook, and add manual line items before generating the final `Tilbud`.
- **FR7:** The system must generate a professional `Tilbud` (Quote) PDF document based on the processed project data.
- **FR8:** The system must provide a "Low-Confidence Inbox" to queue AI results that fall below a configurable threshold for mandatory human review.
- **FR9:** For large batches of low-confidence items, the system must support a "batch review" workflow where a user corrects a sample, and the AI uses these corrections to reprocess the rest of the batch.
- **FR10:** The system's in-app editor must be comprehensive enough to eliminate any need for post-export editing of documents.

### Non-Functional

- **NFR1:** Key features, particularly new or experimental AI modules, must be "toggleable" (able to be enabled/disabled) by an Administrator.
- **NFR2:** The system must provide health checks and monitor processing queue capacity to prevent overload.
- **NFR3:** All platform data (database, user files) must be backed up daily, with a 14-day retention policy.
- **NFR4:** All UI interactions within the floor plan editor, such as resizing a room, must complete and update the screen in under 200 milliseconds on a standard office computer.
- **NFR5:** The AI pipeline for floor plan processing must use locally-runnable, not cloud-based, models.
- **NFR6:** The system must generate immutable (WORM) audit logs for key events to meet legal and compliance needs.
- **NFR7:** The system's m² calculations must achieve a >98% accuracy target.
- **NFR8:** Any final financial or contractual approval must be an explicit user action (e.g., a button click) and cannot be performed by a conversational AI command.
- **NFR9:** The system must support a global pricebook that is copied to each project upon creation. The project-specific copy can then be modified without affecting the master pricebook.

---

## User Interface Design Goals

### Overall UX Vision

The user experience will be clean, fast, and data-driven, designed for efficiency for an expert internal audience. The primary focus is on workflow acceleration and clarity, not on decorative UI. The interface will be guided by a principle of "Progressive Disclosure," showing essential information by default while allowing expert users to access data-dense views on demand.

### Key Interaction Paradigms

- **Direct Manipulation:** The core of the application will be the interactive floor plan editor, where users can directly click, drag, resize, and modify the AI's output.
- **Data-Dense Views:** Modules like the Sales Leads dashboard and Estimation interface will use clear, dense tables and forms to present information efficiently.
- **Keyboard Shortcuts:** To support power users, key actions should be accessible via keyboard shortcuts.
- **Conversational Interface (Long-Term):** The UI should be designed to eventually accommodate the conversational AI assistant for navigation and commands.

### Core Screens and Views (for MVP)

- **Sales Lead Dashboard:** A list or Kanban-style view of all active sales leads.
- **Project Workspace:** The main dashboard for a single project, providing access to all its documents and the floor plan editor.
- **Floor Plan Editor:** The interactive canvas for viewing and correcting AI-processed floor plans.
- **Estimation & Quoting Interface:** The screen where a user applies the pricebook and adds line items to prepare the `Tilbud`.
- **Low-Confidence Inbox:** The dedicated queue for reviewing items flagged by the AI.

### Accessibility

The platform will adhere to **WCAG 2.1 AA** standards to ensure it is usable by all employees.

### Branding

The interface will follow standard OL Gulve branding guidelines for logos, colors, and typography.

### Target Device and Platforms

The platform will be a responsive web application. The core office-based modules will be designed with a "desktop-first" approach for mouse and keyboard use. Any future modules intended for on-site use (e.g., QA data entry) will be designed with a "touch-first" approach, featuring larger touch targets and high-contrast visuals.

---

## Technical Assumptions

### Repository Structure: Monorepo with Nx

We will use a single "monorepo" to house the code for both the frontend user interface and the backend AI services. We will use **Nx** as our monorepo management tool to enforce a clean architecture and efficiently manage build and test pipelines.

- **Rationale:** This approach simplifies development by making it easy to share code between the frontend and backend and provides robust tooling to manage the complexity of a multi-application repository.

### Service Architecture: Serverless with Cold Start Mitigation

The backend, particularly the AI processing pipeline, will be built using a serverless architecture (e.g., AWS Lambda, Google Cloud Functions).

- **Rationale:** A serverless approach is highly cost-effective and scalable for the project's event-driven workloads. To ensure a responsive UI, the Architect must include a **"keep-warm" strategy for any user-facing API functions** to mitigate potential "cold start" delays.

### Testing Requirements: Phased Testing Pyramid

We will implement a comprehensive testing strategy. For the initial rapid prototype, development will focus on comprehensive **Unit and Integration tests** to ensure a strong quality baseline. A full suite of **End-to-End (E2E) tests will be built out as a "fast follow"** immediately after the prototype is validated.

- **Rationale:** This multi-layered approach balances the need for high quality with the speed required for a rapid prototype, ensuring the most critical tests are built first.

### Additional Technical Assumptions and Requests

- The AI processing pipeline must use **locally-runnable models** (YOLOv8, SAM, etc.) and not cloud-based AI APIs.
- The frontend will be built with **Bootstrap 5**.

---

## Epic List

- **Epic 1: Foundation & Sales Lead Management**

  - **Goal:** Establish the core technical foundation (Nx Monorepo, serverless infrastructure) and deliver the complete Sales Lead Management module to replace the existing Microsoft Lists process.

- **Epic 2: Core AI Processing Pipeline & Review**

  - **Goal:** Build the end-to-end AI pipeline that can accept an uploaded floor plan, process it through the various AI models, and present the results in a basic viewer and the "Low-Confidence Inbox."

- **Epic 3: Interactive Estimation & Quote Generation**
  - **Goal:** Create the high-performance interactive floor plan editor, the estimation interface for applying pricebooks, and the final `Tilbud` (Quote) PDF generation.

---

## Epic 1: Foundation & Sales Lead Management

**Epic Goal:** The goal of this epic is to establish the complete technical foundation for the project, including the monorepo structure, core libraries, and initial serverless infrastructure. Concurrently, we will build the first piece of user-facing functionality: a complete, self-contained module for creating and managing sales leads, which will validate our core architectural patterns and deliver immediate value by replacing the existing Microsoft Lists process.

#### Story 1.1: Bootstrap Application & Create First Lead API

As a Developer, I want to bootstrap the application and create a single, working API endpoint, so that I can prove the end-to-end technical stack is viable.

- **Acceptance Criteria:**
  1. An Nx monorepo is created with a backend API package.
  2. The API can successfully connect to and query a database.
  3. A `/leads` POST endpoint is created that accepts data for a new lead and saves it to the database.
  4. The successful creation of a new lead can be verified by checking the database.

#### Story 1.2: Build UI for User Login & Lead Creation/Viewing

As a Salesperson, I want to log in and use a web form to create and view leads, so that I can start tracking my sales pipeline in the system.

- **Acceptance Criteria:**
  1. A user can log in via a login screen to access the application.
  2. An authenticated user can access a "Sales Leads" dashboard that contains a "New Lead" button.
  3. The "New Lead" form successfully calls the API from Story 1.1 to create a new lead.
  4. The dashboard fetches and displays a list of all leads from the database.

#### Story 1.3: Add Lead Editing & Status Updates

As a Salesperson, I want to update an existing lead's information and status, so that I can maintain an accurate sales pipeline.

- **Acceptance Criteria:**
  1. From the lead list, a user can select a lead to open its details for editing.
  2. The user can change the lead's information and its status (e.g., New, Contacted, Won, Lost).
  3. Saving the changes successfully updates the lead in the database and is reflected in the list view.

#### Story 1.4: Harden Foundation & Finalize CI/CD

As a Developer, I want to finalize the foundational setup, so that the application is secure, stable, and ready for future features.

- **Acceptance Criteria:**
  1. A full CI/CD pipeline is configured to automatically test and deploy changes to a development environment.
  2. The user authentication system is made robust and secure for production use.
  3. Core shared libraries and configurations are finalized and documented.

---

## Epic 2: Core AI Processing Pipeline & Review

**Epic Goal:** Build the end-to-end AI pipeline that can accept an uploaded floor plan, process it through the various AI models, and present the results in a basic viewer and the "Low-Confidence Inbox."

#### Story 2.1: File Upload & Basic Plan Viewer UI

As a Salesperson, I want to upload a PDF and view it in the app, so that I can confirm it's ready for processing.

- **Acceptance Criteria:**
  1. An authenticated user can upload a multi-page PDF to a project.
  2. The system converts the PDF to images and displays them in a pannable and zoomable web viewer.
  3. The viewer UI is established as the main canvas for all subsequent AI results.

#### Story 2.2: Implement & Display Room Segmentation

As a Salesperson, I want to see the AI's detected room boundaries overlaid on my plan, so that I can get the first and most important piece of analysis.

- **Acceptance Criteria:**
  1. The room segmentation AI model is integrated into the backend processing pipeline.
  2. After a plan is processed, the detected room polygons are fetched and displayed as clickable overlays in the Plan Viewer.
  3. Clicking a room polygon displays its calculated `m²`.

#### Story 2.3: Implement & Display Door & Window Detection

As a Salesperson, I want to see detected doors and windows, so I can verify the AI is correctly identifying openings.

- **Acceptance Criteria:**
  1. The door and window detection AI model is integrated into the backend pipeline.
  2. Detected doors and windows are displayed as distinct icons or overlays in the Plan Viewer.

#### Story 2.4: Implement OCR & Synthesize All AI Data

As a System, I want to run OCR and synthesize all AI data, so that a complete, unified analysis of the plan is available.

- **Acceptance Criteria:**
  1. The OCR model is integrated to extract text and labels from the plan.
  2. A backend process is created that links OCR'd text to the correct segmented rooms.
  3. A confidence score is calculated for all linked data.
  4. The final, unified data structure is saved to the database.

#### Story 2.5: Display Final Data & Build Low-Confidence Inbox

As a Salesperson, I want to see the final room labels and have a dedicated inbox for items needing review, so I can efficiently check the AI's work.

- **Acceptance Criteria:**
  1. The Plan Viewer is updated to display the final, synthesized room labels (e.g., "Living Room - 25.4 m²").
  2. A new "Low-Confidence Inbox" UI is created that lists all items below the confidence threshold.
  3. Clicking an item in the inbox highlights the corresponding item in the Plan Viewer.

---

## Epic 3: Interactive Estimation & Quote Generation

**Epic Goal:** Create the high-performance interactive floor plan editor, the estimation interface for applying pricebooks, and the final `Tilbud` (Quote) PDF generation.

#### Story 3.1: Implement Interactive Editing

As a Salesperson, I want to edit the AI's output on the floor plan, so that I can correct any mistakes and ensure 100% accuracy.

- **Acceptance Criteria:**
  1. A user can select a room polygon in the Plan Viewer and resize its boundaries.
  2. The `m²` for the edited room must update in real-time on the UI.
  3. A user can delete an incorrectly identified door or window.
  4. A user can add a new, missing room by manually tracing its boundaries.
  5. All user edits are successfully saved to the database.

#### Story 3.2: Build the Estimation Interface

As a Salesperson, I want to apply costs from a pricebook to the measured rooms, so that I can calculate the project's base price.

- **Acceptance Criteria:**
  1. A new "Estimation" UI is created in the project workspace.
  2. The UI displays a list of all rooms and their final, corrected `m²`.
  3. For each room, a user can select a subfloor system from the project-specific pricebook.
  4. The system calculates and displays the subtotal for each room and a running grand total for the project.

#### Story 3.3: Add Manual Line Items to Quote

As a Salesperson, I want to add manual line items, adjustments, or discounts to a quote, so that I can account for costs not related to area.

- **Acceptance Criteria:**
  1. The Estimation interface has a feature to add, edit, and delete manual line items.
  2. Each line item must have at least a description and a price (positive or negative).
  3. Manual line items are correctly included in the grand total calculation.

#### Story 3.4: Generate `Tilbud` (Quote) PDF

As a Salesperson, I want to generate a professional `Tilbud` (Quote) PDF, so that I can send it to the client.

- **Acceptance Criteria:**
  1. A "Generate Tilbud" button is available in the Estimation interface.
  2. Clicking the button generates a PDF document that can be downloaded.
  3. The PDF includes all relevant project details, room breakdowns with costs, manual line items, and the final total.
  4. The PDF follows a professional Danish template and includes the appropriate watermarks if it's a draft.

---

## Checklist Results Report

### Executive Summary

- **Overall PRD Completeness:** 100%
- **MVP Scope Appropriateness:** Just Right
- **Readiness for Architecture Phase:** Ready
- **Critical Issues:** None

### Category Analysis

| Category                         | Status  | Critical Issues |
| -------------------------------- | ------- | --------------- |
| 1. Problem Definition & Context  | ✅ PASS | None            |
| 2. MVP Scope Definition          | ✅ PASS | None            |
| 3. User Experience Requirements  | ✅ PASS | None            |
| 4. Functional Requirements       | ✅ PASS | None            |
| 5. Non-Functional Requirements   | ✅ PASS | None            |
| 6. Epic & Story Structure        | ✅ PASS | None            |
| 7. Technical Guidance            | ✅ PASS | None            |
| 8. Cross-Functional Requirements | ✅ PASS | None            |
| 9. Clarity & Communication       | ✅ PASS | None            |
