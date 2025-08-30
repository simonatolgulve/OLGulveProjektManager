# AI Integration Implementation Plan

## Executive Summary

The OLGulve Project Manager has complete UI and backend infrastructure but lacks real AI integration. Most features use mock data instead of actual AI processing results. This plan outlines the critical path to complete AI integration.

## Current State Assessment

### ✅ What's Working:
- **YOLO Model**: Real object detection model loaded and functional
- **Complete UI**: All interfaces built and functional 
- **Backend APIs**: All CRUD operations and business logic implemented
- **Database Schema**: Proper structure for AI results storage

### ❌ What's Missing:
- **SAM2 Model Integration**: Incompatible with current loader, needs SAM2-specific implementation
- **Real Data Flow**: AI results not reaching frontend components
- **RabbitMQ Integration**: Consumer not enabled by default
- **Confidence Threshold Processing**: No automatic routing to inbox

## Priority Implementation Tasks

### Phase 1: Fix Core AI Pipeline (task-006.01)
**Timeline**: 2-3 days
**Priority**: CRITICAL

1. **Enable RabbitMQ Consumer**
   - Set `ENABLE_CONSUMER=true` in `/apps/ai-services/.env`
   - Verify message queue processing
   - Test document upload → AI processing flow

2. **Fix SAM2 Model Loading**
   - Option A: Downgrade to SAM1 model for compatibility
   - Option B: Implement SAM2-specific loader (recommended)
   - Update `/apps/ai-services/src/processors/sam_processor.py`

3. **Connect Pipeline to Database**
   - Ensure AI results are saved to ReviewItem table
   - Set proper confidence scores from actual model outputs
   - Link results to source documents/projects

### Phase 2: Integrate Inbox with Real Data (task-007.01)
**Timeline**: 1-2 days
**Priority**: HIGH

1. **Remove Mock Data Generation**
   - Delete `/api/proxy/review-items/sample` endpoint usage
   - Connect to real ReviewItem database records

2. **Implement Confidence Routing**
   - Auto-populate inbox when confidence < 80%
   - Real-time updates via WebSocket or polling
   - Connect approval/rejection to database updates

3. **Test End-to-End Flow**
   - Upload document → AI processing → Low confidence → Inbox → Human review

### Phase 3: Connect Floor Plan Editor to AI (task-008.01)
**Timeline**: 2-3 days
**Priority**: HIGH

1. **Room Detection Integration**
   - Connect YOLO results to floor plan editor
   - Parse detection boundaries to room polygons
   - Auto-populate room types from AI classification

2. **Interactive Correction**
   - Allow manual adjustment of AI-detected rooms
   - Save corrections back to database
   - Use corrections to improve future detections

3. **Measurement Integration**
   - Extract scale from floor plans
   - Calculate real areas from detected rooms
   - Connect to estimation system

### Phase 4: Complete Missing Frontend UI (task-011)
**Timeline**: 1 day
**Priority**: MEDIUM

1. **Add Sales Case Conversion Button**
   - Add "Convert to Project" button in CasesList
   - Call existing `/api/sales-cases/{id}/convert-to-project`
   - Show success/error feedback

### Phase 5: System Integration Testing
**Timeline**: 1-2 days
**Priority**: HIGH

1. **Full Workflow Testing**
   - Document upload → AI processing → Review → Project creation
   - Sales lead → Case → Project conversion
   - Floor plan → Room detection → Estimation

2. **Performance Testing**
   - AI processing speed
   - Database query optimization
   - Frontend responsiveness

## Technical Requirements

### Infrastructure:
- Ensure AI services container is running
- RabbitMQ message queue operational
- PostgreSQL database accessible
- Sufficient GPU/CPU for model inference

### Models:
- YOLO: `yolov8x.pt` (131MB) - ✅ Working
- SAM: Need SAM1 model or SAM2 loader implementation
- Store models in `/apps/ai-services/models/`

### Environment Variables:
```env
# /apps/ai-services/.env
ENABLE_CONSUMER=true
USE_REAL_MODELS=true
CONFIDENCE_THRESHOLD=0.8
```

## Success Metrics

1. **AI Processing**: 
   - Real confidence scores (not 0.85 placeholder)
   - Actual object/room detection results
   - < 5 second processing time per document

2. **Data Flow**:
   - ReviewItems automatically created from AI results
   - Low confidence items appear in inbox within 10 seconds
   - Approved items update project data

3. **User Experience**:
   - No mock data buttons/endpoints
   - Seamless document → result flow
   - Clear confidence indicators

## Risk Mitigation

1. **Model Compatibility**: Keep enhanced placeholders as fallback
2. **Performance**: Implement caching for processed documents
3. **Accuracy**: Allow manual override of all AI decisions
4. **Monitoring**: Add logging for AI pipeline health

## Recommended Execution Order

1. **Day 1-2**: Fix AI pipeline (task-006.01) - Enable RabbitMQ, fix model loading
2. **Day 3**: Connect inbox to real data (task-007.01)
3. **Day 4-5**: Integrate floor plan editor (task-008.01)
4. **Day 6**: Add missing UI elements (task-011)
5. **Day 7**: System integration testing

## Conclusion

The system architecture is solid, but the AI integration layer needs completion. Focus on:
1. Getting real AI models working
2. Connecting AI results to existing UI/backend
3. Removing mock data dependencies

Once these integrations are complete, the system will be fully functional with real AI-powered document processing and room detection capabilities.