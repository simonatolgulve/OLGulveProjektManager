"""
Hyperparameter Tuning with Optuna Integration

Advanced hyperparameter optimization with Optuna, MLflow integration,
and distributed training support.
"""

import os
import logging
import time
import pickle
from typing import Dict, Any, Optional, Callable, List, Union, Tuple
from pathlib import Path
import json
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed

import optuna
from optuna.integration import MLflowCallback
from optuna.pruners import MedianPruner, HyperbandPruner, SuccessiveHalvingPruner
from optuna.samplers import TPESampler, CmaEsSampler, RandomSampler
from optuna.study import StudyDirection
import optuna.visualization as vis

import mlflow
import torch
import torch.nn as nn
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from .config import OPTUNA_CONFIG, MLFLOW_CONFIG, TRAINING_CONFIG
from .mlflow_manager import MLflowManager
from .distributed_training import DistributedTrainingManager


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class OptunaManager:
    """
    Comprehensive Optuna hyperparameter optimization manager
    
    Features:
    - Multi-objective optimization
    - Distributed optimization
    - MLflow integration
    - Advanced pruning strategies
    - Visualization and analysis
    - Resume capability
    """
    
    def __init__(self,
                 study_name: Optional[str] = None,
                 storage: Optional[str] = None,
                 direction: Union[str, List[str]] = "minimize",
                 sampler_name: str = "TPE",
                 pruner_name: str = "MedianPruner"):
        """
        Initialize Optuna manager
        
        Args:
            study_name: Name of the optimization study
            storage: Database URL for study persistence
            direction: Optimization direction ('minimize', 'maximize', or list for multi-objective)
            sampler_name: Sampler algorithm ('TPE', 'CmaEs', 'Random')
            pruner_name: Pruner algorithm ('MedianPruner', 'HyperbandPruner', 'SuccessiveHalvingPruner')
        """
        self.study_name = study_name or OPTUNA_CONFIG.study_name
        self.storage = storage or OPTUNA_CONFIG.storage
        self.direction = direction if isinstance(direction, list) else [direction]
        self.sampler_name = sampler_name
        self.pruner_name = pruner_name
        
        self.study = None
        self.mlflow_manager = None
        self.search_spaces = OPTUNA_CONFIG.search_spaces
        
        # Setup study
        self._setup_study()
        
        # Setup MLflow integration
        self._setup_mlflow_integration()
    
    def _setup_study(self):
        """Setup Optuna study with proper configuration"""
        try:
            # Create sampler
            sampler = self._create_sampler()
            
            # Create pruner
            pruner = self._create_pruner()
            
            # Determine study direction
            if len(self.direction) == 1:
                study_direction = StudyDirection.MINIMIZE if self.direction[0] == "minimize" else StudyDirection.MAXIMIZE
                directions = None
            else:
                study_direction = None
                directions = [
                    StudyDirection.MINIMIZE if d == "minimize" else StudyDirection.MAXIMIZE 
                    for d in self.direction
                ]
            
            # Create or load study
            self.study = optuna.create_study(
                study_name=self.study_name,
                storage=self.storage,
                direction=study_direction,
                directions=directions,
                sampler=sampler,
                pruner=pruner,
                load_if_exists=True
            )
            
            logger.info(f"Initialized Optuna study: {self.study_name}")
            
        except Exception as e:
            logger.error(f"Failed to setup Optuna study: {e}")
            raise
    
    def _create_sampler(self) -> optuna.samplers.BaseSampler:
        """Create Optuna sampler"""
        if self.sampler_name.lower() == "tpe":
            return TPESampler(
                n_startup_trials=10,
                n_ei_candidates=24,
                multivariate=True,
                warn_independent_sampling=False
            )
        elif self.sampler_name.lower() == "cmaes":
            return CmaEsSampler(
                n_startup_trials=10,
                warn_independent_sampling=False
            )
        elif self.sampler_name.lower() == "random":
            return RandomSampler()
        else:
            logger.warning(f"Unknown sampler: {self.sampler_name}, using TPE")
            return TPESampler()
    
    def _create_pruner(self) -> optuna.pruners.BasePruner:
        """Create Optuna pruner"""
        if self.pruner_name.lower() == "medianpruner":
            return MedianPruner(
                n_startup_trials=5,
                n_warmup_steps=10,
                interval_steps=1
            )
        elif self.pruner_name.lower() == "hyperbandpruner":
            return HyperbandPruner(
                min_resource=1,
                max_resource=100,
                reduction_factor=3
            )
        elif self.pruner_name.lower() == "successiveharvingpruner":
            return SuccessiveHalvingPruner(
                min_resource=1,
                reduction_factor=4,
                min_early_stopping_rate=0
            )
        else:
            logger.warning(f"Unknown pruner: {self.pruner_name}, using MedianPruner")
            return MedianPruner()
    
    def _setup_mlflow_integration(self):
        """Setup MLflow integration for Optuna"""
        try:
            self.mlflow_manager = MLflowManager(
                experiment_name=f"optuna_{self.study_name}"
            )
            logger.info("MLflow integration setup complete")
        except Exception as e:
            logger.error(f"Failed to setup MLflow integration: {e}")
    
    def suggest_hyperparameters(self, trial: optuna.Trial) -> Dict[str, Any]:
        """
        Suggest hyperparameters based on search space configuration
        
        Args:
            trial: Optuna trial object
            
        Returns:
            Dictionary of suggested hyperparameters
        """
        params = {}
        
        for param_name, config in self.search_spaces.items():
            param_type = config['type']
            
            if param_type == 'uniform':
                params[param_name] = trial.suggest_uniform(
                    param_name, config['low'], config['high']
                )
            elif param_type == 'loguniform':
                params[param_name] = trial.suggest_loguniform(
                    param_name, config['low'], config['high']
                )
            elif param_type == 'int':
                params[param_name] = trial.suggest_int(
                    param_name, config['low'], config['high'], 
                    step=config.get('step', 1)
                )
            elif param_type == 'categorical':
                params[param_name] = trial.suggest_categorical(
                    param_name, config['choices']
                )
            elif param_type == 'discrete_uniform':
                params[param_name] = trial.suggest_discrete_uniform(
                    param_name, config['low'], config['high'], config['q']
                )
            else:
                logger.warning(f"Unknown parameter type: {param_type} for {param_name}")
        
        return params
    
    def optimize(self,
                 objective_function: Callable,
                 n_trials: Optional[int] = None,
                 timeout: Optional[float] = None,
                 n_jobs: int = 1,
                 callbacks: Optional[List[Callable]] = None) -> optuna.Study:
        """
        Run hyperparameter optimization
        
        Args:
            objective_function: Function to optimize
            n_trials: Number of trials to run
            timeout: Timeout in seconds
            n_jobs: Number of parallel jobs
            callbacks: Additional callbacks
            
        Returns:
            Completed study
        """
        try:
            n_trials = n_trials or OPTUNA_CONFIG.n_trials
            n_jobs = n_jobs or OPTUNA_CONFIG.n_jobs
            
            # Setup callbacks
            study_callbacks = []
            if callbacks:
                study_callbacks.extend(callbacks)
            
            # Add MLflow callback
            if self.mlflow_manager:
                mlflow_callback = MLflowCallback(
                    tracking_uri=self.mlflow_manager.tracking_uri,
                    metric_name="objective"
                )
                study_callbacks.append(mlflow_callback)
            
            # Add progress callback
            progress_callback = self._create_progress_callback()
            study_callbacks.append(progress_callback)
            
            logger.info(f"Starting optimization: {n_trials} trials, {n_jobs} jobs")
            
            # Run optimization
            self.study.optimize(
                objective_function,
                n_trials=n_trials,
                timeout=timeout,
                n_jobs=n_jobs,
                callbacks=study_callbacks,
                show_progress_bar=True
            )
            
            logger.info("Optimization completed")
            
            # Log results
            self._log_optimization_results()
            
            return self.study
            
        except Exception as e:
            logger.error(f"Optimization failed: {e}")
            raise
    
    def _create_progress_callback(self) -> Callable:
        """Create progress tracking callback"""
        def progress_callback(study: optuna.Study, trial: optuna.Trial):
            if trial.number % 10 == 0:
                logger.info(f"Trial {trial.number}: Best value = {study.best_value}")
                
                # Log intermediate results to MLflow
                if self.mlflow_manager:
                    with self.mlflow_manager.start_run(
                        run_name=f"optuna_progress_{trial.number}",
                        nested=True
                    ):
                        self.mlflow_manager.log_metrics({
                            "trial_number": trial.number,
                            "best_value": study.best_value,
                            "n_trials": len(study.trials)
                        })
        
        return progress_callback
    
    def _log_optimization_results(self):
        """Log optimization results to MLflow"""
        if not self.mlflow_manager:
            return
        
        try:
            with self.mlflow_manager.start_run(
                run_name=f"optuna_results_{self.study_name}"
            ):
                # Log best parameters and value
                self.mlflow_manager.log_params(self.study.best_params)
                self.mlflow_manager.log_metrics({
                    "best_value": self.study.best_value,
                    "n_trials": len(self.study.trials),
                    "n_complete_trials": len([t for t in self.study.trials if t.state == optuna.trial.TrialState.COMPLETE])
                })
                
                # Generate and log visualizations
                self._generate_visualizations()
                
        except Exception as e:
            logger.error(f"Failed to log optimization results: {e}")
    
    def _generate_visualizations(self):
        """Generate and save optimization visualizations"""
        try:
            # Create visualizations directory
            viz_dir = Path("optuna_visualizations")
            viz_dir.mkdir(exist_ok=True)
            
            # Optimization history
            fig = vis.plot_optimization_history(self.study)
            fig.write_html(viz_dir / "optimization_history.html")
            
            # Parameter importance
            try:
                fig = vis.plot_param_importances(self.study)
                fig.write_html(viz_dir / "param_importances.html")
            except Exception:
                logger.warning("Could not generate parameter importance plot")
            
            # Parallel coordinate plot
            try:
                fig = vis.plot_parallel_coordinate(self.study)
                fig.write_html(viz_dir / "parallel_coordinate.html")
            except Exception:
                logger.warning("Could not generate parallel coordinate plot")
            
            # Slice plot
            try:
                fig = vis.plot_slice(self.study)
                fig.write_html(viz_dir / "slice_plot.html")
            except Exception:
                logger.warning("Could not generate slice plot")
            
            # Log visualizations to MLflow
            if self.mlflow_manager:
                self.mlflow_manager.log_artifacts(str(viz_dir), "optuna_visualizations")
            
            logger.info(f"Generated visualizations in {viz_dir}")
            
        except Exception as e:
            logger.error(f"Failed to generate visualizations: {e}")
    
    def get_best_params(self) -> Dict[str, Any]:
        """Get best hyperparameters"""
        if not self.study.best_params:
            logger.warning("No best parameters available")
            return {}
        
        return self.study.best_params
    
    def get_best_value(self) -> float:
        """Get best objective value"""
        if self.study.best_value is None:
            logger.warning("No best value available")
            return float('inf')
        
        return self.study.best_value
    
    def get_trials_dataframe(self) -> pd.DataFrame:
        """Get trials as pandas DataFrame"""
        return self.study.trials_dataframe()
    
    def prune_trial(self, trial: optuna.Trial, step: int, value: float):
        """
        Prune trial if it's not promising
        
        Args:
            trial: Current trial
            step: Current step/epoch
            value: Current metric value
        """
        trial.report(value, step)
        
        if trial.should_prune():
            raise optuna.TrialPruned()
    
    def save_study(self, filepath: str):
        """Save study to file"""
        try:
            with open(filepath, 'wb') as f:
                pickle.dump(self.study, f)
            logger.info(f"Study saved to {filepath}")
        except Exception as e:
            logger.error(f"Failed to save study: {e}")
    
    def load_study(self, filepath: str):
        """Load study from file"""
        try:
            with open(filepath, 'rb') as f:
                self.study = pickle.load(f)
            logger.info(f"Study loaded from {filepath}")
        except Exception as e:
            logger.error(f"Failed to load study: {e}")
    
    def create_hyperparameter_scheduler(self, 
                                      scheduler_type: str = "cosine",
                                      warmup_steps: int = 0) -> Dict[str, Any]:
        """
        Create hyperparameter scheduler configuration
        
        Args:
            scheduler_type: Type of scheduler ('cosine', 'linear', 'exponential')
            warmup_steps: Number of warmup steps
            
        Returns:
            Scheduler configuration
        """
        scheduler_config = {
            'type': scheduler_type,
            'warmup_steps': warmup_steps
        }
        
        if scheduler_type == "cosine":
            scheduler_config.update({
                'T_max': TRAINING_CONFIG.num_epochs,
                'eta_min': 1e-6
            })
        elif scheduler_type == "exponential":
            scheduler_config.update({
                'gamma': 0.95
            })
        elif scheduler_type == "step":
            scheduler_config.update({
                'step_size': TRAINING_CONFIG.num_epochs // 3,
                'gamma': 0.1
            })
        
        return scheduler_config


