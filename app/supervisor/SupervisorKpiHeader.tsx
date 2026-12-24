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
        rain: { Icon: CloudRain, cls: 'border-[#0A2540]/20 bg-[#EBF2FF] text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#102647] dark:text-[#FACC15]' },
        heat: { Icon: Flame, cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
        cloudy: { Icon: Cloud, cls: 'border-[#0A2540]/15 bg-[#F4F7FC] text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-blue-100' },
        clear: { Icon: Sun, cls: 'border-[#FACC15]/60 bg-[#FEF9C3] text-[#854D0E] dark:border-[#FACC15]/40 dark:bg-[#FACC15]/15 dark:text-[#FACC15]' },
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
      label: t('Active', 'Aktibo'),
      value: metrics.activeUnits,
      targetPage: 'map',
      icon: Radio,
      accent: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300',
    },
    {
      key: 'speed',
      label: t('Overspeed', 'Mabilis'),
      value: metrics.overspeedEvents,
      targetPage: 'compliance',
      icon: Gauge,
      accent: 'text-[#854D0E] bg-[#FEF9C3] dark:bg-[#FACC15]/20 dark:text-[#FACC15]',
    },
    {
      key: 'cuts',
      label: t('Trip Cuts', 'Putol'),
      value: metrics.tripCuttingFlags,
      targetPage: 'compliance',
      icon: Scissors,
      accent: 'text-orange-600 bg-orange-50 dark:bg-orange-500/15 dark:text-orange-300',
    },
    {
      key: 'sos',
      label: t('Open SOS', 'Bukas SOS'),
      value: metrics.openIncidents,
      targetPage: 'incidents',
      icon: ShieldAlert,
      accent: metrics.openIncidents > 0
        ? 'text-red-600 bg-red-50 dark:bg-red-500/15 dark:text-red-300'
        : 'text-[#0A2540] bg-[#EBF2FF] dark:bg-[#081529] dark:text-blue-200',
      pulse: metrics.openIncidents > 0,
    },
  ];

  return (
    <header className="apple-glass no-print safe-pt sticky top-0 z-30 border-b border-[#0A2540]/12 bg-[#F4F7FC]/85 px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] backdrop-blur-xl sm:px-4 sm:py-2.5 dark:border-[#1E3A5F] dark:bg-[#061121]/85 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] lg:px-6">
      <div className="mb-2 flex items-center justify-between gap-2 sm:mb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label={t('Open navigation menu', 'Buksan ang menu')}
            onClick={onOpenDrawer}
            className="apple-press inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl border border-[#0A2540]/12 bg-white/90 text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:bg-[#102647] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <p className="apple-display truncate text-sm font-bold tracking-tight text-[#0A2540] dark:text-slate-50">
              Makati R1
            </p>
            <span className="hidden items-center gap-1 rounded-full border border-[#0A2540]/12 bg-white/90 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-500 sm:inline-flex dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-blue-200/75">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {formatTime(lastSyncedAt)}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {weather && weatherMeta && (
            <span
              title={`${weather.conditionLabel} · Feels ${Math.round(weather.feelsLikeC)}°C · ${weather.windKph} km/h`}
              className={cx('inline-flex h-10 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold tabular-nums', weatherMeta.cls)}
            >
              <weatherMeta.Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{Math.round(weather.tempC)}°C</span>
            </span>
          )}

          {onToggleSound && (
            <button
              type="button"
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? t('Mute alerts', 'I-mute ang alerto') : t('Unmute alerts', 'I-on ang tunog')}
              title={soundEnabled ? t('Audio ON', 'May tunog') : t('Muted', 'Naka-mute')}
              onClick={onToggleSound}
              className={cx(
                'apple-press inline-flex h-10 w-10 touch-manipulation items-center justify-center rounded-xl border transition-transform duration-100 active:scale-[0.97]',
                soundEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-[#0A2540]/12 bg-white text-slate-500 hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-blue-200/75 dark:hover:bg-[#102647]',
              )}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
          )}

          {onRequestNotifications && !notifEnabled && (
            <button
              type="button"
              aria-label={t('Enable alerts', 'Paganahin ang alerto')}
              title={t('Enable alerts', 'Paganahin ang alerto')}
              onClick={onRequestNotifications}
              className="apple-press hidden h-10 w-10 touch-manipulation items-center justify-center rounded-xl border border-[#FACC15]/70 bg-[#FEF9C3] text-[#854D0E] transition-transform duration-100 hover:bg-[#FACC15]/30 active:scale-[0.97] sm:inline-flex dark:border-[#FACC15]/50 dark:bg-[#FACC15]/15 dark:text-[#FACC15] dark:hover:bg-[#FACC15]/25"
            >
              <Bell className="h-4 w-4" />
            </button>
          )}

          {onOpenShortcuts && (
            <button
              type="button"
              aria-label={t('Shortcuts', 'Mga shortcut')}
              title={t('Shortcuts (?)', 'Mga shortcut (?)')}
              onClick={onOpenShortcuts}
              className="apple-press hidden h-10 w-10 touch-manipulation items-center justify-center rounded-xl border border-[#0A2540]/12 bg-white text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] lg:inline-flex dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-blue-100 dark:hover:bg-[#102647]"
            >
              <Keyboard className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            aria-label={t('Refresh', 'I-refresh')}
            title={t('Refresh', 'I-refresh')}
            onClick={onRefresh}
            disabled={refreshing}
            className="apple-press inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-[#0A2540]/12 bg-white px-3 text-xs font-semibold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] disabled:opacity-60 sm:min-h-10 dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:bg-[#102647]"
          >
            <RefreshCw className={cx('h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]', refreshing && 'animate-spin')} />
            <span className="hidden sm:inline">{refreshing ? t('Sync…', 'Sync…') : t('Refresh', 'I-refresh')}</span>
          </button>
        </div>
      </div>

      {/* Single-row KPI pills on phones (< sm) */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5 sm:hidden">
        {[
          { key: 'units', label: t('Active', 'Aktibo'), value: metrics.activeUnits, page: 'map' as SupervisorPageId, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800' },
          { key: 'speed', label: t('Overspeed', 'Mabilis'), value: metrics.overspeedEvents, page: 'compliance' as SupervisorPageId, cls: 'bg-[#FEF9C3] text-[#854D0E] border-[#FACC15]/60 dark:bg-[#FACC15]/15 dark:text-[#FACC15] dark:border-[#FACC15]/40' },
          { key: 'cuts', label: t('Trip Cuts', 'Putol'), value: metrics.tripCuttingFlags, page: 'compliance' as SupervisorPageId, cls: 'bg-orange-50 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800' },
          {
            key: 'sos',
            label: t('Open SOS', 'SOS'),
            value: metrics.openIncidents,
            page: 'incidents' as SupervisorPageId,
            cls: metrics.openIncidents > 0
              ? 'bg-red-50 text-red-800 border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800'
              : 'bg-white text-[#0A2540] border-[#0A2540]/12 dark:bg-[#0C1D36] dark:text-blue-100 dark:border-[#1E3A5F]',
          },
        ].map(pill => (
          <button
            key={pill.key}
            type="button"
            onClick={() => onSelectPage(pill.page)}
            className={cx(
              'apple-press inline-flex min-h-10 shrink-0 touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[11px] font-bold tabular-nums transition-transform duration-100 active:scale-[0.97]',
              pill.cls,
            )}
          >
            <span>{pill.label}</span>
            <span className="rounded-full bg-white/85 px-1.5 py-0.5 text-[10px] leading-none dark:bg-[#061121]/70">
              {pill.value}
            </span>
          </button>
        ))}
      </div>

      {/* Crisp 4-KPI card strip on tablet & desktop (>= sm) */}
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
                'apple-press flex min-h-[60px] touch-manipulation items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition-transform duration-100 active:scale-[0.97] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
                card.pulse
                  ? 'border-red-300 bg-red-50/70 hover:border-red-400 dark:border-red-500/40 dark:bg-red-500/10'
                  : 'border-[#0A2540]/12 bg-white/95 hover:border-[#0A2540]/30 dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:hover:border-[#FACC15]/50',
                isTarget && 'border-[#0A2540] ring-1 ring-[#0A2540]/30 dark:border-[#FACC15] dark:ring-[#FACC15]/40',
              )}
            >
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-blue-200/75">
                  {card.label}
                </p>
                <p className="apple-display text-2xl font-bold leading-tight tracking-tight text-[#0A2540] tabular-nums dark:text-slate-50">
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
