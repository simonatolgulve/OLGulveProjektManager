#!/bin/bash

# Fix all route param types for Next.js 15

files=(
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/users/[id]/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/leads/[id]/status/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/leads/[id]/status-history/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/leads/[id]/summary/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/projects/[id]/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/projects/[id]/summary/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/projects/[id]/stats/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/documents/[id]/ai-results/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/documents/[id]/rooms/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/documents/[id]/download/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/documents/[id]/route.ts"
  "/home/simon/Skrivebord/OLGulveProjektManager/apps/web/app/api/proxy/documents/[id]/retry/route.ts"
)

for file in "${files[@]}"; do
  if [ -f "$file" ]; then
    echo "Fixing $file"
    # Fix params type to Promise
    sed -i 's/{ params }: { params: { id: string } }/{ params }: { params: Promise<{ id: string }> }/g' "$file"
    # Add await for params
    sed -i 's/const { id } = params;/const { id } = await params;/g' "$file"
  fi
done

echo "All route params fixed!"