/**
 * AI Detection to Konva Converter Utilities
 * Converts AI detection results to Konva-compatible shapes and formats
 */

import { Vector2d } from 'konva/lib/types';
import { RoomData, DetectedObject, Point, BoundingBox, RoomType, ObjectType } from '../types';
import { generateId, canvasUtils } from '../utils';

// AI Detection Format (as specified in the task)
export interface AIDetectionResult {
  id: string;
  roomType: string;
  bbox: BoundingBox;
  polygon?: { points: [number, number][] };
  confidence: number;
  area: number;
}

export interface AIObjectDetection {
  id: string;
  type: string;
  bbox: BoundingBox;
  confidence: number;
}

// Conversion utilities class
export class AIToKonvaConverter {
  private scaleFactor: number = 1;
  private offsetX: number = 0;
  private offsetY: number = 0;

  constructor(
    scaleFactor: number = 1,
    offsetX: number = 0,
    offsetY: number = 0
  ) {
    this.scaleFactor = scaleFactor;
    this.offsetX = offsetX;
    this.offsetY = offsetY;
  }

  /**
   * Convert AI room detection to RoomData
   */
  convertRoom(aiRoom: AIDetectionResult, namePrefix: string = 'AI Room'): RoomData {
    // Convert polygon points if available, otherwise create from bbox
    let points: Vector2d[];
    
    if (aiRoom.polygon && aiRoom.polygon.points.length > 0) {
      points = aiRoom.polygon.points.map(([x, y]) => this.scalePoint({ x, y }));
    } else {
      // Create rectangle from bounding box
      const bbox = this.scaleBoundingBox(aiRoom.bbox);
      points = [
        { x: bbox.x, y: bbox.y },
        { x: bbox.x + bbox.width, y: bbox.y },
        { x: bbox.x + bbox.width, y: bbox.y + bbox.height },
        { x: bbox.x, y: bbox.y + bbox.height }
      ];
    }

    // Ensure we have at least 3 points for a valid polygon
    if (points.length < 3) {
      const bbox = this.scaleBoundingBox(aiRoom.bbox);
      points = [
        { x: bbox.x, y: bbox.y },
        { x: bbox.x + bbox.width, y: bbox.y },
        { x: bbox.x + bbox.width, y: bbox.y + bbox.height },
        { x: bbox.x, y: bbox.y + bbox.height }
      ];
    }

    // Map AI room type to our RoomType enum
    const roomType = this.mapAIRoomTypeToRoomType(aiRoom.roomType);
    
    return {
      id: aiRoom.id || generateId('ai_room'),
      name: `${namePrefix} ${this.getRoomDisplayNumber(roomType)}`,
      type: roomType,
      area: this.calculateScaledArea(aiRoom.area),
      points,
      confidence: Math.round(aiRoom.confidence * 100) / 100, // Round to 2 decimal places
      color: this.getRoomTypeColor(roomType),
      metadata: {
        aiGenerated: true,
        lastModified: new Date()
      }
    };
  }

  /**
   * Convert AI object detection to DetectedObject
   */
  convertObject(aiObject: AIObjectDetection): DetectedObject {
    const objectType = this.mapAIObjectTypeToObjectType(aiObject.type);
    
    return {
      id: aiObject.id || generateId('ai_object'),
      type: objectType,
      bbox: this.scaleBoundingBox(aiObject.bbox),
      confidence: Math.round(aiObject.confidence * 100) / 100,
      metadata: {
        aiGenerated: true
      }
    };
  }

  /**
   * Batch convert multiple AI room detections
   */
  convertRooms(aiRooms: AIDetectionResult[], namePrefix: string = 'AI Room'): RoomData[] {
    return aiRooms.map((room, index) => {
      const convertedRoom = this.convertRoom(room, namePrefix);
      // Add sequential numbering for similar room types
      const similarRoomsCount = aiRooms.slice(0, index)
        .filter(r => this.mapAIRoomTypeToRoomType(r.roomType) === convertedRoom.type)
        .length;
      
      if (similarRoomsCount > 0) {
        convertedRoom.name = `${namePrefix} ${convertedRoom.type} ${similarRoomsCount + 1}`;
      }
      
      return convertedRoom;
    });
  }

  /**
   * Batch convert multiple AI object detections
   */
  convertObjects(aiObjects: AIObjectDetection[]): DetectedObject[] {
    return aiObjects.map(obj => this.convertObject(obj));
  }

  /**
   * Convert bbox coordinates from AI space to canvas space
   */
  private scaleBoundingBox(bbox: BoundingBox): BoundingBox {
    return {
      x: (bbox.x * this.scaleFactor) + this.offsetX,
      y: (bbox.y * this.scaleFactor) + this.offsetY,
      width: bbox.width * this.scaleFactor,
      height: bbox.height * this.scaleFactor
    };
  }

  /**
   * Convert point coordinates from AI space to canvas space
   */
  private scalePoint(point: Point): Vector2d {
    return {
      x: (point.x * this.scaleFactor) + this.offsetX,
      y: (point.y * this.scaleFactor) + this.offsetY
    };
  }

