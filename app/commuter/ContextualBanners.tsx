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
  floating?: boolean;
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
  floating = false,
}: ContextualBannersProps) {
  const { t } = useI18n();
  const showGeofence = Boolean(geofenceAlert?.inUnauthorizedCorridor && geofenceAlert.nearestLegalStop);
  const showWeatherAdvisory = Boolean(
    weather && (weather.severity === 'rain' || weather.severity === 'storm' || weather.severity === 'heat'),
  );

  if (!showGeofence && !activeRide && !serviceNotice && !showWeatherAdvisory) return null;

  return (
    <div
      className={
        floating
          ? 'no-print pointer-events-none absolute inset-x-0 z-20'
          : 'no-print z-20 border-b border-[#0A2540]/10 bg-[#F4F7FC]/92 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#061121]/92'
      }
      style={floating ? { top: 'calc(env(safe-area-inset-top, 0px) + 4.25rem)' } : undefined}
    >
      <div
        className={
          floating
            ? 'mx-auto flex max-w-lg flex-col gap-1.5 pl-3 pr-16 sm:px-5'
            : 'mx-auto flex max-w-6xl flex-col gap-1.5 px-3 py-1.5 sm:px-5'
        }
      >
        {showGeofence && geofenceAlert?.nearestLegalStop && (
          <div
            role="alert"
            title={geofenceAlert.nearestLegalStop.name}
            className="pointer-events-auto flex min-h-11 items-center justify-between gap-2 rounded-full border border-[#FACC15]/80 bg-[#FEF9C3]/95 pl-3.5 pr-1 text-[#0A2540] shadow-lg backdrop-blur-xl dark:border-[#FACC15]/60 dark:bg-[#1C2A3F]/95 dark:text-[#FEF08A]"
          >
            <div className="flex min-w-0 items-center gap-2 text-xs font-semibold sm:text-sm">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#854D0E] dark:text-[#FACC15]" aria-hidden="true" />
              <span className="truncate tabular-nums">
                {t('Walk', 'Lakad')} {formatWalkMeters(geofenceAlert.walkToLegalStopMeters)} →{' '}
                {shortStopLabel(geofenceAlert.nearestLegalStop.name)}
              </span>
              {isGeofencePreview && (
                <span className="hidden shrink-0 rounded-full bg-[#FACC15] px-2 py-0.5 text-[10px] font-bold text-[#0A2540] sm:inline">
                  {t('Preview', 'Gabay')}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onFocusStop(geofenceAlert.nearestLegalStop!)}
                className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[#0A2540] px-3 text-xs font-bold text-[#FACC15] shadow-xs transition active:scale-[0.97] hover:bg-[#103466] sm:min-h-10 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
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
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#0A2540] transition active:scale-[0.97] hover:bg-[#FDE047]/70 dark:text-[#FACC15] dark:hover:bg-[#0A2540]"
                  style={{ touchAction: 'manipulation', userSelect: 'none' }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {activeRide && (
          <div className="pointer-events-auto flex min-h-11 items-center justify-between gap-1.5 rounded-full border border-[#0A2540]/20 bg-white/95 pl-3.5 pr-1 text-[#0A2540] shadow-lg backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:text-slate-100">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-xs font-bold sm:text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]">
                <Bus className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="truncate tabular-nums">
                {t('On', 'Sakay')} {activeRide.bodyNumber}
              </span>
              {activeRide.plateNumber && activeRide.plateNumber !== 'UNSPECIFIED' && (
                <span className="hidden shrink-0 font-mono text-[11px] font-medium text-slate-500 sm:inline dark:text-blue-200/75">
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
                  className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-[#0A2540]/15 bg-[#EBF2FF] px-2.5 text-xs font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#DCE8FF] dark:border-[#1E3A5F] dark:bg-[#102647] dark:text-[#FACC15]"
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
                className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-[#0A2540]/15 bg-[#EBF2FF] px-2.5 text-xs font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#DCE8FF] dark:border-[#1E3A5F] dark:bg-[#102647] dark:text-[#FACC15]"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t('Change', 'Palitan')}</span>
              </button>
              <button
                type="button"
                onClick={onEndRide}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#0A2540] px-3.5 text-xs font-bold text-white shadow-sm shadow-[#0A2540]/30 transition active:scale-[0.97] hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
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
            className={`pointer-events-auto flex min-h-11 items-center justify-between gap-2 rounded-full border pl-3.5 pr-1 text-xs font-medium shadow-lg backdrop-blur-xl ${
              weather.severity === 'storm'
                ? 'border-red-200/90 bg-red-50/94 text-red-900 dark:border-red-800/80 dark:bg-red-950/90 dark:text-red-100'
                : weather.severity === 'rain'
                  ? 'border-sky-200/90 bg-sky-50/94 text-sky-900 dark:border-sky-800/80 dark:bg-sky-950/90 dark:text-sky-100'
                  : 'border-amber-200/90 bg-amber-50/94 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/90 dark:text-amber-100'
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
                  {Math.round(weather.tempC)}° · {weather.conditionLabel}
                </strong>{' '}
                · {t(weather.commuterTipEn, weather.commuterTipFil)}
              </span>
            </div>
            {onDismissWeather && (
              <button
                type="button"
                onClick={onDismissWeather}
                aria-label={t('Dismiss weather', 'Isara')}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full opacity-75 transition active:scale-[0.97] hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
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
            className="pointer-events-auto flex min-h-11 items-center justify-between gap-2 rounded-full border border-[#0A2540]/15 bg-white/95 pl-3.5 pr-1 text-xs font-medium text-[#0A2540] shadow-lg backdrop-blur-xl dark:border-[#FACC15]/40 dark:bg-[#0C1D36]/95 dark:text-slate-100"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Megaphone className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
              <span className="truncate">
                <strong className="font-bold uppercase">{serviceNotice.notice_type}</strong> · {serviceNotice.title}
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label={t('Dismiss notice', 'Isara')}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:text-[#FACC15] dark:hover:bg-[#102647]"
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
