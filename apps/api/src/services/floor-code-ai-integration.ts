import { PrismaClient, Prisma, FloorCodeStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';

// Using singleton prisma instance from lib/prisma

// Danish floor code templates based on room types and common installations
export interface FloorCodeTemplate {
  code: string;
  name: string;
  description: string;
  category: 'Epoxy' | 'Natursten' | 'Vinyl' | 'Træ' | 'Klinker' | 'Tæppe';
  recommendedFor: string[]; // Room types
  layers: FloorLayer[];
  laborHoursPerM2: number;
  difficultyFactor: number;
}

export interface FloorLayer {
  name: string;
  type: 'Primer' | 'Membrane' | 'Insulation' | 'Screed' | 'Adhesive' | 'TopCoat' | 'Finish';
  thickness: number; // mm
  material: string;
  pricePerM2: number;
  color?: string; // For visual representation
}

// Common Danish floor codes based on your screenshots
const FLOOR_CODE_TEMPLATES: FloorCodeTemplate[] = [
  {
    code: '334001',
    name: 'Epoxy Gulv Standard',
    description: 'Standard epoxy gulvbelægning med primer og topcoat',
    category: 'Epoxy',
    recommendedFor: ['garage', 'warehouse', 'basement', 'utility'],
    layers: [
      { name: 'Primer', type: 'Primer', thickness: 0.3, material: 'Epoxy primer', pricePerM2: 45, color: '#FF6B6B' },
      { name: 'Spartelmasse', type: 'Screed', thickness: 2, material: 'CM920', pricePerM2: 76.11, color: '#4ECDC4' },
      { name: 'Topcoat', type: 'TopCoat', thickness: 0.5, material: 'Epoxy topcoat', pricePerM2: 89, color: '#45B7D1' }
    ],
    laborHoursPerM2: 0.75,
    difficultyFactor: 1.0
  },
  {
    code: '334011',
    name: 'Natursten - Lyddæmpende',
    description: 'Natursten med lyddæmpende underlag og toplag',
    category: 'Natursten',
    recommendedFor: ['living_room', 'bedroom', 'hallway', 'office'],
    layers: [
      { name: 'Lyddæmpende underlag', type: 'Insulation', thickness: 5, material: 'VP Selvudtørrende', pricePerM2: 112, color: '#95E1D3' },
      { name: 'Lim', type: 'Adhesive', thickness: 3, material: 'CM Lynlim', pricePerM2: 54.07, color: '#F38181' },
      { name: 'Natursten', type: 'TopCoat', thickness: 20, material: 'Natursten plader', pricePerM2: 450, color: '#AA96DA' },
      { name: 'Fuge', type: 'Finish', thickness: 0, material: 'Fugemasse', pricePerM2: 28, color: '#FCBF49' }
    ],
    laborHoursPerM2: 1.2,
    difficultyFactor: 1.3
  },
  {
    code: '340001',
    name: 'Vinyl Click',
    description: 'Click vinyl planker med underlag',
    category: 'Vinyl',
    recommendedFor: ['kitchen', 'bathroom', 'living_room', 'commercial'],
    layers: [
      { name: 'Underlag', type: 'Insulation', thickness: 2, material: 'PE foam', pricePerM2: 25, color: '#FFE66D' },
      { name: 'Vinyl planker', type: 'TopCoat', thickness: 5, material: 'LVT Click', pricePerM2: 189, color: '#4A90E2' }
    ],
    laborHoursPerM2: 0.5,
    difficultyFactor: 0.8
  },
  {
    code: '350001',
    name: 'Trægulv - Lamelparket',
    description: '14mm lamelparket med underlag',
    category: 'Træ',
    recommendedFor: ['living_room', 'bedroom', 'dining_room', 'office'],
    layers: [
      { name: 'Fugtspærre', type: 'Membrane', thickness: 0.2, material: 'PE folie', pricePerM2: 12, color: '#B4B4B4' },
      { name: 'Underlag', type: 'Insulation', thickness: 3, material: 'Kork underlag', pricePerM2: 35, color: '#D4A574' },
      { name: 'Lamelparket', type: 'TopCoat', thickness: 14, material: 'Eg lamelparket', pricePerM2: 285, color: '#8B4513' }
    ],
    laborHoursPerM2: 0.8,
    difficultyFactor: 1.0
  }
];

export class FloorCodeAIIntegrationService {
  /**
   * Map AI-detected room types to appropriate floor codes
   */
  static async suggestFloorCodes(rooms: any[]) {
    const suggestions = [];
    
    for (const room of rooms) {
      const roomType = room.roomType?.toLowerCase() || 'unknown';
      const area = room.area || 0;
      
      // Find matching templates based on room type
      const matchingTemplates = FLOOR_CODE_TEMPLATES.filter(template =>
        template.recommendedFor.some(recommended => 
          roomType.includes(recommended) || recommended.includes(roomType)
        )
      );
      
      // If no specific match, suggest based on common patterns
      const defaultTemplate = this.getDefaultTemplateForRoom(roomType);
      const templates = matchingTemplates.length > 0 ? matchingTemplates : [defaultTemplate];
      
      suggestions.push({
        roomId: room.id,
        roomName: room.name,
        roomType: room.roomType,
        area: area,
        suggestedFloorCodes: templates.map(t => ({
          code: t.code,
          name: t.name,
          description: t.description,
          category: t.category,
          estimatedPrice: this.calculateEstimatedPrice(t, area),
          layers: t.layers,
          selected: false // Sales member needs to confirm
        }))
      });
    }
    
    return suggestions;
  }
  
  /**
   * Calculate estimated price for a floor code template
   */
  static calculateEstimatedPrice(template: FloorCodeTemplate, area: number) {
    // Material costs
    const materialCost = template.layers.reduce((sum, layer) => 
      sum + (layer.pricePerM2 * area), 0
    );
    
    // Labor costs (Danish standard ~450 DKK/hour)
    const laborHours = area * template.laborHoursPerM2 * template.difficultyFactor;
    const laborCost = laborHours * 450;
    
    // Overhead and profit margins (matching your system)
    const overhead = materialCost * 0.15; // 15% overhead
    const subtotal = materialCost + laborCost + overhead;
    const profit = subtotal * 0.20; // 20% profit margin
    const totalBeforeVAT = subtotal + profit;
    const vat = totalBeforeVAT * 0.25; // 25% Danish VAT
    
    return {
      materialCost,
      laborCost,
      laborHours,
      overhead,
      profit,
      totalBeforeVAT,
      vat,
      totalIncVAT: totalBeforeVAT + vat,
      pricePerM2: (totalBeforeVAT + vat) / area
    };
  }
  
  /**
   * Get default template based on room type
   */
  private static getDefaultTemplateForRoom(roomType: string): FloorCodeTemplate {
    const typeMap: Record<string, string> = {
      'kitchen': '340001', // Vinyl - water resistant
      'bathroom': '340001', // Vinyl - water resistant
      'living_room': '350001', // Wood flooring
      'bedroom': '350001', // Wood flooring
      'garage': '334001', // Epoxy
      'basement': '334001', // Epoxy
      'office': '334011', // Natural stone with sound dampening
      'hallway': '334011', // Natural stone - durable
    };
    
    const code = typeMap[roomType] || '340001'; // Default to vinyl
    return FLOOR_CODE_TEMPLATES.find(t => t.code === code) || FLOOR_CODE_TEMPLATES[0];
  }
  
  /**
   * Apply sales member's floor code selections to rooms
   */
  static async applyFloorCodesToRooms(
    projectId: string,
    selections: Array<{
      roomId: string;
      floorCode: string;
      adjustments?: {
        laborHoursOverride?: number;
        materialPriceOverride?: number;
        notes?: string;
      };
    }>
  ) {
    const floorCodes = [];
    
    for (const [index, selection] of selections.entries()) {
      const template = FLOOR_CODE_TEMPLATES.find(t => t.code === selection.floorCode);
      if (!template) continue;
      
      const room = await prisma.room.findUnique({
        where: { id: selection.roomId }
      });
      
      if (!room) continue;
      
      const area = room.area || 0;
      const pricing = this.calculateEstimatedPrice(template, area);
      
      // Create floor code entry
      const floorCode = await prisma.floorCode.create({
        data: {
          projectId,
          code: `${template.code}-${room.id.slice(-6)}`, // Make unique by adding room ID suffix
          name: `${room.name} - ${template.name}`,
          location: room.name,
          arkNumber: `Ark ${index + 1}`,
          totalSquareMeters: area,
          category: 'STANDARD_ROOM',
          templateType: 'OPRETNING',
          averageRoomSize: area,
          numberOfRooms: 1,
          squareMetersPerHour: 12,
          status: FloorCodeStatus.DRAFT
        }
      });
      
      // Update floor code with pricing
      await prisma.floorCode.update({
        where: { id: floorCode.id },
        data: {
          materialCost: pricing.materialCost,
          laborCost: pricing.laborCost,
          dbPercentage: 28.57,
          dbAmount: pricing.overhead + pricing.profit,
          totalPrice: pricing.totalBeforeVAT,
          pricePerSquareMeter: pricing.pricePerM2
        }
      });
      
      // Create component entries for each layer
      for (const layer of template.layers) {
        await prisma.floorCodeComponent.create({
          data: {
            floorCodeId: floorCode.id,
            type: 'FLYDESMORTEL',
            customProduct: layer.name,
            thickness: 15,
            quantity: area,
            unit: 'm²',
            unitPrice: layer.pricePerM2,
            pricePerSquareMeter: layer.pricePerM2,
            totalPrice: layer.pricePerM2 * area,
            stackOrder: 1
          }
        });
      }
      
      // Create extended floor code object with pricing data
      const floorCodeWithPricing = {
        ...floorCode,
        materialCost: pricing.materialCost,
        laborCost: pricing.laborCost,
        overheadCost: pricing.overhead,
        profitMargin: pricing.profit,
        vatAmount: pricing.vat,
        totalPrice: pricing.totalIncVAT
      };
      
      floorCodes.push(floorCodeWithPricing);
    }
    
    return floorCodes;
  }
  
  /**
   * Generate visual floor layer representation
   */
  static generateLayerVisualization(template: FloorCodeTemplate) {
    return {
      totalThickness: template.layers.reduce((sum, l) => sum + l.thickness, 0),
      layers: template.layers.map((layer, index) => ({
        ...layer,
        order: index,
        percentage: (layer.thickness / template.layers.reduce((sum, l) => sum + l.thickness, 0)) * 100
      }))
    };
  }
}

export default FloorCodeAIIntegrationService;