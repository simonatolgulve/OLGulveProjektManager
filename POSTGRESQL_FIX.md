# PostgreSQL Connection Fix Guide

## Current Issue
Docker Desktop is not running properly, preventing PostgreSQL from starting at localhost:5432.

## Solution Options

### Option 1: Fix Docker Desktop (Recommended)
1. **Start Docker Desktop manually**:
   - Open your application menu and look for "Docker Desktop"
   - Or run in terminal: `systemctl --user start docker-desktop` (if using systemd)
   
2. **Wait for Docker to fully initialize** (can take 1-2 minutes)

3. **Start PostgreSQL with docker-compose**:
   ```bash
   cd /home/simon/Skrivebord/OLGulveProjektManager
   docker-compose up -d postgres pgbouncer
   ```

4. **Verify it's running**:
   ```bash
   docker ps | grep postgres
   ```

### Option 2: Install PostgreSQL Locally
1. **Install PostgreSQL**:
   ```bash
   sudo apt update
   sudo apt install -y postgresql postgresql-client postgresql-contrib
   ```

2. **Start PostgreSQL service**:
   ```bash
   sudo systemctl start postgresql
   sudo systemctl enable postgresql
   ```

3. **Create database and user**:
   ```bash
   sudo -u postgres psql
   ```
   Then in PostgreSQL prompt:
   ```sql
   CREATE USER olgulve WITH PASSWORD 'olgulve123';
   CREATE DATABASE olgulve_projekt_manager OWNER olgulve;
   GRANT ALL PRIVILEGES ON DATABASE olgulve_projekt_manager TO olgulve;
   \q
   ```

4. **Update your .env file** in `/home/simon/Skrivebord/OLGulveProjektManager/apps/api/.env`:
   ```
   DATABASE_URL="postgresql://olgulve:olgulve123@localhost:5432/olgulve_projekt_manager"
   ```

### Option 3: Use SQLite for Development (Immediate Solution)
If you need to continue development immediately without PostgreSQL:

1. **Update Prisma schema** to support SQLite temporarily
2. **Change DATABASE_URL** in .env to use SQLite:
   ```
   DATABASE_URL="file:./dev.db"
   ```

## Troubleshooting Docker

### Check Docker Status:
```bash
# Check if Docker daemon is running
docker version

# Check Docker Desktop status
systemctl --user status docker-desktop

# Try to start Docker manually
dockerd
```

### Common Docker Desktop Issues on Linux:
- Make sure virtualization is enabled in BIOS
- Check if Docker Desktop is properly installed
- Try restarting your system
- Check Docker Desktop logs: `journalctl --user -u docker-desktop`

## Next Steps After PostgreSQL is Running

Once PostgreSQL is available:

1. **Run migrations**:
   ```bash
   cd apps/api
   npx prisma migrate dev
   ```

2. **Generate Prisma Client**:
   ```bash
   npx prisma generate
   ```

3. **Start the API server**:
   ```bash
   npm run api:dev
   ```

## Need Help?
If Docker continues to fail, I recommend Option 2 (installing PostgreSQL locally) as it's more reliable and doesn't depend on Docker Desktop.