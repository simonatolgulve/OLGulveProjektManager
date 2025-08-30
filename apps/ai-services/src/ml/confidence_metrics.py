"""
Confidence Metrics Tracking and Statistical Analysis
Monitors confidence scoring effectiveness and provides insights
"""

import os
import json
import logging
from typing import Dict, List, Any, Optional, Tuple
from datetime import datetime, timedelta
from dataclasses import dataclass, field, asdict
from collections import defaultdict, deque
import numpy as np
import pandas as pd
from scipy import stats
import redis
import asyncio
from enum import Enum

logger = logging.getLogger(__name__)


class MetricType(Enum):
    """Types of metrics tracked"""
    CONFIDENCE_SCORE = "confidence_score"
    VALIDATION_ACCURACY = "validation_accuracy"
    REVIEW_OUTCOME = "review_outcome"
    PROCESSING_TIME = "processing_time"
    ERROR_RATE = "error_rate"
    FEEDBACK_SCORE = "feedback_score"


@dataclass
class ConfidenceMetric:
    """Individual confidence metric"""
    timestamp: datetime
    document_id: str
    prediction_id: str
    model_name: str
    confidence_score: float
    actual_confidence: Optional[float] = None  # After human review
    validation_passed: bool = True
    review_required: bool = False
    review_outcome: Optional[str] = None
    processing_time_ms: float = 0
    error_type: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass 
class MetricsSummary:
    """Summary of confidence metrics over a time period"""
    period_start: datetime
    period_end: datetime
    total_predictions: int
    avg_confidence: float
    min_confidence: float
    max_confidence: float
    std_confidence: float
    validation_pass_rate: float
    review_rate: float
    accuracy_after_review: float
    calibration_error: float
    confidence_distribution: Dict[str, int]
    error_distribution: Dict[str, int]
    processing_stats: Dict[str, float]


