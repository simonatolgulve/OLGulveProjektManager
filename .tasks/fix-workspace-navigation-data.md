# Fix Workspace Navigation Hardcoded Data

## Issue
ThreePanelWorkspace.tsx has hardcoded values instead of real data:
- Line 307-308: Hardcoded AI message "AI detected potential door placement"
- Lines 324-340: Hardcoded project stats (3 Floor Plans, 245m²)

## Tasks
1. Create project statistics proxy route (GET /api/proxy/projects/[id]/stats)
2. Create project documents proxy route (GET /api/proxy/projects/[id]/documents)  
3. Create AI processing status utility functions
4. Update ThreePanelWorkspace.tsx to fetch real data
5. Add loading states and error handling
6. Calculate real areas from room data
7. Show actual AI processing insights

## Progress
- [ ] Create proxy routes for project stats and documents
- [ ] Update ThreePanelWorkspace.tsx with real data fetching
- [ ] Remove all hardcoded values
- [ ] Add proper loading and error states
- [ ] Test with real project data