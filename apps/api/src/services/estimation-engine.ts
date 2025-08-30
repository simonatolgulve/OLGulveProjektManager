import { prisma } from '../lib/prisma';
import { redisPool } from '../lib/redis-cluster';
import { roomSpecificationService } from './room-specification';
import { z } from 'zod';

// Types and interfaces for estimation
export interface EstimationContext {
  projectId: string;
  roomId?: string;
  sessionId: string;
  userId?: string;
}

export interface MaterialRequirement {
  materialId: string;
  materialName: string;
  category: string;
  quantity: number;
  unitOfMeasure: string;
  unitPrice: number;
  wasteFactor: number;
  actualQuantity: number;
  subtotal: number;
}

export interface LaborEstimate {
  category: string;
  description: string;
  hours: number;
  hourlyRate: number;
  total: number;
  complexity?: number; // Room complexity factor
  roomType?: string;
}

export interface EstimationResult {
  context: EstimationContext;
  materials: MaterialRequirement[];
  labor: LaborEstimate[];
  subtotal: number;
  wasteCost: number;
  laborCost: number;
  totalBeforeMarkup: number;
  markupPercentage: number;
  markupAmount: number;
  totalAfterMarkup: number;
  marginPercentage: number;
  finalTotal: number;
  timestamp: Date;
  calculationTime: number;
  roomBreakdown?: RoomEstimationBreakdown[];
}

export interface RoomEstimationBreakdown {
  roomId: string;
  roomName: string;
  roomType: string;
  area: number;
  perimeter: number;
  materials: MaterialRequirement[];
  labor: LaborEstimate[];
  subtotal: number;
  total: number;
}

export interface EstimationHistory {
  id: string;
  projectId: string;
  roomId?: string;
  sessionId: string;
  result: EstimationResult;
  createdAt: Date;
}

// Configuration schema
const estimationConfigSchema = z.object({
  markupPercentage: z.number().min(0).max(100).default(25),
  marginPercentage: z.number().min(0).max(50).default(15),
  defaultWasteFactor: z.number().min(0).max(1).default(0.1), // 10% default waste
  laborRates: z.object({
    installation: z.number().default(45),
    preparation: z.number().default(35),
    finishing: z.number().default(40),
    cleanup: z.number().default(25)
  }).default({}),
  roomComplexityMultipliers: z.object({
    bathroom: z.number().default(1.5),
    kitchen: z.number().default(1.3),
    hallway: z.number().default(0.8),
    bedroom: z.number().default(1.0),
    livingroom: z.number().default(1.1)
  }).default({}),
  laborHoursPerM2: z.object({
    flooring: z.number().default(0.8),
    tiling: z.number().default(1.2),
    waterproofing: z.number().default(0.5),
    baseboard: z.number().default(0.3)
  }).default({}),
  quantityDiscountTiers: z.array(z.object({
    minQuantity: z.number(),
    discountPercentage: z.number()
  })).default([
    { minQuantity: 100, discountPercentage: 2 },
    { minQuantity: 500, discountPercentage: 5 },
    { minQuantity: 1000, discountPercentage: 8 },
    { minQuantity: 2500, discountPercentage: 12 }
  ])
});

type EstimationConfig = z.infer<typeof estimationConfigSchema>;

export class EstimationEngine {
  private config: EstimationConfig;
  private cache = new Map<string, EstimationResult>();
  private redisKeyPrefix = 'estimation:';
  
  constructor(config: Partial<EstimationConfig> = {}) {
    this.config = estimationConfigSchema.parse(config);
  }

