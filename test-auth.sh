#!/bin/bash

echo "Testing OL Gulve Authentication and Estimation System"
echo "======================================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Test API health
echo "1. Testing API Server (port 3333)..."
API_HEALTH=$(curl -s http://localhost:3333/api/health | jq -r '.status' 2>/dev/null)
if [ "$API_HEALTH" = "ok" ]; then
    echo -e "   ${GREEN}✓ API Server is running${NC}"
else
    echo -e "   ${RED}✗ API Server is not responding${NC}"
fi

# Test Web server
echo ""
echo "2. Testing Web Server (port 3002)..."
WEB_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3002)
if [ "$WEB_STATUS" = "200" ] || [ "$WEB_STATUS" = "307" ]; then
    echo -e "   ${GREEN}✓ Web Server is running${NC}"
else
    echo -e "   ${RED}✗ Web Server is not responding${NC}"
fi

# Test authentication page
echo ""
echo "3. Testing Authentication Page..."
AUTH_TITLE=$(curl -s http://localhost:3002/auth/signin | grep -o '<title>.*</title>' | head -1)
if [[ "$AUTH_TITLE" == *"OL Gulve"* ]]; then
    echo -e "   ${GREEN}✓ Authentication page loads${NC}"
else
    echo -e "   ${RED}✗ Authentication page not loading${NC}"
fi

# Test protected route (should redirect)
echo ""
echo "4. Testing Protected Routes..."
PROTECTED_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3002/dashboard/estimation)
if [ "$PROTECTED_STATUS" = "307" ]; then
    echo -e "   ${GREEN}✓ Protected routes redirect to login${NC}"
else
    echo -e "   ${RED}✗ Protected routes not properly secured${NC}"
fi

echo ""
echo "======================================================"
echo "System Status Summary:"
echo ""
echo "API Server:  http://localhost:3333"
echo "Web Server:  http://localhost:3002"  
echo "Login Page:  http://localhost:3002/auth/signin"
echo ""
echo "Test Credentials:"
echo "  Admin:    admin@olgulve.test / password123"
echo "  Manager:  manager@olgulve.test / password123"
echo "  User:     user@olgulve.test / password123"
echo ""
echo "After logging in, navigate to:"
echo "  http://localhost:3002/dashboard/estimation"
echo ""