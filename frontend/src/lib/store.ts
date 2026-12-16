import { create } from 'zustand'

interface AppState {
  sidebarOpen: boolean
  theme: 'light' | 'dark'
  activeRepoId: number | null
  navigatingTo: string | null
  navStartedAt: number | null
  toggleSidebar: () => void
  setTheme: (t: 'light' | 'dark') => void
  setActiveRepo: (id: number | null) => void
  startNavigation: (href: string) => void
  finishNavigation: () => void
}

export const useAppStore = create<AppState>((set) => ({
  sidebarOpen: true,
  theme: 'light',
  activeRepoId: null,
  navigatingTo: null,
  navStartedAt: null,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setTheme: (theme) => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark')
    }
    set({ theme })
  },
  setActiveRepo: (activeRepoId) => set({ activeRepoId }),
  startNavigation: (href) => set({ navigatingTo: href, navStartedAt: Date.now() }),
  finishNavigation: () => set({ navigatingTo: null, navStartedAt: null }),
}))
