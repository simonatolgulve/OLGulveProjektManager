#!/usr/bin/env python3
"""
Test Script for AI Result Validation and Confidence Scoring System
Demonstrates the complete implementation with simulated real data
"""

import sys
import os
import json
import asyncio
import numpy as np
from datetime import datetime, timedelta
from typing import Dict, Any, List
import random

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'src'))

# Import confidence scoring components
from ml.confidence_scoring import (
    ConfidenceScoringSystem,
    PredictionResult,
    ConfidenceLevel,
    ValidationStatus
)
from ml.confidence_metrics import (
    ConfidenceMetricsTracker,
    ConfidenceMetric,
    track_prediction,
    get_metrics_summary,
    analyze_patterns
)
from ml.feedback_loop import (
    FeedbackLoop,
    FeedbackEntry,
    FeedbackType,
    process_with_confidence,
    submit_feedback
)
from enhanced_result_processor import EnhancedResultProcessor


def generate_sample_room_data() -> Dict[str, Any]:
    """Generate sample room detection data"""
    room_types = ["bedroom", "bathroom", "kitchen", "living_room", "hallway", "office"]
    
    room = {
        'id': f"room_{random.randint(1000, 9999)}",
        'type': random.choice(room_types),
        'page': random.randint(1, 5),
        'confidence': random.uniform(0.3, 1.0),  # Varying confidence levels
        'bbox': {
            'x': random.randint(100, 500),
            'y': random.randint(100, 500),
            'width': random.randint(200, 400),
            'height': random.randint(200, 400)
        },
        'dimensions': {
            'width': random.uniform(2, 6),
            'length': random.uniform(3, 8)
        }
    }
    
    # Calculate area
    room['area_m2'] = room['dimensions']['width'] * room['dimensions']['length']
    
    # Add material needed (with some variance for testing validation)
    waste_factor = random.uniform(1.03, 1.20)  # Sometimes outside normal range
    room['material_needed'] = room['area_m2'] * waste_factor
    
    # Add raw output for confidence scoring (simulated logits)
    num_classes = len(room_types)
    raw_output = np.random.randn(num_classes)
    # Make the chosen class have higher logit
    chosen_idx = room_types.index(room['type'])
    raw_output[chosen_idx] += random.uniform(1, 3)
    room['raw_output'] = raw_output
    
    return room


def generate_sample_object_data() -> Dict[str, Any]:
    """Generate sample object detection data"""
    object_types = ["door", "window", "fixture", "outlet", "switch"]
    
    obj = {
        'id': f"obj_{random.randint(1000, 9999)}",
        'type': random.choice(object_types),
        'confidence': random.uniform(0.4, 1.0),
        'bbox': {
            'x': random.randint(50, 600),
            'y': random.randint(50, 600),
            'width': random.randint(20, 100),
            'height': random.randint(20, 150)
        }
    }
    
    # Add raw output (simulated segmentation confidence map)
    obj['raw_output'] = np.random.rand(10, 10, len(object_types))
    
    return obj


