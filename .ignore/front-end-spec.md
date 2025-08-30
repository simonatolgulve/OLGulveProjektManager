Of course. Here is the complete and finalized **UI/UX Specification**.

Please use the "Copy" button in the corner of the text block and save this content as `front-end-spec.md`.

-----

# OL Gulve UI/UX Specification

## Introduction

This document defines the user experience goals, information architecture, user flows, and visual design specifications for the OL Gulve Sales & Project Manager platform's user interface. It serves as the foundation for visual design and frontend development, ensuring a cohesive and user-centered experience.

### Overall UX Goals & Principles

#### Target User Personas & Archetypes

While the platform serves specific roles (Sales, PM, etc.), the design will cater to two primary user archetypes that exist within those roles:

  * **The Veteran User:** An experienced employee who prioritizes speed, data-density, and efficiency.
  * **The New Hire:** A newer employee who requires more guidance, clear workflows, and safeguards to prevent mistakes.

#### Usability Goals

  * **Efficiency:** The design will prioritize speed for expert, daily users.
  * **Clarity:** The interface will be clean and data-driven.
  * **Learnability:** The design will be intuitive for new employees.
  * **Forgiveness:** The system will be designed to prevent critical user errors and make it easy to undo mistakes.

#### Design Principles

1.  **Progressive Disclosure:** Show essential information by default, allowing expert users to access advanced details on demand.
2.  **Desktop-First & Touch-First:** Core office modules will be designed for a desktop/mouse experience. On-site features will be designed for a touch-first tablet experience.
3.  **Direct Manipulation:** The core floor plan editor will allow users to directly click, drag, and modify AI-generated elements.
4.  **Provide Clear and Immediate Feedback:** Every user action will be immediately acknowledged by the UI with a visual cue, making the application feel responsive and trustworthy.

-----

## Information Architecture (IA)

### Site Map / Screen Inventory

This diagram clarifies the distinction between a "Sales Case" and an "Active Project."

```mermaid
graph TD
    A[Login] --> B[Main Dashboard]
    B --> C["Sager / Cases (Unified List)"]
    B --> D[Low-Confidence Inbox]
    B --> E[Admin]

    C -- Select a 'Sales Case' --> F["Workspace for [Case Name]"]
    F --> G[Lead Details]
    F --> H[Tilbud / Estimation]

    C -- Select an 'Active Project' --> F["Workspace for [Project Name]"]
    F --> I[Project Management Tools]
    F --> J[QA Module]
    F --> K[Stade / Economy]

```

### Navigation Structure

  * **Primary Navigation:** Main navigation will be: **Dashboard**, **Sager (Cases)**, **Low-Confidence Inbox**, and **Admin**. The Inbox will default to a personal view, showing only items relevant to the logged-in user.
  * **Unified Case/Project List:** The "Sager" link will take the user to a unified list. Items in the sales phase will be clearly labeled as **"Salgssag" (Sales Case)**. Once a case is won, its status will change, and it will be referred to as a **"Projekt" (Project)**.
  * **Contextual Workspace:** Clicking any item opens its Workspace. The tools and terminology inside the workspace will adapt to its status.

-----

## User Flows

### Lead to Quote Generation

  * **User Goal:** For a Salesperson to take a new sales lead, process their floor plan, and generate an accurate quote (`Tilbud`).
  * **Notifications:** When AI processing is complete, the user will receive an **in-app notification accompanied by an audible sound.**

#### Flow Diagram

```mermaid
graph TD
    A[Start: Main Dashboard] --> B[Navigate to 'Sager/Cases']
    B --> C[Click 'New Sales Case']
    C --> D[Fill in Case Details & Save]
    D --> E[Open Case Workspace]
    E --> F[Upload PDF Floor Plan]
    F --> G((AI Processing...));
    G --> H{Process Status?};
    H -- Success --> I[User Notified In-App w/ Sound]
    H -- Failure --> P[User Notified of Error]
    P --> Q[Admin Alerted for Review]
    I --> J[User Navigates to Personal Inbox]
    J --> K{Items to Review?};
    K -- Yes --> L[Review & Correct Items in Editor];
    K -- No --> M[Navigate to Estimation Interface];
    L --> M;
    M --> N[Apply Pricebook & Add Line Items];
    N --> O[Click 'Generate Tilbud'];
    O --> R[End: Download PDF Quote];
```

