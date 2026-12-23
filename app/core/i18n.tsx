import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { LangCode } from './types';

const LANG_STORAGE_KEY = 'ejeephero_lang';

interface I18nContextValue {
  lang: LangCode;
  setLang: (next: LangCode) => void;
  t: (en: string, fil: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readStoredLang(): LangCode {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'fil') {
      return saved;
    }
  } catch {
    // Ignore restricted storage access
  }
  return 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LangCode>(readStoredLang);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'fil' ? 'tl' : 'en';
    }
  }, [lang]);

  const setLang = useCallback((next: LangCode) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const t = useCallback((en: string, fil: string) => (lang === 'fil' ? fil : en), [lang]);

  const value = useMemo<I18nContextValue>(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
