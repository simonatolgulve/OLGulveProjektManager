# OLGulve Project Manager - Project Overview

## Purpose
OLGulve Project Manager is a flooring project management system that handles:
- Lead management and sales pipeline
- Document processing and AI analysis
- Floor plan editing and estimation
- Quote generation and pricing
- Project workflow management

## Tech Stack
- **Frontend**: Next.js 15 with React 19, TypeScript, Bootstrap 5
- **Backend**: Express.js with TypeScript, Prisma ORM
- **Database**: PostgreSQL with Prisma
- **Authentication**: NextAuth.js v5 beta
- **Infrastructure**: Docker, Nginx, RabbitMQ
- **AI Services**: Python workers for document processing
- **PDF Processing**: Puppeteer, pdfjs-dist, react-pdf
- **Canvas Editing**: Konva.js, Fabric.js for floor plans
- **Testing**: Jest, Playwright, React Testing Library

## Architecture
- NX monorepo with apps/web and apps/api
- Microservices architecture with separate AI services
- BFF (Backend for Frontend) pattern with proxy endpoints
- Event-driven architecture with RabbitMQ