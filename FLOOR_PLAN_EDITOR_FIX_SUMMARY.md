# Critical Issue #3 Fix: Floor Plan Editor Real Document Integration

## Issue Description
The Floor Plan Editor was using hardcoded sample data instead of fetching real documents from the API. This fix implements proper integration with the existing document system.

## Changes Made

### 1. API Enhancement (/apps/api/src/routes/documents.ts)
- ✅ Added new endpoint: `GET /api/documents/:id/image`
- ✅ Serves processed document images via presigned MinIO URLs
- ✅ Handles documents with AI processing results
- ✅ Proper error handling for missing images

### 2. Frontend Proxy Route (/apps/web/app/api/proxy/documents/route.ts)
- ✅ Created proxy endpoint: `GET /api/proxy/documents?caseId=X`
- ✅ Supports both project and lead case IDs
- ✅ Transforms API responses to include AI results
- ✅ Generates proper image URLs for floor plan backgrounds
- ✅ Handles empty states and errors gracefully

### 3. Shared Type Definitions (/libs/shared/types/src/index.ts)
- ✅ Added `RoomData` interface for floor plan rooms
- ✅ Added `DetectedObject` interface for AI-detected elements
- ✅ Added `FloorPlanAIResults` interface for AI processing results
- ✅ Extended `FloorPlanDocument` interface with AI data and image URLs

### 4. Floor Plan Workspace Component (/apps/web/components/floor-plan-editor/FloorPlanWorkspace.tsx)
- ✅ Removed hardcoded sample data (lines 145-206)
- ✅ Implemented real document fetching from API
- ✅ Added proper loading states for documents
- ✅ Added empty state UI for cases with no documents
- ✅ Proper error handling and user feedback
- ✅ Used shared types for consistency

### 5. Test Coverage
- ✅ Created comprehensive tests for proxy route (/apps/web/app/api/proxy/documents/route.test.ts)
- ✅ Created tests for new image endpoint (/apps/api/src/routes/documents.image.test.ts)

## Key Features Implemented

### Real Document Integration
- Floor Plan Editor now fetches actual documents from the database
- Supports both project-based and lead-based cases
- Proper case ID parsing (e.g., "project-proj_001", "lead-lead_001")

### AI Results Integration
- Displays real AI processing results when available
- Shows room detection data (area, type, coordinates)
- Shows detected objects (doors, windows, fixtures)
- Confidence scores for AI predictions

### Image Handling
- Serves processed floor plan images from MinIO storage
- Generates proper URLs for document backgrounds
- Handles missing or unprocessed images gracefully

### User Experience
- Loading states while fetching documents
- Empty state UI when no documents exist
- Error handling with user-friendly messages
- Maintains existing floor plan editing functionality

## API Endpoints

### New Endpoints
1. `GET /api/documents/:id/image` - Serves processed document images
2. `GET /api/proxy/documents?caseId=X` - Frontend proxy for document fetching

### Existing Endpoints Used
- `GET /api/projects/:projectId/documents` - Fetch project documents

## Document Structure

### Expected Metadata Format
```json
{
  "aiResults": {
    "roomCount": 5,
    "totalArea": 120.5,
    "confidence": 87,
    "rooms": [
      {
        "id": "room1",
        "name": "Living Room",
        "type": "LIVING_ROOM",
        "area": 35.2,
        "points": [{"x": 100, "y": 100}, ...],
        "confidence": 92,
        "color": "#4CAF50"
      }
    ],
    "objects": [
      {
        "id": "door1",
        "type": "door",
        "bbox": {"x": 200, "y": 250, "width": 80, "height": 10},
        "confidence": 78
      }
    ]
  },
  "processedImagePath": "path/to/processed/image.jpg"
}
```

## Testing

### Manual Testing Steps
1. Navigate to a case with documents: `/dashboard/cases/project-proj_001/workspace/floor-plans`
2. Verify documents are loaded from API (check Network tab)
3. For cases with no documents, verify empty state is shown
4. For documents with AI results, verify floor plan data displays correctly

### Automated Tests
- Proxy route tests cover all scenarios (success, empty, errors)
- Image endpoint tests ensure proper error handling
- Type safety enforced with shared interfaces

## Migration Notes

### Backward Compatibility
- Existing floor plan functionality preserved
- Graceful handling of documents without AI results
- Maintains support for manual floor plan editing

### Database Requirements
- Documents should have `metadata` field with `aiResults` structure
- Processed images should be stored in MinIO with path in metadata
- No schema changes required - uses existing Document model

## Security Considerations
- Image URLs use presigned MinIO URLs (1-hour expiration)
- Case ID validation prevents unauthorized access
- Proper error handling prevents information leakage

## Performance Optimizations
- Document fetching only when needed
- Image URLs generated on-demand
- Proper loading states prevent UI blocking
- Efficient data transformation

## Future Enhancements
- Add document status filtering (COMPLETED only)
- Implement real-time updates when documents are processed
- Add document upload directly from floor plan editor
- Cache processed AI results for faster loading

## Files Modified
- `/apps/api/src/routes/documents.ts` - Added image endpoint
- `/apps/web/app/api/proxy/documents/route.ts` - New proxy route
- `/libs/shared/types/src/index.ts` - Extended type definitions
- `/apps/web/components/floor-plan-editor/FloorPlanWorkspace.tsx` - Real data integration

## Files Created
- `/apps/web/app/api/proxy/documents/route.test.ts` - Proxy tests
- `/apps/api/src/routes/documents.image.test.ts` - Image endpoint tests

The Floor Plan Editor now successfully integrates with real document data while maintaining all existing functionality and providing proper error handling and user feedback.