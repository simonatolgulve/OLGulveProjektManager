import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../lib/prisma';
import type { PrismaClient } from '@prisma/client';

export interface Point {
  x: number;
  y: number;
}

export interface MaterialRequirement {
  specType: string;
  material: string;
  quantity: number;
  unitOfMeasure: string;
  unitPrice?: number;
  totalPrice?: number;
  wasteFactor: number;
  coverage?: number;
  pricebookItemId?: string;
}

export interface AreaCalculation {
  area: number;
  perimeter: number;
  adjustedArea: number; // Area with waste factor applied
  adjustedPerimeter: number; // Perimeter with waste factor applied
}

export interface RoomCalculationResult {
  roomId: string;
  calculations: AreaCalculation;
  materialRequirements: MaterialRequirement[];
  lineItems: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    category: string;
    sourceType: string;
    pricebookItemId?: string;
  }>;
}

export class RoomSpecificationService {
  constructor(private prisma: PrismaClient) {}

  /**
   * Calculate area from polygon points using the Shoelace formula
   */
  calculateAreaFromPolygon(points: Point[]): number {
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
  calculatePerimeterFromPolygon(points: Point[]): number {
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
   * Calculate area and perimeter for a room
   */
  async calculateRoomMeasurements(roomId: string): Promise<AreaCalculation> {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: {
        area: true,
        perimeter: true,
        metadata: true
      }
    });

    if (!room) {
      throw new Error('Room not found');
    }

    let area = room.area || 0;
    let perimeter = room.perimeter || 0;

    // If we have polygon data in metadata, calculate from it
    if (room.metadata && typeof room.metadata === 'object' && 
        'polygon' in room.metadata && Array.isArray(room.metadata.polygon)) {
      const polygon = room.metadata.polygon as Point[];
      area = this.calculateAreaFromPolygon(polygon);
      perimeter = this.calculatePerimeterFromPolygon(polygon);

      // Update room with calculated values
      await this.prisma.room.update({
        where: { id: roomId },
        data: {
          area,
          perimeter
        }
      });
    }

    // Apply standard waste factors for different calculation types
    const flooringWasteFactor = 0.05; // 5% for flooring
    const perimeterWasteFactor = 0.03; // 3% for baseboards/trim

    return {
      area,
      perimeter,
      adjustedArea: area * (1 + flooringWasteFactor),
      adjustedPerimeter: perimeter * (1 + perimeterWasteFactor)
    };
  }

  /**
   * Determine material requirements based on room type and calculations
   */
  async determineMaterialRequirements(
    roomId: string,
    calculations: AreaCalculation,
    roomType?: string
  ): Promise<MaterialRequirement[]> {
    const requirements: MaterialRequirement[] = [];

    // Get common materials from pricebook based on room type
    const materials = await this.prisma.pricebookItem.findMany({
      where: {
        isActive: true,
        category: {
          in: this.getCategoriesForRoomType(roomType || 'general')
        }
      },
      orderBy: { category: 'asc' }
    });

    // Flooring requirements (based on area)
    const flooringMaterials = materials.filter(m => 
      ['flooring', 'gulv', 'laminat', 'parket'].some(cat => 
        m.category.toLowerCase().includes(cat)
      )
    );

    if (flooringMaterials.length > 0) {
      // Use the first available flooring material as default
      const flooringMaterial = flooringMaterials[0];
      const coverage = flooringMaterial.coverage || 1;
      const wasteFactor = flooringMaterial.wasteFactor || 0.05;
      const quantity = calculations.adjustedArea / coverage;

      requirements.push({
        specType: 'flooring',
        material: flooringMaterial.name,
        quantity: Math.ceil(quantity * 100) / 100, // Round to 2 decimals
        unitOfMeasure: flooringMaterial.unitOfMeasure,
        unitPrice: Number(flooringMaterial.basePrice),
        totalPrice: Number(flooringMaterial.basePrice) * quantity,
        wasteFactor,
        coverage,
        pricebookItemId: flooringMaterial.id
      });
    }

    // Baseboard requirements (based on perimeter)
    const baseboardMaterials = materials.filter(m => 
      ['baseboard', 'sokkel', 'list', 'fodpanel'].some(cat => 
        m.category.toLowerCase().includes(cat)
      )
    );

    if (baseboardMaterials.length > 0) {
      const baseboardMaterial = baseboardMaterials[0];
      const wasteFactor = baseboardMaterial.wasteFactor || 0.03;
      const quantity = calculations.adjustedPerimeter;

      requirements.push({
        specType: 'baseboard',
        material: baseboardMaterial.name,
        quantity: Math.ceil(quantity * 100) / 100,
        unitOfMeasure: baseboardMaterial.unitOfMeasure,
        unitPrice: Number(baseboardMaterial.basePrice),
        totalPrice: Number(baseboardMaterial.basePrice) * quantity,
        wasteFactor,
        pricebookItemId: baseboardMaterial.id
      });
    }

    // Room-specific additional requirements
    if (roomType?.toLowerCase().includes('bathroom') || 
        roomType?.toLowerCase().includes('badeværelse')) {
      // Add waterproofing materials
      const waterproofMaterials = materials.filter(m => 
        m.category.toLowerCase().includes('waterproof') ||
        m.category.toLowerCase().includes('fugt')
      );

      if (waterproofMaterials.length > 0) {
        const waterproofMaterial = waterproofMaterials[0];
        const coverage = waterproofMaterial.coverage || 1;
        const quantity = calculations.adjustedArea / coverage;

        requirements.push({
          specType: 'waterproofing',
          material: waterproofMaterial.name,
          quantity: Math.ceil(quantity * 100) / 100,
          unitOfMeasure: waterproofMaterial.unitOfMeasure,
          unitPrice: Number(waterproofMaterial.basePrice),
          totalPrice: Number(waterproofMaterial.basePrice) * quantity,
          wasteFactor: waterproofMaterial.wasteFactor || 0.05,
          coverage,
          pricebookItemId: waterproofMaterial.id
        });
      }
    }

    return requirements;
  }

