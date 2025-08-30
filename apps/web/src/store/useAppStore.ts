import { create } from 'zustand';

export interface AppState {
  theme: 'light' | 'dark';
  sidebarOpen: boolean;
  user: {
    id?: string;
    name?: string;
    email?: string;
  } | null;
}

export interface AppActions {
  setTheme: (theme: 'light' | 'dark') => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setUser: (user: AppState['user']) => void;
  reset: () => void;
}

export type AppStore = AppState & AppActions;

const initialState: AppState = {
  theme: 'light',
  sidebarOpen: false,
  user: null,
};

export const useAppStore = create<AppStore>((set) => ({
  ...initialState,
  
  setTheme: (theme) => set({ theme }),
  
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  
  setUser: (user) => set({ user }),
  
  reset: () => set(initialState),
}));