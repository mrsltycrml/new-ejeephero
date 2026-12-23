import type { RefObject } from 'react';
import {
  Bell,
  BellOff,
  Bus,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Info,
  Lightbulb,
  Play,
  Radar,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { Life360DriverCard } from '../core/Life360DriverCard';
import { isDemoVehicleId } from '../core/demoFleet';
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
  sheetRef?: RefObject<HTMLDivElement | null>;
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
  demoMode?: boolean;
  onToggleDemo?: () => void;
}

const SPEED_AVATAR_CLASS: Record<SpeedState, string> = {
  stopped: 'bg-slate-600 text-white',
  cruising: 'bg-[#0A2540] text-white dark:bg-[#1E3A8A]',
  caution: 'bg-[#FACC15] text-[#0A2540]',
  overspeed: 'bg-red-600 text-white ring-4 ring-red-500/30 animate-pulse',
};

const SPEED_BUBBLE_CLASS: Record<SpeedState, string> = {
  stopped: 'bg-[#0F172A] text-white border border-white/80',
  cruising: 'bg-white text-[#0A2540] border-[1.5px] border-[#0A2540] dark:bg-[#081529] dark:text-[#FACC15] dark:border-[#FACC15]',
  caution: 'bg-[#FACC15] text-[#0A2540] border-[1.5px] border-white',
  overspeed: 'bg-red-600 text-white border-[1.5px] border-white shadow-sm shadow-red-600/40',
};