  /**
   * Calculate area in proper units after scaling
   */
  private calculateScaledArea(originalArea: number): number {
    const scaledArea = originalArea * (this.scaleFactor * this.scaleFactor);
    return Math.round(scaledArea * 100) / 100; // Round to 2 decimal places
  }

  /**
   * Map AI room type strings to our RoomType enum
   */
  private mapAIRoomTypeToRoomType(aiRoomType: string): RoomType {
    const typeMapping: Record<string, RoomType> = {
      'living_room': 'LIVING_ROOM',
      'livingroom': 'LIVING_ROOM',
      'lounge': 'LIVING_ROOM',
      'bedroom': 'BEDROOM',
      'bed_room': 'BEDROOM',
      'master_bedroom': 'BEDROOM',
      'kitchen': 'KITCHEN',
      'bathroom': 'BATHROOM',
      'bath_room': 'BATHROOM',
      'toilet': 'BATHROOM',
      'hallway': 'HALLWAY',
      'corridor': 'HALLWAY',
      'entrance': 'HALLWAY',
      'office': 'OFFICE',
      'study': 'OFFICE',
      'dining_room': 'DINING_ROOM',
      'diningroom': 'DINING_ROOM',
      'utility': 'UTILITY',
      'laundry': 'UTILITY',
      'garage': 'GARAGE',
      'balcony': 'BALCONY',
      'terrace': 'BALCONY',
      'storage': 'STORAGE',
      'closet': 'STORAGE',
      'pantry': 'STORAGE'
    };

    const normalizedType = aiRoomType.toLowerCase().replace(/\s+/g, '_');
    return typeMapping[normalizedType] || 'OTHER';
  }

  /**
   * Map AI object type strings to our ObjectType enum
   */
  private mapAIObjectTypeToObjectType(aiObjectType: string): ObjectType {
    const typeMapping: Record<string, ObjectType> = {
      'door': 'door',
      'window': 'window',
      'fixture': 'fixture',
      'stairs': 'stairs',
      'staircase': 'stairs',
      'elevator': 'elevator',
      'lift': 'elevator'
    };

    const normalizedType = aiObjectType.toLowerCase().replace(/\s+/g, '_');
    return typeMapping[normalizedType] || 'fixture';
  }

  /**
   * Get color for room type
   */
  private getRoomTypeColor(roomType: RoomType): string {
    const colors: Record<RoomType, string> = {
      'LIVING_ROOM': '#4CAF50',
      'BEDROOM': '#2196F3',
      'KITCHEN': '#FF9800',
      'BATHROOM': '#9C27B0',
      'HALLWAY': '#607D8B',
      'OFFICE': '#795548',
      'DINING_ROOM': '#E91E63',
      'UTILITY': '#009688',
      'GARAGE': '#455A64',
      'BALCONY': '#8BC34A',
      'STORAGE': '#90A4AE',
      'OTHER': '#9E9E9E'
    };
    return colors[roomType];
  }

  /**
   * Get display number for room type (for naming)
   */
  private getRoomDisplayNumber(roomType: RoomType): string {
    const numbers: Record<RoomType, string> = {
      'LIVING_ROOM': '1',
      'BEDROOM': '1',
      'KITCHEN': '1',
      'BATHROOM': '1',
      'HALLWAY': '1',
      'OFFICE': '1',
      'DINING_ROOM': '1',
      'UTILITY': '1',
      'GARAGE': '1',
      'BALCONY': '1',
      'STORAGE': '1',
      'OTHER': '1'
    };
    return numbers[roomType];
  }

  /**
   * Update scale and offset for coordinate transformation
   */
  updateTransformation(scaleFactor: number, offsetX: number = 0, offsetY: number = 0) {
    this.scaleFactor = scaleFactor;
    this.offsetX = offsetX;
    this.offsetY = offsetY;
  }

  /**
   * Validate AI detection result
   */
  static validateAIRoom(room: any): room is AIDetectionResult {
    return (
      room &&
      typeof room.id === 'string' &&
      typeof room.roomType === 'string' &&
      room.bbox &&
      typeof room.bbox.x === 'number' &&
      typeof room.bbox.y === 'number' &&
      typeof room.bbox.width === 'number' &&
      typeof room.bbox.height === 'number' &&
      typeof room.confidence === 'number' &&
      typeof room.area === 'number'
    );
  }

  /**
   * Validate AI object detection result
   */
  static validateAIObject(obj: any): obj is AIObjectDetection {
    return (
      obj &&
      typeof obj.id === 'string' &&
      typeof obj.type === 'string' &&
      obj.bbox &&
      typeof obj.bbox.x === 'number' &&
      typeof obj.bbox.y === 'number' &&
      typeof obj.bbox.width === 'number' &&
      typeof obj.bbox.height === 'number' &&
      typeof obj.confidence === 'number'
    );
  }

