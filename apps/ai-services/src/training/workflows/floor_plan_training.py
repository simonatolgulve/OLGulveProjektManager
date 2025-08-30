"""
Floor Plan Document Processing Training Workflow

Specialized training pipeline for floor plan classification, segmentation,
and feature extraction models with comprehensive MLflow integration.
"""

import os
import logging
from typing import Dict, Any, Optional, List, Tuple, Union
from pathlib import Path
import json
import pickle
from datetime import datetime

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, Dataset
from torch.cuda.amp import GradScaler, autocast
import torch.nn.functional as F

import timm
from torchvision import transforms
import albumentations as A
from albumentations.pytorch import ToTensorV2
import cv2
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, confusion_matrix
from sklearn.model_selection import StratifiedKFold
import matplotlib.pyplot as plt
import seaborn as sns

import mlflow
import optuna

from ..config import MODEL_CONFIG, TRAINING_CONFIG, DATA_CONFIG
from ..mlflow_manager import MLflowManager
from ..distributed_training import DistributedTrainingManager
from ..hyperparameter_tuning import OptunaManager
from ...utils import setup_logging


# Configure logging
setup_logging()
logger = logging.getLogger(__name__)


class FloorPlanDataset(Dataset):
    """
    Floor plan dataset for classification and segmentation tasks
    
    Supports multiple tasks:
    - Room type classification
    - Floor plan segmentation
    - Feature extraction
    """
    
    def __init__(self, 
                 data_dir: Path,
                 annotations_file: str,
                 task: str = "classification",
                 transform: Optional[A.Compose] = None,
                 input_size: Tuple[int, int] = (512, 512)):
        """
        Initialize floor plan dataset
        
        Args:
            data_dir: Directory containing floor plan images
            annotations_file: Path to annotations JSON file
            task: Task type ('classification', 'segmentation', 'detection')
            transform: Albumentations transform pipeline
            input_size: Input image size (H, W)
        """
        self.data_dir = Path(data_dir)
        self.task = task
        self.transform = transform
        self.input_size = input_size
        
        # Load annotations
        with open(annotations_file, 'r') as f:
            self.annotations = json.load(f)
        
        # Extract samples
        self.samples = []
        self._prepare_samples()
        
        # Setup class mapping
        self.class_names = self._get_class_names()
        self.num_classes = len(self.class_names)
        
        logger.info(f"Loaded {len(self.samples)} samples for {task} task")
        logger.info(f"Classes: {self.class_names}")
    
    def _prepare_samples(self):
        """Prepare dataset samples"""
        for item in self.annotations:
            image_path = self.data_dir / item['image_path']
            
            if not image_path.exists():
                logger.warning(f"Image not found: {image_path}")
                continue
            
            sample = {
                'image_path': image_path,
                'image_id': item.get('image_id', image_path.stem)
            }
            
            if self.task == "classification":
                sample['label'] = item.get('room_type', 'unknown')
                sample['class_id'] = self._get_class_id(sample['label'])
            elif self.task == "segmentation":
                mask_path = self.data_dir / item.get('mask_path', '')
                if mask_path.exists():
                    sample['mask_path'] = mask_path
                else:
                    continue
            elif self.task == "detection":
                sample['boxes'] = item.get('boxes', [])
                sample['labels'] = item.get('labels', [])
            
            # Add metadata
            sample['metadata'] = item.get('metadata', {})
            
            self.samples.append(sample)
    
    def _get_class_names(self) -> List[str]:
        """Get unique class names"""
        if self.task == "classification":
            classes = set()
            for sample in self.samples:
                classes.add(sample['label'])
            return sorted(list(classes))
        elif self.task in ["segmentation", "detection"]:
            return MODEL_CONFIG.FloorPlanProcessingConfig().room_types
        else:
            return ['floor_plan']
    
    def _get_class_id(self, class_name: str) -> int:
        """Get class ID for class name"""
        try:
            return self.class_names.index(class_name)
        except ValueError:
            return 0  # Default to first class
    
    def __len__(self) -> int:
        return len(self.samples)
    
    def __getitem__(self, idx: int) -> Dict[str, Any]:
        sample = self.samples[idx]
        
        # Load image
        image = cv2.imread(str(sample['image_path']))
        if image is None:
            raise ValueError(f"Could not load image: {sample['image_path']}")
        
        image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        
        # Prepare target based on task
        if self.task == "classification":
            target = sample['class_id']
        elif self.task == "segmentation":
            mask = cv2.imread(str(sample['mask_path']), cv2.IMREAD_GRAYSCALE)
            if mask is None:
                mask = np.zeros((image.shape[0], image.shape[1]), dtype=np.uint8)
            target = mask
        elif self.task == "detection":
            target = {
                'boxes': torch.tensor(sample['boxes'], dtype=torch.float32),
                'labels': torch.tensor(sample['labels'], dtype=torch.long)
            }
        else:
            target = 0
        
        # Apply transforms
        if self.transform:
            if self.task == "segmentation":
                transformed = self.transform(image=image, mask=target)
                image = transformed['image']
                target = transformed['mask']
            else:
                transformed = self.transform(image=image)
                image = transformed['image']
        else:
            # Default preprocessing
            image = cv2.resize(image, self.input_size)
            image = torch.from_numpy(image).permute(2, 0, 1).float() / 255.0
        
        result = {
            'image': image,
            'target': target,
            'image_id': sample['image_id'],
            'metadata': sample['metadata']
        }
        
        return result


