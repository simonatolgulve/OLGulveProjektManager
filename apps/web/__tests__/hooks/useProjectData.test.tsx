/**
 * Unit tests for useProjectData hook
 * Tests data fetching, caching, and state management
 */

import { renderHook, waitFor } from '@testing-library/react';
import { useProjectData } from '@/lib/hooks/useProjectData';
import { mockApiResponses, mockProjects } from '../fixtures/test-data';

// Mock fetch
global.fetch = jest.fn();
const mockFetch = fetch as jest.MockedFunction<typeof fetch>;

describe('useProjectData hook', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockClear();
  });

  describe('project data fetching', () => {
    it('should fetch and return project data successfully', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockApiResponses.projects.success,
      } as Response);

      const { result } = renderHook(() => useProjectData());

      expect(result.current.loading).toBe(true);
      expect(result.current.projects).toEqual([]);

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.projects).toEqual(mockApiResponses.projects.success.data);
      expect(result.current.error).toBeNull();
    });

    it('should handle API errors gracefully', async () => {
      const errorMessage = 'Failed to fetch projects';
      mockFetch.mockRejectedValueOnce(new Error(errorMessage));

      const { result } = renderHook(() => useProjectData());

      expect(result.current.loading).toBe(true);

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.projects).toEqual([]);
      expect(result.current.error).toBe(errorMessage);
    });

    it('should handle HTTP error responses', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: 'Projects not found' }),
      } as Response);

      const { result } = renderHook(() => useProjectData());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.projects).toEqual([]);
      expect(result.current.error).toBe('Failed to fetch projects');
    });
  });

  describe('individual project fetching', () => {
    it('should fetch individual project by ID', async () => {
      const projectId = 'proj_001';
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockProjects.activeProject,
      } as Response);

      const { result } = renderHook(() => useProjectData(projectId));

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.project).toEqual(mockProjects.activeProject);
      expect(mockFetch).toHaveBeenCalledWith(`/api/proxy/projects/${projectId}`);
    });

    it('should handle project not found', async () => {
      const projectId = 'nonexistent';
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: 'Project not found' }),
      } as Response);

      const { result } = renderHook(() => useProjectData(projectId));

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.project).toBeNull();
      expect(result.current.error).toBe('Failed to fetch project');
    });
  });

  describe('caching behavior', () => {
    it('should cache project data and avoid duplicate requests', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockApiResponses.projects.success,
      } as Response);

      // First render
      const { result: result1 } = renderHook(() => useProjectData());
      
      await waitFor(() => {
        expect(result1.current.loading).toBe(false);
      });

      // Second render should use cached data
      const { result: result2 } = renderHook(() => useProjectData());

      expect(result2.current.loading).toBe(false);
      expect(result2.current.projects).toEqual(mockApiResponses.projects.success.data);
      
      // Should only have made one API call
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should refresh data when refresh function is called', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockApiResponses.projects.success,
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            ...mockApiResponses.projects.success,
            data: [mockProjects.completedProject]
          }),
        } as Response);

      const { result } = renderHook(() => useProjectData());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.projects).toHaveLength(2);

      // Trigger refresh
      result.current.refresh();

      await waitFor(() => {
        expect(result.current.projects).toHaveLength(1);
      });

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('loading states', () => {
    it('should show loading state during initial fetch', () => {
      mockFetch.mockImplementation(() => new Promise(() => {})); // Never resolves

      const { result } = renderHook(() => useProjectData());

      expect(result.current.loading).toBe(true);
      expect(result.current.projects).toEqual([]);
      expect(result.current.error).toBeNull();
    });

    it('should show loading state during refresh', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockApiResponses.projects.success,
        } as Response)
        .mockImplementation(() => new Promise(() => {})); // Second call never resolves

      const { result } = renderHook(() => useProjectData());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // Trigger refresh
      result.current.refresh();

      expect(result.current.loading).toBe(true);
      expect(result.current.projects).toEqual(mockApiResponses.projects.success.data); // Should keep existing data
    });
  });

  describe('memory management', () => {
    it('should cleanup on unmount', async () => {
      const abortSpy = jest.spyOn(AbortController.prototype, 'abort');
      
      mockFetch.mockImplementation(() => new Promise(() => {})); // Never resolves

      const { unmount } = renderHook(() => useProjectData());

      unmount();

      expect(abortSpy).toHaveBeenCalled();
      abortSpy.mockRestore();
    });
  });

  describe('edge cases', () => {
    it('should handle empty project list', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [], total: 0, page: 1, limit: 10 }),
      } as Response);

      const { result } = renderHook(() => useProjectData());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.projects).toEqual([]);
      expect(result.current.error).toBeNull();
    });

    it('should handle malformed response data', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => null,
      } as Response);

      const { result } = renderHook(() => useProjectData());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.projects).toEqual([]);
      expect(result.current.error).toBe('Invalid response format');
    });

    it('should handle network timeout', async () => {
      mockFetch.mockRejectedValueOnce(new DOMException('AbortError', 'AbortError'));

      const { result } = renderHook(() => useProjectData());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.error).toBe('Request timeout');
    });
  });
});