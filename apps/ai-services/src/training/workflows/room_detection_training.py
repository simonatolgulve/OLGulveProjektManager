"""
Room Detection Training Workflow

YOLO-based training pipeline for room detection in floor plans with
advanced augmentation, distributed training, and MLflow integration.
"""

import os
import logging
from typing import Dict, Any, Optional, List, Tuple
from pathlib import Path
import json
import yaml

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader

import ultralytics
from ultralytics import YOLO
from ultralytics.utils import LOGGER
import cv2
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split

import mlflow
import optuna

from ..config import MODEL_CONFIG, TRAINING_CONFIG
from ..mlflow_manager import MLflowManager
from ..distributed_training import DistributedTrainingManager
from ..hyperparameter_tuning import OptunaManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class RoomDetectionDataProcessor:
    """
    Data processor for YOLO room detection training
    
    Handles conversion from various annotation formats to YOLO format
    and dataset preparation.
    """
    
    def __init__(self, data_dir: Path, output_dir: Path):
        """
        Initialize data processor
        
        Args:
            data_dir: Directory containing raw data
            output_dir: Directory for processed YOLO format data
        """
        self.data_dir = Path(data_dir)
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        
        # YOLO dataset structure
        self.images_dir = self.output_dir / "images"
        self.labels_dir = self.output_dir / "labels"
        
        for split in ["train", "val", "test"]:
            (self.images_dir / split).mkdir(parents=True, exist_ok=True)
            (self.labels_dir / split).mkdir(parents=True, exist_ok=True)
    
    def convert_coco_to_yolo(self, 
                           coco_annotations_file: str,
                           split_ratios: Tuple[float, float, float] = (0.7, 0.2, 0.1)):
        """
        Convert COCO format annotations to YOLO format
        
        Args:
            coco_annotations_file: Path to COCO annotations file
            split_ratios: Train/Val/Test split ratios
        """
        with open(coco_annotations_file, 'r') as f:
            coco_data = json.load(f)
        
        # Create class mapping
        categories = {cat['id']: cat['name'] for cat in coco_data['categories']}
        class_names = list(categories.values())
        
        # Group annotations by image
        image_annotations = {}
        for ann in coco_data['annotations']:
            image_id = ann['image_id']
            if image_id not in image_annotations:
                image_annotations[image_id] = []
            image_annotations[image_id].append(ann)
        
        # Process images
        images_info = {img['id']: img for img in coco_data['images']}
        image_ids = list(images_info.keys())
        
        # Split dataset
        train_ids, temp_ids = train_test_split(
            image_ids, test_size=split_ratios[1] + split_ratios[2], 
            random_state=42
        )
        val_ids, test_ids = train_test_split(
            temp_ids, test_size=split_ratios[2] / (split_ratios[1] + split_ratios[2]),
            random_state=42
        )
        
        splits = {
            'train': train_ids,
            'val': val_ids,
            'test': test_ids
        }
        
        # Process each split
        for split_name, split_ids in splits.items():
            for image_id in split_ids:
                image_info = images_info[image_id]
                image_path = self.data_dir / image_info['file_name']
                
                if not image_path.exists():
                    logger.warning(f"Image not found: {image_path}")
                    continue
                
                # Copy image
                output_image_path = self.images_dir / split_name / image_info['file_name']
                import shutil
                shutil.copy2(image_path, output_image_path)
                
                # Create YOLO label file
                label_path = self.labels_dir / split_name / f"{Path(image_info['file_name']).stem}.txt"
                
                yolo_annotations = []
                if image_id in image_annotations:
                    for ann in image_annotations[image_id]:
                        # Convert COCO bbox to YOLO format
                        x, y, w, h = ann['bbox']
                        img_w, img_h = image_info['width'], image_info['height']
                        
                        # YOLO format: class_id center_x center_y width height (normalized)
                        center_x = (x + w / 2) / img_w
                        center_y = (y + h / 2) / img_h
                        norm_w = w / img_w
                        norm_h = h / img_h
                        
                        class_id = list(categories.keys()).index(ann['category_id'])
                        
                        yolo_annotations.append(f"{class_id} {center_x:.6f} {center_y:.6f} {norm_w:.6f} {norm_h:.6f}")
                
                # Write label file
                with open(label_path, 'w') as f:
                    f.write('\n'.join(yolo_annotations))
        
        # Create dataset YAML file
        self._create_dataset_yaml(class_names)
        
        logger.info(f"Converted COCO dataset to YOLO format")
        logger.info(f"Train: {len(train_ids)}, Val: {len(val_ids)}, Test: {len(test_ids)} images")
    
    def _create_dataset_yaml(self, class_names: List[str]):
        """Create YOLO dataset configuration file"""
        dataset_config = {
            'path': str(self.output_dir.absolute()),
            'train': 'images/train',
            'val': 'images/val',
            'test': 'images/test',
            'nc': len(class_names),
            'names': class_names
        }
        
        yaml_path = self.output_dir / 'dataset.yaml'
        with open(yaml_path, 'w') as f:
            yaml.dump(dataset_config, f, default_flow_style=False)
        
        logger.info(f"Created dataset configuration: {yaml_path}")