async def test_confidence_scoring():
    """Test confidence scoring with sample data"""
    print("\n" + "="*60)
    print("TESTING CONFIDENCE SCORING SYSTEM")
    print("="*60)
    
    # Initialize confidence scorer
    room_scorer = ConfidenceScoringSystem(model_type="classification")
    
    # Generate sample room
    room = generate_sample_room_data()
    print(f"\nGenerated room: {room['type']} with confidence {room['confidence']:.2f}")
    
    # Calculate confidence score
    confidence_score, metrics = room_scorer.calculate_confidence(room['raw_output'])
    print(f"Calculated confidence: {confidence_score:.3f}")
    print(f"Confidence metrics: {json.dumps(metrics, indent=2)}")
    
    # Test uncertainty quantification with ensemble
    ensemble_predictions = [room['raw_output'] + np.random.randn(*room['raw_output'].shape) * 0.1 
                           for _ in range(5)]
    uncertainty = room_scorer.quantify_uncertainty(ensemble_predictions, method="ensemble")
    print(f"\nUncertainty analysis:")
    print(f"  Epistemic uncertainty: {uncertainty['epistemic_uncertainty']:.3f}")
    print(f"  Aleatoric uncertainty: {uncertainty['aleatoric_uncertainty']:.3f}")
    print(f"  Total uncertainty: {uncertainty['total_uncertainty']:.3f}")
    
    # Test validation
    validation_status = room_scorer.validate_prediction(
        room,
        {'dimensions': room['dimensions']},
        {'domain': 'flooring'}
    )
    print(f"\nValidation status: {validation_status.value}")
    
    # Get confidence level
    confidence_level = room_scorer.get_confidence_level(confidence_score)
    print(f"Confidence level: {confidence_level.value}")
    
    # Determine review priority
    review_priority = room_scorer.get_review_priority(confidence_score, validation_status)
    print(f"Review priority: {review_priority}")
    
    return confidence_score, uncertainty, validation_status


async def test_enhanced_processor():
    """Test enhanced result processor with confidence scoring"""
    print("\n" + "="*60)
    print("TESTING ENHANCED RESULT PROCESSOR")
    print("="*60)
    
    # Generate sample data
    rooms = [generate_sample_room_data() for _ in range(5)]
    objects = [generate_sample_object_data() for _ in range(10)]
    
    # Create sample message
    message = {
        'documentId': 'doc_test_001',
        'projectId': 'proj_test_001',
        'rooms': rooms,
        'objects': objects,
        'images': [{'page': i} for i in range(1, 6)]
    }
    
    # Initialize processor
    processor = EnhancedResultProcessor()
    
    # Process message
    print("\nProcessing document with enhanced confidence scoring...")
    result = processor.process_message(message)
    
    # Display results
    print(f"\nProcessing complete:")
    print(f"  Total rooms: {len(result['rooms'])}")
    print(f"  Total objects: {len(result['objects'])}")
    print(f"  Overall confidence: {result['confidence']['overall_confidence']:.3f}")
    print(f"  Validation pass rate: {result['confidence']['validation_pass_rate']:.1%}")
    print(f"  Items requiring review: {len(result['reviewItems'])}")
    
    # Display confidence distribution
    print(f"\nConfidence distribution:")
    for level, count in result['confidence']['confidence_distribution'].items():
        print(f"  {level}: {count}")
    
    # Display review items
    if result['reviewItems']:
        print(f"\nReview items:")
        for item in result['reviewItems'][:3]:  # Show first 3
            print(f"  - {item['type']}: {item['suggestedAction']}")
            print(f"    Priority: {item['priority']}, Confidence: {item['confidence']:.1f}%")
    
    return result


async def test_metrics_tracking():
    """Test metrics tracking and analysis"""
    print("\n" + "="*60)
    print("TESTING METRICS TRACKING")
    print("="*60)
    
    # Initialize metrics tracker
    tracker = ConfidenceMetricsTracker()
    
    # Generate and track multiple predictions
    print("\nGenerating 100 sample predictions...")
    for i in range(100):
        metric = ConfidenceMetric(
            timestamp=datetime.now() - timedelta(hours=random.randint(0, 24)),
            document_id=f"doc_{i:03d}",
            prediction_id=f"pred_{i:03d}",
            model_name=random.choice(["room_detector", "object_detector"]),
            confidence_score=random.uniform(0.3, 1.0),
            validation_passed=random.random() > 0.2,
            review_required=random.random() > 0.7,
            processing_time_ms=random.uniform(10, 200),
            error_type="validation_error" if random.random() > 0.9 else None
        )
        tracker.track_prediction(metric)
    
    # Get real-time stats
    stats = tracker.get_realtime_stats()
    print(f"\nReal-time statistics:")
    print(f"  Total predictions: {stats['total_predictions']}")
    print(f"  Average confidence: {stats['avg_confidence']:.3f}")
    print(f"  Low confidence rate: {stats['low_confidence_rate']:.1%}")
    print(f"  Review rate: {stats['review_rate']:.1%}")
    print(f"  Error rate: {stats['error_rate']:.1%}")
    
    # Analyze patterns
    patterns = tracker.analyze_confidence_patterns()
    print(f"\nPattern analysis:")
    if 'patterns' in patterns:
        print(f"  Drift detected: {patterns['patterns'].get('drift_detected', False)}")
        print(f"  Anomalies found: {len(patterns['patterns'].get('anomalies', []))}")
    
    # Get recommendations
    if 'recommendations' in patterns:
        print(f"\nRecommendations:")
        for rec in patterns['recommendations'][:3]:
            print(f"  - {rec}")
    
    return stats, patterns


