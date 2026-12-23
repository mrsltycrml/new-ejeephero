import { Bell, Cloud, CloudLightning, CloudRain, Flame, Keyboard, Menu, RefreshCw, Radio, Gauge, Scissors, ShieldAlert, Sun, Volume2, VolumeX } from 'lucide-react';
import { useI18n } from '../core/i18n';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';
import type { SupervisorPageId } from './supervisorConstants';
import { cx, formatTime } from './ui';

export interface KpiMetrics {
  activeUnits: number;
  overspeedEvents: number;
  tripCuttingFlags: number;
  openIncidents: number;
}

interface SupervisorKpiHeaderProps {
  metrics: KpiMetrics;
  activePage: SupervisorPageId;
  onSelectPage: (page: SupervisorPageId) => void;
  onOpenDrawer: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  lastSyncedAt: string | null;
  weather?: MakatiWeatherSnapshot | null;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  notifEnabled?: boolean;
  onRequestNotifications?: () => void;
  onOpenShortcuts?: () => void;
}

export function SupervisorKpiHeader({
  metrics,
  activePage,
  onSelectPage,
  onOpenDrawer,
  onRefresh,
  refreshing,
  lastSyncedAt,
  weather,
  soundEnabled = true,
  onToggleSound,
  notifEnabled = false,
  onRequestNotifications,
  onOpenShortcuts,
}: SupervisorKpiHeaderProps) {
  const { t } = useI18n();

  const weatherMeta = weather
    ? {
        storm: { Icon: CloudLightning, cls: 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300' },
        rain: { Icon: CloudRain, cls: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300' },
        heat: { Icon: Flame, cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
        cloudy: { Icon: Cloud, cls: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300' },
        clear: { Icon: Sun, cls: 'border-amber-200/80 bg-amber-50/70 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300' },
      }[weather.severity]
    : null;

  const cards: Array<{
    key: string;
    label: string;
    value: number;
    targetPage: SupervisorPageId;
    icon: typeof Radio;
    accent: string;
    pulse?: boolean;
  }> = [
    {
      key: 'units',
      label: t('Active Units', 'Aktibong Yunit'),
      value: metrics.activeUnits,
      targetPage: 'map',
      icon: Radio,
      accent: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300',
    },
    {
      key: 'speed',
      label: t('Overspeed Events', 'Sobra sa Bilis'),
      value: metrics.overspeedEvents,
      targetPage: 'compliance',
      icon: Gauge,
      accent: 'text-amber-600 bg-amber-50 dark:bg-amber-500/15 dark:text-amber-300',
    },
    {
      key: 'cuts',
      label: t('Trip-Cutting Flags', 'Putol na Biyahe'),
      value: metrics.tripCuttingFlags,
      targetPage: 'compliance',
      icon: Scissors,
      accent: 'text-orange-600 bg-orange-50 dark:bg-orange-500/15 dark:text-orange-300',
    },
    {
      key: 'sos',
      label: t('Open SOS / Incidents', 'Bukas na SOS / Insidente'),
      value: metrics.openIncidents,
      targetPage: 'incidents',
      icon: ShieldAlert,
      accent: metrics.openIncidents > 0
        ? 'text-red-600 bg-red-50 dark:bg-red-500/15 dark:text-red-300'
        : 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-300',
      pulse: metrics.openIncidents > 0,
    },
  ];

  return (
    <header className="no-print safe-pt sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-4 sm:py-3 dark:border-slate-800 dark:bg-slate-900/95 lg:px-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 sm:mb-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label={t('Open navigation menu', 'Buksan ang menu')}
            onClick={onOpenDrawer}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0066CC] dark:text-blue-400">
              {t('Makati Route 1 Command Deck', 'Makati Route 1 Kontrol')}
            </p>
            <p className="text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              {t('Synced:', 'Huling update:')} <span className="tabular-nums">{formatTime(lastSyncedAt)}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {weather && weatherMeta && (
            <span
              title={`${weather.conditionLabel} · Feels like ${Math.round(weather.feelsLikeC)}°C · Wind ${weather.windKph} km/h`}
              className={cx('inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold tabular-nums', weatherMeta.cls)}
            >
              <weatherMeta.Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{Math.round(weather.tempC)}°C</span>
              <span className="hidden md:inline font-medium opacity-85">{weather.conditionLabel}</span>
            </span>
          )}

          {onToggleSound && (
            <button
              type="button"
              aria-pressed={soundEnabled}
              title={soundEnabled ? t('Dispatch audio alerts ON', 'May tunog ang alerto') : t('Dispatch audio alerts muted', 'Naka-mute ang alerto')}
              onClick={onToggleSound}
              className={cx(
                'inline-flex items-center justify-center rounded-lg border p-1.5 text-xs font-semibold transition-colors',
                soundEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
              )}
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
          )}

          {onRequestNotifications && !notifEnabled && (
            <button
              type="button"
              title={t('Enable desktop SOS notifications', 'Paganahin ang desktop notification')}
              onClick={onRequestNotifications}
              className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <Bell className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{t('Alerts', 'Alerto')}</span>
            </button>
          )}

          {onOpenShortcuts && (
            <button
              type="button"
              title={t('Keyboard shortcuts (?)', 'Mga shortcut (?)')}
              onClick={onOpenShortcuts}
              className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>?</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={cx('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            <span>{refreshing ? t('Syncing…', 'Nag-a-update…') : t('Refresh', 'I-refresh')}</span>
          </button>
        </div>
      </div>

      {/* Slim single-row KPI pills on narrow phones (< sm) */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5 sm:hidden">
        {[
          { key: 'units', label: t('Active', 'Aktibo'), value: metrics.activeUnits, page: 'map' as SupervisorPageId, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800' },
          { key: 'speed', label: t('Speed', 'Bilis'), value: metrics.overspeedEvents, page: 'compliance' as SupervisorPageId, cls: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800' },
          { key: 'cuts', label: t('Cuts', 'Putol'), value: metrics.tripCuttingFlags, page: 'compliance' as SupervisorPageId, cls: 'bg-orange-50 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800' },
          {
            key: 'sos',
            label: 'SOS',
            value: metrics.openIncidents,
            page: 'incidents' as SupervisorPageId,
            cls: metrics.openIncidents > 0
              ? 'bg-red-50 text-red-800 border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800'
              : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
          },
        ].map(pill => (
          <button
            key={pill.key}
            type="button"
            onClick={() => onSelectPage(pill.page)}
            className={cx(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap tabular-nums',
              pill.cls,
            )}
          >
            <span>{pill.label}</span>
            <span className="rounded-full bg-white/75 px-1.5 py-0.5 text-[10px] leading-none dark:bg-slate-950/60">
              {pill.value}
            </span>
          </button>
        ))}
      </div>

      {/* Full KPI card grid on tablet & Windows desktop (>= sm) */}
      <div className="hidden grid-cols-2 gap-2.5 sm:grid xl:grid-cols-4">
        {cards.map(card => {
          const Icon = card.icon;
          const isTarget = activePage === card.targetPage && (card.key !== 'speed' && card.key !== 'cuts');
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onSelectPage(card.targetPage)}
              className={cx(
                'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all',
                card.pulse
                  ? 'border-red-300 bg-red-50/60 hover:border-red-400 dark:border-red-500/40 dark:bg-red-500/10'
                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700',
                isTarget && 'ring-1 ring-[#0066CC]/40',
              )}
            >
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
                <p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
                  {card.value}
                </p>
              </div>
              <span className={cx('relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', card.accent)}>
                {card.pulse && (
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-ping rounded-full bg-red-500" />
                )}
                <Icon className="h-4 w-4" />
              </span>
            </button>
          );
        })}
      </div>
    </header>
  );
}