class YOLOTrainingCallback:
    """Custom callback for YOLO training with MLflow integration"""
    
    def __init__(self, mlflow_manager: MLflowManager):
        self.mlflow_manager = mlflow_manager
        self.best_fitness = 0.0
    
    def on_train_epoch_end(self, trainer):
        """Called at the end of each training epoch"""
        if hasattr(trainer, 'metrics'):
            metrics = {}
            
            # Extract training metrics
            if hasattr(trainer.metrics, 'results'):
                results = trainer.metrics.results
                if results is not None:
                    metrics.update({
                        'train_loss': getattr(results, 'train_loss', 0),
                        'val_loss': getattr(results, 'val_loss', 0),
                        'precision': getattr(results, 'precision', 0),
                        'recall': getattr(results, 'recall', 0),
                        'mAP50': getattr(results, 'map50', 0),
                        'mAP50_95': getattr(results, 'map', 0),
                        'fitness': getattr(results, 'fitness', 0)
                    })
            
            # Log to MLflow
            if metrics:
                self.mlflow_manager.log_metrics(metrics, step=trainer.epoch)
            
            # Track best model
            current_fitness = metrics.get('fitness', 0)
            if current_fitness > self.best_fitness:
                self.best_fitness = current_fitness
                
                # Log best metrics
                self.mlflow_manager.log_metrics({
                    'best_fitness': self.best_fitness,
                    'best_mAP50': metrics.get('mAP50', 0),
                    'best_mAP50_95': metrics.get('mAP50_95', 0)
                })


