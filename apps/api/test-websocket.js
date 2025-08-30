const WebSocket = require('ws');

console.log('Testing WebSocket connection...');

const ws = new WebSocket('ws://localhost:3333/ws');

ws.on('open', () => {
  console.log('✅ WebSocket connected');
  
  // Join a test project
  const projectId = 'test-project-123';
  console.log(`📡 Joining project: ${projectId}`);
  
  ws.send(JSON.stringify({
    type: 'estimation.join_project',
    data: { projectId }
  }));
  
  // Test joining a room
  setTimeout(() => {
    const roomId = 'test-room-456';
    console.log(`🏠 Joining room: ${roomId}`);
    
    ws.send(JSON.stringify({
      type: 'estimation.join_room',
      data: { roomId }
    }));
  }, 1000);
  
  // Test heartbeat
  setTimeout(() => {
    console.log('💓 Sending ping');
    ws.send(JSON.stringify({
      type: 'ping'
    }));
  }, 2000);
});

ws.on('message', (data) => {
  try {
    const message = JSON.parse(data.toString());
    console.log('📨 Received:', message.type, message.data ? '(with data)' : '');
    
    if (message.type === 'estimation.joined_project') {
      console.log('✅ Successfully joined project');
    } else if (message.type === 'estimation.joined_room') {
      console.log('✅ Successfully joined room');
    } else if (message.type === 'pong') {
      console.log('💓 Received pong');
    } else if (message.type === 'connected') {
      console.log('🔌 Connection confirmed');
    } else {
      console.log('📋 Message details:', JSON.stringify(message, null, 2));
    }
  } catch (error) {
    console.error('Error parsing message:', error);
    console.log('Raw message:', data.toString());
  }
});

ws.on('error', (error) => {
  console.error('❌ WebSocket error:', error);
});

ws.on('close', (code, reason) => {
  console.log(`🔌 Connection closed: ${code} - ${reason}`);
});

// Close after 10 seconds
setTimeout(() => {
  console.log('🛑 Closing connection');
  ws.close();
  process.exit(0);
}, 10000);