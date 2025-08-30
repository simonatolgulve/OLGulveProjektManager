"""
Danish NLP Training Workflow

Fine-tuning workflow for Danish language models with support for
text classification, named entity recognition, and language generation tasks.
"""

import os
import logging
from typing import Dict, Any, Optional, List, Tuple, Union
from pathlib import Path
import json

import torch
import torch.nn as nn
from torch.utils.data import DataLoader

import transformers
from transformers import (
    AutoTokenizer, AutoModel, AutoModelForSequenceClassification,
    AutoModelForTokenClassification, AutoModelForCausalLM,
    TrainingArguments, Trainer, EarlyStoppingCallback,
    DataCollatorForTokenClassification, DataCollatorForLanguageModeling
)
from datasets import Dataset, DatasetDict
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, classification_report
import numpy as np
import pandas as pd

import mlflow
import optuna

from ..config import MODEL_CONFIG, TRAINING_CONFIG
from ..mlflow_manager import MLflowManager
from ..hyperparameter_tuning import OptunaManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class DanishTextClassificationDataset:
    """
    Dataset for Danish text classification tasks
    
    Handles various classification tasks like:
    - Flooring type classification
    - Document type classification
    - Sentiment analysis
    """
    
    def __init__(self,
                 data_path: str,
                 tokenizer: transformers.PreTrainedTokenizer,
                 max_length: int = 512,
                 task_type: str = "classification"):
        """
        Initialize Danish text classification dataset
        
        Args:
            data_path: Path to dataset JSON file
            tokenizer: Tokenizer for text preprocessing
            max_length: Maximum sequence length
            task_type: Type of classification task
        """
        self.tokenizer = tokenizer
        self.max_length = max_length
        self.task_type = task_type
        
        # Load data
        with open(data_path, 'r', encoding='utf-8') as f:
            self.data = json.load(f)
        
        # Extract labels and create label mapping
        self.labels = sorted(list(set(item['label'] for item in self.data)))
        self.label_to_id = {label: idx for idx, label in enumerate(self.labels)}
        self.id_to_label = {idx: label for label, idx in self.label_to_id.items()}
        
        logger.info(f"Loaded {len(self.data)} Danish text samples")
        logger.info(f"Labels: {self.labels}")
    
    def create_hf_dataset(self) -> Dataset:
        """Create HuggingFace Dataset"""
        def tokenize_function(examples):
            return self.tokenizer(
                examples['text'],
                truncation=True,
                padding='max_length',
                max_length=self.max_length
            )
        
        # Prepare data for HuggingFace format
        texts = [item['text'] for item in self.data]
        labels = [self.label_to_id[item['label']] for item in self.data]
        
        # Create dataset
        dataset = Dataset.from_dict({
            'text': texts,
            'labels': labels
        })
        
        # Tokenize
        tokenized_dataset = dataset.map(tokenize_function, batched=True)
        
        return tokenized_dataset


