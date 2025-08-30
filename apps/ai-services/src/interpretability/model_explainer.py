"""
Model Interpretability and Explainability System
Implements Grad-CAM, SHAP, LIME, and other interpretability techniques
"""

import os
import json
import logging
from typing import Dict, List, Optional, Tuple, Any, Union
from datetime import datetime
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.autograd import Variable
import cv2
from PIL import Image
import matplotlib.pyplot as plt
import matplotlib.cm as cm
from dataclasses import dataclass, asdict
import shap
import lime
import lime.lime_tabular
import lime.lime_image
from sklearn.tree import DecisionTreeClassifier, export_text
from sklearn.ensemble import RandomForestClassifier
import warnings

logger = logging.getLogger(__name__)


@dataclass
class ExplanationResult:
    """Container for model explanation results"""
    explanation_id: str
    timestamp: datetime
    model_name: str
    prediction: Any
    confidence: float
    
    # Explanation components
    feature_importance: Dict[str, float]
    shap_values: Optional[np.ndarray]
    lime_explanation: Optional[Dict]
    grad_cam_heatmap: Optional[np.ndarray]
    counterfactual_examples: List[Dict]
    decision_rules: List[str]
    
    # Metadata
    explanation_method: str
    processing_time_ms: float
    input_data: Any
    
    # Quality metrics
    fidelity_score: float  # How well explanation matches model
    stability_score: float  # Consistency of explanations
    complexity_score: float  # Simplicity of explanation


class GradCAM:
    """Gradient-weighted Class Activation Mapping for CNN models"""
    
    def __init__(self, model: nn.Module, target_layer: str):
        self.model = model
        self.target_layer = target_layer
        self.gradients = None
        self.activations = None
        
        # Register hooks
        self._register_hooks()
    
    def _register_hooks(self):
        """Register forward and backward hooks"""
        
        def forward_hook(module, input, output):
            self.activations = output.detach()
        
        def backward_hook(module, grad_input, grad_output):
            self.gradients = grad_output[0].detach()
        
        # Find target layer and register hooks
        for name, module in self.model.named_modules():
            if name == self.target_layer:
                module.register_forward_hook(forward_hook)
                module.register_full_backward_hook(backward_hook)
                break
    
    def generate_heatmap(self, input_tensor: torch.Tensor, class_idx: Optional[int] = None) -> np.ndarray:
        """Generate Grad-CAM heatmap for input"""
        
        # Forward pass
        self.model.eval()
        output = self.model(input_tensor)
        
        if class_idx is None:
            class_idx = output.argmax(dim=1).item()
        
        # Zero gradients
        self.model.zero_grad()
        
        # Backward pass for target class
        one_hot = torch.zeros_like(output)
        one_hot[0][class_idx] = 1.0
        output.backward(gradient=one_hot, retain_graph=True)
        
        # Calculate Grad-CAM
        gradients = self.gradients[0].cpu().numpy()
        activations = self.activations[0].cpu().numpy()
        
        # Global average pooling of gradients
        weights = np.mean(gradients, axis=(1, 2))
        
        # Weighted combination of activation maps
        cam = np.zeros(activations.shape[1:], dtype=np.float32)
        for i, w in enumerate(weights):
            cam += w * activations[i]
        
        # ReLU and normalize
        cam = np.maximum(cam, 0)
        if cam.max() > 0:
            cam = cam / cam.max()
        
        return cam
    
    def visualize(self, input_image: np.ndarray, heatmap: np.ndarray, alpha: float = 0.5) -> np.ndarray:
        """Overlay heatmap on original image"""
        
        # Resize heatmap to match image size
        heatmap_resized = cv2.resize(heatmap, (input_image.shape[1], input_image.shape[0]))
        
        # Convert heatmap to RGB
        heatmap_colored = cm.jet(heatmap_resized)[:, :, :3]
        heatmap_colored = (heatmap_colored * 255).astype(np.uint8)
        
        # Overlay on original image
        if len(input_image.shape) == 2:
            input_image = cv2.cvtColor(input_image, cv2.COLOR_GRAY2RGB)
        
        overlay = cv2.addWeighted(input_image, 1 - alpha, heatmap_colored, alpha, 0)
        
        return overlay


