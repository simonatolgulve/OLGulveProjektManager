import * as amqp from 'amqplib';

let connection: any | null = null;
let channel: any | null = null;

// Queue names
export const QUEUES = {
  PDF_UPLOADED: 'pdf.uploaded',
  IMAGES_READY: 'images.ready',
  ROOMS_DETECTED: 'rooms.detected',
  OBJECTS_DETECTED: 'objects.detected',
  PROCESSING_COMPLETE: 'processing.complete',
  AI_RESULTS: 'ai.results',
  // Dead letter and retry queues
  DEAD_LETTER: 'dead.letter',
  RETRY_QUEUE: 'retry.queue',
  FAILED_JOBS: 'failed.jobs'
};

// Exchange names
export const EXCHANGES = {
  MAIN: 'main.exchange',
  DEAD_LETTER: 'dlx.exchange',
  RETRY: 'retry.exchange'
};

/**
 * Initialize RabbitMQ connection and channels
 */
export async function initializeRabbitMQ(): Promise<void> {
  try {
    console.log('Connecting to RabbitMQ...');
    
    const rabbitmqUrl = process.env.RABBITMQ_URL || 'amqp://localhost:5672';
    connection = await amqp.connect(rabbitmqUrl);
    
    channel = await connection.createChannel();
    
    // Declare exchanges first
    await channel.assertExchange(EXCHANGES.MAIN, 'topic', { durable: true });
    await channel.assertExchange(EXCHANGES.DEAD_LETTER, 'direct', { durable: true });
    await channel.assertExchange(EXCHANGES.RETRY, 'direct', { durable: true });
    
    // Declare dead letter queue
    await channel.assertQueue(QUEUES.DEAD_LETTER, { 
      durable: true,
      arguments: {
        'x-message-ttl': 24 * 60 * 60 * 1000, // 24 hours retention
      }
    });
    await channel.bindQueue(QUEUES.DEAD_LETTER, EXCHANGES.DEAD_LETTER, 'failed');
    
    // Declare retry queue with TTL
    await channel.assertQueue(QUEUES.RETRY_QUEUE, {
      durable: true,
      arguments: {
        'x-message-ttl': 5 * 60 * 1000, // 5 minutes TTL
        'x-dead-letter-exchange': EXCHANGES.MAIN,
      }
    });
    await channel.bindQueue(QUEUES.RETRY_QUEUE, EXCHANGES.RETRY, 'retry');
    
    // Declare failed jobs queue for manual management
    await channel.assertQueue(QUEUES.FAILED_JOBS, {
      durable: true,
      arguments: {
        'x-max-length': 10000, // Limit to 10k failed jobs
        'x-overflow': 'drop-head', // Drop oldest when full
      }
    });
    
    // Declare main processing queues with DLX configuration
    const mainQueues = [
      QUEUES.PDF_UPLOADED,
      QUEUES.IMAGES_READY, 
      QUEUES.ROOMS_DETECTED,
      QUEUES.OBJECTS_DETECTED,
      QUEUES.PROCESSING_COMPLETE,
      QUEUES.AI_RESULTS
    ];
    
    for (const queueName of mainQueues) {
      await channel.assertQueue(queueName, { 
        durable: true,
        messageTtl: 30 * 60 * 1000, // 30 minutes TTL
        arguments: {
          'x-dead-letter-exchange': EXCHANGES.DEAD_LETTER,
          'x-dead-letter-routing-key': 'failed',
          'x-max-retries': 3,
        }
      });
      
      // Bind queues to main exchange
      const routingKey = queueName.replace(/\./g, '.');
      await channel.bindQueue(queueName, EXCHANGES.MAIN, routingKey);
      
      console.log(`✓ Queue '${queueName}' ready with DLX`);
    }
    
    console.log('RabbitMQ initialization complete');
    
    // Handle connection close
    connection.on('close', () => {
      console.warn('RabbitMQ connection closed');
      connection = null;
      channel = null;
    });
    
    connection.on('error', (err) => {
      console.error('RabbitMQ connection error:', err);
    });
    
  } catch (error) {
    console.error('Failed to initialize RabbitMQ:', error);
    throw error;
  }
}

/**
 * Graceful RabbitMQ initialization for development mode
 */
