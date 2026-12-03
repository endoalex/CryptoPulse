'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface SessionState {
  user: {
    id: string;
    email: string;
    displayName: string | null;
    roles: string[];
    isDeveloper: boolean;
    emailVerified: boolean;
  } | null;
  setUser: (user: SessionState['user']) => void;
  clear: () => void;
}

/** Session snapshot for UI rendering. Authorization is always re-checked by the API. */
export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      user: null,
      setUser: (user) => set({ user }),
      clear: () => set({ user: null }),
    }),
    { name: 'cryptopulse-session' },
  ),
);

export interface PreferencesState {
  favorites: string[];
  toggleFavorite: (symbol: string) => void;
  quote: string;
  setQuote: (quote: string) => void;
  compact: boolean;
  toggleCompact: () => void;
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      favorites: [],
      toggleFavorite: (symbol) =>
        set((state) => ({
          favorites: state.favorites.includes(symbol)
            ? state.favorites.filter((s) => s !== symbol)
            : [...state.favorites, symbol],
        })),
      quote: 'USDT',
      setQuote: (quote) => set({ quote }),
      compact: false,
      toggleCompact: () => set((state) => ({ compact: !state.compact })),
    }),
    { name: 'cryptopulse-preferences' },
  ),
);
