import { Bell, BellOff, Bus, ChevronDown, ChevronLeft, ChevronUp, Clock, Info, Lightbulb, ShieldCheck, Video } from 'lucide-react';
import { Life360DriverCard } from '../core/Life360DriverCard';
import { formatLiveAge, normalizeDisplayStopNumber } from '../core/liveTracking';
import { haversineMeters } from '../core/transitMath';
import type {
  ActiveRideLink,
  GpsFix,
  SpeedState,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { useI18n } from '../core/i18n';
import { formatMeters } from './commuterHelpers';

interface LiveMapSheetProps {
  expanded: boolean;
  onToggle: () => void;
  hasGps: boolean;
  gps?: GpsFix | null;
  stops: StopRecord[];
  activeStop: StopRecord | undefined;
  activeStopNumber: number;
  walkDistanceLabel: string | null;
  onSelectStop?: (stop: StopRecord) => void;
  arrivalAlertActive?: boolean;
  arrivalAlertLabel?: string | null;
  onToggleArrivalAlert?: () => void;
  vehicles: TrackedVehicleTelemetry[];
  selectedVehicle: TrackedVehicleTelemetry | null;
  selectedVehicleEta: number | null;
  onSelectVehicle: (vehicle: TrackedVehicleTelemetry) => void;
  onClearSelectedVehicle: () => void;
  isFollowingSelected: boolean;
  onToggleFollowSelected: () => void;
  showTrails: boolean;
  onToggleTrails: () => void;
  nextUnitEta: { vehicle: TrackedVehicleTelemetry; etaMinutes: number | null } | null;
  activeRide: ActiveRideLink | null;
  onSelectRide: (ride: ActiveRideLink) => void;
  onEndRide: () => void;
  onOpenGuidelines: () => void;
  onOpenRidePicker: () => void;
}

const SPEED_AVATAR_CLASS: Record<SpeedState, string> = {
  stopped: 'bg-slate-600',
  cruising: 'bg-emerald-600',
  caution: 'bg-amber-600',
  overspeed: 'bg-red-600 ring-4 ring-red-500/30 animate-pulse',
};

const SPEED_BADGE_CLASS: Record<SpeedState, string> = {
  stopped: 'bg-slate-200/90 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  cruising: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  caution: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
  overspeed: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
};

const SIGNAL_DOT_CLASS = {
  live: 'bg-emerald-400',
  weak: 'bg-amber-400',
  stale: 'bg-slate-400',
} as const;

function unitAvatarLabel(bodyNumber: string): string {
  const body = bodyNumber?.trim() || 'EJ';
  if (/^TEST/i.test(body)) return 'QA';
  const digits = body.replace(/\D+/g, '');
  if (digits.length >= 1) return digits.slice(-2).padStart(2, '0');
  return body.slice(0, 2).toUpperCase();
}

function cleanStopName(name: string): string {
  return name.split('/')[0].trim();
}

function shortStopName(name: string): string {
  const clean = cleanStopName(name);
  return clean.length > 14 ? `${clean.slice(0, 13)}…` : clean;
}

export function LiveMapSheet({
  expanded,
  onToggle,
  hasGps: _hasGps,
  gps,
  stops,
  activeStop,
  activeStopNumber,
  walkDistanceLabel,
  onSelectStop,
  arrivalAlertActive,
  arrivalAlertLabel,
  onToggleArrivalAlert,
  vehicles,
  selectedVehicle,
  selectedVehicleEta,
  onSelectVehicle,
  onClearSelectedVehicle,
  isFollowingSelected,
  onToggleFollowSelected,
  showTrails,
  onToggleTrails,
  nextUnitEta,
  activeRide,
  onSelectRide,
  onEndRide,
  onOpenGuidelines,
  onOpenRidePicker,
}: LiveMapSheetProps) {
  const { lang, t } = useI18n();
  const hasLive = vehicles.length > 0;

  if (selectedVehicle) {
    const isLinkedRide = activeRide?.vehicleId === selectedVehicle.id;
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 mx-auto max-w-2xl px-3">
        <div className="pointer-events-auto max-h-[62dvh] overflow-y-auto overscroll-contain rounded-3xl border border-slate-200/80 bg-white/92 p-4 shadow-2xl backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/92">
          <button
            type="button"
            onClick={onClearSelectedVehicle}
            className="mb-3 inline-flex min-h-10 items-center gap-1 rounded-full bg-slate-100/90 px-3.5 text-xs font-bold text-slate-700 transition active:scale-[0.97] hover:bg-slate-200/90 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-700"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('All Units', 'Lahat')}</span>
          </button>

          <Life360DriverCard
            vehicle={selectedVehicle}
            stops={stops}
            variant="commuter"
            isFollowing={isFollowingSelected}
            onToggleFollow={onToggleFollowSelected}
            showTrails={showTrails}
            onToggleTrails={onToggleTrails}
            onClose={onClearSelectedVehicle}
            etaMinutes={selectedVehicleEta}
            isLinkedRide={isLinkedRide}
            arrivalAlertActive={arrivalAlertActive}
            arrivalAlertMode={activeRide ? 'alight' : 'board'}
            onToggleArrivalAlert={onToggleArrivalAlert}
            onRecordRide={() =>
              onSelectRide({
                vehicleId: selectedVehicle.id,
                bodyNumber: selectedVehicle.body_number,
                plateNumber: selectedVehicle.plate_number,
                autoDetected: false,
                linkedAt: new Date().toISOString(),
              })
            }
            onEndRide={onEndRide}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 mx-auto max-w-2xl px-3">
      <div className="pointer-events-auto overflow-hidden rounded-3xl border border-slate-200/80 bg-white/88 shadow-2xl backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/88">
        {/* Collapsed header: [#1] MRT Buendia · 120m + fleet badge + chevron */}
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          title={activeStop?.name}
          className="flex min-h-14 w-full flex-col items-center px-4 pt-2 pb-2.5 text-left transition active:scale-[0.99] hover:bg-white/40 dark:hover:bg-slate-900/40"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <span className="mb-2 h-1 w-10 rounded-full bg-slate-300/90 dark:bg-slate-700" aria-hidden="true" />
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold tabular-nums text-white shadow-xs">
                {activeStopNumber}
              </span>
              <p className="truncate text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {cleanStopName(activeStop?.name ?? 'MRT Buendia')}
                {walkDistanceLabel && (
                  <span className="font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                    {' '}· {walkDistanceLabel}
                  </span>
                )}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${
                  hasLive
                    ? 'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-300'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${hasLive ? 'bg-emerald-500' : 'bg-slate-400'}`}
                  aria-hidden="true"
                />
                {vehicles.length} {t('Live', 'Live')}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100/90 text-slate-600 dark:bg-slate-800/90 dark:text-slate-300">
                {expanded ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronUp className="h-4 w-4" aria-hidden="true" />}
              </span>
            </div>
          </div>
        </button>

        {expanded && (
          <div className="max-h-[45dvh] space-y-2.5 overflow-y-auto overscroll-contain border-t border-slate-200/70 px-3.5 py-3 dark:border-slate-800/80">
            {/* Stop 1-6 horizontal tap strip */}
            {stops.length > 0 && onSelectStop && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {stops.map((stop, idx) => {
                  const num = normalizeDisplayStopNumber(stop, idx, stops);
                  const selected = activeStop?.id === stop.id;
                  const distLabel = gps ? formatMeters(haversineMeters(gps, stop)) : null;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => onSelectStop(stop)}
                      className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition active:scale-[0.97] ${
                        selected
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                          : 'border-slate-200/80 bg-white/80 text-slate-700 hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200'
                      }`}
                      style={{ touchAction: 'manipulation', userSelect: 'none' }}
                    >
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                          selected ? 'bg-white/25 text-white' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {num}
                      </span>
                      <span>{shortStopName(stop.name)}</span>
                      {distLabel && (
                        <span className={`text-[11px] tabular-nums ${selected ? 'text-emerald-100' : 'text-slate-400'}`}>
                          {distLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Compact stop safety chips */}
            {activeStop && (activeStop.is_well_lit || activeStop.cctv_monitored || activeStop.boarding_side) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {activeStop.is_well_lit && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                    <Lightbulb className="h-3 w-3" aria-hidden="true" />
                    {t('Lit', 'Maliwanag')}
                  </span>
                )}
                {activeStop.cctv_monitored && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-100/90 px-2 py-0.5 font-semibold text-blue-800 dark:bg-blue-950/80 dark:text-blue-300">
                    <Video className="h-3 w-3" aria-hidden="true" />
                    CCTV
                  </span>
                )}
                {activeStop.boarding_side && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100/90 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                    <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    {activeStop.boarding_side}
                  </span>
                )}
              </div>
            )}

            {/* Life360-style driver list rows */}
            {hasLive ? (
              <div className="space-y-1.5">
                {nextUnitEta && nextUnitEta.etaMinutes != null && (
                  <div className="flex items-center justify-end px-1">
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                      {t('Next', 'Susunod')} ~{nextUnitEta.etaMinutes} min
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  {vehicles.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onSelectVehicle(v)}
                      className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/85 px-3 py-2 text-left shadow-xs transition active:scale-[0.98] hover:border-blue-400 hover:bg-blue-50/60 dark:border-slate-800/80 dark:bg-slate-900/80 dark:hover:border-blue-600 dark:hover:bg-blue-950/40"
                      style={{ touchAction: 'manipulation', userSelect: 'none' }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative shrink-0">
                          <span
                            className={`flex h-10 w-10 items-center justify-center rounded-full border-2 border-white text-xs font-black tracking-tight text-white shadow-sm ${SPEED_AVATAR_CLASS[v.speedState]}`}
                          >
                            {unitAvatarLabel(v.body_number)}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900 ${SIGNAL_DOT_CLASS[v.signalFreshness]}`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                            {v.body_number}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {v.corridorPlaceLabel}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${SPEED_BADGE_CLASS[v.speedState]}`}>
                          {v.speedState === 'stopped' ? t('Stopped', 'Tigil') : `${Math.round(v.speed)} km/h`}
                        </span>
                        <p className="mt-1 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                          {v.passenger_count}/{v.max_capacity} · {formatLiveAge(v.recorded_at, Date.now(), lang)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 rounded-2xl bg-slate-100/90 px-3.5 py-3 text-xs font-semibold text-slate-600 dark:bg-slate-900/90 dark:text-slate-300">
                <Clock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{t('No live units · 4 AM–12 AM', 'Walang live unit · 4 AM–12 AM')}</span>
              </div>
            )}

            {/* 3 crisp 1-word bottom actions: Alert, Ride, Guide */}
            <div className={`grid gap-2 pt-0.5 ${onToggleArrivalAlert ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {onToggleArrivalAlert && (
                <button
                  type="button"
                  aria-pressed={arrivalAlertActive}
                  aria-label={
                    arrivalAlertActive
                      ? t('Cancel arrival alert', 'Kanselahin ang alerto')
                      : activeRide
                        ? t('Set drop-off alarm', 'I-set ang alarma sa babaan')
                        : t('Set boarding alert', 'I-set ang alerto sa sakayan')
                  }
                  onClick={onToggleArrivalAlert}
                  className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border px-2 text-sm font-bold whitespace-nowrap transition active:scale-[0.97] ${
                    arrivalAlertActive
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs hover:bg-blue-700'
                      : 'border-blue-200/90 bg-blue-50/90 text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                  }`}
                  style={{ touchAction: 'manipulation', userSelect: 'none' }}
                >
                  {arrivalAlertActive ? (
                    <BellOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{arrivalAlertActive ? (arrivalAlertLabel ?? t('On', 'Naka-on')) : t('Alert', 'Alerto')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenRidePicker}
                aria-label={activeRide ? t('Manage active ride', 'Ayusin ang sakay') : t('Record ride', 'I-rekord ang sakay')}
                className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl px-2 text-sm font-bold whitespace-nowrap transition active:scale-[0.97] ${
                  activeRide
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-blue-600 text-white shadow-xs hover:bg-blue-700'
                }`}
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <Bus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('Ride', 'Sakay')}</span>
              </button>

              <button
                type="button"
                onClick={onOpenGuidelines}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-200/90 bg-slate-50/90 px-2 text-sm font-bold whitespace-nowrap text-slate-700 transition active:scale-[0.97] hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:bg-slate-800"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <Info className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>{t('Guide', 'Gabay')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
