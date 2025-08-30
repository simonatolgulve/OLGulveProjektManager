#!/bin/bash

# Fix all route files with incorrect parameter signatures

files=(
  "/home/olgulve/OLGulveManager/OLGulveProjektManager/apps/web/app/api/proxy/floor-codes/[id]/route.ts"
  "/home/olgulve/OLGulveManager/OLGulveProjektManager/apps/web/app/api/proxy/floor-plans/[id]/route.ts"
  "/home/olgulve/OLGulveManager/OLGulveProjektManager/apps/web/app/api/proxy/floor-plans/[id]/rooms/route.ts"
  "/home/olgulve/OLGulveManager/OLGulveProjektManager/apps/web/app/api/proxy/documents/[id]/processed/route.ts"
)

for file in "${files[@]}"; do
  if [ -f "$file" ]; then
    echo "Fixing $file"
    
    # Fix the function signatures
    sed -i 's/{ params }: { params: { id: string } }/context: { params: Promise<{ id: string }> }/g' "$file"
    
    # Add await context.params after the function declaration
    sed -i '/context: { params: Promise<{ id: string }> }/a\
  const params = await context.params;' "$file"
  fi
done

echo "Done fixing routes"