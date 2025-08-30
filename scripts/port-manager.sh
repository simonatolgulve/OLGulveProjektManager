#!/bin/bash

# OLGulve Project Port Manager
# Ensures all required ports are available before starting services

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Define all project ports
declare -A PORTS=(
    ["3000"]="Web Server (Next.js)"
    ["3001"]="Web Server Alt (Next.js)"
    ["3004"]="Web Server Alt 2 (Next.js)"
    ["3333"]="API Server"
    ["8000"]="AI Services"
    ["5432"]="PostgreSQL"
    ["5433"]="PostgreSQL Alt"
    ["6379"]="Redis"
    ["6380"]="Redis Alt"
    ["6432"]="PgBouncer"
    ["5672"]="RabbitMQ AMQP"
    ["15672"]="RabbitMQ Management"
    ["9000"]="MinIO API"
    ["9001"]="MinIO Console"
    ["80"]="Nginx HTTP"
    ["443"]="Nginx HTTPS"
    ["8080"]="Alternative HTTP"
)

# Function to check if running as root
check_root() {
    if [[ $EUID -eq 0 ]]; then
        echo "true"
    else
        echo "false"
    fi
}

# Function to get process info on a port
get_port_info() {
    local port=$1
    local info=$(ss -tulpn 2>/dev/null | grep ":$port " | head -1)
    
    if [[ -n "$info" ]]; then
        # Try to extract PID from the users field
        local pid=$(echo "$info" | grep -oP 'pid=\K[0-9]+' | head -1)
        
        if [[ -n "$pid" ]]; then
            # Get process name
            local cmd=$(ps -p "$pid" -o comm= 2>/dev/null || echo "unknown")
            echo "$pid:$cmd"
        else
            # Check if it's a Docker container or docker-proxy
            if echo "$info" | grep -q "0.0.0.0:$port\|:::$port"; then
                # Check for docker-proxy processes
                local docker_proxy_pid=$(ps aux | grep docker-proxy | grep -E "host-port $port " | awk '{print $2}' | head -1)
                if [[ -n "$docker_proxy_pid" ]]; then
                    echo "$docker_proxy_pid:docker-proxy"
                else
                    # Check Docker containers
                    local container=$(docker ps --format "table {{.Names}}\t{{.Ports}}" 2>/dev/null | grep ":$port->" | awk '{print $1}' | head -1)
                    if [[ -n "$container" ]]; then
                        echo "docker:$container"
                    else
                        echo "unknown:system"
                    fi
                fi
            else
                echo "unknown:system"
            fi
        fi
    fi
}

# Function to kill process on port
kill_port_process() {
    local port=$1
    local force=$2
    local description="${PORTS[$port]:-Unknown Service}"
    
    echo -e "${YELLOW}Checking port $port ($description)...${NC}"
    
    local info=$(get_port_info "$port")
    
    if [[ -z "$info" ]]; then
        echo -e "${GREEN}  ✓ Port $port is free${NC}"
        return 0
    fi
    
    local pid=$(echo "$info" | cut -d: -f1)
    local cmd=$(echo "$info" | cut -d: -f2)
    
    if [[ "$pid" == "docker" ]]; then
        echo -e "${BLUE}  ⚠ Port $port is used by Docker container: $cmd${NC}"
        
        if [[ "$force" == "true" ]]; then
            echo -e "${YELLOW}  → Stopping Docker container $cmd...${NC}"
            docker stop "$cmd" 2>/dev/null || true
            echo -e "${GREEN}  ✓ Docker container stopped${NC}"
        else
            echo -e "${YELLOW}  → Skipping Docker container (use --force to stop)${NC}"
        fi
    elif [[ "$pid" == "unknown" ]]; then
        echo -e "${RED}  ⚠ Port $port is in use by system process${NC}"
        
        if [[ "$(check_root)" == "true" ]] && [[ "$force" == "true" ]]; then
            # Try fuser as root
            fuser -k "$port/tcp" 2>/dev/null || true
            sleep 1
            
            if [[ -z "$(get_port_info $port)" ]]; then
                echo -e "${GREEN}  ✓ Port $port freed${NC}"
            else
                echo -e "${RED}  ✗ Could not free port $port${NC}"
            fi
        else
            echo -e "${YELLOW}  → Cannot kill system process (need sudo + --force)${NC}"
        fi
    else
        echo -e "${BLUE}  ⚠ Port $port is used by: $cmd (PID: $pid)${NC}"
        
        # Check if it's our own process or docker-proxy
        if [[ "$cmd" == "node" ]] || [[ "$cmd" == "next-server" ]] || [[ "$cmd" == "python" ]] || [[ "$cmd" == "uvicorn" ]] || [[ "$cmd" == "docker-proxy" ]]; then
            if [[ "$cmd" == "docker-proxy" ]]; then
                echo -e "${YELLOW}  → Found orphaned docker-proxy process${NC}"
                if [[ "$force" == "true" ]]; then
                    echo -e "${YELLOW}  → Attempting to kill docker-proxy $pid (may require sudo)...${NC}"
                    sudo kill -9 "$pid" 2>/dev/null || kill -9 "$pid" 2>/dev/null || echo -e "${RED}  → Need sudo to kill docker-proxy${NC}"
                else
                    echo -e "${YELLOW}  → Use --force and sudo to kill docker-proxy${NC}"
                    return
                fi
            else
                echo -e "${YELLOW}  → Killing process $pid ($cmd)...${NC}"
                kill -9 "$pid" 2>/dev/null || true
            fi
            sleep 1
            
            if [[ -z "$(get_port_info $port)" ]]; then
                echo -e "${GREEN}  ✓ Port $port freed${NC}"
            else
                echo -e "${RED}  ✗ Could not free port $port${NC}"
            fi
        else
            if [[ "$force" == "true" ]]; then
                echo -e "${YELLOW}  → Force killing process $pid ($cmd)...${NC}"
                kill -9 "$pid" 2>/dev/null || true
                sleep 1
                
                if [[ -z "$(get_port_info $port)" ]]; then
                    echo -e "${GREEN}  ✓ Port $port freed${NC}"
                else
                    echo -e "${RED}  ✗ Could not free port $port${NC}"
                fi
            else
                echo -e "${YELLOW}  → Skipping non-project process (use --force to kill)${NC}"
            fi
        fi
    fi
}

