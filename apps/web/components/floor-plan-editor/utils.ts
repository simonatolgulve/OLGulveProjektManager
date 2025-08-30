import { Point, BoundingBox, RoomData, CanvasUtils } from './types';

/**
 * Utility functions for floor plan editor canvas operations
 */

export const canvasUtils: CanvasUtils = {
  /**
   * Calculate the area of a polygon using the shoelace formula
   */
  calculatePolygonArea: (points: Point[]): number => {
    if (points.length < 3) return 0;
    
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      area += points[i].x * points[j].y;
      area -= points[j].x * points[i].y;
    }
    
    // Convert pixel area to square meters (rough approximation)
    // This would need calibration based on the scale of the floor plan
    const pixelArea = Math.abs(area / 2);
    return pixelArea * 0.01; // Very rough conversion - would need proper scale factor
  },

  /**
   * Calculate the distance between two points
   */
  calculateDistance: (p1: Point, p2: Point): number => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return Math.sqrt(dx * dx + dy * dy);
  },

  /**
   * Check if a point is inside a polygon using ray casting algorithm
   */
  isPointInPolygon: (point: Point, polygon: Point[]): boolean => {
    let inside = false;
    
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x;
      const yi = polygon[i].y;
      const xj = polygon[j].x;
      const yj = polygon[j].y;
      
      if (((yi > point.y) !== (yj > point.y)) &&
          (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    
    return inside;
  },

  /**
   * Get bounding box for a set of points
   */
  getBoundingBox: (points: Point[]): BoundingBox => {
    if (points.length === 0) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    
    let minX = points[0].x;
    let minY = points[0].y;
    let maxX = points[0].x;
    let maxY = points[0].y;
    
    for (let i = 1; i < points.length; i++) {
      minX = Math.min(minX, points[i].x);
      minY = Math.min(minY, points[i].y);
      maxX = Math.max(maxX, points[i].x);
      maxY = Math.max(maxY, points[i].y);
    }
    
    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY
    };
  },

  /**
   * Scale a set of points by a factor
   */
  scalePoints: (points: Point[], scale: number): Point[] => {
    return points.map(point => ({
      x: point.x * scale,
      y: point.y * scale
    }));
  },

  /**
   * Translate a set of points by an offset
   */
  translatePoints: (points: Point[], offset: Point): Point[] => {
    return points.map(point => ({
      x: point.x + offset.x,
      y: point.y + offset.y
    }));
  }
};

/**
 * Generate a unique ID for new objects
 */
