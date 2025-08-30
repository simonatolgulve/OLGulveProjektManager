#!/usr/bin/env python3
"""Test RabbitMQ connection with correct credentials"""

import pika
import sys
import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

def test_rabbitmq_connection():
    """Test connection to RabbitMQ with the credentials from .env"""
    try:
        # Connection parameters from environment variables
        credentials = pika.PlainCredentials(
            os.getenv('RABBITMQ_USER', 'admin'), 
            os.getenv('RABBITMQ_PASSWORD')
        )
        parameters = pika.ConnectionParameters(
            host='localhost',
            port=int(os.getenv('RABBITMQ_PORT', '5672')),
            virtual_host=os.getenv('RABBITMQ_VHOST', 'olgulve'),
            credentials=credentials,
            connection_attempts=3,
            retry_delay=1,
            socket_timeout=10
        )
        
        print("Attempting to connect to RabbitMQ...")
        print(f"Host: localhost:5672")
        print(f"VHost: olgulve")
        print(f"User: admin")
        
        # Create connection
        connection = pika.BlockingConnection(parameters)
        channel = connection.channel()
        
        # Test basic operations
        print("✅ Connection successful!")
        print("✅ Channel created!")
        
        # Declare a test queue
        queue_name = 'test_queue'
        channel.queue_declare(queue=queue_name, durable=False)
        print(f"✅ Test queue '{queue_name}' declared!")
        
        # Clean up
        channel.queue_delete(queue=queue_name)
        print(f"✅ Test queue '{queue_name}' deleted!")
        
        connection.close()
        print("✅ Connection closed successfully!")
        print("\n🎉 RabbitMQ connection test PASSED!")
        
        return True
        
    except Exception as e:
        print(f"❌ Connection failed: {e}")
        print(f"Error type: {type(e).__name__}")
        return False

if __name__ == "__main__":
    success = test_rabbitmq_connection()
    sys.exit(0 if success else 1)