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
import type { StopChecklistRow } from './driverTypes';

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
  nextStop?: StopChecklistRow | null;
  nextStopNumber?: number | null;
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
  nextStop,
  nextStopNumber,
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
      ? 'border-[#FACC15] bg-[#FEF9C3]/85 shadow-lg shadow-[#FACC15]/20 dark:border-[#FACC15]/80 dark:bg-[#1C2A3F] dark:shadow-[#FACC15]/15'
      : 'border-[#0A2540]/12 bg-white shadow-sm dark:border-[#1E3A5F] dark:bg-[#0C1D36]';

  const speedNumberClass = isOverspeed
    ? 'text-red-600 dark:text-red-400'
    : isWarning
      ? 'text-[#854D0E] dark:text-[#FACC15]'
      : 'text-emerald-600 dark:text-emerald-400';

  const arcStrokeColor = isOverspeed ? '#ef4444' : isWarning ? '#facc15' : '#10b981';

  const statusPillClass = isOverspeed
    ? 'bg-red-600 text-white shadow-lg shadow-red-600/45 ring-1 ring-red-400/60 animate-pulse'
    : isWarning
      ? 'bg-[#FACC15] text-[#0A2540] shadow-md shadow-[#FACC15]/35 ring-1 ring-[#FDE047]'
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
        ? 'border-[#FACC15]/70 bg-[#FEF9C3] text-[#854D0E] dark:bg-[#FACC15]/15 dark:text-[#FACC15]'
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
              : 'border-[#0A2540]/20 bg-[#EBF2FF] text-[#0A2540] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FEF08A]'
          }`}
        >
          {weather.severity === 'storm' ? (
            <CloudLightning className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
          ) : (
            <CloudRain className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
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
      <section className={`rounded-3xl border-2 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition-colors dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${speedCardClass}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#0A2540]/20 bg-[#EBF2FF] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[#0A2540] dark:border-[#FACC15]/45 dark:bg-[#081529] dark:text-[#FACC15]">
            <Gauge className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
            <span>{t(`CAP ${OPERATOR_SPEED_CAP_KPH}`, `MAX ${OPERATOR_SPEED_CAP_KPH}`)}</span>
          </span>

          <span
            className={`apple-display inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-extrabold tracking-tight tabular-nums ${scoreTone}`}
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

            {/* Dark navy recessed track bezel & inner channel */}
            <path
              d={ARC_PATH}
              fill="none"
              strokeWidth="16"
              strokeLinecap="round"
              className="stroke-slate-300/80 dark:stroke-[#040B16]"
            />
            <path
              d={ARC_PATH}
              fill="none"
              strokeWidth="12"
              strokeLinecap="round"
              className="stroke-[#0A2540]/85 dark:stroke-[#152A4A]"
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
              className={`apple-display text-6xl font-black leading-none tracking-tight tabular-nums sm:text-7xl ${speedNumberClass}`}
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
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] px-3 py-2 text-xs dark:border-[#1E3A5F] dark:bg-[#081529]"
          title={coordsTitle}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
            <span className="truncate font-semibold text-[#0A2540] dark:text-slate-100">
              {broadcastLocationLabel || t('Waiting GPS…', 'Walang GPS…')}
            </span>
          </div>
          {headingLabel && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#EBF2FF] px-1.5 py-0.5 text-[11px] font-bold text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
              <Compass className="h-3 w-3" aria-hidden="true" />
              <span>{headingLabel}</span>
            </span>
          )}
        </div>

        {/* Compact 4-stat bar */}
        <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-xl border border-[#0A2540]/10 bg-[#F4F7FC] px-2 py-2 text-center dark:border-[#1E3A5F] dark:bg-[#081529]">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-blue-200/70">
              {t('Time', 'Oras')}
            </p>
            <p className="text-xs font-extrabold tabular-nums text-[#0A2540] dark:text-slate-100">
              {shiftElapsedLabel ?? '00:00:00'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-blue-200/70">
              km
            </p>
            <p className="text-xs font-extrabold tabular-nums text-[#0A2540] dark:text-[#FACC15]">
              {(shiftDistanceKm ?? 0).toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-blue-200/70">
              {t('Peak', 'Max')}
            </p>
            <p className="text-xs font-extrabold tabular-nums text-[#854D0E] dark:text-[#FACC15]">
              {(shiftPeakSpeedKph ?? 0).toFixed(1)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-blue-200/70">
              {t('Stops', 'Hinto')}
            </p>
            <p className="text-xs font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
              {stopsVisitedCount ?? 0}/{totalStopsCount ?? 0}
            </p>
          </div>
        </div>

        {typeof totalStopsCount === 'number' && totalStopsCount > 0 && (() => {
          if (!nextStop) {
            return (
              <div className="mt-2 flex items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300">
                <span>{t('All stops visited ✓', 'Lahat nadaanan ✓')}</span>
              </div>
            );
          }
          const hasDist =
            nextStop.distanceMeters != null && Number.isFinite(nextStop.distanceMeters);
          const distM = hasDist ? (nextStop.distanceMeters as number) : null;
          const isApproaching = distM !== null && distM < 150;
          const distLabel =
            distM === null
              ? null
              : distM < 1000
                ? `${Math.round(distM)} m`
                : `${(distM / 1000).toFixed(1)} km`;
          const displayStopNum =
            nextStopNumber != null && nextStopNumber > 0
              ? nextStopNumber
              : nextStop.sequence_order > 0
                ? nextStop.sequence_order
                : (stopsVisitedCount ?? 0) + 1;
          const shortStopName = nextStop.name.split('/')[0].trim();

          return (
            <div
              className={`mt-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs transition-colors ${
                isApproaching
                  ? 'border-[#FACC15]/80 bg-[#FEF9C3] text-[#0A2540] dark:bg-[#FACC15]/15 dark:text-[#FACC15]'
                  : 'border-[#0A2540]/12 bg-[#EBF2FF]/80 text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100'
              }`}
            >
              <span className="min-w-0 truncate font-bold">
                <span className="mr-1 opacity-80">{t('Next:', 'Susunod:')}</span>
                <span className="tabular-nums">#{displayStopNum}</span>{' '}
                <span>{shortStopName}</span>
              </span>
              {distLabel && (
                <span className="shrink-0 font-extrabold tabular-nums">{distLabel}</span>
              )}
            </div>
          );
        })()}
      </section>

      {/* Extra-large Occupancy Stepper */}
      <section className="space-y-2.5 rounded-2xl border border-[#0A2540]/12 bg-white/95 p-3.5 shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#081529]">
          <div
            className={`h-full rounded-full transition-all ${
              occupancyPct >= 95
                ? 'bg-red-500'
                : occupancyPct >= 75
                  ? 'bg-[#FACC15]'
                  : 'bg-[#0A2540] dark:bg-[#FACC15]'
            }`}
            style={{ width: `${occupancyPct}%` }}
          />
        </div>

        <div className="grid grid-cols-[76px_1fr_76px] items-center gap-2.5">
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount <= 0}
            onClick={() => onChangeOccupancy(passengerCount - 1)}
            className="apple-press flex min-h-[64px] touch-manipulation items-center justify-center rounded-2xl border border-[#0A2540]/15 bg-[#F4F7FC] text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] disabled:opacity-40 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
            aria-label={t('Remove one passenger', 'Magbawas ng isa')}
          >
            <Minus className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
          </button>

          <div className="text-center">
            <div className="inline-flex items-baseline justify-center gap-1">
              <Users className="mr-1 h-4 w-4 self-center text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
              <span className="apple-display text-3xl font-black leading-none tracking-tight tabular-nums text-[#0A2540] dark:text-slate-50">
                {passengerCount}
              </span>
              <span className="text-sm font-bold tabular-nums text-slate-500 dark:text-blue-200/75">
                /{maxCapacity}
              </span>
            </div>
            <p className="mt-1 text-xs font-bold text-slate-500 dark:text-blue-200/75">
              {seatsOpen === 0 ? t('Full', 'Puno') : t(`${seatsOpen} open`, `${seatsOpen} bakante`)}
            </p>
          </div>

          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(passengerCount + 1)}
            className="apple-press flex min-h-[64px] touch-manipulation items-center justify-center rounded-2xl border border-[#0A2540] bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/25 transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] disabled:opacity-40 dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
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
            className="apple-press min-h-[48px] touch-manipulation rounded-xl border border-[#0A2540]/15 bg-[#F4F7FC] text-sm font-extrabold tabular-nums text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] disabled:opacity-40 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
            aria-label={t('Empty (0)', 'Walang tao (0)')}
          >
            0
          </button>
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(Math.min(maxCapacity, passengerCount + 3))}
            className="apple-press min-h-[48px] touch-manipulation rounded-xl border border-[#0A2540]/20 bg-[#EBF2FF] text-sm font-extrabold tabular-nums text-[#0A2540] transition-transform duration-100 hover:bg-[#DCE8FF] active:scale-[0.97] disabled:opacity-40 dark:border-[#FACC15]/45 dark:bg-[#102647] dark:text-[#FACC15]"
          >
            +3
          </button>
          <button
            type="button"
            disabled={updatingOccupancy || passengerCount >= maxCapacity}
            onClick={() => onChangeOccupancy(maxCapacity)}
            className="apple-press min-h-[48px] touch-manipulation rounded-xl border border-red-500/40 bg-red-500/15 text-sm font-extrabold text-red-800 transition-transform duration-100 hover:bg-red-500/25 active:scale-[0.97] disabled:opacity-40 dark:text-red-200"
          >
            {t('Full', 'Puno')}
          </button>
        </div>
      </section>

      {/* 1-Tap Incident Dispatch + Emergency Calls */}
      <section className="space-y-2.5 rounded-2xl border border-[#0A2540]/12 bg-white/95 p-3 shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={dispatchingIncident !== null}
            onClick={() => onDispatchIncident('accident')}
            className="apple-press flex min-h-[56px] touch-manipulation items-center justify-center gap-2 rounded-xl border border-red-500/60 bg-red-600 px-3 text-sm font-extrabold text-white shadow-sm transition-transform duration-100 hover:bg-red-500 active:scale-[0.97] disabled:opacity-50 dark:bg-red-600/25 dark:text-red-100 dark:hover:bg-red-600/40"
          >
            <AlertOctagon className="h-5 w-5 shrink-0 text-white dark:text-red-400" aria-hidden="true" />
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
            className="apple-press flex min-h-[56px] touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#FACC15] bg-[#FACC15] px-3 text-sm font-extrabold text-[#0A2540] shadow-sm transition-transform duration-100 hover:bg-[#EAB308] active:scale-[0.97] disabled:opacity-50 dark:bg-[#FACC15]/20 dark:text-[#FACC15] dark:hover:bg-[#FACC15]/30"
          >
            <Wrench className="h-5 w-5 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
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
              className="apple-press inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] px-3 text-xs font-extrabold tabular-nums text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
            >
              <Phone className="h-3.5 w-3.5 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
              <span>911</span>
            </a>
          )}
          {hotlineMakati && (
            <a
              href={hotlineMakati.href}
              aria-label={`${hotlineMakati.label}: ${hotlineMakati.number}`}
              title={`${hotlineMakati.label}: ${hotlineMakati.number}`}
              className="apple-press inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] px-3 text-xs font-extrabold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
            >
              <Phone className="h-3.5 w-3.5 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
              <span>Makati</span>
            </a>
          )}
        </div>
      </section>
    </div>
  );
}
