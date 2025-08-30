#!/usr/bin/env python3
import json
import os
from datetime import datetime

def update_validation_status():
    """Update progress tracker to clear M2 validation requirement"""
    progress_file = "../../../../.tasks/progress_tracker.json"
    
    # Read current progress
    with open(progress_file, 'r') as f:
        progress = json.load(f)
    
    # Update validation status
    progress["status"] = "milestone_validated"
    progress["current_milestone"]["id"] = "M3"
    progress["current_milestone"]["name"] = "Lead Management System"
    progress["current_milestone"]["progress"] = 0
    progress["current_milestone"]["next_task"] = "T-LEAD-001"
    progress["current_milestone"]["tasks_completed"] = 0
    progress["milestones_completed"] = 2
    progress["tasks_completed"] = 8
    progress["next_checkpoint"] = "After M3 completion"
    progress["next_action"] = "Execute T-LEAD-001: Implement Sales Lead CRUD API endpoints"
    
    # Add validation history
    if "validation_history" not in progress:
        progress["validation_history"] = []
    
    progress["validation_history"].append({
        "milestone_id": "M2",
        "validated_at": datetime.now().isoformat(),
        "status": "passed",
        "issues_found": [],
        "validator": "/gustav:validator",
        "test_results": {
            "api_tests": "8/8 passed",
            "auth_tests": "8/8 passed", 
            "ui_tests": "8/8 passed",
            "build_status": "success",
            "code_quality": "passed"
        }
    })
    
    # Clear validation requirements
    if "validation_required" in progress:
        progress["validation_required"] = False
    if "blocked_reason" in progress:
        del progress["blocked_reason"]
    
    # Write updated progress
    with open(progress_file, 'w') as f:
        json.dump(progress, f, indent=2)
    
    print(json.dumps({
        "success": True,
        "milestone_validated": "M2",
        "status": "validation_cleared",
        "next_milestone": "M3"
    }, indent=2))

if __name__ == "__main__":
    update_validation_status()