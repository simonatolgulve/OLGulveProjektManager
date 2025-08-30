/**
 * Floor Plan Canvas Rendering Engine
 * Handles real-time rendering of AI detection results with interactive editing
 */

import { EventEmitter } from 'events';

// Types and interfaces
export interface Point {
  x: number;
  y: number;
}

export interface Dimensions {
  width: number;
  height: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Room {
  id: string;
  polygon: Point[];
  area: number;
  confidence: number;
  floorType?: string;
  danishFloorName?: string;
  roomType?: string;
  selected?: boolean;
  opacity?: number;
}

export interface FloorObject {
  id: string;
  type: string;
  subtype?: string;
  bbox: BoundingBox;
  confidence: number;
  roomId?: string;
  selected?: boolean;
}

export interface CanvasOptions {
  showGrid: boolean;
  showMeasurements: boolean;
  showConfidence: boolean;
  enableEditing: boolean;
  animateUpdates: boolean;
  floorPatterns: boolean;
}

/**
 * Coordinate transformation between image and canvas space
 */
export class CoordinateTransformer {
  private imageWidth: number;
  private imageHeight: number;
  private canvasWidth: number;
  private canvasHeight: number;
  private scale: number;
  private offsetX: number;
  private offsetY: number;
  private rotation: number = 0;

  constructor(imageDimensions: Dimensions, canvasDimensions: Dimensions) {
    this.imageWidth = imageDimensions.width;
    this.imageHeight = imageDimensions.height;
    this.canvasWidth = canvasDimensions.width;
    this.canvasHeight = canvasDimensions.height;
    this.calculateTransform();
  }

  private calculateTransform(): void {
    // Calculate scale to fit image in canvas while maintaining aspect ratio
    const scaleX = this.canvasWidth / this.imageWidth;
    const scaleY = this.canvasHeight / this.imageHeight;
    this.scale = Math.min(scaleX, scaleY) * 0.9; // 90% to leave margin

    // Calculate offsets to center the image
    const scaledWidth = this.imageWidth * this.scale;
    const scaledHeight = this.imageHeight * this.scale;
    this.offsetX = (this.canvasWidth - scaledWidth) / 2;
    this.offsetY = (this.canvasHeight - scaledHeight) / 2;
  }

  public imageToCanvas(point: Point): Point {
    // Apply rotation if needed
    let x = point.x;
    let y = point.y;
    
    if (this.rotation !== 0) {
      const cos = Math.cos(this.rotation);
      const sin = Math.sin(this.rotation);
      const cx = this.imageWidth / 2;
      const cy = this.imageHeight / 2;
      
      const dx = x - cx;
      const dy = y - cy;
      
      x = cx + dx * cos - dy * sin;
      y = cy + dx * sin + dy * cos;
    }
    
    return {
      x: x * this.scale + this.offsetX,
      y: y * this.scale + this.offsetY
    };
  }

  public canvasToImage(point: Point): Point {
    let x = (point.x - this.offsetX) / this.scale;
    let y = (point.y - this.offsetY) / this.scale;
    
    // Apply inverse rotation if needed
    if (this.rotation !== 0) {
      const cos = Math.cos(-this.rotation);
      const sin = Math.sin(-this.rotation);
      const cx = this.imageWidth / 2;
      const cy = this.imageHeight / 2;
      
      const dx = x - cx;
      const dy = y - cy;
      
      x = cx + dx * cos - dy * sin;
      y = cy + dx * sin + dy * cos;
    }
    
    return { x, y };
  }

  public transformPolygon(polygon: Point[]): Point[] {
    return polygon.map(point => this.imageToCanvas(point));
  }

  public transformBBox(bbox: BoundingBox): BoundingBox {
    const topLeft = this.imageToCanvas({ x: bbox.x, y: bbox.y });
    const bottomRight = this.imageToCanvas({ 
      x: bbox.x + bbox.width, 
      y: bbox.y + bbox.height 
    });
    
    return {
      x: topLeft.x,
      y: topLeft.y,
      width: bottomRight.x - topLeft.x,
      height: bottomRight.y - topLeft.y
    };
  }

  public setRotation(angle: number): void {
    this.rotation = angle;
  }

  public getScale(): number {
    return this.scale;
  }

