# AI Room Detection Integration

This document describes the AI room detection integration with the floor plan editor, implementing task-008.02.

## Overview

The AI integration allows the floor plan editor to:

1. **Load AI detection results** from the backend AI pipeline
2. **Convert AI bbox/polygon data** to Konva-compatible shapes
3. **Display AI-detected rooms** with confidence visualization
4. **Allow user interaction** with AI suggestions (accept/reject)
5. **Merge AI results** with manually-drawn rooms

## Architecture

### Core Components

#### 1. `AIToKonvaConverter` (`utils/ai-to-konva-converter.ts`)
**Purpose:** Converts AI detection results to Konva shapes

**Key Features:**
- Converts AI bbox/polygon format to Konva points
- Handles coordinate transformation and scaling
- Maps AI room types to system room types
- Calculates proper areas after scaling
- Validates AI detection data

**Usage:**
```typescript
import { createAIConverter } from './utils/ai-to-konva-converter';

const converter = createAIConverter(
  imageWidth,
  imageHeight, 
  canvasWidth,
  canvasHeight,
  true // center image
);

const rooms = converter.convertRooms(aiDetectionResults);
const objects = converter.convertObjects(aiObjectResults);
```

#### 2. `AIIntegratedFloorPlanEditor` (`AIIntegratedFloorPlanEditor.tsx`)
**Purpose:** Main editor component with full AI integration

**Key Features:**
- Complete floor plan editor with AI features
- Real-time AI confidence visualization
- Interactive accept/reject for low-confidence rooms
- Smart merging of AI and manual data
- Multi-layer visualization controls
- Auto-saving with API integration

#### 3. `AiIntegrationPanel` (`AiIntegrationPanel.tsx`)
**Purpose:** AI control panel (already existed, enhanced)

**Key Features:**
- Trigger AI processing
- View AI statistics
- Configure confidence thresholds
- Review low-confidence detections
- Accept/reject individual rooms

#### 4. `ConfidenceVisualization` (`ConfidenceVisualization.tsx`)
**Purpose:** Visual confidence indicators (already existed)

**Key Features:**
- Color-coded confidence levels
- Confidence badges and labels
- Warning icons for low confidence
- Interactive legend

#### 5. `EnhancedLayerPanel` (`EnhancedLayerPanel.tsx`) 
**Purpose:** Advanced layer controls with AI layers (already existed)

**Key Features:**
- Toggle AI confidence visualization
- Toggle AI overlay layers
- Quick preset views (Layout, Technical, AI Review)
- AI processing status display

## AI Detection Format

The system expects AI results in this format:

```typescript
interface AIDetectionResult {
  id: string;
  roomType: string;  // e.g., "living_room", "bedroom"
  bbox: { 
    x: number; 
    y: number; 
    width: number; 
    height: number; 
  };
  polygon?: { 
    points: [number, number][]; // Optional polygon points
  };
  confidence: number; // 0.0 to 1.0
  area: number;       // Area in original image units
}
```

## Integration Workflow

### 1. AI Processing Trigger
```typescript
const handleTriggerAiProcessing = async () => {
  // POST /api/documents/{documentId}/ai-process
  // Triggers AI pipeline processing
};
```

### 2. Results Conversion
```typescript
const converter = createAIConverter(imageWidth, imageHeight, canvasWidth, canvasHeight);
const convertedRooms = converter.convertRooms(aiResults.rooms);
const convertedObjects = converter.convertObjects(aiResults.objects);
```

### 3. Confidence-Based Processing
- **High confidence (≥80%):** Auto-accepted, immediately added to floor plan
- **Medium confidence (60-79%):** Added with visual indicators
- **Low confidence (<60%):** Requires manual review (accept/reject modal)

### 4. Smart Merging
```typescript
const mergedRooms = mergeRoomData(
  existingManualRooms,
  aiDetectedRooms,
  'merge' // Strategy: 'replace' | 'merge' | 'ai-first'
);
```

### 5. Real-time Visualization
- AI-detected rooms shown with dashed borders (low confidence)
- Confidence badges displayed on rooms
- Color-coded confidence visualization overlay
- Interactive accept/reject buttons for low-confidence rooms

## Usage Examples

### Basic Usage
```tsx
import { AIIntegratedFloorPlanEditor } from './floor-plan-editor';

<AIIntegratedFloorPlanEditor
  documentId="doc_123"
  backgroundImageUrl="/uploads/floorplan.jpg"
  onDataChange={(data) => console.log('Updated:', data)}
/>
```

### Advanced Usage with Initial Data
```tsx
import { AIFloorPlanExample } from './floor-plan-editor';

<AIFloorPlanExample
  documentId="doc_123"
  backgroundImageUrl="/uploads/floorplan.jpg"
  initialData={{
    rooms: existingRooms,
    objects: existingObjects
  }}
/>
```

### Manual Conversion
```tsx
import { AIToKonvaConverter } from './floor-plan-editor/utils/ai-to-konva-converter';

const converter = new AIToKonvaConverter(scale, offsetX, offsetY);
const room = converter.convertRoom(aiDetectionResult);
const validatedRoom = AIToKonvaConverter.validateAIRoom(aiDetectionResult);
```