class RoomDetectionTrainingWorkflow:
    """
    Complete YOLO training workflow for room detection
    
    Features:
    - YOLO model training with custom configurations
    - Advanced data augmentation
    - MLflow experiment tracking
    - Hyperparameter optimization
    - Model deployment and serving
    - Multi-scale training and testing
    """
    
    def __init__(self,
                 dataset_path: str,
                 model_size: str = "x",
                 experiment_name: str = "room_detection_training"):
        """
        Initialize room detection training workflow
        
        Args:
            dataset_path: Path to YOLO dataset configuration file
            model_size: YOLO model size ('n', 's', 'm', 'l', 'x')
            experiment_name: MLflow experiment name
        """
        self.dataset_path = Path(dataset_path)
        self.model_size = model_size
        self.experiment_name = experiment_name
        
        # Initialize managers
        self.mlflow_manager = MLflowManager(experiment_name=experiment_name)
        self.distributed_manager = None
        self.optuna_manager = None
        
        # YOLO model and configuration
        self.model = None
        self.config = MODEL_CONFIG.RoomDetectionConfig()
        
        # Training configuration
        self.training_args = self._get_default_training_args()
        
        logger.info(f"Initialized RoomDetectionTrainingWorkflow with YOLOv8{model_size}")
    
    def _get_default_training_args(self) -> Dict[str, Any]:
        """Get default YOLO training arguments"""
        return {
            'epochs': TRAINING_CONFIG.num_epochs,
            'imgsz': self.config.input_size,
            'batch': TRAINING_CONFIG.batch_size,
            'lr0': TRAINING_CONFIG.learning_rate,
            'lrf': 0.01,  # Final learning rate factor
            'momentum': 0.937,
            'weight_decay': 0.0005,
            'warmup_epochs': 3,
            'warmup_momentum': 0.8,
            'warmup_bias_lr': 0.1,
            'box': 7.5,  # Box loss gain
            'cls': 0.5,  # Classification loss gain
            'dfl': 1.5,  # DFL loss gain
            'pose': 12.0,  # Pose loss gain
            'kobj': 1.0,  # Keypoint objective loss gain
            'label_smoothing': 0.0,
            'nbs': 64,  # Nominal batch size
            'hsv_h': 0.015,  # HSV hue augmentation
            'hsv_s': 0.7,    # HSV saturation augmentation
            'hsv_v': 0.4,    # HSV value augmentation
            'degrees': 0.0,  # Rotation augmentation
            'translate': 0.1,  # Translation augmentation
            'scale': 0.5,    # Scale augmentation
            'shear': 0.0,    # Shear augmentation
            'perspective': 0.0,  # Perspective augmentation
            'flipud': 0.0,   # Vertical flip augmentation
            'fliplr': 0.5,   # Horizontal flip augmentation
            'mosaic': self.config.mosaic_prob,
            'mixup': self.config.mixup_prob,
            'copy_paste': self.config.copy_paste_prob,
            'auto_augment': 'randaugment',
            'erasing': 0.4,  # Random erasing augmentation
            'crop_fraction': 1.0,  # Image crop fraction
            'save': True,
            'save_period': -1,  # Save checkpoint every x epochs
            'cache': False,  # Cache images for faster training
            'device': '',  # Device to run on
            'workers': 8,  # Number of worker threads
            'project': None,  # Project name
            'name': None,  # Experiment name
            'exist_ok': False,  # Overwrite existing experiment
            'pretrained': True,  # Use pretrained model
            'optimizer': 'auto',  # Optimizer
            'verbose': True,  # Verbose output
            'seed': TRAINING_CONFIG.seed,
            'deterministic': True,  # Deterministic training
            'single_cls': False,  # Train as single class
            'rect': False,  # Rectangular training
            'cos_lr': True,  # Cosine learning rate scheduler
            'close_mosaic': 10,  # Disable mosaic augmentation for final epochs
            'resume': False,  # Resume training
            'amp': True,  # Automatic mixed precision
            'fraction': 1.0,  # Dataset fraction to use
            'profile': False,  # Profile ONNX and TensorRT speeds
            'overlap_mask': True,  # Overlap masks during training
            'mask_ratio': 4,  # Mask downsample ratio
            'dropout': 0.0,  # Dropout rate
            'val': True,  # Validate during training
        }
    
    def create_model(self, pretrained: bool = True) -> YOLO:
        """
        Create YOLO model
        
        Args:
            pretrained: Use pretrained weights
            
        Returns:
            YOLO model instance
        """
        model_name = f"yolov8{self.model_size}.pt" if pretrained else f"yolov8{self.model_size}.yaml"
        self.model = YOLO(model_name)
        
        logger.info(f"Created YOLOv8{self.model_size} model (pretrained: {pretrained})")
        
        return self.model
    
    def train(self, 
              training_args: Optional[Dict[str, Any]] = None,
              **kwargs) -> Dict[str, Any]:
        """
        Train YOLO model
        
        Args:
            training_args: Training arguments override
            **kwargs: Additional training arguments
            
        Returns:
            Training results
        """
        with self.mlflow_manager.start_run(run_name=f"yolo_room_detection_{self.model_size}"):
            # Merge training arguments
            args = self.training_args.copy()
            if training_args:
                args.update(training_args)
            args.update(kwargs)
            
            # Set data path
            args['data'] = str(self.dataset_path)
            
            # Log configuration
            config_dict = {
                'model_size': self.model_size,
                'dataset_path': str(self.dataset_path),
                **args
            }
            self.mlflow_manager.log_params(config_dict)
            
            # Create model if not exists
            if self.model is None:
                self.create_model()
            
            # Setup callback for MLflow logging
            callback = YOLOTrainingCallback(self.mlflow_manager)
            
            # Train model
            try:
                results = self.model.train(**args)
                
                # Log final results
                if hasattr(results, 'results_dict'):
                    final_metrics = results.results_dict
                    self.mlflow_manager.log_metrics({
                        f'final_{k}': v for k, v in final_metrics.items() 
                        if isinstance(v, (int, float))
                    })
                
                # Log trained model
                model_path = results.save_dir / 'weights' / 'best.pt'
                if model_path.exists():
                    # Load best model and log to MLflow
                    best_model = YOLO(str(model_path))
                    
                    # Export to different formats
                    self._export_model(best_model, results.save_dir)
                    
                    # Log model artifacts
                    self.mlflow_manager.log_artifacts(str(results.save_dir), "training_artifacts")
                
                logger.info("Training completed successfully")
                
                return {
                    'results': results,
                    'model': self.model,
                    'save_dir': results.save_dir
                }
                
            except Exception as e:
                logger.error(f"Training failed: {e}")
                raise
    
    def _export_model(self, model: YOLO, save_dir: Path):
        """Export model to different formats"""
        try:
            export_dir = save_dir / 'exports'
            export_dir.mkdir(exist_ok=True)
            
            # Export formats
            formats = ['onnx', 'torchscript']  # Add more formats as needed
            
            for fmt in formats:
                try:
                    exported_model = model.export(format=fmt, imgsz=self.config.input_size)
                    logger.info(f"Exported model to {fmt} format")
                except Exception as e:
                    logger.warning(f"Failed to export to {fmt}: {e}")
                    
        except Exception as e:
            logger.error(f"Failed to export model: {e}")
    
    def evaluate(self, 
                 model: Optional[YOLO] = None,
                 data_path: Optional[str] = None) -> Dict[str, Any]:
        """
        Evaluate model performance
        
        Args:
            model: Model to evaluate (uses self.model if None)
            data_path: Dataset path (uses self.dataset_path if None)
            
        Returns:
            Evaluation results
        """
        model = model or self.model
        data_path = data_path or str(self.dataset_path)
        
        if model is None:
            raise ValueError("No model available for evaluation")
        
        logger.info("Starting model evaluation...")
        
        # Run validation
        results = model.val(
            data=data_path,
            imgsz=self.config.input_size,
            batch=1,
            conf=self.config.conf_threshold,
            iou=self.config.iou_threshold,
            device=''
        )
        
        # Extract metrics
        eval_metrics = {
            'mAP50': results.box.map50,
            'mAP50_95': results.box.map,
            'precision': results.box.p.mean(),
            'recall': results.box.r.mean(),
            'f1_score': 2 * (results.box.p.mean() * results.box.r.mean()) / (results.box.p.mean() + results.box.r.mean() + 1e-8)
        }
        
        # Per-class metrics
        if hasattr(results.box, 'ap_class_index'):
            class_names = model.names if hasattr(model, 'names') else None
            for i, class_idx in enumerate(results.box.ap_class_index):
                class_name = class_names[class_idx] if class_names else f'class_{class_idx}'
                eval_metrics[f'mAP50_{class_name}'] = results.box.ap50[i]
                eval_metrics[f'mAP50_95_{class_name}'] = results.box.ap[i]
        
        logger.info(f"Evaluation results: {eval_metrics}")
        
        return {
            'metrics': eval_metrics,
            'results': results
        }
    
    def predict(self, 
               image_path: str,
               model: Optional[YOLO] = None,
               save_results: bool = True) -> Dict[str, Any]:
        """
        Run inference on image
        
        Args:
            image_path: Path to image
            model: Model to use for inference
            save_results: Save prediction results
            
        Returns:
            Prediction results
        """
        model = model or self.model
        if model is None:
            raise ValueError("No model available for prediction")
        
        # Run inference
        results = model.predict(
            source=image_path,
            imgsz=self.config.input_size,
            conf=self.config.conf_threshold,
            iou=self.config.iou_threshold,
            save=save_results,
            save_txt=save_results,
            save_conf=save_results
        )
        
        # Process results
        predictions = []
        for result in results:
            if result.boxes is not None:
                boxes = result.boxes.xyxy.cpu().numpy()  # x1, y1, x2, y2
                scores = result.boxes.conf.cpu().numpy()
                classes = result.boxes.cls.cpu().numpy().astype(int)
                
                for box, score, cls in zip(boxes, scores, classes):
                    predictions.append({
                        'bbox': box.tolist(),
                        'confidence': float(score),
                        'class': int(cls),
                        'class_name': model.names[cls] if hasattr(model, 'names') else str(cls)
                    })
        
        return {
            'predictions': predictions,
            'results': results
        }
    
    def run_hyperparameter_optimization(self, n_trials: int = 50) -> Dict[str, Any]:
        """
        Run hyperparameter optimization
        
        Args:
            n_trials: Number of optimization trials
            
        Returns:
            Optimization results
        """
        self.optuna_manager = OptunaManager(
            study_name=f"yolo_room_detection_{self.model_size}_optimization"
        )
        
        def objective(trial: optuna.Trial) -> float:
            # Suggest hyperparameters
            params = {
                'lr0': trial.suggest_loguniform('lr0', 1e-5, 1e-1),
                'lrf': trial.suggest_uniform('lrf', 0.001, 0.1),
                'momentum': trial.suggest_uniform('momentum', 0.8, 0.99),
                'weight_decay': trial.suggest_loguniform('weight_decay', 1e-6, 1e-2),
                'warmup_epochs': trial.suggest_int('warmup_epochs', 0, 10),
                'box': trial.suggest_uniform('box', 1.0, 15.0),
                'cls': trial.suggest_uniform('cls', 0.1, 2.0),
                'dfl': trial.suggest_uniform('dfl', 0.5, 3.0),
                'hsv_h': trial.suggest_uniform('hsv_h', 0.0, 0.1),
                'hsv_s': trial.suggest_uniform('hsv_s', 0.0, 1.0),
                'hsv_v': trial.suggest_uniform('hsv_v', 0.0, 1.0),
                'degrees': trial.suggest_uniform('degrees', 0.0, 45.0),
                'translate': trial.suggest_uniform('translate', 0.0, 0.5),
                'scale': trial.suggest_uniform('scale', 0.0, 1.0),
                'mosaic': trial.suggest_uniform('mosaic', 0.0, 1.0),
                'mixup': trial.suggest_uniform('mixup', 0.0, 1.0),
                'copy_paste': trial.suggest_uniform('copy_paste', 0.0, 1.0),
            }
            
            # Reduce epochs for optimization
            params['epochs'] = min(self.training_args['epochs'], 50)
            
            try:
                # Train model with suggested parameters
                results = self.train(training_args=params)
                
                # Get validation mAP50 as objective
                val_results = self.evaluate(model=results['model'])
                return val_results['metrics']['mAP50']
                
            except Exception as e:
                logger.error(f"Trial failed: {e}")
                raise optuna.TrialPruned()
        
        # Run optimization
        study = self.optuna_manager.optimize(objective, n_trials=n_trials)
        
        # Get best parameters
        best_params = self.optuna_manager.get_best_params()
        best_value = self.optuna_manager.get_best_value()
        
        logger.info(f"Best parameters: {best_params}")
        logger.info(f"Best mAP50: {best_value}")
        
        return {
            'best_params': best_params,
            'best_value': best_value,
            'study': study
        }
    
    def create_ensemble(self, 
                       model_paths: List[str],
                       weights: Optional[List[float]] = None) -> 'YOLOEnsemble':
        """
        Create model ensemble
        
        Args:
            model_paths: List of model paths
            weights: Ensemble weights (uniform if None)
            
        Returns:
            YOLO ensemble
        """
        return YOLOEnsemble(model_paths, weights)
    
    def benchmark_inference(self, 
                          test_images: List[str],
                          model: Optional[YOLO] = None,
                          iterations: int = 100) -> Dict[str, Any]:
        """
        Benchmark inference speed
        
        Args:
            test_images: List of test image paths
            model: Model to benchmark
            iterations: Number of iterations
            
        Returns:
            Benchmark results
        """
        import time
        
        model = model or self.model
        if model is None:
            raise ValueError("No model available for benchmarking")
        
        # Warmup
        for _ in range(10):
            model.predict(test_images[0], verbose=False)
        
        # Benchmark
        times = []
        for _ in range(iterations):
            start_time = time.time()
            for img_path in test_images:
                model.predict(img_path, verbose=False)
            end_time = time.time()
            times.append(end_time - start_time)
        
        # Calculate statistics
        avg_time = np.mean(times)
        std_time = np.std(times)
        fps = len(test_images) / avg_time
        
        results = {
            'avg_inference_time': avg_time,
            'std_inference_time': std_time,
            'fps': fps,
            'images_per_batch': len(test_images),
            'iterations': iterations
        }
        
        logger.info(f"Benchmark results: {results}")
        
        return results


