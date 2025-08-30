const io = require('socket.io-client');

// Test main namespace first
const socket = io('http://localhost:3333', {
  path: '/ws/socket.io',
  transports: ['polling'], // Start with polling
  upgrade: true // Allow upgrade to websocket
});

socket.on('connect', () => {
  console.log('✅ Connected to main namespace!');
  console.log('Socket ID:', socket.id);
  
  // Now test estimation namespace
  const estimationSocket = io('http://localhost:3333/estimation', {
    path: '/ws/socket.io',
    transports: ['polling'],
    upgrade: true
  });
  
  estimationSocket.on('connect', () => {
    console.log('✅ Connected to estimation namespace!');
    console.log('Estimation Socket ID:', estimationSocket.id);
    
    // Send test subscription
    estimationSocket.emit('estimation:subscribe', {
      projectId: 'test-project-123'
    });
    
    console.log('📤 Sent subscription request');
  });
  
  estimationSocket.on('estimation:connected', (data) => {
    console.log('✅ Received estimation:connected event:', data);
    console.log('\n🎉 ALL WEBSOCKET TESTS PASSED!');
    process.exit(0);
  });
  
  estimationSocket.on('connect_error', (error) => {
    console.log('❌ Estimation namespace connection error:', error.message);
  });
  
  setTimeout(() => {
    console.log('⏱️ Estimation namespace timeout');
    process.exit(1);
  }, 3000);
});

socket.on('connected', (data) => {
  console.log('✅ Received welcome message:', data);
});

socket.on('connect_error', (error) => {
  console.log('❌ Main namespace connection error:', error.message);
  console.log('Error type:', error.type);
  console.log('Error details:', error);
  process.exit(1);
});

setTimeout(() => {
  console.log('⏱️ Main namespace timeout');
  process.exit(1);
}, 5000);