class SHAPExplainer:
    """SHAP (SHapley Additive exPlanations) for model interpretability"""
    
    def __init__(self, model, background_data: Optional[np.ndarray] = None):
        self.model = model
        self.background_data = background_data
        self.explainer = None
        self._init_explainer()
    
    def _init_explainer(self):
        """Initialize appropriate SHAP explainer"""
        
        try:
            # Try different explainers based on model type
            if hasattr(self.model, 'predict_proba'):
                # Tree-based model
                if isinstance(self.model, (RandomForestClassifier, DecisionTreeClassifier)):
                    self.explainer = shap.TreeExplainer(self.model)
                else:
                    # Generic model with background data
                    if self.background_data is not None:
                        self.explainer = shap.KernelExplainer(
                            self.model.predict_proba,
                            self.background_data[:100]  # Use subset for efficiency
                        )
            elif isinstance(self.model, nn.Module):
                # PyTorch model
                if self.background_data is not None:
                    self.explainer = shap.DeepExplainer(
                        self.model,
                        torch.tensor(self.background_data[:100], dtype=torch.float32)
                    )
        except Exception as e:
            logger.warning(f"Could not initialize SHAP explainer: {e}")
    
    def explain_prediction(self, input_data: np.ndarray) -> Dict[str, Any]:
        """Generate SHAP explanation for prediction"""
        
        if self.explainer is None:
            return {"error": "SHAP explainer not initialized"}
        
        try:
            # Calculate SHAP values
            if isinstance(input_data, torch.Tensor):
                input_data = input_data.numpy()
            
            shap_values = self.explainer.shap_values(input_data)
            
            # Handle multi-class output
            if isinstance(shap_values, list):
                # Multi-class: take values for predicted class
                prediction = self.model.predict(input_data.reshape(1, -1))[0]
                if hasattr(prediction, '__len__'):
                    pred_class = np.argmax(prediction)
                    shap_values = shap_values[pred_class]
                else:
                    shap_values = shap_values[0]
            
            # Create feature importance dict
            feature_importance = {}
            if hasattr(self.explainer, 'expected_value'):
                base_value = self.explainer.expected_value
                if isinstance(base_value, np.ndarray):
                    base_value = float(base_value[0])
                else:
                    base_value = float(base_value)
            else:
                base_value = 0.0
            
            # Map SHAP values to feature names
            for i, value in enumerate(shap_values.flatten()):
                feature_importance[f"feature_{i}"] = float(value)
            
            return {
                "shap_values": shap_values,
                "base_value": base_value,
                "feature_importance": feature_importance,
                "prediction": self.model.predict(input_data.reshape(1, -1))[0]
            }
        
        except Exception as e:
            logger.error(f"SHAP explanation failed: {e}")
            return {"error": str(e)}
    
    def plot_waterfall(self, shap_values: np.ndarray, feature_names: List[str] = None):
        """Create waterfall plot of SHAP values"""
        
        if feature_names is None:
            feature_names = [f"Feature {i}" for i in range(len(shap_values))]
        
        # Sort features by importance
        indices = np.argsort(np.abs(shap_values))[::-1]
        
        plt.figure(figsize=(10, 6))
        colors = ['red' if x < 0 else 'blue' for x in shap_values[indices]]
        plt.barh(range(len(indices)), shap_values[indices], color=colors)
        plt.yticks(range(len(indices)), [feature_names[i] for i in indices])
        plt.xlabel('SHAP Value')
        plt.title('Feature Contributions to Prediction')
        plt.tight_layout()
        
        return plt.gcf()