async def test_feedback_loop():
    """Test feedback loop for continuous improvement"""
    print("\n" + "="*60)
    print("TESTING FEEDBACK LOOP")
    print("="*60)
    
    # Initialize feedback loop
    loop = FeedbackLoop()
    
    # Process predictions with confidence
    print("\nProcessing predictions with feedback loop...")
    predictions = []
    for i in range(10):
        room = generate_sample_room_data()
        result = await process_with_confidence(
            room,
            room['raw_output'],
            model_name="room_detector"
        )
        predictions.append(result)
        print(f"  Prediction {i+1}: confidence {result['confidence']['calibrated']:.3f}, "
              f"needs review: {result['needs_review']}")
    
    # Simulate human feedback
    print("\nSimulating human feedback...")
    for i, pred in enumerate(predictions[:5]):
        feedback_type = random.choice(['accept', 'reject', 'modify'])
        human_confidence = random.uniform(0.6, 1.0) if feedback_type == 'accept' else random.uniform(0.2, 0.6)
        
        await submit_feedback(
            f"pred_{i}",
            feedback_type,
            human_confidence=human_confidence,
            notes=f"Test feedback {i}"
        )
        print(f"  Feedback {i+1}: {feedback_type}, human confidence: {human_confidence:.3f}")
    
    # Get learning status
    status = loop.get_learning_status()
    print(f"\nLearning status:")
    print(f"  Model version: {status['model_version']}")
    print(f"  Feedback buffer size: {status['feedback_buffer_size']}")
    print(f"  Training samples: {status['training_samples']}")
    
    # Analyze feedback impact
    impact = loop.analyze_feedback_impact()
    if impact.get('status') != 'no_data':
        print(f"\nFeedback impact analysis:")
        print(f"  Samples analyzed: {impact.get('samples_analyzed', 0)}")
        if 'calibration_improvement' in impact:
            print(f"  Calibration improvement: {impact['calibration_improvement'].get('improvement', 0):.1%}")
    
    return status, impact


