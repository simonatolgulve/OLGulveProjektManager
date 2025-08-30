Of course. Here is the complete and finalized **Fullstack Architecture Document**.

Please use the "Copy" button in the corner of the text block and save this content as `architecture.md`.

-----

# OL Gulve Fullstack Architecture Document

## Introduction

### Architectural Foundation: Nx-First Approach

The project will be bootstrapped with a **clean Nx Monorepo**. We will then use Nx's generators to add our specific applications:

  * A **Next.js (React)** application for the frontend.
  * A **Node.js serverless** application for the API backend.
  * A dedicated workspace for the **Python-based AI services**.
  * **Rationale:** This Nx-First approach provides maximum flexibility, avoids technical conflicts with our chosen technologies (like Bootstrap 5), and is perfectly suited for our project's multi-language architecture.

### Change Log

| Date       | Version | Description                                              | Author              |
| :--------- | :------ | :------------------------------------------------------- | :------------------ |
| 2025-08-13 | 1.0     | Initial architecture draft created from PRD and UX Spec. | Winston (Architect) |

-----

## High Level Architecture (On-Premise Docker Deployment)

### Technical Summary

The system employs a modern, full-stack architecture based on a TypeScript monorepo managed by **Nx**. The frontend is a **Next.js (React)** application, communicating with a **serverless Node.js backend** via an API. A separate, **Python-based AI pipeline**, architected as a set of independent microservices, runs asynchronously to process floor plans. The entire system is designed to run on a **single on-premise server using Docker**, with workloads logically separated using resource constraints. This architecture is designed for scalability, maintainability, and security.

### High Level Project Diagram

This diagram shows how the different services will run in Docker containers on your internal server.

```mermaid
graph TD
    subgraph "User's Browser"
        A[Next.js Frontend App]
    end

    subgraph "OL Gulve Internal Server (Docker)"
        B[Nginx Reverse Proxy]

        subgraph "Application Containers"
            C[Next.js Container]
            BFF[Web App BFF Container]
            CORE[Core Business API Container]
            W[WebSocket Service Container]
        end

        subgraph "AI Pipeline Microservices"
            F[Python AI Worker(s)]
            M[Message Queue]
        end

        subgraph "Data Tier Containers"
            H[PostgreSQL Database]
            P[PgBouncer (Connection Pooler)]
            S[MinIO Object Storage]
        end
    end

    A -- HTTPS --> B
    B -- / --> C
    B -- /bff-api --> BFF
    BFF -- internal call --> CORE
    A -- WebSocket --> W

    CORE -- To/From --> P --> H
    F -- To/From --> P

    CORE -- Writes Job --> M
    F -- Reads Job --> M

    CORE -- Manages Files via --> S
    F -- Reads File from --> S
```

### Architectural and Design Patterns

  * **Microservices**: The AI pipeline is designed as a set of independent microservices for resilience and scalability.
  * **Backend for Frontend (BFF)**: The `Web App BFF` is tailored specifically to the needs of our Next.js web application.
  * **Event-Driven Architecture**: The AI pipeline is event-driven, using a Message Queue to decouple the upload process from the analysis.
  * **Repository Pattern**: The backend will use the Repository Pattern to abstract data access logic.

-----

## Tech Stack

| Category                 | Technology                   | Version | Purpose & Rationale                                                                   |
| :----------------------- | :--------------------------- | :------ | :------------------------------------------------------------------------------------ |
| **Monorepo**             | Nx                           | 19.x    | Manages our multi-language codebase, enabling efficient builds and code sharing.      |
| **Frontend Framework**   | Next.js (React)              | 14.x    | A powerful React framework for building our fast, server-rendered frontend.           |
| **UI Component Library** | Bootstrap 5                  | 5.3.x   | Provides a robust, accessible set of components to accelerate UI development.         |
| **State Management**     | Zustand                      | 4.x     | A simple, modern, and powerful state management library for React.                    |
| **Backend Framework**    | Node.js w/ Express           | 20.x    | The BFF & Core APIs, written in TypeScript for type safety.                           |
| **AI Services**          | Python                       | 3.11.x  | The language for the AI pipeline, leveraging its extensive ML/CV libraries.           |
| **Database**             | PostgreSQL                   | 16.x    | A powerful, reliable open-source relational database for all application data.        |
| **DB Connection Pooler** | PgBouncer                    | 1.22.x  | Manages database connections efficiently in a containerized environment.              |
| **Database ORM**         | Prisma                       | 5.x     | A modern, type-safe Object-Relational Mapper that simplifies database interactions.   |
| **Authentication**       | NextAuth.js                  | 5.x     | The standard for authentication in Next.js, providing a secure and flexible solution. |
| **Message Queue**        | RabbitMQ                     | 3.13.x  | Manages the asynchronous tasks for the AI pipeline, ensuring reliability.             |
| **File Storage**         | MinIO                        | latest  | A private, on-premise, S3-compatible object storage server.                           |
| **Containerization**     | Docker / Docker Compose      | 26.x    | Our core technology for creating a consistent development and production environment. |
| **Frontend Testing**     | Jest & React Testing Library | 29.x    | The industry standard for unit and integration testing of React components.           |
| **Backend Testing**      | Pytest                       | 8.x     | The standard, powerful testing framework for our Python AI services.                  |
| **E2E Testing**          | Playwright                   | 1.45.x  | A modern framework for end-to-end testing of the entire application flow.             |