export const generateId = (prefix: string = 'item'): string => {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * Convert canvas coordinates to world coordinates
 */
export const canvasToWorld = (
  canvasPoint: Point, 
  canvasPosition: Point, 
  scale: number
): Point => {
  return {
    x: (canvasPoint.x - canvasPosition.x) / scale,
    y: (canvasPoint.y - canvasPosition.y) / scale
  };
};

/**
 * Convert world coordinates to canvas coordinates
 */
export const worldToCanvas = (
  worldPoint: Point, 
  canvasPosition: Point, 
  scale: number
): Point => {
  return {
    x: worldPoint.x * scale + canvasPosition.x,
    y: worldPoint.y * scale + canvasPosition.y
  };
};

/**
 * Snap point to grid if grid is enabled
 */
export const snapToGrid = (point: Point, gridSize: number = 10): Point => {
  return {
    x: Math.round(point.x / gridSize) * gridSize,
    y: Math.round(point.y / gridSize) * gridSize
  };
};

/**
 * Check if two points are close enough to be considered the same
 */
export const arePointsClose = (p1: Point, p2: Point, threshold: number = 5): boolean => {
  return canvasUtils.calculateDistance(p1, p2) <= threshold;
};

/**
 * Find the closest point in a set of points
 */
export const findClosestPoint = (targetPoint: Point, points: Point[]): Point | null => {
  if (points.length === 0) return null;
  
  let closestPoint = points[0];
  let minDistance = canvasUtils.calculateDistance(targetPoint, points[0]);
  
  for (let i = 1; i < points.length; i++) {
    const distance = canvasUtils.calculateDistance(targetPoint, points[i]);
    if (distance < minDistance) {
      minDistance = distance;
      closestPoint = points[i];
    }
  }
  
  return closestPoint;
};

/**
 * Get the center point of a polygon
 */
export const getPolygonCenter = (points: Point[]): Point => {
  if (points.length === 0) return { x: 0, y: 0 };
  
  let centerX = 0;
  let centerY = 0;
  
  for (const point of points) {
    centerX += point.x;
    centerY += point.y;
  }
  
  return {
    x: centerX / points.length,
    y: centerY / points.length
  };
};

/**
 * Validate room data
 */
export const validateRoom = (room: Partial<RoomData>): string[] => {
  const errors: string[] = [];
  
  if (!room.name || room.name.trim() === '') {
    errors.push('Rum navn er påkrævet');
  }
  
  if (!room.type) {
    errors.push('Rum type skal vælges');
  }
  
  if (!room.points || room.points.length < 3) {
    errors.push('Rum skal have mindst 3 punkter');
  }
  
  if (room.area !== undefined && room.area <= 0) {
    errors.push('Rum areal skal være større end 0');
  }
  
  return errors;
};

/**
 * Format area for display
 */
export const formatArea = (area: number, unit: string = 'm²'): string => {
  if (area < 1) {
    return `${(area * 10000).toFixed(0)} cm²`;
  } else if (area < 100) {
    return `${area.toFixed(1)} ${unit}`;
  } else {
    return `${area.toFixed(0)} ${unit}`;
  }
};

/**
 * Format distance for display
 */
export const formatDistance = (distance: number, unit: string = 'm'): string => {
  // Convert pixel distance to meters (would need proper calibration)
  const meters = distance * 0.01; // Very rough conversion
  
  if (meters < 1) {
    return `${(meters * 100).toFixed(0)} cm`;
  } else if (meters < 10) {
    return `${meters.toFixed(2)} ${unit}`;
  } else {
    return `${meters.toFixed(1)} ${unit}`;
  }
};

/**
 * Get contrasting text color for a background color
 */
export const getContrastingTextColor = (backgroundColor: string): string => {
  // Convert hex to RGB
  const hex = backgroundColor.replace('#', '');
  const r = parseInt(hex.substr(0, 2), 16);
  const g = parseInt(hex.substr(2, 2), 16);
  const b = parseInt(hex.substr(4, 2), 16);
  
  // Calculate luminance
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  
  // Return black or white based on luminance
  return luminance > 0.5 ? '#000000' : '#FFFFFF';
};

/**
 * Debounce function for performance optimization
 */
export const debounce = <T extends (...args: any[]) => any>(
  func: T,
  wait: number
): ((...args: Parameters<T>) => void) => {
  let timeout: NodeJS.Timeout;
  
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
};

/**
 * Deep clone an object
 */
export const deepClone = <T>(obj: T): T => {
  return JSON.parse(JSON.stringify(obj));
};

/**
 * Export canvas as image
 */
export const exportCanvasAsImage = async (
  canvas: HTMLCanvasElement, 
  format: 'png' | 'jpeg' = 'png',
  quality: number = 1.0
): Promise<string> => {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (blob) {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      }
    }, `image/${format}`, quality);
  });
};

/**
 * Color utilities
 */
export const colorUtils = {
  /**
   * Add alpha channel to hex color
   */
  hexToRgba: (hex: string, alpha: number = 1): string => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  },

  /**
   * Lighten a hex color
   */
  lightenColor: (hex: string, percent: number): string => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    
    const newR = Math.round(r + (255 - r) * percent / 100);
    const newG = Math.round(g + (255 - g) * percent / 100);
    const newB = Math.round(b + (255 - b) * percent / 100);
    
    return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
  },

  /**
   * Darken a hex color
   */
  darkenColor: (hex: string, percent: number): string => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    
    const newR = Math.round(r * (100 - percent) / 100);
    const newG = Math.round(g * (100 - percent) / 100);
    const newB = Math.round(b * (100 - percent) / 100);
    
    return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
  }
};

/**
 * Keyboard shortcut utilities
 */
export const keyboardUtils = {
  /**
   * Check if key combination matches
   */
  isKeyCombo: (event: KeyboardEvent, combo: string): boolean => {
    const parts = combo.toLowerCase().split('+');
    const key = parts.pop();
    
    const hasCtrl = parts.includes('ctrl') || parts.includes('cmd');
    const hasShift = parts.includes('shift');
    const hasAlt = parts.includes('alt');
    
    return (
      event.key.toLowerCase() === key &&
      event.ctrlKey === hasCtrl &&
      event.metaKey === hasCtrl &&
      event.shiftKey === hasShift &&
      event.altKey === hasAlt
    );
  },

  /**
   * Common keyboard shortcuts
   */
  shortcuts: {
    UNDO: 'ctrl+z',
    REDO: 'ctrl+y',
    DELETE: 'delete',
    ESCAPE: 'escape',
    ENTER: 'enter',
    SAVE: 'ctrl+s',
    ZOOM_IN: 'ctrl+=',
    ZOOM_OUT: 'ctrl+-',
    ZOOM_RESET: 'ctrl+0',
    SELECT_ALL: 'ctrl+a'
  }
};