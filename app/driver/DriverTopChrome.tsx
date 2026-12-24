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
    <header className="apple-glass safe-pt sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#0A2540]/10 bg-white/85 px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#061121]/85 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/25 dark:bg-[#FACC15] dark:text-[#0A2540]">
          <Bus className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex items-baseline gap-1.5">
          <h1 className="apple-display truncate text-sm font-extrabold tracking-tight text-[#0A2540] dark:text-slate-50">
            {subtitle || t('e-Sakay Driver', 'Drayber')}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMode(isDark ? 'light' : 'dark')}
          className="apple-press inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC]/90 text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36]/90 dark:text-[#FACC15] dark:hover:bg-[#102647]"
          aria-label={isDark ? t('Light theme', 'Maliwanag') : t('Dark theme', 'Madilim')}
          title={isDark ? t('Light theme', 'Maliwanag') : t('Dark theme', 'Madilim')}
        >
          {isDark ? (
            <Sun className="h-4 w-4 text-[#FACC15]" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4 text-[#0A2540]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
          className="apple-press inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC]/90 px-2.5 text-xs font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36]/90 dark:text-slate-100 dark:hover:bg-[#102647]"
          aria-label={t('Switch language', 'Palitan ang wika')}
        >
          <Globe className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
          <span>{lang === 'en' ? 'EN' : 'FIL'}</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => navigateTo('/supervisor')}
            className="apple-press inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-xl border border-[#0A2540]/20 bg-[#EBF2FF] px-2.5 text-xs font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#DCE8FF] active:scale-[0.97] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FACC15]"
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
            className="apple-press inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC]/90 text-[#0A2540] transition-transform duration-100 hover:bg-red-50 hover:text-red-600 active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36]/90 dark:text-slate-200 dark:hover:bg-red-950/60 dark:hover:text-red-300"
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