# Function to check all ports
check_all_ports() {
    local has_conflicts=false
    local output=""
    
    echo -e "${BLUE}════════════════════════════════════════════════════════${NC}"
    echo -e "${BLUE}           OLGulve Project Port Status Check             ${NC}"
    echo -e "${BLUE}════════════════════════════════════════════════════════${NC}\n"
    
    # Collect output and track conflicts
    for port in "${!PORTS[@]}"; do
        local description="${PORTS[$port]}"
        local info=$(get_port_info "$port")
        
        if [[ -z "$info" ]]; then
            output="${output}${GREEN}✓${NC} Port ${YELLOW}$port${NC} ($description): ${GREEN}FREE${NC}\n"
        else
            has_conflicts=true
            local pid=$(echo "$info" | cut -d: -f1)
            local cmd=$(echo "$info" | cut -d: -f2)
            
            if [[ "$pid" == "docker" ]]; then
                output="${output}${RED}✗${NC} Port ${YELLOW}$port${NC} ($description): ${RED}IN USE${NC} by Docker container: $cmd\n"
            elif [[ "$pid" == "unknown" ]]; then
                output="${output}${RED}✗${NC} Port ${YELLOW}$port${NC} ($description): ${RED}IN USE${NC} by system process\n"
            else
                output="${output}${RED}✗${NC} Port ${YELLOW}$port${NC} ($description): ${RED}IN USE${NC} by $cmd (PID: $pid)\n"
            fi
        fi
    done
    
    # Sort and display output
    echo -e "$output" | sort -t: -k1 -n
    
    echo ""
    
    if [[ "$has_conflicts" == "true" ]]; then
        echo -e "${YELLOW}⚠ Port conflicts detected!${NC}"
        echo -e "Run '${GREEN}$0 clean${NC}' to free all ports"
        echo -e "Run '${GREEN}$0 clean --force${NC}' to force kill all processes"
        return 1
    else
        echo -e "${GREEN}✓ All ports are available!${NC}"
        return 0
    fi
}

# Function to clean all ports
clean_all_ports() {
    local force=$1
    
    echo -e "${BLUE}════════════════════════════════════════════════════════${NC}"
    echo -e "${BLUE}           Cleaning OLGulve Project Ports                ${NC}"
    echo -e "${BLUE}════════════════════════════════════════════════════════${NC}\n"
    
    # Sort ports numerically
    local sorted_ports=($(for port in "${!PORTS[@]}"; do echo "$port"; done | sort -n))
    
    for port in "${sorted_ports[@]}"; do
        kill_port_process "$port" "$force"
    done
    
    echo -e "\n${BLUE}════════════════════════════════════════════════════════${NC}"
    echo -e "${GREEN}Port cleanup complete!${NC}"
    echo -e "${BLUE}════════════════════════════════════════════════════════${NC}"
}

