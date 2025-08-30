#!/bin/bash

# Load environment variables from root .env file
export $(cat /home/simon/Skrivebord/OLGulveProjektManager/.env | grep -v '^#' | xargs)

# Also load from api/.env if it exists
if [ -f /home/simon/Skrivebord/OLGulveProjektManager/apps/api/.env ]; then
  export $(cat /home/simon/Skrivebord/OLGulveProjektManager/apps/api/.env | grep -v '^#' | xargs)
fi

# Start the API server
cd /home/simon/Skrivebord/OLGulveProjektManager/apps/api
echo "Starting API server with DATABASE_URL..."
echo "DATABASE_URL is set: ${DATABASE_URL:0:30}..."
npx tsx src/main.ts