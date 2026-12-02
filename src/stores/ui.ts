import { create } from 'zustand'

type UiState = {
  dark: boolean
  toggleTheme: () => void
}

export const useUiStore = create<UiState>((set) => ({
  dark: localStorage.getItem('pc-theme') === 'dark',
  toggleTheme: () =>
    set((state) => {
      const dark = !state.dark
      localStorage.setItem('pc-theme', dark ? 'dark' : 'light')
      return { dark }
    }),
}))
