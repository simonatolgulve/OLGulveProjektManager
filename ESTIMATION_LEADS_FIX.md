# Estimation Page - Sales Leads Dropdown Fix

## Issue
The Prisberegning (Estimation) page had an empty dropdown for selecting items to estimate.

## Solution
Updated the ProjectSelector component to fetch and display active sales leads instead of projects when used in the estimation context.

## Changes Made

### 1. ProjectSelector Component (`/apps/web/components/estimation/ProjectSelector.tsx`)

#### Added Mode Parameter
- Added `mode?: 'projects' | 'leads'` prop to control what data to fetch
- Default mode is 'leads' for estimation context

#### Updated Data Fetching
- When `mode === 'leads'`: Fetches all leads from `/api/proxy/leads`
- Filters out only closed leads (CLOSED_WON, CLOSED_LOST)
- Transforms lead data to project format for compatibility

#### Enhanced Display
- Shows lead status badges with color coding:
  - NEW: Gray (Ny)
  - CONTACTED: Info blue (Kontaktet)
  - QUALIFIED: Primary blue (Kvalificeret)
  - PROPOSAL: Warning yellow (Tilbud)
  - NEGOTIATION: Success green (Forhandling)

#### Updated Labels
- Changed "Vælg projekt" to "Vælg salgslead"
- Changed placeholder to "Vælg et salgslead..."
- Shows "Sales Lead" badge instead of room count

### 2. EstimationInterface Component
- Added `mode="leads"` prop when rendering ProjectSelector
- Ensures the estimation page always shows leads

## Current Leads Available
The system now shows all active sales leads:
- Anders Andersen (NEW)
- Birthe Nielsen (CONTACTED)
- Christian Larsen (QUALIFIED)
- Dorthe Petersen (PROPOSAL)
- Erik Sørensen (NEGOTIATION)
- John Doe (NEW)
- Test User (CONTACTED)

## User Experience
- Users can now select any active sales lead in the estimation page
- Each lead shows its current status for context
- Clear visual distinction between different lead stages
- Helpful message: "Du kan nu oprette rum og estimater for dette lead"

## Testing
✅ Dropdown now populated with active leads
✅ Status badges display correctly
✅ Lead selection works properly
✅ Appropriate Danish labels throughout