## API Integration Points

### Required API Endpoints

1. **POST `/api/documents/{documentId}/ai-process`**
   - Triggers AI processing for a document
   - Returns: Processing status

2. **GET `/api/documents/{documentId}/ai-results`**
   - Retrieves AI detection results
   - Returns: `{ rooms: AIDetectionResult[], objects: AIObjectDetection[] }`

3. **PUT `/api/documents/{documentId}/floor-plan`**
   - Saves floor plan data (rooms + objects)
   - Accepts: `{ rooms: RoomData[], objects: DetectedObject[] }`

4. **GET `/api/documents/{documentId}/processed`**
   - Gets processed document with AI results
   - Used by `useFloorPlanApi` hook

## Visual Features

### Confidence Visualization
- **Green (≥80%):** High confidence - solid borders
- **Orange (60-79%):** Medium confidence - normal borders  
- **Red (<60%):** Low confidence - dashed borders + warning icon
- **Gray:** Unknown confidence

### Interactive Elements
- **Accept Button (✓):** Green circle with checkmark
- **Reject Button (✗):** Red circle with X
- **Confidence Badges:** Show percentage on room corner
- **AI Indicators:** Robot icons and "AI" badges

### Layer Controls
- **Base Layers:** Background, Rooms, Objects, Measurements
- **AI Layers:** AI Confidence, AI Overlay
- **Quick Presets:** Layout View, Technical View, AI Review View

## Performance Considerations

1. **Lazy Loading:** AI visualization only renders when enabled
2. **Debounced Saving:** Auto-save with debouncing to avoid excessive API calls
3. **Efficient Re-renders:** React.memo and useCallback for performance
4. **Canvas Optimization:** Konva shape pooling and efficient updates

## Error Handling

- **AI Processing Errors:** Graceful fallback with error messages
- **Invalid Detection Data:** Validation with fallbacks
- **Network Errors:** Retry logic and user feedback
- **Conversion Errors:** Safe defaults and error logging

## Testing Considerations

### Unit Tests
- AI result validation functions
- Coordinate conversion accuracy
- Room type mapping correctness
- Confidence threshold logic

### Integration Tests  
- AI processing workflow
- Data merging strategies
- API error scenarios
- Real-time updates

### Visual Tests
- Confidence visualization rendering
- Interactive element positioning
- Layer toggle functionality
- Responsive behavior

## Future Enhancements

1. **Batch Processing:** Handle multiple documents
2. **Progressive Enhancement:** Incremental AI improvements
3. **User Training:** Allow users to correct AI mistakes for learning
4. **Advanced Filtering:** Filter by room type, confidence, etc.
5. **Export Options:** Export AI results in various formats
6. **Collaborative Review:** Multi-user AI result review

## Migration Guide

### From Existing Floor Plan Editor

1. **Replace Component:**
   ```tsx
   // Old
   <FloorPlanEditor {...props} />
   
   // New  
   <AIIntegratedFloorPlanEditor {...props} />
   ```

2. **Update Props:**
   ```tsx
   // Add AI-specific props
   aiProcessingStatus="idle"
   onTriggerAiProcessing={handleAiProcess}
   showAiConfidence={true}
   ```

3. **Handle New Events:**
   ```tsx
   const handleDataChange = (data) => {
     // Handle combined AI + manual data
     console.log('Rooms:', data.rooms);
     console.log('AI rooms:', data.rooms.filter(r => r.aiGenerated));
   };
   ```

## Troubleshooting

### Common Issues

1. **Coordinate Misalignment**
   - Check image dimensions and scale factors
   - Verify AI detection coordinates are in correct space

2. **Missing Confidence Data**
   - Ensure AI pipeline returns confidence scores
   - Check API response format matches expected interface

3. **Performance Issues**
   - Disable confidence visualization for large datasets
   - Use layer visibility to hide unnecessary elements

4. **Memory Leaks**
   - Ensure proper cleanup of Konva stages
   - Remove event listeners on component unmount

### Debug Tools

1. **Development Mode:**
   - Enable debug information in `AIFloorPlanExample`
   - Console logging for conversion steps

2. **Layer Panel:**
   - Use preset views to isolate issues
   - Toggle individual layers for debugging

3. **Browser DevTools:**
   - Monitor network requests for AI processing
   - Check canvas rendering performance

## Contributing

When working with the AI integration:

1. **Follow Type Safety:** Use TypeScript interfaces strictly
2. **Test Thoroughly:** Include unit tests for conversion utilities
3. **Document Changes:** Update this README for significant changes
4. **Performance:** Profile canvas rendering with large datasets
5. **Accessibility:** Ensure AI features work with screen readers

## Dependencies

- **react-konva:** Canvas rendering engine
- **konva:** 2D canvas library  
- **react-bootstrap:** UI components
- **typescript:** Type safety

## License

Same as parent project license.