class DanishNERDataset:
    """
    Dataset for Danish Named Entity Recognition
    
    Handles NER tasks for extracting entities from Danish floor plan documents:
    - Room names
    - Measurements
    - Material types
    - Locations
    """
    
    def __init__(self,
                 data_path: str,
                 tokenizer: transformers.PreTrainedTokenizer,
                 max_length: int = 512):
        """
        Initialize Danish NER dataset
        
        Args:
            data_path: Path to NER dataset JSON file
            tokenizer: Tokenizer for text preprocessing
            max_length: Maximum sequence length
        """
        self.tokenizer = tokenizer
        self.max_length = max_length
        
        # Load data
        with open(data_path, 'r', encoding='utf-8') as f:
            self.data = json.load(f)
        
        # Extract entity types
        all_entities = set()
        for item in self.data:
            for entity in item.get('entities', []):
                all_entities.add(entity['label'])
        
        # Create label mapping (BIO tagging)
        self.labels = ['O']  # Outside
        for entity in sorted(all_entities):
            self.labels.extend([f'B-{entity}', f'I-{entity}'])
        
        self.label_to_id = {label: idx for idx, label in enumerate(self.labels)}
        self.id_to_label = {idx: label for label, idx in self.label_to_id.items()}
        
        logger.info(f"Loaded {len(self.data)} Danish NER samples")
        logger.info(f"Entity types: {sorted(all_entities)}")
    
    def create_hf_dataset(self) -> Dataset:
        """Create HuggingFace Dataset with proper token alignment"""
        def tokenize_and_align_labels(examples):
            tokenized_inputs = self.tokenizer(
                examples['tokens'],
                truncation=True,
                padding='max_length',
                max_length=self.max_length,
                is_split_into_words=True
            )
            
            labels = []
            for i, label in enumerate(examples['ner_tags']):
                word_ids = tokenized_inputs.word_ids(batch_index=i)
                previous_word_idx = None
                label_ids = []
                
                for word_idx in word_ids:
                    if word_idx is None:
                        label_ids.append(-100)
                    elif word_idx != previous_word_idx:
                        label_ids.append(label[word_idx])
                    else:
                        label_ids.append(-100)
                    previous_word_idx = word_idx
                
                labels.append(label_ids)
            
            tokenized_inputs["labels"] = labels
            return tokenized_inputs
        
        # Convert to HuggingFace format
        texts = []
        token_lists = []
        ner_tag_lists = []
        
        for item in self.data:
            text = item['text']
            entities = item.get('entities', [])
            
            # Simple tokenization (should be improved for production)
            tokens = text.split()
            ner_tags = ['O'] * len(tokens)
            
            # Assign entity labels
            for entity in entities:
                start_idx = entity.get('start_token', 0)
                end_idx = entity.get('end_token', start_idx)
                label = entity['label']
                
                if start_idx < len(ner_tags):
                    ner_tags[start_idx] = f'B-{label}'
                    for i in range(start_idx + 1, min(end_idx + 1, len(ner_tags))):
                        ner_tags[i] = f'I-{label}'
            
            # Convert to IDs
            ner_tag_ids = [self.label_to_id[tag] for tag in ner_tags]
            
            texts.append(text)
            token_lists.append(tokens)
            ner_tag_lists.append(ner_tag_ids)
        
        # Create dataset
        dataset = Dataset.from_dict({
            'text': texts,
            'tokens': token_lists,
            'ner_tags': ner_tag_lists
        })
        
        # Tokenize and align labels
        tokenized_dataset = dataset.map(tokenize_and_align_labels, batched=True)
        
        return tokenized_dataset


