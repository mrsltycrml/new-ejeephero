import { Bus, Globe, LogOut, Moon, Shield, Sun } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { useTheme } from '../core/theme';
import { navigateTo } from '../core/transitStore';

interface DriverTopChromeProps {
  isAdmin?: boolean;
  onSignOut?: () => void;
  signedIn?: boolean;
  subtitle?: string;
}

export function DriverTopChrome({
  isAdmin,
  onSignOut,
  signedIn,
  subtitle,
}: DriverTopChromeProps) {
  const { lang, setLang, t } = useI18n();
  const { isDark, setMode } = useTheme();

  return (
    <header className="safe-pt sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-3 py-2 backdrop-blur-xl dark:border-slate-800/90 dark:bg-slate-950/85">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 ring-1 ring-sky-500/30 dark:text-sky-400 dark:ring-sky-400/35">
          <Bus className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex items-baseline gap-1.5">
          <h1 className="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
            {subtitle || t('e-Sakay Driver', 'e-Sakay Drayber')}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMode(isDark ? 'light' : 'dark')}
          className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-slate-100/90 text-slate-700 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          aria-label={isDark ? t('Light theme', 'Maliwanag') : t('Dark theme', 'Madilim')}
          title={isDark ? t('Light theme', 'Maliwanag') : t('Dark theme', 'Madilim')}
        >
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
          className="inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/90 px-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          aria-label={t('Switch language', 'Palitan ang wika')}
        >
          <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span>{lang === 'en' ? 'EN' : 'FIL'}</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => navigateTo('/supervisor')}
            className="inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-2.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-500/25 active:scale-[0.97] dark:text-indigo-200"
            aria-label={t('Supervisor', 'Ops')}
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t('Ops', 'Ops')}</span>
          </button>
        )}

        {signedIn && onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-slate-100/90 text-slate-700 transition hover:bg-rose-50 hover:text-rose-600 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
            aria-label={t('Sign Out', 'Labas')}
            title={t('Sign Out', 'Labas')}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
