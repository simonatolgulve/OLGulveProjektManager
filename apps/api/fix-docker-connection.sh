#!/bin/bash

echo "Debugging PostgreSQL connection issue..."
echo "========================================="

# Check if ports are listening
echo -e "\n1. Checking ports:"
echo -n "Port 5432 (PostgreSQL): "
nc -zv localhost 5432 2>&1 | grep -o "succeeded\|failed"
echo -n "Port 6432 (PgBouncer): "
nc -zv localhost 6432 2>&1 | grep -o "succeeded\|failed"

# Check Docker status
echo -e "\n2. Docker status:"
if command -v docker &> /dev/null; then
    echo "Docker command found"
    echo -n "Docker daemon: "
    timeout 2 docker version &> /dev/null && echo "Running" || echo "Not responding"
else
    echo "Docker command not found"
fi

# Check Docker Desktop processes
echo -e "\n3. Docker Desktop processes:"
pgrep -la docker | head -5

# Check what's using the ports
echo -e "\n4. Port usage (may require sudo for full info):"
ss -tlpn 2>/dev/null | grep -E "5432|6432" || echo "Unable to get port details without sudo"

# Suggest solution
echo -e "\n5. Solution:"
echo "The issue appears to be that Docker Desktop backend is running but the Docker daemon"
echo "is not fully initialized. Port 5432 and 6432 are open but not responding properly."
echo ""
echo "Try these solutions:"
echo "1. Open Docker Desktop application GUI to ensure it's fully started"
echo "2. Check Docker Desktop settings and ensure it's running"
echo "3. Restart Docker Desktop: pkill -f 'Docker Desktop' && sleep 5 && docker-desktop &"
echo "4. Use a local PostgreSQL installation instead of Docker"
echo ""
echo "Alternative: Install PostgreSQL locally:"
echo "sudo apt update && sudo apt install postgresql postgresql-client"
echo "sudo -u postgres psql -c \"CREATE USER olgulve WITH PASSWORD 'MGJD1l97jPhN';\""
echo "sudo -u postgres psql -c \"CREATE DATABASE olgulve_db OWNER olgulve;\""