import { Bus, ChevronDown, ChevronUp, Clock, Info, Navigation } from 'lucide-react';
import type { ActiveRideLink, LiveVehicle, StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';
import { ROUTE1_OPERATING_HOURS } from './commuterHelpers';

interface LiveMapSheetProps {
  expanded: boolean;
  onToggle: () => void;
  hasGps: boolean;
  activeStop: StopRecord | undefined;
  walkDistanceLabel: string | null;
  nextUnitEta: { vehicle: LiveVehicle; etaMinutes: number | null } | null;
  activeRide: ActiveRideLink | null;
  onOpenGuidelines: () => void;
  onOpenRidePicker: () => void;
}

export function LiveMapSheet({
  expanded,
  onToggle,
  hasGps,
  activeStop,
  walkDistanceLabel,
  nextUnitEta,
  activeRide,
  onOpenGuidelines,
  onOpenRidePicker,
}: LiveMapSheetProps) {
  const { t } = useI18n();

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-7 z-20 mx-auto max-w-2xl px-3">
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
                {activeStop?.sequence_order ?? 1}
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
          <div className="space-y-2.5 border-t border-slate-200/80 px-4 py-3 dark:border-slate-800">
            {nextUnitEta ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-blue-50/90 px-3.5 py-2.5 dark:bg-blue-950/50">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Bus className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-blue-900 dark:text-blue-200">
                      {t('Next E-Jeep:', 'Susunod na E-Jeep:')} {nextUnitEta.vehicle.body_number} ·{' '}
                      {nextUnitEta.vehicle.plate_number}
                    </p>
                    <p className="text-[11px] tabular-nums text-blue-700 dark:text-blue-300">
                      {Math.round(nextUnitEta.vehicle.speed ?? 0)} km/h ·{' '}
                      {nextUnitEta.vehicle.passenger_count ?? 0}/{nextUnitEta.vehicle.max_capacity ?? 22}{' '}
                      {t('passengers', 'sakay')}
                    </p>
                  </div>
                </div>
                <p className="shrink-0 text-base font-extrabold tabular-nums text-blue-700 dark:text-blue-300">
                  {nextUnitEta.etaMinutes != null ? `~${nextUnitEta.etaMinutes}\u00A0min` : t('Live', 'Live')}
                </p>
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenGuidelines}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Info className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                {t('Boarding Rules & Geofence Guide', 'Alituntunin at Geofence Guide')}
              </button>
              {!activeRide && (
                <button
                  type="button"
                  onClick={onOpenRidePicker}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
                >
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Record Ride', 'I-rekord ang Sakay')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
