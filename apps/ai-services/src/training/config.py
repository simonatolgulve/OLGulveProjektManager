"""
MLflow Training Configuration

Centralized configuration for all training workflows, MLflow tracking,
and distributed training settings.
"""

import os
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Union
from pathlib import Path


@dataclass
class MLflowConfig:
    """MLflow tracking server configuration"""
    tracking_uri: str = os.getenv('MLFLOW_TRACKING_URI', 'http://localhost:5000')
    experiment_name: str = 'floor-plan-ai'
    artifact_location: str = 's3://mlflow-artifacts'
    model_registry_uri: str = os.getenv('MLFLOW_MODEL_REGISTRY_URI', 'http://localhost:5000')
    
    # S3/MinIO configuration for artifacts
    s3_endpoint_url: str = os.getenv('MLFLOW_S3_ENDPOINT_URL', 'http://localhost:9000')
    aws_access_key_id: str = os.getenv('AWS_ACCESS_KEY_ID', 'minioadmin')
    aws_secret_access_key: str = os.getenv('AWS_SECRET_ACCESS_KEY', 'changeme')
    s3_ignore_tls: bool = True
    
    # Auto-logging configuration
    auto_log_models: bool = True
    log_model_signatures: bool = True
    log_input_examples: bool = True
    
    # Run configuration
    nested_run_support: bool = True
    run_tags: Dict[str, str] = field(default_factory=lambda: {
        'environment': os.getenv('ENVIRONMENT', 'development'),
        'project': 'floor-plan-ai',
        'team': 'olgulve-ai'
    })


@dataclass
class TrainingConfig:
    """Base training configuration"""
    # Data configuration
    data_dir: Path = Path('/app/data')
    output_dir: Path = Path('/app/models/trained')
    checkpoint_dir: Path = Path('/app/checkpoints')
    
    # Training parameters
    batch_size: int = 16
    learning_rate: float = 1e-4
    num_epochs: int = 100
    early_stopping_patience: int = 10
    
    # Validation
    validation_split: float = 0.2
    test_split: float = 0.1
    cross_validation_folds: int = 5
    
    # Model checkpointing
    save_best_only: bool = True
    save_top_k: int = 3
    monitor_metric: str = 'val_loss'
    mode: str = 'min'  # 'min' for loss, 'max' for accuracy
    
    # Logging
    log_every_n_steps: int = 50
    log_gradients: bool = False
    log_model_graph: bool = True
    
    # Device configuration
    device: str = 'auto'  # 'auto', 'cpu', 'cuda', 'mps'
    mixed_precision: bool = True
    compile_model: bool = True  # PyTorch 2.0 compilation
    
    # Reproducibility
    seed: int = 42
    deterministic: bool = True
    benchmark: bool = False


@dataclass
class DistributedConfig:
    """Distributed training configuration"""
    # DDP settings
    backend: str = 'nccl'  # 'nccl' for GPU, 'gloo' for CPU
    init_method: str = 'env://'
    world_size: Optional[int] = None
    rank: Optional[int] = None
    local_rank: Optional[int] = None
    
    # Multi-node settings
    master_addr: str = os.getenv('MASTER_ADDR', 'localhost')
    master_port: str = os.getenv('MASTER_PORT', '12355')
    
    # GPU settings
    gpus_per_node: int = int(os.getenv('GPUS_PER_NODE', '1'))
    num_nodes: int = int(os.getenv('NUM_NODES', '1'))
    
    # Gradient accumulation
    accumulate_grad_batches: int = 1
    gradient_clip_val: float = 1.0
    
    # Synchronization
    sync_batchnorm: bool = True
    find_unused_parameters: bool = False


@dataclass
class OptunaConfig:
    """Hyperparameter tuning configuration with Optuna"""
    study_name: str = 'floor-plan-optimization'
    storage: str = 'postgresql://olgulve:changeme@localhost:5432/optuna_db'
    direction: str = 'minimize'  # 'minimize' or 'maximize'
    
    # Study configuration
    n_trials: int = 100
    n_jobs: int = 1  # Parallel jobs
    timeout: Optional[int] = None  # seconds
    
    # Sampling and pruning
    sampler: str = 'TPE'  # 'TPE', 'CmaEs', 'Random'
    pruner: str = 'MedianPruner'  # 'MedianPruner', 'HyperbandPruner'
    
    # Search space configuration
    search_spaces: Dict[str, Dict] = field(default_factory=lambda: {
        'learning_rate': {'type': 'loguniform', 'low': 1e-6, 'high': 1e-2},
        'batch_size': {'type': 'categorical', 'choices': [8, 16, 32, 64]},
        'weight_decay': {'type': 'loguniform', 'low': 1e-6, 'high': 1e-1},
        'dropout_rate': {'type': 'uniform', 'low': 0.0, 'high': 0.5},
        'optimizer': {'type': 'categorical', 'choices': ['adam', 'adamw', 'sgd']},
        'scheduler': {'type': 'categorical', 'choices': ['cosine', 'step', 'exponential']}
    })


