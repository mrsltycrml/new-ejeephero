import React, { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getColors, LIGHT_COLORS, type AppColors } from '../constants/theme';

export type ThemeMode = 'system' | 'light' | 'dark';

type ThemeContextValue = {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  isDark: boolean;
  colors: AppColors;
};

const STORAGE_KEY = 'esakay_theme_mode_v1';

const DEFAULT_VALUE: ThemeContextValue = {
  mode: 'system',
  setMode: () => {},
  isDark: false,
  colors: LIGHT_COLORS,
};

const ThemeContext = createContext<ThemeContextValue>(DEFAULT_VALUE);

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

function readInitialWebMode(): ThemeMode {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    return isThemeMode(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

function readWebSystemDark(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return false;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const nativeScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(readInitialWebMode);
  const [webSystemDark, setWebSystemDark] = useState<boolean>(readWebSystemDark);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        if (active && isThemeMode(raw)) setModeState(raw);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handle = (event: MediaQueryListEvent) => setWebSystemDark(event.matches);
    setWebSystemDark(mq.matches);
    mq.addEventListener?.('change', handle);
    return () => mq.removeEventListener?.('change', handle);
  }, []);

  const isDark = mode === 'dark' || (mode === 'system' && (Platform.OS === 'web' ? webSystemDark : nativeScheme === 'dark'));

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.theme = isDark ? 'dark' : 'light';
    root.style.colorScheme = isDark ? 'dark' : 'light';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = isDark ? '#000000' : '#F2F2F7';
  }, [isDark]);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try { window.localStorage?.setItem(STORAGE_KEY, next); } catch {}
    } else {
      void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
    }
  };

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, setMode, isDark, colors: getColors(isDark) }),
    [mode, isDark],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
