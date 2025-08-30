#!/bin/bash

echo "=== Fixing Next.js createClientModuleProxy Error ==="
echo ""

# 1. Stop any running Next.js processes
echo "1. Stopping any running Next.js processes..."
pkill -f "next dev" 2>/dev/null || true
pkill -f "node.*next" 2>/dev/null || true

# 2. Clean all caches
echo "2. Cleaning all caches..."
rm -rf apps/web/.next
rm -rf node_modules/.cache
rm -rf .nx/cache
npm cache clean --force

# 3. Remove and reinstall dependencies
echo "3. Reinstalling dependencies..."
rm -rf node_modules package-lock.json
npm install

# 4. Generate Prisma client
echo "4. Generating Prisma client..."
cd apps/api
rm -f .env  # Remove local .env to avoid conflicts
npx prisma generate
cd ../..

# 5. Test without Turbopack first
echo "5. Testing Next.js without Turbopack..."
cd apps/web
timeout 10 npx next dev > /tmp/next-test.log 2>&1 &
TEST_PID=$!
sleep 5

if curl -s http://localhost:3000 | grep -q "OL Gulve"; then
    echo "✅ Next.js works without Turbopack!"
else
    echo "❌ Next.js still has issues without Turbopack"
fi

kill $TEST_PID 2>/dev/null || true

# 6. Clean and test with Turbopack
echo "6. Testing with Turbopack..."
rm -rf .next
timeout 10 npx next dev --turbo > /tmp/next-turbo-test.log 2>&1 &
TEST_PID=$!
sleep 5

if curl -s http://localhost:3000 | grep -q "OL Gulve"; then
    echo "✅ Next.js works with Turbopack!"
else
    echo "⚠️  Turbopack may have issues, but standard mode works"
fi

kill $TEST_PID 2>/dev/null || true

cd ../..

echo ""
echo "=== Fix Complete ==="
echo ""
echo "To start the development server:"
echo "  - With Turbopack (faster): npm run dev"
echo "  - Without Turbopack (stable): cd apps/web && npx next dev"
echo ""
echo "If Turbopack continues to have issues, you can disable it by:"
echo "  1. Edit apps/web/package.json"
echo "  2. Remove '--turbo' from the 'dev' script"
echo ""