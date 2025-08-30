'use client';

import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';

interface VirtualListProps<T> {
  items: T[];
  itemHeight: number | ((index: number) => number);
  renderItem: (item: T, index: number) => React.ReactNode;
  height: number;
  overscan?: number;
  className?: string;
  onScroll?: (scrollTop: number) => void;
  getItemKey?: (item: T, index: number) => string | number;
}

/**
 * High-performance virtual list for rendering large datasets
 */
export function VirtualList<T>({
  items,
  itemHeight,
  renderItem,
  height,
  overscan = 3,
  className = '',
  onScroll,
  getItemKey,
}: VirtualListProps<T>) {
  const [scrollTop, setScrollTop] = useState(0);
  const scrollElementRef = useRef<HTMLDivElement>(null);
  const isScrolling = useRef(false);
  const scrollTimeout = useRef<NodeJS.Timeout | null>(null);

  // Calculate item heights and positions
  const { itemHeights, itemPositions, totalHeight } = useMemo(() => {
    const heights: number[] = [];
    const positions: number[] = [];
    let totalH = 0;

    for (let i = 0; i < items.length; i++) {
      const h = typeof itemHeight === 'function' ? itemHeight(i) : itemHeight;
      heights.push(h);
      positions.push(totalH);
      totalH += h;
    }

    return {
      itemHeights: heights,
      itemPositions: positions,
      totalHeight: totalH,
    };
  }, [items, itemHeight]);

  // Calculate visible range
  const visibleRange = useMemo(() => {
    const start = itemPositions.findIndex(
      (pos) => pos + itemHeights[itemPositions.indexOf(pos)] > scrollTop
    );
    const end = itemPositions.findIndex(
      (pos) => pos > scrollTop + height
    );

    return {
      start: Math.max(0, start - overscan),
      end: end === -1 ? items.length : Math.min(items.length, end + overscan),
    };
  }, [scrollTop, height, itemPositions, itemHeights, items.length, overscan]);

  // Handle scroll
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.target as HTMLDivElement;
    const newScrollTop = target.scrollTop;
    
    setScrollTop(newScrollTop);
    onScroll?.(newScrollTop);

    // Set scrolling flag for performance optimization
    if (!isScrolling.current) {
      isScrolling.current = true;
      if (scrollElementRef.current) {
        scrollElementRef.current.style.pointerEvents = 'none';
      }
    }

    // Clear existing timeout
    if (scrollTimeout.current) {
      clearTimeout(scrollTimeout.current);
    }

    // Reset scrolling flag after scroll ends
    scrollTimeout.current = setTimeout(() => {
      isScrolling.current = false;
      if (scrollElementRef.current) {
        scrollElementRef.current.style.pointerEvents = 'auto';
      }
    }, 150);
  }, [onScroll]);

  // Render visible items
  const visibleItems = useMemo(() => {
    const visibleElements: React.ReactNode[] = [];
    
    for (let i = visibleRange.start; i < visibleRange.end; i++) {
      const item = items[i];
      const key = getItemKey ? getItemKey(item, i) : i;
      const top = itemPositions[i];
      const height = itemHeights[i];

      visibleElements.push(
        <div
          key={key}
          style={{
            position: 'absolute',
            top: `${top}px`,
            left: 0,
            right: 0,
            height: `${height}px`,
          }}
        >
          {renderItem(item, i)}
        </div>
      );
    }

    return visibleElements;
  }, [visibleRange, items, getItemKey, itemPositions, itemHeights, renderItem]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (scrollTimeout.current) {
        clearTimeout(scrollTimeout.current);
      }
    };
  }, []);

  return (
    <div
      ref={scrollElementRef}
      className={`overflow-auto ${className}`}
      style={{ height: `${height}px` }}
      onScroll={handleScroll}
    >
      <div
        style={{
          position: 'relative',
          height: `${totalHeight}px`,
          width: '100%',
        }}
      >
        {visibleItems}
      </div>
    </div>
  );
}

// Memoized version for better performance
export const MemoizedVirtualList = React.memo(VirtualList) as typeof VirtualList;