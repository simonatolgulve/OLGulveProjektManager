"""
Transfer Learning Pipeline for Domain Adaptation
Implements fine-tuning capabilities for Danish flooring context
"""

import os
import json
import logging
import pickle
from typing import Dict, List, Tuple, Optional, Any
from datetime import datetime
from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
from torchvision import transforms, models
from sklearn.model_selection import train_test_split
import mlflow
import mlflow.pytorch
from tqdm import tqdm
import hashlib

logger = logging.getLogger(__name__)


class FlooringDataset(Dataset):
    """Custom dataset for Danish flooring images"""
    
    def __init__(self, image_paths: List[str], labels: List[Dict], 
                 transform=None, augment=False):
        self.image_paths = image_paths
        self.labels = labels
        self.transform = transform
        self.augment = augment
        
        # Danish flooring-specific augmentations
        self.augmentation_pipeline = transforms.Compose([
            transforms.RandomRotation(degrees=5),  # Small rotations for floor plans
            transforms.RandomPerspective(distortion_scale=0.1, p=0.3),
            transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.1),
            transforms.RandomAffine(degrees=0, translate=(0.05, 0.05)),
            transforms.RandomHorizontalFlip(p=0.5),
        ]) if augment else None
    
    def __len__(self):
        return len(self.image_paths)
    
    def __getitem__(self, idx):
        from PIL import Image
        
        image = Image.open(self.image_paths[idx]).convert('RGB')
        label = self.labels[idx]
        
        if self.augment and self.augmentation_pipeline:
            image = self.augmentation_pipeline(image)
        
        if self.transform:
            image = self.transform(image)
        
        return image, label


