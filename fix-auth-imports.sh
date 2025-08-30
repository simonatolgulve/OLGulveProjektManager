#!/bin/bash

# List of files to fix
files=(
  "apps/web/__tests__/dashboard.test.tsx"
  "apps/web/app/dashboard/estimation/page.tsx"
  "apps/web/app/dashboard/cases/[id]/workspace/floor-plans/page.tsx"
  "apps/web/app/dashboard/cases/[id]/workspace/page.tsx"
  "apps/web/app/dashboard/cases/new/page.tsx"
  "apps/web/app/dashboard/cases/page.tsx"
  "apps/web/app/dashboard/documents/upload/page.tsx"
  "apps/web/app/api/test-auth/route.ts"
  "apps/web/app/dashboard/financial-overview/[projectId]/page.tsx"
  "apps/web/app/dashboard/financial-overview/page.tsx"
  "apps/web/app/dashboard/test-redirect/page.tsx"
  "apps/web/app/dashboard/workspace/page.tsx"
  "apps/web/app/api/proxy/leads/route.ts"
)

for file in "${files[@]}"; do
  echo "Fixing $file..."
  
  # Replace the import statement
  sed -i "s/import { auth } from '@\/lib\/auth'/import { getServerSession } from 'next-auth\/next'\nimport { authOptions } from '@\/lib\/auth'/g" "$file"
  
  # Replace auth() calls with getServerSession(authOptions)
  sed -i "s/await auth()/await getServerSession(authOptions)/g" "$file"
  sed -i "s/auth()/getServerSession(authOptions)/g" "$file"
done

echo "All files fixed!"