class LIMEExplainer:
    """LIME (Local Interpretable Model-agnostic Explanations)"""
    
    def __init__(self, model, mode: str = "tabular"):
        self.model = model
        self.mode = mode
        self.explainer = None
    
    def init_tabular_explainer(self, training_data: np.ndarray, 
                              feature_names: List[str] = None,
                              class_names: List[str] = None):
        """Initialize LIME for tabular data"""
        
        if feature_names is None:
            feature_names = [f"feature_{i}" for i in range(training_data.shape[1])]
        
        self.explainer = lime.lime_tabular.LimeTabularExplainer(
            training_data,
            feature_names=feature_names,
            class_names=class_names,
            mode='classification' if class_names else 'regression'
        )
    
    def init_image_explainer(self):
        """Initialize LIME for image data"""
        self.explainer = lime.lime_image.LimeImageExplainer()
    
    def explain_tabular(self, instance: np.ndarray, num_features: int = 10) -> Dict[str, Any]:
        """Explain tabular data prediction"""
        
        if self.explainer is None:
            return {"error": "LIME explainer not initialized"}
        
        try:
            # Get prediction function
            if hasattr(self.model, 'predict_proba'):
                predict_fn = self.model.predict_proba
            else:
                predict_fn = self.model.predict
            
            # Generate explanation
            exp = self.explainer.explain_instance(
                instance.flatten(),
                predict_fn,
                num_features=num_features
            )
            
            # Extract feature importance
            feature_importance = dict(exp.as_list())
            
            # Get prediction
            prediction = predict_fn(instance.reshape(1, -1))[0]
            
            return {
                "feature_importance": feature_importance,
                "prediction": prediction,
                "local_pred": exp.local_pred,
                "score": exp.score
            }
        
        except Exception as e:
            logger.error(f"LIME explanation failed: {e}")
            return {"error": str(e)}
    
    def explain_image(self, image: np.ndarray, classifier_fn, 
                     num_samples: int = 1000) -> Dict[str, Any]:
        """Explain image prediction"""
        
        if self.explainer is None:
            self.init_image_explainer()
        
        try:
            # Generate explanation
            explanation = self.explainer.explain_instance(
                image,
                classifier_fn,
                top_labels=5,
                hide_color=0,
                num_samples=num_samples
            )
            
            # Get top label
            top_label = explanation.top_labels[0]
            
            # Get image and mask
            temp, mask = explanation.get_image_and_mask(
                top_label,
                positive_only=True,
                num_features=5,
                hide_rest=False
            )
            
            return {
                "top_label": top_label,
                "mask": mask,
                "segments": explanation.segments,
                "local_exp": explanation.local_exp[top_label]
            }
        
        except Exception as e:
            logger.error(f"LIME image explanation failed: {e}")
            return {"error": str(e)}