  public zoom(factor: number, center?: Point): void {
    const oldScale = this.scale;
    this.scale *= factor;
    
    // Limit zoom levels
    this.scale = Math.max(0.1, Math.min(5, this.scale));
    
    if (center) {
      // Zoom towards the center point
      const scaleChange = this.scale - oldScale;
      this.offsetX -= (center.x - this.offsetX) * (scaleChange / oldScale);
      this.offsetY -= (center.y - this.offsetY) * (scaleChange / oldScale);
    }
  }

  public pan(dx: number, dy: number): void {
    this.offsetX += dx;
    this.offsetY += dy;
  }
}

/**
 * Main floor plan canvas rendering engine
 */
export class FloorPlanCanvas extends EventEmitter {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private transformer: CoordinateTransformer;
  private rooms: Map<string, Room> = new Map();
  private objects: Map<string, FloorObject> = new Map();
  private backgroundImage?: HTMLImageElement;
  private options: CanvasOptions;
  private selectedElement: string | null = null;
  private dragState: any = null;
  private animations: Map<string, any> = new Map();
  private floorPatterns: Map<string, CanvasPattern> = new Map();
  private measurementPoints: Point[] = [];
  private pixelsPerMeter: number = 100; // Default scale

  constructor(canvas: HTMLCanvasElement, options: Partial<CanvasOptions> = {}) {
    super();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    
    this.options = {
      showGrid: true,
      showMeasurements: true,
      showConfidence: true,
      enableEditing: true,
      animateUpdates: true,
      floorPatterns: true,
      ...options
    };
    
    // Initialize transformer with canvas dimensions
    this.transformer = new CoordinateTransformer(
      { width: canvas.width, height: canvas.height },
      { width: canvas.width, height: canvas.height }
    );
    
    this.setupEventHandlers();
    this.loadFloorPatterns();
    this.startAnimationLoop();
  }

  private setupEventHandlers(): void {
    // Mouse events
    this.canvas.addEventListener('mousedown', this.handleMouseDown.bind(this));
    this.canvas.addEventListener('mousemove', this.handleMouseMove.bind(this));
    this.canvas.addEventListener('mouseup', this.handleMouseUp.bind(this));
    this.canvas.addEventListener('wheel', this.handleWheel.bind(this));
    
    // Touch events for mobile
    this.canvas.addEventListener('touchstart', this.handleTouchStart.bind(this));
    this.canvas.addEventListener('touchmove', this.handleTouchMove.bind(this));
    this.canvas.addEventListener('touchend', this.handleTouchEnd.bind(this));
    
    // Keyboard events
    document.addEventListener('keydown', this.handleKeyDown.bind(this));
  }

  private loadFloorPatterns(): void {
    // Load pattern images for different floor types
    const patterns = {
      parquet: '/assets/patterns/parquet.png',
      laminate: '/assets/patterns/laminate.png',
      vinyl: '/assets/patterns/vinyl.png',
      tile: '/assets/patterns/tile.png',
      carpet: '/assets/patterns/carpet.png'
    };
    
    Object.entries(patterns).forEach(([type, url]) => {
      const img = new Image();
      img.onload = () => {
        const pattern = this.ctx.createPattern(img, 'repeat');
        if (pattern) {
          this.floorPatterns.set(type, pattern);
        }
      };
      img.src = url;
    });
  }

