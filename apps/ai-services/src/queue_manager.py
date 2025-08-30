"""
Queue Management Utilities
Provides tools for monitoring and managing RabbitMQ queues
"""

import os
import json
import logging
import time
from typing import Dict, Any, List, Optional
from datetime import datetime
from dataclasses import dataclass

import pika
import pika.exceptions
import requests
from dotenv import load_dotenv

from config import RABBITMQ_CONFIG, QUEUES, MONITORING_CONFIG

# Load environment variables
load_dotenv()

logger = logging.getLogger(__name__)


@dataclass
class QueueStats:
    """Queue statistics"""
    name: str
    messages: int
    consumers: int
    message_rate: float
    consumer_utilization: float
    avg_processing_time: float
    error_rate: float
    last_updated: datetime


class QueueMonitor:
    """Monitor RabbitMQ queues and provide statistics"""
    
    def __init__(self):
        self.setup_rabbitmq_management_api()
        self.setup_connection()
        
    def setup_rabbitmq_management_api(self):
        """Setup RabbitMQ Management API connection"""
        self.management_host = os.getenv('RABBITMQ_HOST', 'localhost')
        self.management_port = int(os.getenv('RABBITMQ_MANAGEMENT_PORT', '15672'))
        self.management_user = os.getenv('RABBITMQ_USER', 'guest')
        self.management_password = os.getenv('RABBITMQ_PASSWORD', 'guest')
        self.vhost = os.getenv('RABBITMQ_VHOST', 'olgulve')
        
        self.management_url = f"http://{self.management_host}:{self.management_port}/api"
        self.auth = (self.management_user, self.management_password)
        
    def setup_connection(self):
        """Setup RabbitMQ connection for administrative tasks"""
        credentials = pika.PlainCredentials(
            os.getenv('RABBITMQ_USER', 'guest'),
            os.getenv('RABBITMQ_PASSWORD', 'guest')
        )
        
        parameters = pika.ConnectionParameters(
            host=os.getenv('RABBITMQ_HOST', 'localhost'),
            port=int(os.getenv('RABBITMQ_PORT', '5672')),
            virtual_host=os.getenv('RABBITMQ_VHOST', 'olgulve'),
            credentials=credentials
        )
        
        self.connection = pika.BlockingConnection(parameters)
        self.channel = self.connection.channel()
        
    def get_queue_stats(self, queue_name: str) -> Optional[QueueStats]:
        """Get statistics for a specific queue"""
        try:
            # Get queue info from management API
            url = f"{self.management_url}/queues/{self.vhost}/{queue_name}"
            response = requests.get(url, auth=self.auth, timeout=10)
            
            if response.status_code != 200:
                logger.error(f"Failed to get queue stats for {queue_name}: {response.status_code}")
                return None
                
            data = response.json()
            
            return QueueStats(
                name=queue_name,
                messages=data.get('messages', 0),
                consumers=data.get('consumers', 0),
                message_rate=data.get('message_stats', {}).get('publish_details', {}).get('rate', 0.0),
                consumer_utilization=self._calculate_consumer_utilization(data),
                avg_processing_time=self._calculate_avg_processing_time(data),
                error_rate=self._calculate_error_rate(queue_name),
                last_updated=datetime.utcnow()
            )
            
        except Exception as e:
            logger.error(f"Error getting queue stats for {queue_name}: {e}")
            return None
    
    def get_all_queue_stats(self) -> Dict[str, QueueStats]:
        """Get statistics for all monitored queues"""
        stats = {}
        
        for queue_name in QUEUES.values():
            queue_stats = self.get_queue_stats(queue_name)
            if queue_stats:
                stats[queue_name] = queue_stats
                
        return stats
    
    def _calculate_consumer_utilization(self, queue_data: Dict[str, Any]) -> float:
        """Calculate consumer utilization percentage"""
        consumers = queue_data.get('consumers', 0)
        if consumers == 0:
            return 0.0
            
        # Simplified calculation - in production, use actual consumer metrics
        messages = queue_data.get('messages', 0)
        if messages == 0:
            return 100.0  # No backlog
            
        return min(100.0, (consumers / max(1, messages / 10)) * 100)
    
    def _calculate_avg_processing_time(self, queue_data: Dict[str, Any]) -> float:
        """Calculate average processing time (simplified)"""
        # In production, this would be calculated from worker metrics
        return 0.0
    
    def _calculate_error_rate(self, queue_name: str) -> float:
        """Calculate error rate for a queue"""
        try:
            # Check DLQ for errors
            dlq_name = f"{queue_name}.dlq"
            dlq_stats = self.get_queue_message_count(dlq_name)
            
            # Get total processed (simplified calculation)
            total_stats = self.get_queue_message_count(queue_name)
            
            if total_stats + dlq_stats == 0:
                return 0.0
                
            return dlq_stats / (total_stats + dlq_stats)
            
        except:
            return 0.0
    
    def get_queue_message_count(self, queue_name: str) -> int:
        """Get current message count for a queue"""
        try:
            method_frame = self.channel.queue_declare(queue=queue_name, passive=True)
            return method_frame.method.message_count
        except:
            return 0
    
    def purge_queue(self, queue_name: str) -> bool:
        """Purge all messages from a queue"""
        try:
            self.channel.queue_purge(queue_name)
            logger.info(f"Purged queue: {queue_name}")
            return True
        except Exception as e:
            logger.error(f"Failed to purge queue {queue_name}: {e}")
            return False
    
    def delete_queue(self, queue_name: str) -> bool:
        """Delete a queue"""
        try:
            self.channel.queue_delete(queue_name)
            logger.info(f"Deleted queue: {queue_name}")
            return True
        except Exception as e:
            logger.error(f"Failed to delete queue {queue_name}: {e}")
            return False
    
    def create_queue_with_dlq(self, queue_name: str) -> bool:
        """Create a queue with dead letter queue configuration"""
        try:
            # Create main queue
            self.channel.queue_declare(
                queue=queue_name,
                durable=True,
                arguments={
                    'x-max-priority': RABBITMQ_CONFIG['max_priority'],
                    'x-message-ttl': RABBITMQ_CONFIG['message_ttl'],
                    'x-dead-letter-exchange': RABBITMQ_CONFIG['dlq_exchange'],
                    'x-dead-letter-routing-key': queue_name
                }
            )
            
            # Create DLQ
            dlq_name = f"{queue_name}.dlq"
            self.channel.queue_declare(
                queue=dlq_name,
                durable=True,
                arguments={
                    'x-message-ttl': RABBITMQ_CONFIG['dlq_ttl']
                }
            )
            
            logger.info(f"Created queue {queue_name} with DLQ {dlq_name}")
            return True
            
        except Exception as e:
            logger.error(f"Failed to create queue {queue_name}: {e}")
            return False
    
    def reprocess_dlq_messages(self, queue_name: str, max_messages: int = 10) -> int:
        """Reprocess messages from dead letter queue"""
        dlq_name = f"{queue_name}.dlq"
        reprocessed = 0
        
        try:
            for _ in range(max_messages):
                method_frame, header_frame, body = self.channel.basic_get(dlq_name)
                
                if method_frame is None:
                    break  # No more messages
                
                # Remove DLQ headers and republish to main queue
                message = json.loads(body)
                original_message = message.get('originalMessage', message)
                
                self.channel.basic_publish(
                    exchange='',
                    routing_key=queue_name,
                    body=json.dumps(original_message),
                    properties=pika.BasicProperties(delivery_mode=2)
                )
                
                # Acknowledge DLQ message
                self.channel.basic_ack(method_frame.delivery_tag)
                reprocessed += 1
                
            logger.info(f"Reprocessed {reprocessed} messages from {dlq_name} to {queue_name}")
            return reprocessed
            
        except Exception as e:
            logger.error(f"Error reprocessing DLQ messages: {e}")
            return reprocessed
    
    def get_dlq_messages(self, queue_name: str, limit: int = 50) -> List[Dict[str, Any]]:
        """Get messages from dead letter queue for inspection"""
        dlq_name = f"{queue_name}.dlq"
        messages = []
        
        try:
            # Create temporary queue for inspection
            temp_queue = f"temp.inspect.{int(time.time())}"
            self.channel.queue_declare(queue=temp_queue, auto_delete=True)
            
            # Move messages to temp queue for inspection
            for _ in range(limit):
                method_frame, header_frame, body = self.channel.basic_get(dlq_name)
                
                if method_frame is None:
                    break
                
                message_data = json.loads(body)
                messages.append({
                    'message': message_data,
                    'headers': dict(header_frame.headers) if header_frame.headers else {},
                    'delivery_tag': method_frame.delivery_tag
                })
                
                # Put back in DLQ
                self.channel.basic_publish(
                    exchange='',
                    routing_key=dlq_name,
                    body=body,
                    properties=header_frame
                )
                
                self.channel.basic_ack(method_frame.delivery_tag)
            
            return messages
            
        except Exception as e:
            logger.error(f"Error inspecting DLQ messages: {e}")
            return []
    
    def close(self):
        """Close connections"""
        try:
            if self.connection and not self.connection.is_closed:
                self.connection.close()
        except Exception as e:
            logger.error(f"Error closing connection: {e}")


