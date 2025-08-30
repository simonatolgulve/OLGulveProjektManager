const io = require('socket.io-client');

console.log('=== Socket.IO Real-time Estimation Test ===');

// Test configuration
const API_URL = 'http://localhost:3001';
const TEST_PROJECT_ID = 'test-project-123';
const TEST_ROOM_ID = 'test-room-456';

console.log(`Connecting to: ${API_URL}/estimation`);

// Create Socket.IO client for estimation namespace
const socket = io(`${API_URL}/estimation`, {
  path: '/ws/socket.io',
  transports: ['websocket', 'polling'],
  reconnection: true,
  timeout: 5000
});

let connectionTimeout;

socket.on('connect', () => {
  console.log('✅ Connected to Socket.IO server');
  console.log('Socket ID:', socket.id);
  
  // Clear timeout
  clearTimeout(connectionTimeout);

  // Test subscription
  console.log('\n📡 Testing subscription...');
  socket.emit('estimation:subscribe', {
    projectId: TEST_PROJECT_ID,
    roomId: TEST_ROOM_ID,
    sessionId: `test_session_${Date.now()}`
  });
});

socket.on('estimation:connected', (data) => {
  console.log('✅ Estimation service connected:', data);
});

socket.on('estimation:subscribed', (data) => {
  console.log('✅ Successfully subscribed to estimation updates:', data);
  
  // Test calculation trigger
  console.log('\n🔄 Testing calculation trigger...');
  socket.emit('estimation:calculate', {
    projectId: TEST_PROJECT_ID,
    roomId: TEST_ROOM_ID,
    triggerType: 'manual_test'
  });
});

socket.on('estimation:calculating', (data) => {
  console.log('🔄 Calculation started:', data);
});

socket.on('estimation:result', (result) => {
  console.log('✅ Received estimation result:', {
    projectId: result.context?.projectId,
    roomId: result.context?.roomId,
    finalTotal: result.finalTotal
  });
});

socket.on('estimation:broadcast_update', (result) => {
  console.log('📡 Received broadcast update:', {
    triggerType: result.triggerType,
    projectId: result.context?.projectId
  });
});

socket.on('estimation:error', (error) => {
  console.error('❌ Estimation error:', error);
});

socket.on('connect_error', (error) => {
  console.error('❌ Connection failed:', error.message);
  process.exit(1);
});

socket.on('disconnect', (reason) => {
  console.log('🔌 Disconnected:', reason);
  process.exit(0);
});

// Set connection timeout
connectionTimeout = setTimeout(() => {
  console.error('❌ Connection timeout - Server may not be running');
  process.exit(1);
}, 5000);

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down...');
  socket.disconnect();
  process.exit(0);
});

console.log('⏱️ Waiting for connection...');