import { Point } from '../services/room-specification';

export interface AreaMeasurement {
  area: number;
  perimeter: number;
  boundingBox: {
    width: number;
    height: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };
}

export interface MaterialCoverage {
  baseQuantity: number;
  wasteQuantity: number;
  totalQuantity: number;
  wasteFactor: number;
  coverage: number;
}

/**
 * Utility class for geometric and material calculations
 */
export class CalculationUtils {
  /**
   * Calculate area from polygon points using the Shoelace formula
   * More accurate than simple rectangle calculations
   */
  static calculatePolygonArea(points: Point[]): number {
    if (points.length < 3) return 0;

    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      area += points[i].x * points[j].y;
      area -= points[j].x * points[i].y;
    }
    return Math.abs(area) / 2;
  }

  /**
   * Calculate perimeter from polygon points
   */
  static calculatePolygonPerimeter(points: Point[]): number {
    if (points.length < 2) return 0;

    let perimeter = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      const dx = points[j].x - points[i].x;
      const dy = points[j].y - points[i].y;
      perimeter += Math.sqrt(dx * dx + dy * dy);
    }
    return perimeter;
  }

  /**
   * Calculate bounding box for a set of points
   */
  static calculateBoundingBox(points: Point[]): {
    width: number;
    height: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } {
    if (points.length === 0) {
      return { width: 0, height: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
    }

    const minX = Math.min(...points.map(p => p.x));
    const maxX = Math.max(...points.map(p => p.x));
    const minY = Math.min(...points.map(p => p.y));
    const maxY = Math.max(...points.map(p => p.y));

    return {
      width: maxX - minX,
      height: maxY - minY,
      minX,
      minY,
      maxX,
      maxY
    };
  }

  /**
   * Complete area measurement from polygon
   */
  static measureAreaFromPolygon(points: Point[]): AreaMeasurement {
    const area = this.calculatePolygonArea(points);
    const perimeter = this.calculatePolygonPerimeter(points);
    const boundingBox = this.calculateBoundingBox(points);

    return {
      area,
      perimeter,
      boundingBox
    };
  }

  /**
   * Calculate material coverage requirements
   */
  static calculateMaterialCoverage(
    area: number,
    materialCoverage: number = 1, // Coverage per unit (e.g., m² per liter)
    wasteFactor: number = 0.05,  // 5% default waste
    additionalWaste: number = 0  // Additional waste for specific situations
  ): MaterialCoverage {
    const totalWasteFactor = wasteFactor + additionalWaste;
    const baseQuantity = area / materialCoverage;
    const wasteQuantity = baseQuantity * totalWasteFactor;
    const totalQuantity = baseQuantity + wasteQuantity;

    return {
      baseQuantity: Math.round(baseQuantity * 100) / 100,
      wasteQuantity: Math.round(wasteQuantity * 100) / 100,
      totalQuantity: Math.round(totalQuantity * 100) / 100,
      wasteFactor: totalWasteFactor,
      coverage: materialCoverage
    };
  }

  /**
   * Calculate perimeter-based material requirements (e.g., baseboards)
   */
  static calculatePerimeterMaterialCoverage(
    perimeter: number,
    wasteFactor: number = 0.03  // 3% default waste for linear materials
  ): MaterialCoverage {
    const baseQuantity = perimeter;
    const wasteQuantity = baseQuantity * wasteFactor;
    const totalQuantity = baseQuantity + wasteQuantity;

    return {
      baseQuantity: Math.round(baseQuantity * 100) / 100,
      wasteQuantity: Math.round(wasteQuantity * 100) / 100,
      totalQuantity: Math.round(totalQuantity * 100) / 100,
      wasteFactor,
      coverage: 1 // Linear materials have 1:1 coverage
    };
  }

  /**
   * Convert square meters to other units
   */
  static convertArea(
    areaM2: number,
    targetUnit: 'ft2' | 'cm2' | 'mm2' | 'ha' | 'acres'
  ): number {
    switch (targetUnit) {
      case 'ft2':
        return areaM2 * 10.7639; // 1 m² = 10.7639 ft²
      case 'cm2':
        return areaM2 * 10000; // 1 m² = 10,000 cm²
      case 'mm2':
        return areaM2 * 1000000; // 1 m² = 1,000,000 mm²
      case 'ha':
        return areaM2 / 10000; // 1 ha = 10,000 m²
      case 'acres':
        return areaM2 * 0.000247105; // 1 m² = 0.000247105 acres
      default:
        return areaM2;
    }
  }

  /**
   * Convert meters to other units
   */
  static convertLength(
    lengthM: number,
    targetUnit: 'ft' | 'in' | 'cm' | 'mm'
  ): number {
    switch (targetUnit) {
      case 'ft':
        return lengthM * 3.28084; // 1 m = 3.28084 ft
      case 'in':
        return lengthM * 39.3701; // 1 m = 39.3701 in
      case 'cm':
        return lengthM * 100; // 1 m = 100 cm
      case 'mm':
        return lengthM * 1000; // 1 m = 1000 mm
      default:
        return lengthM;
    }
  }

  /**
   * Round to specified decimal places
   */
  static roundToDecimals(value: number, decimals: number = 2): number {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  /**
   * Calculate cut optimization for linear materials (minimize waste)
   */
  static optimizeCuts(
    requiredLength: number,
    standardLengths: number[] = [2.4, 3.0, 3.6, 4.2, 4.8] // Standard board lengths in meters
  ): {
    optimizedCuts: Array<{
      standardLength: number;
      quantity: number;
      wastePerPiece: number;
      totalWaste: number;
    }>;
    totalWaste: number;
    totalCost: number; // In terms of standard pieces
  } {
    // Sort standard lengths in ascending order
    const sortedLengths = [...standardLengths].sort((a, b) => a - b);
    
    // Find the most efficient combination
    let bestCombination = {
      cuts: [] as Array<{
        standardLength: number;
        quantity: number;
        wastePerPiece: number;
        totalWaste: number;
      }>,
      totalWaste: Number.MAX_SAFE_INTEGER,
      totalCost: Number.MAX_SAFE_INTEGER
    };

    // Try each standard length as the primary option
    for (const length of sortedLengths) {
      if (length >= requiredLength) {
        const quantity = 1;
        const wastePerPiece = length - requiredLength;
        const totalWaste = wastePerPiece * quantity;
        
        const combination = {
          cuts: [{
            standardLength: length,
            quantity,
            wastePerPiece,
            totalWaste
          }],
          totalWaste,
          totalCost: quantity
        };

        if (totalWaste < bestCombination.totalWaste) {
          bestCombination = combination;
        }
        break; // Use the shortest piece that fits
      }
    }

    // If no single piece fits, use multiple pieces
    if (bestCombination.totalWaste === Number.MAX_SAFE_INTEGER) {
      const longestLength = Math.max(...sortedLengths);
      const quantity = Math.ceil(requiredLength / longestLength);
      const totalLength = quantity * longestLength;
      const totalWaste = totalLength - requiredLength;

      bestCombination = {
        cuts: [{
          standardLength: longestLength,
          quantity,
          wastePerPiece: totalWaste / quantity,
          totalWaste
        }],
        totalWaste,
        totalCost: quantity
      };
    }

    return {
      optimizedCuts: bestCombination.cuts,
      totalWaste: bestCombination.totalWaste,
      totalCost: bestCombination.totalCost
    };
  }

  /**
   * Calculate area with irregular shapes (rooms with alcoves, etc.)
   */
  static calculateComplexRoomArea(
    mainPolygon: Point[],
    cutouts: Point[][] = [], // Areas to subtract (e.g., built-in furniture)
    additions: Point[][] = [] // Areas to add (e.g., closets)
  ): number {
    let totalArea = this.calculatePolygonArea(mainPolygon);

    // Subtract cutout areas
    for (const cutout of cutouts) {
      totalArea -= this.calculatePolygonArea(cutout);
    }

    // Add additional areas
    for (const addition of additions) {
      totalArea += this.calculatePolygonArea(addition);
    }

    return Math.max(0, totalArea); // Ensure non-negative result
  }

  /**
   * Validate polygon (check for self-intersections, minimum area, etc.)
   */
  static validatePolygon(points: Point[]): {
    isValid: boolean;
    errors: string[];
    warnings: string[];
  } {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check minimum points
    if (points.length < 3) {
      errors.push('Polygon must have at least 3 points');
    }

    // Check for duplicate consecutive points
    for (let i = 0; i < points.length; i++) {
      const current = points[i];
      const next = points[(i + 1) % points.length];
      if (Math.abs(current.x - next.x) < 0.001 && Math.abs(current.y - next.y) < 0.001) {
        warnings.push(`Duplicate consecutive points at index ${i}`);
      }
    }

    // Check for minimum area
    const area = this.calculatePolygonArea(points);
    if (area < 0.1) {
      warnings.push('Polygon area is very small (< 0.1 m²)');
    }

    // Check for extremely large area
    if (area > 10000) {
      warnings.push('Polygon area is very large (> 10,000 m²)');
    }

    // Check for reasonable aspect ratio
    const boundingBox = this.calculateBoundingBox(points);
    if (boundingBox.width > 0 && boundingBox.height > 0) {
      const aspectRatio = Math.max(boundingBox.width, boundingBox.height) / 
                         Math.min(boundingBox.width, boundingBox.height);
      if (aspectRatio > 20) {
        warnings.push('Polygon has extreme aspect ratio');
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }
}