class QueueHealthChecker:
    """Health checker for queue system"""
    
    def __init__(self):
        self.monitor = QueueMonitor()
    
    def check_queue_health(self) -> Dict[str, Any]:
        """Check overall queue system health"""
        stats = self.monitor.get_all_queue_stats()
        
        health_issues = []
        overall_healthy = True
        
        for queue_name, queue_stats in stats.items():
            # Check for high message count
            if queue_stats.messages > MONITORING_CONFIG['queue_depth_threshold']:
                health_issues.append(f"Queue {queue_name} has high message count: {queue_stats.messages}")
                overall_healthy = False
            
            # Check for high error rate
            if queue_stats.error_rate > MONITORING_CONFIG['error_rate_threshold']:
                health_issues.append(f"Queue {queue_name} has high error rate: {queue_stats.error_rate:.2%}")
                overall_healthy = False
            
            # Check for no consumers
            if queue_stats.consumers == 0 and queue_stats.messages > 0:
                health_issues.append(f"Queue {queue_name} has messages but no consumers")
                overall_healthy = False
        
        return {
            'healthy': overall_healthy,
            'issues': health_issues,
            'queue_stats': {name: {
                'messages': stats.messages,
                'consumers': stats.consumers,
                'error_rate': stats.error_rate
            } for name, stats in stats.items()},
            'checked_at': datetime.utcnow().isoformat()
        }
    
    def get_system_metrics(self) -> Dict[str, Any]:
        """Get comprehensive system metrics"""
        stats = self.monitor.get_all_queue_stats()
        
        total_messages = sum(s.messages for s in stats.values())
        total_consumers = sum(s.consumers for s in stats.values())
        avg_error_rate = sum(s.error_rate for s in stats.values()) / len(stats) if stats else 0
        
        return {
            'total_queues': len(stats),
            'total_messages': total_messages,
            'total_consumers': total_consumers,
            'average_error_rate': avg_error_rate,
            'queue_details': {
                name: {
                    'messages': s.messages,
                    'consumers': s.consumers,
                    'message_rate': s.message_rate,
                    'error_rate': s.error_rate,
                    'last_updated': s.last_updated.isoformat()
                } for name, s in stats.items()
            },
            'timestamp': datetime.utcnow().isoformat()
        }


