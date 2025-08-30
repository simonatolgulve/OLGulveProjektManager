# Epic 11: Hyper-Automation & Collaboration - Implementation Details

**Epic Goal:** To implement features that automate routine tasks and enhance collaboration between team members.

---

## **Story 11.1: Implement Automated Project Closeout Routine**

**As a Project Manager, I want the system to automatically perform a series of closeout tasks when I mark a project as "Completed", so I can save administrative time.**

### Acceptance Criteria:

1.  When a Project's status is set to "Completed", an automated routine is triggered.
2.  The routine generates and saves final versions of all project documents (Stade, QA Reports).
3.  The routine generates a compressed ZIP archive of all project files.
4.  The archive is automatically uploaded to a designated folder in Dropbox.
5.  All project data is marked as "Archived" and becomes read-only in the UI.

### Implementation Tasks & Dev Notes:

1.  **Create Service:** Create a new Node.js service `apps/closeout-service`.
2.  **Workflow:**
    - The `PUT /projects/{id}` endpoint in the `core-api`, when it receives a status of 'Completed', will publish a `project.closeout` message to RabbitMQ.
    - The `closeout-service` will consume this message.
3.  **Logic:** The service will perform a sequence of actions:
    - Call the existing PDF generation endpoints to create final copies of all documents and save them to MinIO.
    - Fetch all files for the project from MinIO, create a ZIP archive in memory using a library like `archiver`.
    - Use the official Dropbox API and a secure API key (from Docker Secrets) to upload the ZIP archive.
    - Update the status of the project and all related data to 'Archived'.
4.  **UI:** The frontend will be updated to make all fields read-only when a project's status is 'Archived'.

---

## **Story 11.2: Create Internal Knowledge Base (KB)**

**As a user, I want a simple, internal knowledge base, so I can find answers to common questions and document best practices.**

### Acceptance Criteria:

1.  A new "Knowledge Base" section is available in the main navigation.
2.  Users can create, edit, and view articles.
3.  Articles support Markdown formatting.
4.  The KB is fully searchable.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create a `kb_articles` table with `title`, `content` (Text), and `author_id` fields. Add a full-text search index to the `content` field.
2.  **API Endpoints:** In `apps/core-api/`, create full CRUD endpoints for `/kb-articles` and a `GET /kb/search?q=<query>` endpoint.
3.  **UI:** In `apps/web-app`, create a new "Knowledge Base" page.
4.  **Editor:** Use a library like `react-markdown` to render the content and a simple editor like `react-simplemde-editor` for creating/editing articles.
5.  **Search:** Implement a search bar that calls the search API and displays the results.

---

## **Story 11.3: Implement Expert Tagging & @mentions**

**As a Project Manager, I want to @mention a colleague in a note, so they are notified and can provide input.**

### Acceptance Criteria:

1.  In any text area (e.g., QA notes, project comments), typing "@" brings up a list of users.
2.  Selecting a user creates a mention.
3.  When the note is saved, the mentioned user receives an in-app notification.

### Implementation Tasks & Dev Notes:

1.  **UI Library:** In `apps/web-app`, use a library like `react-mentions` to handle the UI for the @mention functionality.
2.  **API:** The `core-api` endpoint that saves the text will need to be updated to parse the text, extract the user IDs from the mentions, and create records in the `notifications` table for each mentioned user.
3.  **Backend Logic:** Create a utility function to parse mentions from a string (e.g., using a regular expression).

---

## **Story 11.4: Implement Calendar Sync (Outlook/Google)**

**As a Planner, I want to sync the master project schedule with an external calendar (Outlook/Google), so all stakeholders can see it.**

### Acceptance Criteria:

1.  In the Admin panel, an Admin can authorize the application to access a shared company calendar via OAuth2.
2.  When a project is added to or updated in the master schedule, the event is automatically created or updated in the external calendar.
3.  The calendar event includes key details like the project name and assigned crew.

### Implementation Tasks & Dev Notes:

1.  **Auth Service:** Create a new service `apps/calendar-service` to handle the OAuth2 flow with Google and Microsoft APIs. It will need to securely store the API tokens.
2.  **API:** The `core-api`'s "Confirm Schedule" endpoint will now also publish a `schedule.updated` event to RabbitMQ.
3.  **Integration Logic:** The `calendar-service` will consume these events. It will use the stored tokens to call the relevant calendar API (Google or Microsoft) and create/update the event.

---

## **Story 11.5: Implement Auto-Approval Escalation**

**As an Administrator, I want any approval that has been pending for more than 48 hours to be automatically escalated, so that work is not blocked.**

### Acceptance Criteria:

1.  A daily scheduled job checks for any approvals that have been in a "Pending" state for more than 48 hours.
2.  If an overdue approval is found, a new in-app notification is sent to the approver's manager.
3.  The original approval request is flagged as "Overdue".

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add a `manager_id` field to the `users` table.
2.  **Scheduled Job:** In the `apps/scheduler` service, create a new daily cron job.
3.  **Logic:** The job will query the `pending_approvals` table for any records older than 48 hours.
4.  **Escalation:** For each overdue item, it will find the approver's manager and create a new record in the `notifications` table, addressed to the manager.

---

## **Story 11.6: Implement Daily Compliance Digest**

**As a Project Manager, I want a single daily email digest of all compliance-related items that need my attention, so I don't miss anything important.**

### Acceptance Criteria:

1.  A daily job compiles a list of all items needing a PM's attention (e.g., overdue approvals, incomplete compliance checklists).
2.  The system sends a single, consolidated email to each PM with their personal list of action items.
3.  If a PM has no action items, they do not receive an email.

### Implementation Tasks & Dev Notes:

1.  **Scheduled Job:** In the `apps/scheduler` service, create a new daily cron job.
2.  **Logic:** The job will iterate through all active Project Managers. For each PM, it will query for their specific action items (pending approvals, incomplete checklists, etc.).
3.  **Email Generation:** If a PM has action items, the service will generate a formatted HTML email.
4.  **Email Service:** It will use the shared `libs/shared/email-service` to send the email.

---

## **Story 11.7: Implement Contextual AI Chat Assistant**

**As a user, I want a chat assistant that can answer questions and perform actions for me, so I can work more efficiently.**

### Acceptance Criteria:

1.  A chat widget is available on every page.
2.  A user can ask questions in natural language (e.g., "Find project for Andersen Byg").
3.  The assistant can retrieve information and navigate the user to the correct page.
4.  The assistant can help create drafts (e.g., "Create a Tilbud for project X").

### Implementation Tasks & Dev Notes:

1.  **Create Service:** Create a new Python app `apps/ai-workers/chat-assistant`.
2.  **AI Logic:** This service will use a Large Language Model (LLM) like Llama or Mistral. The core of this service will be a **function calling** or **tool use** agent.
3.  **Tool Definition:** We will define a set of "tools" that the LLM can use. These tools are our existing `core-api` endpoints (e.g., `getSalesCases`, `createEstimate`).
4.  **Workflow:**
    - The frontend chat widget sends the user's text to a new `/chat` endpoint in the `bff-api`.
    - The BFF forwards this to the `chat-assistant` service.
    - The LLM agent processes the text, decides which tool to use, and calls the appropriate `core-api` endpoint.
    - The `core-api` returns JSON data.
    - The LLM agent uses this data to generate a natural language response for the user.
5.  **UI:** Use a library like `react-chatbot-kit` to build the frontend chat interface.