class TransferLearningPipeline:
    """Main pipeline for transfer learning and fine-tuning"""
    
    def __init__(self, base_model: str = 'resnet50', 
                 num_classes: int = 10,
                 device: str = None):
        self.base_model_name = base_model
        self.num_classes = num_classes
        self.device = device or ('cuda' if torch.cuda.is_available() else 'cpu')
        
        # Initialize model
        self.model = self._initialize_model()
        self.model.to(self.device)
        
        # Training components
        self.optimizer = None
        self.criterion = nn.CrossEntropyLoss()
        self.scheduler = None
        
        # Checkpointing
        self.checkpoint_dir = Path('/app/models/checkpoints')
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        
        # MLflow tracking
        self.experiment_name = 'flooring_fine_tuning'
        self._setup_mlflow()
        
        # Performance tracking
        self.training_history = {
            'train_loss': [],
            'val_loss': [],
            'train_acc': [],
            'val_acc': [],
            'learning_rates': []
        }
    
    def _initialize_model(self) -> nn.Module:
        """Initialize pre-trained model with custom head"""
        if self.base_model_name == 'resnet50':
            model = models.resnet50(pretrained=True)
            num_features = model.fc.in_features
            # Replace final layer for Danish flooring classification
            model.fc = nn.Sequential(
                nn.Dropout(0.5),
                nn.Linear(num_features, 512),
                nn.ReLU(),
                nn.BatchNorm1d(512),
                nn.Dropout(0.3),
                nn.Linear(512, self.num_classes)
            )
        elif self.base_model_name == 'efficientnet':
            model = models.efficientnet_b0(pretrained=True)
            num_features = model.classifier[1].in_features
            model.classifier = nn.Sequential(
                nn.Dropout(0.5),
                nn.Linear(num_features, 512),
                nn.ReLU(),
                nn.BatchNorm1d(512),
                nn.Dropout(0.3),
                nn.Linear(512, self.num_classes)
            )
        else:
            raise ValueError(f"Unsupported model: {self.base_model_name}")
        
        return model
    
    def _setup_mlflow(self):
        """Configure MLflow for experiment tracking"""
        mlflow.set_tracking_uri(os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000'))
        mlflow.set_experiment(self.experiment_name)
    
    def freeze_layers(self, freeze_ratio: float = 0.7):
        """Freeze a portion of layers for transfer learning"""
        layers = list(self.model.children())
        freeze_count = int(len(layers) * freeze_ratio)
        
        for layer in layers[:freeze_count]:
            for param in layer.parameters():
                param.requires_grad = False
        
        logger.info(f"Frozen {freeze_count}/{len(layers)} layers")
    
    def unfreeze_all_layers(self):
        """Unfreeze all layers for full fine-tuning"""
        for param in self.model.parameters():
            param.requires_grad = True
        logger.info("All layers unfrozen for fine-tuning")
    
    def progressive_unfreezing(self, layer_groups: List[List[str]], 
                              epochs_per_group: int = 5):
        """Progressively unfreeze layers during training"""
        for group_idx, layer_names in enumerate(layer_groups):
            logger.info(f"Unfreezing group {group_idx}: {layer_names}")
            
            for name, module in self.model.named_modules():
                if any(ln in name for ln in layer_names):
                    for param in module.parameters():
                        param.requires_grad = True
            
            # Train for specified epochs
            yield epochs_per_group
    
    def create_data_loaders(self, data_dir: str, batch_size: int = 32,
                           val_split: float = 0.2) -> Tuple[DataLoader, DataLoader]:
        """Create training and validation data loaders"""
        # Data transformations
        train_transform = transforms.Compose([
            transforms.Resize((224, 224)),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406],
                               std=[0.229, 0.224, 0.225])
        ])
        
        val_transform = transforms.Compose([
            transforms.Resize((224, 224)),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406],
                               std=[0.229, 0.224, 0.225])
        ])
        
        # Load data paths and labels
        image_paths, labels = self._load_data_manifest(data_dir)
        
        # Split data
        train_paths, val_paths, train_labels, val_labels = train_test_split(
            image_paths, labels, test_size=val_split, stratify=labels, random_state=42
        )
        
        # Create datasets
        train_dataset = FlooringDataset(
            train_paths, train_labels, transform=train_transform, augment=True
        )
        val_dataset = FlooringDataset(
            val_paths, val_labels, transform=val_transform, augment=False
        )
        
        # Create loaders
        train_loader = DataLoader(
            train_dataset, batch_size=batch_size, shuffle=True,
            num_workers=4, pin_memory=True if self.device == 'cuda' else False
        )
        val_loader = DataLoader(
            val_dataset, batch_size=batch_size, shuffle=False,
            num_workers=4, pin_memory=True if self.device == 'cuda' else False
        )
        
        return train_loader, val_loader
    
    def _load_data_manifest(self, data_dir: str) -> Tuple[List[str], List[int]]:
        """Load data manifest for Danish flooring dataset"""
        manifest_path = Path(data_dir) / 'manifest.json'
        
        if manifest_path.exists():
            with open(manifest_path, 'r') as f:
                manifest = json.load(f)
            
            image_paths = manifest['image_paths']
            labels = manifest['labels']
        else:
            # Auto-discover images
            image_paths = []
            labels = []
            
            for class_idx, class_dir in enumerate(Path(data_dir).iterdir()):
                if class_dir.is_dir():
                    for img_path in class_dir.glob('*.jpg'):
                        image_paths.append(str(img_path))
                        labels.append(class_idx)
        
        return image_paths, labels
    
    def train_epoch(self, train_loader: DataLoader, epoch: int) -> Tuple[float, float]:
        """Train for one epoch"""
        self.model.train()
        running_loss = 0.0
        correct = 0
        total = 0
        
        with tqdm(train_loader, desc=f"Training Epoch {epoch}") as pbar:
            for batch_idx, (inputs, labels) in enumerate(pbar):
                inputs, labels = inputs.to(self.device), labels.to(self.device)
                
                self.optimizer.zero_grad()
                outputs = self.model(inputs)
                loss = self.criterion(outputs, labels)
                loss.backward()
                
                # Gradient clipping
                torch.nn.utils.clip_grad_norm_(self.model.parameters(), max_norm=1.0)
                
                self.optimizer.step()
                
                running_loss += loss.item()
                _, predicted = torch.max(outputs.data, 1)
                total += labels.size(0)
                correct += (predicted == labels).sum().item()
                
                # Update progress bar
                pbar.set_postfix({
                    'loss': running_loss / (batch_idx + 1),
                    'acc': 100 * correct / total
                })
        
        epoch_loss = running_loss / len(train_loader)
        epoch_acc = 100 * correct / total
        
        return epoch_loss, epoch_acc
    
    def validate(self, val_loader: DataLoader) -> Tuple[float, float, Dict]:
        """Validate the model"""
        self.model.eval()
        running_loss = 0.0
        correct = 0
        total = 0
        
        # Per-class accuracy
        class_correct = {}
        class_total = {}
        
        with torch.no_grad():
            for inputs, labels in tqdm(val_loader, desc="Validation"):
                inputs, labels = inputs.to(self.device), labels.to(self.device)
                
                outputs = self.model(inputs)
                loss = self.criterion(outputs, labels)
                
                running_loss += loss.item()
                _, predicted = torch.max(outputs.data, 1)
                total += labels.size(0)
                correct += (predicted == labels).sum().item()
                
                # Track per-class performance
                for label, pred in zip(labels, predicted):
                    label_item = label.item()
                    if label_item not in class_correct:
                        class_correct[label_item] = 0
                        class_total[label_item] = 0
                    
                    class_total[label_item] += 1
                    if label_item == pred.item():
                        class_correct[label_item] += 1
        
        val_loss = running_loss / len(val_loader)
        val_acc = 100 * correct / total
        
        # Calculate per-class metrics
        per_class_acc = {
            cls: (class_correct[cls] / class_total[cls]) * 100
            for cls in class_correct
        }
        
        return val_loss, val_acc, per_class_acc
    
    def fine_tune(self, train_loader: DataLoader, val_loader: DataLoader,
                  num_epochs: int = 30, learning_rate: float = 0.001,
                  use_progressive_unfreezing: bool = True):
        """Main fine-tuning loop with advanced strategies"""
        
        # Setup optimizer
        self.optimizer = optim.AdamW(
            filter(lambda p: p.requires_grad, self.model.parameters()),
            lr=learning_rate,
            weight_decay=0.01
        )
        
        # Learning rate scheduler
        self.scheduler = optim.lr_scheduler.OneCycleLR(
            self.optimizer,
            max_lr=learning_rate,
            epochs=num_epochs,
            steps_per_epoch=len(train_loader)
        )
        
        # Start MLflow run
        with mlflow.start_run(run_name=f"fine_tune_{datetime.now().strftime('%Y%m%d_%H%M%S')}"):
            # Log hyperparameters
            mlflow.log_params({
                'base_model': self.base_model_name,
                'num_classes': self.num_classes,
                'num_epochs': num_epochs,
                'batch_size': train_loader.batch_size,
                'learning_rate': learning_rate,
                'progressive_unfreezing': use_progressive_unfreezing,
                'device': self.device
            })
            
            best_val_acc = 0
            patience = 5
            patience_counter = 0
            
            for epoch in range(num_epochs):
                # Progressive unfreezing strategy
                if use_progressive_unfreezing and epoch % 10 == 0 and epoch > 0:
                    self.unfreeze_all_layers()
                    # Update optimizer with new parameters
                    self.optimizer = optim.AdamW(
                        self.model.parameters(),
                        lr=learning_rate * 0.1,  # Reduce LR when unfreezing
                        weight_decay=0.01
                    )
                
                # Training
                train_loss, train_acc = self.train_epoch(train_loader, epoch)
                
                # Validation
                val_loss, val_acc, per_class_acc = self.validate(val_loader)
                
                # Learning rate scheduling
                if self.scheduler:
                    self.scheduler.step()
                
                # Log metrics
                mlflow.log_metrics({
                    'train_loss': train_loss,
                    'train_acc': train_acc,
                    'val_loss': val_loss,
                    'val_acc': val_acc,
                    'learning_rate': self.optimizer.param_groups[0]['lr']
                }, step=epoch)
                
                # Log per-class accuracy
                for cls, acc in per_class_acc.items():
                    mlflow.log_metric(f'class_{cls}_acc', acc, step=epoch)
                
                # Save training history
                self.training_history['train_loss'].append(train_loss)
                self.training_history['val_loss'].append(val_loss)
                self.training_history['train_acc'].append(train_acc)
                self.training_history['val_acc'].append(val_acc)
                self.training_history['learning_rates'].append(
                    self.optimizer.param_groups[0]['lr']
                )
                
                # Checkpointing
                if val_acc > best_val_acc:
                    best_val_acc = val_acc
                    patience_counter = 0
                    self.save_checkpoint(epoch, val_acc)
                    mlflow.pytorch.log_model(self.model, "best_model")
                else:
                    patience_counter += 1
                
                # Early stopping
                if patience_counter >= patience:
                    logger.info(f"Early stopping at epoch {epoch}")
                    break
                
                logger.info(
                    f"Epoch {epoch}: Train Loss={train_loss:.4f}, "
                    f"Train Acc={train_acc:.2f}%, Val Loss={val_loss:.4f}, "
                    f"Val Acc={val_acc:.2f}%"
                )
            
            # Log final model
            mlflow.pytorch.log_model(self.model, "final_model")
            
            # Save training history
            with open('training_history.pkl', 'wb') as f:
                pickle.dump(self.training_history, f)
            mlflow.log_artifact('training_history.pkl')
        
        return best_val_acc
    
    def save_checkpoint(self, epoch: int, val_acc: float):
        """Save model checkpoint with recovery capability"""
        checkpoint = {
            'epoch': epoch,
            'model_state_dict': self.model.state_dict(),
            'optimizer_state_dict': self.optimizer.state_dict(),
            'scheduler_state_dict': self.scheduler.state_dict() if self.scheduler else None,
            'val_acc': val_acc,
            'training_history': self.training_history,
            'model_config': {
                'base_model': self.base_model_name,
                'num_classes': self.num_classes
            }
        }
        
        checkpoint_path = self.checkpoint_dir / f'checkpoint_epoch_{epoch}_acc_{val_acc:.2f}.pth'
        torch.save(checkpoint, checkpoint_path)
        
        # Also save as best model
        best_path = self.checkpoint_dir / 'best_model.pth'
        torch.save(checkpoint, best_path)
        
        logger.info(f"Checkpoint saved: {checkpoint_path}")
    
    def load_checkpoint(self, checkpoint_path: str):
        """Load model from checkpoint for recovery"""
        checkpoint = torch.load(checkpoint_path, map_location=self.device)
        
        self.model.load_state_dict(checkpoint['model_state_dict'])
        
        if self.optimizer and 'optimizer_state_dict' in checkpoint:
            self.optimizer.load_state_dict(checkpoint['optimizer_state_dict'])
        
        if self.scheduler and checkpoint.get('scheduler_state_dict'):
            self.scheduler.load_state_dict(checkpoint['scheduler_state_dict'])
        
        self.training_history = checkpoint.get('training_history', self.training_history)
        
        logger.info(f"Loaded checkpoint from epoch {checkpoint['epoch']} "
                   f"with val_acc={checkpoint['val_acc']:.2f}%")
        
        return checkpoint['epoch']
    
    def export_for_deployment(self, output_path: str):
        """Export model for production deployment"""
        self.model.eval()
        
        # Create traced model for optimized inference
        example_input = torch.randn(1, 3, 224, 224).to(self.device)
        traced_model = torch.jit.trace(self.model, example_input)
        
        # Save traced model
        traced_model.save(output_path)
        
        # Save metadata
        metadata = {
            'base_model': self.base_model_name,
            'num_classes': self.num_classes,
            'input_size': [224, 224],
            'mean': [0.485, 0.456, 0.406],
            'std': [0.229, 0.224, 0.225],
            'training_history': self.training_history,
            'export_date': datetime.now().isoformat()
        }
        
        metadata_path = output_path.replace('.pt', '_metadata.json')
        with open(metadata_path, 'w') as f:
            json.dump(metadata, f, indent=2)
        
        logger.info(f"Model exported to {output_path}")