class YOLOEnsemble:
    """YOLO model ensemble for improved performance"""
    
    def __init__(self, model_paths: List[str], weights: Optional[List[float]] = None):
        """
        Initialize ensemble
        
        Args:
            model_paths: List of model paths
            weights: Ensemble weights
        """
        self.models = [YOLO(path) for path in model_paths]
        self.weights = weights or [1.0 / len(self.models)] * len(self.models)
        
        if len(self.weights) != len(self.models):
            raise ValueError("Number of weights must match number of models")
        
        logger.info(f"Created ensemble with {len(self.models)} models")
    
    def predict(self, 
               image_path: str,
               conf_threshold: float = 0.25,
               iou_threshold: float = 0.45) -> Dict[str, Any]:
        """
        Run ensemble prediction
        
        Args:
            image_path: Path to image
            conf_threshold: Confidence threshold
            iou_threshold: IoU threshold for NMS
            
        Returns:
            Ensemble prediction results
        """
        all_predictions = []
        
        # Get predictions from all models
        for i, (model, weight) in enumerate(zip(self.models, self.weights)):
            results = model.predict(image_path, conf=conf_threshold, verbose=False)
            
            for result in results:
                if result.boxes is not None:
                    boxes = result.boxes.xyxy.cpu().numpy()
                    scores = result.boxes.conf.cpu().numpy() * weight
                    classes = result.boxes.cls.cpu().numpy().astype(int)
                    
                    for box, score, cls in zip(boxes, scores, classes):
                        all_predictions.append({
                            'bbox': box,
                            'confidence': score,
                            'class': cls,
                            'model_id': i
                        })
        
        # Apply ensemble NMS
        final_predictions = self._ensemble_nms(all_predictions, iou_threshold)
        
        return {
            'predictions': final_predictions,
            'num_models': len(self.models)
        }
    
    def _ensemble_nms(self, 
                     predictions: List[Dict],
                     iou_threshold: float) -> List[Dict]:
        """Apply NMS across ensemble predictions"""
        if not predictions:
            return []
        
        # Convert to tensors
        boxes = torch.tensor([p['bbox'] for p in predictions])
        scores = torch.tensor([p['confidence'] for p in predictions])
        classes = torch.tensor([p['class'] for p in predictions])
        
        # Apply NMS
        from torchvision.ops import nms
        keep_indices = nms(boxes, scores, iou_threshold)
        
        # Return filtered predictions
        final_predictions = []
        for idx in keep_indices:
            pred = predictions[idx.item()]
            final_predictions.append({
                'bbox': pred['bbox'].tolist(),
                'confidence': float(pred['confidence']),
                'class': int(pred['class'])
            })
        
        return final_predictions