export async function initializeRabbitMQGracefully(): Promise<boolean> {
  try {
    console.log('Connecting to RabbitMQ...');
    
    const rabbitmqUrl = process.env.RABBITMQ_URL || 'amqp://localhost:5672';
    connection = await amqp.connect(rabbitmqUrl);
    
    channel = await connection.createChannel();
    
    // Declare exchanges first
    await channel.assertExchange(EXCHANGES.MAIN, 'topic', { durable: true });
    await channel.assertExchange(EXCHANGES.DEAD_LETTER, 'direct', { durable: true });
    await channel.assertExchange(EXCHANGES.RETRY, 'direct', { durable: true });
    
    // Declare dead letter queue
    await channel.assertQueue(QUEUES.DEAD_LETTER, { 
      durable: true,
      arguments: {
        'x-message-ttl': 24 * 60 * 60 * 1000, // 24 hours retention
      }
    });
    await channel.bindQueue(QUEUES.DEAD_LETTER, EXCHANGES.DEAD_LETTER, 'failed');
    
    // Declare retry queue with TTL
    await channel.assertQueue(QUEUES.RETRY_QUEUE, {
      durable: true,
      arguments: {
        'x-message-ttl': 5 * 60 * 1000, // 5 minutes TTL
        'x-dead-letter-exchange': EXCHANGES.MAIN,
      }
    });
    await channel.bindQueue(QUEUES.RETRY_QUEUE, EXCHANGES.RETRY, 'retry');
    
    // Declare failed jobs queue for manual management
    await channel.assertQueue(QUEUES.FAILED_JOBS, {
      durable: true,
      arguments: {
        'x-max-length': 10000, // Limit to 10k failed jobs
        'x-overflow': 'drop-head', // Drop oldest when full
      }
    });
    
    // Declare main processing queues with DLX configuration
    const mainQueues = [
      QUEUES.PDF_UPLOADED,
      QUEUES.IMAGES_READY, 
      QUEUES.ROOMS_DETECTED,
      QUEUES.OBJECTS_DETECTED,
      QUEUES.PROCESSING_COMPLETE,
      QUEUES.AI_RESULTS
    ];
    
    for (const queueName of mainQueues) {
      await channel.assertQueue(queueName, { 
        durable: true,
        messageTtl: 30 * 60 * 1000, // 30 minutes TTL
        arguments: {
          'x-dead-letter-exchange': EXCHANGES.DEAD_LETTER,
          'x-dead-letter-routing-key': 'failed',
          'x-max-retries': 3,
        }
      });
      
      // Bind queues to main exchange
      const routingKey = queueName.replace(/\./g, '.');
      await channel.bindQueue(queueName, EXCHANGES.MAIN, routingKey);
      
      console.log(`✓ Queue '${queueName}' ready with DLX`);
    }
    
    console.log('✅ RabbitMQ initialization complete');
    
    // Handle connection close
    connection.on('close', () => {
      console.warn('RabbitMQ connection closed');
      connection = null;
      channel = null;
    });
    
    connection.on('error', (err) => {
      console.error('RabbitMQ connection error:', err);
    });
    
    return true;
  } catch (error) {
    console.error('❌ Failed to initialize RabbitMQ (non-fatal in development):', error);
    console.log('⚠️ Server will continue without RabbitMQ messaging features');
    return false;
  }
}

/**
 * Publish a message to a queue
 */
export async function publishMessage(
  queueName: string, 
  message: any,
  options?: amqp.Options.Publish
): Promise<boolean> {
  try {
    if (!channel) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(`⚠️ RabbitMQ channel not initialized - skipping message to ${queueName} (development mode)`);
        return false;
      }
      throw new Error('RabbitMQ channel not initialized');
    }
    
    const messageBuffer = Buffer.from(JSON.stringify(message));
    
    const result = await channel.sendToQueue(
      queueName, 
      messageBuffer, 
      {
        persistent: true, // Survive broker restarts
        timestamp: Date.now(),
        ...options
      }
    );
    
    if (result) {
      console.log(`Message published to queue ${queueName}:`, message);
    } else {
      console.warn(`Failed to publish message to queue ${queueName}`);
    }
    
    return result;
  } catch (error) {
    console.error(`Error publishing message to ${queueName}:`, error);
    if (process.env.NODE_ENV === 'development') {
      console.warn('⚠️ Development mode: Continuing despite RabbitMQ error');
      return false;
    }
    throw error;
  }
}

/**
 * Consume messages from a queue
 */