class DataAugmentationStrategy:
    """Advanced data augmentation for Danish flooring context"""
    
    @staticmethod
    def get_flooring_augmentations():
        """Get augmentations specific to flooring images"""
        return transforms.Compose([
            # Geometric transformations
            transforms.RandomRotation(degrees=5),
            transforms.RandomPerspective(distortion_scale=0.1, p=0.3),
            transforms.RandomAffine(
                degrees=0,
                translate=(0.05, 0.05),
                scale=(0.95, 1.05)
            ),
            
            # Color transformations (simulate different lighting)
            transforms.ColorJitter(
                brightness=0.2,
                contrast=0.2,
                saturation=0.1,
                hue=0.05
            ),
            
            # Simulate camera artifacts
            transforms.RandomApply([
                transforms.GaussianBlur(kernel_size=3)
            ], p=0.2),
            
            # Random erasing (simulate obstructions)
            transforms.RandomErasing(p=0.1, scale=(0.02, 0.1)),
            
            # Horizontal flip (floor plans can be mirrored)
            transforms.RandomHorizontalFlip(p=0.5)
        ])
    
    @staticmethod
    def mixup(data: torch.Tensor, targets: torch.Tensor, 
              alpha: float = 0.2) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, float]:
        """Mixup augmentation for better generalization"""
        batch_size = data.size(0)
        
        if alpha > 0:
            lam = np.random.beta(alpha, alpha)
        else:
            lam = 1
        
        index = torch.randperm(batch_size)
        mixed_data = lam * data + (1 - lam) * data[index]
        
        return mixed_data, targets, targets[index], lam
    
    @staticmethod
    def cutmix(data: torch.Tensor, targets: torch.Tensor,
              alpha: float = 1.0) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, float]:
        """CutMix augmentation for improved robustness"""
        batch_size = data.size(0)
        
        if alpha > 0:
            lam = np.random.beta(alpha, alpha)
        else:
            lam = 1
        
        index = torch.randperm(batch_size)
        
        # Generate random box
        W = data.size(2)
        H = data.size(3)
        cut_rat = np.sqrt(1. - lam)
        cut_w = np.int32(W * cut_rat)
        cut_h = np.int32(H * cut_rat)
        
        cx = np.random.randint(W)
        cy = np.random.randint(H)
        
        bbx1 = np.clip(cx - cut_w // 2, 0, W)
        bby1 = np.clip(cy - cut_h // 2, 0, H)
        bbx2 = np.clip(cx + cut_w // 2, 0, W)
        bby2 = np.clip(cy + cut_h // 2, 0, H)
        
        # Apply CutMix
        data[:, :, bbx1:bbx2, bby1:bby2] = data[index, :, bbx1:bbx2, bby1:bby2]
        
        # Adjust lambda based on actual box size
        lam = 1 - ((bbx2 - bbx1) * (bby2 - bby1) / (W * H))
        
        return data, targets, targets[index], lam


class ModelValidation:
    """Validation strategies for generalization testing"""
    
    @staticmethod
    def cross_validate(model: nn.Module, data_loader: DataLoader, 
                       k_folds: int = 5) -> Dict[str, float]:
        """K-fold cross-validation for robust evaluation"""
        from sklearn.model_selection import KFold
        
        results = {
            'accuracies': [],
            'losses': [],
            'f1_scores': []
        }
        
        # Implementation would split data and train/validate k times
        # This is a placeholder for the structure
        
        return {
            'mean_accuracy': np.mean(results['accuracies']),
            'std_accuracy': np.std(results['accuracies']),
            'mean_loss': np.mean(results['losses']),
            'mean_f1': np.mean(results['f1_scores'])
        }
    
    @staticmethod
    def test_on_distribution_shift(model: nn.Module, 
                                   test_loader: DataLoader) -> Dict[str, float]:
        """Test model robustness to distribution shifts"""
        model.eval()
        
        # Test with various corruptions
        corruptions = [
            'gaussian_noise',
            'motion_blur',
            'brightness',
            'contrast'
        ]
        
        results = {}
        
        for corruption in corruptions:
            # Apply corruption to test data
            # Evaluate model performance
            # Store results
            pass
        
        return results


def main():
    """Example usage of the transfer learning pipeline"""
    
    # Initialize pipeline
    pipeline = TransferLearningPipeline(
        base_model='resnet50',
        num_classes=10,  # For Danish flooring categories
        device='cuda' if torch.cuda.is_available() else 'cpu'
    )
    
    # Freeze initial layers
    pipeline.freeze_layers(freeze_ratio=0.7)
    
    # Create data loaders
    train_loader, val_loader = pipeline.create_data_loaders(
        data_dir='/app/data/flooring_dataset',
        batch_size=32,
        val_split=0.2
    )
    
    # Fine-tune the model
    best_accuracy = pipeline.fine_tune(
        train_loader=train_loader,
        val_loader=val_loader,
        num_epochs=30,
        learning_rate=0.001,
        use_progressive_unfreezing=True
    )
    
    print(f"Best validation accuracy: {best_accuracy:.2f}%")
    
    # Export for deployment
    pipeline.export_for_deployment('/app/models/fine_tuned_flooring_model.pt')


if __name__ == "__main__":
    main()