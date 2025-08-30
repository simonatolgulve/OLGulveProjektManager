# Fixed: Starting OL Gulve Project Manager

## The Port 3333 Issue - RESOLVED

The issue was that Nx was trying to bind to port 3333 in its executor configuration, while the application itself was also trying to bind to the same port, causing a conflict.

## Solution Applied

1. **Removed port configuration from `apps/api/project.json`**
   - The Nx executor no longer tries to bind to port 3333
   - The application handles its own port binding

## How to Start the Application

### Option 1: Use npm run dev (NOW FIXED)
```bash
npm run dev
```
This should now work without port conflicts!

### Option 2: Use the start script (Alternative)
```bash
./start-dev.sh
```
This starts the servers individually, bypassing Nx serve for the API.

### Option 3: Start servers manually
```bash
# Terminal 1 - Web server
cd apps/web
npm run dev

# Terminal 2 - API server  
cd apps/api
npx tsx src/main.ts
# OR
PORT=3334 npm run dev  # Use different port if needed
```

## Verification

After starting, verify everything works:

1. **Web Application**: http://localhost:3000
2. **API Health**: http://localhost:3333/health
3. **Dashboard**: http://localhost:3000/dashboard
4. **Sales Leads**: http://localhost:3000/dashboard/sales-leads

## Test API
```bash
curl http://localhost:3333/health
curl http://localhost:3333/api/leads
```

## If Issues Persist

If you still get port conflicts:

1. **Check for zombie processes:**
```bash
ps aux | grep -E "node|npm|nx" | grep -v grep
# Kill specific PIDs if found
```

2. **Reset Nx daemon:**
```bash
npx nx reset
```

3. **Use alternative port:**
```bash
PORT=3334 npm run dev
```

## What Was Fixed

- ✅ Removed duplicate port binding in Nx configuration
- ✅ Created fallback start script
- ✅ AUTH_SECRET properly configured
- ✅ Next.js build artifacts regenerated

The application should now start without any port conflicts!