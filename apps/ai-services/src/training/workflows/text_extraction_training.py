"""
Text Extraction Training Workflow

OCR and text extraction model training pipeline with support for
CRAFT text detection, TrOCR text recognition, and Danish language models.
"""

import os
import logging
from typing import Dict, Any, Optional, List, Tuple, Union
from pathlib import Path
import json
import pickle

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, Dataset
from torch.cuda.amp import GradScaler, autocast
import torch.nn.functional as F

import cv2
import numpy as np
import pandas as pd
from PIL import Image, ImageDraw, ImageFont
from sklearn.metrics import accuracy_score, precision_score, recall_score
from sklearn.model_selection import train_test_split
import Levenshtein

import transformers
from transformers import (
    TrOCRProcessor, VisionEncoderDecoderModel, 
    AutoTokenizer, AutoModel,
    TrainingArguments, Trainer
)
from datasets import Dataset as HFDataset

import albumentations as A
from albumentations.pytorch import ToTensorV2

import mlflow
import optuna

from ..config import MODEL_CONFIG, TRAINING_CONFIG, DATA_CONFIG
from ..mlflow_manager import MLflowManager
from ..hyperparameter_tuning import OptunaManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class TextDetectionDataset(Dataset):
    """
    Dataset for text detection training (CRAFT-style)
    
    Handles character-level and word-level annotations for text detection.
    """
    
    def __init__(self,
                 data_dir: Path,
                 annotations_file: str,
                 transform: Optional[A.Compose] = None,
                 input_size: Tuple[int, int] = (768, 768)):
        """
        Initialize text detection dataset
        
        Args:
            data_dir: Directory containing images
            annotations_file: Path to annotations JSON file
            transform: Albumentations transform pipeline
            input_size: Input image size
        """
        self.data_dir = Path(data_dir)
        self.transform = transform
        self.input_size = input_size
        
        # Load annotations
        with open(annotations_file, 'r') as f:
            self.annotations = json.load(f)
        
        self.samples = self._prepare_samples()
        
        logger.info(f"Loaded {len(self.samples)} text detection samples")
    
    def _prepare_samples(self) -> List[Dict]:
        """Prepare dataset samples"""
        samples = []
        
        for item in self.annotations:
            image_path = self.data_dir / item['image_path']
            
            if not image_path.exists():
                logger.warning(f"Image not found: {image_path}")
                continue
            
            sample = {
                'image_path': image_path,
                'text_regions': item.get('text_regions', []),
                'words': item.get('words', []),
                'chars': item.get('chars', [])
            }
            
            samples.append(sample)
        
        return samples
    
    def _create_region_map(self, image_shape: Tuple[int, int], regions: List[Dict]) -> np.ndarray:
        """Create region score map for CRAFT training"""
        h, w = image_shape[:2]
        region_map = np.zeros((h, w), dtype=np.float32)
        
        for region in regions:
            # Get region polygon
            polygon = region.get('polygon', [])
            if len(polygon) < 3:
                continue
            
            # Create mask from polygon
            mask = np.zeros((h, w), dtype=np.uint8)
            pts = np.array(polygon, dtype=np.int32)
            cv2.fillPoly(mask, [pts], 1)
            
            # Apply Gaussian blur for smooth regions
            mask = cv2.GaussianBlur(mask.astype(np.float32), (5, 5), 0)
            region_map = np.maximum(region_map, mask)
        
        return region_map
    
    def _create_affinity_map(self, image_shape: Tuple[int, int], words: List[Dict]) -> np.ndarray:
        """Create character affinity map for CRAFT training"""
        h, w = image_shape[:2]
        affinity_map = np.zeros((h, w), dtype=np.float32)
        
        for word in words:
            chars = word.get('characters', [])
            
            # Create affinity between adjacent characters
            for i in range(len(chars) - 1):
                char1 = chars[i]
                char2 = chars[i + 1]
                
                # Get center points
                center1 = np.array(char1.get('center', [0, 0]))
                center2 = np.array(char2.get('center', [0, 0]))
                
                # Draw line between centers
                cv2.line(affinity_map, tuple(center1.astype(int)), 
                        tuple(center2.astype(int)), 1.0, thickness=3)
        
        # Apply Gaussian blur
        affinity_map = cv2.GaussianBlur(affinity_map, (5, 5), 0)
        
        return affinity_map
    
    def __len__(self) -> int:
        return len(self.samples)
    
    def __getitem__(self, idx: int) -> Dict[str, Any]:
        sample = self.samples[idx]
        
        # Load image
        image = cv2.imread(str(sample['image_path']))
        if image is None:
            raise ValueError(f"Could not load image: {sample['image_path']}")
        
        image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        
        # Create target maps
        region_map = self._create_region_map(image.shape, sample['text_regions'])
        affinity_map = self._create_affinity_map(image.shape, sample['words'])
        
        # Apply transforms
        if self.transform:
            transformed = self.transform(
                image=image,
                masks=[region_map, affinity_map]
            )
            image = transformed['image']
            region_map, affinity_map = transformed['masks']
        else:
            # Default preprocessing
            image = cv2.resize(image, self.input_size)
            region_map = cv2.resize(region_map, self.input_size)
            affinity_map = cv2.resize(affinity_map, self.input_size)
            
            image = torch.from_numpy(image).permute(2, 0, 1).float() / 255.0
            region_map = torch.from_numpy(region_map).float()
            affinity_map = torch.from_numpy(affinity_map).float()
        
        return {
            'image': image,
            'region_map': region_map,
            'affinity_map': affinity_map,
            'image_path': str(sample['image_path'])
        }


