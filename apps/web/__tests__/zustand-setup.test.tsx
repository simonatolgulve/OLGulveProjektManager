import { renderHook, act } from '@testing-library/react';
import { create } from 'zustand';

// Test store interface
interface TestStore {
  count: number;
  theme: 'light' | 'dark';
  increment: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
}

// Test store implementation
const useTestStore = create<TestStore>((set) => ({
  count: 0,
  theme: 'light',
  increment: () => set((state) => ({ count: state.count + 1 })),
  setTheme: (theme) => set({ theme }),
}));

describe('Zustand Setup', () => {
  it('should create a basic store with state management', () => {
    const { result } = renderHook(() => useTestStore());
    
    expect(result.current.count).toBe(0);
    expect(result.current.theme).toBe('light');
    expect(typeof result.current.increment).toBe('function');
    expect(typeof result.current.setTheme).toBe('function');
  });

  it('should update state when actions are called', () => {
    const { result } = renderHook(() => useTestStore());
    
    act(() => {
      result.current.increment();
    });
    
    expect(result.current.count).toBe(1);
    
    act(() => {
      result.current.setTheme('dark');
    });
    
    expect(result.current.theme).toBe('dark');
  });

  it('should maintain state consistency across multiple hook calls', () => {
    const { result: result1 } = renderHook(() => useTestStore());
    const { result: result2 } = renderHook(() => useTestStore());
    
    act(() => {
      result1.current.increment();
    });
    
    expect(result1.current.count).toBe(result2.current.count);
    expect(result2.current.count).toBe(2); // Previous test incremented to 1
  });
});