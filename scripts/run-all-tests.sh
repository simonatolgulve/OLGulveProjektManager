#!/bin/bash

# Comprehensive Test Runner for OLGulve Manager
# This script runs all tests across the monorepo with proper setup and reporting

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
PARALLEL=false
COVERAGE=false
UNIT_ONLY=false
INTEGRATION_ONLY=false
E2E_ONLY=false
VERBOSE=false
QUICK=false
WATCH=false

# Parse command line arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --parallel|-p)
      PARALLEL=true
      shift
      ;;
    --coverage|-c)
      COVERAGE=true
      shift
      ;;
    --unit-only|-u)
      UNIT_ONLY=true
      shift
      ;;
    --integration-only|-i)
      INTEGRATION_ONLY=true
      shift
      ;;
    --e2e-only|-e)
      E2E_ONLY=true
      shift
      ;;
    --verbose|-v)
      VERBOSE=true
      shift
      ;;
    --quick|-q)
      QUICK=true
      shift
      ;;
    --watch|-w)
      WATCH=true
      shift
      ;;
    --help|-h)
      echo "Usage: $0 [OPTIONS]"
      echo ""
      echo "Options:"
      echo "  -p, --parallel       Run tests in parallel"
      echo "  -c, --coverage       Run tests with coverage reporting"
      echo "  -u, --unit-only      Run only unit tests"
      echo "  -i, --integration-only  Run only integration tests"
      echo "  -e, --e2e-only       Run only E2E tests"
      echo "  -v, --verbose        Verbose output"
      echo "  -q, --quick          Quick mode (skip slow tests)"
      echo "  -w, --watch          Watch mode for development"
      echo "  -h, --help           Show this help message"
      echo ""
      echo "Examples:"
      echo "  $0                   # Run all tests"
      echo "  $0 --unit-only      # Run only unit tests"
      echo "  $0 --coverage        # Run with coverage"
      echo "  $0 --parallel --coverage  # Run in parallel with coverage"
      exit 0
      ;;
    *)
      echo "Unknown option $1"
      exit 1
      ;;
  esac
done

# Print configuration
print_header() {
  echo -e "${BLUE}=================================================${NC}"
  echo -e "${BLUE}🧪 OLGulve Manager Test Suite${NC}"
  echo -e "${BLUE}=================================================${NC}"
  echo ""
  echo -e "Configuration:"
  echo -e "  Parallel: ${PARALLEL}"
  echo -e "  Coverage: ${COVERAGE}"
  echo -e "  Unit Only: ${UNIT_ONLY}"
  echo -e "  Integration Only: ${INTEGRATION_ONLY}"
  echo -e "  E2E Only: ${E2E_ONLY}"
  echo -e "  Verbose: ${VERBOSE}"
  echo -e "  Quick: ${QUICK}"
  echo -e "  Watch: ${WATCH}"
  echo ""
}

# Print section header
print_section() {
  echo -e "${YELLOW}━━━ $1 ━━━${NC}"
}

# Print success message
print_success() {
  echo -e "${GREEN}✅ $1${NC}"
}

# Print error message
print_error() {
  echo -e "${RED}❌ $1${NC}"
}

# Print info message
print_info() {
  echo -e "${BLUE}ℹ️  $1${NC}"
}

# Check if command exists
command_exists() {
  command -v "$1" >/dev/null 2>&1
}

# Setup test environment
setup_environment() {
  print_section "Setting up test environment"
  
  # Check for required commands
  if ! command_exists npm; then
    print_error "npm is not installed"
    exit 1
  fi
  
  if ! command_exists python3; then
    print_error "python3 is not installed"
    exit 1
  fi
  
  # Set test environment variables
  export NODE_ENV=test
  export TESTING=true
  export LOG_LEVEL=error
  export DATABASE_URL="postgresql://testuser:testpass123@localhost:5432/olgulve_test"
  export REDIS_URL="redis://localhost:6379/1"
  
  print_success "Environment setup complete"
}