-----

## Data Models

### Final MVP Entity Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ ROLE : "has"
    USER ||--|{ SALES_CASE : "owns"
    SALES_CASE }o--|| PROJECT : "becomes"
    SALES_CASE ||--|{ ESTIMATE : "has"
    ESTIMATE ||--|{ DOCUMENT : "contains"
    DOCUMENT ||--|{ ROOM : "contains"
    ROOM }o--o{ ROOM_SPECIFICATION : "has layers"
    PRICEBOOK_ITEM }o--o{ ROOM_SPECIFICATION : "is layer"

    USER { int id; string name; string email; }
    ROLE { int id; string name; }
    SALES_CASE { int id; string case_name; string client_name; string status; }
    PROJECT { int id; int sales_case_id; string project_name; }
    ESTIMATE { int id; int sales_case_id; int version; string status; }
    DOCUMENT { int id; int estimate_id; string file_name; }
    ROOM { int id; int document_id; string room_name; }
    ROOM_SPECIFICATION { int room_id; int pricebook_item_id; }
    PRICEBOOK_ITEM { int id; string item_name; }
```

-----

## Components

  * **Web App BFF & Core Business API**: The two-part Node.js backend that handles user requests and contains the core business logic.
  * **AI Microservices (Python)**: A collection of small, independent services for pre-processing, room segmentation, object detection, OCR, and synthesis.
  * **Real-Time Notification Service**: A WebSocket service for real-time UI updates.
  * **Supporting Services**: The Database (Postgres + PgBouncer), Message Queue (RabbitMQ), and MinIO Object Storage.

-----

## Core Workflows

### Asynchronous AI Microservices Flow

```mermaid
sequenceDiagram
    participant CoreApi as Core Business API
    participant MsgQueue as Message Queue
    participant PreProc as Pre-Processing Svc
    participant AiServices as (Segmentation, Detection, OCR in parallel)
    participant SynthSvc as Synthesis Service
    participant NotifSvc as Notification Svc

    CoreApi->>MsgQueue: Enqueue('new_pdf_job')
    PreProc->>MsgQueue: Dequeue Job
    PreProc->>MsgQueue: Enqueue('image_ready_job')

    par Parallel Processing
        AiServices->>MsgQueue: Dequeue 'image_ready_job'
        AiServices->>CoreApi: Write partial results
        AiServices->>MsgQueue: Enqueue('part_complete_event')
    and
        AiServices->>MsgQueue: Dequeue 'image_ready_job'
        AiServices->>CoreApi: Write partial results
        AiServices->>MsgQueue: Enqueue('part_complete_event')
    and
        AiServices->>MsgQueue: Dequeue 'image_ready_job'
        AiServices->>CoreApi: Write partial results
        AiServices->>MsgQueue: Enqueue('part_complete_event')
    end

    SynthSvc->>MsgQueue: Dequeue (triggered by all parts being complete)
    SynthSvc->>CoreApi: Write final synthesized results
    CoreApi->>NotifSvc: PublishUpdate({status: 'Complete'})

```

-----

## REST API Spec

The API will be defined by an OpenAPI 3.0 specification, including secure endpoints for all CRUD operations, with pagination on all list-based endpoints.

-----

## Database Schema

The database will be created using a PostgreSQL DDL script that includes tables, foreign keys, performance indexes on key columns, and `CHECK` constraints for data integrity. The long-term plan includes a Read Replica for BI workloads.

-----

## Source Tree

The project will use a feature-sliced Nx Monorepo structure to keep the codebase organized and maintainable.

-----

## Infrastructure and Deployment

The application will run on a single on-premise server using Docker, with a design that is stateless to allow for a future move to a high-availability cluster. The deployment process will be automated via a CI/CD pipeline (GitHub Actions) and will include a database migration step and a private Docker Registry.

-----

## Error Handling Strategy

The strategy includes standardized JSON errors, structured JSON logging to a centralized PLG (Promtail, Loki, Grafana) stack, correlation IDs for tracing, and automated sanitization of logs to prevent PII leaks.

-----

## Coding Standards

The standards include automated enforcement of architectural rules via the CI/CD pipeline, a process for documenting decisions with ADRs, and a set of critical, enforceable rules for the AI Coder. An agile architectural review will be held after each major epic.

-----

## Test Strategy

The strategy includes a Phased Testing Pyramid (\>80% code coverage) and a dedicated "AI Model Quality Assurance" process, which uses an evolving "Golden Set" of test data as an automated quality gate for accuracy and performance.

-----

## Security

The strategy uses a multi-layered, defense-in-depth approach, including schema validation on all inputs, a Centralized Authorization Service, secure secrets management with Docker Secrets, automated dependency scanning, and automated log sanitization.
