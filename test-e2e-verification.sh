#!/bin/bash

# End-to-End Service Verification Script
# Tests all critical system components

set -e

echo "========================================="
echo "OLGulve Project Manager - E2E Verification"
echo "========================================="
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test results
PASSED=0
FAILED=0

# Function to test a service
test_service() {
    local name=$1
    local url=$2
    local expected_code=$3
    
    echo -n "Testing $name... "
    
    response=$(curl -s -o /dev/null -w "%{http_code}" "$url" 2>/dev/null || echo "000")
    
    if [ "$response" == "$expected_code" ]; then
        echo -e "${GREEN}✓ PASSED${NC} (HTTP $response)"
        ((PASSED++))
    else
        echo -e "${RED}✗ FAILED${NC} (Expected $expected_code, got $response)"
        ((FAILED++))
    fi
}

# Function to test authenticated endpoint
test_auth_endpoint() {
    local name=$1
    local url=$2
    local token=$3
    local expected_code=$4
    
    echo -n "Testing $name... "
    
    response=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $token" "$url" 2>/dev/null || echo "000")
    
    if [ "$response" == "$expected_code" ]; then
        echo -e "${GREEN}✓ PASSED${NC} (HTTP $response)"
        ((PASSED++))
    else
        echo -e "${RED}✗ FAILED${NC} (Expected $expected_code, got $response)"
        ((FAILED++))
    fi
}

echo "1. Testing Basic Services"
echo "--------------------------"

# Test API Health
test_service "API Health" "http://localhost:3333/api/health" "200"

# Test Web Frontend
test_service "Web Frontend" "http://localhost:3000" "200"

# Test MinIO
test_service "MinIO" "http://localhost:9002/minio/health/live" "200"

# Test Redis (via API endpoint that uses Redis)
echo -n "Testing Redis Connection... "
redis_test=$(redis-cli -h localhost -p 6380 -a MGJD1l97jPhN ping 2>/dev/null || echo "FAIL")
if [ "$redis_test" == "PONG" ]; then
    echo -e "${GREEN}✓ PASSED${NC}"
    ((PASSED++))
else
    echo -e "${RED}✗ FAILED${NC}"
    ((FAILED++))
fi

echo ""
echo "2. Testing Authentication"
echo "-------------------------"

# Test Login
echo -n "Testing Login... "
login_response=$(curl -s -X POST http://localhost:3333/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email":"admin@olgulve.test","password":"password123"}' 2>/dev/null)

if echo "$login_response" | grep -q "token"; then
    echo -e "${GREEN}✓ PASSED${NC}"
    ((PASSED++))
    TOKEN=$(echo "$login_response" | grep -o '"token":"[^"]*' | sed 's/"token":"//')
else
    echo -e "${RED}✗ FAILED${NC}"
    ((FAILED++))
    TOKEN=""
fi

echo ""
echo "3. Testing CRUD Operations"
echo "--------------------------"

if [ ! -z "$TOKEN" ]; then
    # Test GET endpoints
    test_auth_endpoint "GET /api/projects" "http://localhost:3333/api/projects" "$TOKEN" "200"
    test_auth_endpoint "GET /api/leads" "http://localhost:3333/api/leads" "$TOKEN" "200"
    test_auth_endpoint "GET /api/users/me" "http://localhost:3333/api/users/me" "$TOKEN" "200"
    
    # Test POST endpoint
    echo -n "Testing POST /api/leads... "
    post_response=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:3333/api/leads \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $TOKEN" \
        -d '{"name":"E2E Test Lead","email":"e2e@test.com","status":"NEW"}' 2>/dev/null)
    
    if [ "$post_response" == "201" ]; then
        echo -e "${GREEN}✓ PASSED${NC} (HTTP $post_response)"
        ((PASSED++))
    else
        echo -e "${RED}✗ FAILED${NC} (Expected 201, got $post_response)"
        ((FAILED++))
    fi
else
    echo -e "${YELLOW}Skipping authenticated tests (no token)${NC}"
fi

echo ""
echo "4. Testing Database Connectivity"
echo "---------------------------------"

echo -n "Testing Database Connection... "
db_test=$(PGPASSWORD=MGJD1l97jPhN psql -h localhost -p 5433 -U olgulve -d olgulve_db -c "SELECT 1" 2>/dev/null | grep -c "1 row" || echo "0")
if [ "$db_test" == "1" ]; then
    echo -e "${GREEN}✓ PASSED${NC}"
    ((PASSED++))
else
    echo -e "${RED}✗ FAILED${NC}"
    ((FAILED++))
fi

echo -n "Testing Database Tables... "
table_count=$(PGPASSWORD=MGJD1l97jPhN psql -h localhost -p 5433 -U olgulve -d olgulve_db -t -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public'" 2>/dev/null | tr -d ' ' || echo "0")
if [ "$table_count" -gt "50" ]; then
    echo -e "${GREEN}✓ PASSED${NC} ($table_count tables)"
    ((PASSED++))
else
    echo -e "${RED}✗ FAILED${NC} (Only $table_count tables found)"
    ((FAILED++))
fi

echo ""
echo "5. Testing WebSocket Connection"
echo "--------------------------------"

echo -n "Testing WebSocket Endpoint... "
ws_test=$(curl -s -o /dev/null -w "%{http_code}" -H "Upgrade: websocket" -H "Connection: upgrade" http://localhost:3333/ws 2>/dev/null || echo "000")
# WebSocket upgrade returns 426 or 101
if [ "$ws_test" == "426" ] || [ "$ws_test" == "101" ] || [ "$ws_test" == "400" ]; then
    echo -e "${GREEN}✓ PASSED${NC} (WebSocket endpoint exists)"
    ((PASSED++))
else
    echo -e "${RED}✗ FAILED${NC} (HTTP $ws_test)"
    ((FAILED++))
fi

echo ""
echo "========================================="
echo "Test Summary"
echo "========================================="
echo -e "Passed: ${GREEN}$PASSED${NC}"
echo -e "Failed: ${RED}$FAILED${NC}"
echo ""

if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}✅ All tests passed! System is ready for production.${NC}"
    exit 0
else
    echo -e "${RED}❌ Some tests failed. Please review and fix the issues.${NC}"
    exit 1
fi