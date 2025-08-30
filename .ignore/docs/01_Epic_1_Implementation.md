# Epic 1: Foundation & Sales Lead Management - Implementation Details

**Epic Goal:** To establish the core technical foundation and deliver the complete Sales Lead Management module.

---

## **Story 1.1: Bootstrap Application & Create First Lead API**

**As a Developer, I want to bootstrap the application and create a single, working API endpoint, so that I can prove the end-to-end technical stack is viable.**

### Acceptance Criteria:

1.  An Nx monorepo is created with backend API packages.
2.  The API can successfully connect to the PostgreSQL database.
3.  A `POST /sales-cases` endpoint is created that accepts lead data and saves it.
4.  The new lead can be verified by directly checking the database.

### Implementation Tasks & Dev Notes:

1.  **Initialize Workspace:**

    - Execute `npx create-nx-workspace ol-gulve-platform`.
    - Choose the "apps" preset to create an empty monorepo.

2.  **Generate Applications:**

    - Navigate into the project directory.
    - Run `nx g @nx/next:app web-app` to generate the Next.js frontend.
    - Run `nx g @nx/express:app bff-api` to generate the BFF API.
    - Run `nx g @nx/express:app core-api` to generate the Core Business API.

3.  **Setup Docker & Database:**

    - In `infra/docker/`, create a `docker-compose.yml` file.
    - Define services for `postgres`, `pgbouncer`, and `minio` based on the versions in the Tech Stack.
    - Run `docker-compose up -d` to start the infrastructure.

4.  **Setup Prisma ORM:**

    - In the `apps/core-api/` directory, run `npx prisma init --datasource-provider postgresql`.
    - Update the `.env` file with the correct PostgreSQL connection string (pointing to PgBouncer).
    - In `prisma/schema.prisma`, define the `User`, `Role`, and `SalesCase` models from our final Data Model.
    - Run `npx prisma migrate dev --name init-sales-case` to apply the schema to the database.

5.  **Create API Endpoint:**

    - In `apps/core-api/src/main.ts`, create an Express route for `POST /sales-cases`.
    - This route should accept a JSON body.

6.  **Implement Endpoint Logic:**

    - Create a shared library `libs/shared/types` for the `NewSalesCase` data transfer object (DTO).
    - Use `zod` to validate the incoming request body against the `NewSalesCase` schema.
    - If validation passes, instantiate the Prisma Client and use `prisma.salesCase.create()` to save the new record.
    - Return the newly created record with a `201 Created` status.

7.  **Testing:**
    - Use an API client (e.g., Postman) to send a `POST` request with valid JSON to `http://localhost:3000/api/sales-cases` (or the correct port).
    - Connect to the PostgreSQL container and run `SELECT * FROM "sales_cases";` to verify the record was created.

---

## **Story 1.2: Build UI for User Login & Lead Creation/Viewing**

**As a Salesperson, I want to log in and use a web form to create and view leads, so that I can start tracking my sales pipeline in the system.**

### Acceptance Criteria:

1.  A user can log in via a login screen.
2.  An authenticated user can access a "Sales Leads" dashboard with a "New Lead" button.
3.  The "New Lead" form successfully calls the API to create a new lead.
4.  The dashboard fetches and displays a list of all leads.

### Implementation Tasks & Dev Notes:

1.  **Authentication Setup (NextAuth.js):**

    - In `apps/web-app/`, install `next-auth`.
    - Create the dynamic API route `pages/api/auth/[...nextauth].ts`.
    - Configure the `CredentialsProvider` for username/password login.
    - Wrap the main `_app.tsx` with the `<SessionProvider>`.

2.  **Create Login Page:**

    - Create a new page `pages/login.tsx`.
    - Build a simple login form using `react-bootstrap` components.
    - On submit, call the `signIn` function from `next-auth/react`.