@dataclass
class ModelConfig:
    """Model-specific configurations"""
    
    @dataclass
    class FloorPlanProcessingConfig:
        """Floor plan document processing model configuration"""
        model_name: str = 'efficientnet_b4'
        pretrained: bool = True
        num_classes: int = 10  # Room types
        input_size: tuple = (512, 512)
        
        # Augmentation
        use_albumentations: bool = True
        augmentation_strength: float = 0.5
        
        # Architecture specific
        dropout_rate: float = 0.2
        drop_path_rate: float = 0.1
        
    @dataclass
    class RoomDetectionConfig:
        """Room detection model configuration (YOLO-based)"""
        model_size: str = 'x'  # n, s, m, l, x
        input_size: int = 640
        num_classes: int = 9  # Different room types
        
        # Training specific
        mosaic_prob: float = 1.0
        mixup_prob: float = 0.1
        copy_paste_prob: float = 0.1
        
        # NMS settings
        conf_threshold: float = 0.25
        iou_threshold: float = 0.45
        max_det: int = 300
        
    @dataclass
    class TextExtractionConfig:
        """OCR and text extraction model configuration"""
        model_name: str = 'craft'  # Text detection
        recognition_model: str = 'trocr'  # Text recognition
        
        # Language support
        languages: List[str] = field(default_factory=lambda: ['da', 'en'])
        
        # Processing
        input_size: tuple = (768, 768)
        text_threshold: float = 0.7
        link_threshold: float = 0.4
        low_text: float = 0.4
        
    @dataclass
    class DanishNLPConfig:
        """Danish language model fine-tuning configuration"""
        base_model: str = 'vesteinn/DanskBERT'
        task_type: str = 'classification'  # 'classification', 'ner', 'generation'
        
        # Fine-tuning parameters
        max_length: int = 512
        learning_rate: float = 2e-5
        warmup_ratio: float = 0.1
        weight_decay: float = 0.01
        
        # Task-specific
        num_labels: int = 5  # For classification tasks
        label_smoothing: float = 0.1


@dataclass
class DataConfig:
    """Data pipeline configuration"""
    # Data paths
    raw_data_path: Path = Path('/app/data/raw')
    processed_data_path: Path = Path('/app/data/processed')
    cache_dir: Path = Path('/app/data/cache')
    
    # Data loading
    num_workers: int = 4
    pin_memory: bool = True
    persistent_workers: bool = True
    prefetch_factor: int = 2
    
    # Data augmentation
    use_augmentation: bool = True
    augmentation_pipeline: str = 'albumentations'
    
    # Data quality
    min_image_size: tuple = (256, 256)
    max_image_size: tuple = (2048, 2048)
    supported_formats: List[str] = field(default_factory=lambda: ['.jpg', '.jpeg', '.png', '.pdf'])
    
    # Caching
    cache_datasets: bool = True
    cache_transforms: bool = True


@dataclass
class DeploymentConfig:
    """Model deployment and A/B testing configuration"""
    # Model registry
    model_stage: str = 'Staging'  # 'None', 'Staging', 'Production', 'Archived'
    model_version: Optional[str] = None
    
    # A/B testing
    enable_ab_testing: bool = True
    champion_model_alias: str = 'champion'
    challenger_model_alias: str = 'challenger'
    traffic_split: float = 0.1  # 10% to challenger
    
    # Deployment monitoring
    enable_drift_detection: bool = True
    drift_threshold: float = 0.05
    min_samples_for_drift: int = 100
    
    # Performance monitoring
    latency_sla: float = 100.0  # milliseconds
    throughput_target: float = 100.0  # requests per second
    error_rate_threshold: float = 0.01  # 1%
    
    # Rollback configuration
    auto_rollback: bool = True
    rollback_conditions: List[str] = field(default_factory=lambda: [
        'error_rate > 0.05',
        'latency_p95 > 200',
        'drift_detected'
    ])


# Global configuration instance
MLFLOW_CONFIG = MLflowConfig()
TRAINING_CONFIG = TrainingConfig()
DISTRIBUTED_CONFIG = DistributedConfig()
OPTUNA_CONFIG = OptunaConfig()
MODEL_CONFIG = ModelConfig()
DATA_CONFIG = DataConfig()
DEPLOYMENT_CONFIG = DeploymentConfig()


def get_config(config_type: str) -> Union[MLflowConfig, TrainingConfig, DistributedConfig, OptunaConfig, ModelConfig, DataConfig, DeploymentConfig]:
    """Get configuration by type"""
    config_map = {
        'mlflow': MLFLOW_CONFIG,
        'training': TRAINING_CONFIG,
        'distributed': DISTRIBUTED_CONFIG,
        'optuna': OPTUNA_CONFIG,
        'model': MODEL_CONFIG,
        'data': DATA_CONFIG,
        'deployment': DEPLOYMENT_CONFIG
    }
    
    if config_type not in config_map:
        raise ValueError(f"Unknown config type: {config_type}. Available: {list(config_map.keys())}")
    
    return config_map[config_type]


def update_config_from_env():
    """Update configurations from environment variables"""
    # Update MLflow config
    if 'MLFLOW_TRACKING_URI' in os.environ:
        MLFLOW_CONFIG.tracking_uri = os.environ['MLFLOW_TRACKING_URI']
    
    # Update training config
    if 'BATCH_SIZE' in os.environ:
        TRAINING_CONFIG.batch_size = int(os.environ['BATCH_SIZE'])
    
    if 'LEARNING_RATE' in os.environ:
        TRAINING_CONFIG.learning_rate = float(os.environ['LEARNING_RATE'])
    
    # Update distributed config
    if 'WORLD_SIZE' in os.environ:
        DISTRIBUTED_CONFIG.world_size = int(os.environ['WORLD_SIZE'])
    
    if 'LOCAL_RANK' in os.environ:
        DISTRIBUTED_CONFIG.local_rank = int(os.environ['LOCAL_RANK'])
    
    # Update data config
    if 'NUM_WORKERS' in os.environ:
        DATA_CONFIG.num_workers = int(os.environ['NUM_WORKERS'])


# Initialize configuration from environment
update_config_from_env()