class TextRecognitionDataset(Dataset):
    """
    Dataset for text recognition training (TrOCR-style)
    
    Handles cropped text images with corresponding text labels.
    """
    
    def __init__(self,
                 data_dir: Path,
                 annotations_file: str,
                 processor: transformers.TrOCRProcessor,
                 max_length: int = 128):
        """
        Initialize text recognition dataset
        
        Args:
            data_dir: Directory containing text images
            annotations_file: Path to annotations JSON file
            processor: TrOCR processor
            max_length: Maximum text length
        """
        self.data_dir = Path(data_dir)
        self.processor = processor
        self.max_length = max_length
        
        # Load annotations
        with open(annotations_file, 'r') as f:
            self.annotations = json.load(f)
        
        self.samples = self._prepare_samples()
        
        logger.info(f"Loaded {len(self.samples)} text recognition samples")
    
    def _prepare_samples(self) -> List[Dict]:
        """Prepare dataset samples"""
        samples = []
        
        for item in self.annotations:
            image_path = self.data_dir / item['image_path']
            
            if not image_path.exists():
                logger.warning(f"Image not found: {image_path}")
                continue
            
            sample = {
                'image_path': image_path,
                'text': item.get('text', ''),
                'language': item.get('language', 'da'),  # Danish by default
                'confidence': item.get('confidence', 1.0)
            }
            
            samples.append(sample)
        
        return samples
    
    def __len__(self) -> int:
        return len(self.samples)
    
    def __getitem__(self, idx: int) -> Dict[str, Any]:
        sample = self.samples[idx]
        
        # Load image
        image = Image.open(sample['image_path']).convert('RGB')
        text = sample['text']
        
        # Process with TrOCR processor
        encoding = self.processor(
            images=image,
            text=text,
            padding='max_length',
            max_length=self.max_length,
            truncation=True,
            return_tensors='pt'
        )
        
        return {
            'pixel_values': encoding['pixel_values'].squeeze(),
            'labels': encoding['labels'].squeeze(),
            'text': text,
            'image_path': str(sample['image_path'])
        }


