#!/bin/bash

# End-to-End AI Pipeline Test Script
# Tests the complete flow from document upload to AI processing to inbox review

echo "🧪 OLGulve AI Pipeline End-to-End Test"
echo "========================================"
echo ""

# Configuration
API_URL="http://localhost:3333"
AI_URL="http://localhost:8000"
WEB_URL="http://localhost:3000"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if services are running
check_service() {
    local url=$1
    local name=$2
    
    if curl -s -o /dev/null -w "%{http_code}" "$url/health" | grep -q "200\|404"; then
        echo -e "${GREEN}✅ $name is running${NC}"
        return 0
    else
        echo -e "${RED}❌ $name is not running at $url${NC}"
        return 1
    fi
}

echo "1. Checking Services Status"
echo "----------------------------"
check_service "$API_URL" "Backend API" || exit 1
check_service "$AI_URL" "AI Services" || exit 1
check_service "$WEB_URL" "Frontend" || exit 1
echo ""

echo "2. Testing AI Models"
echo "--------------------"
# Check if models are loaded
echo "Checking AI model status..."
MODEL_STATUS=$(curl -s "$AI_URL/health" | python3 -c "
import sys, json
data = json.load(sys.stdin)
models = data.get('models', {})
print(f\"YOLO: {models.get('yolo', 'Not loaded')}\")
print(f\"SAM: {models.get('sam', 'Not loaded')}\")
" 2>/dev/null)

if [ -z "$MODEL_STATUS" ]; then
    echo -e "${YELLOW}⚠️  Could not get model status${NC}"
else
    echo "$MODEL_STATUS"
fi
echo ""

echo "3. Checking RabbitMQ Consumer"
echo "------------------------------"
CONSUMER_STATUS=$(curl -s "$AI_URL/health" | python3 -c "
import sys, json
data = json.load(sys.stdin)
consumer = data.get('consumer_enabled', False)
if consumer:
    print('✅ RabbitMQ consumer is enabled')
else:
    print('❌ RabbitMQ consumer is DISABLED')
" 2>/dev/null)
echo "$CONSUMER_STATUS"
echo ""

echo "4. Testing Document Upload and Processing"
echo "------------------------------------------"
# Create a test image if it doesn't exist
TEST_IMAGE="/tmp/test-floor-plan.png"
if [ ! -f "$TEST_IMAGE" ]; then
    echo "Creating test image..."
    # Create a simple test image using ImageMagick if available
    if command -v convert &> /dev/null; then
        convert -size 800x600 xc:white \
            -fill black -draw "rectangle 100,100 300,300" \
            -fill gray -draw "rectangle 400,100 600,300" \
            -fill black -draw "rectangle 100,400 300,500" \
            -fill gray -draw "rectangle 400,400 600,500" \
            -gravity center -pointsize 30 -annotate +0+0 "Test Floor Plan" \
            "$TEST_IMAGE"
        echo -e "${GREEN}✅ Test image created${NC}"
    else
        echo -e "${YELLOW}⚠️  ImageMagick not installed, skipping image creation${NC}"
    fi
fi

# Upload document via API
if [ -f "$TEST_IMAGE" ]; then
    echo "Uploading test document..."
    UPLOAD_RESPONSE=$(curl -s -X POST \
        -F "file=@$TEST_IMAGE" \
        -F "projectId=test-project-001" \
        "$API_URL/api/documents/upload")
    
    DOCUMENT_ID=$(echo "$UPLOAD_RESPONSE" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
    print(data.get('id', ''))
except:
    print('')
" 2>/dev/null)
    
    if [ -n "$DOCUMENT_ID" ]; then
        echo -e "${GREEN}✅ Document uploaded: $DOCUMENT_ID${NC}"
        
        # Wait for processing
        echo "Waiting for AI processing (10 seconds)..."
        sleep 10
        
        # Check if document was processed
        echo "Checking processing status..."
        PROCESS_STATUS=$(curl -s "$API_URL/api/documents/$DOCUMENT_ID")
        echo "Document status: $PROCESS_STATUS" | head -1
    else
        echo -e "${RED}❌ Document upload failed${NC}"
    fi
fi
echo ""

echo "5. Checking Review Items in Database"
echo "-------------------------------------"
REVIEW_COUNT=$(curl -s "$API_URL/api/review-items" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
    items = data.get('items', [])
    print(f\"Total review items: {len(items)}\")
    
    # Count by confidence level
    low_conf = [i for i in items if i.get('confidence', 100) < 80]
    print(f\"Low confidence items: {len(low_conf)}\")
    
    # Check if any are from real AI
    real_ai = [i for i in items if not i.get('metadata', {}).get('isPlaceholder', True)]
    print(f\"Real AI results: {len(real_ai)}\")
except Exception as e:
    print(f\"Error: {e}\")
" 2>/dev/null)
echo "$REVIEW_COUNT"
echo ""

echo "6. Testing Inbox Frontend"
echo "--------------------------"
# Check if inbox loads and gets data
INBOX_CHECK=$(curl -s "$WEB_URL/api/proxy/review-items?pageSize=10" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
    if 'error' in data:
        print(f\"❌ Inbox API error: {data['error']}\")
    else:
        items = data.get('items', [])
        print(f\"✅ Inbox API working: {len(items)} items available\")
except:
    print(\"❌ Inbox API not responding\")
" 2>/dev/null)
echo "$INBOX_CHECK"
echo ""

echo "7. Summary"
echo "----------"
echo -e "${GREEN}Pipeline Test Complete!${NC}"
echo ""
echo "Next Steps:"
echo "1. Check the inbox at $WEB_URL/dashboard/inbox"
echo "2. Upload a real floor plan document"
echo "3. Verify AI processing results appear in inbox"
echo "4. Test the approval/rejection workflow"
echo ""
echo "If issues found:"
echo "- Check logs: docker logs olgulve-ai-services"
echo "- Verify RabbitMQ: docker exec -it olgulve-rabbitmq rabbitmqctl list_queues"
echo "- Check database: docker exec -it olgulve-postgres psql -U postgres -d olgulve"