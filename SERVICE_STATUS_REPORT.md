# Service Status Report
Generated: 2025-08-27 22:23 UTC

## ✅ All Services Running Successfully

### 1. API Service (Port 3333)
- **Status**: ✅ Running
- **Health Check**: Healthy
- **Endpoint**: http://localhost:3333
- **Process**: npm run dev (Node.js/TypeScript)
- **Key Features**:
  - JWT refresh tokens with Redis
  - Comprehensive error handling
  - Swagger API documentation
  - Customer portal backend

### 2. Web Frontend (Port 3000)
- **Status**: ✅ Running
- **Framework**: Next.js 15.4.7
- **Endpoints**:
  - Local: http://localhost:3000
  - Network: http://192.168.50.134:3000
- **Process**: npm run dev
- **Environment**: .env.local configured

### 3. AI Services
- **Status**: ✅ Running
- **Components**:
  - Consumer Manager: Active
  - PreprocessorWorker: Running (PID: 2635031)
  - RoomDetectorWorker: Running (PID: 2635033)
  - ObjectDetectorWorker: Running (PID: 2635035)
  - ResultProcessorWorker: Running (PID: 2635037)
- **Models Loaded**:
  - YOLO v8n (Object Detection)
  - SAM vit_b (Segmentation)
- **Connections**:
  - RabbitMQ: Connected
  - MinIO: Connected

### 4. Docker Services
| Service | Status | Ports |
|---------|---------|-------|
| PostgreSQL | ✅ Up 2 days (healthy) | 5433:5432 |
| Redis | ✅ Up 2 days | 6379:6379 |
| RabbitMQ | ✅ Up 2 days (healthy) | 5672:5672, 15672:15672 |
| MinIO | ✅ Up 2 days (healthy) | 9002:9000, 9001:9001 |
| PGBouncer | ✅ Up 2 days | 6432:6432 |
| Nginx | ⚠️ Restarting | 80:80, 443:443 |

## Service Startup Logs Summary

### API Service
- Server running on port 3333
- All job processors initialized
- Database, Redis, RabbitMQ, MinIO connections healthy
- Minor warnings:
  - Rate limiting middleware updated (fixed)
  - Redis command queue warnings (non-critical)

### AI Services
- All 4 workers started successfully
- Models loaded (YOLO, SAM)
- RabbitMQ queues configured
- MinIO bucket access verified
- Minor warning: DeprecationWarning for datetime.utcnow() (non-critical)

### Web Frontend
- Development server ready
- Next.js 15.4.7 running
- Experiments enabled: optimizeCss, scrollRestoration
- No errors detected

## Known Issues
1. **Nginx**: Currently restarting - non-critical for development
2. **Auth endpoint**: Some timeout issues on /api/auth/validate - under investigation
3. **Redis warnings**: Command queue state errors - non-blocking

## Verification Commands
```bash
# Check API health
curl -s http://localhost:3333/api/health | jq '.'

# Check Web frontend
curl -I http://localhost:3000

# Check AI services
ps aux | grep "consumer.py"

# Check Docker services
docker ps --format "table {{.Names}}\t{{.Status}}"
```

## Log Files
- API: `/home/olgulve/OLGulveManager/OLGulveProjektManager/api.log`
- AI Services: `/home/olgulve/OLGulveManager/OLGulveProjektManager/ai-services.log`
- Web: `/home/olgulve/OLGulveManager/OLGulveProjektManager/web-dev.log`

## Summary
All critical services are operational and ready for development/testing. The system has been successfully restarted after cleaning up zombie processes and fixing startup errors.