class FloorPlanModel(nn.Module):
    """
    Floor plan processing model with multiple task heads
    
    Supports:
    - Classification (room type)
    - Segmentation (room boundaries)
    - Feature extraction
    """
    
    def __init__(self,
                 backbone: str = 'efficientnet_b4',
                 num_classes: int = 10,
                 task: str = "classification",
                 pretrained: bool = True,
                 dropout_rate: float = 0.2):
        """
        Initialize floor plan model
        
        Args:
            backbone: Backbone model name
            num_classes: Number of output classes
            task: Task type ('classification', 'segmentation')
            pretrained: Use pretrained weights
            dropout_rate: Dropout rate
        """
        super().__init__()
        
        self.backbone_name = backbone
        self.num_classes = num_classes
        self.task = task
        
        # Create backbone
        self.backbone = timm.create_model(
            backbone,
            pretrained=pretrained,
            num_classes=0,  # Remove classification head
            global_pool='',  # Remove global pooling
        )
        
        # Get feature dimensions
        with torch.no_grad():
            dummy_input = torch.randn(1, 3, 224, 224)
            features = self.backbone(dummy_input)
            if isinstance(features, (list, tuple)):
                features = features[-1]
            self.feature_dim = features.shape[1]
        
        # Task-specific heads
        if task == "classification":
            self.classifier = nn.Sequential(
                nn.AdaptiveAvgPool2d(1),
                nn.Flatten(),
                nn.Dropout(dropout_rate),
                nn.Linear(self.feature_dim, num_classes)
            )
        elif task == "segmentation":
            self.segmentation_head = nn.Sequential(
                nn.Conv2d(self.feature_dim, 256, 3, padding=1),
                nn.BatchNorm2d(256),
                nn.ReLU(inplace=True),
                nn.Conv2d(256, 128, 3, padding=1),
                nn.BatchNorm2d(128),
                nn.ReLU(inplace=True),
                nn.Conv2d(128, num_classes, 1),
                nn.Upsample(scale_factor=32, mode='bilinear', align_corners=False)
            )
    
    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # Extract features
        features = self.backbone(x)
        if isinstance(features, (list, tuple)):
            features = features[-1]
        
        # Task-specific forward pass
        if self.task == "classification":
            return self.classifier(features)
        elif self.task == "segmentation":
            return self.segmentation_head(features)
        else:
            return features


