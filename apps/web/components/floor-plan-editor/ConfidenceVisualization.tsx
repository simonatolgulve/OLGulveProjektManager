'use client';

import React from 'react';
import { Group, Line, Circle, Text, Rect } from 'react-konva';
import { RoomData, DetectedObject } from './types';

interface ConfidenceVisualizationProps {
  rooms: RoomData[];
  objects: DetectedObject[];
  confidenceThreshold: number;
  opacity?: number;
  showLabels?: boolean;
}

export const ConfidenceVisualization: React.FC<ConfidenceVisualizationProps> = ({
  rooms,
  objects,
  confidenceThreshold,
  opacity = 0.6,
  showLabels = true
}) => {
  const getConfidenceColor = (confidence?: number) => {
    if (!confidence) return '#9E9E9E'; // Gray for unknown
    if (confidence >= 80) return '#4CAF50'; // Green for high confidence
    if (confidence >= confidenceThreshold) return '#FF9800'; // Orange for medium confidence
    return '#F44336'; // Red for low confidence
  };

  const getConfidenceLabel = (confidence?: number) => {
    if (!confidence) return 'Unknown';
    if (confidence >= 80) return 'High';
    if (confidence >= confidenceThreshold) return 'Medium';
    return 'Low';
  };

  return (
    <Group opacity={opacity}>
      {/* Room confidence overlays */}
      {rooms.map(room => {
        const confidence = room.confidence;
        const color = getConfidenceColor(confidence);
        const points = room.points.flatMap(p => [p.x, p.y]);
        
        return (
          <Group key={`confidence-${room.id}`}>
            {/* Confidence overlay */}
            <Line
              points={points}
              closed
              fill={color + '20'} // Light fill
              stroke={color}
              strokeWidth={2}
              dash={confidence && confidence < confidenceThreshold ? [5, 5] : []}
              listening={false}
            />
            
            {/* Confidence indicator dot */}
            {confidence !== undefined && (
              <Circle
                x={room.points[0]?.x + 10 || 0}
                y={room.points[0]?.y + 10 || 0}
                radius={8}
                fill={color}
                stroke="#fff"
                strokeWidth={2}
                listening={false}
              />
            )}
            
            {/* Confidence label */}
            {showLabels && confidence !== undefined && (
              <Group>
                <Rect
                  x={room.points[0]?.x + 25 || 0}
                  y={room.points[0]?.y + 5 || 0}
                  width={60}
                  height={20}
                  fill="rgba(0, 0, 0, 0.8)"
                  cornerRadius={4}
                  listening={false}
                />
                <Text
                  x={room.points[0]?.x + 30 || 0}
                  y={room.points[0]?.y + 10 || 0}
                  text={`${Math.round(confidence)}% ${getConfidenceLabel(confidence)}`}
                  fontSize={10}
                  fill="#fff"
                  listening={false}
                />
              </Group>
            )}
            
            {/* Warning icon for low confidence */}
            {confidence !== undefined && confidence < confidenceThreshold && (
              <Group>
                <Circle
                  x={room.points[0]?.x - 5 || 0}
                  y={room.points[0]?.y - 5 || 0}
                  radius={10}
                  fill="#FF5722"
                  stroke="#fff"
                  strokeWidth={2}
                  listening={false}
                />
                <Text
                  x={room.points[0]?.x - 8 || 0}
                  y={room.points[0]?.y - 12 || 0}
                  text="⚠"
                  fontSize={12}
                  fill="#fff"
                  listening={false}
                />
              </Group>
            )}
          </Group>
        );
      })}

      {/* Object confidence overlays */}
      {objects.map(obj => {
        const confidence = obj.confidence;
        const color = getConfidenceColor(confidence);
        
        return (
          <Group key={`obj-confidence-${obj.id}`}>
            {/* Object bounding box with confidence color */}
            <Line
              points={[
                obj.bbox.x, obj.bbox.y,
                obj.bbox.x + obj.bbox.width, obj.bbox.y,
                obj.bbox.x + obj.bbox.width, obj.bbox.y + obj.bbox.height,
                obj.bbox.x, obj.bbox.y + obj.bbox.height
              ]}
              closed
              fill={color + '15'}
              stroke={color}
              strokeWidth={2}
              dash={confidence && confidence < confidenceThreshold ? [3, 3] : []}
              listening={false}
            />
            
            {/* Confidence badge */}
            {confidence !== undefined && (
              <Group>
                <Rect
                  x={obj.bbox.x}
                  y={obj.bbox.y - 20}
                  width={40}
                  height={15}
                  fill={color}
                  cornerRadius={3}
                  listening={false}
                />
                <Text
                  x={obj.bbox.x + 2}
                  y={obj.bbox.y - 18}
                  text={`${Math.round(confidence)}%`}
                  fontSize={9}
                  fill="#fff"
                  listening={false}
                />
              </Group>
            )}
          </Group>
        );
      })}
    </Group>
  );
};

// Confidence Legend Component
export const ConfidenceLegend: React.FC<{
  confidenceThreshold: number;
  position?: { x: number; y: number };
}> = ({ 
  confidenceThreshold, 
  position = { x: 20, y: 20 } 
}) => {
  const legendItems = [
    { label: 'High Confidence (80%+)', color: '#4CAF50' },
    { label: `Medium Confidence (${confidenceThreshold}%+)`, color: '#FF9800' },
    { label: `Low Confidence (<${confidenceThreshold}%)`, color: '#F44336' },
    { label: 'Unknown Confidence', color: '#9E9E9E' }
  ];

  return (
    <Group x={position.x} y={position.y}>
      {/* Legend background */}
      <Rect
        width={200}
        height={legendItems.length * 25 + 20}
        fill="rgba(255, 255, 255, 0.95)"
        stroke="#ccc"
        strokeWidth={1}
        cornerRadius={5}
        listening={false}
      />
      
      {/* Legend title */}
      <Text
        x={10}
        y={10}
        text="AI Confidence Legend"
        fontSize={12}
        fontStyle="bold"
        fill="#333"
        listening={false}
      />
      
      {/* Legend items */}
      {legendItems.map((item, index) => (
        <Group key={index} y={30 + index * 20}>
          <Circle
            x={15}
            y={0}
            radius={6}
            fill={item.color}
            stroke="#fff"
            strokeWidth={1}
            listening={false}
          />
          <Text
            x={30}
            y={-5}
            text={item.label}
            fontSize={10}
            fill="#333"
            listening={false}
          />
        </Group>
      ))}
    </Group>
  );
};