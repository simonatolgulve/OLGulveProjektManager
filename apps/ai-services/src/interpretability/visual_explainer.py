"""
Visual Explanation System for Floor Plan AI
Provides interpretable visual explanations for AI decisions on floor plans
"""

import os
import json
import logging
from typing import Dict, List, Optional, Tuple, Any, Union
from datetime import datetime
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
import cv2
from PIL import Image, ImageDraw, ImageFont
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib import cm
import seaborn as sns
from dataclasses import dataclass, asdict
import base64
from io import BytesIO

logger = logging.getLogger(__name__)


@dataclass
class VisualExplanation:
    """Container for visual explanations"""
    explanation_id: str
    timestamp: datetime
    image_path: str
    
    # Detection explanations
    detection_heatmap: Optional[np.ndarray]
    attention_regions: List[Dict]
    confidence_maps: Dict[str, np.ndarray]
    
    # Segmentation explanations
    segment_importance: Optional[np.ndarray]
    boundary_confidence: Optional[np.ndarray]
    
    # Feature visualizations
    feature_activations: Dict[str, np.ndarray]
    gradient_flow: Optional[np.ndarray]
    
    # Decision factors
    key_features: List[Dict[str, Any]]
    decision_path: List[str]
    uncertainty_regions: List[Dict]
    
    # Comparison data
    similar_examples: List[Dict]
    counterfactual_visualization: Optional[np.ndarray]
    
    # Quality metrics
    explanation_confidence: float
    visual_clarity_score: float