  /**
   * Filter AI results by confidence threshold
   */
  static filterByConfidence<T extends { confidence: number }>(
    results: T[],
    minConfidence: number = 0.5
  ): T[] {
    return results.filter(result => result.confidence >= minConfidence);
  }

  /**
   * Sort AI results by confidence (highest first)
   */
  static sortByConfidence<T extends { confidence: number }>(results: T[]): T[] {
    return [...results].sort((a, b) => b.confidence - a.confidence);
  }

  /**
   * Group rooms by confidence level
   */
  static groupRoomsByConfidence(rooms: AIDetectionResult[], thresholds = { high: 0.8, medium: 0.6 }) {
    return {
      high: rooms.filter(room => room.confidence >= thresholds.high),
      medium: rooms.filter(room => room.confidence >= thresholds.medium && room.confidence < thresholds.high),
      low: rooms.filter(room => room.confidence < thresholds.medium)
    };
  }

  /**
   * Calculate statistics for AI detection results
   */
  static calculateDetectionStats(rooms: AIDetectionResult[], objects: AIObjectDetection[]) {
    const roomStats = {
      total: rooms.length,
      averageConfidence: rooms.length > 0 ? rooms.reduce((sum, room) => sum + room.confidence, 0) / rooms.length : 0,
      totalArea: rooms.reduce((sum, room) => sum + room.area, 0),
      byType: rooms.reduce((acc, room) => {
        acc[room.roomType] = (acc[room.roomType] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    };

    const objectStats = {
      total: objects.length,
      averageConfidence: objects.length > 0 ? objects.reduce((sum, obj) => sum + obj.confidence, 0) / objects.length : 0,
      byType: objects.reduce((acc, obj) => {
        acc[obj.type] = (acc[obj.type] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    };

    return { rooms: roomStats, objects: objectStats };
  }
}

/**
 * Factory function to create converter with image dimensions
 */
export const createAIConverter = (
  imageWidth: number,
  imageHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  centerImage: boolean = true
): AIToKonvaConverter => {
  // Calculate scale to fit image in canvas while maintaining aspect ratio
  const scaleX = canvasWidth / imageWidth;
  const scaleY = canvasHeight / imageHeight;
  const scale = Math.min(scaleX, scaleY, 1); // Don't scale up

  // Calculate offset to center the image
  let offsetX = 0;
  let offsetY = 0;
  
  if (centerImage) {
    offsetX = (canvasWidth - imageWidth * scale) / 2;
    offsetY = (canvasHeight - imageHeight * scale) / 2;
  }

  return new AIToKonvaConverter(scale, offsetX, offsetY);
};

/**
 * Utility to merge AI-detected rooms with manually drawn rooms
 */
export const mergeRoomData = (
  manualRooms: RoomData[],
  aiRooms: RoomData[],
  strategy: 'replace' | 'merge' | 'ai-first' = 'merge'
): RoomData[] => {
  switch (strategy) {
    case 'replace':
      // AI rooms completely replace manual rooms
      return aiRooms;
    
    case 'ai-first':
      // Keep AI rooms, add manual rooms that don't overlap
      const result = [...aiRooms];
      manualRooms.forEach(manualRoom => {
        const hasOverlap = aiRooms.some(aiRoom => 
          doRoomsOverlap(manualRoom, aiRoom)
        );
        if (!hasOverlap) {
          result.push(manualRoom);
        }
      });
      return result;
    
    case 'merge':
    default:
      // Keep manual rooms, add non-overlapping AI rooms
      const mergedRooms = [...manualRooms];
      aiRooms.forEach(aiRoom => {
        const hasOverlap = manualRooms.some(manualRoom => 
          doRoomsOverlap(aiRoom, manualRoom)
        );
        if (!hasOverlap) {
          mergedRooms.push(aiRoom);
        }
      });
      return mergedRooms;
  }
};

/**
 * Check if two rooms overlap significantly
 */
const doRoomsOverlap = (room1: RoomData, room2: RoomData, overlapThreshold: number = 0.3): boolean => {
  const bbox1 = canvasUtils.getBoundingBox(room1.points);
  const bbox2 = canvasUtils.getBoundingBox(room2.points);

  // Calculate intersection
  const intersectionX1 = Math.max(bbox1.x, bbox2.x);
  const intersectionY1 = Math.max(bbox1.y, bbox2.y);
  const intersectionX2 = Math.min(bbox1.x + bbox1.width, bbox2.x + bbox2.width);
  const intersectionY2 = Math.min(bbox1.y + bbox1.height, bbox2.y + bbox2.height);

  if (intersectionX2 <= intersectionX1 || intersectionY2 <= intersectionY1) {
    return false; // No intersection
  }

  const intersectionArea = (intersectionX2 - intersectionX1) * (intersectionY2 - intersectionY1);
  const room1Area = bbox1.width * bbox1.height;
  const room2Area = bbox2.width * bbox2.height;
  const unionArea = room1Area + room2Area - intersectionArea;

  const overlapRatio = intersectionArea / Math.min(room1Area, room2Area);
  return overlapRatio > overlapThreshold;
};