class CounterfactualGenerator:
    """Generate counterfactual examples for what-if analysis"""
    
    def __init__(self, model, feature_ranges: Dict[str, Tuple[float, float]]):
        self.model = model
        self.feature_ranges = feature_ranges
    
    def generate_counterfactuals(self, original_input: np.ndarray,
                                desired_output: Any,
                                num_examples: int = 5,
                                max_changes: int = 3) -> List[Dict]:
        """Generate counterfactual examples"""
        
        counterfactuals = []
        original_pred = self.model.predict(original_input.reshape(1, -1))[0]
        
        for _ in range(num_examples * 10):  # Try more times than needed
            if len(counterfactuals) >= num_examples:
                break
            
            # Create modified input
            modified = original_input.copy()
            num_changes = np.random.randint(1, min(max_changes + 1, len(modified) + 1))
            changed_features = np.random.choice(len(modified), num_changes, replace=False)
            
            changes = {}
            for idx in changed_features:
                feature_name = f"feature_{idx}"
                if feature_name in self.feature_ranges:
                    min_val, max_val = self.feature_ranges[feature_name]
                else:
                    # Use default range
                    min_val, max_val = modified[idx] * 0.5, modified[idx] * 1.5
                
                new_value = np.random.uniform(min_val, max_val)
                changes[feature_name] = {
                    "original": float(modified[idx]),
                    "new": float(new_value)
                }
                modified[idx] = new_value
            
            # Check if this achieves desired output
            new_pred = self.model.predict(modified.reshape(1, -1))[0]
            
            if self._matches_desired(new_pred, desired_output):
                counterfactuals.append({
                    "changes": changes,
                    "original_prediction": original_pred,
                    "new_prediction": new_pred,
                    "num_changes": num_changes,
                    "modified_input": modified.tolist()
                })
        
        # Sort by number of changes (fewer is better)
        counterfactuals.sort(key=lambda x: x["num_changes"])
        
        return counterfactuals[:num_examples]
    
    def _matches_desired(self, prediction: Any, desired: Any) -> bool:
        """Check if prediction matches desired output"""
        
        if isinstance(prediction, np.ndarray):
            prediction = prediction.argmax()
        if isinstance(desired, np.ndarray):
            desired = desired.argmax()
        
        return prediction == desired
    
    def find_minimal_change(self, original_input: np.ndarray,
                           desired_output: Any) -> Optional[Dict]:
        """Find minimal change to achieve desired output"""
        
        original_pred = self.model.predict(original_input.reshape(1, -1))[0]
        
        # Try changing each feature individually
        minimal_changes = []
        
        for i in range(len(original_input)):
            feature_name = f"feature_{i}"
            if feature_name in self.feature_ranges:
                min_val, max_val = self.feature_ranges[feature_name]
            else:
                min_val, max_val = original_input[i] * 0.5, original_input[i] * 1.5
            
            # Try different values
            for value in np.linspace(min_val, max_val, 20):
                modified = original_input.copy()
                modified[i] = value
                
                new_pred = self.model.predict(modified.reshape(1, -1))[0]
                
                if self._matches_desired(new_pred, desired_output):
                    change_magnitude = abs(value - original_input[i])
                    minimal_changes.append({
                        "feature": feature_name,
                        "original_value": float(original_input[i]),
                        "new_value": float(value),
                        "change_magnitude": float(change_magnitude),
                        "original_prediction": original_pred,
                        "new_prediction": new_pred
                    })
                    break
        
        if minimal_changes:
            # Return the change with smallest magnitude
            return min(minimal_changes, key=lambda x: x["change_magnitude"])
        
        return None


class RuleExtractor:
    """Extract interpretable rules from complex models"""
    
    def __init__(self, model):
        self.model = model
    
    def extract_decision_rules(self, training_data: np.ndarray,
                             training_labels: np.ndarray,
                             max_depth: int = 5) -> List[str]:
        """Extract decision rules using surrogate model"""
        
        # Train a decision tree as surrogate model
        surrogate = DecisionTreeClassifier(max_depth=max_depth)
        
        # Get predictions from original model
        if hasattr(self.model, 'predict'):
            model_predictions = self.model.predict(training_data)
        else:
            # For neural networks
            with torch.no_grad():
                model_predictions = self.model(torch.tensor(training_data, dtype=torch.float32))
                model_predictions = model_predictions.argmax(dim=1).numpy()
        
        # Train surrogate on model predictions
        surrogate.fit(training_data, model_predictions)
        
        # Extract rules
        feature_names = [f"feature_{i}" for i in range(training_data.shape[1])]
        rules_text = export_text(surrogate, feature_names=feature_names)
        
        # Parse rules into list
        rules = []
        for line in rules_text.split('\n'):
            if '|---' in line:
                # Clean up the rule
                rule = line.replace('|---', '').strip()
                if rule:
                    rules.append(rule)
        
        return rules
    
    def extract_feature_interactions(self, data: np.ndarray) -> Dict[str, float]:
        """Extract important feature interactions"""
        
        interactions = {}
        
        # Calculate pairwise interactions (simplified)
        for i in range(data.shape[1]):
            for j in range(i+1, data.shape[1]):
                # Create interaction term
                interaction = data[:, i] * data[:, j]
                
                # Measure importance (correlation with predictions)
                if hasattr(self.model, 'predict'):
                    predictions = self.model.predict(data)
                    if len(predictions.shape) > 1:
                        predictions = predictions[:, 0]
                    
                    correlation = np.corrcoef(interaction, predictions)[0, 1]
                    
                    if abs(correlation) > 0.1:  # Threshold for importance
                        interactions[f"feature_{i}_x_feature_{j}"] = float(correlation)
        
        return interactions


