import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Clock,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Gauge,
  LocateFixed,
  MapPin,
  PowerOff,
  Route,
  Share2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { buildShareableTripMessage } from './arrivalAlerts';
import { useI18n } from './i18n';
import { SPEED_GAUGE_MAX_KPH, buildSpeedSparklinePoints, formatLiveAge } from './liveTracking';
import { useExactLocationLabel } from './reverseGeocode';
import { OPERATOR_SPEED_CAP_KPH } from './transitMath';
import type { StopRecord, TrackedVehicleTelemetry } from './types';

interface Life360DriverCardProps {
  vehicle: TrackedVehicleTelemetry;
  stops: readonly StopRecord[];
  variant: 'commuter' | 'supervisor';
  isFollowing: boolean;
  onToggleFollow: () => void;
  showTrails: boolean;
  onToggleTrails: () => void;
  onClose: () => void;
  etaMinutes?: number | null;
  isLinkedRide?: boolean;
  onRecordRide?: () => void;
  onEndRide?: () => void;
  arrivalAlertActive?: boolean;
  arrivalAlertMode?: 'board' | 'alight';
  onToggleArrivalAlert?: () => void;
  onForceEndShift?: () => void;
  endingShift?: boolean;
}

export function Life360DriverCard({
  vehicle,
  stops,
  variant,
  isFollowing,
  onToggleFollow,
  showTrails,
  onToggleTrails,
  onClose,
  etaMinutes,
  isLinkedRide,
  onRecordRide,
  onEndRide,
  arrivalAlertActive,
  arrivalAlertMode = 'board',
  onToggleArrivalAlert,
  onForceEndShift,
  endingShift,
}: Life360DriverCardProps) {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [shareState, setShareState] = useState<'idle' | 'shared' | 'copied'>('idle');
  const [confirmEndShift, setConfirmEndShift] = useState(false);

  const locationLabel = useExactLocationLabel(
    { latitude: vehicle.latitude, longitude: vehicle.longitude },
    stops,
  );

  const sparkline = useMemo(
    () => buildSpeedSparklinePoints(vehicle.trail, 240, 42),
    [vehicle.trail],
  );

  const isQa = /^TEST-/i.test(vehicle.body_number);
  const capPct = Math.round((OPERATOR_SPEED_CAP_KPH / SPEED_GAUGE_MAX_KPH) * 100);
  const maxCap = Math.max(1, vehicle.max_capacity || 22);
  const occ = Math.max(0, vehicle.passenger_count || 0);
  const occPct = Math.min(100, Math.round((occ / maxCap) * 100));
  const seatsOpen = Math.max(0, maxCap - occ);

  const stateMeta = {
    stopped: {
      label: t('STOPPED', 'NAKATIGIL'),
      badge: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
      bar: 'bg-slate-500',
      text: 'text-slate-700 dark:text-slate-200',
    },
    cruising: {
      label: t('DRIVING', 'BUMABIYAHE'),
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
      bar: 'bg-emerald-500',
      text: 'text-emerald-700 dark:text-emerald-300',
    },
    caution: {
      label: t('CAUTION', 'BABALA'),
      badge: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
      bar: 'bg-amber-500',
      text: 'text-amber-700 dark:text-amber-300',
    },
    overspeed: {
      label: t('OVERSPEED', 'MABILIS'),
      badge: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 animate-pulse',
      bar: 'bg-red-600',
      text: 'text-red-700 dark:text-red-300',
    },
  }[vehicle.speedState];

  const freshnessMeta = {
    live: {
      dot: 'bg-emerald-500',
      cls: 'text-emerald-700 dark:text-emerald-300',
    },
    weak: {
      dot: 'bg-amber-500',
      cls: 'text-amber-700 dark:text-amber-300',
    },
    stale: {
      dot: 'bg-slate-400',
      cls: 'text-slate-500 dark:text-slate-400',
    },
  }[vehicle.signalFreshness];

  const handleCopyCoords = async () => {
    const text = `${vehicle.latitude.toFixed(6)}, ${vehicle.longitude.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const handleShareTrip = async () => {
    const msg = buildShareableTripMessage({
      bodyNumber: vehicle.body_number,
      plateNumber: vehicle.plate_number || 'N/A',
      speedKph: vehicle.speed,
      exactLocation: locationLabel.primaryAddress,
      latitude: vehicle.latitude,
      longitude: vehicle.longitude,
      etaMinutes,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      lang,
    });
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: msg.title, text: msg.text, url: msg.url });
        setShareState('shared');
        window.setTimeout(() => setShareState('idle'), 2000);
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(msg.text);
      setShareState('copied');
      window.setTimeout(() => setShareState('idle'), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-3 text-slate-900 dark:text-slate-100">
      {/* Header: Driver / Unit identity + Live badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-base font-extrabold tracking-tight">
              {variant === 'supervisor' && vehicle.driver_name
                ? vehicle.driver_name
                : vehicle.body_number}
            </h3>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${stateMeta.badge}`}>
              {stateMeta.label}
            </span>
            {isQa && (
              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800 dark:bg-violet-950 dark:text-violet-300">
                TEST LAB
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {vehicle.body_number}
            </span>
            <span>·</span>
            <span className="font-mono">{vehicle.plate_number || 'N/A'}</span>
            <span>·</span>
            <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${freshnessMeta.cls}`}>
              <span className={`h-2 w-2 rounded-full ${freshnessMeta.dot} ${vehicle.signalFreshness === 'live' ? 'animate-pulse' : ''}`} />
              {formatLiveAge(vehicle.recorded_at, Date.now(), lang)}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close driver details', 'Isara ang detalye')}
          className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Live Speed Gauge Panel */}
      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/90 p-3 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Gauge className="h-3.5 w-3.5" />
              {t('Live Speed', 'Live na Bilis')}
            </p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className={`text-3xl font-black leading-none tabular-nums ${stateMeta.text}`}>
                {vehicle.speed.toFixed(1)}
              </span>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">km/h</span>
            </div>
          </div>
          <div className="flex items-center gap-3 text-right">
            {etaMinutes !== undefined && etaMinutes !== null && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  ETA
                </p>
                <p className="text-sm font-extrabold tabular-nums text-blue-700 dark:text-blue-400">
                  {etaMinutes === 0 ? t('Now', 'Ngayon') : `~${etaMinutes} min`}
                </p>
              </div>
            )}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t('Peak', 'Pinakamabilis')}
              </p>
              <p className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">
                {vehicle.peakSpeedKph.toFixed(1)} <span className="text-[10px] font-medium">km/h</span>
              </p>
            </div>
          </div>
        </div>

        {/* Horizontal gauge with 20 km/h cap marker */}
        <div className="relative mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-300 ${stateMeta.bar}`}
            style={{ width: `${vehicle.speedGaugePct}%` }}
          />
          <div
            title={`Cap ${OPERATOR_SPEED_CAP_KPH} km/h`}
            className="absolute inset-y-0 w-0.5 bg-slate-900/75 dark:bg-white/80"
            style={{ left: `${capPct}%` }}
          />
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
          <span>0</span>
          <span>{t(`Cap ${OPERATOR_SPEED_CAP_KPH} km/h`, `Limit ${OPERATOR_SPEED_CAP_KPH} km/h`)}</span>
          <span>{SPEED_GAUGE_MAX_KPH}+ km/h</span>
        </div>

        {sparkline && (
          <div className="mt-2.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
            <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              <span>{t('Recent Speed History', 'Kasaysayan ng Bilis')}</span>
              <span className="tabular-nums">{sparkline.sampleCount} pts · {t('peak', 'max')} {sparkline.maxSpeedKph}</span>
            </div>
            <svg
              viewBox="0 0 240 42"
              className="h-10 w-full overflow-visible"
              role="img"
              aria-label={t('Vehicle speed sparkline', 'Graph ng bilis ng sasakyan')}
            >
              <line
                x1="0"
                y1={sparkline.capLineY}
                x2="240"
                y2={sparkline.capLineY}
                stroke="#DC2626"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.55"
              />
              <path d={sparkline.areaPath} fill={sparkline.strokeColor} opacity="0.14" />
              <polyline
                fill="none"
                stroke={sparkline.strokeColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkline.polylinePoints}
              />
              <circle cx={sparkline.lastX} cy={sparkline.lastY} r="3" fill={sparkline.strokeColor} />
            </svg>
          </div>
        )}
      </div>

      {/* Exact Location Panel */}
      <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/70">
        <div className="flex items-start gap-2">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('Exact Location', 'Eksaktong Lokasyon')}
            </p>
            <p className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-50">
              {locationLabel.primaryAddress}
            </p>
            {locationLabel.secondaryStop && (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {locationLabel.secondaryStop}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Compass className="h-3 w-3 shrink-0" />
              {t('Heading', 'Direksyon')}
            </span>
            <p className="truncate font-semibold tabular-nums text-slate-800 dark:text-slate-100">
              {vehicle.headingDeg !== null
                ? `${vehicle.compassLabel ?? ''} · ${Math.round(vehicle.headingDeg)}°`
                : '—'}
            </p>
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Crosshair className="h-3 w-3 shrink-0" />
              {t('Accuracy', 'Tumpak')}
            </span>
            <p className="truncate font-semibold tabular-nums text-slate-800 dark:text-slate-100">
              {vehicle.accuracy != null ? `±${Math.round(vehicle.accuracy)} m` : '—'}
            </p>
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Clock className="h-3 w-3 shrink-0" />
              {t('Updated', 'Update')}
            </span>
            <p className="truncate font-semibold tabular-nums text-slate-800 dark:text-slate-100">
              {new Date(vehicle.recorded_at).toLocaleTimeString('en-PH', {
                timeZone: 'Asia/Manila',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
          <button
            type="button"
            onClick={() => void handleCopyCoords()}
            className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-500" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>
              {copied
                ? t('Copied!', 'Nakopya!')
                : `${vehicle.latitude.toFixed(5)}, ${vehicle.longitude.toFixed(5)}`}
            </span>
          </button>
          <a
            href={`https://www.google.com/maps?q=${vehicle.latitude},${vehicle.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
          >
            <span>Google Maps</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Occupancy Bar */}
      <div className="flex items-center gap-3 text-xs">
        <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
          <Users className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span className="tabular-nums">{occ}/{maxCap}</span>
        </span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full rounded-full ${
              occPct >= 95 ? 'bg-red-500' : occPct >= 75 ? 'bg-amber-500' : 'bg-blue-600'
            }`}
            style={{ width: `${occPct}%` }}
          />
        </div>
        <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
          {seatsOpen === 0
            ? t('Full', 'Puno')
            : `${seatsOpen} ${t('open', 'bakante')}`}
        </span>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          aria-pressed={isFollowing}
          onClick={onToggleFollow}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
            isFollowing
              ? 'bg-blue-600 text-white shadow-sm hover:bg-blue-700'
              : 'border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
          }`}
        >
          <LocateFixed className="h-3.5 w-3.5" />
          <span>{isFollowing ? t('Following Live', 'Sinusundan') : t('Follow Live', 'Sundan Live')}</span>
        </button>

        <button
          type="button"
          aria-pressed={showTrails}
          onClick={onToggleTrails}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
            showTrails
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Route className="h-3.5 w-3.5" />
          <span>{t('Trail', 'Bakas')}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleShareTrip()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {shareState !== 'idle' ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Share2 className="h-3.5 w-3.5" />
          )}
          <span>
            {shareState === 'shared'
              ? t('Shared!', 'Na-share!')
              : shareState === 'copied'
                ? t('Copied Trip!', 'Nakopya!')
                : t('Share Trip', 'I-share')}
          </span>
        </button>

        {variant === 'commuter' && onToggleArrivalAlert && (
          <button
            type="button"
            aria-pressed={arrivalAlertActive}
            onClick={onToggleArrivalAlert}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              arrivalAlertActive
                ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
            }`}
          >
            {arrivalAlertActive ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            <span>
              {arrivalAlertActive
                ? t('Alert On', 'Naka-on')
                : arrivalAlertMode === 'alight'
                  ? t('Drop-off Alert', 'Alerto Babaan')
                  : t('Alert ≤2m', 'Alerto ≤2m')}
            </span>
          </button>
        )}

        {variant === 'commuter' && isLinkedRide && onEndRide && (
          <button
            type="button"
            onClick={onEndRide}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t('Linked for SOS', 'Naka-link sa SOS')}</span>
          </button>
        )}

        {variant === 'commuter' && !isLinkedRide && onRecordRide && (
          <button
            type="button"
            onClick={onRecordRide}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t('Link for SOS', 'I-link sa SOS')}</span>
          </button>
        )}

        {variant === 'supervisor' && onForceEndShift && (
          confirmEndShift ? (
            <div className="flex w-full items-center gap-2 pt-1">
              <button
                type="button"
                disabled={endingShift}
                onClick={() => {
                  setConfirmEndShift(false);
                  onForceEndShift();
                }}
                className="flex-1 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {endingShift ? t('Ending…', 'Tinatapos…') : t('Confirm End Shift', 'Kumpirmahin')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmEndShift(false)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                {t('Cancel', 'Kanselahin')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={endingShift}
              onClick={() => setConfirmEndShift(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
            >
              <PowerOff className="h-3.5 w-3.5" />
              <span>{t('End Shift', 'Tapusin')}</span>
            </button>
          )
        )}
      </div>
    </div>
  );
}
