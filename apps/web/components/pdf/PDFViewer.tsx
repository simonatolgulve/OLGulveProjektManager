'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

// Set up PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.js`;

interface PDFViewerProps {
  /** URL or file path for the PDF document */
  file: string;
  /** Initial zoom level (default: 1.0) */
  initialZoom?: number;
  /** CSS class name for styling */
  className?: string;
  /** Callback when PDF loads successfully */
  onLoadSuccess?: (info: { numPages: number }) => void;
  /** Callback when PDF fails to load */
  onLoadError?: (error: Error) => void;
}

export const PDFViewer: React.FC<PDFViewerProps> = ({
  file,
  initialZoom = 1.0,
  className = '',
  onLoadSuccess,
  onLoadError
}) => {
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [scale, setScale] = useState<number>(initialZoom);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  
  // Pan state
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  
  const containerRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<HTMLDivElement>(null);

  // Zoom limits
  const MIN_ZOOM = 0.5;
  const MAX_ZOOM = 3.0;
  const ZOOM_STEP = 0.25;

  const handleDocumentLoadSuccess = useCallback(({ numPages: pages }: { numPages: number }) => {
    setNumPages(pages);
    setIsLoading(false);
    setError(null);
    onLoadSuccess?.({ numPages: pages });
  }, [onLoadSuccess]);

  const handleDocumentLoadError = useCallback((error: Error) => {
    setIsLoading(false);
    setError('Failed to load PDF document');
    onLoadError?.(error);
  }, [onLoadError]);

  // Zoom controls
  const zoomIn = useCallback(() => {
    setScale(prev => Math.min(prev + ZOOM_STEP, MAX_ZOOM));
  }, []);

  const zoomOut = useCallback(() => {
    setScale(prev => Math.max(prev - ZOOM_STEP, MIN_ZOOM));
  }, []);

  const resetZoom = useCallback(() => {
    setScale(1.0);
    setPanOffset({ x: 0, y: 0 });
  }, []);

  // Page navigation
  const goToNextPage = useCallback(() => {
    setCurrentPage(prev => Math.min(prev + 1, numPages));
  }, [numPages]);

  const goToPreviousPage = useCallback(() => {
    setCurrentPage(prev => Math.max(prev - 1, 1));
  }, []);

  // Pan functionality
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (scale > 1.0) {
      setIsPanning(true);
      setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
    }
  }, [scale, panOffset]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (isPanning && scale > 1.0) {
      setPanOffset({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
    }
  }, [isPanning, dragStart, scale]);

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowLeft':
        case 'PageUp':
          e.preventDefault();
          goToPreviousPage();
          break;
        case 'ArrowRight':
        case 'PageDown':
          e.preventDefault();
          goToNextPage();
          break;
        case '+':
        case '=':
          e.preventDefault();
          zoomIn();
          break;
        case '-':
          e.preventDefault();
          zoomOut();
          break;
        case '0':
          e.preventDefault();
          resetZoom();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToPreviousPage, goToNextPage, zoomIn, zoomOut, resetZoom]);

  return (
    <div 
      className={`pdf-viewer ${className}`}
      style={{ 
        display: 'flex', 
        flexDirection: 'column', 
        height: '100%',
        overflow: 'hidden'
      }}
    >
      {/* Controls */}
      <div 
        style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          padding: '8px 16px',
          borderBottom: '1px solid #e0e0e0',
          backgroundColor: '#f5f5f5'
        }}
      >
        {/* Page Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={goToPreviousPage}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            style={{
              padding: '4px 8px',
              border: '1px solid #ccc',
              backgroundColor: currentPage <= 1 ? '#f0f0f0' : '#fff',
              cursor: currentPage <= 1 ? 'not-allowed' : 'pointer'
            }}
          >
            ←
          </button>
          <span aria-live="polite">
            Page {currentPage} of {numPages}
          </span>
          <button
            onClick={goToNextPage}
            disabled={currentPage >= numPages}
            aria-label="Next page"
            style={{
              padding: '4px 8px',
              border: '1px solid #ccc',
              backgroundColor: currentPage >= numPages ? '#f0f0f0' : '#fff',
              cursor: currentPage >= numPages ? 'not-allowed' : 'pointer'
            }}
          >
            →
          </button>
        </div>

        {/* Zoom Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={zoomOut}
            disabled={scale <= MIN_ZOOM}
            aria-label="Zoom out"
            style={{
              padding: '4px 8px',
              border: '1px solid #ccc',
              backgroundColor: scale <= MIN_ZOOM ? '#f0f0f0' : '#fff',
              cursor: scale <= MIN_ZOOM ? 'not-allowed' : 'pointer'
            }}
          >
            −
          </button>
          <span style={{ minWidth: '60px', textAlign: 'center' }}>
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={zoomIn}
            disabled={scale >= MAX_ZOOM}
            aria-label="Zoom in"
            style={{
              padding: '4px 8px',
              border: '1px solid #ccc',
              backgroundColor: scale >= MAX_ZOOM ? '#f0f0f0' : '#fff',
              cursor: scale >= MAX_ZOOM ? 'not-allowed' : 'pointer'
            }}
          >
            +
          </button>
          <button
            onClick={resetZoom}
            aria-label="Reset zoom"
            style={{
              padding: '4px 8px',
              border: '1px solid #ccc',
              backgroundColor: '#fff',
              cursor: 'pointer'
            }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* PDF Content */}
      <div 
        ref={containerRef}
        style={{ 
          flex: 1, 
          overflow: 'auto',
          position: 'relative',
          cursor: scale > 1.0 ? (isPanning ? 'grabbing' : 'grab') : 'default'
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {isLoading && (
          <div 
            style={{ 
              display: 'flex', 
              justifyContent: 'center', 
              alignItems: 'center', 
              height: '200px' 
            }}
          >
            Loading PDF...
          </div>
        )}

        {error && (
          <div 
            style={{ 
              display: 'flex', 
              justifyContent: 'center', 
              alignItems: 'center', 
              height: '200px',
              color: 'red'
            }}
          >
            Error: {error}
          </div>
        )}

        {!isLoading && !error && (
          <div
            ref={documentRef}
            style={{
              transform: `translate(${panOffset.x}px, ${panOffset.y}px)`,
              display: 'flex',
              justifyContent: 'center',
              padding: '16px'
            }}
          >
            <Document
              file={file}
              onLoadSuccess={handleDocumentLoadSuccess}
              onLoadError={handleDocumentLoadError}
              loading=""
            >
              <Page
                pageNumber={currentPage}
                scale={scale}
                renderAnnotationLayer={false}
                renderTextLayer={false}
              />
            </Document>
          </div>
        )}
      </div>
    </div>
  );
};

export default PDFViewer;