class CRAFTModel(nn.Module):
    """
    CRAFT (Character Region Awareness for Text detection) model
    
    Implementation based on the original CRAFT paper with VGG backbone.
    """
    
    def __init__(self, pretrained: bool = True, freeze_bn: bool = False):
        """
        Initialize CRAFT model
        
        Args:
            pretrained: Use pretrained VGG backbone
            freeze_bn: Freeze batch normalization layers
        """
        super().__init__()
        
        # VGG16 backbone
        import torchvision.models as models
        vgg = models.vgg16(pretrained=pretrained)
        self.basenet = nn.ModuleList(list(vgg.features.children()))
        
        # Feature extraction layers
        self.conv6 = nn.Conv2d(512, 256, 3, padding=1)
        self.conv7 = nn.Conv2d(256, 128, 3, padding=1)
        
        # Upsampling layers
        self.up1 = nn.ConvTranspose2d(128, 64, 2, stride=2)
        self.up2 = nn.ConvTranspose2d(64, 32, 2, stride=2)
        self.up3 = nn.ConvTranspose2d(32, 16, 2, stride=2)
        self.up4 = nn.ConvTranspose2d(16, 8, 2, stride=2)
        
        # Output layers
        self.region_conv = nn.Conv2d(8, 1, 1)
        self.affinity_conv = nn.Conv2d(8, 1, 1)
        
        # Initialize weights
        self._initialize_weights()
        
        if freeze_bn:
            self._freeze_bn()
    
    def _initialize_weights(self):
        """Initialize model weights"""
        for m in self.modules():
            if isinstance(m, nn.Conv2d):
                nn.init.xavier_uniform_(m.weight)
                if m.bias is not None:
                    nn.init.constant_(m.bias, 0)
            elif isinstance(m, nn.ConvTranspose2d):
                nn.init.xavier_uniform_(m.weight)
                if m.bias is not None:
                    nn.init.constant_(m.bias, 0)
    
    def _freeze_bn(self):
        """Freeze batch normalization layers"""
        for m in self.modules():
            if isinstance(m, nn.BatchNorm2d):
                m.eval()
                for param in m.parameters():
                    param.requires_grad = False
    
    def forward(self, x: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor]:
        """Forward pass"""
        # VGG backbone
        features = []
        for i, layer in enumerate(self.basenet):
            x = layer(x)
            if i in [3, 8, 15, 22, 29]:  # Pool layers
                features.append(x)
        
        # Feature pyramid
        x = F.relu(self.conv6(x))
        x = F.relu(self.conv7(x))
        
        # Upsampling with skip connections
        x = self.up1(x)
        if len(features) >= 5:
            x = x + F.interpolate(features[-2], size=x.shape[-2:], mode='bilinear')
        
        x = self.up2(x)
        if len(features) >= 4:
            x = x + F.interpolate(features[-3], size=x.shape[-2:], mode='bilinear')
        
        x = self.up3(x)
        if len(features) >= 3:
            x = x + F.interpolate(features[-4], size=x.shape[-2:], mode='bilinear')
        
        x = self.up4(x)
        
        # Output heads
        region_map = torch.sigmoid(self.region_conv(x))
        affinity_map = torch.sigmoid(self.affinity_conv(x))
        
        return region_map, affinity_map


