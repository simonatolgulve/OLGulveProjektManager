"""
Advanced AI Worker with Fine-tuning and Interpretability
Integrates Tasks 043 and 048 into the existing pipeline
"""

import os
import json
import logging
import sys
import time
import traceback
from typing import Dict, Any, List, Optional
from pathlib import Path
import numpy as np
import torch
import cv2
from PIL import Image
import base64
from io import BytesIO
from datetime import datetime
import mlflow

# Add parent directory to path
sys.path.append(str(Path(__file__).parent))

from base_worker import BaseWorker
from ml.danish_flooring_finetuner import (
    YOLOv8FineTuner, 
    SAMFineTuner,
    DanishFlooringDataset,
    ModelPerformanceTracker
)
from interpretability.visual_explainer import FloorPlanExplainer
from interpretability.model_explainer import ModelExplainer
from ultralytics import YOLO

logger = logging.getLogger(__name__)


class AdvancedAIWorker(BaseWorker):
    """Worker that handles fine-tuning and interpretability for floor plan AI"""
    
    def __init__(self):
        super().__init__(
            queue_name='advanced_ai_processing',
            worker_name='AdvancedAIWorker',
            next_queue='final_results'
        )
        
        # Model paths
        self.models_dir = Path(os.getenv('MODEL_DIR', '/app/models'))
        self.fine_tuned_dir = self.models_dir / 'fine_tuned'
        self.fine_tuned_dir.mkdir(parents=True, exist_ok=True)
        
        # Initialize components
        self.yolo_model = None
        self.sam_model = None
        self.explainer = None
        self.performance_tracker = ModelPerformanceTracker()
        
        # Load models
        self._initialize_models()
        
        # Setup MLflow
        self._setup_mlflow()
        
        logger.info("Advanced AI Worker initialized with fine-tuning and interpretability")
    
    def _initialize_models(self):
        """Initialize AI models"""
        try:
            # Check for fine-tuned models first
            fine_tuned_yolo = self.fine_tuned_dir / 'best_yolo.pt'
            
            if fine_tuned_yolo.exists():
                logger.info("Loading fine-tuned YOLO model")
                self.yolo_model = YOLO(str(fine_tuned_yolo))
            else:
                # Load base model
                base_yolo = self.models_dir / 'yolo' / 'yolov8x.pt'
                if base_yolo.exists():
                    logger.info("Loading base YOLO model")
                    self.yolo_model = YOLO(str(base_yolo))
                else:
                    logger.warning("No YOLO model found")
            
            # Initialize explainer
            if self.yolo_model:
                self.explainer = FloorPlanExplainer(self.yolo_model.model, 'yolo')
            
        except Exception as e:
            logger.error(f"Error initializing models: {e}")
    
    def _setup_mlflow(self):
        """Setup MLflow for tracking"""
        mlflow_uri = os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000')
        mlflow.set_tracking_uri(mlflow_uri)
        mlflow.set_experiment('advanced_ai_processing')
    
    def process(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Process message with advanced AI features"""
        
        document_id = message.get('documentId')
        action = message.get('action', 'detect_and_explain')
        
        logger.info(f"Processing document {document_id} with action: {action}")
        
        try:
            result = {}
            
            if action == 'fine_tune':
                result = self._handle_fine_tuning(message)
            
            elif action == 'detect_and_explain':
                result = self._handle_detection_with_explanation(message)
            
            elif action == 'analyze_confidence':
                result = self._handle_confidence_analysis(message)
            
            elif action == 'compare_models':
                result = self._handle_model_comparison(message)
            
            else:
                # Default: detection with explanation
                result = self._handle_detection_with_explanation(message)
            
            # Add metadata
            result['documentId'] = document_id
            result['timestamp'] = datetime.now().isoformat()
            result['worker'] = self.worker_name
            
            return result
            
        except Exception as e:
            logger.error(f"Error processing document {document_id}: {e}")
            logger.error(traceback.format_exc())
            
            return {
                'documentId': document_id,
                'error': str(e),
                'status': 'failed'
            }
    
    def _handle_fine_tuning(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Handle model fine-tuning request"""
        
        document_id = message.get('documentId')
        training_data_path = message.get('trainingDataPath')
        model_type = message.get('modelType', 'yolo')
        
        logger.info(f"Starting fine-tuning for {model_type}")
        
        try:
            if model_type == 'yolo':
                # Fine-tune YOLO model
                tuner = YOLOv8FineTuner(
                    base_model_path=str(self.models_dir / 'yolo' / 'yolov8x.pt'),
                    output_dir=str(self.fine_tuned_dir)
                )
                
                # Prepare data
                data_config = tuner.prepare_data(training_data_path)
                
                # Fine-tune with tracking
                with mlflow.start_run(run_name=f"fine_tune_{document_id}"):
                    results = tuner.fine_tune(
                        data_config,
                        epochs=message.get('epochs', 50),
                        batch_size=message.get('batchSize', 16)
                    )
                    
                    # Log to MLflow
                    mlflow.log_metric('final_mAP', results.metrics.get('mAP50-95', 0))
                    mlflow.log_metric('final_precision', results.metrics.get('precision', 0))
                    mlflow.log_metric('final_recall', results.metrics.get('recall', 0))
                
                # Track performance
                self.performance_tracker.track_experiment(
                    f"fine_tune_{document_id}",
                    'yolov8',
                    {
                        'mAP': results.metrics.get('mAP50-95', 0),
                        'precision': results.metrics.get('precision', 0),
                        'recall': results.metrics.get('recall', 0)
                    },
                    {
                        'epochs': message.get('epochs', 50),
                        'batch_size': message.get('batchSize', 16)
                    }
                )
                
                # Export optimized model
                export_path = tuner.export_optimized('torchscript')
                
                # Reload the fine-tuned model
                self.yolo_model = YOLO(str(self.fine_tuned_dir / 'best_model.pt'))
                self.explainer = FloorPlanExplainer(self.yolo_model.model, 'yolo')
                
                return {
                    'status': 'success',
                    'model_type': model_type,
                    'metrics': results.metrics,
                    'model_path': export_path,
                    'improvement_report': self.performance_tracker.generate_report()
                }
            
            elif model_type == 'sam':
                # Fine-tune SAM model
                sam_tuner = SAMFineTuner(
                    sam_checkpoint=str(self.models_dir / 'sam' / 'sam_vit_h.pth'),
                    model_type='vit_h'
                )
                
                # Create data loaders
                train_loader = sam_tuner.create_flooring_dataset(f"{training_data_path}/train")
                val_loader = sam_tuner.create_flooring_dataset(f"{training_data_path}/val")
                
                # Fine-tune
                sam_tuner.fine_tune_on_flooring(train_loader, val_loader, num_epochs=10)
                
                return {
                    'status': 'success',
                    'model_type': model_type,
                    'message': 'SAM model fine-tuned successfully'
                }
            
            else:
                return {
                    'status': 'error',
                    'message': f'Unknown model type: {model_type}'
                }
                
        except Exception as e:
            logger.error(f"Fine-tuning failed: {e}")
            return {
                'status': 'error',
                'error': str(e)
            }
    
    def _handle_detection_with_explanation(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Handle detection with visual explanation"""
        
        document_id = message.get('documentId')
        file_path = message.get('filePath')
        
        # Download image from MinIO if needed
        if not file_path:
            bucket = message.get('bucket', 'documents')
            object_name = message.get('objectName', f"{document_id}/floor_plan.jpg")
            
            image_data = self.download_file(bucket, object_name)
            
            # Save temporarily
            temp_path = f"/tmp/{document_id}_floor_plan.jpg"
            with open(temp_path, 'wb') as f:
                f.write(image_data)
            file_path = temp_path
        
        # Load image
        image = cv2.imread(file_path)
        image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        
        # Run detection
        results = self.yolo_model(image)
        
        # Convert detections to standard format
        detections = []
        for r in results:
            if r.boxes is not None:
                for box, conf, cls in zip(r.boxes.xyxy, r.boxes.conf, r.boxes.cls):
                    detections.append({
                        'bbox': box.cpu().numpy().tolist(),
                        'confidence': float(conf),
                        'class': r.names[int(cls)]
                    })
        
        # Generate explanation
        explanation = self.explainer.explain_detection(image_rgb, detections)
        
        # Create visual report
        visual_report = self.explainer.create_visual_report(image_rgb, explanation)
        
        # Save visual report
        report_path = f"/tmp/explanation_{document_id}.png"
        visual_report.save(report_path)
        
        # Upload to MinIO
        with open(report_path, 'rb') as f:
            report_data = f.read()
        
        explanation_path = f"explanations/{document_id}/visual_report.png"
        self.upload_file('ai-explanations', explanation_path, report_data, 'image/png')
        
        # Generate text explanation
        text_explanation = self.explainer.explain_to_user(explanation)
        
        # Convert visual report to base64
        buf = BytesIO()
        visual_report.save(buf, format='PNG')
        buf.seek(0)
        visual_base64 = base64.b64encode(buf.read()).decode('utf-8')
        
        return {
            'status': 'success',
            'detections': detections,
            'num_detections': len(detections),
            'explanation': {
                'id': explanation.explanation_id,
                'confidence': float(explanation.explanation_confidence),
                'clarity': float(explanation.visual_clarity_score),
                'text': text_explanation,
                'visual_report_url': f"/api/ai-explanations/{explanation_path}",
                'visual_report_base64': visual_base64,
                'attention_regions': explanation.attention_regions[:5],
                'uncertainty_regions': explanation.uncertainty_regions[:5],
                'key_features': [
                    {
                        'layer': f['layer'],
                        'importance': f['importance']
                    } for f in explanation.key_features[:5]
                ],
                'decision_path': explanation.decision_path
            }
        }
    
    def _handle_confidence_analysis(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Analyze model confidence and uncertainty"""
        
        document_id = message.get('documentId')
        detections = message.get('detections', [])
        
        # Analyze confidence distribution
        confidences = [d['confidence'] for d in detections]
        
        if confidences:
            confidence_stats = {
                'mean': float(np.mean(confidences)),
                'std': float(np.std(confidences)),
                'min': float(np.min(confidences)),
                'max': float(np.max(confidences)),
                'median': float(np.median(confidences))
            }
            
            # Identify low confidence detections
            low_confidence = [d for d in detections if d['confidence'] < 0.5]
            uncertain = [d for d in detections if 0.5 <= d['confidence'] < 0.7]
            high_confidence = [d for d in detections if d['confidence'] >= 0.7]
            
            # Recommendations
            recommendations = []
            if len(low_confidence) > len(detections) * 0.3:
                recommendations.append("Many low-confidence detections - consider manual review")
            if confidence_stats['std'] > 0.2:
                recommendations.append("High variance in confidence - inconsistent detection quality")
            if confidence_stats['mean'] < 0.6:
                recommendations.append("Overall low confidence - image quality may be poor")
            
            return {
                'status': 'success',
                'confidence_analysis': {
                    'statistics': confidence_stats,
                    'distribution': {
                        'low': len(low_confidence),
                        'uncertain': len(uncertain),
                        'high': len(high_confidence)
                    },
                    'recommendations': recommendations,
                    'requires_review': len(low_confidence) > 0 or confidence_stats['mean'] < 0.7
                }
            }
        else:
            return {
                'status': 'success',
                'confidence_analysis': {
                    'message': 'No detections to analyze',
                    'requires_review': True
                }
            }
    
    def _handle_model_comparison(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Compare base and fine-tuned model performance"""
        
        document_id = message.get('documentId')
        file_path = message.get('filePath')
        
        if not file_path:
            return {
                'status': 'error',
                'message': 'File path required for model comparison'
            }
        
        # Load image
        image = cv2.imread(file_path)
        
        comparison_results = {}
        
        # Test base model
        base_model_path = self.models_dir / 'yolo' / 'yolov8x.pt'
        if base_model_path.exists():
            base_model = YOLO(str(base_model_path))
            base_results = base_model(image)
            
            base_detections = []
            for r in base_results:
                if r.boxes is not None:
                    for box, conf, cls in zip(r.boxes.xyxy, r.boxes.conf, r.boxes.cls):
                        base_detections.append({
                            'confidence': float(conf),
                            'class': r.names[int(cls)]
                        })
            
            comparison_results['base_model'] = {
                'num_detections': len(base_detections),
                'avg_confidence': float(np.mean([d['confidence'] for d in base_detections])) if base_detections else 0
            }
        
        # Test fine-tuned model
        fine_tuned_path = self.fine_tuned_dir / 'best_model.pt'
        if fine_tuned_path.exists():
            fine_tuned_model = YOLO(str(fine_tuned_path))
            fine_tuned_results = fine_tuned_model(image)
            
            fine_detections = []
            for r in fine_tuned_results:
                if r.boxes is not None:
                    for box, conf, cls in zip(r.boxes.xyxy, r.boxes.conf, r.boxes.cls):
                        fine_detections.append({
                            'confidence': float(conf),
                            'class': r.names[int(cls)]
                        })
            
            comparison_results['fine_tuned_model'] = {
                'num_detections': len(fine_detections),
                'avg_confidence': float(np.mean([d['confidence'] for d in fine_detections])) if fine_detections else 0
            }
            
            # Calculate improvement
            if 'base_model' in comparison_results:
                base_conf = comparison_results['base_model']['avg_confidence']
                fine_conf = comparison_results['fine_tuned_model']['avg_confidence']
                
                if base_conf > 0:
                    improvement = ((fine_conf - base_conf) / base_conf) * 100
                else:
                    improvement = 0
                
                comparison_results['improvement'] = {
                    'confidence_increase': improvement,
                    'detection_difference': len(fine_detections) - len(base_detections),
                    'recommendation': 'Use fine-tuned model' if improvement > 10 else 'Models perform similarly'
                }
        
        return {
            'status': 'success',
            'comparison': comparison_results,
            'performance_report': self.performance_tracker.generate_report()
        }


def main():
    """Main entry point for the advanced AI worker"""
    
    # Setup logging
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
    )
    
    # Create and start worker
    worker = AdvancedAIWorker()
    
    logger.info("Starting Advanced AI Worker...")
    
    try:
        worker.start()
    except KeyboardInterrupt:
        logger.info("Shutting down Advanced AI Worker...")
        worker.stop()
    except Exception as e:
        logger.error(f"Worker failed: {e}")
        worker.stop()
        raise


if __name__ == "__main__":
    main()