export async function consumeMessages(
  queueName: string,
  handler: (message: any) => Promise<void>
): Promise<void> {
  try {
    if (!channel) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(`⚠️ RabbitMQ channel not initialized - skipping consumer setup for ${queueName} (development mode)`);
        return;
      }
      throw new Error('RabbitMQ channel not initialized');
    }
    
    await channel.consume(queueName, async (msg) => {
      if (!msg) return;
      
      try {
        const content = JSON.parse(msg.content.toString());
        console.log(`Processing message from ${queueName}:`, content);
        
        await handler(content);
        
        // Acknowledge successful processing
        channel!.ack(msg);
        console.log(`Message processed successfully from ${queueName}`);
        
      } catch (error) {
        console.error(`Error processing message from ${queueName}:`, error);
        
        // Reject and requeue the message (will go to DLX after max retries)
        channel!.nack(msg, false, false);
      }
    }, {
      noAck: false // Manual acknowledgment
    });
    
    console.log(`Started consuming messages from ${queueName}`);
  } catch (error) {
    console.error(`Error setting up consumer for ${queueName}:`, error);
    if (process.env.NODE_ENV === 'development') {
      console.warn('⚠️ Development mode: Continuing despite RabbitMQ consumer setup error');
      return;
    }
    throw error;
  }
}

/**
 * Get connection health status
 */
export function getRabbitMQHealth(): { connected: boolean; channels: number } {
  return {
    connected: connection !== null && connection.connection && !connection.connection.closed,
    channels: channel !== null ? 1 : 0
  };
}

/**
 * Close RabbitMQ connection gracefully
 */
export async function closeRabbitMQ(): Promise<void> {
  try {
    if (channel) {
      await channel.close();
      channel = null;
    }
    
    if (connection) {
      await connection.close();
      connection = null;
    }
    
    console.log('RabbitMQ connection closed gracefully');
  } catch (error) {
    console.error('Error closing RabbitMQ connection:', error);
  }
}

/**
 * Purge a queue (remove all messages)
 */
export async function purgeQueue(queueName: string): Promise<number> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    const result = await channel.purgeQueue(queueName);
    console.log(`Purged ${result.messageCount} messages from queue ${queueName}`);
    return result.messageCount;
  } catch (error) {
    console.error(`Error purging queue ${queueName}:`, error);
    throw error;
  }
}

/**
 * Get queue info
 */
export async function getQueueInfo(queueName: string): Promise<amqp.Replies.AssertQueue> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    return await channel.checkQueue(queueName);
  } catch (error) {
    console.error(`Error getting queue info for ${queueName}:`, error);
    throw error;
  }
}

/**
 * Publish message with retry mechanism
 */
export async function publishWithRetry(
  queueName: string,
  message: any,
  options?: amqp.Options.Publish & { 
    maxRetries?: number;
    retryDelay?: number;
  }
): Promise<boolean> {
  const maxRetries = options?.maxRetries || 3;
  const retryDelay = options?.retryDelay || 1000;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await publishMessage(queueName, {
        ...message,
        attempt,
        maxAttempts: maxRetries,
        publishedAt: new Date().toISOString(),
      }, options);
      
      if (result) {
        return true;
      }
      
      if (attempt < maxRetries) {
        console.warn(`Publishing failed (attempt ${attempt}/${maxRetries}), retrying in ${retryDelay}ms...`);
        await new Promise(resolve => setTimeout(resolve, retryDelay));
      }
      
    } catch (error) {
      console.error(`Publishing attempt ${attempt}/${maxRetries} failed:`, error);
      
      if (attempt === maxRetries) {
        // Send to dead letter queue on final failure
        await sendToDeadLetterQueue(queueName, message, error);
        throw error;
      }
      
      await new Promise(resolve => setTimeout(resolve, retryDelay));
    }
  }
  
  return false;
}

/**
 * Send message to dead letter queue
 */
export async function sendToDeadLetterQueue(
  originalQueue: string,
  message: any,
  error?: any
): Promise<void> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    const dlqMessage = {
      originalQueue,
      originalMessage: message,
      error: error?.message || 'Unknown error',
      failedAt: new Date().toISOString(),
      stackTrace: error?.stack,
    };
    
    await publishMessage(QUEUES.DEAD_LETTER, dlqMessage);
    console.log(`Message sent to dead letter queue from ${originalQueue}`);
    
  } catch (dlqError) {
    console.error('Failed to send message to dead letter queue:', dlqError);
  }
}

/**
 * Retry failed message from dead letter queue
 */
