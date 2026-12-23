import { AlertTriangle, Bus, CheckCircle2, Megaphone, Navigation, X } from 'lucide-react';
import type { ActiveRideLink, GeofenceAlert, StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';
import { formatWalkMeters } from './commuterHelpers';

export interface ActiveServiceNotice {
  id: string;
  notice_type: string;
  title: string;
  body: string;
}

interface ContextualBannersProps {
  geofenceAlert: GeofenceAlert | null;
  isGeofencePreview: boolean;
  onDismissGeofencePreview: () => void;
  onFocusStop: (stop: StopRecord) => void;
  activeRide: ActiveRideLink | null;
  onOpenRidePicker: () => void;
  onEndRide: () => void;
  serviceNotice: ActiveServiceNotice | null;
  onDismissNotice: () => void;
}

export function ContextualBanners({
  geofenceAlert,
  isGeofencePreview,
  onDismissGeofencePreview,
  onFocusStop,
  activeRide,
  onOpenRidePicker,
  onEndRide,
  serviceNotice,
  onDismissNotice,
}: ContextualBannersProps) {
  const { t } = useI18n();
  const showGeofence = Boolean(geofenceAlert?.inUnauthorizedCorridor && geofenceAlert.nearestLegalStop);

  if (!showGeofence && !activeRide && !serviceNotice) return null;

  return (
    <div className="z-20 border-b border-slate-200/70 bg-white/95 dark:border-slate-800/80 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-3 py-2 sm:px-5">
        {showGeofence && geofenceAlert?.nearestLegalStop && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-950 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-amber-700/80 dark:bg-amber-950/75 dark:text-amber-100"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <div className="min-w-0 text-xs leading-snug sm:text-sm">
                <p className="font-bold">
                  {t('Unauthorized Loading Zone', 'Bawal Sumakay Dito')}
                  {isGeofencePreview && (
                    <span className="ml-1.5 rounded-full bg-amber-200/90 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-900 dark:bg-amber-900 dark:text-amber-200">
                      {t('Guide Preview', 'Gabay')}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-amber-900/90 dark:text-amber-200/90">
                  {t(
                    `Walk ${formatWalkMeters(geofenceAlert.walkToLegalStopMeters)} to the nearest designated stop:`,
                    `Maglakad ng ${formatWalkMeters(geofenceAlert.walkToLegalStopMeters)} patungo sa pinakamalapit na opisyal na sakayan:`,
                  )}{' '}
                  <strong className="font-semibold">{geofenceAlert.nearestLegalStop.name}</strong>.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => onFocusStop(geofenceAlert.nearestLegalStop!)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition active:scale-[0.97] hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              >
                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Focus Official Stop', 'Tingnan ang Sakayan')}
              </button>
              {isGeofencePreview && (
                <button
                  type="button"
                  onClick={onDismissGeofencePreview}
                  aria-label={t('Dismiss geofence preview', 'Isara ang gabay')}
                  className="rounded-lg p-1.5 text-amber-800 hover:bg-amber-200/60 dark:text-amber-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {activeRide && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/90 px-3.5 py-2 text-blue-950 dark:border-blue-800/80 dark:bg-blue-950/60 dark:text-blue-100">
            <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
              <Bus className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span className="truncate font-semibold">
                {t('On Ride:', 'Nakasakay:')} {activeRide.bodyNumber}
                {activeRide.plateNumber ? ` · ${t('Plate', 'Plaka')} ${activeRide.plateNumber}` : ''}
              </span>
              <span className="hidden items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-800 sm:inline-flex dark:bg-blue-900/80 dark:text-blue-200">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                {activeRide.autoDetected
                  ? t('Auto-recorded for SOS', 'Auto-rekord para sa SOS')
                  : t('Recorded for SOS', 'Naka-rekord para sa SOS')}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenRidePicker}
                className="rounded-lg border border-blue-300 bg-white/80 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-white dark:border-blue-700 dark:bg-slate-900/80 dark:text-blue-200"
              >
                {t('Change', 'Palitan')}
              </button>
              <button
                type="button"
                onClick={onEndRide}
                className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950"
              >
                {t('End Ride', 'Tapos na')}
              </button>
            </div>
          </div>
        )}

        {serviceNotice && (
          <div className="flex items-start justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/90 px-3.5 py-2 text-xs text-indigo-950 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-100">
            <div className="flex items-start gap-2">
              <Megaphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <p>
                <strong className="font-semibold uppercase">{serviceNotice.notice_type}:</strong>{' '}
                {serviceNotice.title} — {serviceNotice.body}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label={t('Dismiss notice', 'Isara ang abiso')}
              className="rounded-md p-1 text-indigo-700 hover:bg-indigo-200/60 dark:text-indigo-300"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
