#!/usr/bin/env python3
"""
Demo script for AI Model Performance Monitoring and A/B Testing System
Shows practical usage with real YOLO and SAM models for floor plan analysis
"""

import os
import sys
import asyncio
import logging
import time
import numpy as np
import json
from datetime import datetime, timedelta
from typing import Dict, Any, Optional

# Add src to path
sys.path.append(os.path.join(os.path.dirname(__file__), 'src'))

# Import our monitoring components
from integrated_model_monitor import (
    IntegratedModelMonitor, MonitoringLevel, ModelDeployment
)
from monitoring.model_performance_monitor import (
    PerformanceMetrics, ModelStatus
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


class FloorPlanModelSimulator:
    """Simulates YOLO and SAM models for floor plan analysis"""
    
    def __init__(self, model_id: str, model_type: str, performance_params: Dict[str, Any]):
        self.model_id = model_id
        self.model_type = model_type
        self.performance_params = performance_params
        self.prediction_count = 0
        
    def predict(self, input_data: Dict[str, Any], simulate_drift: bool = False) -> Dict[str, Any]:
        """Simulate model prediction with configurable performance"""
        self.prediction_count += 1
        
        # Base performance parameters
        base_accuracy = self.performance_params.get('accuracy', 0.90)
        base_latency = self.performance_params.get('latency_ms', 50.0)
        base_confidence = self.performance_params.get('confidence', 0.85)
        
        # Simulate drift over time
        if simulate_drift and self.prediction_count > 100:
            # Performance degrades over time
            drift_factor = min(0.3, (self.prediction_count - 100) / 1000)
            base_accuracy -= drift_factor * 0.2  # Max 4% accuracy drop
            base_latency += drift_factor * 50    # Max 15ms latency increase
            base_confidence -= drift_factor * 0.1  # Max 3% confidence drop
        
        # Add some randomness
        accuracy = np.random.normal(base_accuracy, 0.05)
        latency_ms = np.random.normal(base_latency, 10.0)
        confidence = np.random.normal(base_confidence, 0.1)
        
        # Clamp values to reasonable ranges
        accuracy = np.clip(accuracy, 0.6, 1.0)
        latency_ms = np.clip(latency_ms, 10.0, 500.0)
        confidence = np.clip(confidence, 0.3, 1.0)
        
        # Simulate prediction result
        prediction_successful = np.random.random() < accuracy
        
        if self.model_type == "yolo":
            # YOLO detects objects (rooms, doors, windows)
            prediction = {
                "objects": [
                    {"class": "room", "confidence": confidence, "bbox": [100, 100, 200, 200]},
                    {"class": "door", "confidence": confidence * 0.9, "bbox": [150, 100, 160, 120]}
                ] if prediction_successful else []
            }
        elif self.model_type == "sam":
            # SAM does segmentation
            prediction = {
                "masks": np.random.rand(256, 256) if prediction_successful else np.zeros((256, 256)),
                "confidence": confidence
            }
        else:
            prediction = {"result": 1 if prediction_successful else 0}
        
        # Simulate errors occasionally
        if np.random.random() < 0.02:  # 2% error rate
            raise RuntimeError(f"Model {self.model_id} inference failed")
        
        return {
            "prediction": prediction,
            "confidence": confidence,
            "latency_ms": latency_ms,
            "successful": prediction_successful
        }


async def run_monitoring_demo():
    """Run comprehensive monitoring demo with multiple models and scenarios"""
    
    print("🚀 Starting AI Model Performance Monitoring Demo")
    print("=" * 60)
    
    # Initialize monitoring system
    print("\n📊 Initializing Monitoring System...")
    monitor = IntegratedModelMonitor(
        prometheus_port=9091,
        enable_mlflow=True
    )
    
    # Define baseline performance metrics
    yolo_baseline = PerformanceMetrics(
        timestamp=datetime.now(),
        model_id="yolo_v8_flooring",
        model_version="1.0.0",
        accuracy=0.92,
        precision=0.89,
        recall=0.94,
        f1_score=0.91,
        latency_p50=45.0,
        latency_p95=120.0,
        latency_p99=200.0,
        throughput_rps=2.5,
        avg_confidence=0.87,
        prediction_count=10000
    )
    
    sam_baseline = PerformanceMetrics(
        timestamp=datetime.now(),
        model_id="sam_flooring", 
        model_version="1.0.0",
        accuracy=0.88,
        precision=0.86,
        recall=0.90,
        f1_score=0.88,
        latency_p50=150.0,
        latency_p95=400.0,
        latency_p99=600.0,
        throughput_rps=1.0,
        avg_confidence=0.82,
        prediction_count=8000
    )
    
    # Register models
    print("\n🤖 Registering Models...")
    models = {}
    
    # YOLO models
    monitor.register_model(
        model_id="yolo_v8_flooring",
        model_version="1.0.0",
        model_type="yolo",
        baseline_metrics=yolo_baseline,
        champion=True,
        monitoring_level=MonitoringLevel.STANDARD
    )
    models["yolo_v8_flooring"] = FloorPlanModelSimulator(
        "yolo_v8_flooring", "yolo", 
        {"accuracy": 0.92, "latency_ms": 45.0, "confidence": 0.87}
    )
    
    monitor.register_model(
        model_id="yolo_v8_finetuned",
        model_version="1.1.0", 
        model_type="yolo",
        baseline_metrics=yolo_baseline,
        monitoring_level=MonitoringLevel.INTENSIVE
    )
    models["yolo_v8_finetuned"] = FloorPlanModelSimulator(
        "yolo_v8_finetuned", "yolo",
        {"accuracy": 0.94, "latency_ms": 42.0, "confidence": 0.89}
    )
    
    # SAM models  
    monitor.register_model(
        model_id="sam_flooring",
        model_version="1.0.0",
        model_type="sam",
        baseline_metrics=sam_baseline,
        champion=True
    )
    models["sam_flooring"] = FloorPlanModelSimulator(
        "sam_flooring", "sam",
        {"accuracy": 0.88, "latency_ms": 150.0, "confidence": 0.82}
    )
    
    # Experimental model with degrading performance
    monitor.register_model(
        model_id="yolo_experimental",
        model_version="2.0.0-beta",
        model_type="yolo",
        baseline_metrics=yolo_baseline
    )
    models["yolo_experimental"] = FloorPlanModelSimulator(
        "yolo_experimental", "yolo",
        {"accuracy": 0.89, "latency_ms": 60.0, "confidence": 0.83}
    )
    
    print(f"✅ Registered {len(models)} models")
    
    # Start A/B test
    print("\n🧪 Starting A/B Test...")
    ab_test_id = monitor.start_ab_test(
        control_model_id="yolo_v8_flooring",
        challenger_model_id="yolo_v8_finetuned", 
        test_name="Fine-tuned YOLO vs Base Model",
        traffic_split=0.25,  # 25% to challenger
        duration_days=7,
        minimum_samples=500
    )
    print(f"✅ Started A/B test: {ab_test_id}")
    
    # Simulation phase 1: Normal operations (100 predictions)
    print("\n📈 Phase 1: Normal Operations (100 predictions)")
    for i in range(100):
        # Simulate user requests 
        user_id = f"user_{i}"
        
        # Select model based on business logic (most requests go to champion models)
        if i % 10 == 0:  # 10% to SAM
            model_id = "sam_flooring"
        elif i % 20 == 0:  # 5% to experimental
            model_id = "yolo_experimental"  
        else:  # 85% to YOLO models (distributed by A/B test)
            model_id = "yolo_v8_flooring" if i % 4 != 0 else "yolo_v8_finetuned"
        
        # Generate input features
        input_features = {
            "image_size": np.random.choice([512, 1024, 2048]),
            "complexity": np.random.choice([1, 2, 3, 4, 5]),
            "area_m2": np.random.uniform(50, 500),
            "room_count": np.random.randint(1, 12)
        }
        
        try:
            # Run prediction
            result = models[model_id].predict(input_features)
            
            # Track with monitoring system
            monitor.track_prediction(
                model_id=model_id,
                input_features=input_features,
                prediction=result["prediction"],
                confidence=result["confidence"],
                latency_ms=result["latency_ms"],
                ground_truth=1 if result["successful"] else 0,  # Simplified ground truth
                user_id=user_id
            )
            
            if i % 20 == 0:
                print(f"  Processed {i+1} predictions...")
                
        except Exception as e:
            # Track errors
            monitor.track_prediction(
                model_id=model_id,
                input_features=input_features,
                prediction=None,
                confidence=0.0,
                latency_ms=1000.0,  # High latency for errors
                error_type=type(e).__name__,
                user_id=user_id
            )
    
    # Check system status after phase 1
    print("\n📊 System Status After Phase 1:")
    overview = monitor.get_system_overview()
    for model_id, model_info in overview["models"].items():
        print(f"  {model_id}: {model_info['status']} (health: {model_info['health_score']:.1f})")
    
    # Simulation phase 2: Performance degradation (150 predictions)
    print("\n⚠️  Phase 2: Performance Degradation (150 predictions)")
    print("   Simulating model drift and performance issues...")
    
    for i in range(150):
        user_id = f"user_{i+100}"
        
        # Most traffic to main YOLO models, but now with drift simulation
        if i % 8 == 0:
            model_id = "sam_flooring"
        elif i % 15 == 0:
            model_id = "yolo_experimental"
        else:
            model_id = "yolo_v8_flooring" if i % 3 != 0 else "yolo_v8_finetuned"
        
        input_features = {
            "image_size": np.random.choice([512, 1024, 2048]),
            "complexity": np.random.choice([1, 2, 3, 4, 5]), 
            "area_m2": np.random.uniform(50, 500),
            "room_count": np.random.randint(1, 12)
        }
        
        try:
            # Enable drift simulation for some models
            simulate_drift = model_id in ["yolo_v8_flooring", "yolo_experimental"]
            result = models[model_id].predict(input_features, simulate_drift=simulate_drift)
            
            monitor.track_prediction(
                model_id=model_id,
                input_features=input_features,
                prediction=result["prediction"],
                confidence=result["confidence"], 
                latency_ms=result["latency_ms"],
                ground_truth=1 if result["successful"] else 0,
                user_id=user_id
            )
            
        except Exception as e:
            monitor.track_prediction(
                model_id=model_id,
                input_features=input_features,
                prediction=None,
                confidence=0.0,
                latency_ms=1500.0,
                error_type=type(e).__name__,
                user_id=user_id
            )
        
        if i % 30 == 0:
            print(f"  Processed {i+1} more predictions...")
            
            # Check for drift alerts
            alerts = monitor.detect_drift(model_id)
            if alerts:
                print(f"  🚨 Drift alert for {model_id}: {len(alerts)} alerts")
    
    # Final analysis
    print("\n" + "="*60)
    print("📈 FINAL ANALYSIS")
    print("="*60)
    
    # System overview
    print("\n🎯 System Overview:")
    final_overview = monitor.get_system_overview()
    print(json.dumps(final_overview, indent=2, default=str))
    
    # Model-specific analysis
    print("\n🔍 Detailed Model Analysis:")
    for model_id in models.keys():
        print(f"\n  Model: {model_id}")
        status = monitor.get_model_status(model_id)
        
        current_metrics = status.get("current_metrics", {})
        health = status.get("health_status", {})
        
        print(f"    Status: {status['deployment']['status']}")
        print(f"    Health Score: {health.get('score', 'N/A'):.1f}/100")
        print(f"    Accuracy: {current_metrics.get('accuracy', 'N/A'):.3f}")
        print(f"    Avg Latency: {current_metrics.get('latency_p50', 'N/A'):.1f}ms")
        print(f"    Predictions: {current_metrics.get('prediction_count', 0)}")
        
        # Check for alerts
        alerts = monitor.detect_drift(model_id)
        if alerts:
            print(f"    🚨 Active Alerts: {len(alerts)}")
            for alert in alerts[:3]:  # Show first 3
                print(f"      - {alert.drift_type.value}: {alert.severity.value} (score: {alert.drift_score:.3f})")
    
    # A/B test results
    print("\n🧪 A/B Test Results:")
    ab_results = monitor.check_ab_test_results(ab_test_id)
    if ab_results:
        print(f"  Test: {ab_results.get('test_name', 'Unknown')}")
        print(f"  Winner: {ab_results.get('winner', 'TBD')}")
        print(f"  Deployment Ready: {ab_results.get('deployment_ready', False)}")
        
        if 'variants' in ab_results:
            for variant_name, variant_data in ab_results['variants'].items():
                print(f"    {variant_name}:")
                print(f"      Sample Size: {variant_data.get('sample_size', 0)}")
                print(f"      Success Rate: {variant_data.get('success_rate', 0):.3f}")
                print(f"      Accuracy: {variant_data.get('accuracy', 0):.3f}")
                print(f"      Avg Latency: {variant_data.get('avg_latency_ms', 0):.1f}ms")
        
        # Auto-deployment check
        if ab_results.get('deployment_ready', False):
            print(f"\n🚀 Auto-deploying winner: {ab_results['winner']}")
            success = monitor.auto_deploy_winner(ab_test_id)
            print(f"   Deployment {'successful' if success else 'failed'}")
    
    # Recommendations
    print("\n💡 Recommendations:")
    for model_id in models.keys():
        health = monitor._calculate_health_score(model_id)
        score = health['score']
        
        if score < 50:
            print(f"  ❌ {model_id}: IMMEDIATE ACTION REQUIRED (health: {score:.1f})")
            print(f"     Consider rollback or emergency maintenance")
        elif score < 70:
            print(f"  ⚠️  {model_id}: Monitor closely (health: {score:.1f})")  
            print(f"     Performance degradation detected")
        elif score < 85:
            print(f"  🟡 {model_id}: Minor issues (health: {score:.1f})")
            print(f"     Continue monitoring")
        else:
            print(f"  ✅ {model_id}: Healthy (health: {score:.1f})")
    
    print(f"\n🎉 Demo completed! Monitoring continues on port 9091")
    print(f"   - Prometheus metrics: http://localhost:9091/metrics")
    print(f"   - Check Grafana dashboard for visualizations")
    
    return monitor


def main():
    """Main demo function"""
    try:
        # Run the demo
        monitor = asyncio.run(run_monitoring_demo())
        
        # Keep the demo running for a bit to allow metric collection
        print(f"\n⏱️  Keeping monitoring active for 60 seconds...")
        time.sleep(60)
        
        print(f"\n👋 Demo finished. Monitor object returned for further testing.")
        return monitor
        
    except KeyboardInterrupt:
        print(f"\n⏹️  Demo interrupted by user")
    except Exception as e:
        logger.error(f"Demo failed: {e}")
        raise


if __name__ == "__main__":
    monitor = main()