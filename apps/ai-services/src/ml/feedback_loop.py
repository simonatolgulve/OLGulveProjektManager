"""
Feedback Loop System for Continuous Confidence Improvement
Learns from human feedback to improve confidence scoring accuracy
"""

import os
import json
import logging
from typing import Dict, List, Any, Optional, Tuple
from datetime import datetime, timedelta
from dataclasses import dataclass, field, asdict
from collections import defaultdict
import numpy as np
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
import joblib
import redis
import asyncio
from enum import Enum

# Import confidence components
from .confidence_scoring import ConfidenceScoringSystem, ConfidenceLevel
from .confidence_metrics import ConfidenceMetricsTracker, track_prediction, record_feedback

logger = logging.getLogger(__name__)


class FeedbackType(Enum):
    """Types of feedback"""
    ACCEPT = "accept"  # Human accepts AI prediction
    REJECT = "reject"  # Human rejects AI prediction
    MODIFY = "modify"  # Human modifies AI prediction
    UNCERTAIN = "uncertain"  # Human is uncertain


@dataclass
class FeedbackEntry:
    """Single feedback entry"""
    feedback_id: str
    prediction_id: str
    document_id: str
    timestamp: datetime
    feedback_type: FeedbackType
    
    # Original prediction
    original_prediction: Any
    original_confidence: float
    original_features: Dict[str, Any]
    
    # Human feedback
    human_prediction: Optional[Any] = None
    human_confidence: Optional[float] = None
    human_notes: Optional[str] = None
    
    # Processing context
    model_name: str = ""
    model_version: str = ""
    processing_time_ms: float = 0
    
    # Derived metrics
    confidence_error: Optional[float] = None
    prediction_correct: Optional[bool] = None


