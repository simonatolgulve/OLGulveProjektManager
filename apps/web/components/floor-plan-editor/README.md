# Floor Plan Editor

A comprehensive three-panel floor plan editor built with React, Konva.js, and Bootstrap for the OL Gulve Project Manager system.

## Features

### 🎨 Three-Panel Layout
- **Left Panel**: Tools and layer controls
- **Center Panel**: Interactive canvas with Konva.js
- **Right Panel**: Details and properties with tabbed interface

### 🛠️ Tools
- **Select Tool**: Select and manipulate rooms and objects
- **Draw Tool**: Draw new rooms by clicking points
- **Measure Tool**: Measure distances between points
- **Annotate Tool**: Add text annotations to the floor plan

### 🏠 Room Management
- AI-detected rooms displayed as overlays
- Manual room drawing and editing
- Room type classification (Living Room, Kitchen, Bathroom, etc.)
- Automatic area calculation
- Room properties editing

### 🔧 Object Detection
- AI-detected doors, windows, and fixtures
- Visual indicators with confidence scores
- Object manipulation and editing

### 📐 Canvas Features
- Zoom in/out with mouse wheel or buttons
- Pan with drag (in select mode)
- Background image support
- Grid overlay (optional)
- Keyboard shortcuts

### 📊 Details Panel
- **Summary Tab**: Project and document overview
- **Floor Plans Tab**: List of all uploaded documents
- **Properties Tab**: Selected room/object properties

## File Structure

```
floor-plan-editor/
├── FloorPlanWorkspace.tsx    # Main workspace component
├── ToolsPanel.tsx           # Left panel with tools
├── CanvasPanel.tsx          # Center canvas with Konva
├── DetailsPanel.tsx         # Right panel with details
├── types.ts                 # TypeScript type definitions
├── utils.ts                 # Utility functions
├── FloorPlanEditor.module.css # Styling
├── index.ts                 # Main exports
└── README.md               # This file
```

## Usage

### Basic Usage

```tsx
import { FloorPlanWorkspace } from '@/components/floor-plan-editor';

function FloorPlanPage({ caseId, documentId }) {
  return (
    <FloorPlanWorkspace 
      caseId={caseId}
      documentId={documentId}
    />
  );
}
```

### Integration

The floor plan editor integrates with the existing workspace system:

1. **Navigation**: Accessible from the workspace floor plans tab
2. **Data Flow**: Fetches case and document data from the API
3. **State Management**: Manages room and object data locally
4. **Persistence**: Saves changes back to the API (TODO)

## Dependencies

- **react-konva**: Canvas rendering and interaction
- **konva**: 2D canvas library
- **react-bootstrap**: UI components
- **next.js**: Framework integration

## Key Components

### FloorPlanWorkspace
Main orchestrator component that manages:
- Panel visibility states
- Document selection
- Data fetching and state management
- Tool selection coordination

### CanvasPanel
Core drawing canvas that handles:
- Background image rendering
- Room and object visualization
- Drawing interactions
- Zoom and pan controls
- Tool-specific behaviors

### ToolsPanel
Tool selection and layer controls:
- Tool buttons with active states
- Document browser
- Room and object lists
- Layer visibility toggles

### DetailsPanel
Information display with tabs:
- Project summary information
- Document list with status
- Selected object properties

## Data Types

### RoomData
```typescript
interface RoomData {
  id: string;
  name: string;
  type: RoomType;
  area: number;
  points: Point[];
  confidence?: number;
  color?: string;
}
```

### DetectedObject
```typescript
interface DetectedObject {
  id: string;
  type: ObjectType;
  bbox: BoundingBox;
  confidence?: number;
}
```

## Keyboard Shortcuts

- **Enter**: Finish drawing room (in draw mode)
- **Escape**: Cancel current drawing
- **Delete**: Delete selected object
- **Ctrl/Cmd + Z**: Undo (planned)
- **Ctrl/Cmd + Y**: Redo (planned)
- **Ctrl/Cmd + +**: Zoom in
- **Ctrl/Cmd + -**: Zoom out
- **Ctrl/Cmd + 0**: Reset zoom

## AI Integration

The editor displays AI processing results:
- Room detection with confidence scores
- Object detection (doors, windows, fixtures)
- Area calculations
- Processing status indicators

## Responsive Design

- Collapsible side panels for smaller screens
- Mobile-friendly touch interactions
- Adaptive layout for different screen sizes

## Future Enhancements

- [ ] Undo/Redo functionality
- [ ] Real-time collaboration
- [ ] Advanced measurement tools
- [ ] Layer management
- [ ] Export to various formats
- [ ] Integration with estimation system
- [ ] 3D visualization
- [ ] AR/VR capabilities

## Performance Considerations

- Dynamic imports to avoid SSR issues
- Debounced API updates
- Canvas optimization for large floor plans
- Memory management for image assets

## Browser Support

- Modern browsers with Canvas support
- Chrome 80+
- Firefox 75+
- Safari 13+
- Edge 80+

## Development

To add new tools:
1. Add tool type to `ToolType` enum in `types.ts`
2. Implement tool behavior in `CanvasPanel.tsx`
3. Add tool button to `ToolsPanel.tsx`
4. Update help text and shortcuts

To add new room types:
1. Add to `RoomType` enum
2. Update `ROOM_TYPE_CONFIG` in `types.ts`
3. Add appropriate styling and icons