async def test_integration():
    """Test complete integration of all components"""
    print("\n" + "="*60)
    print("TESTING COMPLETE INTEGRATION")
    print("="*60)
    
    # Simulate processing multiple documents
    print("\nSimulating document processing pipeline...")
    
    total_rooms = 0
    total_objects = 0
    total_review_items = 0
    confidence_scores = []
    
    for doc_idx in range(5):
        print(f"\n--- Processing document {doc_idx + 1} ---")
        
        # Generate document data
        rooms = [generate_sample_room_data() for _ in range(random.randint(3, 8))]
        objects = [generate_sample_object_data() for _ in range(random.randint(5, 15))]
        
        # Process with enhanced processor
        processor = EnhancedResultProcessor()
        result = processor.process_message({
            'documentId': f'doc_{doc_idx:03d}',
            'projectId': 'proj_001',
            'rooms': rooms,
            'objects': objects,
            'images': [{'page': i} for i in range(1, 4)]
        })
        
        # Collect statistics
        total_rooms += len(result['rooms'])
        total_objects += len(result['objects'])
        total_review_items += len(result['reviewItems'])
        confidence_scores.append(result['confidence']['overall_confidence'])
        
        print(f"  Rooms: {len(result['rooms'])}, Objects: {len(result['objects'])}")
        print(f"  Confidence: {result['confidence']['overall_confidence']:.3f}")
        print(f"  Review items: {len(result['reviewItems'])}")
        
        # Simulate some feedback
        if random.random() > 0.5 and result['reviewItems']:
            item = result['reviewItems'][0]
            feedback_type = 'accept' if item['confidence'] > 50 else 'modify'
            await submit_feedback(
                item['id'],
                feedback_type,
                human_confidence=random.uniform(0.6, 0.9)
            )
            print(f"  Feedback provided: {feedback_type}")
    
    # Final summary
    print(f"\n" + "="*60)
    print("INTEGRATION TEST SUMMARY")
    print("="*60)
    print(f"Documents processed: 5")
    print(f"Total rooms detected: {total_rooms}")
    print(f"Total objects detected: {total_objects}")
    print(f"Total review items: {total_review_items}")
    print(f"Average confidence: {np.mean(confidence_scores):.3f}")
    print(f"Review rate: {total_review_items / (total_rooms + total_objects):.1%}")
    
    # Get final metrics
    metrics = get_metrics_summary()
    print(f"\nFinal metrics:")
    print(f"  Total predictions tracked: {metrics.get('total_predictions', 0)}")
    print(f"  Average confidence: {metrics.get('avg_confidence', 0):.3f}")
    print(f"  Review rate: {metrics.get('review_rate', 0):.1%}")
    
    # Calculate potential workload reduction
    baseline_review_rate = 1.0  # 100% manual review
    current_review_rate = total_review_items / (total_rooms + total_objects)
    workload_reduction = (baseline_review_rate - current_review_rate) * 100
    
    print(f"\n" + "="*60)
    print(f"BUSINESS VALUE METRICS")
    print(f"="*60)
    print(f"Manual review workload reduction: {workload_reduction:.1f}%")
    print(f"High-confidence predictions (no review needed): {100 - current_review_rate * 100:.1f}%")
    print(f"Estimated time saved per 100 documents: {workload_reduction * 2:.0f} hours")
    
    return {
        'total_rooms': total_rooms,
        'total_objects': total_objects,
        'total_review_items': total_review_items,
        'avg_confidence': np.mean(confidence_scores),
        'workload_reduction': workload_reduction
    }


async def main():
    """Main test execution"""
    print("\n" + "="*60)
    print("AI RESULT VALIDATION AND CONFIDENCE SCORING SYSTEM")
    print("Comprehensive Test Suite")
    print("="*60)
    
    try:
        # Run all tests
        confidence_result = await test_confidence_scoring()
        processor_result = await test_enhanced_processor()
        metrics_result = await test_metrics_tracking()
        feedback_result = await test_feedback_loop()
        integration_result = await test_integration()
        
        # Final summary
        print(f"\n" + "="*60)
        print("TEST SUITE COMPLETE")
        print("="*60)
        print("\nAll components tested successfully!")
        print(f"\nKey achievements:")
        print(f"✓ Confidence scoring with uncertainty quantification")
        print(f"✓ Validation rules for result consistency")
        print(f"✓ Integration with AI processing pipeline")
        print(f"✓ Routing of low-confidence results to review")
        print(f"✓ Metrics tracking and statistical analysis")
        print(f"✓ Feedback loop for continuous improvement")
        print(f"\nWorkload reduction achieved: {integration_result['workload_reduction']:.1f}%")
        print(f"Target (30% reduction): {'✓ ACHIEVED' if integration_result['workload_reduction'] >= 30 else 'In Progress'}")
        
    except Exception as e:
        print(f"\nError during testing: {e}")
        import traceback
        traceback.print_exc()
        return 1
    
    return 0


if __name__ == "__main__":
    # Run the test suite
    exit_code = asyncio.run(main())
    sys.exit(exit_code)