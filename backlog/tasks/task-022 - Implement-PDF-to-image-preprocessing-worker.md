---
id: task-022
title: Implement PDF to image preprocessing worker
status: Done
assignee: []
created_date: '2025-08-17 19:49'
labels:
  - epic2
  - ai
  - python
  - preprocessing
dependencies: []
priority: high
---

## Description

Build the first AI worker that converts uploaded PDF documents to images using pdf2image and stores them in MinIO for further processing

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 PDF preprocessing worker connects to RabbitMQ pdf.uploaded queue,Worker downloads PDFs from MinIO raw-pdfs bucket,PDF pages are converted to PNG images with proper resolution,Processed images are uploaded to MinIO processed-images bucket,Worker publishes completion message to images.ready queue,Error handling manages corrupted or invalid PDF files,Processing status updates are sent to main API
<!-- AC:END -->