  public setBackgroundImage(imageUrl: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.backgroundImage = img;
        
        // Update transformer with actual image dimensions
        this.transformer = new CoordinateTransformer(
          { width: img.width, height: img.height },
          { width: this.canvas.width, height: this.canvas.height }
        );
        
        this.render();
        resolve();
      };
      img.onerror = reject;
      img.src = imageUrl;
    });
  }

  public addRoom(room: Room): void {
    if (this.options.animateUpdates && !this.rooms.has(room.id)) {
      // Start fade-in animation
      room.opacity = 0;
      this.animateRoomAppearance(room);
    } else {
      room.opacity = 1;
    }
    
    this.rooms.set(room.id, room);
    this.emit('roomAdded', room);
    this.render();
  }

  public addObject(object: FloorObject): void {
    this.objects.set(object.id, object);
    this.emit('objectAdded', object);
    this.render();
  }

  public updateRoom(roomId: string, updates: Partial<Room>): void {
    const room = this.rooms.get(roomId);
    if (room) {
      Object.assign(room, updates);
      this.emit('roomUpdated', room);
      this.render();
    }
  }

  public updateObject(objectId: string, updates: Partial<FloorObject>): void {
    const object = this.objects.get(objectId);
    if (object) {
      Object.assign(object, updates);
      this.emit('objectUpdated', object);
      this.render();
    }
  }

  public render(): void {
    this.clear();
    
    if (this.options.showGrid) {
      this.renderGrid();
    }
    
    if (this.backgroundImage) {
      this.renderBackgroundImage();
    }
    
    this.renderRooms();
    this.renderObjects();
    
    if (this.options.showMeasurements) {
      this.renderMeasurements();
    }
    
    this.renderSelection();
  }

  private clear(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    
    // Set background
    this.ctx.fillStyle = '#f5f5f5';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private renderGrid(): void {
    this.ctx.save();
    this.ctx.strokeStyle = '#e0e0e0';
    this.ctx.lineWidth = 0.5;
    
    const gridSize = 20 * this.transformer.getScale();
    
    // Vertical lines
    for (let x = 0; x < this.canvas.width; x += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, this.canvas.height);
      this.ctx.stroke();
    }
    
    // Horizontal lines
    for (let y = 0; y < this.canvas.height; y += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(this.canvas.width, y);
      this.ctx.stroke();
    }
    
    this.ctx.restore();
  }

  private renderBackgroundImage(): void {
    if (!this.backgroundImage) return;
    
    this.ctx.save();
    this.ctx.globalAlpha = 0.3;
    
    const topLeft = this.transformer.imageToCanvas({ x: 0, y: 0 });
    const bottomRight = this.transformer.imageToCanvas({ 
      x: this.backgroundImage.width, 
      y: this.backgroundImage.height 
    });
    
    this.ctx.drawImage(
      this.backgroundImage,
      topLeft.x,
      topLeft.y,
      bottomRight.x - topLeft.x,
      bottomRight.y - topLeft.y
    );
    
    this.ctx.restore();
  }

  private renderRooms(): void {
    this.rooms.forEach(room => {
      const polygon = this.transformer.transformPolygon(room.polygon);
      
      this.ctx.save();
      
      // Set opacity for animations
      this.ctx.globalAlpha = room.opacity || 1;
      
      // Create path
      this.ctx.beginPath();
      polygon.forEach((point, index) => {
        if (index === 0) {
          this.ctx.moveTo(point.x, point.y);
        } else {
          this.ctx.lineTo(point.x, point.y);
        }
      });
      this.ctx.closePath();
      
      // Fill with color based on confidence
      if (this.options.showConfidence) {
        const hue = room.confidence * 120; // 0 (red) to 120 (green)
        const alpha = 0.2 + (room.confidence * 0.3);
        this.ctx.fillStyle = `hsla(${hue}, 70%, 50%, ${alpha})`;
      } else {
        this.ctx.fillStyle = 'rgba(100, 150, 200, 0.3)';
      }
      this.ctx.fill();
      
      // Apply floor pattern if available
      if (this.options.floorPatterns && room.floorType) {
        const pattern = this.floorPatterns.get(room.floorType);
        if (pattern) {
          this.ctx.save();
          this.ctx.clip();
          this.ctx.globalAlpha = 0.3;
          this.ctx.fillStyle = pattern;
          this.ctx.fill();
          this.ctx.restore();
        }
      }
      
      // Draw outline
      this.ctx.strokeStyle = room.selected ? '#ff0000' : '#333333';
      this.ctx.lineWidth = room.selected ? 2 : 1;
      this.ctx.stroke();
      
      // Draw room label
      this.renderRoomLabel(room, polygon);
      
      // Draw vertices if editing
      if (this.options.enableEditing && room.selected) {
        this.renderPolygonVertices(polygon);
      }
      
      this.ctx.restore();
    });
  }

  private renderRoomLabel(room: Room, polygon: Point[]): void {
    // Calculate centroid
    const centroid = this.calculateCentroid(polygon);
    
    this.ctx.save();
    this.ctx.fillStyle = '#333';
    this.ctx.font = '14px Arial';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    
    // Room type
    if (room.roomType) {
      this.ctx.fillText(room.roomType, centroid.x, centroid.y - 10);
    }
    
    // Floor type
    if (room.danishFloorName) {
      this.ctx.font = '12px Arial';
      this.ctx.fillStyle = '#666';
      this.ctx.fillText(room.danishFloorName, centroid.x, centroid.y + 10);
    }
    
    // Area
    if (this.options.showMeasurements) {
      const areaM2 = room.area / (this.pixelsPerMeter * this.pixelsPerMeter);
      this.ctx.font = '11px Arial';
      this.ctx.fillStyle = '#999';
      this.ctx.fillText(`${areaM2.toFixed(1)} m²`, centroid.x, centroid.y + 25);
    }
    
    // Confidence
    if (this.options.showConfidence) {
      this.ctx.font = '10px Arial';
      this.ctx.fillStyle = '#aaa';
      this.ctx.fillText(`${(room.confidence * 100).toFixed(0)}%`, centroid.x, centroid.y + 40);
    }
    
    this.ctx.restore();
  }

  private renderPolygonVertices(polygon: Point[]): void {
    this.ctx.save();
    this.ctx.fillStyle = '#ff0000';
    
    polygon.forEach(point => {
      this.ctx.beginPath();
      this.ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
      this.ctx.fill();
    });
    
    this.ctx.restore();
  }

  private renderObjects(): void {
    this.objects.forEach(object => {
      const bbox = this.transformer.transformBBox(object.bbox);
      
      this.ctx.save();
      
      // Set color based on object type
      const colors: Record<string, string> = {
        door: '#ff0000',
        window: '#0000ff',
        fixture: '#00ff00',
        furniture: '#ff00ff'
      };
      
      const color = colors[object.type] || '#888888';
      
      // Draw bounding box
      this.ctx.strokeStyle = object.selected ? '#ffff00' : color;
      this.ctx.lineWidth = object.selected ? 3 : 2;
      this.ctx.strokeRect(bbox.x, bbox.y, bbox.width, bbox.height);
      
      // Draw fill
      this.ctx.fillStyle = color + '33'; // 20% opacity
      this.ctx.fillRect(bbox.x, bbox.y, bbox.width, bbox.height);
      
      // Draw label
      this.ctx.fillStyle = color;
      this.ctx.font = '12px Arial';
      this.ctx.fillText(
        `${object.subtype || object.type} (${(object.confidence * 100).toFixed(0)}%)`,
        bbox.x + 2,
        bbox.y - 5
      );
      
      this.ctx.restore();
    });
  }

  private renderMeasurements(): void {
    if (this.measurementPoints.length < 2) return;
    
    this.ctx.save();
    this.ctx.strokeStyle = '#ff00ff';
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([5, 5]);
    
    // Draw measurement line
    this.ctx.beginPath();
    this.ctx.moveTo(this.measurementPoints[0].x, this.measurementPoints[0].y);
    this.ctx.lineTo(this.measurementPoints[1].x, this.measurementPoints[1].y);
    this.ctx.stroke();
    
    // Calculate and display distance
    const imageP1 = this.transformer.canvasToImage(this.measurementPoints[0]);
    const imageP2 = this.transformer.canvasToImage(this.measurementPoints[1]);
    const distance = Math.sqrt(
      Math.pow(imageP2.x - imageP1.x, 2) + 
      Math.pow(imageP2.y - imageP1.y, 2)
    );
    const distanceM = distance / this.pixelsPerMeter;
    
    // Draw label
    const midPoint = {
      x: (this.measurementPoints[0].x + this.measurementPoints[1].x) / 2,
      y: (this.measurementPoints[0].y + this.measurementPoints[1].y) / 2
    };
    
    this.ctx.fillStyle = '#ff00ff';
    this.ctx.font = 'bold 14px Arial';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(`${distanceM.toFixed(2)} m`, midPoint.x, midPoint.y - 10);
    
    this.ctx.restore();
  }

  private renderSelection(): void {
    if (!this.selectedElement) return;
    
    // Selection is already rendered in room/object rendering
    // This could be used for additional selection effects
  }

  private calculateCentroid(polygon: Point[]): Point {
    let x = 0, y = 0;
    polygon.forEach(point => {
      x += point.x;
      y += point.y;
    });
    return {
      x: x / polygon.length,
      y: y / polygon.length
    };
  }

  private animateRoomAppearance(room: Room): void {
    const startTime = performance.now();
    const duration = 500;
    
    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      room.opacity = progress;
      this.render();
      
      if (progress < 1) {
        this.animations.set(room.id, requestAnimationFrame(animate));
      } else {
        this.animations.delete(room.id);
      }
    };
    
    this.animations.set(room.id, requestAnimationFrame(animate));
  }

  private startAnimationLoop(): void {
    // Main render loop for smooth animations
    const loop = () => {
      if (this.animations.size > 0) {
        this.render();
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // Event handlers
  private handleMouseDown(e: MouseEvent): void {
    if (!this.options.enableEditing) return;
    
    const point = this.getMousePosition(e);
    const imagePoint = this.transformer.canvasToImage(point);
    
    // Check if clicking on a room vertex
    const vertex = this.findNearestVertex(point);
    if (vertex) {
      this.dragState = {
        type: 'vertex',
        roomId: vertex.roomId,
        vertexIndex: vertex.index,
        startPoint: point
      };
      return;
    }
    
    // Check if clicking on a room
    const room = this.findRoomAtPoint(imagePoint);
    if (room) {
      this.selectedElement = room.id;
      this.dragState = {
        type: 'room',
        roomId: room.id,
        startPoint: point
      };
      this.render();
      return;
    }
    
    // Check if clicking on an object
    const object = this.findObjectAtPoint(imagePoint);
    if (object) {
      this.selectedElement = object.id;
      this.dragState = {
        type: 'object',
        objectId: object.id,
        startPoint: point
      };
      this.render();
      return;
    }
    
    // Start measurement
    if (e.shiftKey) {
      this.measurementPoints = [point];
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    const point = this.getMousePosition(e);
    
    // Handle dragging
    if (this.dragState) {
      if (this.dragState.type === 'vertex') {
        this.updateVertexPosition(this.dragState.roomId, this.dragState.vertexIndex, point);
      } else if (this.dragState.type === 'room') {
        this.panRoom(this.dragState.roomId, point, this.dragState.startPoint);
      } else if (this.dragState.type === 'object') {
        this.panObject(this.dragState.objectId, point, this.dragState.startPoint);
      }
      this.render();
    }
    
    // Update measurement
    if (this.measurementPoints.length === 1) {
      this.measurementPoints[1] = point;
      this.render();
    }
    
    // Update cursor
    const vertex = this.findNearestVertex(point);
    this.canvas.style.cursor = vertex ? 'move' : 'default';
  }

  private handleMouseUp(e: MouseEvent): void {
    if (this.dragState) {
      this.emit('elementMoved', {
        type: this.dragState.type,
        id: this.dragState.roomId || this.dragState.objectId
      });
    }
    
    this.dragState = null;
    
    // Complete measurement
    if (this.measurementPoints.length === 2) {
      const imageP1 = this.transformer.canvasToImage(this.measurementPoints[0]);
      const imageP2 = this.transformer.canvasToImage(this.measurementPoints[1]);
      const distance = Math.sqrt(
        Math.pow(imageP2.x - imageP1.x, 2) + 
        Math.pow(imageP2.y - imageP1.y, 2)
      );
      
      this.emit('measurementComplete', {
        points: [imageP1, imageP2],
        distance: distance / this.pixelsPerMeter
      });
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    
    const point = this.getMousePosition(e);
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    
    this.transformer.zoom(zoomFactor, point);
    this.render();
  }

  private handleTouchStart(e: TouchEvent): void {
    // Handle touch events for mobile
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const point = this.getTouchPosition(touch);
      this.handleMouseDown({ clientX: touch.clientX, clientY: touch.clientY } as MouseEvent);
    }
  }

  private handleTouchMove(e: TouchEvent): void {
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      this.handleMouseMove({ clientX: touch.clientX, clientY: touch.clientY } as MouseEvent);
    }
  }

  private handleTouchEnd(e: TouchEvent): void {
    this.handleMouseUp({} as MouseEvent);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.selectedElement) return;
    
    switch (e.key) {
      case 'Delete':
      case 'Backspace':
        this.deleteSelectedElement();
        break;
      case 'Escape':
        this.selectedElement = null;
        this.measurementPoints = [];
        this.render();
        break;
    }
  }

  private getMousePosition(e: MouseEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  private getTouchPosition(touch: Touch): Point {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: touch.clientX - rect.left,
      y: touch.clientY - rect.top
    };
  }

  private findNearestVertex(point: Point): any {
    const threshold = 10; // pixels
    
    for (const [roomId, room] of this.rooms) {
      if (!room.selected) continue;
      
      const polygon = this.transformer.transformPolygon(room.polygon);
      for (let i = 0; i < polygon.length; i++) {
        const vertex = polygon[i];
        const distance = Math.sqrt(
          Math.pow(vertex.x - point.x, 2) + 
          Math.pow(vertex.y - point.y, 2)
        );
        
        if (distance < threshold) {
          return { roomId, index: i };
        }
      }
    }
    
    return null;
  }

  private findRoomAtPoint(point: Point): Room | null {
    for (const room of this.rooms.values()) {
      if (this.pointInPolygon(point, room.polygon)) {
        return room;
      }
    }
    return null;
  }

  private findObjectAtPoint(point: Point): FloorObject | null {
    for (const object of this.objects.values()) {
      const bbox = object.bbox;
      if (point.x >= bbox.x && point.x <= bbox.x + bbox.width &&
          point.y >= bbox.y && point.y <= bbox.y + bbox.height) {
        return object;
      }
    }
    return null;
  }

  private pointInPolygon(point: Point, polygon: Point[]): boolean {
    let inside = false;
    
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x, yi = polygon[i].y;
      const xj = polygon[j].x, yj = polygon[j].y;
      
      const intersect = ((yi > point.y) !== (yj > point.y))
        && (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);
      
      if (intersect) inside = !inside;
    }
    
    return inside;
  }

  private updateVertexPosition(roomId: string, vertexIndex: number, canvasPoint: Point): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    
    const imagePoint = this.transformer.canvasToImage(canvasPoint);
    room.polygon[vertexIndex] = imagePoint;
    
    // Recalculate area
    room.area = this.calculatePolygonArea(room.polygon);
  }

  private panRoom(roomId: string, currentPoint: Point, startPoint: Point): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    
    const dx = (currentPoint.x - startPoint.x) / this.transformer.getScale();
    const dy = (currentPoint.y - startPoint.y) / this.transformer.getScale();
    
    room.polygon = room.polygon.map(p => ({
      x: p.x + dx,
      y: p.y + dy
    }));
    
    this.dragState.startPoint = currentPoint;
  }

  private panObject(objectId: string, currentPoint: Point, startPoint: Point): void {
    const object = this.objects.get(objectId);
    if (!object) return;
    
    const dx = (currentPoint.x - startPoint.x) / this.transformer.getScale();
    const dy = (currentPoint.y - startPoint.y) / this.transformer.getScale();
    
    object.bbox.x += dx;
    object.bbox.y += dy;
    
    this.dragState.startPoint = currentPoint;
  }

  private deleteSelectedElement(): void {
    if (this.selectedElement) {
      if (this.rooms.has(this.selectedElement)) {
        this.rooms.delete(this.selectedElement);
        this.emit('roomDeleted', this.selectedElement);
      } else if (this.objects.has(this.selectedElement)) {
        this.objects.delete(this.selectedElement);
        this.emit('objectDeleted', this.selectedElement);
      }
      
      this.selectedElement = null;
      this.render();
    }
  }

  private calculatePolygonArea(polygon: Point[]): number {
    if (polygon.length < 3) return 0;
    
    let area = 0;
    for (let i = 0; i < polygon.length; i++) {
      const j = (i + 1) % polygon.length;
      area += polygon[i].x * polygon[j].y;
      area -= polygon[j].x * polygon[i].y;
    }
    
    return Math.abs(area) / 2;
  }

  // Public methods
  public setPixelsPerMeter(ppm: number): void {
    this.pixelsPerMeter = ppm;
    this.render();
  }

  public getSelectedElement(): string | null {
    return this.selectedElement;
  }

  public clearSelection(): void {
    this.selectedElement = null;
    this.render();
  }

  public exportData(): any {
    return {
      rooms: Array.from(this.rooms.values()),
      objects: Array.from(this.objects.values()),
      pixelsPerMeter: this.pixelsPerMeter
    };
  }

  public importData(data: any): void {
    this.rooms.clear();
    this.objects.clear();
    
    data.rooms?.forEach((room: Room) => this.addRoom(room));
    data.objects?.forEach((obj: FloorObject) => this.addObject(obj));
    
    if (data.pixelsPerMeter) {
      this.pixelsPerMeter = data.pixelsPerMeter;
    }
    
    this.render();
  }

  public destroy(): void {
    // Clean up event listeners
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    document.removeEventListener('keydown', this.handleKeyDown);
    
    // Cancel animations
    this.animations.forEach(id => cancelAnimationFrame(id));
    this.animations.clear();
    
    // Clear data
    this.rooms.clear();
    this.objects.clear();
  }
}