class ModelExplainer:
    """Main class for comprehensive model explanation"""
    
    def __init__(self, model, model_type: str = "classification"):
        self.model = model
        self.model_type = model_type
        
        # Initialize explainers
        self.grad_cam = None
        self.shap_explainer = None
        self.lime_explainer = None
        self.counterfactual_gen = None
        self.rule_extractor = RuleExtractor(model)
    
    def setup_explainers(self, 
                        background_data: Optional[np.ndarray] = None,
                        feature_ranges: Optional[Dict] = None,
                        target_layer: Optional[str] = None):
        """Setup all explainers with necessary data"""
        
        # Setup SHAP
        if background_data is not None:
            self.shap_explainer = SHAPExplainer(self.model, background_data)
        
        # Setup LIME
        self.lime_explainer = LIMEExplainer(self.model)
        if background_data is not None:
            self.lime_explainer.init_tabular_explainer(background_data)
        
        # Setup counterfactual generator
        if feature_ranges:
            self.counterfactual_gen = CounterfactualGenerator(self.model, feature_ranges)
        
        # Setup Grad-CAM for neural networks
        if isinstance(self.model, nn.Module) and target_layer:
            self.grad_cam = GradCAM(self.model, target_layer)
    
    def explain(self, input_data: Union[np.ndarray, torch.Tensor],
               methods: List[str] = None) -> ExplanationResult:
        """Generate comprehensive explanation for prediction"""
        
        start_time = datetime.now()
        
        if methods is None:
            methods = ["shap", "lime", "counterfactual", "rules"]
        
        # Get prediction
        if isinstance(self.model, nn.Module):
            with torch.no_grad():
                if isinstance(input_data, np.ndarray):
                    input_tensor = torch.tensor(input_data, dtype=torch.float32)
                else:
                    input_tensor = input_data
                prediction = self.model(input_tensor.unsqueeze(0) if input_tensor.dim() == 1 else input_tensor)
                prediction = prediction.numpy()
        else:
            if isinstance(input_data, torch.Tensor):
                input_data = input_data.numpy()
            prediction = self.model.predict(input_data.reshape(1, -1))
        
        confidence = float(np.max(prediction))
        
        # Feature importance from different methods
        feature_importance = {}
        shap_values = None
        lime_explanation = None
        grad_cam_heatmap = None
        counterfactuals = []
        rules = []
        
        # SHAP explanation
        if "shap" in methods and self.shap_explainer:
            shap_result = self.shap_explainer.explain_prediction(input_data)
            if "error" not in shap_result:
                shap_values = shap_result.get("shap_values")
                feature_importance.update(shap_result.get("feature_importance", {}))
        
        # LIME explanation
        if "lime" in methods and self.lime_explainer:
            lime_result = self.lime_explainer.explain_tabular(input_data)
            if "error" not in lime_result:
                lime_explanation = lime_result
                # Merge LIME importance
                for feature, importance in lime_result.get("feature_importance", {}).items():
                    if feature in feature_importance:
                        # Average with existing
                        feature_importance[feature] = (feature_importance[feature] + importance) / 2
                    else:
                        feature_importance[feature] = importance
        
        # Grad-CAM for images
        if "gradcam" in methods and self.grad_cam and isinstance(input_data, torch.Tensor):
            if input_data.dim() >= 3:  # Image data
                grad_cam_heatmap = self.grad_cam.generate_heatmap(input_data.unsqueeze(0))
        
        # Counterfactual examples
        if "counterfactual" in methods and self.counterfactual_gen:
            # Find counterfactuals for different class
            desired_class = 1 - np.argmax(prediction)  # Flip to opposite class
            counterfactuals = self.counterfactual_gen.generate_counterfactuals(
                input_data if isinstance(input_data, np.ndarray) else input_data.numpy(),
                desired_class,
                num_examples=3
            )
        
        # Extract rules
        if "rules" in methods:
            # Would need training data for proper rule extraction
            # This is a placeholder
            rules = [
                f"IF feature_0 > {np.mean(input_data):.2f} THEN class = {np.argmax(prediction)}",
                f"ELSE class = {1 - np.argmax(prediction)}"
            ]
        
        # Calculate explanation quality metrics
        fidelity_score = self._calculate_fidelity(input_data, feature_importance)
        stability_score = self._calculate_stability(input_data, methods)
        complexity_score = self._calculate_complexity(feature_importance, rules)
        
        processing_time = (datetime.now() - start_time).total_seconds() * 1000
        
        return ExplanationResult(
            explanation_id=f"exp_{datetime.now().timestamp()}",
            timestamp=datetime.now(),
            model_name=self.model.__class__.__name__,
            prediction=prediction,
            confidence=confidence,
            feature_importance=feature_importance,
            shap_values=shap_values,
            lime_explanation=lime_explanation,
            grad_cam_heatmap=grad_cam_heatmap,
            counterfactual_examples=counterfactuals,
            decision_rules=rules,
            explanation_method=",".join(methods),
            processing_time_ms=processing_time,
            input_data=input_data,
            fidelity_score=fidelity_score,
            stability_score=stability_score,
            complexity_score=complexity_score
        )
    
    def _calculate_fidelity(self, input_data: np.ndarray, 
                          feature_importance: Dict[str, float]) -> float:
        """Calculate how well explanation matches model behavior"""
        
        if not feature_importance:
            return 0.0
        
        # Simplified fidelity: check if important features change prediction
        important_features = sorted(feature_importance.items(), 
                                  key=lambda x: abs(x[1]), 
                                  reverse=True)[:3]
        
        fidelity_scores = []
        for feature_name, importance in important_features:
            # Perturb feature and check prediction change
            feature_idx = int(feature_name.split('_')[-1])
            perturbed = input_data.copy()
            perturbed[feature_idx] *= 0.5  # Reduce by half
            
            # Check if prediction changes
            orig_pred = self.model.predict(input_data.reshape(1, -1))
            new_pred = self.model.predict(perturbed.reshape(1, -1))
            
            # High fidelity if important feature changes prediction
            if abs(importance) > 0.5:
                fidelity = 1.0 if not np.array_equal(orig_pred, new_pred) else 0.5
            else:
                fidelity = 1.0 if np.array_equal(orig_pred, new_pred) else 0.5
            
            fidelity_scores.append(fidelity)
        
        return np.mean(fidelity_scores) if fidelity_scores else 0.5
    
    def _calculate_stability(self, input_data: np.ndarray, methods: List[str]) -> float:
        """Calculate stability of explanations to small perturbations"""
        
        # Generate slightly perturbed inputs
        stability_scores = []
        
        for _ in range(5):
            # Small random perturbation
            noise = np.random.normal(0, 0.01, input_data.shape)
            perturbed = input_data + noise
            
            # Get explanations for both
            orig_exp = self.explain(input_data, methods)
            pert_exp = self.explain(perturbed, methods)
            
            # Compare feature importance
            if orig_exp.feature_importance and pert_exp.feature_importance:
                common_features = set(orig_exp.feature_importance.keys()) & set(pert_exp.feature_importance.keys())
                
                if common_features:
                    diffs = []
                    for feature in common_features:
                        diff = abs(orig_exp.feature_importance[feature] - 
                                 pert_exp.feature_importance[feature])
                        diffs.append(diff)
                    
                    # Stability is inverse of average difference
                    stability = 1.0 - min(np.mean(diffs), 1.0)
                    stability_scores.append(stability)
        
        return np.mean(stability_scores) if stability_scores else 0.5
    
    def _calculate_complexity(self, feature_importance: Dict[str, float],
                            rules: List[str]) -> float:
        """Calculate complexity of explanation (lower is better)"""
        
        complexity_factors = []
        
        # Number of important features (fewer is simpler)
        if feature_importance:
            num_important = sum(1 for v in feature_importance.values() if abs(v) > 0.1)
            feature_complexity = num_important / max(len(feature_importance), 1)
            complexity_factors.append(feature_complexity)
        
        # Number of rules (fewer is simpler)
        if rules:
            rule_complexity = min(len(rules) / 10, 1.0)
            complexity_factors.append(rule_complexity)
        
        # Return inverse for score (higher score = simpler)
        if complexity_factors:
            return 1.0 - np.mean(complexity_factors)
        return 0.5
    
    def generate_report(self, explanation: ExplanationResult) -> str:
        """Generate human-readable explanation report"""
        
        report = []
        report.append(f"Model Explanation Report")
        report.append("=" * 50)
        report.append(f"Timestamp: {explanation.timestamp}")
        report.append(f"Model: {explanation.model_name}")
        report.append(f"Prediction: {explanation.prediction}")
        report.append(f"Confidence: {explanation.confidence:.2%}")
        report.append("")
        
        # Feature importance
        if explanation.feature_importance:
            report.append("Top Important Features:")
            sorted_features = sorted(explanation.feature_importance.items(),
                                   key=lambda x: abs(x[1]),
                                   reverse=True)[:5]
            for feature, importance in sorted_features:
                direction = "increases" if importance > 0 else "decreases"
                report.append(f"  - {feature}: {direction} prediction by {abs(importance):.3f}")
        
        # Decision rules
        if explanation.decision_rules:
            report.append("\nDecision Rules:")
            for rule in explanation.decision_rules[:5]:
                report.append(f"  - {rule}")
        
        # Counterfactuals
        if explanation.counterfactual_examples:
            report.append("\nWhat-If Scenarios:")
            for cf in explanation.counterfactual_examples[:2]:
                report.append(f"  - Change {cf['num_changes']} features:")
                for feature, change in list(cf['changes'].items())[:3]:
                    report.append(f"    * {feature}: {change['original']:.2f} → {change['new']:.2f}")
                report.append(f"    Result: prediction changes to {cf['new_prediction']}")
        
        # Quality metrics
        report.append("\nExplanation Quality:")
        report.append(f"  - Fidelity: {explanation.fidelity_score:.2%}")
        report.append(f"  - Stability: {explanation.stability_score:.2%}")
        report.append(f"  - Simplicity: {explanation.complexity_score:.2%}")
        
        return "\n".join(report)


# Example usage
if __name__ == "__main__":
    # Create a simple model for testing
    from sklearn.datasets import make_classification
    from sklearn.ensemble import RandomForestClassifier
    
    # Generate synthetic data
    X, y = make_classification(n_samples=1000, n_features=10, n_informative=5)
    
    # Train model
    model = RandomForestClassifier(n_estimators=100)
    model.fit(X, y)
    
    # Initialize explainer
    explainer = ModelExplainer(model)
    
    # Setup with background data
    feature_ranges = {f"feature_{i}": (X[:, i].min(), X[:, i].max()) 
                     for i in range(X.shape[1])}
    explainer.setup_explainers(
        background_data=X[:100],
        feature_ranges=feature_ranges
    )
    
    # Explain a prediction
    test_instance = X[0]
    explanation = explainer.explain(test_instance, methods=["shap", "lime", "counterfactual", "rules"])
    
    # Generate report
    report = explainer.generate_report(explanation)
    print(report)