  /**
   * Get relevant material categories for a room type
   */
  private getCategoriesForRoomType(roomType: string): string[] {
    const normalizedType = roomType.toLowerCase();
    
    const baseCategories = ['flooring', 'gulv', 'baseboard', 'sokkel', 'list'];
    
    if (normalizedType.includes('bathroom') || normalizedType.includes('badeværelse')) {
      return [...baseCategories, 'waterproof', 'fugt', 'membrane', 'flise'];
    }
    
    if (normalizedType.includes('kitchen') || normalizedType.includes('køkken')) {
      return [...baseCategories, 'kitchen', 'køkken', 'flise'];
    }
    
    return baseCategories;
  }

  /**
   * Generate line items for estimates from material requirements
   */
  generateEstimateLineItems(requirements: MaterialRequirement[]): Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    category: string;
    sourceType: string;
    pricebookItemId?: string;
  }> {
    return requirements.map(req => ({
      description: `${req.material} - ${req.specType}`,
      quantity: req.quantity,
      unitPrice: req.unitPrice || 0,
      totalPrice: req.totalPrice || 0,
      category: req.specType,
      sourceType: 'room_spec',
      pricebookItemId: req.pricebookItemId
    }));
  }

  /**
   * Create or update room specifications
   */
  async createRoomSpecifications(
    roomId: string,
    specifications: MaterialRequirement[]
  ): Promise<void> {
    // Delete existing specifications for this room
    await this.prisma.roomSpecification.deleteMany({
      where: { roomId }
    });

    // Create new specifications
    const specsToCreate = specifications.map(spec => ({
      roomId,
      specType: spec.specType,
      material: spec.material,
      quantity: spec.quantity,
      unitOfMeasure: spec.unitOfMeasure,
      unitPrice: spec.unitPrice ? new Decimal(spec.unitPrice) : null,
      totalPrice: spec.totalPrice ? new Decimal(spec.totalPrice) : null,
      wasteFactor: spec.wasteFactor,
      coverage: spec.coverage,
      pricebookItemId: spec.pricebookItemId,
      aiGenerated: true,
      confidence: 0.85 // Default confidence for generated specs
    }));

    await this.prisma.roomSpecification.createMany({
      data: specsToCreate
    });
  }

  /**
   * Calculate requirements for a single room
   */
  async calculateRoomRequirements(roomId: string): Promise<RoomCalculationResult> {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: {
        id: true,
        name: true,
        roomType: true
      }
    });

    if (!room) {
      throw new Error('Room not found');
    }

    // Calculate area and perimeter
    const calculations = await this.calculateRoomMeasurements(roomId);

    // Determine material requirements
    const materialRequirements = await this.determineMaterialRequirements(
      roomId,
      calculations,
      room.roomType
    );

    // Generate estimate line items
    const lineItems = this.generateEstimateLineItems(materialRequirements);

    // Store specifications in database
    await this.createRoomSpecifications(roomId, materialRequirements);

    return {
      roomId,
      calculations,
      materialRequirements,
      lineItems
    };
  }

  /**
   * Calculate requirements for all rooms in a project
   */
  async calculateProjectRequirements(projectId: string): Promise<RoomCalculationResult[]> {
    const rooms = await this.prisma.room.findMany({
      where: { projectId },
      select: { id: true }
    });

    const results: RoomCalculationResult[] = [];

    for (const room of rooms) {
      try {
        const result = await this.calculateRoomRequirements(room.id);
        results.push(result);
      } catch (error) {
        console.error(`Error calculating requirements for room ${room.id}:`, error);
        // Continue with other rooms
      }
    }

    return results;
  }

  /**
   * Update specifications when room data changes
   */
  async handleRoomDataChange(roomId: string): Promise<void> {
    try {
      await this.calculateRoomRequirements(roomId);
    } catch (error) {
      console.error(`Error updating specifications for room ${roomId}:`, error);
      throw error;
    }
  }

  /**
   * Apply waste factors and calculate final quantities
   */
  applyWasteFactors(
    baseQuantity: number,
    wasteFactor: number = 0.05,
    additionalWaste: number = 0
  ): number {
    const totalWasteFactor = wasteFactor + additionalWaste;
    return baseQuantity * (1 + totalWasteFactor);
  }

  /**
   * Calculate material coverage requirements
   */
  calculateCoverageRequirement(
    area: number,
    materialCoverage: number,
    wasteFactor: number = 0.05
  ): number {
    const baseRequirement = area / materialCoverage;
    return this.applyWasteFactors(baseRequirement, wasteFactor);
  }

  /**
   * Validate specification data
   */
  validateSpecification(spec: MaterialRequirement): string[] {
    const errors: string[] = [];

    if (!spec.specType || spec.specType.trim() === '') {
      errors.push('Specification type is required');
    }

    if (!spec.material || spec.material.trim() === '') {
      errors.push('Material is required');
    }

    if (spec.quantity <= 0) {
      errors.push('Quantity must be greater than 0');
    }

    if (!spec.unitOfMeasure || spec.unitOfMeasure.trim() === '') {
      errors.push('Unit of measure is required');
    }

    if (spec.wasteFactor < 0 || spec.wasteFactor > 1) {
      errors.push('Waste factor must be between 0 and 1');
    }

    return errors;
  }
}

export const roomSpecificationService = new RoomSpecificationService(
  prisma
);