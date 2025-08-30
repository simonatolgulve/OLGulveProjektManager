"""
Danish Flooring-Specific Fine-Tuning Pipeline
Implements advanced fine-tuning for floor plan analysis and room detection
"""

import os
import json
import logging
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
from torchvision import transforms
import numpy as np
from typing import Dict, List, Tuple, Optional, Any
from datetime import datetime
from pathlib import Path
import mlflow
import yaml
from ultralytics import YOLO
import cv2
from PIL import Image
import hashlib
from tqdm import tqdm
import albumentations as A
from albumentations.pytorch import ToTensorV2

logger = logging.getLogger(__name__)


class DanishFlooringDataset(Dataset):
    """Dataset specifically for Danish flooring and floor plan images"""
    
    def __init__(self, data_dir: str, mode: str = 'train', 
                 task: str = 'detection', augment: bool = True):
        self.data_dir = Path(data_dir)
        self.mode = mode
        self.task = task
        self.augment = augment and mode == 'train'
        
        # Load annotations
        self.annotations = self._load_annotations()
        
        # Danish flooring-specific classes
        self.floor_classes = {
            'parquet': 0,
            'laminate': 1,
            'vinyl': 2,
            'carpet': 3,
            'tiles': 4,
            'concrete': 5,
            'wood': 6
        }
        
        self.room_classes = {
            'living_room': 0,
            'bedroom': 1,
            'kitchen': 2,
            'bathroom': 3,
            'hallway': 4,
            'storage': 5,
            'office': 6,
            'dining_room': 7
        }
        
        # Setup augmentation pipeline
        self.augmentation = self._get_augmentation_pipeline()
    
    def _load_annotations(self) -> List[Dict]:
        """Load COCO-style annotations or custom format"""
        annotation_file = self.data_dir / f"{self.mode}_annotations.json"
        
        if annotation_file.exists():
            with open(annotation_file, 'r') as f:
                data = json.load(f)
            return data['annotations']
        else:
            # Auto-discover from directory structure
            annotations = []
            for img_path in (self.data_dir / self.mode).glob('*.jpg'):
                label_path = img_path.with_suffix('.txt')
                if label_path.exists():
                    annotations.append({
                        'image_path': str(img_path),
                        'label_path': str(label_path),
                        'image_id': img_path.stem
                    })
            return annotations
    
    def _get_augmentation_pipeline(self) -> A.Compose:
        """Get augmentation pipeline for Danish flooring context"""
        
        if self.task == 'detection':
            # Augmentations for object detection
            return A.Compose([
                # Geometric transforms
                A.RandomRotate90(p=0.5),
                A.Flip(p=0.5),
                A.Transpose(p=0.2),
                
                # Simulate different lighting conditions
                A.OneOf([
                    A.RandomBrightnessContrast(brightness_limit=0.2, contrast_limit=0.2),
                    A.RandomGamma(gamma_limit=(80, 120)),
                    A.HueSaturationValue(hue_shift_limit=10, sat_shift_limit=20, val_shift_limit=20)
                ], p=0.5),
                
                # Simulate camera/scanning artifacts
                A.OneOf([
                    A.GaussianBlur(blur_limit=3),
                    A.MotionBlur(blur_limit=3),
                    A.MedianBlur(blur_limit=3),
                ], p=0.3),
                
                # Simulate partial occlusions
                A.CoarseDropout(max_holes=3, max_height=30, max_width=30, p=0.2),
                
                # Perspective changes (common in floor plan photos)
                A.Perspective(scale=(0.05, 0.1), p=0.3),
                
                # Normalize
                A.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
                ToTensorV2()
            ], bbox_params=A.BboxParams(format='yolo', label_fields=['class_labels']))
        
        else:
            # Augmentations for segmentation
            return A.Compose([
                A.RandomRotate90(p=0.5),
                A.Flip(p=0.5),
                A.ShiftScaleRotate(shift_limit=0.0625, scale_limit=0.1, rotate_limit=15, p=0.5),
                A.RandomBrightnessContrast(brightness_limit=0.2, contrast_limit=0.2, p=0.5),
                A.HueSaturationValue(hue_shift_limit=10, sat_shift_limit=20, val_shift_limit=20, p=0.3),
                A.GaussNoise(var_limit=(10.0, 50.0), p=0.2),
                A.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
                ToTensorV2()
            ])
    
    def __len__(self) -> int:
        return len(self.annotations)
    
    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, Dict]:
        annotation = self.annotations[idx]
        
        # Load image
        image = cv2.imread(annotation['image_path'])
        image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        
        # Load labels
        if self.task == 'detection':
            boxes, labels = self._load_yolo_labels(annotation['label_path'])
            
            if self.augment:
                # Apply augmentations
                transformed = self.augmentation(
                    image=image,
                    bboxes=boxes,
                    class_labels=labels
                )
                image = transformed['image']
                boxes = transformed['bboxes']
                labels = transformed['class_labels']
            else:
                # Just normalize without augmentation
                image = torch.from_numpy(image).permute(2, 0, 1).float() / 255.0
            
            return image, {'boxes': boxes, 'labels': labels}
        
        else:
            # Segmentation task
            mask_path = Path(annotation['label_path']).with_suffix('.png')
            mask = cv2.imread(str(mask_path), cv2.IMREAD_GRAYSCALE)
            
            if self.augment:
                transformed = self.augmentation(image=image, mask=mask)
                image = transformed['image']
                mask = transformed['mask']
            else:
                image = torch.from_numpy(image).permute(2, 0, 1).float() / 255.0
                mask = torch.from_numpy(mask).long()
            
            return image, {'mask': mask}
    
    def _load_yolo_labels(self, label_path: str) -> Tuple[List, List]:
        """Load YOLO format labels"""
        boxes = []
        labels = []
        
        with open(label_path, 'r') as f:
            for line in f:
                parts = line.strip().split()
                if len(parts) >= 5:
                    label = int(parts[0])
                    box = [float(x) for x in parts[1:5]]
                    boxes.append(box)
                    labels.append(label)
        
        return boxes, labels