class ConfidenceMetricsTracker:
    """Tracks and analyzes confidence scoring metrics"""
    
    def __init__(self, redis_host: str = None, redis_port: int = 6379):
        self.redis_client = self._init_redis(redis_host, redis_port)
        
        # In-memory buffers for real-time metrics
        self.recent_metrics = deque(maxlen=10000)
        self.hourly_summaries = deque(maxlen=168)  # 7 days
        self.daily_summaries = deque(maxlen=90)  # 3 months
        
        # Real-time statistics
        self.current_stats = {
            'total_predictions': 0,
            'total_reviews': 0,
            'total_errors': 0,
            'confidence_sum': 0.0,
            'confidence_squared_sum': 0.0,
            'processing_time_sum': 0.0
        }
        
        # Calibration data
        self.calibration_data = []
        
        # Alert thresholds
        self.alert_thresholds = {
            'low_confidence_rate': 0.3,  # Alert if >30% predictions have low confidence
            'high_error_rate': 0.1,  # Alert if >10% predictions have errors
            'slow_processing': 1000,  # Alert if avg processing > 1000ms
            'calibration_error': 0.15  # Alert if calibration error > 15%
        }
    
    def _init_redis(self, host: str, port: int) -> Optional[redis.Redis]:
        """Initialize Redis connection for persistent storage"""
        try:
            client = redis.Redis(
                host=host or os.getenv('REDIS_HOST', 'localhost'),
                port=int(os.getenv('REDIS_PORT', port)),
                password=os.getenv('REDIS_PASSWORD'),
                decode_responses=False,
                db=2  # Use separate DB for metrics
            )
            client.ping()
            return client
        except Exception as e:
            logger.warning(f"Redis not available for metrics: {e}")
            return None
    
    def track_prediction(self, metric: ConfidenceMetric):
        """Track a single prediction metric"""
        
        # Add to in-memory buffer
        self.recent_metrics.append(metric)
        
        # Update real-time statistics
        self._update_realtime_stats(metric)
        
        # Store in Redis if available
        if self.redis_client:
            self._store_metric_redis(metric)
        
        # Check for alerts
        self._check_alerts()
        
        # Trigger periodic aggregation if needed
        if self.current_stats['total_predictions'] % 100 == 0:
            self._aggregate_metrics()
    
    def _update_realtime_stats(self, metric: ConfidenceMetric):
        """Update real-time statistics"""
        self.current_stats['total_predictions'] += 1
        self.current_stats['confidence_sum'] += metric.confidence_score
        self.current_stats['confidence_squared_sum'] += metric.confidence_score ** 2
        self.current_stats['processing_time_sum'] += metric.processing_time_ms
        
        if metric.review_required:
            self.current_stats['total_reviews'] += 1
        
        if metric.error_type:
            self.current_stats['total_errors'] += 1
    
    def _store_metric_redis(self, metric: ConfidenceMetric):
        """Store metric in Redis for persistence"""
        try:
            key = f"metric:{metric.prediction_id}"
            value = json.dumps(asdict(metric), default=str)
            
            # Store with 30-day expiration
            self.redis_client.setex(key, 86400 * 30, value)
            
            # Add to time-series index
            ts_key = f"metrics:{metric.timestamp.strftime('%Y%m%d')}"
            self.redis_client.sadd(ts_key, metric.prediction_id)
            self.redis_client.expire(ts_key, 86400 * 90)  # 90 days
            
        except Exception as e:
            logger.error(f"Failed to store metric in Redis: {e}")
    
    def record_feedback(self, prediction_id: str, was_correct: bool,
                       human_confidence: float, correction: Optional[Any] = None):
        """Record human feedback on a prediction"""
        
        # Find original metric
        original_metric = None
        for metric in self.recent_metrics:
            if metric.prediction_id == prediction_id:
                original_metric = metric
                break
        
        if original_metric:
            # Update with feedback
            original_metric.actual_confidence = human_confidence
            original_metric.review_outcome = 'CORRECT' if was_correct else 'INCORRECT'
            
            # Add to calibration data
            self.calibration_data.append({
                'predicted': original_metric.confidence_score,
                'actual': human_confidence,
                'correct': was_correct
            })
            
            # Store feedback in Redis
            if self.redis_client:
                feedback_key = f"feedback:{prediction_id}"
                self.redis_client.hset(feedback_key, mapping={
                    'was_correct': int(was_correct),
                    'human_confidence': human_confidence,
                    'correction': json.dumps(correction) if correction else '',
                    'timestamp': datetime.now().isoformat()
                })
        
        # Trigger recalibration if enough feedback
        if len(self.calibration_data) >= 100 and len(self.calibration_data) % 100 == 0:
            self._analyze_calibration()
    
    def get_realtime_stats(self) -> Dict[str, Any]:
        """Get real-time statistics"""
        
        n = self.current_stats['total_predictions']
        if n == 0:
            return {'status': 'no_data'}
        
        # Calculate statistics
        avg_confidence = self.current_stats['confidence_sum'] / n
        variance = (self.current_stats['confidence_squared_sum'] / n) - (avg_confidence ** 2)
        std_confidence = np.sqrt(max(0, variance))
        
        # Recent metrics analysis
        recent = list(self.recent_metrics)[-1000:]  # Last 1000
        if recent:
            recent_confidence = [m.confidence_score for m in recent]
            confidence_trend = self._calculate_trend(recent_confidence)
            
            low_conf_count = sum(1 for m in recent if m.confidence_score < 0.7)
            low_conf_rate = low_conf_count / len(recent)
            
            review_count = sum(1 for m in recent if m.review_required)
            review_rate = review_count / len(recent)
        else:
            confidence_trend = 0
            low_conf_rate = 0
            review_rate = 0
        
        return {
            'total_predictions': n,
            'avg_confidence': avg_confidence,
            'std_confidence': std_confidence,
            'confidence_trend': confidence_trend,
            'low_confidence_rate': low_conf_rate,
            'review_rate': review_rate,
            'error_rate': self.current_stats['total_errors'] / n,
            'avg_processing_time': self.current_stats['processing_time_sum'] / n,
            'total_reviews': self.current_stats['total_reviews'],
            'alerts': self._get_active_alerts(skip_realtime=True)
        }
    
    def _calculate_trend(self, values: List[float]) -> float:
        """Calculate trend in values (-1 to 1)"""
        if len(values) < 2:
            return 0
        
        x = np.arange(len(values))
        slope, _ = np.polyfit(x, values, 1)
        
        # Normalize to -1 to 1 range
        return np.tanh(slope * 100)
    
    def analyze_confidence_patterns(self, 
                                   start_date: Optional[datetime] = None,
                                   end_date: Optional[datetime] = None) -> Dict[str, Any]:
        """Analyze confidence patterns over time"""
        
        # Filter metrics by date range
        if start_date or end_date:
            filtered = [
                m for m in self.recent_metrics
                if (not start_date or m.timestamp >= start_date) and
                   (not end_date or m.timestamp <= end_date)
            ]
        else:
            filtered = list(self.recent_metrics)
        
        if not filtered:
            return {'status': 'no_data'}
        
        # Group by hour for time series analysis
        hourly_groups = defaultdict(list)
        for metric in filtered:
            hour_key = metric.timestamp.strftime('%Y-%m-%d %H:00')
            hourly_groups[hour_key].append(metric.confidence_score)
        
        # Calculate hourly statistics
        hourly_stats = []
        for hour, confidences in sorted(hourly_groups.items()):
            hourly_stats.append({
                'hour': hour,
                'avg_confidence': np.mean(confidences),
                'min_confidence': np.min(confidences),
                'max_confidence': np.max(confidences),
                'count': len(confidences)
            })
        
        # Identify patterns
        patterns = self._identify_patterns(filtered)
        
        # Model-specific analysis
        model_stats = self._analyze_by_model(filtered)
        
        # Error analysis
        error_analysis = self._analyze_errors(filtered)
        
        return {
            'time_series': hourly_stats,
            'patterns': patterns,
            'model_performance': model_stats,
            'error_analysis': error_analysis,
            'recommendations': self._generate_recommendations(patterns, model_stats, error_analysis)
        }
    
    def _identify_patterns(self, metrics: List[ConfidenceMetric]) -> Dict[str, Any]:
        """Identify patterns in confidence scores"""
        
        confidences = [m.confidence_score for m in metrics]
        
        patterns = {
            'daily_pattern': self._detect_daily_pattern(metrics),
            'weekly_pattern': self._detect_weekly_pattern(metrics),
            'drift_detected': self._detect_drift(confidences),
            'anomalies': self._detect_anomalies(confidences),
            'clustering': self._cluster_confidence_levels(confidences)
        }
        
        return patterns
    
    def _detect_daily_pattern(self, metrics: List[ConfidenceMetric]) -> Dict[str, float]:
        """Detect daily patterns in confidence"""
        
        hourly_confidence = defaultdict(list)
        for metric in metrics:
            hour = metric.timestamp.hour
            hourly_confidence[hour].append(metric.confidence_score)
        
        pattern = {}
        for hour in range(24):
            if hour in hourly_confidence:
                pattern[f"{hour:02d}:00"] = np.mean(hourly_confidence[hour])
        
        return pattern
    
    def _detect_weekly_pattern(self, metrics: List[ConfidenceMetric]) -> Dict[str, float]:
        """Detect weekly patterns in confidence"""
        
        daily_confidence = defaultdict(list)
        for metric in metrics:
            day = metric.timestamp.strftime('%A')
            daily_confidence[day].append(metric.confidence_score)
        
        days_order = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
        pattern = {}
        for day in days_order:
            if day in daily_confidence:
                pattern[day] = np.mean(daily_confidence[day])
        
        return pattern
    
    def _detect_drift(self, confidences: List[float]) -> bool:
        """Detect if confidence scores are drifting"""
        
        if len(confidences) < 100:
            return False
        
        # Split into two halves
        mid = len(confidences) // 2
        first_half = confidences[:mid]
        second_half = confidences[mid:]
        
        # Perform t-test
        _, p_value = stats.ttest_ind(first_half, second_half)
        
        # Significant difference indicates drift
        return p_value < 0.05
    
    def _detect_anomalies(self, confidences: List[float]) -> List[int]:
        """Detect anomalous confidence scores"""
        
        if len(confidences) < 10:
            return []
        
        # Use IQR method
        q1 = np.percentile(confidences, 25)
        q3 = np.percentile(confidences, 75)
        iqr = q3 - q1
        
        lower_bound = q1 - 1.5 * iqr
        upper_bound = q3 + 1.5 * iqr
        
        anomalies = [
            i for i, conf in enumerate(confidences)
            if conf < lower_bound or conf > upper_bound
        ]
        
        return anomalies
    
    def _cluster_confidence_levels(self, confidences: List[float]) -> Dict[str, int]:
        """Cluster confidence scores into levels"""
        
        clusters = {
            'very_high': sum(1 for c in confidences if c > 0.95),
            'high': sum(1 for c in confidences if 0.85 <= c <= 0.95),
            'medium': sum(1 for c in confidences if 0.7 <= c < 0.85),
            'low': sum(1 for c in confidences if 0.5 <= c < 0.7),
            'very_low': sum(1 for c in confidences if c < 0.5)
        }
        
        return clusters
    
    def _analyze_by_model(self, metrics: List[ConfidenceMetric]) -> Dict[str, Any]:
        """Analyze confidence by model"""
        
        model_groups = defaultdict(list)
        for metric in metrics:
            model_groups[metric.model_name].append(metric)
        
        model_stats = {}
        for model, model_metrics in model_groups.items():
            confidences = [m.confidence_score for m in model_metrics]
            errors = sum(1 for m in model_metrics if m.error_type)
            
            model_stats[model] = {
                'count': len(model_metrics),
                'avg_confidence': np.mean(confidences),
                'std_confidence': np.std(confidences),
                'error_rate': errors / len(model_metrics),
                'review_rate': sum(1 for m in model_metrics if m.review_required) / len(model_metrics)
            }
        
        return model_stats
    
    def _analyze_errors(self, metrics: List[ConfidenceMetric]) -> Dict[str, Any]:
        """Analyze error patterns"""
        
        error_metrics = [m for m in metrics if m.error_type]
        
        if not error_metrics:
            return {'total_errors': 0}
        
        # Error type distribution
        error_types = defaultdict(int)
        for metric in error_metrics:
            error_types[metric.error_type] += 1
        
        # Confidence distribution for errors
        error_confidences = [m.confidence_score for m in error_metrics]
        
        return {
            'total_errors': len(error_metrics),
            'error_rate': len(error_metrics) / len(metrics),
            'error_types': dict(error_types),
            'avg_confidence_on_error': np.mean(error_confidences),
            'correlation_confidence_error': self._calculate_error_confidence_correlation(metrics)
        }
    
    def _calculate_error_confidence_correlation(self, metrics: List[ConfidenceMetric]) -> float:
        """Calculate correlation between confidence and errors"""
        
        confidences = []
        has_error = []
        
        for metric in metrics:
            confidences.append(metric.confidence_score)
            has_error.append(1 if metric.error_type else 0)
        
        if len(set(has_error)) < 2:  # All errors or no errors
            return 0.0
        
        correlation, _ = stats.pearsonr(confidences, has_error)
        return correlation
    
    def _analyze_calibration(self) -> Dict[str, float]:
        """Analyze calibration quality"""
        
        if not self.calibration_data:
            return {}
        
        predicted = [d['predicted'] for d in self.calibration_data]
        actual = [d['actual'] for d in self.calibration_data]
        correct = [d['correct'] for d in self.calibration_data]
        
        # Expected Calibration Error (ECE)
        ece = self._calculate_ece(predicted, correct)
        
        # Maximum Calibration Error (MCE)
        mce = self._calculate_mce(predicted, correct)
        
        # Reliability diagram data
        reliability = self._calculate_reliability_diagram(predicted, correct)
        
        return {
            'expected_calibration_error': ece,
            'maximum_calibration_error': mce,
            'reliability_diagram': reliability,
            'total_samples': len(self.calibration_data)
        }
    
    def _calculate_ece(self, predicted: List[float], correct: List[bool]) -> float:
        """Calculate Expected Calibration Error"""
        
        n_bins = 10
        bin_boundaries = np.linspace(0, 1, n_bins + 1)
        
        ece = 0
        for i in range(n_bins):
            bin_mask = (predicted >= bin_boundaries[i]) & (predicted < bin_boundaries[i + 1])
            bin_predicted = [p for p, m in zip(predicted, bin_mask) if m]
            bin_correct = [c for c, m in zip(correct, bin_mask) if m]
            
            if bin_predicted:
                bin_accuracy = sum(bin_correct) / len(bin_correct)
                bin_confidence = np.mean(bin_predicted)
                bin_weight = len(bin_predicted) / len(predicted)
                ece += bin_weight * abs(bin_accuracy - bin_confidence)
        
        return ece
    
    def _calculate_mce(self, predicted: List[float], correct: List[bool]) -> float:
        """Calculate Maximum Calibration Error"""
        
        n_bins = 10
        bin_boundaries = np.linspace(0, 1, n_bins + 1)
        
        mce = 0
        for i in range(n_bins):
            bin_mask = (predicted >= bin_boundaries[i]) & (predicted < bin_boundaries[i + 1])
            bin_predicted = [p for p, m in zip(predicted, bin_mask) if m]
            bin_correct = [c for c, m in zip(correct, bin_mask) if m]
            
            if bin_predicted:
                bin_accuracy = sum(bin_correct) / len(bin_correct)
                bin_confidence = np.mean(bin_predicted)
                mce = max(mce, abs(bin_accuracy - bin_confidence))
        
        return mce
    
    def _calculate_reliability_diagram(self, predicted: List[float], 
                                      correct: List[bool]) -> List[Dict[str, float]]:
        """Calculate data for reliability diagram"""
        
        n_bins = 10
        bin_boundaries = np.linspace(0, 1, n_bins + 1)
        
        diagram_data = []
        for i in range(n_bins):
            bin_mask = (predicted >= bin_boundaries[i]) & (predicted < bin_boundaries[i + 1])
            bin_predicted = [p for p, m in zip(predicted, bin_mask) if m]
            bin_correct = [c for c, m in zip(correct, bin_mask) if m]
            
            if bin_predicted:
                diagram_data.append({
                    'confidence': np.mean(bin_predicted),
                    'accuracy': sum(bin_correct) / len(bin_correct),
                    'count': len(bin_predicted)
                })
        
        return diagram_data
    
    def _generate_recommendations(self, patterns: Dict[str, Any],
                                 model_stats: Dict[str, Any],
                                 error_analysis: Dict[str, Any]) -> List[str]:
        """Generate actionable recommendations"""
        
        recommendations = []
        
        # Check for drift
        if patterns.get('drift_detected'):
            recommendations.append("Model drift detected - consider retraining or recalibration")
        
        # Check for poor performing models
        for model, stats in model_stats.items():
            if stats['avg_confidence'] < 0.7:
                recommendations.append(f"Model '{model}' has low average confidence - investigate model quality")
            if stats['error_rate'] > 0.1:
                recommendations.append(f"Model '{model}' has high error rate - review training data and parameters")
        
        # Check calibration
        if self.calibration_data:
            calibration = self._analyze_calibration()
            if calibration.get('expected_calibration_error', 0) > 0.1:
                recommendations.append("High calibration error - implement confidence calibration")
        
        # Check for anomalies
        if len(patterns.get('anomalies', [])) > len(self.recent_metrics) * 0.05:
            recommendations.append("High rate of anomalous confidence scores - investigate data quality")
        
        # Error correlation
        if error_analysis.get('correlation_confidence_error', 0) < -0.3:
            recommendations.append("Low confidence correlates with errors - confidence scoring working well")
        elif error_analysis.get('correlation_confidence_error', 0) > 0.3:
            recommendations.append("High confidence on errors - confidence scoring needs adjustment")
        
        return recommendations
    
    def _check_alerts(self):
        """Check for alert conditions"""
        
        stats = self.get_realtime_stats()
        
        alerts = []
        
        if stats.get('low_confidence_rate', 0) > self.alert_thresholds['low_confidence_rate']:
            alerts.append({
                'type': 'LOW_CONFIDENCE',
                'message': f"Low confidence rate: {stats['low_confidence_rate']:.1%}",
                'severity': 'WARNING'
            })
        
        if stats.get('error_rate', 0) > self.alert_thresholds['high_error_rate']:
            alerts.append({
                'type': 'HIGH_ERROR_RATE',
                'message': f"High error rate: {stats['error_rate']:.1%}",
                'severity': 'ERROR'
            })
        
        if stats.get('avg_processing_time', 0) > self.alert_thresholds['slow_processing']:
            alerts.append({
                'type': 'SLOW_PROCESSING',
                'message': f"Slow processing: {stats['avg_processing_time']:.0f}ms",
                'severity': 'WARNING'
            })
        
        # Log alerts
        for alert in alerts:
            logger.warning(f"ALERT [{alert['severity']}]: {alert['message']}")
    
    def _get_active_alerts(self, skip_realtime=False) -> List[Dict[str, Any]]:
        """Get currently active alerts"""
        
        alerts = []
        
        # Avoid recursion - compute basic stats inline if called from get_realtime_stats
        if skip_realtime:
            # Calculate low confidence rate directly
            recent = list(self.recent_metrics)[-100:]  # Last 100 metrics
            if recent:
                low_conf_rate = sum(1 for m in recent if m.confidence_score < 0.7) / len(recent)
                if low_conf_rate > self.alert_thresholds['low_confidence_rate']:
                    alerts.append({
                        'type': 'LOW_CONFIDENCE',
                        'threshold': self.alert_thresholds['low_confidence_rate'],
                        'current': low_conf_rate
                    })
        
        return alerts
    
    def _aggregate_metrics(self):
        """Aggregate metrics for reporting"""
        
        # This would typically run periodically
        recent = list(self.recent_metrics)[-1000:]
        
        if not recent:
            return
        
        summary = MetricsSummary(
            period_start=recent[0].timestamp,
            period_end=recent[-1].timestamp,
            total_predictions=len(recent),
            avg_confidence=np.mean([m.confidence_score for m in recent]),
            min_confidence=np.min([m.confidence_score for m in recent]),
            max_confidence=np.max([m.confidence_score for m in recent]),
            std_confidence=np.std([m.confidence_score for m in recent]),
            validation_pass_rate=sum(1 for m in recent if m.validation_passed) / len(recent),
            review_rate=sum(1 for m in recent if m.review_required) / len(recent),
            accuracy_after_review=self._calculate_review_accuracy(recent),
            calibration_error=self._analyze_calibration().get('expected_calibration_error', 0),
            confidence_distribution=self._cluster_confidence_levels([m.confidence_score for m in recent]),
            error_distribution=self._get_error_distribution(recent),
            processing_stats=self._get_processing_stats(recent)
        )
        
        # Store summary
        self.hourly_summaries.append(summary)
        
        # Log summary
        logger.info(f"Metrics Summary: {summary.total_predictions} predictions, "
                   f"avg confidence: {summary.avg_confidence:.3f}")
    
    def _calculate_review_accuracy(self, metrics: List[ConfidenceMetric]) -> float:
        """Calculate accuracy after human review"""
        
        reviewed = [m for m in metrics if m.review_outcome]
        if not reviewed:
            return 1.0
        
        correct = sum(1 for m in reviewed if m.review_outcome == 'CORRECT')
        return correct / len(reviewed)
    
    def _get_error_distribution(self, metrics: List[ConfidenceMetric]) -> Dict[str, int]:
        """Get distribution of error types"""
        
        errors = defaultdict(int)
        for metric in metrics:
            if metric.error_type:
                errors[metric.error_type] += 1
        return dict(errors)
    
    def _get_processing_stats(self, metrics: List[ConfidenceMetric]) -> Dict[str, float]:
        """Get processing time statistics"""
        
        times = [m.processing_time_ms for m in metrics]
        
        return {
            'avg': np.mean(times),
            'min': np.min(times),
            'max': np.max(times),
            'p50': np.percentile(times, 50),
            'p95': np.percentile(times, 95),
            'p99': np.percentile(times, 99)
        }
    
    def export_metrics(self, format: str = 'json') -> str:
        """Export metrics for analysis"""
        
        data = {
            'realtime_stats': self.get_realtime_stats(),
            'patterns': self.analyze_confidence_patterns(),
            'calibration': self._analyze_calibration(),
            'hourly_summaries': [asdict(s) for s in self.hourly_summaries],
            'export_timestamp': datetime.now().isoformat()
        }
        
        if format == 'json':
            return json.dumps(data, default=str, indent=2)
        elif format == 'csv':
            # Convert to DataFrame for CSV export
            df = pd.DataFrame([asdict(m) for m in self.recent_metrics])
            return df.to_csv(index=False)
        else:
            raise ValueError(f"Unsupported format: {format}")


# Global metrics tracker instance
metrics_tracker = ConfidenceMetricsTracker()


def track_prediction(document_id: str, prediction_id: str, model_name: str,
                    confidence: float, validation_passed: bool = True,
                    review_required: bool = False, processing_time: float = 0):
    """Convenience function to track a prediction"""
    
    metric = ConfidenceMetric(
        timestamp=datetime.now(),
        document_id=document_id,
        prediction_id=prediction_id,
        model_name=model_name,
        confidence_score=confidence,
        validation_passed=validation_passed,
        review_required=review_required,
        processing_time_ms=processing_time
    )
    
    metrics_tracker.track_prediction(metric)


def record_feedback(prediction_id: str, was_correct: bool, human_confidence: float):
    """Convenience function to record feedback"""
    metrics_tracker.record_feedback(prediction_id, was_correct, human_confidence)


def get_metrics_summary() -> Dict[str, Any]:
    """Get current metrics summary"""
    return metrics_tracker.get_realtime_stats()


def analyze_patterns(start_date: Optional[datetime] = None,
                     end_date: Optional[datetime] = None) -> Dict[str, Any]:
    """Analyze confidence patterns"""
    return metrics_tracker.analyze_confidence_patterns(start_date, end_date)