class MultiObjectiveOptimizer:
    """
    Multi-objective hyperparameter optimization
    
    Optimizes multiple objectives simultaneously using Pareto efficiency.
    """
    
    def __init__(self, 
                 study_name: str,
                 objectives: List[str],
                 directions: List[str]):
        """
        Initialize multi-objective optimizer
        
        Args:
            study_name: Name of the study
            objectives: List of objective names
            directions: List of optimization directions for each objective
        """
        self.study_name = study_name
        self.objectives = objectives
        self.directions = directions
        
        if len(objectives) != len(directions):
            raise ValueError("Number of objectives must match number of directions")
        
        self.optuna_manager = OptunaManager(
            study_name=study_name,
            direction=directions
        )
    
    def optimize(self,
                 objective_function: Callable,
                 n_trials: int = 100) -> optuna.Study:
        """
        Run multi-objective optimization
        
        Args:
            objective_function: Function that returns tuple of objective values
            n_trials: Number of trials to run
            
        Returns:
            Completed study
        """
        def wrapped_objective(trial: optuna.Trial) -> Tuple[float, ...]:
            params = self.optuna_manager.suggest_hyperparameters(trial)
            objectives = objective_function(trial, params)
            
            if not isinstance(objectives, (list, tuple)):
                objectives = [objectives]
            
            if len(objectives) != len(self.objectives):
                raise ValueError(f"Expected {len(self.objectives)} objectives, got {len(objectives)}")
            
            return tuple(objectives)
        
        return self.optuna_manager.optimize(
            wrapped_objective,
            n_trials=n_trials
        )
    
    def get_pareto_front(self) -> pd.DataFrame:
        """Get Pareto front solutions"""
        trials_df = self.optuna_manager.get_trials_dataframe()
        
        # Filter completed trials
        completed_trials = trials_df[trials_df['state'] == 'COMPLETE']
        
        if len(completed_trials) == 0:
            return pd.DataFrame()
        
        # Extract objective values
        objective_cols = [f'values_{i}' for i in range(len(self.objectives))]
        objective_values = completed_trials[objective_cols].values
        
        # Find Pareto front
        pareto_indices = self._find_pareto_front(objective_values)
        pareto_trials = completed_trials.iloc[pareto_indices]
        
        return pareto_trials
    
    def _find_pareto_front(self, objectives: np.ndarray) -> List[int]:
        """Find Pareto front indices"""
        n_points = objectives.shape[0]
        pareto_indices = []
        
        for i in range(n_points):
            is_pareto = True
            
            for j in range(n_points):
                if i == j:
                    continue
                
                # Check if point j dominates point i
                dominates = True
                for k, direction in enumerate(self.directions):
                    if direction == "minimize":
                        if objectives[j, k] >= objectives[i, k]:
                            dominates = False
                            break
                    else:  # maximize
                        if objectives[j, k] <= objectives[i, k]:
                            dominates = False
                            break
                
                if dominates:
                    is_pareto = False
                    break
            
            if is_pareto:
                pareto_indices.append(i)
        
        return pareto_indices