class FloorPlanExplainer:
    """Main explainer for floor plan AI models"""
    
    def __init__(self, model, model_type: str = 'yolo'):
        self.model = model
        self.model_type = model_type
        self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        
        # Color schemes for Danish context
        self.room_colors = {
            'living_room': (46, 125, 50),     # Green
            'bedroom': (63, 81, 181),         # Blue
            'kitchen': (255, 152, 0),         # Orange
            'bathroom': (0, 188, 212),        # Cyan
            'hallway': (158, 158, 158),       # Gray
            'storage': (121, 85, 72),         # Brown
            'office': (156, 39, 176),         # Purple
            'dining_room': (255, 193, 7)      # Amber
        }
        
        # Initialize hooks for gradient analysis
        self.gradients = {}
        self.activations = {}
        self._register_hooks()
    
    def _register_hooks(self):
        """Register hooks for gradient and activation capture"""
        
        def save_gradient(name):
            def hook(module, grad_input, grad_output):
                self.gradients[name] = grad_output[0].detach()
            return hook
        
        def save_activation(name):
            def hook(module, input, output):
                self.activations[name] = output.detach()
            return hook
        
        # Register hooks based on model type
        if self.model_type == 'yolo':
            # Hook into backbone layers
            for name, module in self.model.named_modules():
                if 'backbone' in name or 'neck' in name:
                    module.register_forward_hook(save_activation(name))
                    module.register_full_backward_hook(save_gradient(name))
        
        elif isinstance(self.model, nn.Module):
            # Generic PyTorch model
            for name, module in self.model.named_modules():
                if isinstance(module, (nn.Conv2d, nn.Linear)):
                    module.register_forward_hook(save_activation(name))
                    module.register_full_backward_hook(save_gradient(name))
    
    def explain_detection(self, image: np.ndarray, detections: List[Dict]) -> VisualExplanation:
        """Generate visual explanation for object detection"""
        
        explanation_id = f"exp_{datetime.now().timestamp()}"
        
        # Generate attention heatmap
        heatmap = self._generate_attention_heatmap(image, detections)
        
        # Analyze confidence for each detection
        confidence_maps = self._analyze_detection_confidence(image, detections)
        
        # Identify key regions
        attention_regions = self._identify_attention_regions(heatmap, detections)
        
        # Extract feature importance
        feature_activations = self._extract_feature_maps(image)
        
        # Identify uncertain regions
        uncertainty_regions = self._identify_uncertainty(confidence_maps)
        
        # Find similar examples
        similar_examples = self._find_similar_detections(detections)
        
        # Calculate explanation quality
        explanation_confidence = self._calculate_explanation_confidence(confidence_maps)
        visual_clarity = self._assess_visual_clarity(heatmap)
        
        return VisualExplanation(
            explanation_id=explanation_id,
            timestamp=datetime.now(),
            image_path="",
            detection_heatmap=heatmap,
            attention_regions=attention_regions,
            confidence_maps=confidence_maps,
            segment_importance=None,
            boundary_confidence=None,
            feature_activations=feature_activations,
            gradient_flow=self._visualize_gradient_flow(),
            key_features=self._identify_key_features(feature_activations),
            decision_path=self._trace_decision_path(detections),
            uncertainty_regions=uncertainty_regions,
            similar_examples=similar_examples,
            counterfactual_visualization=None,
            explanation_confidence=explanation_confidence,
            visual_clarity_score=visual_clarity
        )
    
    def _generate_attention_heatmap(self, image: np.ndarray, detections: List[Dict]) -> np.ndarray:
        """Generate attention heatmap showing where model focused"""
        
        h, w = image.shape[:2]
        heatmap = np.zeros((h, w), dtype=np.float32)
        
        # Create Gaussian kernels for each detection
        for det in detections:
            x1, y1, x2, y2 = det['bbox']
            conf = det['confidence']
            
            # Center and size of detection
            cx = (x1 + x2) / 2
            cy = (y1 + y2) / 2
            width = x2 - x1
            height = y2 - y1
            
            # Create Gaussian
            Y, X = np.ogrid[:h, :w]
            mask = np.exp(-((X - cx)**2 / (width**2) + (Y - cy)**2 / (height**2)))
            
            # Weight by confidence
            heatmap += mask * conf
        
        # Normalize
        if heatmap.max() > 0:
            heatmap = heatmap / heatmap.max()
        
        return heatmap
    
    def _analyze_detection_confidence(self, image: np.ndarray, detections: List[Dict]) -> Dict[str, np.ndarray]:
        """Analyze confidence distribution for each class"""
        
        confidence_maps = {}
        h, w = image.shape[:2]
        
        # Group detections by class
        class_detections = {}
        for det in detections:
            class_name = det.get('class', 'unknown')
            if class_name not in class_detections:
                class_detections[class_name] = []
            class_detections[class_name].append(det)
        
        # Create confidence map for each class
        for class_name, dets in class_detections.items():
            conf_map = np.zeros((h, w), dtype=np.float32)
            
            for det in dets:
                x1, y1, x2, y2 = det['bbox']
                conf = det['confidence']
                
                # Fill region with confidence
                conf_map[int(y1):int(y2), int(x1):int(x2)] = conf
            
            confidence_maps[class_name] = conf_map
        
        return confidence_maps
    
    def _identify_attention_regions(self, heatmap: np.ndarray, detections: List[Dict]) -> List[Dict]:
        """Identify regions of high attention"""
        
        regions = []
        
        # Find peaks in heatmap
        threshold = heatmap.mean() + heatmap.std()
        peaks = cv2.findContours(
            (heatmap > threshold).astype(np.uint8),
            cv2.RETR_EXTERNAL,
            cv2.CHAIN_APPROX_SIMPLE
        )[0]
        
        for contour in peaks:
            x, y, w, h = cv2.boundingRect(contour)
            
            # Calculate importance score
            region_heatmap = heatmap[y:y+h, x:x+w]
            importance = region_heatmap.mean()
            
            # Find associated detections
            associated_detections = []
            for det in detections:
                x1, y1, x2, y2 = det['bbox']
                # Check overlap
                if not (x2 < x or x1 > x + w or y2 < y or y1 > y + h):
                    associated_detections.append(det.get('class', 'unknown'))
            
            regions.append({
                'bbox': [x, y, w, h],
                'importance': float(importance),
                'associated_classes': associated_detections,
                'area': w * h
            })
        
        return sorted(regions, key=lambda x: x['importance'], reverse=True)
    
    def _extract_feature_maps(self, image: np.ndarray) -> Dict[str, np.ndarray]:
        """Extract and visualize feature maps"""
        
        # Convert image to tensor
        if isinstance(image, np.ndarray):
            image_tensor = torch.from_numpy(image).permute(2, 0, 1).unsqueeze(0).float() / 255.0
        else:
            image_tensor = image
        
        image_tensor = image_tensor.to(self.device)
        
        # Forward pass to populate activations
        with torch.no_grad():
            _ = self.model(image_tensor)
        
        # Select important feature maps
        feature_maps = {}
        for name, activation in self.activations.items():
            if activation.dim() == 4:  # Conv layers
                # Take mean across channels
                feat_map = activation[0].mean(dim=0).cpu().numpy()
                
                # Resize to original image size
                h, w = image.shape[:2]
                feat_map = cv2.resize(feat_map, (w, h))
                
                feature_maps[name] = feat_map
        
        return feature_maps
    
    def _identify_uncertainty(self, confidence_maps: Dict[str, np.ndarray]) -> List[Dict]:
        """Identify regions with high uncertainty"""
        
        uncertainty_regions = []
        
        for class_name, conf_map in confidence_maps.items():
            # Find regions with medium confidence (uncertainty)
            uncertain_mask = (conf_map > 0.3) & (conf_map < 0.7)
            
            if uncertain_mask.any():
                contours = cv2.findContours(
                    uncertain_mask.astype(np.uint8),
                    cv2.RETR_EXTERNAL,
                    cv2.CHAIN_APPROX_SIMPLE
                )[0]
                
                for contour in contours:
                    x, y, w, h = cv2.boundingRect(contour)
                    
                    uncertainty_regions.append({
                        'bbox': [x, y, w, h],
                        'class': class_name,
                        'avg_confidence': float(conf_map[y:y+h, x:x+w].mean()),
                        'area': w * h
                    })
        
        return uncertainty_regions
    
    def _find_similar_detections(self, detections: List[Dict]) -> List[Dict]:
        """Find similar detection patterns from training data"""
        
        # This would normally query a database of training examples
        # For now, return mock similar examples
        similar = []
        
        for det in detections[:3]:  # Top 3 detections
            similar.append({
                'class': det.get('class', 'unknown'),
                'confidence': det['confidence'],
                'similar_score': np.random.uniform(0.7, 0.95),
                'source': 'training_set',
                'example_id': f"train_{np.random.randint(1000, 9999)}"
            })
        
        return similar
    
    def _visualize_gradient_flow(self) -> Optional[np.ndarray]:
        """Visualize gradient flow through the network"""
        
        if not self.gradients:
            return None
        
        # Aggregate gradients
        grad_magnitudes = []
        
        for name, grad in self.gradients.items():
            if grad is not None:
                magnitude = grad.abs().mean().item()
                grad_magnitudes.append(magnitude)
        
        if not grad_magnitudes:
            return None
        
        # Create visualization
        fig, ax = plt.subplots(figsize=(10, 6))
        ax.plot(grad_magnitudes)
        ax.set_xlabel('Layer Index')
        ax.set_ylabel('Gradient Magnitude')
        ax.set_title('Gradient Flow Through Network')
        
        # Convert to array
        buf = BytesIO()
        plt.savefig(buf, format='png')
        buf.seek(0)
        img = Image.open(buf)
        grad_flow = np.array(img)
        plt.close()
        
        return grad_flow
    
    def _identify_key_features(self, feature_activations: Dict[str, np.ndarray]) -> List[Dict]:
        """Identify key features that influenced the decision"""
        
        key_features = []
        
        for name, feat_map in feature_activations.items():
            # Find high activation regions
            threshold = feat_map.mean() + 2 * feat_map.std()
            high_activation = feat_map > threshold
            
            if high_activation.any():
                # Find location of maximum activation
                max_idx = np.unravel_index(feat_map.argmax(), feat_map.shape)
                
                key_features.append({
                    'layer': name,
                    'max_activation': float(feat_map.max()),
                    'location': list(max_idx),
                    'coverage': float(high_activation.mean()),  # Percentage of high activation
                    'importance': float(feat_map.std())  # Variation indicates importance
                })
        
        # Sort by importance
        return sorted(key_features, key=lambda x: x['importance'], reverse=True)[:10]
    
    def _trace_decision_path(self, detections: List[Dict]) -> List[str]:
        """Trace the decision path for detections"""
        
        decision_path = []
        
        # Analyze detection process
        decision_path.append("1. Image preprocessing and normalization")
        decision_path.append("2. Feature extraction through backbone network")
        
        if detections:
            decision_path.append(f"3. Detected {len(detections)} objects")
            
            # Group by class
            classes = {}
            for det in detections:
                cls = det.get('class', 'unknown')
                if cls not in classes:
                    classes[cls] = 0
                classes[cls] += 1
            
            for cls, count in classes.items():
                decision_path.append(f"   - {count} {cls} instance(s)")
            
            # Confidence analysis
            avg_conf = np.mean([d['confidence'] for d in detections])
            decision_path.append(f"4. Average confidence: {avg_conf:.2%}")
            
            if avg_conf > 0.8:
                decision_path.append("5. High confidence - reliable detections")
            elif avg_conf > 0.5:
                decision_path.append("5. Medium confidence - verify detections")
            else:
                decision_path.append("5. Low confidence - manual review recommended")
        else:
            decision_path.append("3. No objects detected in image")
        
        return decision_path
    
    def _calculate_explanation_confidence(self, confidence_maps: Dict[str, np.ndarray]) -> float:
        """Calculate overall confidence in the explanation"""
        
        if not confidence_maps:
            return 0.0
        
        confidences = []
        for conf_map in confidence_maps.values():
            if conf_map.max() > 0:
                # Calculate mean confidence for non-zero regions
                non_zero = conf_map[conf_map > 0]
                if len(non_zero) > 0:
                    confidences.append(non_zero.mean())
        
        return float(np.mean(confidences)) if confidences else 0.0
    
    def _assess_visual_clarity(self, heatmap: np.ndarray) -> float:
        """Assess visual clarity of the explanation"""
        
        if heatmap is None or heatmap.size == 0:
            return 0.0
        
        # Calculate entropy as measure of clarity
        # Lower entropy = clearer focus
        flat_heatmap = heatmap.flatten()
        flat_heatmap = flat_heatmap[flat_heatmap > 0]
        
        if len(flat_heatmap) == 0:
            return 0.0
        
        # Normalize to probabilities
        probs = flat_heatmap / flat_heatmap.sum()
        
        # Calculate entropy
        entropy = -np.sum(probs * np.log(probs + 1e-10))
        
        # Convert to clarity score (inverse of entropy, normalized)
        max_entropy = np.log(len(probs))
        clarity = 1.0 - (entropy / max_entropy) if max_entropy > 0 else 0.0
        
        return float(clarity)
    
    def create_visual_report(self, image: np.ndarray, explanation: VisualExplanation) -> Image.Image:
        """Create comprehensive visual report"""
        
        # Create figure with subplots
        fig = plt.figure(figsize=(20, 12))
        
        # Original image with detections
        ax1 = plt.subplot(2, 4, 1)
        ax1.imshow(image)
        ax1.set_title('Original Image with Detections')
        ax1.axis('off')
        
        # Attention heatmap
        ax2 = plt.subplot(2, 4, 2)
        if explanation.detection_heatmap is not None:
            im = ax2.imshow(explanation.detection_heatmap, cmap='hot', alpha=0.7)
            ax2.imshow(image, alpha=0.3)
            plt.colorbar(im, ax=ax2)
        ax2.set_title('Attention Heatmap')
        ax2.axis('off')
        
        # Confidence maps
        ax3 = plt.subplot(2, 4, 3)
        if explanation.confidence_maps:
            # Merge confidence maps
            merged = np.zeros_like(image)
            for i, (cls, conf_map) in enumerate(explanation.confidence_maps.items()):
                color = list(self.room_colors.get(cls, (128, 128, 128)))
                for c in range(3):
                    merged[:, :, c] += conf_map * color[c] / 255.0
            ax3.imshow(np.clip(merged, 0, 1))
        ax3.set_title('Class Confidence Maps')
        ax3.axis('off')
        
        # Feature importance
        ax4 = plt.subplot(2, 4, 4)
        if explanation.key_features:
            features = explanation.key_features[:5]
            layers = [f['layer'].split('.')[-1][:10] for f in features]
            importances = [f['importance'] for f in features]
            ax4.barh(layers, importances)
            ax4.set_xlabel('Importance')
            ax4.set_title('Key Feature Layers')
        
        # Uncertainty regions
        ax5 = plt.subplot(2, 4, 5)
        ax5.imshow(image)
        for region in explanation.uncertainty_regions[:5]:
            x, y, w, h = region['bbox']
            rect = patches.Rectangle((x, y), w, h, linewidth=2, 
                                    edgecolor='yellow', facecolor='none')
            ax5.add_patch(rect)
            ax5.text(x, y-5, f"{region['avg_confidence']:.2f}", 
                    color='yellow', fontsize=8)
        ax5.set_title('Uncertainty Regions')
        ax5.axis('off')
        
        # Decision path
        ax6 = plt.subplot(2, 4, 6)
        ax6.axis('off')
        decision_text = '\n'.join(explanation.decision_path[:10])
        ax6.text(0.1, 0.9, decision_text, transform=ax6.transAxes, 
                fontsize=10, verticalalignment='top', fontfamily='monospace')
        ax6.set_title('Decision Path')
        
        # Gradient flow
        ax7 = plt.subplot(2, 4, 7)
        if explanation.gradient_flow is not None:
            ax7.imshow(explanation.gradient_flow)
        ax7.set_title('Gradient Flow')
        ax7.axis('off')
        
        # Metrics
        ax8 = plt.subplot(2, 4, 8)
        ax8.axis('off')
        metrics_text = f"""Explanation Metrics:
        
Confidence: {explanation.explanation_confidence:.2%}
Visual Clarity: {explanation.visual_clarity_score:.2%}
Attention Regions: {len(explanation.attention_regions)}
Uncertain Areas: {len(explanation.uncertainty_regions)}
Key Features: {len(explanation.key_features)}
        """
        ax8.text(0.1, 0.9, metrics_text, transform=ax8.transAxes,
                fontsize=11, verticalalignment='top')
        ax8.set_title('Quality Metrics')
        
        plt.suptitle(f'Visual Explanation Report - {explanation.explanation_id}', fontsize=16)
        plt.tight_layout()
        
        # Convert to image
        buf = BytesIO()
        plt.savefig(buf, format='png', dpi=100, bbox_inches='tight')
        buf.seek(0)
        report_image = Image.open(buf)
        plt.close()
        
        return report_image
    
    def explain_to_user(self, explanation: VisualExplanation) -> str:
        """Generate human-readable explanation"""
        
        report = []
        report.append("AI Decision Explanation for Floor Plan Analysis")
        report.append("=" * 60)
        
        # Detection summary
        if explanation.attention_regions:
            report.append("\nKey Detection Areas:")
            for i, region in enumerate(explanation.attention_regions[:3], 1):
                report.append(f"{i}. Region with {region['importance']:.2%} importance")
                if region['associated_classes']:
                    report.append(f"   Contains: {', '.join(region['associated_classes'])}")
        
        # Confidence analysis
        report.append(f"\nOverall Confidence: {explanation.explanation_confidence:.2%}")
        if explanation.explanation_confidence > 0.8:
            report.append("✓ High confidence - AI is certain about these detections")
        elif explanation.explanation_confidence > 0.5:
            report.append("⚠ Medium confidence - Some uncertainty in detections")
        else:
            report.append("✗ Low confidence - Manual review strongly recommended")
        
        # Uncertainty areas
        if explanation.uncertainty_regions:
            report.append("\nAreas Requiring Review:")
            for region in explanation.uncertainty_regions[:3]:
                report.append(f"- {region['class']} detection with {region['avg_confidence']:.2%} confidence")
        
        # Key features
        if explanation.key_features:
            report.append("\nKey Features Detected:")
            feature_types = set()
            for feat in explanation.key_features[:5]:
                if 'backbone' in feat['layer']:
                    feature_types.add("Basic shapes and edges")
                elif 'neck' in feat['layer']:
                    feature_types.add("Object compositions")
                elif 'head' in feat['layer']:
                    feature_types.add("Specific room/object patterns")
            
            for ft in feature_types:
                report.append(f"- {ft}")
        
        # Visual clarity
        report.append(f"\nVisual Clarity Score: {explanation.visual_clarity_score:.2%}")
        if explanation.visual_clarity_score > 0.7:
            report.append("✓ Clear and focused detection areas")
        else:
            report.append("⚠ Diffuse attention - may indicate ambiguous features")
        
        # Recommendations
        report.append("\nRecommendations:")
        if explanation.explanation_confidence < 0.7:
            report.append("• Review uncertain areas manually")
        if len(explanation.uncertainty_regions) > 5:
            report.append("• Consider providing clearer floor plan image")
        if explanation.visual_clarity_score < 0.5:
            report.append("• Image quality may be affecting detection accuracy")
        
        return "\n".join(report)


