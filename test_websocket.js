const io = require('socket.io-client');

// Test WebSocket connection to the estimation namespace
const socket = io('http://localhost:3001/estimation', {
  path: '/ws/socket.io',
  forceNew: true,
  timeout: 5000
});

console.log('🔌 Attempting to connect to estimation WebSocket...');

socket.on('connect', () => {
  console.log('✅ Connected to estimation WebSocket');
  console.log('Socket ID:', socket.id);
  
  // Test subscription
  const testData = {
    projectId: 'test_project_123',
    roomId: 'test_room_456',
    sessionId: 'test_session_' + Date.now()
  };
  
  console.log('📡 Subscribing to estimation updates:', testData);
  socket.emit('estimation:subscribe', testData);
  
  // Test calculation trigger
  setTimeout(() => {
    console.log('🧮 Triggering estimation calculation...');
    socket.emit('estimation:calculate', {
      ...testData,
      triggerType: 'test_trigger'
    });
  }, 2000);
  
  // Disconnect after 5 seconds
  setTimeout(() => {
    console.log('🔌 Disconnecting...');
    socket.disconnect();
    process.exit(0);
  }, 5000);
});

socket.on('connect_error', (error) => {
  console.error('❌ WebSocket connection error:', error.message);
  process.exit(1);
});

socket.on('disconnect', (reason) => {
  console.log('🔌 Disconnected:', reason);
});

// Listen for estimation events
socket.on('estimation:connected', (data) => {
  console.log('📡 Estimation service connected:', data);
});

socket.on('estimation:calculating', (data) => {
  console.log('🧮 Calculation started:', data);
});

socket.on('estimation:result', (data) => {
  console.log('✅ Estimation result received:', data);
});

socket.on('estimation:error', (error) => {
  console.error('❌ Estimation error:', error);
});

// Timeout handler
setTimeout(() => {
  console.error('❌ Connection timeout');
  process.exit(1);
}, 10000);