  /**
   * Calculate room-specific estimation based on room specifications
   */
  async calculateRoomEstimation(roomId: string): Promise<EstimationResult> {
    const startTime = Date.now();
    
    try {
      // Get room data with specifications
      const room = await this.getRoomWithSpecifications(roomId);
      
      // Calculate material requirements from room specifications
      const materials = await this.calculateRoomMaterialRequirements(room);
      
      // Calculate labor estimates based on room type and materials
      const labor = await this.calculateRoomLaborEstimates(room, materials);
      
      // Apply pricing calculations
      const pricing = this.calculatePricing(materials, labor);
      
      const context: EstimationContext = {
        projectId: room.projectId,
        roomId: room.id,
        sessionId: `room-${roomId}-${Date.now()}`
      };
      
      const result: EstimationResult = {
        context,
        materials,
        labor,
        ...pricing,
        timestamp: new Date(),
        calculationTime: Date.now() - startTime,
        roomBreakdown: [{
          roomId: room.id,
          roomName: room.name,
          roomType: room.roomType || 'general',
          area: room.area || 0,
          perimeter: room.perimeter || 0,
          materials,
          labor,
          subtotal: pricing.subtotal,
          total: pricing.finalTotal
        }]
      };
      
      // Cache the result
      const cacheKey = this.getCacheKey(context);
      await this.cacheResult(cacheKey, result);
      
      return result;
      
    } catch (error) {
      console.error('Room estimation calculation error:', error);
      throw new Error(`Failed to calculate room estimation: ${error.message}`);
    }
  }

  /**
   * Calculate real-time estimation for room specifications
   */
  async calculateEstimation(context: EstimationContext): Promise<EstimationResult> {
    const startTime = Date.now();
    
    try {
      // Check cache first
      const cacheKey = this.getCacheKey(context);
      const cachedResult = await this.getCachedResult(cacheKey);
      if (cachedResult) {
        return cachedResult;
      }

      // Get room specifications and project data
      const projectData = await this.getProjectData(context.projectId, context.roomId);
      
      // Calculate material requirements
      const materials = await this.calculateMaterialRequirements(projectData);
      
      // Calculate labor estimates
      const labor = await this.calculateLaborEstimates(projectData, materials);
      
      // Apply pricing calculations
      const pricing = this.calculatePricing(materials, labor);
      
      // Generate room breakdown if calculating for specific rooms
      const roomBreakdown = context.roomId ? 
        await this.generateRoomBreakdown(context.projectId, context.roomId) :
        await this.generateProjectRoomBreakdown(context.projectId);
      
      const result: EstimationResult = {
        context,
        materials,
        labor,
        ...pricing,
        timestamp: new Date(),
        calculationTime: Date.now() - startTime,
        roomBreakdown
      };

      // Cache the result
      await this.cacheResult(cacheKey, result);
      
      return result;
      
    } catch (error) {
      console.error('Estimation calculation error:', error);
      throw new Error(`Failed to calculate estimation: ${error.message}`);
    }
  }

  /**
   * Get room data with specifications and pricebook items
   */
  private async getRoomWithSpecifications(roomId: string) {
    const room = await prisma.room.findUnique({
      where: { id: roomId },
      include: {
        specifications: {
          include: {
            pricebookItem: {
              select: {
                id: true,
                name: true,
                category: true,
                unitOfMeasure: true,
                basePrice: true,
                wasteFactor: true,
                coverage: true,
                metadata: true
              }
            }
          }
        },
        project: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    return room;
  }

  /**
   * Get project data with specifications and pricebook items
   */
  private async getProjectData(projectId: string, roomId?: string) {
    const includeFilter = {
      rooms: {
        where: roomId ? { id: roomId } : undefined,
        include: {
          specifications: {
            include: {
              pricebookItem: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  unitOfMeasure: true,
                  basePrice: true,
                  wasteFactor: true,
                  laborHoursPerUnit: true
                }
              }
            }
          }
        }
      }
    };

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: includeFilter
    });

    if (!project) {
      throw new Error(`Project ${projectId} not found`);
    }

