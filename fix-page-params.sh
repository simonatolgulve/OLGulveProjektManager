#!/bin/bash

# Fix all page.tsx files with dynamic params for Next.js 15

echo "Fixing page params for Next.js 15..."

# Find all page.tsx files with dynamic segments
pages=$(find /home/simon/Skrivebord/OLGulveProjektManager/apps/web/app -name "page.tsx" | grep '\[')

for file in $pages; do
  if [ -f "$file" ]; then
    echo "Processing: $file"
    
    # Check if file contains params interface
    if grep -q "params:" "$file"; then
      # Replace params: { id: string } with params: Promise<{ id: string }>
      sed -i 's/params: {/params: Promise<{/g' "$file"
      sed -i 's/}>;/}>>;/g' "$file"
      
      # Add await for params where it's used directly
      # This is more complex as we need to handle it case by case
      echo "  - Updated params type to Promise"
    fi
  fi
done

echo "Done fixing page params!"