class FeedbackLearner:
    """Learns from feedback to improve confidence scoring"""
    
    def __init__(self, model_type: str = "isotonic"):
        self.model_type = model_type
        self.calibration_model = None
        self.error_predictor = None
        self.feedback_buffer = []
        self.training_data = {
            'features': [],
            'confidences': [],
            'correct': [],
            'human_confidences': []
        }
        
        # Model versioning
        self.model_version = 1
        self.last_training = None
        self.min_feedback_for_training = 100
        
        # Redis for persistence
        self.redis_client = self._init_redis()
    
    def _init_redis(self) -> Optional[redis.Redis]:
        """Initialize Redis connection"""
        try:
            client = redis.Redis(
                host=os.getenv('REDIS_HOST', 'localhost'),
                port=int(os.getenv('REDIS_PORT', 6379)),
                db=3,  # Separate DB for feedback
                decode_responses=False
            )
            client.ping()
            return client
        except Exception as e:
            logger.warning(f"Redis not available for feedback: {e}")
            return None
    
    def add_feedback(self, entry: FeedbackEntry):
        """Add feedback entry and trigger learning if needed"""
        
        # Calculate derived metrics
        if entry.human_confidence is not None:
            entry.confidence_error = abs(entry.original_confidence - entry.human_confidence)
        
        if entry.feedback_type == FeedbackType.ACCEPT:
            entry.prediction_correct = True
        elif entry.feedback_type == FeedbackType.REJECT:
            entry.prediction_correct = False
        else:
            # For MODIFY and UNCERTAIN, compare predictions
            entry.prediction_correct = entry.original_prediction == entry.human_prediction
        
        # Add to buffer
        self.feedback_buffer.append(entry)
        
        # Store in Redis
        if self.redis_client:
            self._store_feedback_redis(entry)
        
        # Add to training data
        self._add_to_training_data(entry)
        
        # Trigger retraining if enough feedback
        if len(self.feedback_buffer) >= self.min_feedback_for_training:
            if not self.last_training or \
               (datetime.now() - self.last_training) > timedelta(hours=1):
                self.retrain_models()
    
    def _store_feedback_redis(self, entry: FeedbackEntry):
        """Store feedback in Redis"""
        try:
            key = f"feedback:{entry.feedback_id}"
            value = json.dumps(asdict(entry), default=str)
            self.redis_client.setex(key, 86400 * 30, value)  # 30 days
            
            # Add to index
            self.redis_client.sadd(f"feedback:index:{entry.document_id}", entry.feedback_id)
        except Exception as e:
            logger.error(f"Failed to store feedback: {e}")
    
    def _add_to_training_data(self, entry: FeedbackEntry):
        """Add entry to training data"""
        
        # Extract features
        features = self._extract_features(entry)
        
        self.training_data['features'].append(features)
        self.training_data['confidences'].append(entry.original_confidence)
        self.training_data['correct'].append(entry.prediction_correct or False)
        
        if entry.human_confidence is not None:
            self.training_data['human_confidences'].append(entry.human_confidence)
        else:
            # Estimate human confidence based on feedback type
            estimated_confidence = self._estimate_human_confidence(entry)
            self.training_data['human_confidences'].append(estimated_confidence)
    
    def _extract_features(self, entry: FeedbackEntry) -> np.ndarray:
        """Extract features for learning"""
        
        features = []
        
        # Basic confidence features
        features.append(entry.original_confidence)
        features.append(entry.original_confidence ** 2)  # Non-linear term
        features.append(np.sqrt(entry.original_confidence))  # Non-linear term
        
        # Model features
        model_features = entry.original_features
        if 'entropy' in model_features:
            features.append(model_features['entropy'])
        else:
            features.append(0)
        
        if 'prediction_margin' in model_features:
            features.append(model_features['prediction_margin'])
        else:
            features.append(0)
        
        # Processing features
        features.append(entry.processing_time_ms / 1000)  # Normalized
        
        # Time features (hour of day, day of week)
        features.append(entry.timestamp.hour / 24)
        features.append(entry.timestamp.weekday() / 7)
        
        return np.array(features)
    
    def _estimate_human_confidence(self, entry: FeedbackEntry) -> float:
        """Estimate human confidence based on feedback type"""
        
        if entry.feedback_type == FeedbackType.ACCEPT:
            # Human agrees, likely high confidence
            return min(1.0, entry.original_confidence * 1.1)
        elif entry.feedback_type == FeedbackType.REJECT:
            # Human disagrees, low confidence in original
            return max(0.0, entry.original_confidence * 0.5)
        elif entry.feedback_type == FeedbackType.MODIFY:
            # Human modified, medium confidence
            return entry.original_confidence * 0.75
        else:  # UNCERTAIN
            # Human uncertain, low confidence
            return 0.5
    
    def retrain_models(self):
        """Retrain calibration and error prediction models"""
        
        if len(self.training_data['features']) < self.min_feedback_for_training:
            logger.info("Not enough feedback for retraining")
            return
        
        logger.info(f"Retraining models with {len(self.training_data['features'])} samples")
        
        # Prepare data
        X = np.array(self.training_data['features'])
        confidences = np.array(self.training_data['confidences'])
        correct = np.array(self.training_data['correct'])
        human_confidences = np.array(self.training_data['human_confidences'])
        
        # Train calibration model
        self._train_calibration_model(confidences, correct)
        
        # Train error predictor
        self._train_error_predictor(X, correct)
        
        # Train confidence adjuster
        self._train_confidence_adjuster(X, confidences, human_confidences)
        
        # Update version and timestamp
        self.model_version += 1
        self.last_training = datetime.now()
        
        # Save models
        self._save_models()
        
        # Clear buffer but keep some recent data
        self.feedback_buffer = self.feedback_buffer[-500:]
        
        logger.info(f"Model retraining complete. Version: {self.model_version}")
    
    def _train_calibration_model(self, confidences: np.ndarray, correct: np.ndarray):
        """Train isotonic regression for calibration"""
        
        if self.model_type == "isotonic":
            self.calibration_model = IsotonicRegression(out_of_bounds='clip')
            self.calibration_model.fit(confidences, correct)
        elif self.model_type == "platt":
            # Platt scaling using logistic regression
            self.calibration_model = LogisticRegression()
            self.calibration_model.fit(confidences.reshape(-1, 1), correct)
        else:
            logger.warning(f"Unknown model type: {self.model_type}")
    
    def _train_error_predictor(self, features: np.ndarray, correct: np.ndarray):
        """Train model to predict likely errors"""
        
        # Use Random Forest for error prediction
        self.error_predictor = RandomForestClassifier(
            n_estimators=100,
            max_depth=10,
            random_state=42
        )
        self.error_predictor.fit(features, correct)
        
        # Log feature importances
        importances = self.error_predictor.feature_importances_
        logger.info(f"Error predictor feature importances: {importances}")
    
    def _train_confidence_adjuster(self, features: np.ndarray, 
                                  original: np.ndarray,
                                  human: np.ndarray):
        """Train model to adjust confidence toward human estimates"""
        
        # This could be a more complex model
        # For now, learn a simple adjustment factor
        adjustment_factors = human / (original + 1e-10)
        self.confidence_adjustment = np.median(adjustment_factors)
        
        logger.info(f"Confidence adjustment factor: {self.confidence_adjustment:.3f}")
    
    def calibrate_confidence(self, confidence: float, features: Optional[np.ndarray] = None) -> float:
        """Apply learned calibration to confidence score"""
        
        if self.calibration_model is None:
            return confidence
        
        if self.model_type == "isotonic":
            calibrated = self.calibration_model.transform([confidence])[0]
        else:  # Platt scaling
            calibrated = self.calibration_model.predict_proba([[confidence]])[0, 1]
        
        # Apply adjustment if available
        if hasattr(self, 'confidence_adjustment'):
            calibrated = calibrated * self.confidence_adjustment
            calibrated = np.clip(calibrated, 0, 1)
        
        return float(calibrated)
    
    def predict_error_likelihood(self, features: np.ndarray) -> float:
        """Predict likelihood of error for given features"""
        
        if self.error_predictor is None:
            return 0.5
        
        # Probability of being correct
        prob_correct = self.error_predictor.predict_proba([features])[0, 1]
        
        # Return probability of error
        return 1 - prob_correct
    
    def _save_models(self):
        """Save trained models to disk"""
        
        model_dir = os.getenv('MODEL_DIR', '/tmp/confidence_models')
        os.makedirs(model_dir, exist_ok=True)
        
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        
        if self.calibration_model:
            joblib.dump(
                self.calibration_model,
                f"{model_dir}/calibration_v{self.model_version}_{timestamp}.pkl"
            )
        
        if self.error_predictor:
            joblib.dump(
                self.error_predictor,
                f"{model_dir}/error_predictor_v{self.model_version}_{timestamp}.pkl"
            )
        
        # Save metadata
        metadata = {
            'version': self.model_version,
            'timestamp': timestamp,
            'training_samples': len(self.training_data['features']),
            'model_type': self.model_type,
            'confidence_adjustment': getattr(self, 'confidence_adjustment', 1.0)
        }
        
        with open(f"{model_dir}/metadata_v{self.model_version}.json", 'w') as f:
            json.dump(metadata, f, indent=2)
    
    def load_models(self, version: Optional[int] = None):
        """Load previously trained models"""
        
        model_dir = os.getenv('MODEL_DIR', '/tmp/confidence_models')
        
        if not os.path.exists(model_dir):
            logger.warning("No saved models found")
            return
        
        # Find latest version if not specified
        if version is None:
            metadata_files = [f for f in os.listdir(model_dir) if f.startswith('metadata_')]
            if metadata_files:
                versions = [int(f.split('_v')[1].split('.')[0]) for f in metadata_files]
                version = max(versions)
        
        if version:
            # Load calibration model
            calibration_files = [f for f in os.listdir(model_dir) 
                                if f.startswith(f'calibration_v{version}')]
            if calibration_files:
                self.calibration_model = joblib.load(f"{model_dir}/{calibration_files[0]}")
            
            # Load error predictor
            error_files = [f for f in os.listdir(model_dir)
                          if f.startswith(f'error_predictor_v{version}')]
            if error_files:
                self.error_predictor = joblib.load(f"{model_dir}/{error_files[0]}")
            
            # Load metadata
            with open(f"{model_dir}/metadata_v{version}.json", 'r') as f:
                metadata = json.load(f)
                self.model_version = metadata['version']
                self.confidence_adjustment = metadata.get('confidence_adjustment', 1.0)
            
            logger.info(f"Loaded models version {version}")