    return project;
  }

  /**
   * Calculate material requirements specifically for a room
   */
  private async calculateRoomMaterialRequirements(room: any): Promise<MaterialRequirement[]> {
    const materials: MaterialRequirement[] = [];
    
    for (const spec of room.specifications) {
      if (!spec.pricebookItem) continue;

      const baseQuantity = spec.quantity;
      const wasteFactor = spec.pricebookItem.wasteFactor || spec.wasteFactor || this.config.defaultWasteFactor;
      const actualQuantity = baseQuantity * (1 + wasteFactor);
      
      let unitPrice = Number(spec.pricebookItem.basePrice);
      
      // Apply quantity discounts
      const discount = this.getQuantityDiscount(actualQuantity);
      if (discount > 0) {
        unitPrice *= (1 - discount / 100);
      }

      materials.push({
        materialId: spec.pricebookItem.id,
        materialName: spec.pricebookItem.name,
        category: spec.pricebookItem.category,
        quantity: baseQuantity,
        unitOfMeasure: spec.pricebookItem.unitOfMeasure,
        unitPrice,
        wasteFactor,
        actualQuantity,
        subtotal: actualQuantity * unitPrice
      });
    }

    // If room has no specifications, generate from room data
    if (materials.length === 0 && room.area && room.perimeter) {
      return await this.generateDefaultMaterialsForRoom(room);
    }

    return materials;
  }

  /**
   * Generate default materials for room based on area/perimeter
   */
  private async generateDefaultMaterialsForRoom(room: any): Promise<MaterialRequirement[]> {
    const materials: MaterialRequirement[] = [];
    const roomType = room.roomType?.toLowerCase() || 'general';
    
    // Floor materials (area-based)
    const floorMaterial = await this.getDefaultMaterialForCategory('flooring', roomType);
    if (floorMaterial && room.area) {
      const wasteFactor = floorMaterial.wasteFactor || 0.05;
      const coverage = floorMaterial.coverage || 1;
      const quantity = room.area / coverage;
      const actualQuantity = quantity * (1 + wasteFactor);
      
      materials.push({
        materialId: floorMaterial.id,
        materialName: floorMaterial.name,
        category: 'flooring',
        quantity,
        unitOfMeasure: floorMaterial.unitOfMeasure,
        unitPrice: Number(floorMaterial.basePrice),
        wasteFactor,
        actualQuantity,
        subtotal: actualQuantity * Number(floorMaterial.basePrice)
      });
    }
    
    // Baseboard materials (perimeter-based)
    const baseboardMaterial = await this.getDefaultMaterialForCategory('baseboard', roomType);
    if (baseboardMaterial && room.perimeter) {
      const wasteFactor = baseboardMaterial.wasteFactor || 0.03;
      const quantity = room.perimeter;
      const actualQuantity = quantity * (1 + wasteFactor);
      
      materials.push({
        materialId: baseboardMaterial.id,
        materialName: baseboardMaterial.name,
        category: 'baseboard',
        quantity,
        unitOfMeasure: baseboardMaterial.unitOfMeasure,
        unitPrice: Number(baseboardMaterial.basePrice),
        wasteFactor,
        actualQuantity,
        subtotal: actualQuantity * Number(baseboardMaterial.basePrice)
      });
    }
    
    // Room-specific materials
    if (roomType.includes('bathroom') || roomType.includes('kitchen')) {
      const waterproofMaterial = await this.getDefaultMaterialForCategory('waterproofing', roomType);
      if (waterproofMaterial && room.area) {
        const wasteFactor = waterproofMaterial.wasteFactor || 0.05;
        const coverage = waterproofMaterial.coverage || 1;
        const quantity = room.area / coverage;
        const actualQuantity = quantity * (1 + wasteFactor);
        
        materials.push({
          materialId: waterproofMaterial.id,
          materialName: waterproofMaterial.name,
          category: 'waterproofing',
          quantity,
          unitOfMeasure: waterproofMaterial.unitOfMeasure,
          unitPrice: Number(waterproofMaterial.basePrice),
          wasteFactor,
          actualQuantity,
          subtotal: actualQuantity * Number(waterproofMaterial.basePrice)
        });
      }
    }
    
    return materials;
  }

  /**
   * Get default material for category and room type
   */
  private async getDefaultMaterialForCategory(category: string, roomType: string) {
    const categoryKeywords = this.getCategoryKeywords(category, roomType);
    
    return await prisma.pricebookItem.findFirst({
      where: {
        isActive: true,
        category: {
          in: categoryKeywords,
          mode: 'insensitive'
        }
      },
      orderBy: {
        basePrice: 'asc' // Get cheapest as default
      }
    });
  }
  
  /**
   * Get category keywords for material lookup
   */
  private getCategoryKeywords(category: string, roomType: string): string[] {
    const base = [category];
    
    switch (category.toLowerCase()) {
      case 'flooring':
        return [...base, 'gulv', 'laminat', 'parket', 'vinyl'];
      case 'baseboard':
        return [...base, 'sokkel', 'list', 'fodpanel'];
      case 'waterproofing':
        return [...base, 'fugt', 'membrane', 'vandtæt'];
      default:
        return base;
    }
  }

  /**
   * Calculate material requirements with waste factors and quantity discounts
   */
  private async calculateMaterialRequirements(projectData: any): Promise<MaterialRequirement[]> {
    const materials: MaterialRequirement[] = [];
    
    for (const room of projectData.rooms) {
      for (const spec of room.specifications) {
        if (!spec.pricebookItem) continue;

        const baseQuantity = spec.quantity;
        const wasteFactor = spec.pricebookItem.wasteFactor || this.config.defaultWasteFactor;
        const actualQuantity = baseQuantity * (1 + wasteFactor);
        
        let unitPrice = Number(spec.pricebookItem.basePrice);
        
        // Apply quantity discounts
        const discount = this.getQuantityDiscount(actualQuantity);
        if (discount > 0) {
          unitPrice *= (1 - discount / 100);
        }

        materials.push({
          materialId: spec.pricebookItem.id,
          materialName: spec.pricebookItem.name,
          category: spec.pricebookItem.category,
          quantity: baseQuantity,
          unitOfMeasure: spec.pricebookItem.unitOfMeasure,
          unitPrice,
          wasteFactor,
          actualQuantity,
          subtotal: actualQuantity * unitPrice
        });
      }
    }

    return materials;
  }

  /**
   * Calculate labor estimates for a specific room
   */
  private async calculateRoomLaborEstimates(room: any, materials: MaterialRequirement[]): Promise<LaborEstimate[]> {
    const labor: LaborEstimate[] = [];
    const roomType = room.roomType?.toLowerCase() || 'general';
    const complexity = this.getRoomComplexity(roomType);
    const area = room.area || 0;
    const perimeter = room.perimeter || 0;
    
    // Calculate labor by material category
    const laborByCategory = new Map<string, number>();
    
    for (const material of materials) {
      const category = this.getLaborCategory(material.category);
      const hoursPerUnit = this.getLaborHoursForMaterial(material.category, roomType);
      const hours = material.actualQuantity * hoursPerUnit * complexity;
      
      laborByCategory.set(category, (laborByCategory.get(category) || 0) + hours);
    }
    
    // Add base room preparation and finishing labor
    if (area > 0) {
      const prepHours = area * 0.2 * complexity; // 0.2 hours per m2 for prep
      laborByCategory.set('preparation', (laborByCategory.get('preparation') || 0) + prepHours);
      
      const cleanupHours = area * 0.1 * complexity; // 0.1 hours per m2 for cleanup
      laborByCategory.set('cleanup', (laborByCategory.get('cleanup') || 0) + cleanupHours);
    }
    
    // Convert to labor estimates with rates
    for (const [category, hours] of laborByCategory.entries()) {
      const hourlyRate = this.config.laborRates[category as keyof typeof this.config.laborRates] || 35;
      
      labor.push({
        category,
        description: `${category.charAt(0).toUpperCase() + category.slice(1)} labor - ${room.name}`,
        hours: Math.ceil(hours * 100) / 100, // Round to 2 decimals
        hourlyRate,
        total: hours * hourlyRate,
        complexity,
        roomType
      });
    }
    
    return labor;
  }
  
  /**
   * Get room complexity multiplier
   */
  private getRoomComplexity(roomType: string): number {
    const normalizedType = roomType.toLowerCase();
    
    if (normalizedType.includes('bathroom') || normalizedType.includes('badeværelse')) {
      return this.config.roomComplexityMultipliers.bathroom || 1.5;
    }
    if (normalizedType.includes('kitchen') || normalizedType.includes('køkken')) {
      return this.config.roomComplexityMultipliers.kitchen || 1.3;
    }
    if (normalizedType.includes('hallway') || normalizedType.includes('gang')) {
      return this.config.roomComplexityMultipliers.hallway || 0.8;
    }
    if (normalizedType.includes('bedroom') || normalizedType.includes('soveværelse')) {
      return this.config.roomComplexityMultipliers.bedroom || 1.0;
    }
    if (normalizedType.includes('living') || normalizedType.includes('stue')) {
      return this.config.roomComplexityMultipliers.livingroom || 1.1;
    }
    
    return 1.0; // Default complexity
  }
  
  /**
   * Get labor hours for specific material in room context
   */
  private getLaborHoursForMaterial(materialCategory: string, roomType: string): number {
    const category = materialCategory.toLowerCase();
    
    if (category.includes('flooring') || category.includes('gulv')) {
      if (roomType.includes('bathroom')) {
        return this.config.laborHoursPerM2.tiling || 1.2;
      }
      return this.config.laborHoursPerM2.flooring || 0.8;
    }
    
    if (category.includes('waterproof') || category.includes('fugt')) {
      return this.config.laborHoursPerM2.waterproofing || 0.5;
    }
    
    if (category.includes('baseboard') || category.includes('sokkel')) {
      return this.config.laborHoursPerM2.baseboard || 0.3;
    }
    
    return 0.5; // Default labor hours per unit
  }

  /**
   * Calculate labor estimates based on material types and quantities
   */
  private async calculateLaborEstimates(projectData: any, materials: MaterialRequirement[]): Promise<LaborEstimate[]> {
    const labor: LaborEstimate[] = [];
    const laborByCategory = new Map<string, number>();

    // Calculate labor hours by category
    for (const room of projectData.rooms) {
      for (const spec of room.specifications) {
        if (!spec.pricebookItem?.laborHoursPerUnit) continue;

        const category = this.getLaborCategory(spec.pricebookItem.category);
        const hours = spec.quantity * Number(spec.pricebookItem.laborHoursPerUnit);
        
        laborByCategory.set(category, (laborByCategory.get(category) || 0) + hours);
      }
    }

    // Convert to labor estimates with rates
    for (const [category, hours] of laborByCategory.entries()) {
      const hourlyRate = this.config.laborRates[category as keyof typeof this.config.laborRates] || 35;
      
      labor.push({
        category,
        description: `${category.charAt(0).toUpperCase() + category.slice(1)} labor`,
        hours: Math.ceil(hours * 100) / 100, // Round to 2 decimals
        hourlyRate,
        total: hours * hourlyRate
      });
    }

    return labor;
  }

  /**
   * Calculate final pricing with markup and margin
   */
  private calculatePricing(materials: MaterialRequirement[], labor: LaborEstimate[]) {
    const subtotal = materials.reduce((sum, material) => sum + material.subtotal, 0);
    const wasteCost = materials.reduce((sum, material) => 
      sum + (material.actualQuantity - material.quantity) * material.unitPrice, 0);
    const laborCost = labor.reduce((sum, laborItem) => sum + laborItem.total, 0);
    
    const totalBeforeMarkup = subtotal + laborCost;
    const markupAmount = totalBeforeMarkup * (this.config.markupPercentage / 100);
    const totalAfterMarkup = totalBeforeMarkup + markupAmount;
    const marginAmount = totalAfterMarkup * (this.config.marginPercentage / 100);
    const finalTotal = totalAfterMarkup + marginAmount;

    return {
      subtotal,
      wasteCost,
      laborCost,
      totalBeforeMarkup,
      markupPercentage: this.config.markupPercentage,
      markupAmount,
      totalAfterMarkup,
      marginPercentage: this.config.marginPercentage,
      finalTotal
    };
  }

  /**
   * Get quantity discount based on total quantity
   */
  private getQuantityDiscount(quantity: number): number {
    const tiers = [...this.config.quantityDiscountTiers].sort((a, b) => b.minQuantity - a.minQuantity);
    
    for (const tier of tiers) {
      if (quantity >= tier.minQuantity) {
        return tier.discountPercentage;
      }
    }
    
    return 0;
  }

  /**
   * Map pricebook category to labor category
   */
  private getLaborCategory(pricebookCategory: string): string {
    const categoryMap: Record<string, string> = {
      'flooring': 'installation',
      'tile': 'installation',
      'carpet': 'installation',
      'hardwood': 'installation',
      'laminate': 'installation',
      'adhesive': 'preparation',
      'underlayment': 'preparation',
      'trim': 'finishing',
      'molding': 'finishing',
      'transition': 'finishing'
    };

    const normalized = pricebookCategory.toLowerCase();
    return categoryMap[normalized] || 'installation';
  }

  /**
   * Cache management
   */
  private getCacheKey(context: EstimationContext): string {
    const key = `${context.projectId}:${context.roomId || 'all'}:${context.sessionId}`;
    return `${this.redisKeyPrefix}${key}`;
  }

  private async getCachedResult(cacheKey: string): Promise<EstimationResult | null> {
    try {
      // Try Redis cluster first
      if (redisPool.isConnected) {
        const cached = await redisPool.get(cacheKey);
        if (cached) {
          return JSON.parse(cached);
        }
      }

      // Fallback to in-memory cache
      return this.cache.get(cacheKey) || null;
    } catch (error) {
      console.warn('Cache retrieval error:', error);
      return null;
    }
  }

  private async cacheResult(cacheKey: string, result: EstimationResult): Promise<void> {
    try {
      const serialized = JSON.stringify(result);
      const expireSeconds = 3600; // 1 hour

      // Try Redis cluster first
      if (redisPool.isConnected) {
        await redisPool.set(cacheKey, serialized, expireSeconds);
      }

      // Always cache in memory as fallback
      this.cache.set(cacheKey, result);
      
      // Clean up old entries from memory cache
      if (this.cache.size > 1000) {
        const keysToDelete = Array.from(this.cache.keys()).slice(0, 100);
        keysToDelete.forEach(key => this.cache.delete(key));
      }
    } catch (error) {
      console.warn('Cache storage error:', error);
    }
  }

  /**
   * Clear cache for a project or specific room
   */
  async clearCache(projectId: string, roomId?: string): Promise<void> {
    try {
      if (redisPool.isConnected) {
        const pattern = roomId 
          ? `${this.redisKeyPrefix}${projectId}:${roomId}:*`
          : `${this.redisKeyPrefix}${projectId}:*`;
        
        const keys = await redisPool.keys(pattern);
        if (keys.length > 0) {
          await redisPool.del(keys);
        }
      }

      // Clear memory cache
      const keysToDelete: string[] = [];
      for (const key of this.cache.keys()) {
        const match = roomId 
          ? key.includes(`${projectId}:${roomId}:`)
          : key.includes(`${projectId}:`);
        
        if (match) {
          keysToDelete.push(key);
        }
      }
      keysToDelete.forEach(key => this.cache.delete(key));
      
    } catch (error) {
      console.warn('Cache clearing error:', error);
    }
  }

  /**
   * Save estimation to history
   */
  async saveToHistory(result: EstimationResult): Promise<void> {
    try {
      // Save to database (if we have an estimation history table)
      // For now, we'll save to Redis with a longer TTL
      const historyKey = `${this.redisKeyPrefix}history:${result.context.projectId}:${Date.now()}`;
      
      if (redisPool.isConnected) {
        await redisPool.set(historyKey, JSON.stringify(result), 86400 * 7); // 7 days
      }
    } catch (error) {
      console.warn('History saving error:', error);
    }
  }

  /**
   * Get estimation history for a project
   */
  async getHistory(projectId: string, limit: number = 10): Promise<EstimationHistory[]> {
    try {
      if (!redisPool.isConnected) {
        return [];
      }

      const pattern = `${this.redisKeyPrefix}history:${projectId}:*`;
      const keys = await redisPool.keys(pattern);
      
      if (keys.length === 0) {
        return [];
      }

      // Sort by timestamp (newest first) and limit
      const sortedKeys = keys
        .map(key => ({
          key,
          timestamp: parseInt(key.split(':').pop() || '0')
        }))
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, limit)
        .map(item => item.key);

      const results = await Promise.all(
        sortedKeys.map(async (key) => {
          const data = await redisPool.get(key);
          if (data) {
            const result = JSON.parse(data) as EstimationResult;
            return {
              id: key.split(':').pop() || '',
              projectId,
              roomId: result.context.roomId,
              sessionId: result.context.sessionId,
              result,
              createdAt: result.timestamp
            };
          }
          return null;
        })
      );

      return results.filter(Boolean) as EstimationHistory[];
    } catch (error) {
      console.warn('History retrieval error:', error);
      return [];
    }
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<EstimationConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  /**
   * Generate room breakdown for estimation result
   */
  private async generateRoomBreakdown(projectId: string, roomId?: string): Promise<RoomEstimationBreakdown[]> {
    const whereClause = roomId ? { projectId, id: roomId } : { projectId };
    
    const rooms = await prisma.room.findMany({
      where: whereClause,
      include: {
        specifications: {
          include: {
            pricebookItem: true
          }
        }
      }
    });
    
    const breakdown: RoomEstimationBreakdown[] = [];
    
    for (const room of rooms) {
      try {
        const materials = await this.calculateRoomMaterialRequirements(room);
        const labor = await this.calculateRoomLaborEstimates(room, materials);
        const subtotal = materials.reduce((sum, m) => sum + m.subtotal, 0);
        const laborTotal = labor.reduce((sum, l) => sum + l.total, 0);
        
        breakdown.push({
          roomId: room.id,
          roomName: room.name,
          roomType: room.roomType || 'general',
          area: room.area || 0,
          perimeter: room.perimeter || 0,
          materials,
          labor,
          subtotal,
          total: subtotal + laborTotal
        });
      } catch (error) {
        console.error(`Error generating breakdown for room ${room.id}:`, error);
      }
    }
    
    return breakdown;
  }
  
  /**
   * Generate project room breakdown
   */
  private async generateProjectRoomBreakdown(projectId: string): Promise<RoomEstimationBreakdown[]> {
    return this.generateRoomBreakdown(projectId);
  }
  
  /**
   * Trigger estimation recalculation when room specs change
   */
  async handleRoomSpecificationChange(roomId: string): Promise<void> {
    try {
      // Clear cache for this room
      const room = await prisma.room.findUnique({
        where: { id: roomId },
        select: { projectId: true }
      });
      
      if (room) {
        await this.clearCache(room.projectId, roomId);
        
        // Optionally trigger real-time recalculation
        // This could be used with WebSocket notifications
        console.log(`Room specification changed for room ${roomId}, cache cleared`);
      }
    } catch (error) {
      console.error('Error handling room specification change:', error);
    }
  }

  /**
   * Get current configuration
   */
  getConfig(): EstimationConfig {
    return { ...this.config };
  }
}

// Singleton instance
export const estimationEngine = new EstimationEngine();