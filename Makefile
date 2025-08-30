# OLGulve Project Manager - Server Setup Makefile
# Complete setup automation for easy server migration

.PHONY: help setup install-deps setup-env check-deps start-infra migrate-db start-services health-check
.PHONY: stop clean logs test build deploy backup restore status
.PHONY: install-docker install-node install-python setup-python-env
.PHONY: redis-cluster-up redis-cluster-down redis-cluster-init redis-cluster-status cache-stats cache-warm cache-report
.PHONY: port-check port-clean port-clean-force
.DEFAULT_GOAL := help

# Configuration
PROJECT_NAME = olgulve-project-manager
API_PORT = 3333
WEB_PORT = 3000
AI_PORT = 8000
POSTGRES_PORT = 5432
REDIS_PORT = 6379
RABBITMQ_PORT = 5672
MINIO_PORT = 9000
WEBSOCKET_PORT = 8765

# Colors for output
YELLOW = \033[1;33m
GREEN = \033[0;32m
RED = \033[0;31m
NC = \033[0m

help: ## Display this help message
	@echo "$(YELLOW)OLGulve Project Manager - Server Setup$(NC)"
	@echo "======================================"
	@echo ""
	@echo "Available targets:"
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  $(GREEN)%-20s$(NC) %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo ""
	@echo "Quick start: make setup && make start"

setup: ## Complete server setup (dependencies + environment + infrastructure)
	@echo "$(YELLOW)Starting complete server setup...$(NC)"
	@$(MAKE) check-deps
	@$(MAKE) install-deps
	@$(MAKE) setup-env
	@$(MAKE) start-infra
	@$(MAKE) migrate-db
	@echo "$(GREEN)✓ Server setup complete!$(NC)"

install-deps: ## Install all dependencies (Docker, Node.js, Python)
	@echo "$(YELLOW)Installing dependencies...$(NC)"
	@$(MAKE) install-docker
	@$(MAKE) install-node
	@$(MAKE) install-python
	@$(MAKE) setup-python-env

install-docker: ## Install Docker and Docker Compose
	@echo "$(YELLOW)Checking Docker installation...$(NC)"
	@if ! command -v docker >/dev/null 2>&1; then \
		echo "Installing Docker..."; \
		curl -fsSL https://get.docker.com -o get-docker.sh; \
		sudo sh get-docker.sh; \
		sudo usermod -aG docker $$USER; \
		rm get-docker.sh; \
		echo "$(GREEN)✓ Docker installed$(NC)"; \
	else \
		echo "$(GREEN)✓ Docker already installed$(NC)"; \
	fi
	@if ! command -v docker-compose >/dev/null 2>&1; then \
		echo "Installing Docker Compose..."; \
		sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$$(uname -s)-$$(uname -m)" -o /usr/local/bin/docker-compose; \
		sudo chmod +x /usr/local/bin/docker-compose; \
		echo "$(GREEN)✓ Docker Compose installed$(NC)"; \
	else \
		echo "$(GREEN)✓ Docker Compose already installed$(NC)"; \
	fi

install-node: ## Install Node.js and npm
	@echo "$(YELLOW)Checking Node.js installation...$(NC)"
	@if ! command -v node >/dev/null 2>&1; then \
		echo "Installing Node.js..."; \
		curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -; \
		sudo apt-get install -y nodejs; \
		echo "$(GREEN)✓ Node.js installed$(NC)"; \
	else \
		echo "$(GREEN)✓ Node.js already installed (version: $$(node --version))$(NC)"; \
	fi
	@npm install --legacy-peer-deps

install-python: ## Install Python and pip
	@echo "$(YELLOW)Checking Python installation...$(NC)"
	@if ! command -v python3 >/dev/null 2>&1; then \
		echo "Installing Python..."; \
		sudo apt-get update; \
		sudo apt-get install -y python3 python3-pip python3-venv; \
		echo "$(GREEN)✓ Python installed$(NC)"; \
	else \
		echo "$(GREEN)✓ Python already installed (version: $$(python3 --version))$(NC)"; \
	fi

setup-python-env: ## Setup Python virtual environment for AI services
	@echo "$(YELLOW)Setting up Python environment for AI services...$(NC)"
	@if [ ! -d "apps/ai-services/venv" ]; then \
		cd apps/ai-services && python3 -m venv venv; \
		echo "$(GREEN)✓ Python virtual environment created$(NC)"; \
	else \
		echo "$(GREEN)✓ Python virtual environment already exists$(NC)"; \
	fi
	@cd apps/ai-services && venv/bin/python -m pip install -r requirements.txt
	@echo "$(GREEN)✓ Python dependencies installed$(NC)"

setup-env: ## Setup environment files
	@echo "$(YELLOW)Setting up environment files...$(NC)"
	@if [ ! -f .env ]; then \
		cp .env.example .env 2>/dev/null || echo "# Environment variables" > .env; \
		echo "$(GREEN)✓ .env file created$(NC)"; \
	else \
		echo "$(GREEN)✓ .env file already exists$(NC)"; \
	fi

check-deps: ## Check if all dependencies are installed
	@echo "$(YELLOW)Checking dependencies...$(NC)"
	@command -v docker >/dev/null 2>&1 || (echo "$(RED)✗ Docker not found$(NC)" && exit 1)
	@command -v docker-compose >/dev/null 2>&1 || (echo "$(RED)✗ Docker Compose not found$(NC)" && exit 1)
	@command -v node >/dev/null 2>&1 || (echo "$(RED)✗ Node.js not found$(NC)" && exit 1)
	@command -v npm >/dev/null 2>&1 || (echo "$(RED)✗ npm not found$(NC)" && exit 1)
	@command -v python3 >/dev/null 2>&1 || (echo "$(RED)✗ Python3 not found$(NC)" && exit 1)
	@echo "$(GREEN)✓ All dependencies found$(NC)"

start-infra: ## Start Docker infrastructure (PostgreSQL, Redis, RabbitMQ, MinIO)
	@echo "$(YELLOW)Checking and cleaning ports for infrastructure...$(NC)"
	@./scripts/port-manager.sh clean-service db || true
	@./scripts/port-manager.sh clean-service redis || true
	@./scripts/port-manager.sh clean-service rabbitmq || true
	@./scripts/port-manager.sh clean-service minio || true
	@./scripts/port-manager.sh clean-service nginx || true
	@echo "$(YELLOW)Starting Docker infrastructure...$(NC)"
	@docker-compose up -d postgres pgbouncer rabbitmq redis minio nginx
	@echo "$(YELLOW)Waiting for services to be ready...$(NC)"
	@sleep 10
	@echo "$(GREEN)✓ Infrastructure started$(NC)"

migrate-db: ## Run database migrations
	@echo "$(YELLOW)Running database migrations...$(NC)"
	@cd apps/api && npx prisma generate
	@cd apps/api && npx prisma migrate dev --name auto_migration || true
	@echo "$(GREEN)✓ Database migrations complete$(NC)"

start-services: ## Start application services (API, Web, AI)
	@echo "$(YELLOW)Cleaning ports for application services...$(NC)"
	@./scripts/port-manager.sh clean-service web --force
	@./scripts/port-manager.sh clean-service api --force
	@./scripts/port-manager.sh clean-service ai --force
	@echo "$(YELLOW)Starting application services...$(NC)"
	@$(MAKE) start-api &
	@$(MAKE) start-web &
	@$(MAKE) start-ai &
	@sleep 15
	@$(MAKE) health-check

start-api: ## Start API server
	@echo "$(YELLOW)Ensuring port $(API_PORT) is free for API server...$(NC)"
	@./scripts/port-manager.sh wait $(API_PORT) 5 || ./scripts/port-manager.sh clean-service api --force
	@echo "$(YELLOW)Starting API server...$(NC)"
	@cd apps/api && npm run dev > ../../api.log 2>&1 &
	@echo "$(GREEN)✓ API server started (port $(API_PORT))$(NC)"

start-web: ## Start web server
	@echo "$(YELLOW)Ensuring port $(WEB_PORT) is free for web server...$(NC)"
	@./scripts/port-manager.sh wait $(WEB_PORT) 5 || ./scripts/port-manager.sh clean-service web --force
	@echo "$(YELLOW)Starting web server...$(NC)"
	@cd apps/web && PORT=$(WEB_PORT) npm run dev > ../../web.log 2>&1 &
	@echo "$(GREEN)✓ Web server started (port $(WEB_PORT))$(NC)"

start-ai: ## Start AI services
	@echo "$(YELLOW)Ensuring port $(AI_PORT) is free for AI services...$(NC)"
	@./scripts/port-manager.sh wait $(AI_PORT) 5 || ./scripts/port-manager.sh clean-service ai --force
	@echo "$(YELLOW)Starting AI services...$(NC)"
	@cd apps/ai-services && venv/bin/python -m uvicorn src.main:app --host 0.0.0.0 --port $(AI_PORT) --reload > ../../ai-services.log 2>&1 &
	@echo "$(GREEN)✓ AI services started (port $(AI_PORT))$(NC)"

start-websocket: ## Start AI WebSocket server for real-time updates
	@echo "$(YELLOW)Ensuring port $(WEBSOCKET_PORT) is free for WebSocket server...$(NC)"
	@./scripts/port-manager.sh wait $(WEBSOCKET_PORT) 5 || ./scripts/port-manager.sh clean-service websocket --force
	@echo "$(YELLOW)Starting AI WebSocket server...$(NC)"
	@cd apps/ai-services && venv/bin/python start_websocket_server.py --host 0.0.0.0 --port $(WEBSOCKET_PORT) > ../../websocket-server.log 2>&1 &
	@echo "$(GREEN)✓ AI WebSocket server started (port $(WEBSOCKET_PORT))$(NC)"

start-ai-full: ## Start AI services with WebSocket server
	@$(MAKE) start-ai
	@$(MAKE) start-websocket

start: ## Start all services (infrastructure + applications)
	@echo "$(YELLOW)Starting all services...$(NC)"
	@$(MAKE) start-infra
	@$(MAKE) start-services
	@echo "$(GREEN)✓ All services started!$(NC)"

safe-start: ## Safe start with automatic port cleanup
	@./scripts/safe-start.sh

health-check: ## Check health of all services
	@echo "$(YELLOW)Running health checks...$(NC)"
	@curl -s http://localhost:$(API_PORT)/health >/dev/null 2>&1 && echo "$(GREEN)✓ API healthy$(NC)" || echo "$(RED)✗ API unhealthy$(NC)"
	@curl -s http://localhost:$(WEB_PORT) >/dev/null 2>&1 && echo "$(GREEN)✓ Web healthy$(NC)" || echo "$(RED)✗ Web unhealthy$(NC)"
	@curl -s http://localhost:$(AI_PORT)/health >/dev/null 2>&1 && echo "$(GREEN)✓ AI services healthy$(NC)" || echo "$(RED)✗ AI services unhealthy$(NC)"

status: ## Show status of all services
	@echo "$(YELLOW)Service Status:$(NC)"
	@echo "==============="
	@docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep olgulve || echo "No Docker services running"
	@echo ""
	@echo "$(YELLOW)Application Services:$(NC)"
	@ps aux | grep -E "(node|uvicorn)" | grep -v grep || echo "No application services running"

port-check: ## Check status of all project ports
	@./scripts/port-manager.sh check

port-clean: ## Clean all project ports (safe mode)
	@./scripts/port-manager.sh clean

port-clean-force: ## Force clean all project ports (kills Docker and system processes)
	@./scripts/port-manager.sh clean --force

port-clean-orphans: ## Clean orphaned Docker proxy processes (requires sudo)
	@echo "$(YELLOW)This requires sudo privileges to clean orphaned Docker processes$(NC)"
	@sudo ./scripts/cleanup-docker-orphans.sh

stop: ## Stop all services
	@echo "$(YELLOW)Stopping all services...$(NC)"
	@pkill -f "uvicorn src.main:app" || true
	@pkill -f "next dev" || true
	@pkill -f "tsx src/main.ts" || true
	@docker-compose down
	@echo "$(GREEN)✓ All services stopped$(NC)"

clean: ## Clean up containers and volumes
	@echo "$(YELLOW)Cleaning up...$(NC)"
	@docker-compose down -v
	@docker system prune -f
	@echo "$(GREEN)✓ Cleanup complete$(NC)"

logs: ## Show logs for all services
	@echo "$(YELLOW)Showing logs...$(NC)"
	@echo "=== API Logs ==="
	@tail -n 20 api.log 2>/dev/null || echo "No API logs found"
	@echo ""
	@echo "=== Web Logs ==="
	@tail -n 20 web.log 2>/dev/null || echo "No Web logs found"
	@echo ""
	@echo "=== AI Services Logs ==="
	@tail -n 20 ai-services.log 2>/dev/null || echo "No AI services logs found"

test: ## Run all tests
	@echo "$(YELLOW)Running tests...$(NC)"
	@cd apps/api && npm test
	@cd apps/web && npm test
	@echo "$(GREEN)✓ All tests completed$(NC)"

build: ## Build all applications
	@echo "$(YELLOW)Building applications...$(NC)"
	@cd apps/api && npm run build
	@cd apps/web && npm run build
	@echo "$(GREEN)✓ Build complete$(NC)"

deploy: ## Deploy to production (build + start)
	@echo "$(YELLOW)Deploying to production...$(NC)"
	@$(MAKE) build
	@$(MAKE) start-infra
	@$(MAKE) migrate-db
	@cd apps/api && npm start &
	@cd apps/web && npm start &
	@$(MAKE) start-ai &
	@echo "$(GREEN)✓ Production deployment complete$(NC)"

backup: ## Backup database
	@echo "$(YELLOW)Creating database backup...$(NC)"
	@docker exec olgulve-postgres pg_dump -U olgulve olgulve_db > backup-$(shell date +%Y%m%d-%H%M%S).sql
	@echo "$(GREEN)✓ Database backup created$(NC)"

restore: ## Restore database from backup (usage: make restore BACKUP=filename.sql)
	@echo "$(YELLOW)Restoring database from $(BACKUP)...$(NC)"
	@docker exec -i olgulve-postgres psql -U olgulve olgulve_db < $(BACKUP)
	@echo "$(GREEN)✓ Database restored$(NC)"

# Development helpers
dev: ## Start development environment
	@$(MAKE) setup
	@$(MAKE) start

restart: ## Restart all services
	@$(MAKE) stop
	@$(MAKE) start

reset: ## Reset everything (clean + setup + start)
	@$(MAKE) clean
	@$(MAKE) setup
	@$(MAKE) start

info: ## Show service URLs and credentials
	@echo "$(YELLOW)Service Information:$(NC)"
	@echo "==================="
	@echo "$(GREEN)Web Application:$(NC) http://localhost:$(WEB_PORT)"
	@echo "$(GREEN)API Server:$(NC) http://localhost:$(API_PORT)"
	@echo "$(GREEN)AI Services:$(NC) http://localhost:$(AI_PORT)"
	@echo "$(GREEN)RabbitMQ Management:$(NC) http://localhost:15672 (admin/changeme)"
	@echo "$(GREEN)MinIO Console:$(NC) http://localhost:9001 (minioadmin/changeme)"
	@echo "$(GREEN)PostgreSQL:$(NC) localhost:$(POSTGRES_PORT) (olgulve/changeme)"
	@echo "$(GREEN)Redis Insight:$(NC) http://localhost:8001"
	@echo ""
	@echo "$(YELLOW)Cache Endpoints:$(NC)"
	@echo "$(GREEN)Cache Statistics:$(NC) http://localhost:$(API_PORT)/api/cache/stats"
	@echo "$(GREEN)Cache Metrics:$(NC) http://localhost:$(API_PORT)/api/cache/metrics"
	@echo "$(GREEN)Cache Report:$(NC) http://localhost:$(API_PORT)/api/cache/report"
	@echo ""
	@echo "$(YELLOW)Log files:$(NC)"
	@echo "- API: api.log"
	@echo "- Web: web.log"
	@echo "- AI Services: ai-services.log"

# Redis Cluster Management
redis-cluster-up: ## Start Redis cluster nodes
	@echo "$(YELLOW)Starting Redis cluster...$(NC)"
	@docker-compose -f redis-cluster.yml up -d
	@echo "$(GREEN)✓ Redis cluster started$(NC)"

redis-cluster-down: ## Stop Redis cluster nodes
	@echo "$(YELLOW)Stopping Redis cluster...$(NC)"
	@docker-compose -f redis-cluster.yml down
	@echo "$(GREEN)✓ Redis cluster stopped$(NC)"

redis-cluster-init: ## Initialize Redis cluster
	@echo "$(YELLOW)Initializing Redis cluster...$(NC)"
	@./scripts/init-redis-cluster.sh
	@echo "$(GREEN)✓ Redis cluster initialized$(NC)"

redis-cluster-status: ## Check Redis cluster status
	@echo "$(YELLOW)Redis cluster status:$(NC)"
	@docker-compose -f redis-cluster.yml exec -T redis-node-1 redis-cli cluster info 2>/dev/null || echo "Cluster not running"
	@echo ""
	@echo "$(YELLOW)Redis cluster nodes:$(NC)"
	@docker-compose -f redis-cluster.yml exec -T redis-node-1 redis-cli cluster nodes 2>/dev/null || echo "Cluster not running"

cache-stats: ## View cache statistics
	@echo "$(YELLOW)Fetching cache statistics...$(NC)"
	@curl -s http://localhost:$(API_PORT)/api/cache/stats | python3 -m json.tool 2>/dev/null || echo "API server not running or JSON formatting failed"

cache-warm: ## Warm cache with frequently accessed data
	@echo "$(YELLOW)Warming cache...$(NC)"
	@curl -X POST http://localhost:$(API_PORT)/api/cache/warm -H "Content-Type: application/json" 2>/dev/null && echo "$(GREEN)✓ Cache warmed$(NC)" || echo "$(RED)✗ Failed to warm cache$(NC)"

cache-report: ## Generate cache performance report
	@echo "$(YELLOW)Generating cache report...$(NC)"
	@curl -s http://localhost:$(API_PORT)/api/cache/report?hours=24 | python3 -m json.tool 2>/dev/null || echo "API server not running or JSON formatting failed"