class FloorPlanTrainingWorkflow:
    """
    Complete training workflow for floor plan document processing models
    
    Features:
    - Multi-task training (classification, segmentation)
    - Advanced data augmentation
    - Mixed precision training
    - MLflow experiment tracking
    - Hyperparameter optimization
    - Cross-validation
    - Model deployment
    """
    
    def __init__(self,
                 data_dir: str,
                 annotations_file: str,
                 task: str = "classification",
                 experiment_name: str = "floor_plan_training"):
        """
        Initialize training workflow
        
        Args:
            data_dir: Directory containing training data
            annotations_file: Path to annotations file
            task: Training task type
            experiment_name: MLflow experiment name
        """
        self.data_dir = Path(data_dir)
        self.annotations_file = annotations_file
        self.task = task
        self.experiment_name = experiment_name
        
        # Initialize managers
        self.mlflow_manager = MLflowManager(experiment_name=experiment_name)
        self.distributed_manager = None
        self.optuna_manager = None
        
        # Training components
        self.model = None
        self.train_loader = None
        self.val_loader = None
        self.optimizer = None
        self.scheduler = None
        self.scaler = GradScaler()
        
        # Configuration
        self.config = MODEL_CONFIG.FloorPlanProcessingConfig()
        self.training_config = TRAINING_CONFIG
        
        logger.info(f"Initialized FloorPlanTrainingWorkflow for {task} task")
    
    def prepare_data(self, 
                     validation_split: float = 0.2,
                     augmentation_strength: float = 0.5) -> Tuple[DataLoader, DataLoader]:
        """
        Prepare training and validation data loaders
        
        Args:
            validation_split: Fraction of data for validation
            augmentation_strength: Strength of data augmentation
            
        Returns:
            Training and validation data loaders
        """
        logger.info("Preparing data loaders...")
        
        # Create transforms
        train_transform = self._create_train_transforms(augmentation_strength)
        val_transform = self._create_val_transforms()
        
        # Create full dataset
        full_dataset = FloorPlanDataset(
            data_dir=self.data_dir,
            annotations_file=self.annotations_file,
            task=self.task,
            transform=None,  # Will be set per split
            input_size=self.config.input_size
        )
        
        # Split dataset
        train_indices, val_indices = self._split_dataset(
            full_dataset, validation_split
        )
        
        # Create datasets with appropriate transforms
        train_dataset = torch.utils.data.Subset(full_dataset, train_indices)
        val_dataset = torch.utils.data.Subset(full_dataset, val_indices)
        
        # Set transforms
        train_dataset.dataset.transform = train_transform
        val_dataset.dataset.transform = val_transform
        
        # Create data loaders
        self.train_loader = DataLoader(
            train_dataset,
            batch_size=self.training_config.batch_size,
            shuffle=True,
            num_workers=DATA_CONFIG.num_workers,
            pin_memory=DATA_CONFIG.pin_memory,
            drop_last=True
        )
        
        self.val_loader = DataLoader(
            val_dataset,
            batch_size=self.training_config.batch_size,
            shuffle=False,
            num_workers=DATA_CONFIG.num_workers,
            pin_memory=DATA_CONFIG.pin_memory,
            drop_last=False
        )
        
        logger.info(f"Created data loaders: {len(train_dataset)} train, {len(val_dataset)} val")
        
        return self.train_loader, self.val_loader
    
    def _create_train_transforms(self, strength: float) -> A.Compose:
        """Create training data augmentation pipeline"""
        transforms_list = [
            A.Resize(*self.config.input_size),
            A.HorizontalFlip(p=0.5 * strength),
            A.VerticalFlip(p=0.3 * strength),
            A.RandomRotate90(p=0.5 * strength),
            A.ShiftScaleRotate(
                shift_limit=0.1 * strength,
                scale_limit=0.2 * strength,
                rotate_limit=15 * strength,
                p=0.7 * strength
            ),
            A.OneOf([
                A.OpticalDistortion(p=0.3),
                A.GridDistortion(p=0.3),
                A.ElasticTransform(p=0.3),
            ], p=0.3 * strength),
            A.OneOf([
                A.CLAHE(clip_limit=2),
                A.Sharpen(),
                A.Emboss(),
                A.RandomBrightnessContrast(brightness_limit=0.2, contrast_limit=0.2),
            ], p=0.5 * strength),
            A.HueSaturationValue(
                hue_shift_limit=20 * strength,
                sat_shift_limit=30 * strength,
                val_shift_limit=20 * strength,
                p=0.5 * strength
            ),
            A.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
            ToTensorV2()
        ]
        
        return A.Compose(transforms_list)
    
    def _create_val_transforms(self) -> A.Compose:
        """Create validation transforms"""
        return A.Compose([
            A.Resize(*self.config.input_size),
            A.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
            ToTensorV2()
        ])
    
    def _split_dataset(self, dataset: Dataset, val_split: float) -> Tuple[List[int], List[int]]:
        """Split dataset into train and validation"""
        dataset_size = len(dataset)
        indices = list(range(dataset_size))
        
        if self.task == "classification":
            # Stratified split for classification
            labels = [dataset.samples[i]['class_id'] for i in indices]
            from sklearn.model_selection import train_test_split
            
            train_indices, val_indices = train_test_split(
                indices,
                test_size=val_split,
                stratify=labels,
                random_state=self.training_config.seed
            )
        else:
            # Random split for other tasks
            split_idx = int((1 - val_split) * dataset_size)
            np.random.seed(self.training_config.seed)
            np.random.shuffle(indices)
            train_indices = indices[:split_idx]
            val_indices = indices[split_idx:]
        
        return train_indices, val_indices
    
    def create_model(self, **model_kwargs) -> nn.Module:
        """
        Create floor plan processing model
        
        Args:
            **model_kwargs: Additional model arguments
            
        Returns:
            Initialized model
        """
        # Get number of classes from dataset
        temp_dataset = FloorPlanDataset(
            data_dir=self.data_dir,
            annotations_file=self.annotations_file,
            task=self.task,
            input_size=self.config.input_size
        )
        num_classes = temp_dataset.num_classes
        
        # Create model
        self.model = FloorPlanModel(
            backbone=self.config.model_name,
            num_classes=num_classes,
            task=self.task,
            pretrained=self.config.pretrained,
            dropout_rate=self.config.dropout_rate,
            **model_kwargs
        )
        
        logger.info(f"Created {self.config.model_name} model with {num_classes} classes")
        
        return self.model
    
    def setup_training(self,
                      learning_rate: float = None,
                      optimizer_name: str = "adamw",
                      scheduler_name: str = "cosine") -> Tuple[optim.Optimizer, object]:
        """
        Setup optimizer and scheduler
        
        Args:
            learning_rate: Learning rate
            optimizer_name: Optimizer name
            scheduler_name: Scheduler name
            
        Returns:
            Optimizer and scheduler
        """
        if self.model is None:
            raise ValueError("Model must be created before setting up training")
        
        lr = learning_rate or self.training_config.learning_rate
        
        # Create optimizer
        if optimizer_name.lower() == "adamw":
            self.optimizer = optim.AdamW(
                self.model.parameters(),
                lr=lr,
                weight_decay=1e-4
            )
        elif optimizer_name.lower() == "adam":
            self.optimizer = optim.Adam(
                self.model.parameters(),
                lr=lr,
                weight_decay=1e-4
            )
        elif optimizer_name.lower() == "sgd":
            self.optimizer = optim.SGD(
                self.model.parameters(),
                lr=lr,
                momentum=0.9,
                weight_decay=1e-4
            )
        else:
            raise ValueError(f"Unknown optimizer: {optimizer_name}")
        
        # Create scheduler
        if scheduler_name.lower() == "cosine":
            self.scheduler = optim.lr_scheduler.CosineAnnealingLR(
                self.optimizer,
                T_max=self.training_config.num_epochs,
                eta_min=1e-6
            )
        elif scheduler_name.lower() == "step":
            self.scheduler = optim.lr_scheduler.StepLR(
                self.optimizer,
                step_size=self.training_config.num_epochs // 3,
                gamma=0.1
            )
        elif scheduler_name.lower() == "exponential":
            self.scheduler = optim.lr_scheduler.ExponentialLR(
                self.optimizer,
                gamma=0.95
            )
        else:
            self.scheduler = None
        
        logger.info(f"Setup {optimizer_name} optimizer with {scheduler_name} scheduler")
        
        return self.optimizer, self.scheduler
    
    def train_epoch(self, epoch: int) -> Dict[str, float]:
        """Train for one epoch"""
        self.model.train()
        epoch_loss = 0.0
        correct_predictions = 0
        total_predictions = 0
        
        for batch_idx, batch in enumerate(self.train_loader):
            # Move to device
            images = batch['image'].cuda()
            targets = batch['target'].cuda()
            
            # Forward pass with mixed precision
            with autocast():
                outputs = self.model(images)
                
                if self.task == "classification":
                    loss = F.cross_entropy(outputs, targets)
                    _, predicted = outputs.max(1)
                    correct_predictions += predicted.eq(targets).sum().item()
                    total_predictions += targets.size(0)
                elif self.task == "segmentation":
                    loss = F.cross_entropy(outputs, targets.long())
                else:
                    loss = F.mse_loss(outputs, targets)
            
            # Backward pass
            self.optimizer.zero_grad()
            self.scaler.scale(loss).backward()
            self.scaler.step(self.optimizer)
            self.scaler.update()
            
            epoch_loss += loss.item()
            
            # Log progress
            if batch_idx % self.training_config.log_every_n_steps == 0:
                logger.info(f'Epoch {epoch}, Batch {batch_idx}/{len(self.train_loader)}, Loss: {loss.item:.4f}')
        
        # Calculate metrics
        avg_loss = epoch_loss / len(self.train_loader)
        metrics = {'train_loss': avg_loss}
        
        if self.task == "classification":
            accuracy = correct_predictions / total_predictions
            metrics['train_accuracy'] = accuracy
        
        return metrics
    
    def validate_epoch(self, epoch: int) -> Dict[str, float]:
        """Validate for one epoch"""
        self.model.eval()
        epoch_loss = 0.0
        all_predictions = []
        all_targets = []
        
        with torch.no_grad():
            for batch in self.val_loader:
                images = batch['image'].cuda()
                targets = batch['target'].cuda()
                
                outputs = self.model(images)
                
                if self.task == "classification":
                    loss = F.cross_entropy(outputs, targets)
                    _, predicted = outputs.max(1)
                    all_predictions.extend(predicted.cpu().numpy())
                    all_targets.extend(targets.cpu().numpy())
                elif self.task == "segmentation":
                    loss = F.cross_entropy(outputs, targets.long())
                else:
                    loss = F.mse_loss(outputs, targets)
                
                epoch_loss += loss.item()
        
        # Calculate metrics
        avg_loss = epoch_loss / len(self.val_loader)
        metrics = {'val_loss': avg_loss}
        
        if self.task == "classification" and all_predictions:
            metrics.update({
                'val_accuracy': accuracy_score(all_targets, all_predictions),
                'val_f1': f1_score(all_targets, all_predictions, average='weighted'),
                'val_precision': precision_score(all_targets, all_predictions, average='weighted'),
                'val_recall': recall_score(all_targets, all_predictions, average='weighted')
            })
        
        return metrics
    
    def train(self, **training_kwargs) -> Dict[str, Any]:
        """
        Run complete training workflow
        
        Args:
            **training_kwargs: Additional training arguments
            
        Returns:
            Training results
        """
        with self.mlflow_manager.start_run(run_name=f"floor_plan_{self.task}_training"):
            # Log configuration
            config_dict = {
                'task': self.task,
                'model_name': self.config.model_name,
                'input_size': self.config.input_size,
                'batch_size': self.training_config.batch_size,
                'learning_rate': self.training_config.learning_rate,
                'num_epochs': self.training_config.num_epochs,
                **training_kwargs
            }
            self.mlflow_manager.log_params(config_dict)
            
            # Prepare data
            train_loader, val_loader = self.prepare_data()
            
            # Create model
            model = self.create_model()
            model = model.cuda()
            
            # Setup training
            optimizer, scheduler = self.setup_training(**training_kwargs)
            
            # Training loop
            best_val_loss = float('inf')
            patience_counter = 0
            training_history = []
            
            for epoch in range(self.training_config.num_epochs):
                # Train epoch
                train_metrics = self.train_epoch(epoch)
                
                # Validate epoch
                val_metrics = self.validate_epoch(epoch)
                
                # Combine metrics
                epoch_metrics = {**train_metrics, **val_metrics}
                epoch_metrics['epoch'] = epoch
                epoch_metrics['learning_rate'] = self.optimizer.param_groups[0]['lr']
                
                # Log to MLflow
                self.mlflow_manager.log_metrics(epoch_metrics, step=epoch)
                
                # Update scheduler
                if scheduler:
                    scheduler.step()
                
                # Early stopping
                if val_metrics['val_loss'] < best_val_loss:
                    best_val_loss = val_metrics['val_loss']
                    patience_counter = 0
                    
                    # Save best model
                    torch.save(model.state_dict(), 'best_model.pth')
                else:
                    patience_counter += 1
                
                if patience_counter >= self.training_config.early_stopping_patience:
                    logger.info(f"Early stopping at epoch {epoch}")
                    break
                
                training_history.append(epoch_metrics)
                
                # Log progress
                logger.info(f"Epoch {epoch}: Train Loss: {train_metrics['train_loss']:.4f}, "
                           f"Val Loss: {val_metrics['val_loss']:.4f}")
            
            # Load best model
            model.load_state_dict(torch.load('best_model.pth'))
            
            # Final evaluation
            final_metrics = self.evaluate_model(model, val_loader)
            
            # Log model
            self.mlflow_manager.log_model(model, "floor_plan_model")
            
            # Log artifacts
            self._save_training_artifacts(training_history, final_metrics)
            
            results = {
                'best_val_loss': best_val_loss,
                'final_metrics': final_metrics,
                'training_history': training_history,
                'model': model
            }
            
            return results
    
    def evaluate_model(self, model: nn.Module, dataloader: DataLoader) -> Dict[str, float]:
        """Evaluate model on given dataloader"""
        model.eval()
        all_predictions = []
        all_targets = []
        
        with torch.no_grad():
            for batch in dataloader:
                images = batch['image'].cuda()
                targets = batch['target'].cuda()
                
                outputs = model(images)
                
                if self.task == "classification":
                    _, predicted = outputs.max(1)
                    all_predictions.extend(predicted.cpu().numpy())
                    all_targets.extend(targets.cpu().numpy())
        
        if self.task == "classification" and all_predictions:
            metrics = {
                'accuracy': accuracy_score(all_targets, all_predictions),
                'f1_score': f1_score(all_targets, all_predictions, average='weighted'),
                'precision': precision_score(all_targets, all_predictions, average='weighted'),
                'recall': recall_score(all_targets, all_predictions, average='weighted')
            }
            
            # Confusion matrix
            cm = confusion_matrix(all_targets, all_predictions)
            self._plot_confusion_matrix(cm, f"confusion_matrix_{self.task}.png")
            
            return metrics
        
        return {}
    
    def _plot_confusion_matrix(self, cm: np.ndarray, filename: str):
        """Plot and save confusion matrix"""
        plt.figure(figsize=(10, 8))
        sns.heatmap(cm, annot=True, fmt='d', cmap='Blues')
        plt.title(f'Confusion Matrix - {self.task.title()}')
        plt.ylabel('True Label')
        plt.xlabel('Predicted Label')
        plt.tight_layout()
        plt.savefig(filename)
        plt.close()
    
    def _save_training_artifacts(self, training_history: List[Dict], final_metrics: Dict):
        """Save training artifacts"""
        # Save training history
        history_df = pd.DataFrame(training_history)
        history_df.to_csv('training_history.csv', index=False)
        
        # Save final metrics
        with open('final_metrics.json', 'w') as f:
            json.dump(final_metrics, f, indent=2)
        
        # Plot training curves
        self._plot_training_curves(history_df)
        
        # Log artifacts to MLflow
        self.mlflow_manager.log_artifacts('.', 'training_artifacts')
    
    def _plot_training_curves(self, history_df: pd.DataFrame):
        """Plot training curves"""
        fig, axes = plt.subplots(2, 2, figsize=(15, 10))
        
        # Loss curves
        axes[0, 0].plot(history_df['epoch'], history_df['train_loss'], label='Train Loss')
        axes[0, 0].plot(history_df['epoch'], history_df['val_loss'], label='Val Loss')
        axes[0, 0].set_title('Loss Curves')
        axes[0, 0].set_xlabel('Epoch')
        axes[0, 0].set_ylabel('Loss')
        axes[0, 0].legend()
        
        # Accuracy curves (if available)
        if 'train_accuracy' in history_df.columns:
            axes[0, 1].plot(history_df['epoch'], history_df['train_accuracy'], label='Train Accuracy')
            axes[0, 1].plot(history_df['epoch'], history_df['val_accuracy'], label='Val Accuracy')
            axes[0, 1].set_title('Accuracy Curves')
            axes[0, 1].set_xlabel('Epoch')
            axes[0, 1].set_ylabel('Accuracy')
            axes[0, 1].legend()
        
        # Learning rate
        axes[1, 0].plot(history_df['epoch'], history_df['learning_rate'])
        axes[1, 0].set_title('Learning Rate Schedule')
        axes[1, 0].set_xlabel('Epoch')
        axes[1, 0].set_ylabel('Learning Rate')
        
        # F1 score (if available)
        if 'val_f1' in history_df.columns:
            axes[1, 1].plot(history_df['epoch'], history_df['val_f1'])
            axes[1, 1].set_title('F1 Score')
            axes[1, 1].set_xlabel('Epoch')
            axes[1, 1].set_ylabel('F1 Score')
        
        plt.tight_layout()
        plt.savefig('training_curves.png', dpi=300, bbox_inches='tight')
        plt.close()
    
    def run_hyperparameter_optimization(self, n_trials: int = 50) -> Dict[str, Any]:
        """
        Run hyperparameter optimization using Optuna
        
        Args:
            n_trials: Number of optimization trials
            
        Returns:
            Optimization results
        """
        self.optuna_manager = OptunaManager(
            study_name=f"floor_plan_{self.task}_optimization"
        )
        
        def objective(trial: optuna.Trial) -> float:
            # Suggest hyperparameters
            params = {
                'learning_rate': trial.suggest_loguniform('learning_rate', 1e-6, 1e-2),
                'batch_size': trial.suggest_categorical('batch_size', [8, 16, 32, 64]),
                'dropout_rate': trial.suggest_uniform('dropout_rate', 0.0, 0.5),
                'optimizer_name': trial.suggest_categorical('optimizer_name', ['adam', 'adamw', 'sgd']),
                'scheduler_name': trial.suggest_categorical('scheduler_name', ['cosine', 'step', 'exponential'])
            }
            
            # Update training config
            self.training_config.batch_size = params['batch_size']
            self.training_config.learning_rate = params['learning_rate']
            
            # Train model with suggested parameters
            try:
                results = self.train(**params)
                return results['best_val_loss']
            except Exception as e:
                logger.error(f"Trial failed: {e}")
                raise optuna.TrialPruned()
        
        # Run optimization
        study = self.optuna_manager.optimize(objective, n_trials=n_trials)
        
        # Get best parameters
        best_params = self.optuna_manager.get_best_params()
        best_value = self.optuna_manager.get_best_value()
        
        logger.info(f"Best parameters: {best_params}")
        logger.info(f"Best value: {best_value}")
        
        return {
            'best_params': best_params,
            'best_value': best_value,
            'study': study
        }
    
    def cross_validate(self, k_folds: int = 5) -> Dict[str, Any]:
        """
        Perform k-fold cross validation
        
        Args:
            k_folds: Number of folds
            
        Returns:
            Cross validation results
        """
        logger.info(f"Starting {k_folds}-fold cross validation")
        
        # Load full dataset
        full_dataset = FloorPlanDataset(
            data_dir=self.data_dir,
            annotations_file=self.annotations_file,
            task=self.task,
            input_size=self.config.input_size
        )
        
        # Get labels for stratified splitting
        if self.task == "classification":
            labels = [full_dataset.samples[i]['class_id'] for i in range(len(full_dataset))]
            kfold = StratifiedKFold(n_splits=k_folds, shuffle=True, random_state=self.training_config.seed)
            splits = kfold.split(range(len(full_dataset)), labels)
        else:
            from sklearn.model_selection import KFold
            kfold = KFold(n_splits=k_folds, shuffle=True, random_state=self.training_config.seed)
            splits = kfold.split(range(len(full_dataset)))
        
        fold_results = []
        
        for fold, (train_indices, val_indices) in enumerate(splits):
            logger.info(f"Training fold {fold + 1}/{k_folds}")
            
            with self.mlflow_manager.start_run(
                run_name=f"floor_plan_cv_fold_{fold + 1}",
                nested=True
            ):
                # Create fold-specific data loaders
                train_dataset = torch.utils.data.Subset(full_dataset, train_indices)
                val_dataset = torch.utils.data.Subset(full_dataset, val_indices)
                
                train_dataset.dataset.transform = self._create_train_transforms(0.5)
                val_dataset.dataset.transform = self._create_val_transforms()
                
                fold_train_loader = DataLoader(
                    train_dataset,
                    batch_size=self.training_config.batch_size,
                    shuffle=True,
                    num_workers=DATA_CONFIG.num_workers
                )
                
                fold_val_loader = DataLoader(
                    val_dataset,
                    batch_size=self.training_config.batch_size,
                    shuffle=False,
                    num_workers=DATA_CONFIG.num_workers
                )
                
                # Train model for this fold
                self.train_loader = fold_train_loader
                self.val_loader = fold_val_loader
                
                fold_result = self.train()
                fold_result['fold'] = fold + 1
                fold_results.append(fold_result)
                
                # Log fold results
                self.mlflow_manager.log_metrics({
                    'fold': fold + 1,
                    'fold_val_loss': fold_result['best_val_loss'],
                    **fold_result['final_metrics']
                })
        
        # Calculate cross-validation statistics
        cv_metrics = self._calculate_cv_statistics(fold_results)
        
        # Log overall CV results
        with self.mlflow_manager.start_run(run_name="floor_plan_cv_summary"):
            self.mlflow_manager.log_metrics(cv_metrics)
        
        logger.info("Cross validation completed")
        logger.info(f"CV Results: {cv_metrics}")
        
        return {
            'fold_results': fold_results,
            'cv_metrics': cv_metrics
        }
    
    def _calculate_cv_statistics(self, fold_results: List[Dict]) -> Dict[str, float]:
        """Calculate cross-validation statistics"""
        metrics_names = list(fold_results[0]['final_metrics'].keys())
        cv_stats = {}
        
        for metric in metrics_names:
            values = [result['final_metrics'][metric] for result in fold_results]
            cv_stats[f'cv_{metric}_mean'] = np.mean(values)
            cv_stats[f'cv_{metric}_std'] = np.std(values)
            cv_stats[f'cv_{metric}_min'] = np.min(values)
            cv_stats[f'cv_{metric}_max'] = np.max(values)
        
        # Best validation loss statistics
        val_losses = [result['best_val_loss'] for result in fold_results]
        cv_stats['cv_val_loss_mean'] = np.mean(val_losses)
        cv_stats['cv_val_loss_std'] = np.std(val_losses)
        
        return cv_stats