'use client';

import { useState, useEffect, useCallback } from 'react';

interface ReviewItemStats {
  total: number;
  pending: number;
  inReview: number;
  approved: number;
  rejected: number;
  byPriority: Record<string, number>;
  byType: Record<string, number>;
}

export function useReviewItemsCount() {
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCount = useCallback(async () => {
    try {
      const response = await fetch('/api/proxy/review-items/stats');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const stats: ReviewItemStats = await response.json();
      const pendingCount = stats.pending + stats.inReview;
      setCount(pendingCount);
      setError(null);
    } catch (err) {
      console.error('Failed to fetch review items count:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch count');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCount();
    
    // Poll every 30 seconds for real-time updates
    const interval = setInterval(fetchCount, 30000);
    
    return () => clearInterval(interval);
  }, [fetchCount]);

  return { count, loading, error, refetch: fetchCount };
}