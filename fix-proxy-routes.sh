#!/bin/bash

# Fix all proxy routes to use the enhanced authentication helper

echo "Updating proxy routes to use enhanced authentication..."

# List of files to update
files=(
  "apps/web/app/api/proxy/pricebook/route.ts"
  "apps/web/app/api/proxy/pricebook/[id]/route.ts"
  "apps/web/app/api/proxy/pricebook/categories/route.ts"
  "apps/web/app/api/proxy/leads/[id]/route.ts"
  "apps/web/app/api/proxy/estimates/route.ts"
  "apps/web/app/api/proxy/estimates/project/[projectId]/route.ts"
  "apps/web/app/api/proxy/uploads/pdf/route.ts"
  "apps/web/app/api/proxy/room-specifications/bulk-save/route.ts"
  "apps/web/app/api/proxy/room-specifications/project/[projectId]/route.ts"
)

for file in "${files[@]}"; do
  echo "Processing: $file"
  
  # Check if file exists
  if [ -f "$file" ]; then
    # Replace import statement
    sed -i "s/import { auth } from '@\/lib\/auth';/import { getSession } from '@\/lib\/auth-helpers';/g" "$file"
    
    # Replace auth() calls with getSession(request)
    sed -i "s/const session = await auth()/const session = await getSession(request)/g" "$file"
    
    echo "  ✓ Updated $file"
  else
    echo "  ✗ File not found: $file"
  fi
done

echo "Done! All proxy routes updated."