class FeedbackLoop:
    """Complete feedback loop system"""
    
    def __init__(self):
        self.confidence_scorer = ConfidenceScoringSystem()
        self.feedback_learner = FeedbackLearner()
        self.metrics_tracker = ConfidenceMetricsTracker()
        
        # Load existing models if available
        self.feedback_learner.load_models()
    
    async def process_prediction(self, prediction: Dict[str, Any], 
                                raw_output: np.ndarray,
                                model_name: str = "default") -> Dict[str, Any]:
        """Process prediction with confidence scoring and calibration"""
        
        start_time = datetime.now()
        
        # Calculate raw confidence
        raw_confidence, confidence_metrics = self.confidence_scorer.calculate_confidence(
            raw_output
        )
        
        # Extract features for calibration
        features = self._extract_prediction_features(prediction, confidence_metrics)
        
        # Apply learned calibration
        calibrated_confidence = self.feedback_learner.calibrate_confidence(
            raw_confidence, features
        )
        
        # Predict error likelihood
        error_likelihood = self.feedback_learner.predict_error_likelihood(features)
        
        # Determine if review is needed
        needs_review = (
            calibrated_confidence < 0.7 or
            error_likelihood > 0.3 or
            confidence_metrics.get('normalized_entropy', 0) > 0.5
        )
        
        # Track the prediction
        processing_time = (datetime.now() - start_time).total_seconds() * 1000
        track_prediction(
            document_id=prediction.get('document_id', ''),
            prediction_id=prediction.get('id', ''),
            model_name=model_name,
            confidence=calibrated_confidence,
            review_required=needs_review,
            processing_time=processing_time
        )
        
        return {
            'prediction': prediction,
            'confidence': {
                'raw': raw_confidence,
                'calibrated': calibrated_confidence,
                'metrics': confidence_metrics
            },
            'error_likelihood': error_likelihood,
            'needs_review': needs_review,
            'processing_time_ms': processing_time
        }
    
    def _extract_prediction_features(self, prediction: Dict[str, Any],
                                    confidence_metrics: Dict[str, Any]) -> np.ndarray:
        """Extract features from prediction for calibration"""
        
        features = []
        
        # Confidence metrics
        features.append(confidence_metrics.get('max_probability', 0))
        features.append(confidence_metrics.get('entropy', 0))
        features.append(confidence_metrics.get('normalized_entropy', 0))
        features.append(confidence_metrics.get('prediction_margin', 0))
        
        # Prediction-specific features
        if 'area_m2' in prediction:
            features.append(min(prediction['area_m2'] / 100, 1))  # Normalized
        else:
            features.append(0)
        
        # Time features
        now = datetime.now()
        features.append(now.hour / 24)
        features.append(now.weekday() / 7)
        
        return np.array(features)
    
    async def receive_feedback(self, prediction_id: str, feedback_type: str,
                              human_prediction: Optional[Any] = None,
                              human_confidence: Optional[float] = None,
                              notes: Optional[str] = None):
        """Receive and process human feedback"""
        
        # Create feedback entry
        entry = FeedbackEntry(
            feedback_id=f"fb_{datetime.now().strftime('%Y%m%d%H%M%S')}_{prediction_id}",
            prediction_id=prediction_id,
            document_id="",  # Would be retrieved from prediction store
            timestamp=datetime.now(),
            feedback_type=FeedbackType(feedback_type),
            original_prediction={},  # Would be retrieved
            original_confidence=0.0,  # Would be retrieved
            original_features={},  # Would be retrieved
            human_prediction=human_prediction,
            human_confidence=human_confidence,
            human_notes=notes
        )
        
        # Add to learner
        self.feedback_learner.add_feedback(entry)
        
        # Record in metrics
        was_correct = feedback_type == 'accept'
        record_feedback(
            prediction_id,
            was_correct,
            human_confidence or 0.5
        )
        
        return {
            'feedback_id': entry.feedback_id,
            'processed': True,
            'model_version': self.feedback_learner.model_version
        }
    
    def get_learning_status(self) -> Dict[str, Any]:
        """Get current learning status"""
        
        return {
            'model_version': self.feedback_learner.model_version,
            'last_training': self.feedback_learner.last_training,
            'feedback_buffer_size': len(self.feedback_learner.feedback_buffer),
            'training_samples': len(self.feedback_learner.training_data['features']),
            'calibration_available': self.feedback_learner.calibration_model is not None,
            'error_predictor_available': self.feedback_learner.error_predictor is not None,
            'confidence_adjustment': getattr(self.feedback_learner, 'confidence_adjustment', 1.0),
            'metrics': self.metrics_tracker.get_realtime_stats()
        }
    
    def analyze_feedback_impact(self) -> Dict[str, Any]:
        """Analyze the impact of feedback on confidence accuracy"""
        
        if not self.feedback_learner.training_data['confidences']:
            return {'status': 'no_data'}
        
        # Before calibration
        raw_confidences = np.array(self.feedback_learner.training_data['confidences'])
        correct = np.array(self.feedback_learner.training_data['correct'])
        
        # After calibration
        calibrated_confidences = [
            self.feedback_learner.calibrate_confidence(c)
            for c in raw_confidences
        ]
        
        # Calculate improvement metrics
        raw_ece = self._calculate_ece(raw_confidences, correct)
        calibrated_ece = self._calculate_ece(calibrated_confidences, correct)
        
        raw_accuracy = np.mean(correct)
        
        # Confidence-accuracy correlation
        from scipy.stats import pearsonr
        raw_correlation, _ = pearsonr(raw_confidences, correct)
        calibrated_correlation, _ = pearsonr(calibrated_confidences, correct)
        
        return {
            'samples_analyzed': len(raw_confidences),
            'accuracy': raw_accuracy,
            'calibration_improvement': {
                'raw_ece': raw_ece,
                'calibrated_ece': calibrated_ece,
                'improvement': (raw_ece - calibrated_ece) / raw_ece if raw_ece > 0 else 0
            },
            'correlation_improvement': {
                'raw': raw_correlation,
                'calibrated': calibrated_correlation,
                'improvement': calibrated_correlation - raw_correlation
            },
            'confidence_adjustment': getattr(self.feedback_learner, 'confidence_adjustment', 1.0)
        }
    
    def _calculate_ece(self, confidences: np.ndarray, correct: np.ndarray) -> float:
        """Calculate Expected Calibration Error"""
        
        n_bins = 10
        bin_boundaries = np.linspace(0, 1, n_bins + 1)
        
        ece = 0
        for i in range(n_bins):
            bin_mask = (confidences >= bin_boundaries[i]) & (confidences < bin_boundaries[i + 1])
            if np.sum(bin_mask) > 0:
                bin_acc = np.mean(correct[bin_mask])
                bin_conf = np.mean(confidences[bin_mask])
                bin_weight = np.sum(bin_mask) / len(confidences)
                ece += bin_weight * abs(bin_acc - bin_conf)
        
        return ece


# Global feedback loop instance
feedback_loop = FeedbackLoop()


async def process_with_confidence(prediction: Dict[str, Any],
                                 raw_output: np.ndarray,
                                 model_name: str = "default") -> Dict[str, Any]:
    """Process prediction with confidence scoring and feedback loop"""
    return await feedback_loop.process_prediction(prediction, raw_output, model_name)


async def submit_feedback(prediction_id: str, feedback_type: str, **kwargs):
    """Submit feedback for a prediction"""
    return await feedback_loop.receive_feedback(prediction_id, feedback_type, **kwargs)