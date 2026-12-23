import {
  AlertOctagon,
  CloudLightning,
  CloudRain,
  Compass,
  Gauge,
  MapPin,
  Minus,
  Phone,
  Plus,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { useI18n } from '../core/i18n';
import { SPEED_GAUGE_MAX_KPH, speedGaugePercent } from '../core/liveTracking';
import {
  MAKATI_HOTLINES,
  OPERATOR_SPEED_CAP_KPH,
  SPEED_WARN_KPH,
} from '../core/transitMath';
import type { GpsFix } from '../core/types';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';

interface SpeedometerAndControlsProps {
  speedKph: number;
  safetyScore: number;
  overspeedCount: number;
  passengerCount: number;
  maxCapacity: number;
  gpsFix: GpsFix | null;
  broadcastLocationLabel: string | null;
  headingLabel: string | null;
  shiftElapsedLabel?: string;
  shiftDistanceKm?: number;
  shiftPeakSpeedKph?: number;
  stopsVisitedCount?: number;
  totalStopsCount?: number;
  weather?: MakatiWeatherSnapshot | null;
  updatingOccupancy: boolean;
  onChangeOccupancy: (nextCount: number) => void;
  dispatchingIncident: 'accident' | 'breakdown' | null;
  onDispatchIncident: (type: 'accident' | 'breakdown') => void;
}

export function SpeedometerAndControls({
  speedKph,
  safetyScore,
  overspeedCount,
  passengerCount,
  maxCapacity,
  gpsFix,
  broadcastLocationLabel,
  headingLabel,
  shiftElapsedLabel,
  shiftDistanceKm,
  shiftPeakSpeedKph,
  stopsVisitedCount,
  totalStopsCount,
  weather,
  updatingOccupancy,
  onChangeOccupancy,
  dispatchingIncident,
  onDispatchIncident,
}: SpeedometerAndControlsProps) {
  const { t } = useI18n();

  const isOverspeed = speedKph > OPERATOR_SPEED_CAP_KPH;
  const isWarning = !isOverspeed && speedKph >= SPEED_WARN_KPH;

  const speedCardClass = isOverspeed
    ? 'border-red-500 bg-red-50 shadow-lg shadow-red-500/20 dark:bg-red-950/75 dark:shadow-red-600/30'
    : isWarning
      ? 'border-amber-400 bg-amber-50 shadow-lg shadow-amber-500/15 dark:bg-amber-950/40'
      : 'border-emerald-500/45 bg-white shadow-sm dark:border-emerald-500/40 dark:bg-slate-900/95';

  const speedNumberClass = isOverspeed
    ? 'text-red-600 dark:text-red-300'
    : isWarning
      ? 'text-amber-600 dark:text-amber-300'
      : 'text-emerald-600 dark:text-emerald-300';

  const speedBarClass = isOverspeed
    ? 'bg-red-500'
    : isWarning
      ? 'bg-amber-400'
      : 'bg-emerald-500 dark:bg-emerald-400';

  const statusPillClass = isOverspeed
    ? 'bg-red-600 text-white animate-pulse'
    : isWarning
      ? 'bg-amber-400 text-slate-950'
      : 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300';

  const statusText = isOverspeed
    ? t('OVERSPEED', 'LAMPAS')
    : isWarning
      ? t('SLOW DOWN', 'BAGALAN')
      : t('SAFE', 'LIGTAS');

  const gaugePct = speedGaugePercent(speedKph, SPEED_GAUGE_MAX_KPH);
  const capPct = Math.round((OPERATOR_SPEED_CAP_KPH / SPEED_GAUGE_MAX_KPH) * 100);

  const scoreTone =
    safetyScore >= 90
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
      : safetyScore >= 75
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
        : 'border-red-500/50 bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-200';

  const occupancyPct = Math.min(100, Math.round((passengerCount / Math.max(1, maxCapacity)) * 100));
  const seatsOpen = Math.max(0, maxCapacity - passengerCount);
  const showWeatherCaution = weather && (weather.severity === 'rain' || weather.severity === 'storm');

  const hotline911 =
    MAKATI_HOTLINES.find((h) => h.id === 'national-911') ?? MAKATI_HOTLINES[1] ?? MAKATI_HOTLINES[0];
  const hotlineMakati =
    MAKATI_HOTLINES.find((h) => h.id === 'makati-command') ?? MAKATI_HOTLINES[0];

  const coordsTitle = gpsFix
    ? `${gpsFix.latitude.toFixed(5)}, ${gpsFix.longitude.toFixed(5)}`
    : undefined;

  return (
    <div className="space-y-3">
      {showWeatherCaution && weather && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
            weather.severity === 'storm'
              ? 'border-red-500/50 bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-100'
              : 'border-sky-500/50 bg-sky-50 text-sky-800 dark:bg-sky-950/55 dark:text-sky-100'
          }`}
        >
          {weather.severity === 'storm' ? (
            <CloudLightning className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
          ) : (
            <CloudRain className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          )}
          <span className="truncate tabular-nums">
            {weather.severity === 'storm'
              ? t(
                  `Storm · ${Math.round(weather.tempC)}°C · Keep under 15 km/h`,
                  `Bagyo · ${Math.round(weather.tempC)}°C · Max 15 km/h`,
                )
              : t(
                  `Rain · ${Math.round(weather.tempC)}°C · Keep under 18 km/h`,
                  `Ulan · ${Math.round(weather.tempC)}°C · Max 18 km/h`,
                )}
          </span>
        </div>
      )}

      {/* Glanceable Speedometer */}
      <section className={`rounded-2xl border-2 p-3.5 transition-colors ${speedCardClass}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-bold tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-950/80 dark:text-slate-200">
            <Gauge className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>{t(`CAP ${OPERATOR_SPEED_CAP_KPH}`, `MAX ${OPERATOR_SPEED_CAP_KPH}`)}</span>
          </span>

          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider ${statusPillClass}`}
          >
            {statusText}
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold tabular-nums ${scoreTone}`}
            title={
              overspeedCount > 0
                ? t(`${overspeedCount} overspeed alerts`, `${overspeedCount} lampas`)
                : t('Clean shift', 'Walang lampas')
            }
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{safetyScore}</span>
          </span>
        </div>

        <div className="mt-2.5 flex items-baseline justify-center gap-2">
          <span
            className={`text-7xl font-black leading-none tracking-tight tabular-nums ${speedNumberClass}`}
          >
            {speedKph.toFixed(1)}
          </span>
          <span className="text-lg font-bold text-slate-500 dark:text-slate-400">km/h</span>
        </div>

        <div className="mt-3">
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${speedBarClass}`}
              style={{ width: `${gaugePct}%` }}
            />
            <div
              className="absolute inset-y-0 w-0.5 bg-slate-900/80 dark:bg-white/90"
              style={{ left: `${capPct}%` }}
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
            <span>0</span>
            <span>{OPERATOR_SPEED_CAP_KPH}</span>
            <span>{SPEED_GAUGE_MAX_KPH}+</span>
          </div>
        </div>

        {/* 1-line street address */}
        <div
          className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/75"
          title={coordsTitle}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {broadcastLocationLabel || t('Waiting GPS…', 'Walang GPS…')}
            </span>
          </div>
          {headingLabel && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
              <Compass className="h-3 w-3" aria-hidden="true" />
              <span>{headingLabel}</span>
            </span>
          )}
        </div>

        {/* Compact 4-stat bar */}
        <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2 py-2 text-center dark:border-slate-800/80 dark:bg-slate-950/60">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              {t('Time', 'Oras')}
            </p>
            <p className="text-xs font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
              {shiftElapsedLabel ?? '00:00:00'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              km
            </p>
            <p className="text-xs font-extrabold tabular-nums text-sky-700 dark:text-sky-300">
              {(shiftDistanceKm ?? 0).toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              {t('Peak', 'Max')}
            </p>
            <p className="text-xs font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
              {(shiftPeakSpeedKph ?? 0).toFixed(1)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              {t('Stops', 'Hinto')}
            </p>
            <p className="text-xs font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
              {stopsVisitedCount ?? 0}/{totalStopsCount ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Extra-large Occupancy Stepper */}
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all ${
              occupancyPct >= 95
                ? 'bg-rose-500'
                : occupancyPct >= 75
                  ? 'bg-amber-400'
                  : 'bg-sky-500 dark:bg-sky-400'
            }`}
            style={{ width: `${occupancyPct}%` }}
          />
        </div>

        <div className="grid grid-cols-[76px_1fr_76px] items-center gap-2.5">
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount <= 0}
            onClick={() => onChangeOccupancy(passengerCount - 1)}
            className="flex min-h-[64px] touch-manipulation items-center justify-center rounded-2xl border border-slate-300 bg-slate-100 text-slate-900 transition hover:bg-slate-200 active:scale-[0.97] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
            aria-label={t('Remove one passenger', 'Magbawas ng isa')}
          >
            <Minus className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
          </button>

          <div className="text-center">
            <div className="inline-flex items-baseline justify-center gap-1">
              <Users className="mr-1 h-4 w-4 self-center text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <span className="text-3xl font-black leading-none tabular-nums text-slate-900 dark:text-slate-50">
                {passengerCount}
              </span>
              <span className="text-sm font-bold tabular-nums text-slate-500 dark:text-slate-400">
                /{maxCapacity}
              </span>
            </div>
            <p className="mt-1 text-xs font-bold text-slate-500 dark:text-slate-400">
              {seatsOpen === 0 ? t('Full', 'Puno') : t(`${seatsOpen} open`, `${seatsOpen} bakante`)}
            </p>
          </div>

          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(passengerCount + 1)}
            className="flex min-h-[64px] touch-manipulation items-center justify-center rounded-2xl border border-sky-500/50 bg-sky-500 text-white shadow-sm transition hover:bg-sky-600 active:scale-[0.97] disabled:opacity-40 dark:border-sky-400/50 dark:bg-sky-500/20 dark:text-sky-200 dark:hover:bg-sky-500/30"
            aria-label={t('Add one passenger', 'Magdagdag ng isa')}
          >
            <Plus className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount === 0}
            onClick={() => onChangeOccupancy(0)}
            className="min-h-[48px] touch-manipulation rounded-xl border border-slate-300 bg-slate-100 text-sm font-extrabold tabular-nums text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label={t('Empty (0)', 'Walang tao (0)')}
          >
            0
          </button>
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(Math.min(maxCapacity, passengerCount + 3))}
            className="min-h-[48px] touch-manipulation rounded-xl border border-sky-500/40 bg-sky-500/15 text-sm font-extrabold tabular-nums text-sky-800 transition hover:bg-sky-500/25 active:scale-[0.97] disabled:opacity-40 dark:text-sky-200"
          >
            +3
          </button>
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(maxCapacity)}
            className="min-h-[48px] touch-manipulation rounded-xl border border-rose-500/40 bg-rose-500/15 text-sm font-extrabold text-rose-800 transition hover:bg-rose-500/25 active:scale-[0.97] disabled:opacity-40 dark:text-rose-200"
          >
            {t('Full', 'Puno')}
          </button>
        </div>
      </section>

      {/* 1-Tap Incident Dispatch + Emergency Calls */}
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={dispatchingIncident !== null}
            onClick={() => onDispatchIncident('accident')}
            className="flex min-h-[56px] touch-manipulation items-center justify-center gap-2 rounded-xl border border-rose-500/60 bg-rose-600 px-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-500 active:scale-[0.97] disabled:opacity-50 dark:bg-rose-600/25 dark:text-rose-100 dark:hover:bg-rose-600/40"
          >
            <AlertOctagon className="h-5 w-5 shrink-0 text-white dark:text-rose-400" aria-hidden="true" />
            <span>
              {dispatchingIncident === 'accident'
                ? t('Sending…', 'Nagpapadala…')
                : t('Accident', 'Aksidente')}
            </span>
          </button>

          <button
            type="button"
            disabled={dispatchingIncident !== null}
            onClick={() => onDispatchIncident('breakdown')}
            className="flex min-h-[56px] touch-manipulation items-center justify-center gap-2 rounded-xl border border-amber-500/60 bg-amber-500 px-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-400 active:scale-[0.97] disabled:opacity-50 dark:bg-amber-500/20 dark:text-amber-100 dark:hover:bg-amber-500/35"
          >
            <Wrench className="h-5 w-5 shrink-0 text-slate-950 dark:text-amber-400" aria-hidden="true" />
            <span>
              {dispatchingIncident === 'breakdown'
                ? t('Sending…', 'Nagpapadala…')
                : t('Breakdown', 'Sira')}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {hotline911 && (
            <a
              href={hotline911.href}
              aria-label={`${hotline911.label}: ${hotline911.number}`}
              title={`${hotline911.label}: ${hotline911.number}`}
              className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-extrabold tabular-nums text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Phone className="h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" aria-hidden="true" />
              <span>911</span>
            </a>
          )}
          {hotlineMakati && (
            <a
              href={hotlineMakati.href}
              aria-label={`${hotlineMakati.label}: ${hotlineMakati.number}`}
              title={`${hotlineMakati.label}: ${hotlineMakati.number}`}
              className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-extrabold text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Phone className="h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" aria-hidden="true" />
              <span>Makati</span>
            </a>
          )}
        </div>
      </section>
    </div>
  );
}