class DanishNLPTrainingWorkflow:
    """
    Complete Danish NLP training workflow
    
    Features:
    - Text classification fine-tuning
    - Named Entity Recognition training
    - Language model fine-tuning
    - Domain adaptation for flooring documents
    - MLflow integration
    - Hyperparameter optimization
    """
    
    def __init__(self,
                 base_model: str = "vesteinn/DanskBERT",
                 task_type: str = "classification",
                 experiment_name: str = "danish_nlp_training"):
        """
        Initialize Danish NLP training workflow
        
        Args:
            base_model: Base Danish model to fine-tune
            task_type: Type of NLP task ('classification', 'ner', 'generation')
            experiment_name: MLflow experiment name
        """
        self.base_model = base_model
        self.task_type = task_type
        self.experiment_name = experiment_name
        
        # Initialize managers
        self.mlflow_manager = MLflowManager(experiment_name=experiment_name)
        self.optuna_manager = None
        
        # Configuration
        self.config = MODEL_CONFIG.DanishNLPConfig()
        
        # Model components
        self.tokenizer = None
        self.model = None
        self.trainer = None
        
        logger.info(f"Initialized DanishNLPTrainingWorkflow for {task_type} task")
        logger.info(f"Base model: {base_model}")
    
    def setup_model_and_tokenizer(self, num_labels: Optional[int] = None):
        """
        Setup model and tokenizer based on task type
        
        Args:
            num_labels: Number of labels for classification/NER tasks
        """
        # Load tokenizer
        self.tokenizer = AutoTokenizer.from_pretrained(self.base_model)
        
        # Ensure tokenizer has pad token
        if self.tokenizer.pad_token is None:
            self.tokenizer.pad_token = self.tokenizer.eos_token
        
        # Load model based on task
        if self.task_type == "classification":
            self.model = AutoModelForSequenceClassification.from_pretrained(
                self.base_model,
                num_labels=num_labels or self.config.num_labels
            )
        elif self.task_type == "ner":
            self.model = AutoModelForTokenClassification.from_pretrained(
                self.base_model,
                num_labels=num_labels
            )
        elif self.task_type == "generation":
            self.model = AutoModelForCausalLM.from_pretrained(self.base_model)
        else:
            raise ValueError(f"Unsupported task type: {self.task_type}")
        
        logger.info(f"Loaded {self.task_type} model and tokenizer")
    
    def prepare_classification_data(self, 
                                  train_data_path: str,
                                  val_data_path: Optional[str] = None,
                                  test_split: float = 0.2) -> DatasetDict:
        """
        Prepare data for Danish text classification
        
        Args:
            train_data_path: Path to training data
            val_data_path: Path to validation data (optional)
            test_split: Test split ratio if val_data_path not provided
            
        Returns:
            DatasetDict with train/validation splits
        """
        # Create dataset
        train_dataset_creator = DanishTextClassificationDataset(
            data_path=train_data_path,
            tokenizer=self.tokenizer,
            max_length=self.config.max_length,
            task_type=self.task_type
        )
        
        train_dataset = train_dataset_creator.create_hf_dataset()
        
        if val_data_path:
            # Load separate validation data
            val_dataset_creator = DanishTextClassificationDataset(
                data_path=val_data_path,
                tokenizer=self.tokenizer,
                max_length=self.config.max_length,
                task_type=self.task_type
            )
            val_dataset = val_dataset_creator.create_hf_dataset()
        else:
            # Split training data
            train_val_split = train_dataset.train_test_split(test_size=test_split, seed=42)
            train_dataset = train_val_split['train']
            val_dataset = train_val_split['test']
        
        dataset_dict = DatasetDict({
            'train': train_dataset,
            'validation': val_dataset
        })
        
        # Setup model with correct number of labels
        num_labels = len(train_dataset_creator.labels)
        self.setup_model_and_tokenizer(num_labels)
        
        # Store label mappings for evaluation
        self.label_names = train_dataset_creator.labels
        self.id_to_label = train_dataset_creator.id_to_label
        
        logger.info(f"Prepared classification data: {len(train_dataset)} train, {len(val_dataset)} val")
        
        return dataset_dict
    
    def prepare_ner_data(self,
                        train_data_path: str,
                        val_data_path: Optional[str] = None,
                        test_split: float = 0.2) -> DatasetDict:
        """
        Prepare data for Danish NER
        
        Args:
            train_data_path: Path to training data
            val_data_path: Path to validation data (optional)
            test_split: Test split ratio if val_data_path not provided
            
        Returns:
            DatasetDict with train/validation splits
        """
        # Create dataset
        train_dataset_creator = DanishNERDataset(
            data_path=train_data_path,
            tokenizer=self.tokenizer,
            max_length=self.config.max_length
        )
        
        train_dataset = train_dataset_creator.create_hf_dataset()
        
        if val_data_path:
            # Load separate validation data
            val_dataset_creator = DanishNERDataset(
                data_path=val_data_path,
                tokenizer=self.tokenizer,
                max_length=self.config.max_length
            )
            val_dataset = val_dataset_creator.create_hf_dataset()
        else:
            # Split training data
            train_val_split = train_dataset.train_test_split(test_size=test_split, seed=42)
            train_dataset = train_val_split['train']
            val_dataset = train_val_split['test']
        
        dataset_dict = DatasetDict({
            'train': train_dataset,
            'validation': val_dataset
        })
        
        # Setup model with correct number of labels
        num_labels = len(train_dataset_creator.labels)
        self.setup_model_and_tokenizer(num_labels)
        
        # Store label mappings
        self.label_names = train_dataset_creator.labels
        self.id_to_label = train_dataset_creator.id_to_label
        
        logger.info(f"Prepared NER data: {len(train_dataset)} train, {len(val_dataset)} val")
        
        return dataset_dict
    
    def train_classification_model(self,
                                 dataset_dict: DatasetDict,
                                 **training_kwargs) -> Dict[str, Any]:
        """
        Train Danish text classification model
        
        Args:
            dataset_dict: Dataset dictionary with train/validation splits
            **training_kwargs: Additional training arguments
            
        Returns:
            Training results
        """
        with self.mlflow_manager.start_run(run_name="danish_classification_training"):
            # Log configuration
            config_dict = {
                'base_model': self.base_model,
                'task_type': self.task_type,
                'max_length': self.config.max_length,
                'num_labels': len(self.label_names),
                'labels': self.label_names,
                **training_kwargs
            }
            self.mlflow_manager.log_params(config_dict)
            
            # Training arguments
            training_args = TrainingArguments(
                output_dir='./danish_classification_output',
                num_train_epochs=training_kwargs.get('num_epochs', TRAINING_CONFIG.num_epochs),
                per_device_train_batch_size=training_kwargs.get('batch_size', TRAINING_CONFIG.batch_size),
                per_device_eval_batch_size=training_kwargs.get('batch_size', TRAINING_CONFIG.batch_size),
                learning_rate=training_kwargs.get('learning_rate', self.config.learning_rate),
                weight_decay=training_kwargs.get('weight_decay', self.config.weight_decay),
                warmup_ratio=self.config.warmup_ratio,
                logging_steps=50,
                evaluation_strategy="steps",
                eval_steps=200,
                save_steps=500,
                save_total_limit=3,
                load_best_model_at_end=True,
                metric_for_best_model="eval_f1",
                greater_is_better=True,
                seed=TRAINING_CONFIG.seed,
                fp16=True,
                dataloader_pin_memory=True,
                label_smoothing_factor=self.config.label_smoothing
            )
            
            # Metrics function
            def compute_metrics(eval_pred):
                predictions, labels = eval_pred
                predictions = np.argmax(predictions, axis=1)
                
                # Calculate metrics
                accuracy = accuracy_score(labels, predictions)
                f1 = f1_score(labels, predictions, average='weighted')
                precision = precision_score(labels, predictions, average='weighted')
                recall = recall_score(labels, predictions, average='weighted')
                
                return {
                    'accuracy': accuracy,
                    'f1': f1,
                    'precision': precision,
                    'recall': recall
                }
            
            # Create trainer
            self.trainer = Trainer(
                model=self.model,
                args=training_args,
                train_dataset=dataset_dict['train'],
                eval_dataset=dataset_dict['validation'],
                tokenizer=self.tokenizer,
                compute_metrics=compute_metrics,
                callbacks=[EarlyStoppingCallback(early_stopping_patience=3)]
            )
            
            # Train model
            train_result = self.trainer.train()
            
            # Evaluate model
            eval_result = self.trainer.evaluate()
            
            # Log final metrics
            final_metrics = {
                'final_train_loss': train_result.training_loss,
                **{f'final_{k}': v for k, v in eval_result.items()}
            }
            self.mlflow_manager.log_metrics(final_metrics)
            
            # Generate classification report
            predictions = self.trainer.predict(dataset_dict['validation'])
            predicted_labels = np.argmax(predictions.predictions, axis=1)
            true_labels = predictions.label_ids
            
            # Create detailed classification report
            report = classification_report(
                true_labels, predicted_labels,
                target_names=self.label_names,
                output_dict=True
            )
            
            # Log per-class metrics
            for label_name, metrics in report.items():
                if isinstance(metrics, dict):
                    for metric_name, value in metrics.items():
                        if isinstance(value, (int, float)):
                            self.mlflow_manager.log_metrics({
                                f'{label_name}_{metric_name}': value
                            })
            
            # Save model
            self.trainer.save_model()
            
            results = {
                'train_result': train_result,
                'eval_result': eval_result,
                'classification_report': report,
                'model': self.model,
                'tokenizer': self.tokenizer
            }
            
            logger.info("Danish classification training completed")
            
            return results
    
    def train_ner_model(self,
                       dataset_dict: DatasetDict,
                       **training_kwargs) -> Dict[str, Any]:
        """
        Train Danish NER model
        
        Args:
            dataset_dict: Dataset dictionary with train/validation splits
            **training_kwargs: Additional training arguments
            
        Returns:
            Training results
        """
        with self.mlflow_manager.start_run(run_name="danish_ner_training"):
            # Log configuration
            config_dict = {
                'base_model': self.base_model,
                'task_type': self.task_type,
                'max_length': self.config.max_length,
                'num_labels': len(self.label_names),
                'labels': self.label_names,
                **training_kwargs
            }
            self.mlflow_manager.log_params(config_dict)
            
            # Data collator
            data_collator = DataCollatorForTokenClassification(
                tokenizer=self.tokenizer,
                padding=True
            )
            
            # Training arguments
            training_args = TrainingArguments(
                output_dir='./danish_ner_output',
                num_train_epochs=training_kwargs.get('num_epochs', TRAINING_CONFIG.num_epochs),
                per_device_train_batch_size=training_kwargs.get('batch_size', TRAINING_CONFIG.batch_size),
                per_device_eval_batch_size=training_kwargs.get('batch_size', TRAINING_CONFIG.batch_size),
                learning_rate=training_kwargs.get('learning_rate', self.config.learning_rate),
                weight_decay=training_kwargs.get('weight_decay', self.config.weight_decay),
                warmup_ratio=self.config.warmup_ratio,
                logging_steps=50,
                evaluation_strategy="steps",
                eval_steps=200,
                save_steps=500,
                save_total_limit=3,
                load_best_model_at_end=True,
                metric_for_best_model="eval_f1",
                greater_is_better=True,
                seed=TRAINING_CONFIG.seed,
                fp16=True,
                dataloader_pin_memory=True
            )
            
            # Metrics function for NER
            def compute_metrics(eval_pred):
                predictions, labels = eval_pred
                predictions = np.argmax(predictions, axis=2)
                
                # Remove ignored index (special tokens)
                true_predictions = [
                    [self.label_names[p] for (p, l) in zip(prediction, label) if l != -100]
                    for prediction, label in zip(predictions, labels)
                ]
                true_labels = [
                    [self.label_names[l] for (p, l) in zip(prediction, label) if l != -100]
                    for prediction, label in zip(predictions, labels)
                ]
                
                # Calculate metrics using seqeval
                from seqeval.metrics import accuracy_score, f1_score, precision_score, recall_score
                
                accuracy = accuracy_score(true_labels, true_predictions)
                f1 = f1_score(true_labels, true_predictions)
                precision = precision_score(true_labels, true_predictions)
                recall = recall_score(true_labels, true_predictions)
                
                return {
                    'accuracy': accuracy,
                    'f1': f1,
                    'precision': precision,
                    'recall': recall
                }
            
            # Create trainer
            self.trainer = Trainer(
                model=self.model,
                args=training_args,
                train_dataset=dataset_dict['train'],
                eval_dataset=dataset_dict['validation'],
                tokenizer=self.tokenizer,
                data_collator=data_collator,
                compute_metrics=compute_metrics,
                callbacks=[EarlyStoppingCallback(early_stopping_patience=3)]
            )
            
            # Train model
            train_result = self.trainer.train()
            
            # Evaluate model
            eval_result = self.trainer.evaluate()
            
            # Log final metrics
            final_metrics = {
                'final_train_loss': train_result.training_loss,
                **{f'final_{k}': v for k, v in eval_result.items()}
            }
            self.mlflow_manager.log_metrics(final_metrics)
            
            # Save model
            self.trainer.save_model()
            
            results = {
                'train_result': train_result,
                'eval_result': eval_result,
                'model': self.model,
                'tokenizer': self.tokenizer
            }
            
            logger.info("Danish NER training completed")
            
            return results
    
    def predict_classification(self, texts: List[str]) -> List[Dict[str, Any]]:
        """
        Predict classifications for texts
        
        Args:
            texts: List of texts to classify
            
        Returns:
            List of predictions with scores
        """
        if self.model is None or self.tokenizer is None:
            raise ValueError("Model and tokenizer must be loaded")
        
        predictions = []
        
        for text in texts:
            # Tokenize
            inputs = self.tokenizer(
                text,
                return_tensors="pt",
                truncation=True,
                padding=True,
                max_length=self.config.max_length
            )
            
            # Predict
            with torch.no_grad():
                outputs = self.model(**inputs)
                probabilities = torch.nn.functional.softmax(outputs.logits, dim=-1)
            
            # Get prediction
            predicted_id = torch.argmax(probabilities, dim=-1).item()
            confidence = probabilities[0][predicted_id].item()
            
            predictions.append({
                'text': text,
                'predicted_label': self.id_to_label[predicted_id],
                'confidence': confidence,
                'all_scores': {
                    self.id_to_label[i]: prob.item() 
                    for i, prob in enumerate(probabilities[0])
                }
            })
        
        return predictions
    
    def predict_ner(self, texts: List[str]) -> List[Dict[str, Any]]:
        """
        Predict named entities in texts
        
        Args:
            texts: List of texts to analyze
            
        Returns:
            List of NER predictions
        """
        if self.model is None or self.tokenizer is None:
            raise ValueError("Model and tokenizer must be loaded")
        
        predictions = []
        
        for text in texts:
            # Tokenize
            inputs = self.tokenizer(
                text,
                return_tensors="pt",
                truncation=True,
                padding=True,
                max_length=self.config.max_length
            )
            
            # Predict
            with torch.no_grad():
                outputs = self.model(**inputs)
                predictions_tensor = torch.argmax(outputs.logits, dim=2)
            
            # Convert to entities
            tokens = self.tokenizer.convert_ids_to_tokens(inputs['input_ids'][0])
            predicted_labels = [self.id_to_label[p.item()] for p in predictions_tensor[0]]
            
            # Extract entities
            entities = []
            current_entity = None
            
            for i, (token, label) in enumerate(zip(tokens, predicted_labels)):
                if label.startswith('B-'):
                    # Start of new entity
                    if current_entity:
                        entities.append(current_entity)
                    
                    current_entity = {
                        'text': token.replace('##', ''),
                        'label': label[2:],
                        'start': i,
                        'end': i
                    }
                elif label.startswith('I-') and current_entity:
                    # Continuation of entity
                    current_entity['text'] += token.replace('##', '')
                    current_entity['end'] = i
                else:
                    # End of entity
                    if current_entity:
                        entities.append(current_entity)
                        current_entity = None
            
            # Add last entity if exists
            if current_entity:
                entities.append(current_entity)
            
            predictions.append({
                'text': text,
                'entities': entities,
                'tokens': tokens,
                'labels': predicted_labels
            })
        
        return predictions
    
    def run_hyperparameter_optimization(self,
                                       dataset_dict: DatasetDict,
                                       n_trials: int = 20) -> Dict[str, Any]:
        """
        Run hyperparameter optimization
        
        Args:
            dataset_dict: Dataset dictionary for training
            n_trials: Number of optimization trials
            
        Returns:
            Optimization results
        """
        self.optuna_manager = OptunaManager(
            study_name=f"danish_nlp_{self.task_type}_optimization"
        )
        
        def objective(trial: optuna.Trial) -> float:
            # Suggest hyperparameters
            params = {
                'learning_rate': trial.suggest_loguniform('learning_rate', 1e-6, 1e-3),
                'batch_size': trial.suggest_categorical('batch_size', [8, 16, 32]),
                'weight_decay': trial.suggest_loguniform('weight_decay', 1e-6, 1e-1),
                'warmup_ratio': trial.suggest_uniform('warmup_ratio', 0.0, 0.2),
                'num_epochs': trial.suggest_int('num_epochs', 3, 10)
            }
            
            try:
                # Train model with suggested parameters
                if self.task_type == "classification":
                    results = self.train_classification_model(dataset_dict, **params)
                    return results['eval_result']['eval_f1']
                elif self.task_type == "ner":
                    results = self.train_ner_model(dataset_dict, **params)
                    return results['eval_result']['eval_f1']
                else:
                    raise ValueError(f"Optimization not supported for task: {self.task_type}")
                    
            except Exception as e:
                logger.error(f"Trial failed: {e}")
                raise optuna.TrialPruned()
        
        # Run optimization
        study = self.optuna_manager.optimize(objective, n_trials=n_trials)
        
        # Get results
        best_params = self.optuna_manager.get_best_params()
        best_value = self.optuna_manager.get_best_value()
        
        logger.info(f"Best parameters: {best_params}")
        logger.info(f"Best F1 score: {best_value}")
        
        return {
            'best_params': best_params,
            'best_value': best_value,
            'study': study
        }
    
    def evaluate_on_test_set(self, test_texts: List[str], test_labels: List[str]) -> Dict[str, Any]:
        """
        Evaluate model on test set
        
        Args:
            test_texts: Test texts
            test_labels: Test labels
            
        Returns:
            Evaluation results
        """
        if self.task_type == "classification":
            predictions = self.predict_classification(test_texts)
            predicted_labels = [p['predicted_label'] for p in predictions]
            
            # Calculate metrics
            accuracy = accuracy_score(test_labels, predicted_labels)
            f1 = f1_score(test_labels, predicted_labels, average='weighted')
            precision = precision_score(test_labels, predicted_labels, average='weighted')
            recall = recall_score(test_labels, predicted_labels, average='weighted')
            
            # Classification report
            report = classification_report(test_labels, predicted_labels, output_dict=True)
            
            return {
                'accuracy': accuracy,
                'f1_score': f1,
                'precision': precision,
                'recall': recall,
                'classification_report': report,
                'predictions': predictions
            }
        
        elif self.task_type == "ner":
            predictions = self.predict_ner(test_texts)
            
            # For NER evaluation, we need ground truth entities
            # This would require more complex evaluation logic
            # For now, return predictions
            return {
                'predictions': predictions,
                'num_samples': len(test_texts)
            }
        
        else:
            raise ValueError(f"Test evaluation not implemented for task: {self.task_type}")
    
    def save_model_for_production(self, output_dir: str):
        """
        Save model and tokenizer for production deployment
        
        Args:
            output_dir: Directory to save model
        """
        if self.model is None or self.tokenizer is None:
            raise ValueError("Model and tokenizer must be loaded")
        
        output_path = Path(output_dir)
        output_path.mkdir(parents=True, exist_ok=True)
        
        # Save model and tokenizer
        self.model.save_pretrained(output_path)
        self.tokenizer.save_pretrained(output_path)
        
        # Save label mappings
        label_mapping = {
            'labels': self.label_names,
            'label_to_id': {label: i for i, label in enumerate(self.label_names)},
            'id_to_label': {i: label for i, label in enumerate(self.label_names)}
        }
        
        with open(output_path / 'label_mapping.json', 'w', encoding='utf-8') as f:
            json.dump(label_mapping, f, ensure_ascii=False, indent=2)
        
        # Save model configuration
        model_config = {
            'base_model': self.base_model,
            'task_type': self.task_type,
            'max_length': self.config.max_length,
            'num_labels': len(self.label_names)
        }
        
        with open(output_path / 'model_config.json', 'w', encoding='utf-8') as f:
            json.dump(model_config, f, indent=2)
        
        logger.info(f"Model saved to {output_path}")
    
    @classmethod
    def load_model_from_production(cls, model_path: str) -> 'DanishNLPTrainingWorkflow':
        """
        Load model from production deployment
        
        Args:
            model_path: Path to saved model
            
        Returns:
            Loaded workflow instance
        """
        model_path = Path(model_path)
        
        # Load model configuration
        with open(model_path / 'model_config.json', 'r') as f:
            model_config = json.load(f)
        
        # Load label mapping
        with open(model_path / 'label_mapping.json', 'r', encoding='utf-8') as f:
            label_mapping = json.load(f)
        
        # Create workflow instance
        workflow = cls(
            base_model=model_config['base_model'],
            task_type=model_config['task_type']
        )
        
        # Load tokenizer and model
        workflow.tokenizer = AutoTokenizer.from_pretrained(model_path)
        
        if model_config['task_type'] == "classification":
            workflow.model = AutoModelForSequenceClassification.from_pretrained(model_path)
        elif model_config['task_type'] == "ner":
            workflow.model = AutoModelForTokenClassification.from_pretrained(model_path)
        
        # Set label mappings
        workflow.label_names = label_mapping['labels']
        workflow.id_to_label = {int(k): v for k, v in label_mapping['id_to_label'].items()}
        
        logger.info(f"Model loaded from {model_path}")
        
        return workflow