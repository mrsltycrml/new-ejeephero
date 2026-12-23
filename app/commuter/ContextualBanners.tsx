import { AlertTriangle, ArrowLeftRight, Bus, Check, CloudLightning, CloudRain, Flame, Megaphone, Navigation, Share2, X } from 'lucide-react';
import type { ActiveRideLink, GeofenceAlert, StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';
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
  onShareActiveRide?: () => void;
  rideSharedFeedback?: boolean;
  serviceNotice: ActiveServiceNotice | null;
  onDismissNotice: () => void;
  weather?: MakatiWeatherSnapshot | null;
  onDismissWeather?: () => void;
}

function shortStopLabel(name: string): string {
  return name.split('/')[0].trim();
}

export function ContextualBanners({
  geofenceAlert,
  isGeofencePreview,
  onDismissGeofencePreview,
  onFocusStop,
  activeRide,
  onOpenRidePicker,
  onEndRide,
  onShareActiveRide,
  rideSharedFeedback,
  serviceNotice,
  onDismissNotice,
  weather,
  onDismissWeather,
}: ContextualBannersProps) {
  const { t } = useI18n();
  const showGeofence = Boolean(geofenceAlert?.inUnauthorizedCorridor && geofenceAlert.nearestLegalStop);
  const showWeatherAdvisory = Boolean(
    weather && (weather.severity === 'rain' || weather.severity === 'storm' || weather.severity === 'heat'),
  );

  if (!showGeofence && !activeRide && !serviceNotice && !showWeatherAdvisory) return null;

  return (
    <div className="no-print z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="mx-auto flex max-w-6xl flex-col gap-1.5 px-3 py-1.5 sm:px-5">
        {showGeofence && geofenceAlert?.nearestLegalStop && (
          <div
            role="alert"
            title={geofenceAlert.nearestLegalStop.name}
            className="flex min-h-11 items-center justify-between gap-2 rounded-2xl border border-amber-300/90 bg-amber-50/95 pl-3 pr-1 text-amber-950 shadow-xs dark:border-amber-700/80 dark:bg-amber-950/80 dark:text-amber-100"
          >
            <div className="flex min-w-0 items-center gap-2 text-xs font-semibold sm:text-sm">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span className="truncate tabular-nums">
                {t('Walk', 'Lakad')} {formatWalkMeters(geofenceAlert.walkToLegalStopMeters)} →{' '}
                {shortStopLabel(geofenceAlert.nearestLegalStop.name)}
              </span>
              {isGeofencePreview && (
                <span className="hidden shrink-0 rounded-full bg-amber-200/90 px-2 py-0.5 text-[10px] font-bold text-amber-900 sm:inline dark:bg-amber-900 dark:text-amber-200">
                  {t('Preview', 'Gabay')}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onFocusStop(geofenceAlert.nearestLegalStop!)}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-amber-600 px-3 text-xs font-bold text-white shadow-xs transition active:scale-[0.97] hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('Go', 'Tara')}</span>
              </button>
              {isGeofencePreview && (
                <button
                  type="button"
                  onClick={onDismissGeofencePreview}
                  aria-label={t('Dismiss preview', 'Isara ang gabay')}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-amber-800 transition active:scale-[0.97] hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
                  style={{ touchAction: 'manipulation', userSelect: 'none' }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {activeRide && (
          <div className="flex min-h-11 items-center justify-between gap-1.5 rounded-2xl border border-blue-200/90 bg-blue-50/90 pl-3 pr-1 text-blue-950 dark:border-blue-800/80 dark:bg-blue-950/70 dark:text-blue-100">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-xs font-bold sm:text-sm">
              <Bus className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span className="truncate tabular-nums">
                {t('On', 'Sakay')} {activeRide.bodyNumber}
              </span>
              {activeRide.plateNumber && activeRide.plateNumber !== 'UNSPECIFIED' && (
                <span className="hidden shrink-0 font-mono text-[11px] font-medium text-blue-700/80 sm:inline dark:text-blue-300/80">
                  {activeRide.plateNumber}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onShareActiveRide && (
                <button
                  type="button"
                  onClick={onShareActiveRide}
                  aria-label={rideSharedFeedback ? t('Copied', 'Nakopya') : t('Share ride', 'I-share ang sakay')}
                  className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl border border-blue-200 bg-white/90 px-2.5 text-xs font-bold text-blue-800 transition active:scale-[0.97] hover:bg-white dark:border-blue-700 dark:bg-slate-900/90 dark:text-blue-200"
                  style={{ touchAction: 'manipulation', userSelect: 'none' }}
                >
                  {rideSharedFeedback ? (
                    <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {rideSharedFeedback ? t('Copied', 'Nakopya') : t('Share', 'Share')}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenRidePicker}
                aria-label={t('Change ride', 'Palitan ang sakay')}
                className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl border border-blue-200 bg-white/90 px-2.5 text-xs font-bold text-blue-800 transition active:scale-[0.97] hover:bg-white dark:border-blue-700 dark:bg-slate-900/90 dark:text-blue-200"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t('Change', 'Palitan')}</span>
              </button>
              <button
                type="button"
                onClick={onEndRide}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-3 text-xs font-bold text-white shadow-xs transition active:scale-[0.97] hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                {t('End', 'Tapos')}
              </button>
            </div>
          </div>
        )}

        {showWeatherAdvisory && weather && (
          <div
            title={`${Math.round(weather.tempC)}°C ${weather.conditionLabel}: ${t(weather.commuterTipEn, weather.commuterTipFil)}`}
            className={`flex min-h-11 items-center justify-between gap-2 rounded-2xl border pl-3 pr-1 text-xs font-medium ${
              weather.severity === 'storm'
                ? 'border-red-200/90 bg-red-50/95 text-red-900 dark:border-red-800/80 dark:bg-red-950/70 dark:text-red-100'
                : weather.severity === 'rain'
                  ? 'border-sky-200/90 bg-sky-50/95 text-sky-900 dark:border-sky-800/80 dark:bg-sky-950/70 dark:text-sky-100'
                  : 'border-amber-200/90 bg-amber-50/95 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-100'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              {weather.severity === 'storm' ? (
                <CloudLightning className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              ) : weather.severity === 'rain' ? (
                <CloudRain className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              ) : (
                <Flame className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              )}
              <span className="truncate tabular-nums">
                <strong className="font-bold">
                  {Math.round(weather.tempC)}°C · {weather.conditionLabel}
                </strong>{' '}
                · {t(weather.commuterTipEn, weather.commuterTipFil)}
              </span>
            </div>
            {onDismissWeather && (
              <button
                type="button"
                onClick={onDismissWeather}
                aria-label={t('Dismiss weather', 'Isara')}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl opacity-75 transition active:scale-[0.97] hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {serviceNotice && (
          <div
            title={`${serviceNotice.title} — ${serviceNotice.body}`}
            className="flex min-h-11 items-center justify-between gap-2 rounded-2xl border border-indigo-200/90 bg-indigo-50/95 pl-3 pr-1 text-xs font-medium text-indigo-950 dark:border-indigo-800/80 dark:bg-indigo-950/70 dark:text-indigo-100"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Megaphone className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span className="truncate">
                <strong className="font-bold uppercase">{serviceNotice.notice_type}</strong> · {serviceNotice.title}
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label={t('Dismiss notice', 'Isara')}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-indigo-700 transition active:scale-[0.97] hover:bg-indigo-200/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
              style={{ touchAction: 'manipulation', userSelect: 'none' }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
