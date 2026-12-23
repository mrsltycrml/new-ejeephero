import { Bell, BellOff, Bus, ChevronDown, ChevronLeft, ChevronUp, Clock, Info, Lightbulb, Navigation, ShieldCheck, Video } from 'lucide-react';
import { Life360DriverCard } from '../core/Life360DriverCard';
import { formatLiveAge, normalizeDisplayStopNumber } from '../core/liveTracking';
import { haversineMeters } from '../core/transitMath';
import type {
  ActiveRideLink,
  GpsFix,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { useI18n } from '../core/i18n';
import { ROUTE1_OPERATING_HOURS, formatMeters } from './commuterHelpers';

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

const SPEED_DOT_CLASS = {
  stopped: 'bg-slate-500',
  cruising: 'bg-emerald-500',
  caution: 'bg-amber-500',
  overspeed: 'bg-red-600 animate-pulse',
} as const;

const SPEED_BADGE_CLASS = {
  stopped: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  cruising: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  caution: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
  overspeed: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
} as const;

function shortStopName(name: string): string {
  const clean = name.split('/')[0].trim();
  return clean.length > 14 ? `${clean.slice(0, 13)}…` : clean;
}

export function LiveMapSheet({
  expanded,
  onToggle,
  hasGps,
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

  if (selectedVehicle) {
    const isLinkedRide = activeRide?.vehicleId === selectedVehicle.id;
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 mx-auto max-w-2xl px-3">
        <div className="pointer-events-auto max-h-[62dvh] overflow-y-auto overscroll-contain rounded-3xl border border-slate-200/90 bg-white/97 p-4 shadow-2xl backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/97">
          <button
            type="button"
            onClick={onClearSelectedVehicle}
            className="mb-2 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>{t('All Live E-Jeeps & Stop', 'Lahat ng E-Jeep at Sakayan')}</span>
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
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 mx-auto max-w-2xl px-3">
      <div className="pointer-events-auto overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 shadow-xl backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/95">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex w-full flex-col items-center px-4 pt-2 pb-2.5 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-900/60"
        >
          <span className="mb-1.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                {activeStopNumber}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  {hasGps
                    ? t('Nearest Designated Stop', 'Pinakamalapit na Sakayan')
                    : t('Designated Official Stop', 'Opisyal na Sakayan')}
                </p>
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                  {activeStop?.name ?? 'MRT Buendia / Zodiac Street'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {walkDistanceLabel && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {walkDistanceLabel}
                </span>
              )}
              <span className="rounded-full bg-slate-100 p-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              </span>
            </div>
          </div>
        </button>

        {expanded && (
          <div className="max-h-[44dvh] space-y-2.5 overflow-y-auto overscroll-contain border-t border-slate-200/80 px-4 py-3 dark:border-slate-800">
            {/* Quick Stop 1-6 horizontal strip */}
            {stops.length > 0 && onSelectStop && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {stops.map((stop, idx) => {
                  const num = normalizeDisplayStopNumber(stop, idx, stops);
                  const selected = activeStop?.id === stop.id;
                  const distLabel = gps ? formatMeters(haversineMeters(gps, stop)) : null;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => onSelectStop(stop)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap ${
                        selected
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/70 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                          selected ? 'bg-white/25 text-white' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {num}
                      </span>
                      <span>{shortStopName(stop.name)}</span>
                      {distLabel && (
                        <span className={`text-[10px] tabular-nums ${selected ? 'text-emerald-100' : 'text-slate-400'}`}>
                          {distLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Active stop safety metadata & landmark */}
            {activeStop && (activeStop.is_well_lit || activeStop.cctv_monitored || activeStop.boarding_side || activeStop.landmark_desc) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                {activeStop.is_well_lit && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <Lightbulb className="h-3 w-3" />
                    {t('Well-lit', 'Maliwanag')}
                  </span>
                )}
                {activeStop.cctv_monitored && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                    <Video className="h-3 w-3" />
                    CCTV
                  </span>
                )}
                {activeStop.boarding_side && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                    {activeStop.boarding_side}
                  </span>
                )}
                {activeStop.landmark_desc && (
                  <span className="truncate text-slate-500 dark:text-slate-400">
                    {activeStop.landmark_desc}
                  </span>
                )}
              </div>
            )}

            {vehicles.length > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('Live E-Jeeps · Tap to track', 'Mga Live na E-Jeep · Pindutin')}
                  </p>
                  {nextUnitEta && nextUnitEta.etaMinutes != null && (
                    <span className="text-[11px] font-bold tabular-nums text-blue-700 dark:text-blue-400">
                      {t('Next ETA', 'Susunod')}: ~{nextUnitEta.etaMinutes} min
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  {vehicles.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onSelectVehicle(v)}
                      className="flex w-full items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 px-3 py-2 text-left transition hover:border-blue-400 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-blue-600 dark:hover:bg-blue-950/40"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${SPEED_DOT_CLASS[v.speedState]}`} />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-50">
                            {v.body_number} · <span className="font-mono font-medium text-slate-500 dark:text-slate-400">{v.plate_number}</span>
                          </p>
                          <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                            {v.corridorPlaceLabel}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${SPEED_BADGE_CLASS[v.speedState]}`}>
                          {v.speedState === 'stopped' ? t('Stopped', 'Tigil') : `${Math.round(v.speed)} km/h`}
                        </span>
                        <p className="mt-0.5 text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                          {v.passenger_count}/{v.max_capacity} · {formatLiveAge(v.recorded_at, Date.now(), lang)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-2xl bg-slate-100/90 px-3.5 py-2.5 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <p>
                  {t(
                    `No active e-jeeps broadcasting right now · Operating hours ${ROUTE1_OPERATING_HOURS}`,
                    `Walang aktibong e-jeep na nagbo-broadcast ngayon · Oras ng operasyon ${ROUTE1_OPERATING_HOURS}`,
                  )}
                </p>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              {onToggleArrivalAlert && (
                <button
                  type="button"
                  aria-pressed={arrivalAlertActive}
                  onClick={onToggleArrivalAlert}
                  className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap transition ${
                    arrivalAlertActive
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs hover:bg-blue-700'
                      : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                  }`}
                >
                  {arrivalAlertActive ? (
                    <BellOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Bell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {arrivalAlertLabel ??
                      (activeRide
                        ? t('Drop-off Alarm', 'Alarma')
                        : t('Alert ≤2m', 'Alerto ≤2m'))}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenGuidelines}
                className="inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Info className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="truncate">{t('Rules', 'Alituntunin')}</span>
              </button>
              {!activeRide && (
                <button
                  type="button"
                  onClick={onOpenRidePicker}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-blue-600 px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap text-white transition hover:bg-blue-700"
                >
                  <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('Record Ride', 'I-rekord')}</span>
                </button>
              )}
              {nextUnitEta && !vehicles.length && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Bus className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
