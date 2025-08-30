"""
SAM2 Configuration for Floor Plan Processing
"""

# SAM2 model configurations
SAM2_CONFIGS = {
    "sam2_hiera_l": {
        "encoder": "hiera_l",
        "features": 144,
        "out_channels": [48, 96, 192, 384],
        "use_multiscale": True,
        "iou_prediction_use_sigmoid": True,
        
        # Mask generation parameters optimized for floor plans
        "points_per_side": 32,
        "points_per_batch": 64,
        "pred_iou_thresh": 0.86,
        "stability_score_thresh": 0.92,
        "stability_score_offset": 1.0,
        "box_nms_thresh": 0.7,
        "crop_n_layers": 1,
        "crop_nms_thresh": 0.7,
        "crop_overlap_ratio": 512 / 1500,
        "crop_n_points_downscale_factor": 2,
        "min_mask_region_area": 100,
        "output_mode": "binary_mask"
    },
    "sam2_hiera_b": {
        "encoder": "hiera_b",
        "features": 112,
        "out_channels": [32, 64, 128, 256],
        "use_multiscale": True,
        "iou_prediction_use_sigmoid": True,
        
        # Lighter configuration for faster processing
        "points_per_side": 24,
        "points_per_batch": 32,
        "pred_iou_thresh": 0.80,
        "stability_score_thresh": 0.88,
        "stability_score_offset": 1.0,
        "box_nms_thresh": 0.7,
        "crop_n_layers": 0,
        "crop_nms_thresh": 0.7,
        "crop_overlap_ratio": 512 / 1500,
        "crop_n_points_downscale_factor": 1,
        "min_mask_region_area": 100,
        "output_mode": "binary_mask"
    },
    "sam2_hiera_s": {
        "encoder": "hiera_s",
        "features": 96,
        "out_channels": [32, 64, 128, 256],
        "use_multiscale": False,
        "iou_prediction_use_sigmoid": True,
        
        # Minimal configuration for quick testing
        "points_per_side": 16,
        "points_per_batch": 16,
        "pred_iou_thresh": 0.75,
        "stability_score_thresh": 0.85,
        "stability_score_offset": 1.0,
        "box_nms_thresh": 0.7,
        "crop_n_layers": 0,
        "crop_nms_thresh": 0.7,
        "crop_overlap_ratio": 512 / 1500,
        "crop_n_points_downscale_factor": 1,
        "min_mask_region_area": 50,
        "output_mode": "binary_mask"
    }
}

# Floor plan specific parameters
FLOOR_PLAN_PARAMS = {
    "expected_room_size_range": (1000, 50000),  # pixels
    "wall_thickness_range": (5, 50),  # pixels
    "door_width_range": (30, 100),  # pixels
    "window_width_range": (50, 200),  # pixels
    
    # Classification thresholds
    "room_area_threshold": 5000,
    "corridor_aspect_ratio": 2.5,
    "wall_aspect_ratio": 4.0,
    "opening_area_threshold": 500,
    
    # Processing parameters
    "use_adaptive_threshold": True,
    "denoise_kernel_size": 5,
    "morphology_kernel_size": 3,
    "edge_detection_threshold": 100,
    
    # Scale detection (pixels per meter)
    "default_scale": 100,  # 100 pixels = 1 meter
    "scale_detection_enabled": True,
    "scale_marker_patterns": ["1:100", "1:50", "1:200"],
    
    # Quality control
    "min_confidence_for_auto_approval": 0.85,
    "low_confidence_threshold": 0.70,
    "require_manual_review_threshold": 0.60
}

def get_sam2_config(model_type="sam2_hiera_l"):
    """Get SAM2 configuration for specified model type"""
    if model_type not in SAM2_CONFIGS:
        raise ValueError(f"Unknown SAM2 model type: {model_type}. Available: {list(SAM2_CONFIGS.keys())}")
    
    config = SAM2_CONFIGS[model_type].copy()
    config["floor_plan_params"] = FLOOR_PLAN_PARAMS.copy()
    return config

def get_default_sam2_config():
    """Get default SAM2 configuration (Large model)"""
    return get_sam2_config("sam2_hiera_l")