class YOLOv8FineTuner:
    """Fine-tuner for YOLOv8 models on Danish flooring data"""
    
    def __init__(self, base_model_path: str, output_dir: str = '/app/models/fine_tuned'):
        self.base_model_path = base_model_path
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        
        # Load base model
        self.model = YOLO(base_model_path)
        
        # Training configuration
        self.config = {
            'epochs': 100,
            'batch_size': 16,
            'imgsz': 640,
            'patience': 10,
            'save_period': 5,
            'device': 'cuda' if torch.cuda.is_available() else 'cpu',
            'workers': 4,
            'optimizer': 'AdamW',
            'lr0': 0.001,
            'lrf': 0.01,
            'momentum': 0.937,
            'weight_decay': 0.0005,
            'warmup_epochs': 3,
            'warmup_momentum': 0.8,
            'warmup_bias_lr': 0.1,
            'box': 0.05,
            'cls': 0.5,
            'dfl': 1.5,
            'mosaic': 1.0,
            'mixup': 0.2,
            'copy_paste': 0.1,
            'degrees': 0.0,
            'translate': 0.1,
            'scale': 0.5,
            'shear': 0.0,
            'perspective': 0.0,
            'flipud': 0.0,
            'fliplr': 0.5,
            'bgr': 0.0,
            'hsv_h': 0.015,
            'hsv_s': 0.7,
            'hsv_v': 0.4
        }
        
        # MLflow setup
        self.setup_mlflow()
        
        # Checkpointing
        self.best_metrics = {'mAP': 0, 'precision': 0, 'recall': 0}
    
    def setup_mlflow(self):
        """Setup MLflow for experiment tracking"""
        mlflow.set_tracking_uri(os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'))
        mlflow.set_experiment('danish_flooring_yolo_finetuning')
    
    def prepare_data(self, data_dir: str) -> str:
        """Prepare data in YOLOv8 format"""
        # Create data YAML configuration
        data_config = {
            'path': data_dir,
            'train': 'train/images',
            'val': 'val/images',
            'test': 'test/images',
            'names': {
                0: 'room_boundary',
                1: 'door',
                2: 'window',
                3: 'wall',
                4: 'floor_area',
                5: 'furniture',
                6: 'measurement',
                7: 'text_label'
            }
        }
        
        # Save configuration
        config_path = self.output_dir / 'data_config.yaml'
        with open(config_path, 'w') as f:
            yaml.dump(data_config, f)
        
        return str(config_path)
    
    def fine_tune(self, data_config_path: str, **kwargs):
        """Fine-tune YOLOv8 model"""
        
        # Update config with any provided kwargs
        self.config.update(kwargs)
        
        # Start MLflow run
        with mlflow.start_run(run_name=f"yolo_finetune_{datetime.now().strftime('%Y%m%d_%H%M%S')}"):
            # Log hyperparameters
            mlflow.log_params(self.config)
            
            # Train model
            results = self.model.train(
                data=data_config_path,
                **self.config
            )
            
            # Log metrics
            for metric_name, metric_value in results.metrics.items():
                mlflow.log_metric(metric_name, metric_value)
            
            # Save best model
            best_model_path = self.output_dir / 'best_model.pt'
            self.model.save(str(best_model_path))
            mlflow.log_artifact(str(best_model_path))
            
            # Evaluate on test set
            test_metrics = self.evaluate(data_config_path)
            for metric_name, metric_value in test_metrics.items():
                mlflow.log_metric(f"test_{metric_name}", metric_value)
            
            return results
    
    def evaluate(self, data_config_path: str) -> Dict[str, float]:
        """Evaluate model on test set"""
        results = self.model.val(data=data_config_path, split='test')
        
        return {
            'mAP50': results.box.map50,
            'mAP50-95': results.box.map,
            'precision': results.box.mp,
            'recall': results.box.mr,
            'f1_score': 2 * (results.box.mp * results.box.mr) / (results.box.mp + results.box.mr + 1e-10)
        }
    
    def export_optimized(self, format: str = 'torchscript') -> str:
        """Export model for deployment"""
        export_path = self.output_dir / f'model.{format}'
        self.model.export(format=format, imgsz=640, half=True, simplify=True)
        return str(export_path)


class SAMFineTuner:
    """Fine-tuner for Segment Anything Model (SAM) on flooring segmentation"""
    
    def __init__(self, sam_checkpoint: str, model_type: str = 'vit_h'):
        self.checkpoint = sam_checkpoint
        self.model_type = model_type
        self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        
        # Load SAM model
        from segment_anything import sam_model_registry, SamPredictor
        self.sam = sam_model_registry[model_type](checkpoint=sam_checkpoint)
        self.sam.to(self.device)
        self.predictor = SamPredictor(self.sam)
        
        # Fine-tuning specific layers
        self.trainable_layers = ['mask_decoder', 'prompt_encoder']
        self._setup_fine_tuning()
    
    def _setup_fine_tuning(self):
        """Setup model for fine-tuning"""
        # Freeze most layers except specified ones
        for name, param in self.sam.named_parameters():
            param.requires_grad = False
            for layer in self.trainable_layers:
                if layer in name:
                    param.requires_grad = True
                    break
        
        # Count trainable parameters
        trainable_params = sum(p.numel() for p in self.sam.parameters() if p.requires_grad)
        total_params = sum(p.numel() for p in self.sam.parameters())
        
        logger.info(f"Fine-tuning {trainable_params:,} / {total_params:,} parameters "
                   f"({100 * trainable_params / total_params:.2f}%)")
    
    def create_flooring_dataset(self, data_dir: str) -> DataLoader:
        """Create dataset for flooring segmentation"""
        dataset = DanishFlooringDataset(data_dir, task='segmentation')
        
        return DataLoader(
            dataset,
            batch_size=4,  # SAM requires more memory
            shuffle=True,
            num_workers=4,
            pin_memory=True
        )
    
    def fine_tune_on_flooring(self, train_loader: DataLoader, val_loader: DataLoader,
                              num_epochs: int = 10):
        """Fine-tune SAM on flooring segmentation"""
        
        # Setup optimizer
        optimizer = optim.AdamW(
            filter(lambda p: p.requires_grad, self.sam.parameters()),
            lr=1e-4,
            weight_decay=1e-4
        )
        
        # Loss functions
        seg_loss_fn = nn.CrossEntropyLoss()
        iou_loss_fn = nn.MSELoss()
        
        best_iou = 0
        
        for epoch in range(num_epochs):
            # Training phase
            self.sam.train()
            train_loss = 0
            
            for batch_idx, (images, targets) in enumerate(tqdm(train_loader, desc=f"Epoch {epoch+1}")):
                images = images.to(self.device)
                masks = targets['mask'].to(self.device)
                
                # Forward pass
                image_embeddings = self.sam.image_encoder(images)
                
                # Generate prompts (points/boxes from ground truth)
                prompts = self._generate_prompts_from_masks(masks)
                
                # Predict masks
                sparse_embeddings, dense_embeddings = self.sam.prompt_encoder(
                    points=prompts['points'],
                    boxes=prompts['boxes'],
                    masks=None
                )
                
                low_res_masks, iou_predictions = self.sam.mask_decoder(
                    image_embeddings=image_embeddings,
                    image_pe=self.sam.prompt_encoder.get_dense_pe(),
                    sparse_prompt_embeddings=sparse_embeddings,
                    dense_prompt_embeddings=dense_embeddings,
                    multimask_output=False
                )
                
                # Calculate losses
                seg_loss = seg_loss_fn(low_res_masks, masks)
                iou_loss = iou_loss_fn(iou_predictions, self._calculate_iou(low_res_masks, masks))
                total_loss = seg_loss + 0.1 * iou_loss
                
                # Backward pass
                optimizer.zero_grad()
                total_loss.backward()
                optimizer.step()
                
                train_loss += total_loss.item()
            
            # Validation phase
            val_iou = self.validate(val_loader)
            
            logger.info(f"Epoch {epoch+1}: Train Loss={train_loss/len(train_loader):.4f}, "
                       f"Val IoU={val_iou:.4f}")
            
            # Save best model
            if val_iou > best_iou:
                best_iou = val_iou
                self.save_checkpoint(epoch, val_iou)
    
    def _generate_prompts_from_masks(self, masks: torch.Tensor) -> Dict:
        """Generate point and box prompts from ground truth masks"""
        batch_size = masks.shape[0]
        points = []
        boxes = []
        
        for i in range(batch_size):
            mask = masks[i]
            
            # Find mask regions
            coords = torch.nonzero(mask > 0)
            
            if len(coords) > 0:
                # Generate center point
                center = coords.float().mean(dim=0)
                points.append(center)
                
                # Generate bounding box
                min_coords = coords.min(dim=0)[0]
                max_coords = coords.max(dim=0)[0]
                box = torch.cat([min_coords, max_coords])
                boxes.append(box)
            else:
                # Empty mask
                points.append(torch.zeros(2, device=masks.device))
                boxes.append(torch.zeros(4, device=masks.device))
        
        return {
            'points': torch.stack(points),
            'boxes': torch.stack(boxes)
        }
    
    def _calculate_iou(self, pred_masks: torch.Tensor, gt_masks: torch.Tensor) -> torch.Tensor:
        """Calculate IoU between predicted and ground truth masks"""
        intersection = (pred_masks * gt_masks).sum(dim=(2, 3))
        union = pred_masks.sum(dim=(2, 3)) + gt_masks.sum(dim=(2, 3)) - intersection
        iou = intersection / (union + 1e-10)
        return iou
    
    def validate(self, val_loader: DataLoader) -> float:
        """Validate model performance"""
        self.sam.eval()
        total_iou = 0
        
        with torch.no_grad():
            for images, targets in val_loader:
                images = images.to(self.device)
                masks = targets['mask'].to(self.device)
                
                # Forward pass
                image_embeddings = self.sam.image_encoder(images)
                prompts = self._generate_prompts_from_masks(masks)
                
                sparse_embeddings, dense_embeddings = self.sam.prompt_encoder(
                    points=prompts['points'],
                    boxes=prompts['boxes'],
                    masks=None
                )
                
                low_res_masks, iou_predictions = self.sam.mask_decoder(
                    image_embeddings=image_embeddings,
                    image_pe=self.sam.prompt_encoder.get_dense_pe(),
                    sparse_prompt_embeddings=sparse_embeddings,
                    dense_prompt_embeddings=dense_embeddings,
                    multimask_output=False
                )
                
                # Calculate IoU
                iou = self._calculate_iou(low_res_masks, masks)
                total_iou += iou.mean().item()
        
        return total_iou / len(val_loader)
    
    def save_checkpoint(self, epoch: int, iou: float):
        """Save model checkpoint"""
        checkpoint_path = f'/app/models/fine_tuned/sam_flooring_epoch_{epoch}_iou_{iou:.3f}.pth'
        torch.save({
            'epoch': epoch,
            'model_state_dict': self.sam.state_dict(),
            'iou': iou,
            'model_type': self.model_type
        }, checkpoint_path)
        logger.info(f"Saved checkpoint: {checkpoint_path}")


class ModelPerformanceTracker:
    """Track and compare performance of fine-tuned models"""
    
    def __init__(self):
        self.experiments = []
        self.baseline_metrics = {}
    
    def set_baseline(self, model_name: str, metrics: Dict[str, float]):
        """Set baseline metrics for comparison"""
        self.baseline_metrics[model_name] = metrics
    
    def track_experiment(self, experiment_name: str, model_name: str,
                        metrics: Dict[str, float], hyperparams: Dict):
        """Track a fine-tuning experiment"""
        experiment = {
            'name': experiment_name,
            'model': model_name,
            'timestamp': datetime.now().isoformat(),
            'metrics': metrics,
            'hyperparameters': hyperparams,
            'improvement': self._calculate_improvement(model_name, metrics)
        }
        
        self.experiments.append(experiment)
        
        # Log to MLflow
        with mlflow.start_run(run_name=experiment_name):
            mlflow.log_params(hyperparams)
            mlflow.log_metrics(metrics)
            
            if experiment['improvement']:
                for metric, improvement in experiment['improvement'].items():
                    mlflow.log_metric(f"improvement_{metric}", improvement)
    
    def _calculate_improvement(self, model_name: str, metrics: Dict[str, float]) -> Dict[str, float]:
        """Calculate improvement over baseline"""
        if model_name not in self.baseline_metrics:
            return {}
        
        baseline = self.baseline_metrics[model_name]
        improvements = {}
        
        for metric in metrics:
            if metric in baseline:
                improvement = ((metrics[metric] - baseline[metric]) / baseline[metric]) * 100
                improvements[metric] = improvement
        
        return improvements
    
    def get_best_model(self, metric: str = 'mAP') -> Dict:
        """Get the best performing model based on a metric"""
        if not self.experiments:
            return None
        
        return max(self.experiments, key=lambda x: x['metrics'].get(metric, 0))
    
    def generate_report(self) -> str:
        """Generate performance comparison report"""
        report = []
        report.append("Model Fine-Tuning Performance Report")
        report.append("=" * 50)
        
        # Baseline metrics
        report.append("\nBaseline Performance:")
        for model, metrics in self.baseline_metrics.items():
            report.append(f"\n{model}:")
            for metric, value in metrics.items():
                report.append(f"  {metric}: {value:.4f}")
        
        # Fine-tuned models
        report.append("\n\nFine-Tuned Models:")
        for exp in sorted(self.experiments, key=lambda x: x['timestamp'], reverse=True)[:5]:
            report.append(f"\n{exp['name']} ({exp['model']}):")
            report.append(f"  Timestamp: {exp['timestamp']}")
            
            for metric, value in exp['metrics'].items():
                improvement = exp['improvement'].get(metric, 0)
                sign = "+" if improvement > 0 else ""
                report.append(f"  {metric}: {value:.4f} ({sign}{improvement:.1f}%)")
        
        # Best model
        best_model = self.get_best_model()
        if best_model:
            report.append(f"\n\nBest Model: {best_model['name']}")
            report.append(f"  mAP: {best_model['metrics'].get('mAP', 0):.4f}")
        
        return "\n".join(report)


def main():
    """Example usage of fine-tuning pipeline"""
    
    # Initialize performance tracker
    tracker = ModelPerformanceTracker()
    
    # Set baseline metrics (from pre-trained models)
    tracker.set_baseline('yolov8', {
        'mAP': 0.45,
        'precision': 0.52,
        'recall': 0.48
    })
    
    # Fine-tune YOLOv8
    yolo_tuner = YOLOv8FineTuner(
        base_model_path='/app/models/yolo/yolov8x.pt',
        output_dir='/app/models/fine_tuned/yolo'
    )
    
    # Prepare data and fine-tune
    data_config = yolo_tuner.prepare_data('/app/data/flooring_detection')
    results = yolo_tuner.fine_tune(
        data_config,
        epochs=50,
        batch_size=16,
        patience=10
    )
    
    # Track results
    tracker.track_experiment(
        'yolo_danish_flooring_v1',
        'yolov8',
        {
            'mAP': results.metrics['mAP50-95'],
            'precision': results.metrics['precision'],
            'recall': results.metrics['recall']
        },
        {'epochs': 50, 'batch_size': 16}
    )
    
    # Fine-tune SAM
    sam_tuner = SAMFineTuner(
        sam_checkpoint='/app/models/sam/sam_vit_h.pth',
        model_type='vit_h'
    )
    
    # Create data loaders
    train_loader = sam_tuner.create_flooring_dataset('/app/data/flooring_segmentation/train')
    val_loader = sam_tuner.create_flooring_dataset('/app/data/flooring_segmentation/val')
    
    # Fine-tune
    sam_tuner.fine_tune_on_flooring(train_loader, val_loader, num_epochs=10)
    
    # Generate report
    print(tracker.generate_report())


if __name__ == "__main__":
    main()