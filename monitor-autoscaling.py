#!/usr/bin/env python3
"""
Docker Swarm Autoscaling Monitor
Provides real-time monitoring of scaling activities and service health
"""

import docker
import time
import json
import subprocess
import psutil
from datetime import datetime, timedelta
from typing import Dict, List, Optional
import threading
import sys

class SwarmMonitor:
    def __init__(self):
        self.client = docker.from_env()
        self.monitoring = False
        self.service_history = {}
        self.scaling_events = []
        
    def log(self, message: str, level: str = "INFO"):
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"[{timestamp}] [{level}] {message}")
        
    def get_service_info(self, service_name: str) -> Optional[Dict]:
        """Get detailed information about a service"""
        try:
            service = self.client.services.get(service_name)
            attrs = service.attrs
            
            # Get current replicas
            desired = attrs['Spec']['Mode']['Replicated']['Replicas']
            
            # Get running replicas by checking tasks
            tasks = service.tasks()
            running = sum(1 for task in tasks if task['Status']['State'] == 'running')
            
            # Get resource limits and reservations
            resources = attrs['Spec']['TaskTemplate'].get('Resources', {})
            limits = resources.get('Limits', {})
            reservations = resources.get('Reservations', {})
            
            return {
                'name': service_name,
                'desired_replicas': desired,
                'running_replicas': running,
                'cpu_limit': limits.get('NanoCPUs', 0) / 1e9 if limits.get('NanoCPUs') else None,
                'memory_limit': limits.get('MemoryBytes', 0) if limits.get('MemoryBytes') else None,
                'cpu_reservation': reservations.get('NanoCPUs', 0) / 1e9 if reservations.get('NanoCPUs') else None,
                'memory_reservation': reservations.get('MemoryBytes', 0) if reservations.get('MemoryBytes') else None,
                'created_at': attrs.get('CreatedAt'),
                'updated_at': attrs.get('UpdatedAt'),
                'tasks': len(tasks)
            }
        except Exception as e:
            self.log(f"Error getting service info for {service_name}: {e}", "ERROR")
            return None
            
    def get_system_metrics(self) -> Dict:
        """Get system-level metrics"""
        cpu_percent = psutil.cpu_percent(interval=1)
        memory = psutil.virtual_memory()
        disk = psutil.disk_usage('/')
        network = psutil.net_io_counters()
        
        return {
            'timestamp': datetime.now().isoformat(),
            'cpu_percent': cpu_percent,
            'memory_percent': memory.percent,
            'memory_used': memory.used,
            'memory_total': memory.total,
            'disk_percent': (disk.used / disk.total) * 100,
            'network_bytes_sent': network.bytes_sent,
            'network_bytes_recv': network.bytes_recv,
            'load_average': psutil.getloadavg() if hasattr(psutil, 'getloadavg') else None
        }
        
    def get_docker_metrics(self) -> Dict:
        """Get Docker system metrics"""
        try:
            # Get Docker system info
            system_info = self.client.info()
            
            # Get containers
            containers = self.client.containers.list()
            running_containers = [c for c in containers if c.status == 'running']
            
            # Get services
            services = self.client.services.list()
            
            # Get nodes (if in swarm mode)
            nodes = []
            try:
                nodes = self.client.nodes.list()
            except:
                pass  # Not in swarm mode
                
            return {
                'containers_total': len(containers),
                'containers_running': len(running_containers),
                'services_total': len(services),
                'nodes_total': len(nodes),
                'swarm_mode': system_info.get('Swarm', {}).get('LocalNodeState') == 'active',
                'docker_version': system_info.get('ServerVersion'),
                'kernel_version': system_info.get('KernelVersion')
            }
        except Exception as e:
            self.log(f"Error getting Docker metrics: {e}", "ERROR")
            return {}
            
    def detect_scaling_event(self, service_name: str, current_replicas: int, previous_replicas: int):
        """Detect and log scaling events"""
        if current_replicas != previous_replicas:
            event = {
                'timestamp': datetime.now().isoformat(),
                'service': service_name,
                'previous_replicas': previous_replicas,
                'current_replicas': current_replicas,
                'change': current_replicas - previous_replicas,
                'action': 'scale_up' if current_replicas > previous_replicas else 'scale_down'
            }
            
            self.scaling_events.append(event)
            
            # Keep only last 100 events
            if len(self.scaling_events) > 100:
                self.scaling_events = self.scaling_events[-100:]
                
            action_symbol = "🔼" if event['action'] == 'scale_up' else "🔽"
            self.log(f"{action_symbol} SCALING EVENT: {service_name} {previous_replicas} → {current_replicas} ({event['change']:+d})", "SCALE")
            
    def monitor_services(self, services: List[str]):
        """Monitor specified services for scaling events"""
        self.log(f"Starting monitoring for services: {', '.join(services)}")
        
        while self.monitoring:
            try:
                for service_name in services:
                    service_info = self.get_service_info(service_name)
                    if not service_info:
                        continue
                        
                    current_replicas = service_info['running_replicas']
                    
                    # Check for scaling events
                    if service_name in self.service_history:
                        previous_replicas = self.service_history[service_name]['running_replicas']
                        self.detect_scaling_event(service_name, current_replicas, previous_replicas)
                    
                    # Store current state
                    self.service_history[service_name] = service_info
                    
                # Wait before next check
                time.sleep(10)
                
            except Exception as e:
                self.log(f"Error in monitoring loop: {e}", "ERROR")
                time.sleep(10)
                
    def print_status_dashboard(self):
        """Print real-time status dashboard"""
        while self.monitoring:
            try:
                # Clear screen
                subprocess.run(['clear'], shell=True)
                
                # Header
                print("=" * 80)
                print(f"{'OLGulve Docker Swarm Autoscaling Monitor':^80}")
                print(f"{'Last updated: ' + datetime.now().strftime('%Y-%m-%d %H:%M:%S'):^80}")
                print("=" * 80)
                
                # System metrics
                system_metrics = self.get_system_metrics()
                docker_metrics = self.get_docker_metrics()
                
                print(f"\n📊 SYSTEM METRICS")
                print(f"  CPU Usage: {system_metrics['cpu_percent']:6.1f}%")
                print(f"  Memory Usage: {system_metrics['memory_percent']:6.1f}%")
                print(f"  Disk Usage: {system_metrics['disk_percent']:6.1f}%")
                if system_metrics['load_average']:
                    la = system_metrics['load_average']
                    print(f"  Load Average: {la[0]:6.2f} {la[1]:6.2f} {la[2]:6.2f}")
                
                # Docker metrics
                print(f"\n🐳 DOCKER METRICS")
                print(f"  Running Containers: {docker_metrics.get('containers_running', 0)}")
                print(f"  Total Services: {docker_metrics.get('services_total', 0)}")
                print(f"  Swarm Nodes: {docker_metrics.get('nodes_total', 0)}")
                print(f"  Swarm Mode: {'✅' if docker_metrics.get('swarm_mode') else '❌'}")
                
                # Service status
                print(f"\n⚙️  SERVICE STATUS")
                print(f"{'Service':20} {'Desired':>8} {'Running':>8} {'Status':>10} {'CPU Limit':>12} {'Memory Limit':>12}")
                print("-" * 80)
                
                for service_name, service_info in self.service_history.items():
                    desired = service_info['desired_replicas']
                    running = service_info['running_replicas']
                    
                    if running == desired:
                        status = "✅ Healthy"
                    elif running < desired:
                        status = "⚠️  Scaling"
                    else:
                        status = "❓ Unknown"
                    
                    cpu_limit = f"{service_info['cpu_limit']:.1f} CPU" if service_info['cpu_limit'] else "N/A"
                    memory_limit = f"{service_info['memory_limit']//1024//1024}MB" if service_info['memory_limit'] else "N/A"
                    
                    print(f"{service_name:20} {desired:>8} {running:>8} {status:>10} {cpu_limit:>12} {memory_limit:>12}")
                
                # Recent scaling events
                if self.scaling_events:
                    print(f"\n📈 RECENT SCALING EVENTS (Last 5)")
                    print(f"{'Time':20} {'Service':20} {'Change':>8} {'Action':>10}")
                    print("-" * 60)
                    
                    for event in self.scaling_events[-5:]:
                        timestamp = datetime.fromisoformat(event['timestamp']).strftime('%H:%M:%S')
                        change_str = f"{event['previous_replicas']} → {event['current_replicas']}"
                        action = event['action'].replace('_', ' ').title()
                        
                        print(f"{timestamp:20} {event['service']:20} {change_str:>8} {action:>10}")
                
                # Autoscaling recommendations
                print(f"\n💡 AUTOSCALING RECOMMENDATIONS")
                self.analyze_and_recommend()
                
                print(f"\n{'Press Ctrl+C to stop monitoring':^80}")
                print("=" * 80)
                
                # Update every 5 seconds
                time.sleep(5)
                
            except Exception as e:
                self.log(f"Error in dashboard: {e}", "ERROR")
                time.sleep(5)
                
    def analyze_and_recommend(self):
        """Analyze current state and provide scaling recommendations"""
        system_metrics = self.get_system_metrics()
        
        # High CPU usage recommendation
        if system_metrics['cpu_percent'] > 80:
            print("  ⚠️  High CPU usage detected - Consider scaling up services")
            
        # High memory usage recommendation
        if system_metrics['memory_percent'] > 85:
            print("  ⚠️  High memory usage detected - Consider scaling up or optimizing services")
            
        # Check for services that might need scaling
        for service_name, service_info in self.service_history.items():
            if service_info['running_replicas'] < service_info['desired_replicas']:
                print(f"  ⚠️  {service_name} is still scaling up ({service_info['running_replicas']}/{service_info['desired_replicas']})")
                
        # Load average recommendations (if available)
        if system_metrics['load_average']:
            load_1min = system_metrics['load_average'][0]
            cpu_count = psutil.cpu_count()
            
            if load_1min > cpu_count * 0.8:
                print(f"  ⚠️  High load average ({load_1min:.2f}) - System may be overloaded")
                
    def run_load_test_monitor(self, duration: int = 300):
        """Run monitoring during load testing"""
        self.log(f"Starting load test monitoring for {duration} seconds")
        
        services_to_monitor = [
            'olgulveprojektmanager-api',
            'olgulveprojektmanager-web', 
            'olgulveprojektmanager-ai-services'
        ]
        
        self.monitoring = True
        
        # Start monitoring thread
        monitor_thread = threading.Thread(target=self.monitor_services, args=(services_to_monitor,))
        monitor_thread.daemon = True
        monitor_thread.start()
        
        # Start dashboard thread
        dashboard_thread = threading.Thread(target=self.print_status_dashboard)
        dashboard_thread.daemon = True
        dashboard_thread.start()
        
        try:
            # Run for specified duration
            time.sleep(duration)
        except KeyboardInterrupt:
            self.log("Monitoring stopped by user")
        finally:
            self.monitoring = False
            
        # Final report
        self.generate_scaling_report()
        
    def generate_scaling_report(self):
        """Generate a final scaling report"""
        print("\n" + "=" * 80)
        print("SCALING ACTIVITY REPORT")
        print("=" * 80)
        
        if not self.scaling_events:
            print("No scaling events detected during monitoring period.")
            return
            
        # Count scaling activities by service
        scaling_summary = {}
        for event in self.scaling_events:
            service = event['service']
            if service not in scaling_summary:
                scaling_summary[service] = {'scale_up': 0, 'scale_down': 0, 'total_change': 0}
                
            if event['action'] == 'scale_up':
                scaling_summary[service]['scale_up'] += 1
                scaling_summary[service]['total_change'] += event['change']
            else:
                scaling_summary[service]['scale_down'] += 1
                scaling_summary[service]['total_change'] += event['change']
                
        print(f"\nSCALING SUMMARY:")
        print(f"{'Service':25} {'Scale Up':>10} {'Scale Down':>12} {'Net Change':>12}")
        print("-" * 60)
        
        for service, summary in scaling_summary.items():
            print(f"{service:25} {summary['scale_up']:>10} {summary['scale_down']:>12} {summary['total_change']:>12}")
            
        # Save detailed report
        report = {
            'timestamp': datetime.now().isoformat(),
            'duration': duration if 'duration' in locals() else 'Unknown',
            'scaling_events': self.scaling_events,
            'scaling_summary': scaling_summary,
            'final_service_state': self.service_history
        }
        
        report_file = f"scaling_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(report_file, 'w') as f:
            json.dump(report, f, indent=2)
            
        print(f"\nDetailed report saved to: {report_file}")

def main():
    if len(sys.argv) > 1 and sys.argv[1] == '--load-test':
        duration = int(sys.argv[2]) if len(sys.argv) > 2 else 300
        monitor = SwarmMonitor()
        monitor.run_load_test_monitor(duration)
    else:
        print("Docker Swarm Autoscaling Monitor")
        print("Usage:")
        print("  python monitor-autoscaling.py --load-test [duration_seconds]")
        print("  python monitor-autoscaling.py --dashboard")
        
        if len(sys.argv) > 1 and sys.argv[1] == '--dashboard':
            monitor = SwarmMonitor()
            services = [
                'olgulveprojektmanager-api',
                'olgulveprojektmanager-web',
                'olgulveprojektmanager-ai-services'
            ]
            
            monitor.monitoring = True
            
            # Start monitoring
            monitor_thread = threading.Thread(target=monitor.monitor_services, args=(services,))
            monitor_thread.daemon = True
            monitor_thread.start()
            
            # Start dashboard
            try:
                monitor.print_status_dashboard()
            except KeyboardInterrupt:
                print("\nMonitoring stopped.")
                monitor.monitoring = False

if __name__ == "__main__":
    main()