# Run API tests
run_api_tests() {
  print_section "Running API tests"
  cd apps/api
  
  local test_cmd="npm test"
  
  if [[ "$COVERAGE" == "true" ]]; then
    test_cmd="$test_cmd -- --coverage"
  fi
  
  if [[ "$VERBOSE" == "true" ]]; then
    test_cmd="$test_cmd -- --verbose"
  fi
  
  if [[ "$WATCH" == "true" ]]; then
    test_cmd="$test_cmd -- --watch"
  fi
  
  print_info "Running: $test_cmd"
  
  if eval $test_cmd; then
    print_success "API tests passed"
    cd ../..
    return 0
  else
    print_error "API tests failed"
    cd ../..
    return 1
  fi
}

# Run Web tests  
run_web_tests() {
  print_section "Running Web tests"
  cd apps/web
  
  local test_cmd="npm test"
  
  if [[ "$COVERAGE" == "true" ]]; then
    test_cmd="$test_cmd -- --coverage"
  fi
  
  if [[ "$WATCH" == "true" ]]; then
    test_cmd="npm run test:watch"
  fi
  
  print_info "Running: $test_cmd"
  
  if eval $test_cmd; then
    print_success "Web tests passed"
    cd ../..
    return 0
  else
    print_error "Web tests failed"
    cd ../..
    return 1
  fi
}

# Run AI Services tests
run_ai_tests() {
  print_section "Running AI Services tests"
  cd apps/ai-services
  
  local test_cmd="pytest -v"
  
  if [[ "$COVERAGE" == "true" ]]; then
    test_cmd="$test_cmd --cov=src --cov-report=xml"
  fi
  
  if [[ "$QUICK" == "true" ]]; then
    test_cmd="$test_cmd -m 'not slow and not model and not gpu'"
  else
    test_cmd="$test_cmd -m 'not model and not gpu'"
  fi
  
  print_info "Running: $test_cmd"
  
  if eval $test_cmd; then
    print_success "AI Services tests passed"
    cd ../..
    return 0
  else
    print_error "AI Services tests failed"
    cd ../..
    return 1
  fi
}

# Run E2E tests
run_e2e_tests() {
  if [[ "$UNIT_ONLY" == "true" ]] || [[ "$INTEGRATION_ONLY" == "true" ]]; then
    return 0
  fi
  
  print_section "Running E2E tests"
  
  local test_cmd="npx playwright test"
  
  if [[ "$QUICK" == "true" ]]; then
    test_cmd="$test_cmd --grep '@smoke'"
  fi
  
  print_info "Running: $test_cmd"
  
  if eval $test_cmd; then
    print_success "E2E tests passed"
    return 0
  else
    print_error "E2E tests failed"
    return 1
  fi
}

# Main execution
main() {
  print_header
  setup_environment
  
  local failed_tests=()
  
  # Run tests based on configuration
  if [[ "$E2E_ONLY" == "true" ]]; then
    run_e2e_tests || failed_tests+=("E2E")
  elif [[ "$PARALLEL" == "true" ]] && [[ "$WATCH" != "true" ]]; then
    # Run in parallel
    print_section "Running tests in parallel"
    run_api_tests & run_web_tests & run_ai_tests &
    wait
    
    # Check if any background jobs failed
    for job in $(jobs -p); do
      if ! wait $job; then
        failed_tests+=("Parallel job")
      fi
    done
    
    # Run E2E after unit tests
    if [[ "${#failed_tests[@]}" -eq 0 ]]; then
      run_e2e_tests || failed_tests+=("E2E")
    fi
  else
    # Run sequentially
    if [[ "$E2E_ONLY" != "true" ]]; then
      run_api_tests || failed_tests+=("API")
      run_web_tests || failed_tests+=("Web")
      run_ai_tests || failed_tests+=("AI")
    fi
    
    if [[ "${#failed_tests[@]}" -eq 0 ]]; then
      run_e2e_tests || failed_tests+=("E2E")
    fi
  fi
  
  # Print results
  echo ""
  print_section "Test Results"
  
  if [[ "${#failed_tests[@]}" -eq 0 ]]; then
    print_success "All tests passed! 🎉"
    exit 0
  else
    print_error "Some tests failed: ${failed_tests[*]}"
    exit 1
  fi
}

# Handle script interruption
trap 'echo -e "\n${RED}❌ Test execution interrupted${NC}"; exit 130' INT TERM

# Run main function
main "$@"