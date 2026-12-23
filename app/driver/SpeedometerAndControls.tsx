import { useId } from 'react';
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
import { MAKATI_HOTLINES, OPERATOR_SPEED_CAP_KPH } from '../core/transitMath';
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

// Warn drivers slightly earlier than the 18 km/h map threshold (<=16 emerald, 17–20 amber, >20 crimson).
const COCKPIT_WARN_KPH = 17;

const ARC_CX = 110;
const ARC_CY = 96;
const ARC_R = 76;
const ARC_START_DEG = 150;
const ARC_SWEEP_DEG = 240;
const ARC_LENGTH = (ARC_SWEEP_DEG / 360) * 2 * Math.PI * ARC_R;
const GAUGE_TICKS = [0, 4, 8, 12, 16, 24, 28];

function polarPoint(angleDeg: number, radius: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: ARC_CX + radius * Math.cos(rad),
    y: ARC_CY + radius * Math.sin(rad),
  };
}

const ARC_START = polarPoint(ARC_START_DEG, ARC_R);
const ARC_END = polarPoint(ARC_START_DEG + ARC_SWEEP_DEG, ARC_R);
const ARC_PATH = `M ${ARC_START.x.toFixed(2)} ${ARC_START.y.toFixed(2)} A ${ARC_R} ${ARC_R} 0 1 1 ${ARC_END.x.toFixed(2)} ${ARC_END.y.toFixed(2)}`;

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
  const rawId = useId();
  const glowFilterId = `speed-arc-glow-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const isOverspeed = speedKph > OPERATOR_SPEED_CAP_KPH;
  const isWarning = !isOverspeed && speedKph >= COCKPIT_WARN_KPH;

  const speedCardClass = isOverspeed
    ? 'border-red-500/80 bg-red-50/90 shadow-lg shadow-red-600/20 dark:border-red-500/80 dark:bg-[#190C11] dark:shadow-red-600/25'
    : isWarning
      ? 'border-amber-400/80 bg-amber-50/85 shadow-lg shadow-amber-500/15 dark:border-amber-400/70 dark:bg-[#16120B] dark:shadow-amber-500/20'
      : 'border-slate-200/90 bg-white shadow-sm dark:border-slate-800/90 dark:bg-[#111018]';

  const speedNumberClass = isOverspeed
    ? 'text-red-600 dark:text-red-400'
    : isWarning
      ? 'text-amber-600 dark:text-amber-300'
      : 'text-emerald-600 dark:text-emerald-400';

  const arcStrokeColor = isOverspeed ? '#ef4444' : isWarning ? '#f59e0b' : '#10b981';

  const statusPillClass = isOverspeed
    ? 'bg-red-600 text-white shadow-lg shadow-red-600/45 ring-1 ring-red-400/60 animate-pulse'
    : isWarning
      ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-500/35 ring-1 ring-amber-300/70'
      : 'bg-emerald-500/15 text-emerald-700 shadow-md shadow-emerald-500/20 ring-1 ring-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300 dark:shadow-emerald-500/25';

  const statusText = isOverspeed
    ? t('OVERSPEED', 'LAMPAS')
    : isWarning
      ? t('SLOW DOWN', 'BAGALAN')
      : t('SAFE', 'LIGTAS');

  const progressRatio = speedGaugePercent(speedKph, SPEED_GAUGE_MAX_KPH) / 100;
  const dashOffset = ARC_LENGTH * (1 - progressRatio);

  const capRatio = Math.max(0, Math.min(1, OPERATOR_SPEED_CAP_KPH / Math.max(1, SPEED_GAUGE_MAX_KPH)));
  const capAngle = ARC_START_DEG + ARC_SWEEP_DEG * capRatio;
  const capInner = polarPoint(capAngle, ARC_R - 11);
  const capOuter = polarPoint(capAngle, ARC_R + 11);
  const capOnArc = polarPoint(capAngle, ARC_R);
  const capLabel = polarPoint(capAngle, ARC_R + 19);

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
              : 'border-violet-500/40 bg-violet-50 text-violet-900 dark:border-violet-500/45 dark:bg-violet-950/55 dark:text-violet-100'
          }`}
        >
          {weather.severity === 'storm' ? (
            <CloudLightning className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
          ) : (
            <CloudRain className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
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

      {/* Automotive 240° Circular SVG Arc Speedometer */}
      <section className={`rounded-3xl border-2 p-3.5 transition-colors ${speedCardClass}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-violet-200/80 bg-violet-50 px-2.5 py-1 text-[11px] font-bold tabular-nums text-violet-800 dark:border-violet-500/35 dark:bg-[#0B0914]/90 dark:text-violet-200">
            <Gauge className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span>{t(`CAP ${OPERATOR_SPEED_CAP_KPH}`, `MAX ${OPERATOR_SPEED_CAP_KPH}`)}</span>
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

        <div className="relative mx-auto mt-1 w-full max-w-[292px] sm:max-w-[324px]">
          <svg
            viewBox="0 0 220 155"
            className="block w-full overflow-visible select-none"
            role="img"
            aria-label={`${speedKph.toFixed(1)} km/h, ${statusText}`}
          >
            <defs>
              <filter
                id={glowFilterId}
                filterUnits="userSpaceOnUse"
                x="0"
                y="0"
                width="220"
                height="155"
              >
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Dark carbon recessed track bezel & inner channel */}
            <path
              d={ARC_PATH}
              fill="none"
              strokeWidth="16"
              strokeLinecap="round"
              className="stroke-slate-300/80 dark:stroke-black/75"
            />
            <path
              d={ARC_PATH}
              fill="none"
              strokeWidth="12"
              strokeLinecap="round"
              className="stroke-slate-800/85 dark:stroke-[#232130]"
            />

            {/* Subtle inner scale ticks */}
            {GAUGE_TICKS.map((tick) => {
              const ratio = tick / Math.max(1, SPEED_GAUGE_MAX_KPH);
              const angle = ARC_START_DEG + ARC_SWEEP_DEG * ratio;
              const p1 = polarPoint(angle, ARC_R - 13);
              const p2 = polarPoint(angle, ARC_R - 9.5);
              return (
                <line
                  key={tick}
                  x1={p1.x.toFixed(2)}
                  y1={p1.y.toFixed(2)}
                  x2={p2.x.toFixed(2)}
                  y2={p2.y.toFixed(2)}
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  className="stroke-slate-400/80 dark:stroke-slate-600"
                />
              );
            })}

            {/* Dynamic glowing speed progress arc */}
            {progressRatio > 0.005 && (
              <>
                <path
                  d={ARC_PATH}
                  fill="none"
                  stroke={arcStrokeColor}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ARC_LENGTH}
                  strokeDashoffset={dashOffset}
                  filter={`url(#${glowFilterId})`}
                  opacity="0.7"
                  className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                />
                <path
                  d={ARC_PATH}
                  fill="none"
                  stroke={arcStrokeColor}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={ARC_LENGTH}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                />
              </>
            )}

            {/* Crisp white/red 20 km/h cap marker notch */}
            <line
              x1={capInner.x.toFixed(2)}
              y1={capInner.y.toFixed(2)}
              x2={capOuter.x.toFixed(2)}
              y2={capOuter.y.toFixed(2)}
              strokeWidth="5"
              strokeLinecap="round"
              className="stroke-white dark:stroke-white"
            />
            <line
              x1={capInner.x.toFixed(2)}
              y1={capInner.y.toFixed(2)}
              x2={capOuter.x.toFixed(2)}
              y2={capOuter.y.toFixed(2)}
              stroke="#ef4444"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle
              cx={capOnArc.x.toFixed(2)}
              cy={capOnArc.y.toFixed(2)}
              r="2.2"
              className="fill-white"
            />
            <text
              x={capLabel.x.toFixed(2)}
              y={capLabel.y.toFixed(2)}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-red-600 text-[9.5px] font-black tabular-nums dark:fill-red-400"
            >
              {OPERATOR_SPEED_CAP_KPH}
            </text>

            {/* Endpoint labels */}
            <text
              x={ARC_START.x.toFixed(2)}
              y="151"
              textAnchor="middle"
              className="fill-slate-500 text-[9.5px] font-bold tabular-nums dark:fill-slate-400"
            >
              0
            </text>
            <text
              x={ARC_END.x.toFixed(2)}
              y="151"
              textAnchor="middle"
              className="fill-slate-500 text-[9.5px] font-bold tabular-nums dark:fill-slate-400"
            >
              {SPEED_GAUGE_MAX_KPH}+
            </text>
          </svg>

          {/* Center Digital Speed Readout */}
          <div className="pointer-events-none absolute inset-x-0 top-[57%] flex -translate-y-1/2 flex-col items-center justify-center">
            <span
              className={`text-6xl font-black leading-none tracking-tight tabular-nums sm:text-7xl ${speedNumberClass}`}
            >
              {speedKph.toFixed(1)}
            </span>
            <span className="mt-1 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              km/h
            </span>
          </div>
        </div>

        {/* Glowing Status Pill */}
        <div className="relative z-10 -mt-2 flex justify-center">
          <span
            className={`inline-flex items-center rounded-full px-4 py-1 text-xs font-black uppercase tracking-wider transition-colors ${statusPillClass}`}
          >
            {statusText}
          </span>
        </div>

        {/* 1-line street address */}
        <div
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#0B0914]/85"
          title={coordsTitle}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {broadcastLocationLabel || t('Waiting GPS…', 'Walang GPS…')}
            </span>
          </div>
          {headingLabel && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300">
              <Compass className="h-3 w-3" aria-hidden="true" />
              <span>{headingLabel}</span>
            </span>
          )}
        </div>

        {/* Compact 4-stat bar */}
        <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2 py-2 text-center dark:border-slate-800/80 dark:bg-[#0B0914]/70">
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
            <p className="text-xs font-extrabold tabular-nums text-violet-700 dark:text-violet-300">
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
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800/90 dark:bg-[#111018]">
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all ${
              occupancyPct >= 95
                ? 'bg-rose-500'
                : occupancyPct >= 75
                  ? 'bg-amber-400'
                  : 'bg-violet-600 dark:bg-violet-500'
            }`}
            style={{ width: `${occupancyPct}%` }}
          />
        </div>

        <div className="grid grid-cols-[76px_1fr_76px] items-center gap-2.5">
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount <= 0}
            onClick={() => onChangeOccupancy(passengerCount - 1)}
            className="flex min-h-[64px] touch-manipulation items-center justify-center rounded-2xl border border-slate-300 bg-slate-100 text-slate-900 transition hover:bg-slate-200 active:scale-[0.97] disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0914] dark:text-slate-100 dark:hover:bg-slate-800"
            aria-label={t('Remove one passenger', 'Magbawas ng isa')}
          >
            <Minus className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
          </button>

          <div className="text-center">
            <div className="inline-flex items-baseline justify-center gap-1">
              <Users className="mr-1 h-4 w-4 self-center text-violet-600 dark:text-violet-400" aria-hidden="true" />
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
            className="flex min-h-[64px] touch-manipulation items-center justify-center rounded-2xl border border-violet-500/50 bg-violet-600 text-white shadow-sm shadow-violet-600/25 transition hover:bg-violet-500 active:scale-[0.97] disabled:opacity-40 dark:border-violet-400/50 dark:bg-violet-600/30 dark:text-violet-100 dark:hover:bg-violet-600/45"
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
            className="min-h-[48px] touch-manipulation rounded-xl border border-slate-300 bg-slate-100 text-sm font-extrabold tabular-nums text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0914] dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label={t('Empty (0)', 'Walang tao (0)')}
          >
            0
          </button>
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(Math.min(maxCapacity, passengerCount + 3))}
            className="min-h-[48px] touch-manipulation rounded-xl border border-violet-500/40 bg-violet-500/15 text-sm font-extrabold tabular-nums text-violet-800 transition hover:bg-violet-500/25 active:scale-[0.97] disabled:opacity-40 dark:text-violet-200"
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
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800/90 dark:bg-[#111018]">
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
              className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-extrabold tabular-nums text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-[#0B0914] dark:text-slate-200 dark:hover:bg-slate-800"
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
              className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-extrabold text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-[#0B0914] dark:text-slate-200 dark:hover:bg-slate-800"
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
