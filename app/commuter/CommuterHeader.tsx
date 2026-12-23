import { BusFront, Monitor, Settings, ShieldAlert } from 'lucide-react';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';

interface CommuterHeaderProps {
  liveCount: number;
  loadingFleet: boolean;
  onOpenSettings: () => void;
  onOpenSos: () => void;
}

export function CommuterHeader({
  liveCount,
  loadingFleet,
  onOpenSettings,
  onOpenSos,
}: CommuterHeaderProps) {
  const { t } = useI18n();
  const { isAdmin, isApprovedDriver } = useAuth();
  const hasLive = liveCount > 0;

  return (
    <header
      className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/85"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-5">
        {/* Left: Brand & honest live fleet count pill */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex min-w-0 items-center gap-2 rounded-full border border-slate-200/90 bg-slate-50/90 px-3 py-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
            <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              {hasLive ? (
                <>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </>
              ) : (
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-slate-400 dark:bg-slate-500" />
              )}
            </span>
            <span className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              e-Sakay · Route 1
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                hasLive
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
              aria-live="polite"
            >
              {loadingFleet
                ? t('Sync…', 'Sync…')
                : `${liveCount}\u00A0${t('Live', 'Live')}`}
            </span>
          </div>
        </div>

        {/* Right: Optional quick portal switcher, Settings & high-contrast 1-tap SOS */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigateTo('/supervisor')}
              aria-label={t('Open Supervisor Portal', 'Buksan ang Supervisor Portal')}
              className="hidden h-10 items-center justify-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 sm:inline-flex dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Supervisor</span>
            </button>
          )}
          {!isAdmin && isApprovedDriver && (
            <button
              type="button"
              onClick={() => navigateTo('/driver')}
              aria-label={t('Open Driver Cockpit', 'Buksan ang Driver Cockpit')}
              className="hidden h-10 items-center justify-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 sm:inline-flex dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <BusFront className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Driver</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={t('Open settings, language, theme, and contacts', 'Buksan ang settings, wika, tema, at mga kontak')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-xs transition active:scale-[0.97] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{t('Settings', 'Settings')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSos}
            aria-label={t('Emergency SOS — 5 second alert', 'Emergency SOS — 5 segundong alerto')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-red-600 px-3.5 text-sm font-bold tracking-wide text-white shadow-sm shadow-red-600/30 transition active:scale-[0.96] hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:bg-red-600 dark:hover:bg-red-500"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>SOS</span>
          </button>
        </div>
      </div>
    </header>
  );
}
