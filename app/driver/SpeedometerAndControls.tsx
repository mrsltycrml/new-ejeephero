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
    ? 'border-red-500 bg-red-950/75 shadow-lg shadow-red-600/30 animate-pulse'
    : isWarning
      ? 'border-amber-400 bg-amber-950/40 shadow-lg shadow-amber-500/15'
      : 'border-emerald-500/40 bg-slate-900/95';

  const speedNumberClass = isOverspeed
    ? 'text-red-300'
    : isWarning
      ? 'text-amber-300'
      : 'text-emerald-300';

  const speedBarClass = isOverspeed
    ? 'bg-red-500'
    : isWarning
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const gaugePct = speedGaugePercent(speedKph, SPEED_GAUGE_MAX_KPH);
  const capPct = Math.round((OPERATOR_SPEED_CAP_KPH / SPEED_GAUGE_MAX_KPH) * 100);

  const scoreTone =
    safetyScore >= 90
      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
      : safetyScore >= 75
        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
        : 'border-red-500/50 bg-red-500/20 text-red-200';

  const occupancyPct = Math.min(100, Math.round((passengerCount / Math.max(1, maxCapacity)) * 100));
  const showWeatherCaution = weather && (weather.severity === 'rain' || weather.severity === 'storm');

  return (
    <div className="space-y-3.5">
      {showWeatherCaution && weather && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
            weather.severity === 'storm'
              ? 'border-red-500/50 bg-red-950/60 text-red-100'
              : 'border-sky-500/50 bg-sky-950/55 text-sky-100'
          }`}
        >
          {weather.severity === 'storm' ? (
            <CloudLightning className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          ) : (
            <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          )}
          <span className="leading-snug">
            {Math.round(weather.tempC)}°C {weather.conditionLabel} — {t(weather.driverTipEn, weather.driverTipFil)}
          </span>
        </div>
      )}

      {/* Objective 4: Giant Speedometer & Overspeeding Guard */}
      <section className={`rounded-2xl border-2 p-4 transition-colors ${speedCardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950/80 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-200">
            <Gauge className="h-3.5 w-3.5 text-sky-400" />
            <span>
              {t(`CAP ${OPERATOR_SPEED_CAP_KPH} km/h`, `LIMIT ${OPERATOR_SPEED_CAP_KPH} km/h`)}
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold tabular-nums ${scoreTone}`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {t('Score', 'Puntos')}: {safetyScore}
            </span>
          </span>
        </div>

        <div className="mt-3 flex items-baseline justify-center gap-2">
          <span
            className={`text-6xl sm:text-7xl font-black tracking-tight tabular-nums leading-none ${speedNumberClass}`}
          >
            {speedKph.toFixed(1)}
          </span>
          <span className="text-lg font-bold text-slate-400">km/h</span>
        </div>

        {/* Life360-style speed bar with 20 km/h cap marker */}
        <div className="mt-3">
          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${speedBarClass}`}
              style={{ width: `${gaugePct}%` }}
            />
            <div
              className="absolute inset-y-0 w-0.5 bg-white/90"
              style={{ left: `${capPct}%` }}
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] font-medium tabular-nums text-slate-400">
            <span>0 km/h</span>
            <span>{t(`Cap ${OPERATOR_SPEED_CAP_KPH}`, `Limit ${OPERATOR_SPEED_CAP_KPH}`)}</span>
            <span>{SPEED_GAUGE_MAX_KPH}+</span>
          </div>
        </div>

        <div className="mt-2.5 text-center">
          {isOverspeed ? (
            <p className="rounded-lg bg-red-600/90 px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
              {t(
                `OVERSPEEDING · SLOW DOWN BELOW ${OPERATOR_SPEED_CAP_KPH} KM/H`,
                `LAMPAS SA BILIS · BAGALAN PABABA SA ${OPERATOR_SPEED_CAP_KPH} KM/H`,
              )}
            </p>
          ) : isWarning ? (
            <p className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200">
              {t(
                `Approaching ${OPERATOR_SPEED_CAP_KPH} km/h Makati e-Sakay Cap`,
                `Malapit na sa ${OPERATOR_SPEED_CAP_KPH} km/h limitasyon ng e-Sakay`,
              )}
            </p>
          ) : (
            <p className="text-xs font-medium text-slate-400">
              {overspeedCount > 0
                ? t(
                    `Safe cruise · ${overspeedCount} overspeed alert(s) logged this shift`,
                    `Ligtas ang takbo · ${overspeedCount} babala sa bilis ngayong biyahe`,
                  )
                : t(
                    'Within Makati e-Sakay safe speed corridor',
                    'Nasa ligtas na bilis ng e-Sakay Makati',
                  )}
            </p>
          )}
        </div>

        {/* Exact location being broadcast to Supervisors & Commuters */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t('Broadcasting Location', 'Ibinibigay na Lokasyon')}
              </p>
              <p className="truncate font-semibold text-slate-100">
                {broadcastLocationLabel ||
                  t('Waiting for GPS lock…', 'Naghihintay ng GPS…')}
              </p>
            </div>
          </div>
          {gpsFix && (
            <div className="shrink-0 text-right font-mono text-[10px] tabular-nums text-slate-400">
              <p>
                {gpsFix.latitude.toFixed(5)}, {gpsFix.longitude.toFixed(5)}
              </p>
              {headingLabel && (
                <p className="inline-flex items-center gap-1 text-sky-300">
                  <Compass className="h-2.5 w-2.5" />
                  <span>{headingLabel}</span>
                </p>
              )}
            </div>
          )}
        </div>

        {/* 4-cell live shift telemetry strip */}
        <div className="mt-2.5 grid grid-cols-4 gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-2 text-center">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              {t('Elapsed', 'Oras')}
            </p>
            <p className="mt-0.5 text-xs font-extrabold tabular-nums text-slate-100">
              {shiftElapsedLabel ?? '00:00:00'}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              {t('Distance', 'Layo')}
            </p>
            <p className="mt-0.5 text-xs font-extrabold tabular-nums text-sky-300">
              {(shiftDistanceKm ?? 0).toFixed(2)} km
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              {t('Peak', 'Max')}
            </p>
            <p className="mt-0.5 text-xs font-extrabold tabular-nums text-amber-300">
              {(shiftPeakSpeedKph ?? 0).toFixed(1)}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              {t('Stops', 'Hinto')}
            </p>
            <p className="mt-0.5 text-xs font-extrabold tabular-nums text-emerald-300">
              {stopsVisitedCount ?? 0}/{totalStopsCount ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Occupancy Stepper + Quick Presets */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Users className="h-4 w-4 text-sky-400" />
            <span>{t('Passengers', 'Mga Pasahero')}</span>
          </span>
          <span className="text-sm font-extrabold tabular-nums text-slate-100">
            {passengerCount} / {maxCapacity}
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all ${
              occupancyPct >= 95
                ? 'bg-rose-500'
                : occupancyPct >= 75
                  ? 'bg-amber-400'
                  : 'bg-sky-400'
            }`}
            style={{ width: `${occupancyPct}%` }}
          />
        </div>

        <div className="grid grid-cols-[68px_1fr_68px] items-center gap-3">
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount <= 0}
            onClick={() => onChangeOccupancy(passengerCount - 1)}
            className="min-h-[56px] flex items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-100 hover:bg-slate-800 disabled:opacity-40 active:scale-[0.97] transition"
            aria-label={t('Remove one passenger', 'Magbawas ng isang pasahero')}
          >
            <Minus className="h-6 w-6" />
          </button>

          <div className="text-center">
            <p className="text-lg font-black tabular-nums text-slate-50 leading-tight">
              {t('Passengers', 'Pasahero')}: {passengerCount} / {maxCapacity}
            </p>
            <p className="text-[11px] text-slate-400">
              {passengerCount >= maxCapacity
                ? t('Full Load', 'Puno na')
                : t(
                    `${maxCapacity - passengerCount} seats open`,
                    `${maxCapacity - passengerCount} bakanteng upuan`,
                  )}
            </p>
          </div>

          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(passengerCount + 1)}
            className="min-h-[56px] flex items-center justify-center rounded-xl border border-sky-400/50 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30 disabled:opacity-40 active:scale-[0.97] transition"
            aria-label={t('Add one passenger', 'Magdagdag ng isang pasahero')}
          >
            <Plus className="h-6 w-6" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount === 0}
            onClick={() => onChangeOccupancy(0)}
            className="rounded-lg border border-slate-700 bg-slate-950 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            {t('Empty (0)', 'Walang Tao (0)')}
          </button>
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(Math.min(maxCapacity, passengerCount + 3))}
            className="rounded-lg border border-sky-500/40 bg-sky-500/15 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
          >
            +3 {t('Board', 'Sakay')}
          </button>
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(maxCapacity)}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
          >
            {t(`Full (${maxCapacity})`, `Puno (${maxCapacity})`)}
          </button>
        </div>
      </section>

      {/* Objective 3b: 1-Tap Fleet Ops Incident Dispatch */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-3.5 space-y-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {t('1-Tap Fleet Ops Dispatch', 'Mabilisang Ulat sa Fleet Ops')}
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={dispatchingIncident !== null}
            onClick={() => onDispatchIncident('accident')}
            className="min-h-[54px] flex items-center justify-center gap-2 rounded-xl border border-rose-500/60 bg-rose-600/20 px-3 py-2.5 text-xs font-bold text-rose-100 hover:bg-rose-600/35 disabled:opacity-50 active:scale-[0.98] transition"
          >
            <AlertOctagon className="h-4 w-4 shrink-0 text-rose-400" />
            <span className="leading-tight text-center">
              {dispatchingIncident === 'accident'
                ? t('Sending…', 'Ipinapadala…')
                : t('Report Accident', 'Ulat ng Aksidente')}
            </span>
          </button>

          <button
            type="button"
            disabled={dispatchingIncident !== null}
            onClick={() => onDispatchIncident('breakdown')}
            className="min-h-[54px] flex items-center justify-center gap-2 rounded-xl border border-amber-500/60 bg-amber-500/20 px-3 py-2.5 text-xs font-bold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50 active:scale-[0.98] transition"
          >
            <Wrench className="h-4 w-4 shrink-0 text-amber-400" />
            <span className="leading-tight text-center">
              {dispatchingIncident === 'breakdown'
                ? t('Sending…', 'Ipinapadala…')
                : t('Mechanical Breakdown', 'Sira ang Sasakyan')}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {MAKATI_HOTLINES.slice(0, 2).map((hotline) => (
            <a
              key={hotline.id}
              href={hotline.href}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
            >
              <Phone className="h-3 w-3 text-rose-400 shrink-0" />
              <span>{hotline.label}:</span>
              <span className="font-mono text-slate-100">{hotline.number}</span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
