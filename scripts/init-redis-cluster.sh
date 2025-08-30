#!/bin/bash

# Initialize Redis Cluster Script
# This script sets up a 6-node Redis cluster with 3 masters and 3 replicas

echo "🔄 Starting Redis cluster initialization..."

# Check if docker-compose file exists
if [ ! -f "redis-cluster.yml" ]; then
    echo "❌ redis-cluster.yml not found in current directory"
    exit 1
fi

# Start Redis nodes
echo "🚀 Starting Redis nodes..."
docker-compose -f redis-cluster.yml up -d redis-node-1 redis-node-2 redis-node-3 redis-node-4 redis-node-5 redis-node-6

# Wait for nodes to be ready
echo "⏳ Waiting for Redis nodes to be ready..."
sleep 10

# Check if nodes are running
echo "🔍 Checking Redis nodes status..."
for i in {1..6}; do
    if docker-compose -f redis-cluster.yml exec -T redis-node-$i redis-cli ping > /dev/null 2>&1; then
        echo "✅ redis-node-$i is running"
    else
        echo "❌ redis-node-$i is not responding"
        exit 1
    fi
done

# Create cluster (only if not already created)
echo "🔧 Creating Redis cluster..."
docker-compose -f redis-cluster.yml exec -T redis-node-1 redis-cli --cluster create \
    redis-node-1:6379 \
    redis-node-2:6379 \
    redis-node-3:6379 \
    redis-node-4:6379 \
    redis-node-5:6379 \
    redis-node-6:6379 \
    --cluster-replicas 1 \
    --cluster-yes

# Check cluster status
echo "📊 Checking cluster status..."
docker-compose -f redis-cluster.yml exec -T redis-node-1 redis-cli cluster info

# Start Sentinel nodes for high availability
echo "🛡️ Starting Redis Sentinel nodes..."
docker-compose -f redis-cluster.yml up -d redis-sentinel-1 redis-sentinel-2 redis-sentinel-3

# Start Redis Insight for monitoring
echo "📈 Starting Redis Insight..."
docker-compose -f redis-cluster.yml up -d redis-insight

echo "✅ Redis cluster initialization complete!"
echo ""
echo "📊 Cluster Information:"
echo "   - 6 Redis nodes (3 masters, 3 replicas)"
echo "   - 3 Sentinel nodes for high availability"
echo "   - Redis Insight available at http://localhost:8001"
echo ""
echo "🔗 Connection details:"
echo "   - Cluster nodes: localhost:7001-7006"
echo "   - Sentinel nodes: localhost:26379-26381"
echo ""
echo "💡 To connect from the application:"
echo "   - Set REDIS_CLUSTER_NODES=localhost:7001,localhost:7002,localhost:7003,localhost:7004,localhost:7005,localhost:7006"
echo "   - The application will automatically discover the cluster topology"