class HyperparameterScheduler:
    """
    Dynamic hyperparameter scheduling during training
    
    Adjusts hyperparameters based on training progress and performance.
    """
    
    def __init__(self, 
                 scheduler_configs: Dict[str, Dict[str, Any]]):
        """
        Initialize hyperparameter scheduler
        
        Args:
            scheduler_configs: Dictionary of parameter -> scheduler config
        """
        self.scheduler_configs = scheduler_configs
        self.schedulers = {}
        
        # Create schedulers
        for param_name, config in scheduler_configs.items():
            self.schedulers[param_name] = self._create_scheduler(config)
    
    def _create_scheduler(self, config: Dict[str, Any]) -> Callable:
        """Create scheduler function"""
        scheduler_type = config['type']
        
        if scheduler_type == "cosine":
            def cosine_scheduler(step: int, max_steps: int, 
                               initial_value: float, min_value: float = 0.0) -> float:
                return min_value + (initial_value - min_value) * \
                       (1 + np.cos(np.pi * step / max_steps)) / 2
            return cosine_scheduler
            
        elif scheduler_type == "linear":
            def linear_scheduler(step: int, max_steps: int,
                               initial_value: float, final_value: float = 0.0) -> float:
                return initial_value + (final_value - initial_value) * step / max_steps
            return linear_scheduler
            
        elif scheduler_type == "exponential":
            def exponential_scheduler(step: int, max_steps: int,
                                    initial_value: float, gamma: float = 0.95) -> float:
                return initial_value * (gamma ** (step / max_steps))
            return exponential_scheduler
            
        else:
            raise ValueError(f"Unknown scheduler type: {scheduler_type}")
    
    def get_values(self, 
                   step: int, 
                   max_steps: int,
                   initial_values: Dict[str, float]) -> Dict[str, float]:
        """
        Get current hyperparameter values
        
        Args:
            step: Current training step
            max_steps: Maximum training steps
            initial_values: Initial parameter values
            
        Returns:
            Current parameter values
        """
        current_values = {}
        
        for param_name, scheduler in self.schedulers.items():
            if param_name in initial_values:
                config = self.scheduler_configs[param_name]
                initial_value = initial_values[param_name]
                
                if config['type'] == "cosine":
                    current_values[param_name] = scheduler(
                        step, max_steps, initial_value, 
                        config.get('eta_min', 0.0)
                    )
                elif config['type'] == "linear":
                    current_values[param_name] = scheduler(
                        step, max_steps, initial_value,
                        config.get('final_value', 0.0)
                    )
                elif config['type'] == "exponential":
                    current_values[param_name] = scheduler(
                        step, max_steps, initial_value,
                        config.get('gamma', 0.95)
                    )
                else:
                    current_values[param_name] = initial_value
            else:
                current_values[param_name] = initial_values.get(param_name, 0.0)
        
        return current_values


# Global instances
optuna_manager = OptunaManager()


def get_optuna_manager() -> OptunaManager:
    """Get the global Optuna manager instance"""
    return optuna_manager


def create_optimization_objective(training_function: Callable,
                                model_class: nn.Module,
                                dataset,
                                metrics: List[str] = ['loss']) -> Callable:
    """
    Create optimization objective function for Optuna
    
    Args:
        training_function: Function that trains the model
        model_class: Model class to instantiate
        dataset: Training dataset
        metrics: Metrics to optimize
        
    Returns:
        Objective function for Optuna
    """
    def objective(trial: optuna.Trial) -> float:
        # Get hyperparameters
        params = optuna_manager.suggest_hyperparameters(trial)
        
        # Create model with suggested parameters
        model = model_class(**{k: v for k, v in params.items() if k in model_class.__init__.__code__.co_varnames})
        
        # Train model
        results = training_function(model, dataset, params, trial)
        
        # Return primary metric (first in list)
        primary_metric = metrics[0]
        if primary_metric in results:
            return results[primary_metric]
        else:
            raise ValueError(f"Metric {primary_metric} not found in results")
    
    return objective