# Function to clean specific service ports
clean_service_ports() {
    local service=$1
    local force=$2
    
    case "$service" in
        web)
            echo -e "${YELLOW}Cleaning Web Server ports...${NC}"
            kill_port_process "3000" "$force"
            kill_port_process "3001" "$force"
            kill_port_process "3004" "$force"
            ;;
        api)
            echo -e "${YELLOW}Cleaning API Server port...${NC}"
            kill_port_process "3333" "$force"
            ;;
        ai)
            echo -e "${YELLOW}Cleaning AI Services port...${NC}"
            kill_port_process "8000" "$force"
            ;;
        db)
            echo -e "${YELLOW}Cleaning Database ports...${NC}"
            kill_port_process "5432" "$force"
            kill_port_process "5433" "$force"
            kill_port_process "6432" "$force"
            ;;
        redis)
            echo -e "${YELLOW}Cleaning Redis ports...${NC}"
            kill_port_process "6379" "$force"
            kill_port_process "6380" "$force"
            ;;
        rabbitmq)
            echo -e "${YELLOW}Cleaning RabbitMQ ports...${NC}"
            kill_port_process "5672" "$force"
            kill_port_process "15672" "$force"
            ;;
        minio)
            echo -e "${YELLOW}Cleaning MinIO ports...${NC}"
            kill_port_process "9000" "$force"
            kill_port_process "9001" "$force"
            ;;
        nginx)
            echo -e "${YELLOW}Cleaning Nginx ports...${NC}"
            kill_port_process "80" "$force"
            kill_port_process "443" "$force"
            kill_port_process "8080" "$force"
            ;;
        *)
            echo -e "${RED}Unknown service: $service${NC}"
            echo "Available services: web, api, ai, db, redis, rabbitmq, minio, nginx"
            exit 1
            ;;
    esac
}

# Function to wait for port to be free
wait_for_port() {
    local port=$1
    local timeout=${2:-30}
    local elapsed=0
    
    echo -e "${YELLOW}Waiting for port $port to be free...${NC}"
    
    while [[ $elapsed -lt $timeout ]]; do
        if [[ -z "$(get_port_info $port)" ]]; then
            echo -e "${GREEN}✓ Port $port is now free${NC}"
            return 0
        fi
        
        sleep 1
        elapsed=$((elapsed + 1))
        echo -n "."
    done
    
    echo -e "\n${RED}✗ Timeout waiting for port $port${NC}"
    return 1
}

# Main script logic
main() {
    local command=${1:-check}
    local force=false
    
    # Check for force flag
    if [[ "$2" == "--force" ]] || [[ "$2" == "-f" ]]; then
        force=true
    fi
    
    case "$command" in
        check)
            check_all_ports
            ;;
        clean)
            clean_all_ports "$force"
            ;;
        clean-service)
            if [[ -z "$2" ]]; then
                echo -e "${RED}Error: Service name required${NC}"
                echo "Usage: $0 clean-service <service> [--force]"
                echo "Services: web, api, ai, db, redis, rabbitmq, minio, nginx"
                exit 1
            fi
            clean_service_ports "$2" "$force"
            ;;
        wait)
            if [[ -z "$2" ]]; then
                echo -e "${RED}Error: Port number required${NC}"
                echo "Usage: $0 wait <port> [timeout]"
                exit 1
            fi
            wait_for_port "$2" "$3"
            ;;
        help)
            echo "OLGulve Project Port Manager"
            echo ""
            echo "Usage: $0 [command] [options]"
            echo ""
            echo "Commands:"
            echo "  check                    Check status of all project ports"
            echo "  clean [--force]          Clean all project ports"
            echo "  clean-service <service>  Clean ports for specific service"
            echo "  wait <port> [timeout]    Wait for a port to be free"
            echo "  help                     Show this help message"
            echo ""
            echo "Services:"
            echo "  web       - Web server ports (3000, 3001, 3004)"
            echo "  api       - API server port (3333)"
            echo "  ai        - AI services port (8000)"
            echo "  db        - Database ports (5432, 5433, 6432)"
            echo "  redis     - Redis ports (6379, 6380)"
            echo "  rabbitmq  - RabbitMQ ports (5672, 15672)"
            echo "  minio     - MinIO ports (9000, 9001)"
            echo "  nginx     - Nginx ports (80, 443, 8080)"
            echo ""
            echo "Options:"
            echo "  --force, -f    Force kill all processes (including Docker and system)"
            ;;
        *)
            echo -e "${RED}Unknown command: $command${NC}"
            echo "Use '$0 help' for usage information"
            exit 1
            ;;
    esac
}

# Run main function
main "$@"