class TextExtractionTrainingWorkflow:
    """
    Complete text extraction training workflow
    
    Features:
    - Text detection (CRAFT) training
    - Text recognition (TrOCR) fine-tuning
    - Danish language support
    - End-to-end evaluation
    - MLflow integration
    """
    
    def __init__(self,
                 data_dir: str,
                 task: str = "detection",  # "detection", "recognition", "end_to_end"
                 experiment_name: str = "text_extraction_training"):
        """
        Initialize text extraction training workflow
        
        Args:
            data_dir: Directory containing training data
            task: Training task type
            experiment_name: MLflow experiment name
        """
        self.data_dir = Path(data_dir)
        self.task = task
        self.experiment_name = experiment_name
        
        # Initialize managers
        self.mlflow_manager = MLflowManager(experiment_name=experiment_name)
        self.optuna_manager = None
        
        # Configuration
        self.config = MODEL_CONFIG.TextExtractionConfig()
        
        # Models and components
        self.detection_model = None
        self.recognition_model = None
        self.processor = None
        
        logger.info(f"Initialized TextExtractionTrainingWorkflow for {task} task")
    
    def prepare_detection_data(self, 
                             annotations_file: str,
                             validation_split: float = 0.2) -> Tuple[DataLoader, DataLoader]:
        """
        Prepare data loaders for text detection training
        
        Args:
            annotations_file: Path to detection annotations
            validation_split: Validation split ratio
            
        Returns:
            Training and validation data loaders
        """
        # Create transforms
        train_transform = A.Compose([
            A.Resize(*self.config.input_size),
            A.HorizontalFlip(p=0.5),
            A.Rotate(limit=10, p=0.3),
            A.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2, hue=0.1, p=0.5),
            A.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
            ToTensorV2()
        ], additional_targets={'masks': 'mask'})
        
        val_transform = A.Compose([
            A.Resize(*self.config.input_size),
            A.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
            ToTensorV2()
        ], additional_targets={'masks': 'mask'})
        
        # Create full dataset
        full_dataset = TextDetectionDataset(
            data_dir=self.data_dir,
            annotations_file=annotations_file,
            transform=None,
            input_size=self.config.input_size
        )
        
        # Split dataset
        train_indices, val_indices = train_test_split(
            list(range(len(full_dataset))),
            test_size=validation_split,
            random_state=TRAINING_CONFIG.seed
        )
        
        # Create datasets with transforms
        train_dataset = torch.utils.data.Subset(full_dataset, train_indices)
        val_dataset = torch.utils.data.Subset(full_dataset, val_indices)
        
        train_dataset.dataset.transform = train_transform
        val_dataset.dataset.transform = val_transform
        
        # Create data loaders
        train_loader = DataLoader(
            train_dataset,
            batch_size=TRAINING_CONFIG.batch_size,
            shuffle=True,
            num_workers=DATA_CONFIG.num_workers,
            pin_memory=DATA_CONFIG.pin_memory
        )
        
        val_loader = DataLoader(
            val_dataset,
            batch_size=TRAINING_CONFIG.batch_size,
            shuffle=False,
            num_workers=DATA_CONFIG.num_workers,
            pin_memory=DATA_CONFIG.pin_memory
        )
        
        logger.info(f"Detection data prepared: {len(train_dataset)} train, {len(val_dataset)} val")
        
        return train_loader, val_loader
    
    def prepare_recognition_data(self,
                               annotations_file: str,
                               validation_split: float = 0.2) -> Tuple[HFDataset, HFDataset]:
        """
        Prepare datasets for text recognition training
        
        Args:
            annotations_file: Path to recognition annotations
            validation_split: Validation split ratio
            
        Returns:
            Training and validation HuggingFace datasets
        """
        # Initialize processor
        self.processor = TrOCRProcessor.from_pretrained("microsoft/trocr-base-printed")
        
        # Create dataset
        full_dataset = TextRecognitionDataset(
            data_dir=self.data_dir,
            annotations_file=annotations_file,
            processor=self.processor,
            max_length=self.config.max_length
        )
        
        # Split dataset
        train_indices, val_indices = train_test_split(
            list(range(len(full_dataset))),
            test_size=validation_split,
            random_state=TRAINING_CONFIG.seed
        )
        
        # Convert to HuggingFace datasets
        def create_hf_dataset(indices):
            data = []
            for idx in indices:
                sample = full_dataset[idx]
                data.append({
                    'pixel_values': sample['pixel_values'].numpy(),
                    'labels': sample['labels'].numpy(),
                    'text': sample['text']
                })
            return HFDataset.from_list(data)
        
        train_dataset = create_hf_dataset(train_indices)
        val_dataset = create_hf_dataset(val_indices)
        
        logger.info(f"Recognition data prepared: {len(train_dataset)} train, {len(val_dataset)} val")
        
        return train_dataset, val_dataset
    
    def train_detection_model(self, 
                            annotations_file: str,
                            **training_kwargs) -> Dict[str, Any]:
        """
        Train CRAFT text detection model
        
        Args:
            annotations_file: Path to detection annotations
            **training_kwargs: Additional training arguments
            
        Returns:
            Training results
        """
        with self.mlflow_manager.start_run(run_name="craft_detection_training"):
            # Log configuration
            config_dict = {
                'task': 'text_detection',
                'model': 'CRAFT',
                'input_size': self.config.input_size,
                **training_kwargs
            }
            self.mlflow_manager.log_params(config_dict)
            
            # Prepare data
            train_loader, val_loader = self.prepare_detection_data(annotations_file)
            
            # Create model
            self.detection_model = CRAFTModel(pretrained=True).cuda()
            
            # Setup training
            optimizer = optim.Adam(
                self.detection_model.parameters(),
                lr=TRAINING_CONFIG.learning_rate,
                weight_decay=1e-4
            )
            
            scheduler = optim.lr_scheduler.CosineAnnealingLR(
                optimizer,
                T_max=TRAINING_CONFIG.num_epochs
            )
            
            scaler = GradScaler()
            
            # Loss function
            criterion = nn.MSELoss()
            
            # Training loop
            best_val_loss = float('inf')
            training_history = []
            
            for epoch in range(TRAINING_CONFIG.num_epochs):
                # Training
                self.detection_model.train()
                train_loss = 0.0
                
                for batch_idx, batch in enumerate(train_loader):
                    images = batch['image'].cuda()
                    region_targets = batch['region_map'].cuda()
                    affinity_targets = batch['affinity_map'].cuda()
                    
                    optimizer.zero_grad()
                    
                    with autocast():
                        region_pred, affinity_pred = self.detection_model(images)
                        
                        region_loss = criterion(region_pred.squeeze(1), region_targets)
                        affinity_loss = criterion(affinity_pred.squeeze(1), affinity_targets)
                        
                        total_loss = region_loss + affinity_loss
                    
                    scaler.scale(total_loss).backward()
                    scaler.step(optimizer)
                    scaler.update()
                    
                    train_loss += total_loss.item()
                
                # Validation
                self.detection_model.eval()
                val_loss = 0.0
                
                with torch.no_grad():
                    for batch in val_loader:
                        images = batch['image'].cuda()
                        region_targets = batch['region_map'].cuda()
                        affinity_targets = batch['affinity_map'].cuda()
                        
                        region_pred, affinity_pred = self.detection_model(images)
                        
                        region_loss = criterion(region_pred.squeeze(1), region_targets)
                        affinity_loss = criterion(affinity_pred.squeeze(1), affinity_targets)
                        
                        total_loss = region_loss + affinity_loss
                        val_loss += total_loss.item()
                
                # Calculate averages
                train_loss /= len(train_loader)
                val_loss /= len(val_loader)
                
                # Log metrics
                epoch_metrics = {
                    'epoch': epoch,
                    'train_loss': train_loss,
                    'val_loss': val_loss,
                    'learning_rate': optimizer.param_groups[0]['lr']
                }
                
                self.mlflow_manager.log_metrics(epoch_metrics, step=epoch)
                training_history.append(epoch_metrics)
                
                # Save best model
                if val_loss < best_val_loss:
                    best_val_loss = val_loss
                    torch.save(self.detection_model.state_dict(), 'best_detection_model.pth')
                
                # Update scheduler
                scheduler.step()
                
                logger.info(f"Epoch {epoch}: Train Loss: {train_loss:.4f}, Val Loss: {val_loss:.4f}")
            
            # Load best model
            self.detection_model.load_state_dict(torch.load('best_detection_model.pth'))
            
            # Log model
            self.mlflow_manager.log_model(self.detection_model, "craft_detection_model")
            
            results = {
                'best_val_loss': best_val_loss,
                'training_history': training_history,
                'model': self.detection_model
            }
            
            return results
    
    def train_recognition_model(self,
                              annotations_file: str,
                              **training_kwargs) -> Dict[str, Any]:
        """
        Fine-tune TrOCR text recognition model
        
        Args:
            annotations_file: Path to recognition annotations
            **training_kwargs: Additional training arguments
            
        Returns:
            Training results
        """
        with self.mlflow_manager.start_run(run_name="trocr_recognition_training"):
            # Prepare data
            train_dataset, val_dataset = self.prepare_recognition_data(annotations_file)
            
            # Load model
            self.recognition_model = VisionEncoderDecoderModel.from_pretrained(
                "microsoft/trocr-base-printed"
            )
            
            # Training arguments
            training_args = TrainingArguments(
                output_dir='./trocr_output',
                per_device_train_batch_size=TRAINING_CONFIG.batch_size,
                per_device_eval_batch_size=TRAINING_CONFIG.batch_size,
                num_train_epochs=TRAINING_CONFIG.num_epochs,
                learning_rate=TRAINING_CONFIG.learning_rate,
                logging_steps=10,
                save_steps=500,
                eval_steps=500,
                evaluation_strategy="steps",
                save_total_limit=3,
                load_best_model_at_end=True,
                metric_for_best_model="eval_loss",
                greater_is_better=False,
                fp16=True,
                dataloader_pin_memory=True,
                seed=TRAINING_CONFIG.seed
            )
            
            # Custom metrics function
            def compute_metrics(eval_pred):
                predictions, labels = eval_pred
                
                # Decode predictions and labels
                predicted_texts = self.processor.batch_decode(predictions, skip_special_tokens=True)
                label_texts = self.processor.batch_decode(labels, skip_special_tokens=True)
                
                # Calculate metrics
                exact_matches = sum(1 for pred, label in zip(predicted_texts, label_texts) if pred.strip() == label.strip())
                accuracy = exact_matches / len(predicted_texts)
                
                # Calculate edit distance
                edit_distances = [Levenshtein.distance(pred.strip(), label.strip()) for pred, label in zip(predicted_texts, label_texts)]
                avg_edit_distance = np.mean(edit_distances)
                
                return {
                    'accuracy': accuracy,
                    'avg_edit_distance': avg_edit_distance
                }
            
            # Create trainer
            trainer = Trainer(
                model=self.recognition_model,
                args=training_args,
                train_dataset=train_dataset,
                eval_dataset=val_dataset,
                compute_metrics=compute_metrics
            )
            
            # Train model
            train_result = trainer.train()
            
            # Evaluate model
            eval_result = trainer.evaluate()
            
            # Log results to MLflow
            self.mlflow_manager.log_metrics({
                'final_train_loss': train_result.training_loss,
                'final_eval_loss': eval_result['eval_loss'],
                'final_accuracy': eval_result['eval_accuracy'],
                'final_avg_edit_distance': eval_result['eval_avg_edit_distance']
            })
            
            # Save model
            trainer.save_model()
            
            results = {
                'train_result': train_result,
                'eval_result': eval_result,
                'model': self.recognition_model,
                'processor': self.processor
            }
            
            return results
    
    def evaluate_end_to_end(self,
                          test_images: List[str],
                          ground_truth_texts: List[str]) -> Dict[str, Any]:
        """
        Evaluate end-to-end text extraction performance
        
        Args:
            test_images: List of test image paths
            ground_truth_texts: List of ground truth texts
            
        Returns:
            Evaluation results
        """
        if self.detection_model is None or self.recognition_model is None:
            raise ValueError("Both detection and recognition models must be trained")
        
        logger.info("Starting end-to-end evaluation...")
        
        predicted_texts = []
        
        for image_path in test_images:
            # Load image
            image = cv2.imread(image_path)
            image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            
            # Text detection
            detected_regions = self._detect_text_regions(image)
            
            # Text recognition for each detected region
            region_texts = []
            for region in detected_regions:
                # Crop text region
                x1, y1, x2, y2 = region['bbox']
                text_crop = image[y1:y2, x1:x2]
                
                if text_crop.size > 0:
                    # Recognize text
                    text = self._recognize_text(text_crop)
                    region_texts.append(text)
            
            # Combine texts
            full_text = ' '.join(region_texts)
            predicted_texts.append(full_text)
        
        # Calculate metrics
        exact_matches = sum(1 for pred, gt in zip(predicted_texts, ground_truth_texts) 
                           if pred.strip() == gt.strip())
        accuracy = exact_matches / len(predicted_texts)
        
        edit_distances = [Levenshtein.distance(pred.strip(), gt.strip()) 
                         for pred, gt in zip(predicted_texts, ground_truth_texts)]
        avg_edit_distance = np.mean(edit_distances)
        
        # BLEU score
        from nltk.translate.bleu_score import sentence_bleu
        bleu_scores = []
        for pred, gt in zip(predicted_texts, ground_truth_texts):
            reference = [gt.split()]
            candidate = pred.split()
            bleu = sentence_bleu(reference, candidate)
            bleu_scores.append(bleu)
        
        avg_bleu = np.mean(bleu_scores)
        
        results = {
            'accuracy': accuracy,
            'avg_edit_distance': avg_edit_distance,
            'avg_bleu_score': avg_bleu,
            'predictions': predicted_texts,
            'ground_truth': ground_truth_texts
        }
        
        logger.info(f"End-to-end evaluation results: {results}")
        
        return results
    
    def _detect_text_regions(self, image: np.ndarray) -> List[Dict]:
        """Detect text regions using CRAFT model"""
        if self.detection_model is None:
            return []
        
        # Preprocess image
        input_tensor = self._preprocess_detection_image(image)
        
        # Forward pass
        self.detection_model.eval()
        with torch.no_grad():
            region_map, affinity_map = self.detection_model(input_tensor)
        
        # Post-process predictions
        regions = self._postprocess_detection(region_map, affinity_map, image.shape)
        
        return regions
    
    def _preprocess_detection_image(self, image: np.ndarray) -> torch.Tensor:
        """Preprocess image for detection model"""
        # Resize image
        resized = cv2.resize(image, self.config.input_size)
        
        # Normalize
        normalized = resized.astype(np.float32) / 255.0
        mean = np.array([0.485, 0.456, 0.406])
        std = np.array([0.229, 0.224, 0.225])
        normalized = (normalized - mean) / std
        
        # Convert to tensor
        tensor = torch.from_numpy(normalized).permute(2, 0, 1).unsqueeze(0).cuda()
        
        return tensor
    
    def _postprocess_detection(self, 
                             region_map: torch.Tensor, 
                             affinity_map: torch.Tensor,
                             original_shape: Tuple[int, int, int]) -> List[Dict]:
        """Post-process detection predictions to get bounding boxes"""
        # Convert to numpy
        region_map = region_map.squeeze().cpu().numpy()
        affinity_map = affinity_map.squeeze().cpu().numpy()
        
        # Threshold maps
        region_thresh = region_map > self.config.text_threshold
        affinity_thresh = affinity_map > self.config.link_threshold
        
        # Find connected components
        from skimage.measure import label, regionprops
        
        labeled_regions = label(region_thresh)
        regions = []
        
        for region in regionprops(labeled_regions):
            if region.area < 100:  # Filter small regions
                continue
            
            # Get bounding box
            minr, minc, maxr, maxc = region.bbox
            
            # Scale back to original image size
            h_scale = original_shape[0] / region_map.shape[0]
            w_scale = original_shape[1] / region_map.shape[1]
            
            x1 = int(minc * w_scale)
            y1 = int(minr * h_scale)
            x2 = int(maxc * w_scale)
            y2 = int(maxr * h_scale)
            
            regions.append({
                'bbox': [x1, y1, x2, y2],
                'confidence': float(region_map[minr:maxr, minc:maxc].mean())
            })
        
        return regions
    
    def _recognize_text(self, text_crop: np.ndarray) -> str:
        """Recognize text from cropped image"""
        if self.recognition_model is None or self.processor is None:
            return ""
        
        # Convert to PIL Image
        pil_image = Image.fromarray(text_crop)
        
        # Process with TrOCR
        pixel_values = self.processor(images=pil_image, return_tensors="pt").pixel_values
        pixel_values = pixel_values.cuda()
        
        # Generate text
        generated_ids = self.recognition_model.generate(pixel_values)
        generated_text = self.processor.batch_decode(generated_ids, skip_special_tokens=True)[0]
        
        return generated_text.strip()
    
    def run_hyperparameter_optimization(self, 
                                      annotations_file: str,
                                      n_trials: int = 20) -> Dict[str, Any]:
        """
        Run hyperparameter optimization for the specified task
        
        Args:
            annotations_file: Path to annotations file
            n_trials: Number of optimization trials
            
        Returns:
            Optimization results
        """
        self.optuna_manager = OptunaManager(
            study_name=f"text_extraction_{self.task}_optimization"
        )
        
        def objective(trial: optuna.Trial) -> float:
            # Suggest hyperparameters based on task
            if self.task == "detection":
                params = {
                    'learning_rate': trial.suggest_loguniform('learning_rate', 1e-6, 1e-2),
                    'batch_size': trial.suggest_categorical('batch_size', [4, 8, 16, 32]),
                    'text_threshold': trial.suggest_uniform('text_threshold', 0.5, 0.9),
                    'link_threshold': trial.suggest_uniform('link_threshold', 0.2, 0.8)
                }
                
                # Update config
                TRAINING_CONFIG.learning_rate = params['learning_rate']
                TRAINING_CONFIG.batch_size = params['batch_size']
                self.config.text_threshold = params['text_threshold']
                self.config.link_threshold = params['link_threshold']
                
                # Train detection model
                results = self.train_detection_model(annotations_file)
                return results['best_val_loss']
                
            elif self.task == "recognition":
                params = {
                    'learning_rate': trial.suggest_loguniform('learning_rate', 1e-6, 1e-3),
                    'batch_size': trial.suggest_categorical('batch_size', [4, 8, 16]),
                }
                
                # Update config
                TRAINING_CONFIG.learning_rate = params['learning_rate']
                TRAINING_CONFIG.batch_size = params['batch_size']
                
                # Train recognition model
                results = self.train_recognition_model(annotations_file)
                return results['eval_result']['eval_loss']
            
            else:
                raise ValueError(f"Optimization not supported for task: {self.task}")
        
        # Run optimization
        study = self.optuna_manager.optimize(objective, n_trials=n_trials)
        
        # Get results
        best_params = self.optuna_manager.get_best_params()
        best_value = self.optuna_manager.get_best_value()
        
        logger.info(f"Best parameters: {best_params}")
        logger.info(f"Best value: {best_value}")
        
        return {
            'best_params': best_params,
            'best_value': best_value,
            'study': study
        }