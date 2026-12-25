import { BusFront, Cloud, CloudLightning, CloudRain, Flame, Monitor, Route, Settings, ShieldAlert, Sun } from 'lucide-react';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';

interface CommuterHeaderProps {
  liveCount: number;
  loadingFleet: boolean;
  weather?: MakatiWeatherSnapshot | null;
  onOpenSettings: () => void;
  onOpenSos: () => void;
  onRefreshFleet?: () => void;
  floating?: boolean;
}

export function CommuterHeader({
  liveCount,
  loadingFleet,
  weather,
  onOpenSettings,
  onOpenSos,
  onRefreshFleet,
  floating = false,
}: CommuterHeaderProps) {
  const { t } = useI18n();
  const { isAdmin, isApprovedDriver } = useAuth();
  const hasLive = liveCount > 0;

  const weatherMeta = weather
    ? {
        storm: {
          Icon: CloudLightning,
          cls: floating
            ? 'border-red-200/90 bg-red-50/92 text-red-700 shadow-lg shadow-[#0A2540]/12 dark:border-red-800/80 dark:bg-red-950/88 dark:text-red-300'
            : 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300',
        },
        rain: {
          Icon: CloudRain,
          cls: floating
            ? 'border-[#0A2540]/18 bg-[#EBF2FF]/94 text-[#0A2540] shadow-lg shadow-[#0A2540]/12 dark:border-[#1E3A5F] dark:bg-[#0C1D36]/92 dark:text-blue-200'
            : 'border-[#0A2540]/18 bg-[#EBF2FF] text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-blue-200',
        },
        heat: {
          Icon: Flame,
          cls: floating
            ? 'border-amber-200/90 bg-amber-50/92 text-amber-800 shadow-lg shadow-[#0A2540]/12 dark:border-amber-800/80 dark:bg-amber-950/88 dark:text-amber-300'
            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
        },
        cloudy: {
          Icon: Cloud,
          cls: floating
            ? 'apple-glass border-white/80 text-[#0A2540] dark:border-[#1E3A5F] dark:text-slate-100'
            : 'border-[#0A2540]/12 bg-white/90 text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-200',
        },
        clear: {
          Icon: Sun,
          cls: floating
            ? 'apple-glass border-white/80 text-[#854D0E] dark:border-[#1E3A5F] dark:text-[#FACC15]'
            : 'border-[#FACC15]/50 bg-[#FEF9C3]/85 text-[#854D0E] dark:border-[#FACC15]/40 dark:bg-[#1C2A3F] dark:text-[#FACC15]',
        },
      }[weather.severity]
    : null;

  const pillSurface = floating
    ? 'apple-glass-thick border-white/80 dark:border-[#1E3A5F]'
    : 'apple-glass border-[#0A2540]/12 dark:border-[#1E3A5F]';

  const livePillClass = `inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums sm:gap-1.5 sm:px-2 ${
    hasLive
      ? 'bg-emerald-100/95 text-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-300'
      : 'bg-[#EBF2FF] text-[#0A2540]/75 dark:bg-[#102647] dark:text-blue-200/80'
  }`;

  const livePillContent = (
    <>
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {hasLive ? (
          <>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </>
        ) : (
          <span className="relative inline-flex h-2 w-2 rounded-full bg-[#0A2540]/35 dark:bg-blue-300/45" />
        )}
      </span>
      <span>
        {loadingFleet
          ? t('Sync…', 'Sync…')
          : `${liveCount}\u00A0${t('Live', 'Live')}`}
      </span>
    </>
  );

  return (
    <header
      className={
        floating
          ? 'no-print pointer-events-none absolute inset-x-0 top-0 z-30'
          : 'apple-glass no-print sticky top-0 z-30 border-b border-[#0A2540]/10 dark:border-[#1E3A5F]'
      }
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-2.5 sm:px-5">
        {/* Left: Brand pill with Dark Blue & Yellow icon, live count dot pill, compact weather pill */}
        <div className="pointer-events-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div className={`flex min-w-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-2 sm:gap-2 sm:pr-2.5 ${pillSurface}`}>
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/30 dark:bg-[#FACC15] dark:text-[#0A2540]"
              aria-hidden="true"
            >
              <Route className="h-4 w-4" />
            </span>
            <span className="apple-display whitespace-nowrap text-[13px] font-extrabold text-[#0A2540] sm:text-[14px] dark:text-white">
              e-Sakay
            </span>
            {onRefreshFleet ? (
              <button
                type="button"
                onClick={onRefreshFleet}
                aria-label={t('Refresh live fleet', 'I-refresh ang live fleet')}
                className={livePillClass}
                aria-live="polite"
                style={{ userSelect: 'none' }}
              >
                {livePillContent}
              </button>
            ) : (
              <span className={livePillClass} aria-live="polite">
                {livePillContent}
              </span>
            )}
          </div>

          {weather && weatherMeta && (
            <span
              title={`${weather.conditionLabel} · Feels like ${Math.round(weather.feelsLikeC)}°C · Humidity ${weather.humidityPct}%`}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1.5 text-xs font-bold tabular-nums backdrop-blur-xl sm:px-2.5 ${weatherMeta.cls}`}
            >
              <weatherMeta.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{Math.round(weather.tempC)}°</span>
            </span>
          )}
        </div>

        {/* Right: Portal pill (driver/admin), circular frosted Settings (44x44), vivid red SOS */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigateTo('/supervisor')}
              aria-label={t('Open Supervisor Portal', 'Buksan ang Supervisor Portal')}
              className="apple-press hidden h-11 min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#0A2540]/20 bg-[#EBF2FF]/92 px-3.5 text-xs font-bold text-[#0A2540] shadow-md shadow-[#0A2540]/10 backdrop-blur-xl hover:bg-[#DCE8FF] sm:inline-flex dark:border-[#FACC15]/40 dark:bg-[#102647]/92 dark:text-[#FACC15] dark:hover:bg-[#17335D]"
              style={{ userSelect: 'none' }}
            >
              <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Supervisor</span>
            </button>
          )}
          {!isAdmin && isApprovedDriver && (
            <button
              type="button"
              onClick={() => navigateTo('/driver')}
              aria-label={t('Open Driver Cockpit', 'Buksan ang Driver Cockpit')}
              className="apple-press hidden h-11 min-h-11 items-center justify-center gap-1.5 rounded-full border border-emerald-200/90 bg-emerald-50/92 px-3.5 text-xs font-bold text-emerald-700 shadow-md shadow-[#0A2540]/10 backdrop-blur-xl hover:bg-emerald-100 sm:inline-flex dark:border-emerald-800 dark:bg-emerald-950/85 dark:text-emerald-300"
              style={{ userSelect: 'none' }}
            >
              <BusFront className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Driver</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={t('Settings', 'Settings')}
            className={`apple-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-[#0A2540] hover:bg-white dark:text-slate-100 dark:hover:bg-[#102647] ${pillSurface}`}
            style={{ userSelect: 'none' }}
          >
            <Settings className="h-5 w-5 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenSos}
            aria-label={t('Emergency SOS', 'Emergency SOS')}
            className="apple-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-red-600 px-3.5 text-sm font-bold tracking-wide text-white shadow-lg shadow-red-600/35 hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 sm:px-4 dark:bg-red-600 dark:hover:bg-red-500"
            style={{ userSelect: 'none' }}
          >
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>SOS</span>
          </button>
        </div>
      </div>
    </header>
  );
}
