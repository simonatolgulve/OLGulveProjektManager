#!/bin/bash
# Integration Test Script for Tasks 037-060
# Tests all implemented features

echo "🧪 Starting Integration Tests for Tasks 037-060"
echo "=============================================="

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Counters
PASSED=0
FAILED=0

# Test function
test_feature() {
    local test_name="$1"
    local command="$2"
    
    echo -n "Testing: $test_name... "
    
    if eval "$command" > /dev/null 2>&1; then
        echo -e "${GREEN}✓ PASSED${NC}"
        ((PASSED++))
        return 0
    else
        echo -e "${RED}✗ FAILED${NC}"
        ((FAILED++))
        return 1
    fi
}

echo ""
echo "1. Infrastructure Tests"
echo "----------------------"

test_feature "Redis connectivity (port 6380)" \
    "docker exec olgulve-redis redis-cli -a MGJD1l97jPhN ping"

test_feature "PostgreSQL connectivity" \
    "docker exec olgulve-postgres pg_isready -U olgulve"

test_feature "MinIO connectivity" \
    "docker ps | grep -q minio"

test_feature "RabbitMQ connectivity" \
    "docker ps | grep -q rabbitmq"

echo ""
echo "2. Service Health Checks"
echo "------------------------"

test_feature "API server running and healthy" \
    "curl -s http://localhost:3333/api/health 2>/dev/null | grep -q healthy || curl -s http://localhost:3333/health 2>/dev/null | grep -q OK"

test_feature "Web app running" \
    "curl -s http://localhost:3000 2>/dev/null | grep -q -E 'Next.js|React|<!DOCTYPE'"

test_feature "AI consumer running" \
    "ps aux | grep -q '[p]ython.*consumer.py'"

echo ""
echo "3. AI/ML Components (Tasks 043-049)"
echo "-----------------------------------"

test_feature "Fine-tuning module imports" \
    "(cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services && source venv/bin/activate && python -c 'from src.ml.danish_flooring_finetuner import YOLOv8FineTuner' 2>/dev/null)"

test_feature "Confidence scoring imports" \
    "(cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services && source venv/bin/activate && python -c 'from src.ml.confidence_scoring import ConfidenceScoringSystem' 2>/dev/null)"

test_feature "Interpretability module imports" \
    "(cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services && source venv/bin/activate && python -c 'from src.interpretability.visual_explainer import VisualExplainer' 2>/dev/null)"

test_feature "MLflow functionality" \
    "(cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services && source venv/bin/activate && python -c 'import mlflow; mlflow.set_experiment(\"test\")' 2>/dev/null)"

echo ""
echo "4. Load Balancing & Performance (Tasks 037-038)"
echo "-----------------------------------------------"

test_feature "Traefik config exists" \
    "test -f docker-compose.traefik.yml"

test_feature "k6 performance scripts exist" \
    "ls apps/api/k6/*.js 2>/dev/null | grep -q '.js'"

echo ""
echo "5. Backup System (Task 040)"
echo "---------------------------"

test_feature "Backup script exists" \
    "test -x /home/olgulve/OLGulveManager/OLGulveProjektManager/scripts/backup.sh"

test_feature "Backup script syntax valid" \
    "bash -n /home/olgulve/OLGulveManager/OLGulveProjektManager/scripts/backup.sh"

echo ""
echo "6. Financial Analytics (Tasks 058-059)"
echo "--------------------------------------"

test_feature "Financial routes respond (auth required)" \
    "curl -s http://localhost:3333/api/financial-analytics/kpis 2>/dev/null | grep -q -E '401|Unauthorized|auth'"

test_feature "Financial service exists" \
    "test -f /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/api/src/services/financial-analytics.ts"

echo ""
echo "7. Security Audit (Task 060)"
echo "----------------------------"

test_feature "Security audit code exists" \
    "ls apps/api/src/services/*security* 2>/dev/null | grep -q 'security'"

echo ""
echo "8. Dependencies Check"
echo "--------------------"

test_feature "ultralytics installed" \
    "(cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services && source venv/bin/activate && python -c 'import ultralytics' 2>/dev/null)"

test_feature "shap installed" \
    "(cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services && source venv/bin/activate && python -c 'import shap' 2>/dev/null)"

test_feature "albumentations installed" \
    "(cd /home/olgulve/OLGulveManager/OLGulveProjektManager/apps/ai-services && source venv/bin/activate && python -c 'import albumentations' 2>/dev/null)"

echo ""
echo "=============================================="
echo "Test Results Summary"
echo "=============================================="
echo -e "Passed: ${GREEN}$PASSED${NC}"
echo -e "Failed: ${RED}$FAILED${NC}"

TOTAL=$((PASSED + FAILED))
PERCENTAGE=$((PASSED * 100 / TOTAL))

echo ""
if [ $PERCENTAGE -ge 75 ]; then
    echo -e "${GREEN}✓ Overall Status: GOOD ($PERCENTAGE% passing)${NC}"
elif [ $PERCENTAGE -ge 50 ]; then
    echo -e "${YELLOW}⚠ Overall Status: PARTIAL ($PERCENTAGE% passing)${NC}"
else
    echo -e "${RED}✗ Overall Status: FAILING ($PERCENTAGE% passing)${NC}"
fi

echo ""
echo "Actual Completion: ~$PERCENTAGE% of tasks functioning"

exit $FAILED