3.  **Create BFF Endpoints:**

    - In `apps/bff-api/`, create routes that will proxy requests to the `core-api`.
    - The BFF will extract the JWT from the user's session and pass it to the Core API.
    - Create `GET /sales-cases` and `POST /sales-cases` endpoints in the BFF.

4.  **Protect Routes:**

    - In `apps/web-app/`, create a higher-order component (HOC) or use middleware to check the user's session status on every page load.
    - If the user is not authenticated, redirect them to `/login`.

5.  **Create Dashboard Page:**

    - Create a new page `pages/sales-cases.tsx`.
    - This page will be the main dashboard.

6.  **Create Lead UI:**

    - Build a `NewLeadModal.tsx` React component using `react-bootstrap`'s Modal.
    - The modal will contain a form for creating a new sales case.

7.  **Leads List UI:**

    - Build a `SalesCaseTable.tsx` component.
    - Use a library like `TanStack Table` for data grid functionality, styled with Bootstrap 5.

8.  **API Integration:**
    - Use a data fetching library like `react-query` or `SWR` in the `web-app`.
    - Implement the query to fetch data from `GET /api/bff/sales-cases`.
    - Implement the mutation to send data to `POST /api/bff/sales-cases` from the modal form.

---

## **Story 1.3: Add Lead Editing & Status Updates**

**As a Salesperson, I want to update an existing lead's information and status, so that I can maintain an accurate sales pipeline.**

### Acceptance Criteria:

1.  From the lead list, a user can select a lead to open its details.
2.  The user can change the lead's information and status.
3.  Saving changes updates the lead in the database.

### Implementation Tasks & Dev Notes:

1.  **Dynamic Route:** In `apps/web-app/`, create a dynamic route: `pages/sales-cases/[caseId].tsx`.
2.  **API Endpoints:**
    - In `apps/core-api/`, create `GET /sales-cases/{id}` and `PUT /sales-cases/{id}` endpoints.
    - In `apps/bff-api/`, create corresponding proxy endpoints.
3.  **Data Fetching:** The `[caseId].tsx` page will use the router to get the ID and fetch the specific case's data.
4.  **Edit Form UI:** Create an `EditSalesCaseForm.tsx` component, pre-filled with the fetched data. The status field should be a Bootstrap `<Form.Select>` populated with the valid statuses.
5.  **API Integration:** Implement the mutation to call the `PUT` endpoint when the user saves the form.
6.  **State Management:** After a successful update, the data fetching library's cache must be invalidated for both the list view and the detail view to ensure fresh data is displayed.

---

## **Story 1.4: Harden Foundation & Finalize CI/CD**

**As a Developer, I want to finalize the foundational setup, so that the application is secure, stable, and ready for future features.**

### Acceptance Criteria:

1.  A CI/CD pipeline automatically tests and deploys changes.
2.  The authentication system is robust and secure.
3.  Core shared libraries are finalized and documented.

### Implementation Tasks & Dev Notes:

1.  **CI/CD Workflow:** In `.github/workflows/`, create a `ci.yml` file.
2.  **Workflow Jobs:**
    - **Lint & Test:** Create a job that runs on every push. It will install dependencies, then run `nx run-many --target=lint` and `nx run-many --target=test`.
    - **Build:** Create a job that runs on every merge to `main`. It will build all applications using `nx run-many --target=build`.
3.  **Authentication Hardening:**
    - In the NextAuth.js configuration, ensure JWTs are encrypted and stored in secure, httpOnly cookies.
    - Implement proper password hashing (e.g., bcrypt) in the `CredentialsProvider`.
4.  **Shared Libraries:**
    - Review `libs/shared/types` and ensure all data models used between the frontend and backend are defined there.
    - Create an ADR in `docs/adr/` documenting the decision to use a feature-sliced library structure.
5.  **Documentation:**
    - In the root `README.md`, add detailed instructions for:
      - Prerequisites.
      - How to set up the `.env` file.
      - How to run the application locally using `docker-compose`.
      - A summary of the available `npm` scripts.