const SPEED_BADGE_CLASS: Record<SpeedState, string> = {
  stopped: 'bg-slate-200/90 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  cruising: 'bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]',
  caution: 'bg-[#FEF9C3] text-[#854D0E] dark:bg-[#FACC15] dark:text-[#0A2540]',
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
  sheetRef,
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
  demoMode = false,
  onToggleDemo,
}: LiveMapSheetProps) {
  const { lang, t } = useI18n();
  const hasLive = vehicles.length > 0;

  if (selectedVehicle) {
    const isDemo = isDemoVehicleId(selectedVehicle.id);
    const isLinkedRide = !isDemo && activeRide?.vehicleId === selectedVehicle.id;
    return (
      <div
        className="pointer-events-none absolute inset-x-0 bottom-[84px] z-20 mx-auto max-w-md px-3 sm:max-w-lg"
        style={{ bottom: 'calc(5.25rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div
          ref={sheetRef}
          className="life360-dock-shadow pointer-events-auto max-h-[54dvh] overflow-y-auto overscroll-contain rounded-[28px] border border-[#0A2540]/10 bg-white/95 p-3.5 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95"
        >
          <button
            type="button"
            onClick={onClearSelectedVehicle}
            className="mb-2 inline-flex min-h-9 items-center gap-1 rounded-full bg-[#EBF2FF] px-3 text-xs font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#DCE8FF] dark:bg-[#102647] dark:text-[#FACC15] dark:hover:bg-[#17335D]"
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
            arrivalAlertActive={isDemo ? false : arrivalAlertActive}
            arrivalAlertMode={activeRide ? 'alight' : 'board'}
            onToggleArrivalAlert={isDemo ? undefined : onToggleArrivalAlert}
            onRecordRide={
              isDemo
                ? undefined
                : () =>
                    onSelectRide({
                      vehicleId: selectedVehicle.id,
                      bodyNumber: selectedVehicle.body_number,
                      plateNumber: selectedVehicle.plate_number,
                      autoDetected: false,
                      linkedAt: new Date().toISOString(),
                    })
            }
            onEndRide={isDemo ? undefined : onEndRide}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-[84px] z-20 mx-auto max-w-md px-3 sm:max-w-lg"
      style={{ bottom: 'calc(5.25rem + env(safe-area-inset-bottom, 0px))' }}
    >
      <div
        ref={sheetRef}
        className="life360-dock-shadow pointer-events-auto overflow-hidden rounded-[28px] border border-[#0A2540]/10 bg-white/95 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95"
      >
        {/* Classic Life360 drag handle */}
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={expanded ? t('Collapse panel', 'Isara ang panel') : t('Expand panel', 'Buksan ang panel')}
          className="flex w-full items-center justify-center pt-2.5 pb-1.5"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <span className="h-1 w-10 rounded-full bg-[#0A2540]/20 dark:bg-blue-200/30" aria-hidden="true" />
        </button>

        {/* Life360 Horizontal Circle Avatar Strip (or compact 0 Live + Preview Demo CTA) */}
        {hasLive ? (
          <div className="no-scrollbar flex items-end gap-3 overflow-x-auto px-4 pt-3 pb-2.5">
            {vehicles.map((v) => {
              const isDemo = isDemoVehicleId(v.id);
              const speedLabel = v.speedState === 'stopped' ? '0 km/h' : `${Math.round(v.speed)} km/h`;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVehicle(v)}
                  className="group flex min-w-[64px] shrink-0 flex-col items-center gap-1 text-center transition active:scale-[0.95]"
                  style={{ touchAction: 'manipulation', userSelect: 'none' }}
                >
                  <div className="relative pt-1">
                    <span
                      className={`absolute -top-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none tabular-nums shadow-sm ${SPEED_BUBBLE_CLASS[v.speedState]}`}
                    >
                      {speedLabel}
                    </span>
                    <span
                      className={`flex h-12 w-12 items-center justify-center rounded-full border-[3px] border-white text-xs font-black tracking-tight shadow-md dark:border-[#0C1D36] ${SPEED_AVATAR_CLASS[v.speedState]}`}
                    >
                      {unitAvatarLabel(v.body_number)}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-white dark:border-[#0C1D36] ${SIGNAL_DOT_CLASS[v.signalFreshness]}`}
                    />
                  </div>
                  <span
                    className={`max-w-[68px] truncate text-[11px] font-bold leading-tight ${
                      isDemo ? 'text-[#0A2540] dark:text-[#FACC15]' : 'text-[#0A2540] dark:text-slate-100'
                    }`}
                  >
                    {v.body_number}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2.5 px-4 pt-0.5 pb-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                <Radar className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <p className="truncate text-xs font-bold text-[#0A2540] dark:text-slate-100">
                {t('No live jeeps', 'Walang live jeep')}
              </p>
            </div>
            {onToggleDemo && (
              <button
                type="button"
                onClick={onToggleDemo}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#FACC15] px-3.5 text-xs font-extrabold text-[#0A2540] shadow-md shadow-[#0A2540]/15 transition active:scale-[0.97] hover:bg-[#EAB308]"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{t('Preview Demo', 'Preview Demo')}</span>
              </button>
            )}
          </div>
        )}

        {/* Compact stop row below */}
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          title={activeStop?.name}
          className="flex min-h-12 w-full items-center justify-between gap-2 border-t border-[#0A2540]/10 px-4 py-2 text-left transition active:scale-[0.99] hover:bg-[#EBF2FF]/50 dark:border-[#1E3A5F] dark:hover:bg-[#102647]/60"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-[11px] font-bold tabular-nums text-[#FACC15] shadow-xs dark:bg-[#FACC15] dark:text-[#0A2540]">
              {activeStopNumber}
            </span>
            <p className="truncate text-sm font-bold tracking-tight text-[#0A2540] dark:text-slate-50">
              {cleanStopName(activeStop?.name ?? 'MRT Buendia')}
              {walkDistanceLabel && (
                <span className="font-semibold tabular-nums text-slate-500 dark:text-blue-200/75">
                  {' '}· {walkDistanceLabel}
                </span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {demoMode && hasLive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF9C3] px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-[#0A2540] dark:bg-[#FACC15] dark:text-[#0A2540]">
                {vehicles.length} {t('Demo', 'Demo')}
              </span>
            ) : (
              hasLive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/90 px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  {vehicles.length} {t('Live', 'Live')}
                </span>
              )
            )}
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
              {expanded ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronUp className="h-4 w-4" aria-hidden="true" />}
            </span>
          </div>
        </button>

        {expanded && (
          <div className="max-h-[42dvh] space-y-2.5 overflow-y-auto overscroll-contain border-t border-[#0A2540]/10 px-4 py-3 dark:border-[#1E3A5F]">
            {/* Stop 1-6 horizontal tap strip */}
            {stops.length > 0 && onSelectStop && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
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
                          ? 'border-[#0A2540] bg-[#0A2540] text-white shadow-sm shadow-[#0A2540]/25 dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                          : 'border-[#0A2540]/12 bg-white/90 text-[#0A2540] hover:border-[#0A2540]/35 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100'
                      }`}
                      style={{ touchAction: 'manipulation', userSelect: 'none' }}
                    >
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                          selected
                            ? 'bg-[#FACC15] text-[#0A2540] dark:bg-[#0A2540] dark:text-[#FACC15]'
                            : 'bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]'
                        }`}
                      >
                        {num}
                      </span>
                      <span>{shortStopName(stop.name)}</span>
                      {distLabel && (
                        <span className={`text-[11px] tabular-nums ${selected ? 'text-blue-100 dark:text-[#0A2540]/75' : 'text-slate-500 dark:text-slate-400'}`}>
                          {distLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Compact stop safety badges */}
            {activeStop && (activeStop.is_well_lit || activeStop.cctv_monitored || activeStop.boarding_side) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {activeStop.is_well_lit && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF9C3] px-2 py-0.5 font-semibold text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]">
                    <Lightbulb className="h-3 w-3" aria-hidden="true" />
                    {t('Lit', 'Maliwanag')}
                  </span>
                )}
                {activeStop.cctv_monitored && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF2FF] px-2 py-0.5 font-semibold text-[#0A2540] dark:bg-[#102647] dark:text-blue-200">
                    <Video className="h-3 w-3" aria-hidden="true" />
                    CCTV
                  </span>
                )}
                {activeStop.boarding_side && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100/90 px-2 py-0.5 font-medium text-slate-700 dark:bg-[#081529] dark:text-slate-200">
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
                    <span className="rounded-full bg-[#EBF2FF] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                      {t('Next', 'Susunod')} ~{nextUnitEta.etaMinutes} min
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  {vehicles.map((v) => {
                    const isDemo = isDemoVehicleId(v.id);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onSelectVehicle(v)}
                        className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border border-[#0A2540]/10 bg-white/90 px-3 py-2 text-left shadow-xs transition active:scale-[0.98] hover:border-[#0A2540]/35 hover:bg-[#EBF2FF]/50 dark:border-[#1E3A5F] dark:bg-[#081529] dark:hover:border-[#FACC15]/70 dark:hover:bg-[#102647]"
                        style={{ touchAction: 'manipulation', userSelect: 'none' }}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="relative shrink-0">
                            <span
                              className={`flex h-10 w-10 items-center justify-center rounded-full border-2 border-white text-xs font-black tracking-tight shadow-sm dark:border-[#0C1D36] ${SPEED_AVATAR_CLASS[v.speedState]}`}
                            >
                              {unitAvatarLabel(v.body_number)}
                            </span>
                            <span
                              aria-hidden="true"
                              className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-[#0C1D36] ${SIGNAL_DOT_CLASS[v.signalFreshness]}`}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-sm font-bold text-[#0A2540] dark:text-slate-50">
                                {v.body_number}
                              </p>
                              {isDemo && (
                                <span className="shrink-0 rounded-full bg-[#FEF9C3] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0A2540] dark:bg-[#FACC15] dark:text-[#0A2540]">
                                  DEMO
                                </span>
                              )}
                            </div>
                            <p className="truncate text-xs text-slate-500 dark:text-blue-100/75">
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
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 rounded-2xl bg-[#F4F7FC] px-3.5 py-3 text-xs font-semibold text-[#0A2540] dark:bg-[#081529] dark:text-blue-100/85">
                <Clock className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
                <span>{t('Hours: 4 AM–12 AM', 'Oras: 4 AM–12 AM')}</span>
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
                      ? 'border-[#0A2540] bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/25 hover:bg-[#103466] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]'
                      : 'border-[#0A2540]/15 bg-[#EBF2FF] text-[#0A2540] hover:bg-[#DCE8FF] dark:border-[#1E3A5F] dark:bg-[#102647] dark:text-slate-100 dark:hover:bg-[#17335D]'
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
                    : 'bg-[#0A2540] text-white shadow-sm shadow-[#0A2540]/25 hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]'
                }`}
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <Bus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('Ride', 'Sakay')}</span>
              </button>

              <button
                type="button"
                onClick={onOpenGuidelines}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[#0A2540]/12 bg-[#F4F7FC] px-2 text-sm font-bold whitespace-nowrap text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <Info className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
                <span>{t('Guide', 'Gabay')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