def main():
    """CLI interface for queue management"""
    import argparse
    
    parser = argparse.ArgumentParser(description='Queue Management Utilities')
    parser.add_argument('command', choices=[
        'stats', 'health', 'purge', 'reprocess-dlq', 'inspect-dlq', 'create'
    ])
    parser.add_argument('--queue', help='Queue name')
    parser.add_argument('--limit', type=int, default=10, help='Limit for operations')
    
    args = parser.parse_args()
    
    if args.command == 'stats':
        monitor = QueueMonitor()
        if args.queue:
            stats = monitor.get_queue_stats(args.queue)
            print(json.dumps(stats.__dict__ if stats else {}, indent=2, default=str))
        else:
            stats = monitor.get_all_queue_stats()
            print(json.dumps({k: v.__dict__ for k, v in stats.items()}, indent=2, default=str))
    
    elif args.command == 'health':
        checker = QueueHealthChecker()
        health = checker.check_queue_health()
        print(json.dumps(health, indent=2))
    
    elif args.command == 'purge':
        if not args.queue:
            print("Queue name required for purge operation")
            return
        
        monitor = QueueMonitor()
        success = monitor.purge_queue(args.queue)
        print(f"Purge {'successful' if success else 'failed'}")
    
    elif args.command == 'reprocess-dlq':
        if not args.queue:
            print("Queue name required for reprocess operation")
            return
        
        monitor = QueueMonitor()
        count = monitor.reprocess_dlq_messages(args.queue, args.limit)
        print(f"Reprocessed {count} messages")
    
    elif args.command == 'inspect-dlq':
        if not args.queue:
            print("Queue name required for inspect operation")
            return
        
        monitor = QueueMonitor()
        messages = monitor.get_dlq_messages(args.queue, args.limit)
        print(json.dumps(messages, indent=2, default=str))
    
    elif args.command == 'create':
        if not args.queue:
            print("Queue name required for create operation")
            return
        
        monitor = QueueMonitor()
        success = monitor.create_queue_with_dlq(args.queue)
        print(f"Create {'successful' if success else 'failed'}")


if __name__ == '__main__':
    main()