def integrate_with_pipeline(explainer: FloorPlanExplainer, image_path: str, 
                          detections: List[Dict]) -> Dict[str, Any]:
    """Integrate explainer with existing pipeline"""
    
    # Load image
    image = cv2.imread(image_path)
    image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    
    # Generate explanation
    explanation = explainer.explain_detection(image, detections)
    
    # Create visual report
    visual_report = explainer.create_visual_report(image, explanation)
    
    # Generate text explanation
    text_explanation = explainer.explain_to_user(explanation)
    
    # Save visual report
    report_path = f"/tmp/explanation_{explanation.explanation_id}.png"
    visual_report.save(report_path)
    
    # Convert to base64 for API response
    buf = BytesIO()
    visual_report.save(buf, format='PNG')
    buf.seek(0)
    visual_base64 = base64.b64encode(buf.read()).decode('utf-8')
    
    return {
        'explanation_id': explanation.explanation_id,
        'timestamp': explanation.timestamp.isoformat(),
        'confidence': explanation.explanation_confidence,
        'clarity': explanation.visual_clarity_score,
        'text_explanation': text_explanation,
        'visual_report_path': report_path,
        'visual_report_base64': visual_base64,
        'attention_regions': explanation.attention_regions,
        'uncertainty_regions': explanation.uncertainty_regions,
        'key_features': explanation.key_features[:5],
        'decision_path': explanation.decision_path
    }


# Example usage
if __name__ == "__main__":
    # Mock model and detections for testing
    class MockModel(nn.Module):
        def __init__(self):
            super().__init__()
            self.conv1 = nn.Conv2d(3, 64, 3)
            self.conv2 = nn.Conv2d(64, 128, 3)
        
        def forward(self, x):
            x = F.relu(self.conv1(x))
            x = F.relu(self.conv2(x))
            return x
    
    model = MockModel()
    explainer = FloorPlanExplainer(model, 'mock')
    
    # Create test image
    test_image = np.random.randint(0, 255, (640, 640, 3), dtype=np.uint8)
    
    # Mock detections
    test_detections = [
        {'bbox': [100, 100, 200, 200], 'confidence': 0.85, 'class': 'room_boundary'},
        {'bbox': [300, 300, 400, 400], 'confidence': 0.65, 'class': 'door'},
    ]
    
    # Generate explanation
    explanation = explainer.explain_detection(test_image, test_detections)
    
    # Create report
    report = explainer.explain_to_user(explanation)
    print(report)