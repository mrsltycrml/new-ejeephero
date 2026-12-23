import { Bus, Globe, LogOut } from 'lucide-react';
import { useI18n } from '../core/i18n';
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

  return (
    <header className="safe-pt flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/95 px-4 py-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 ring-1 ring-sky-400/35 text-sky-400">
          <Bus className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
            e-Sakay Makati
          </p>
          <h1 className="text-sm font-bold text-slate-50 leading-tight break-words">
            {subtitle || t('Driver Cockpit', 'Cockpit ng Drayber')}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 active:scale-[0.98]"
          aria-label={t('Switch language', 'Palitan ang wika')}
        >
          <Globe className="h-3.5 w-3.5 text-sky-400" />
          <span>{lang === 'en' ? 'EN' : 'FIL'}</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => navigateTo('/supervisor')}
            className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
          >
            {t('Supervisor', 'Superbisor')}
          </button>
        )}

        {signedIn && onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            title={t('Sign Out', 'Mag-sign Out')}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="sr-only sm:not-sr-only">{t('Out', 'Labas')}</span>
          </button>
        )}
      </div>
    </header>
  );
}
