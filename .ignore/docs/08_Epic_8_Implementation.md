# Epic 8: Platform Governance & CI - Implementation Details

**Epic Goal:** To implement features that provide strong governance over the platform's lifecycle, change management, and reliability tracking.

---

## **Story 8.1: Implement Feature Lifecycle Tracking**

**As an Administrator, I want to track the lifecycle of each feature toggle from idea to deprecation, so I have a clear history of the platform's evolution.**

### Acceptance Criteria:

1.  Each feature toggle in the admin panel is linked to a new "lifecycle" status (e.g., 'Idea', 'In Development', 'Beta', 'Production', 'Deprecated').
2.  The system automatically logs when a feature's status changes.
3.  An interface allows viewing the history of any given feature.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create a `feature_toggles` table with fields for `name`, `status` (Enum), and `description`. Create a `feature_toggle_history` table to log status changes, linked to the `feature_toggles` table. Run `npx prisma migrate dev`.
2.  **API Endpoints:** In `apps/core-api/`, create CRUD endpoints for `/admin/feature-toggles`. The `PUT` endpoint, when changing the status, must also create a new entry in the `feature_toggle_history` table.
3.  **Admin UI:** In `apps/web-app`, create a new "Feature Lifecycle" page in the Admin section.
4.  **UI Functionality:**
    - Display a table of all feature toggles.
    - Allow an Admin to change the status of a toggle via a dropdown menu.
    - Provide a "View History" button for each feature that opens a modal displaying its lifecycle history from the `feature_toggle_history` table.

---

## **Story 8.2: Create Automated Release-Notes Dashboard**

**As a Project Manager, I want to see a dashboard of all features that have been recently deployed, so I can easily compile release notes.**

### Acceptance Criteria:

1.  A new "Release Notes" dashboard is available.
2.  The dashboard shows a list of all feature toggles that have been moved to 'Production' status within a selected date range.
3.  The view includes the feature's description and the date it was enabled.

### Implementation Tasks & Dev Notes:

1.  **API Endpoint:** In `apps/core-api/`, create a new endpoint `GET /reports/release-notes?startDate=<date>&endDate=<date>`.
2.  **API Logic:** The endpoint will query the `feature_toggle_history` table, looking for entries where `new_status` is 'Production' and the timestamp is within the provided date range.
3.  **UI:** In `apps/web-app`, create a new "Release Notes" page. Add two date picker inputs and a "Generate" button.
4.  **Data Display:** When the user clicks "Generate," the page will call the API and display the results in a clean, easy-to-copy format.

---

## **Story 8.3: Implement Change Freeze Mode**

**As an Administrator, I want to enable a "Change Freeze" mode, so I can prevent any non-emergency deployments during critical business periods.**

### Acceptance Criteria:

1.  A global "Change Freeze" toggle is available in the Admin panel.
2.  When enabled, the CI/CD deployment pipeline is blocked for all non-hotfix branches.
3.  A clear banner is displayed at the top of the application, informing users that a change freeze is active.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create a `global_settings` table to store system-wide configurations like `is_change_freeze_active` (Boolean).
2.  **API Endpoint:** In `apps/core-api/`, create a `PUT /admin/settings` endpoint to toggle this value.
3.  **CI/CD Integration:**
    - At the very beginning of the deployment job in the GitHub Actions workflow (`ci.yml`), add a new step.
    - This step will make an API call to a new, public-facing (but secured with a secret key) `GET /settings` endpoint to check the value of `is_change_freeze_active`.
    - If the value is `true` and the branch is not a `hotfix/*` branch, the workflow will exit with a failure.
4.  **UI:**
    - The `web-app`'s main layout component will fetch the data from the `GET /settings` endpoint on load.
    - If the freeze is active, it will render a prominent Bootstrap `Alert` banner at the top of every page.

---

## **Story 8.4: Implement Second-Admin Approval for Major Toggles**

**As an Administrator, I want to require a second Admin's approval before a major feature can be enabled in production, so we have a safeguard against accidental changes.**

### Acceptance Criteria:

