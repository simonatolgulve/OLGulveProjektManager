---
id: task-1
title: >-
  Implement professional flooring estimation system with project-level floor
  codes
status: To Do
assignee: []
created_date: '2025-08-24 16:37'
labels:
  - estimation
  - flooring
  - project-management
  - ai-integration
  - pricing
dependencies: []
priority: high
---

## Description

Replace Excel-based flooring estimation with a web system that manages PROJECT-LEVEL floor codes (NOT room-by-room). The system must handle standardized floor build-ups (SUB floor codes) applied across entire projects, with three-tier pricing hierarchies for both materials and labor. Integration with AI analysis provides aggregated room data (total m², average room size, room count) which feeds into estimation calculations. Labor efficiency varies based on average room size (smaller rooms = more edges = slower m²/hour), while materials calculate on total m². This system is critical for accurate project costing and professional flooring contractor operations.

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Floor codes apply to entire project areas NOT individual rooms,Each floor code represents standardized build-up used across multiple locations,System tracks total m² average m² per room and number of rooms per floor code,AI integration receives room measurements groupings and calculations,Labor calculations use average room size for efficiency factors,Material calculations use total m² across project,Display table with Ark number floor code/type location total m² layer description,Show layer stack description with component details,Calculate and display price per m² total price material/labor breakdown,Show DB percentage and amount with color-coded status,Real-time updates when floor codes change,Support 50+ floor codes per project,Header shows location floor code category type group total m²,Vertical component layer builder with drag-drop reordering,Each layer has dropdown selection thickness formula unit price price per m² labor hours,Component dropdowns allow quick product switching between variants,Standard components include Flydesmørtel Støjreduktion Lydmåtte Isolering Kantbånd Primer Renhøvling Nivelering Varmegulv,Additional items section for Pumpetillæg and special charges,Live calculation updates when any value changes,Pricebook stores default prices for all materials,Project overrides allow negotiated prices per project,All floor codes use project price when set otherwise pricebook default,Price changes cascade correctly through all floor codes,Historical price tracking for audit trail,Master m²/hour rates by template with base rates,Project defaults can override master rates for site conditions,Each floor code can have unique m²/hour override for same template,Labor rates vary based on average room size and complexity,Smaller average rooms result in lower m²/hour due to more edges,Templates include Opretning Isolering Lyddug Varmegulv Epoxy with predefined stacks,Templates provide starting point but fully customizable per floor code,Material quantities calculate as total m² × coverage rate,Labor hours calculate as total m² ÷ floor-code-specific m²/hour × complexity,Labor efficiency based on average room size NOT total m²,Material cost calculates as quantity × unit price from project or pricebook,DB margin calculations match Excel formulas exactly,Rounding rules match Excel formulas precisely,Price per m² breakdown shows materials and labor separately,Endpoint accepts AI analysis with rooms measurements and groupings,Processes aggregated data for total m² per floor type average room size room count,Average room size drives labor efficiency calculations,Total m² drives material quantity calculations,Validation ensures data consistency between AI input and calculations,Master data structures support future admin center updates,Historical data storage for average calculations and trends,Audit trail for all master data changes,Project and floor-code overrides remain independent of master data,Floor codes are PROJECT-LEVEL never room-specific,Labor time varies by average room size even for same template,Materials always calculate on total m² labor on efficiency factors,All three pricing tiers must be independently editable,Component dropdowns must allow quick product switching,Additional items add to floor code but aren't floor layers
<!-- AC:END -->