-----

## Wireframes & Mockups

### Screen: Project Workspace / Floor Plan Editor

  * **Purpose:** The main interactive screen where a user views, corrects, and manages all the floor plans associated with a single Sales Case or Project.
  * **Conceptual Layout:** The screen will be divided into three main vertical panels, **with the left and right side panels being collapsible** to maximize the canvas area.
      * **1. Left Panel (Tools Panel):** A fixed-position vertical toolbar containing the primary editing tools.
      * **2. Center Panel (Main Canvas):** The largest area of the screen, displaying the currently selected floor plan image with all AI-detected overlays.
      * **3. Right Panel (Details & Data Panel):** A "control center" for the project, organized with **three tabs**:
          * **Tab 1: "Project Summary":** Shows the overall statistics for the *entire* project.
          * **Tab 2: "Floor Plans List":** Lists all floor plans for this project. Clicking a plan loads it into the Main Canvas.
          * **Tab 3: "Selection Properties":** Shows the specific details of any object the user clicks on in the Main Canvas.

-----

## Component Library / Design System

### Design System Approach

The project's frontend will be built using **React** as the primary JavaScript library. To ensure a consistent and accessible UI while accelerating development, we will use the **Bootstrap 5 component library** for styling and layout, via a library like `react-bootstrap`.

### Core Components

We will leverage standard Bootstrap components for Buttons, Forms, Tables, Navigation, Modals, and Alerts, along with an "Advanced Data Grid" for complex data and "Toggle Button Groups" for the editor toolbar.

-----

## Branding & Style Guide

### Visual Identity

The visual identity will be **Modern & Clean**, inspired by the aesthetic of professional SaaS applications like Stripe. The design will be based on the default styles of Bootstrap 5, customized with the following assets:

  * **The official, high-resolution OL Gulve logo file.**
  * **The exact hex code for the primary OL Gulve brand color.**

-----

## Accessibility Requirements

### Compliance Target

The platform will be developed to meet the **Web Content Accessibility Guidelines (WCAG) 2.1 Level AA** standards. This includes requirements for color contrast, keyboard navigation, and screen reader support.

-----

## Responsiveness Strategy

The layout will adapt based on screen size. On **Wide** screens (≥992px), the full three-panel editor will be the default. For the standard **Desktop** breakpoint (≥768px), **we will design an optimized two-panel layout** to maximize the canvas space on smaller laptops. On **Tablet** and **Mobile** screens, the layout will collapse to a single-panel view.

-----

## Animation & Micro-interactions

### Motion Principles

Animations will be used sparingly, be fast and subtle, respect "prefers-reduced-motion," and will not be used on frequently repeated elements inside complex data views to ensure long-term performance.

-----

## Performance Considerations

### Performance Goals

  * **Interaction Response:** All critical UI interactions within the editor must update in **under 200ms**.
  * **Page Load:** The initial application load time should be **under 3 seconds**.
  * **Animation Smoothness:** All animations must maintain a steady **60 frames per second (FPS)**.

-----

## Next Steps

### Immediate Actions

1.  **Finalize & Distribute:** This UI/UX Specification is now complete.
2.  **Visual Design:** The next step for a designer is to create high-fidelity mockups in a tool like Figma based on this specification.
3.  **Handoff to Architect:** This specification will be formally handed over to the Architect to create the detailed **Fullstack Architecture Document**.

### Design Handoff Checklist

  - [x] All user flows documented
  - [x] Component inventory complete
  - [x] Accessibility requirements defined
  - [x] Responsive strategy clear
  - [x] Brand guidelines incorporated
  - [x] Performance goals established