1.  In the feature toggle settings, an Admin can mark a feature as "Requires Second Approval".
2.  When another Admin tries to enable this feature, the change is moved to a "Pending Approval" state.
3.  A notification is sent to all other Admins.
4.  The feature is only enabled after a second, different Admin approves the change.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** Add a `requires_second_approval` (Boolean) flag to the `feature_toggles` table. Create a new `pending_approvals` table.
2.  **API Logic:** Update the `PUT /admin/feature-toggles/{id}` endpoint. If the toggle requires second approval, instead of changing the status directly, it will create a record in the `pending_approvals` table.
3.  **Approval Endpoint:** Create a new endpoint `POST /admin/pending-approvals/{id}/approve`. This endpoint will verify that the approving Admin is not the same user who initiated the change. If valid, it will apply the feature toggle change and delete the pending approval record.
4.  **UI:** The "Feature Lifecycle" page will be updated to show features in a "Pending Approval" state. For these features, other Admins will see an "Approve" button.

---

## **Story 8.5: Create Uptime & SLA Tracker**

**As an Administrator, I want a dashboard that tracks our system's uptime and measures it against our internal SLA, so I can report on reliability.**

### Acceptance Criteria:

1.  The system has a health check endpoint that can be monitored by an external uptime service.
2.  The dashboard displays the system's uptime percentage for the last 7, 30, and 90 days.
3.  The dashboard shows whether the uptime is meeting the defined SLA (e.g., 99.9%).

### Implementation Tasks & Dev Notes:

1.  **Health Check Endpoint:** In `apps/core-api/`, create a `GET /health` endpoint. This endpoint should perform a quick check to ensure it can connect to the database and message queue. It should return a `200 OK` if healthy.
2.  **Uptime Monitoring:** This will be implemented using an external service (e.g., UptimeRobot, Pingdom). The service will be configured to ping the `/health` endpoint every 5 minutes.
3.  **API Integration:** Create a new Node.js service `apps/uptime-importer` that runs daily. It will use the uptime service's API to fetch the uptime data for the previous day and save it to a new `uptime_metrics` table.
4.  **UI:** Create a new "Uptime & SLA" dashboard in the Admin section that queries the `uptime_metrics` table and displays the data with clear visuals.

---

## **Story 8.6: Implement Full Automated Regression Testing**

**As a QA Specialist, I want our full suite of E2E tests to run automatically on a staging environment before every production release, so I can prevent regressions.**

### Acceptance Criteria:

1.  The CI/CD pipeline is updated with a new "staging" environment.
2.  After a successful build on the `develop` branch, the application is automatically deployed to the staging server.
3.  The full Playwright E2E test suite is then automatically run against this staging environment.
4.  A merge to the `main` branch (for production deployment) is blocked if any E2E tests fail.

### Implementation Tasks & Dev Notes:

1.  **Infrastructure:** Provision a dedicated staging server environment, identical to production.
2.  **CI/CD Workflow:** In `ci.yml`, add a new `deploy-staging` job that triggers on pushes to the `develop` branch.
3.  **E2E Test Job:** Create a new `e2e-test` job that `needs` the `deploy-staging` job to complete successfully. This job will install Playwright and then run the test suite against the staging server's URL.
4.  **Branch Protection Rules:** In GitHub, configure branch protection rules for the `main` branch. Require that the `e2e-test` job from the `develop` branch workflow must pass before a pull request can be merged.

---

## **Story 8.7: Create Alert Routing Rules Engine**

**As an Administrator, I want to create rules to route different types of system alerts to different channels, so the right people are notified.**

### Acceptance Criteria:

1.  An Admin can create routing rules (e.g., "If alert severity is 'critical', send an email to the on-call team").
2.  The system supports different notification channels (e.g., Email, In-App Notification).
3.  When an alert is created, the rules engine determines where to send the notification.

### Implementation Tasks & Dev Notes:

1.  **Data Model:** In `schema.prisma`, create an `alert_routing_rules` table.
2.  **Rules Engine Service:** In `apps/core-api/`, create a new `AlertRouter` service.
3.  **Integration:** Every part of the system that creates an alert (e.g., the Integrity Checker, Uptime Importer) will now call the `AlertRouter` service instead of creating a notification directly.
4.  **Logic:** The `AlertRouter` will fetch all active rules, evaluate them against the incoming alert, and then trigger the appropriate notification actions (e.g., call the Email service, create a record in the `notifications` table).
5.  **Admin UI:** Create a new "Alert Routing" page in the Admin section for managing these rules.