export async function retryFromDeadLetterQueue(
  messageId: string,
  targetQueue?: string
): Promise<boolean> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    // Get message from dead letter queue
    const dlqMessage = await getMessageFromQueue(QUEUES.DEAD_LETTER);
    if (!dlqMessage) {
      console.warn(`No message found in dead letter queue with ID: ${messageId}`);
      return false;
    }
    
    const parsedMessage = JSON.parse(dlqMessage.content.toString());
    const retryQueue = targetQueue || parsedMessage.originalQueue;
    
    // Add retry metadata
    const retryMessage = {
      ...parsedMessage.originalMessage,
      retryAttempt: (parsedMessage.originalMessage.retryAttempt || 0) + 1,
      retriedAt: new Date().toISOString(),
      retriedFrom: 'dead-letter-queue',
    };
    
    // Publish to retry queue
    const success = await publishMessage(retryQueue, retryMessage);
    
    if (success) {
      // Acknowledge the message from DLQ
      channel.ack(dlqMessage);
      console.log(`Message ${messageId} successfully retried to ${retryQueue}`);
      return true;
    }
    
    return false;
    
  } catch (error) {
    console.error(`Failed to retry message ${messageId}:`, error);
    return false;
  }
}

/**
 * Get failed messages from dead letter queue
 */
export async function getFailedMessages(limit: number = 50): Promise<any[]> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    const messages = [];
    
    for (let i = 0; i < limit; i++) {
      const message = await getMessageFromQueue(QUEUES.DEAD_LETTER, false); // Don't ack
      if (!message) break;
      
      try {
        const parsedContent = JSON.parse(message.content.toString());
        messages.push({
          id: message.properties.messageId || `dlq-${i}`,
          content: parsedContent,
          timestamp: message.properties.timestamp,
          deliveryTag: message.fields.deliveryTag,
        });
      } catch (parseError) {
        console.error('Error parsing message from DLQ:', parseError);
      }
    }
    
    return messages;
    
  } catch (error) {
    console.error('Error getting failed messages:', error);
    return [];
  }
}

/**
 * Get message from queue without consuming
 */
async function getMessageFromQueue(queueName: string, ack: boolean = true): Promise<any> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    const message = await channel.get(queueName, { noAck: !ack });
    return message || null;
    
  } catch (error) {
    console.error(`Error getting message from ${queueName}:`, error);
    return null;
  }
}

/**
 * Monitor queue health and metrics
 */
export async function getQueueMetrics(): Promise<{
  queues: Array<{
    name: string;
    messages: number;
    consumers: number;
    ready: number;
    unacked: number;
  }>;
  exchanges: Array<{
    name: string;
    type: string;
    durable: boolean;
  }>;
  deadLetterStats: {
    totalMessages: number;
    oldestMessage?: Date;
  };
}> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    const queueMetrics = [];
    const allQueues = Object.values(QUEUES);
    
    for (const queueName of allQueues) {
      try {
        const queueInfo = await channel.checkQueue(queueName);
        queueMetrics.push({
          name: queueName,
          messages: queueInfo.messageCount,
          consumers: queueInfo.consumerCount,
          ready: queueInfo.messageCount, // Simplification
          unacked: 0, // Would need management API for accurate count
        });
      } catch (error) {
        console.warn(`Could not get metrics for queue ${queueName}:`, error);
      }
    }
    
    const exchangeMetrics = Object.values(EXCHANGES).map(name => ({
      name,
      type: name.includes('topic') ? 'topic' : 'direct',
      durable: true,
    }));
    
    // Get dead letter queue stats
    let deadLetterStats = { totalMessages: 0 };
    try {
      const dlqInfo = await channel.checkQueue(QUEUES.DEAD_LETTER);
      deadLetterStats.totalMessages = dlqInfo.messageCount;
    } catch (error) {
      console.warn('Could not get dead letter queue stats:', error);
    }
    
    return {
      queues: queueMetrics,
      exchanges: exchangeMetrics,
      deadLetterStats,
    };
    
  } catch (error) {
    console.error('Error getting queue metrics:', error);
    return {
      queues: [],
      exchanges: [],
      deadLetterStats: { totalMessages: 0 },
    };
  }
}

/**
 * Emergency: Drain all messages from a queue
 */
export async function drainQueue(queueName: string): Promise<number> {
  try {
    if (!channel) {
      throw new Error('RabbitMQ channel not initialized');
    }
    
    let messageCount = 0;
    let message;
    
    while ((message = await channel.get(queueName, { noAck: true }))) {
      messageCount++;
      
      // Optional: Log drained messages for audit
      if (messageCount <= 10) { // Log first 10 for debugging
        console.log(`Drained message ${messageCount} from ${queueName}:`, 
          message.content.toString().substring(0, 100));
      }
    }
    
    console.log(`🚰 Drained ${messageCount} messages from queue ${queueName}`);
    return messageCount;
    
  } catch (error) {
    console.error(`Error draining queue ${queueName}:`, error);
    return 0;
  }
}