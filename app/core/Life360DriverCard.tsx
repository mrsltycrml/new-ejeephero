import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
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
import { isDemoVehicleId } from './demoFleet';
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

function avatarInitials(vehicle: TrackedVehicleTelemetry, useDriverName: boolean): string {
  if (useDriverName && vehicle.driver_name?.trim()) {
    const parts = vehicle.driver_name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  const body = vehicle.body_number?.trim() || 'EJ';
  if (/^TEST/i.test(body)) return 'QA';
  const digits = body.replace(/\D+/g, '');
  if (digits.length >= 1) return digits.slice(-2).padStart(2, '0');
  return body.slice(0, 2).toUpperCase();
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
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    setConfirmEndShift(false);
  }, [vehicle.id]);

  const locationLabel = useExactLocationLabel(
    { latitude: vehicle.latitude, longitude: vehicle.longitude },
    stops,
  );

  const sparkline = useMemo(
    () => buildSpeedSparklinePoints(vehicle.trail, 240, 42),
    [vehicle.trail],
  );

  const isQa = /^TEST-/i.test(vehicle.body_number);
  const isDemo = isDemoVehicleId(vehicle.id);
  const capPct = Math.round((OPERATOR_SPEED_CAP_KPH / SPEED_GAUGE_MAX_KPH) * 100);
  const maxCap = Math.max(1, vehicle.max_capacity || 22);
  const occ = Math.max(0, vehicle.passenger_count || 0);
  const occPct = Math.min(100, Math.round((occ / maxCap) * 100));
  const seatsOpen = Math.max(0, maxCap - occ);
  const showDriverName = variant === 'supervisor' && Boolean(vehicle.driver_name);
  const titleText = showDriverName ? vehicle.driver_name! : vehicle.body_number;

  const stateMeta = {
    stopped: {
      avatar: 'bg-slate-600 text-white',
      bar: 'bg-slate-500',
      text: 'text-slate-700 dark:text-slate-200',
    },
    cruising: {
      avatar: 'bg-[#0A2540] text-white dark:bg-[#1E3A8A]',
      bar: 'bg-[#0A2540] dark:bg-[#FACC15]',
      text: 'text-[#0A2540] dark:text-[#FACC15]',
    },
    caution: {
      avatar: 'bg-[#FACC15] text-[#0A2540]',
      bar: 'bg-[#FACC15]',
      text: 'text-[#854D0E] dark:text-[#FACC15]',
    },
    overspeed: {
      avatar: 'bg-red-600 text-white',
      bar: 'bg-red-600',
      text: 'text-red-600 dark:text-red-400',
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

  const shareLabel =
    shareState === 'shared'
      ? t('Shared', 'Na-share')
      : shareState === 'copied'
        ? t('Copied', 'Nakopya')
        : t('Share', 'I-share');

  return (
    <div className="space-y-2.5 text-[#0A2540] dark:text-slate-100">
      {/* Top Hero Row: Avatar + Identity + Live Age | Big Speed + ETA + Close */}
      <div className="flex items-center gap-2.5">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white text-xs font-black tracking-tight shadow-md dark:border-[#0C1D36] ${stateMeta.avatar}`}
          aria-hidden="true"
        >
          {avatarInitials(vehicle, showDriverName)}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-base font-extrabold tracking-tight">{titleText}</h3>
            {isDemo && (
              <span className="shrink-0 rounded-full bg-[#FACC15] px-2 py-0.5 text-[9px] font-extrabold tracking-wide text-[#0A2540] shadow-sm">
                DEMO
              </span>
            )}
            {isQa && (
              <span className="shrink-0 rounded-full bg-[#EBF2FF] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                QA
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-blue-200/75">
            <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${freshnessMeta.cls}`}>
              <span
                className={`h-2 w-2 rounded-full ${freshnessMeta.dot} ${
                  vehicle.signalFreshness === 'live' ? 'animate-pulse' : ''
                }`}
              />
              {formatLiveAge(vehicle.recorded_at, Date.now(), lang)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate font-mono text-[11px]">
              {showDriverName ? vehicle.body_number : vehicle.plate_number || vehicle.body_number}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end">
          <div className="flex items-baseline gap-1">
            <span className={`text-2xl font-black leading-none tracking-tight tabular-nums ${stateMeta.text}`}>
              {vehicle.speed.toFixed(1)}
            </span>
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">km/h</span>
          </div>
          {etaMinutes !== undefined && etaMinutes !== null && (
            <span className="mt-1 rounded-full bg-[#EBF2FF] px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
              {etaMinutes === 0 ? t('Now', 'Ngayon') : `~${etaMinutes}m`}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close details', 'Isara')}
          className="-mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition active:scale-[0.97] hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Slim Speed Gauge Bar with 20 km/h cap notch */}
      <div className="space-y-1">
        <div
          className="relative h-2 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-[#081529]"
          role="progressbar"
          aria-label={t('Speed gauge', 'Gauge ng bilis')}
          aria-valuemin={0}
          aria-valuemax={SPEED_GAUGE_MAX_KPH}
          aria-valuenow={Math.round(vehicle.speed)}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${stateMeta.bar}`}
            style={{ width: `${vehicle.speedGaugePct}%` }}
          />
          <div
            title={`${OPERATOR_SPEED_CAP_KPH} km/h`}
            className="absolute inset-y-0 w-0.5 bg-[#0A2540]/85 dark:bg-white/90"
            style={{ left: `${capPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-semibold tabular-nums text-slate-500 dark:text-blue-200/60">
          <span>0</span>
          <span>{OPERATOR_SPEED_CAP_KPH} km/h</span>
          <span>{SPEED_GAUGE_MAX_KPH}+</span>
        </div>
      </div>

      {/* Single Clean Location + Seats Row */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#0A2540]/10 bg-[#F4F7FC] px-3 py-2 backdrop-blur-md dark:border-[#1E3A5F] dark:bg-[#081529]">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <MapPin className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" />
          <span className="truncate text-xs font-bold text-[#0A2540] dark:text-slate-100">
            {locationLabel.primaryAddress}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="hidden h-1.5 w-10 overflow-hidden rounded-full bg-slate-200 sm:block dark:bg-[#102647]">
            <div
              className={`h-full rounded-full ${
                occPct >= 95 ? 'bg-red-500' : occPct >= 75 ? 'bg-[#FACC15]' : 'bg-[#0A2540] dark:bg-[#FACC15]'
              }`}
              style={{ width: `${occPct}%` }}
            />
          </div>
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
            <Users className="h-3 w-3 text-[#0A2540] dark:text-[#FACC15]" />
            {occ}/{maxCap}
            <span className="text-slate-400">·</span>
            <span
              className={
                seatsOpen === 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-500 dark:text-blue-200/70'
              }
            >
              {seatsOpen === 0 ? t('Full', 'Puno') : `${seatsOpen} ${t('open', 'open')}`}
            </span>
          </span>
        </div>
      </div>

      {/* Primary Action Row (1-2 words max, min 44px; demo pins stay preview-only) */}
      {!isDemo && variant === 'supervisor' && confirmEndShift ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={endingShift}
            onClick={() => {
              setConfirmEndShift(false);
              onForceEndShift?.();
            }}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-extrabold text-white shadow-sm transition active:scale-[0.97] hover:bg-red-700 disabled:opacity-60"
          >
            <PowerOff className="h-4 w-4 shrink-0" />
            <span>{endingShift ? t('Ending…', 'Tinatapos…') : t('Confirm End', 'Kumpirma')}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmEndShift(false)}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[#0A2540]/15 bg-white px-3 text-xs font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200 dark:hover:bg-[#102647]"
          >
            {t('Cancel', 'Kansela')}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={isFollowing}
            onClick={onToggleFollow}
            className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold transition active:scale-[0.97] ${
              isFollowing
                ? 'bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/25 hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]'
                : 'border border-[#0A2540]/15 bg-[#EBF2FF] text-[#0A2540] hover:bg-[#DCE8FF] dark:border-[#1E3A5F] dark:bg-[#102647] dark:text-slate-100 dark:hover:bg-[#17335D]'
            }`}
          >
            <LocateFixed className="h-4 w-4 shrink-0" />
            <span>{isFollowing ? t('Following', 'Sinusundan') : t('Follow', 'Sundan')}</span>
          </button>

          {!isDemo && variant === 'commuter' && onToggleArrivalAlert && (
            <button
              type="button"
              aria-pressed={arrivalAlertActive}
              onClick={onToggleArrivalAlert}
              className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition active:scale-[0.97] ${
                arrivalAlertActive
                  ? 'border-[#0A2540] bg-[#0A2540] text-[#FACC15] hover:bg-[#103466] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                  : 'border-[#0A2540]/15 bg-[#EBF2FF] text-[#0A2540] hover:bg-[#DCE8FF] dark:border-[#1E3A5F] dark:bg-[#102647] dark:text-slate-100 dark:hover:bg-[#17335D]'
              }`}
            >
              {arrivalAlertActive ? (
                <BellOff className="h-4 w-4 shrink-0" />
              ) : (
                <Bell className="h-4 w-4 shrink-0" />
              )}
              <span>
                {arrivalAlertActive
                  ? t('Alert On', 'Naka-on')
                  : arrivalAlertMode === 'alight'
                    ? t('Drop-off', 'Babaan')
                    : t('Alert', 'Alerto')}
              </span>
            </button>
          )}

          {!isDemo && variant === 'commuter' && isLinkedRide && onEndRide && (
            <button
              type="button"
              onClick={onEndRide}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-extrabold text-emerald-800 transition active:scale-[0.97] hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{t('On Ride', 'Nakasakay')}</span>
            </button>
          )}

          {!isDemo && variant === 'commuter' && !isLinkedRide && onRecordRide && (
            <button
              type="button"
              onClick={onRecordRide}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0A2540] px-2.5 text-xs font-extrabold text-white transition active:scale-[0.97] hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{t('Boarded', 'Sumakay')}</span>
            </button>
          )}

          {!isDemo && variant === 'supervisor' && onForceEndShift && (
            <button
              type="button"
              disabled={endingShift}
              onClick={() => setConfirmEndShift(true)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 text-xs font-extrabold text-red-700 transition active:scale-[0.97] hover:bg-red-100 disabled:opacity-60 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
            >
              <PowerOff className="h-4 w-4 shrink-0" />
              <span>{t('End Shift', 'Tapusin')}</span>
            </button>
          )}

          {(variant === 'supervisor' || isDemo) && (
            <button
              type="button"
              onClick={() => void handleShareTrip()}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-white px-2.5 text-xs font-extrabold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
            >
              {shareState !== 'idle' ? (
                <Check className="h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <Share2 className="h-4 w-4 shrink-0" />
              )}
              <span>{shareLabel}</span>
            </button>
          )}
        </div>
      )}

      {/* Collapsed-by-default Details Disclosure */}
      <div className="border-t border-[#0A2540]/10 pt-1 dark:border-[#1E3A5F]">
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="inline-flex min-h-10 w-full items-center justify-between rounded-xl px-2 text-xs font-bold text-slate-600 transition active:scale-[0.98] hover:bg-[#EBF2FF]/60 hover:text-[#0A2540] dark:text-blue-100/75 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
        >
          <span>{t('Details', 'Detalye')}</span>
          <span className="inline-flex items-center gap-2">
            <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
              {t('Peak', 'Max')} {vehicle.peakSpeedKph.toFixed(1)} km/h
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${
                detailsOpen ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {detailsOpen && (
          <div className="mt-2 space-y-2.5 rounded-2xl border border-[#0A2540]/10 bg-[#F4F7FC] p-3 shadow-sm dark:border-[#1E3A5F] dark:bg-[#081529]">
            <div>
              <p className="text-xs font-bold leading-snug text-[#0A2540] dark:text-slate-100">
                {locationLabel.primaryAddress}
              </p>
              {locationLabel.secondaryStop && (
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-blue-100/75">
                  {locationLabel.secondaryStop}
                </p>
              )}
            </div>

            {sparkline && (
              <div className="border-t border-[#0A2540]/10 pt-2 dark:border-[#1E3A5F]">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <span>{t('Speed Trend', 'Takbo')}</span>
                  <span className="tabular-nums">
                    {sparkline.sampleCount} pts · {sparkline.maxSpeedKph} km/h
                  </span>
                </div>
                <svg
                  viewBox="0 0 240 42"
                  className="h-10 w-full overflow-visible"
                  role="img"
                  aria-label={t('Speed sparkline', 'Graph ng bilis')}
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
                  <circle
                    cx={sparkline.lastX}
                    cy={sparkline.lastY}
                    r="3"
                    fill={sparkline.strokeColor}
                  />
                </svg>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 border-t border-[#0A2540]/10 pt-2 text-[11px] dark:border-[#1E3A5F]">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Compass className="h-3 w-3 shrink-0" />
                  {t('Heading', 'Direksyon')}
                </span>
                <p className="truncate font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
                  {vehicle.headingDeg !== null
                    ? `${vehicle.compassLabel ?? ''} ${Math.round(vehicle.headingDeg)}°`
                    : '—'}
                </p>
              </div>
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Crosshair className="h-3 w-3 shrink-0" />
                  {t('Accuracy', 'Tumpak')}
                </span>
                <p className="truncate font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
                  {vehicle.accuracy != null ? `±${Math.round(vehicle.accuracy)}m` : '—'}
                </p>
              </div>
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Clock className="h-3 w-3 shrink-0" />
                  {t('Updated', 'Update')}
                </span>
                <p className="truncate font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
                  {new Date(vehicle.recorded_at).toLocaleTimeString('en-PH', {
                    timeZone: 'Asia/Manila',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#0A2540]/10 pt-2 dark:border-[#1E3A5F]">
              <button
                type="button"
                onClick={() => void handleCopyCoords()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-mono text-[11px] font-semibold text-slate-600 transition active:scale-[0.97] hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-slate-300 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span className="tabular-nums">
                  {copied
                    ? t('Copied', 'Nakopya')
                    : `${vehicle.latitude.toFixed(5)}, ${vehicle.longitude.toFixed(5)}`}
                </span>
              </button>
              <a
                href={`https://www.google.com/maps?q=${vehicle.latitude},${vehicle.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:text-[#FACC15] dark:hover:bg-[#102647]"
              >
                <span>Maps</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                aria-pressed={showTrails}
                onClick={onToggleTrails}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition active:scale-[0.97] ${
                  showTrails
                    ? 'border-[#0A2540] bg-[#EBF2FF] text-[#0A2540] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'border-[#0A2540]/15 bg-white text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-200'
                }`}
              >
                <Route className="h-3.5 w-3.5 shrink-0" />
                <span>{showTrails ? t('Trail On', 'Bakas On') : t('Trail', 'Bakas')}</span>
              </button>

              {variant === 'commuter' && !isDemo && (
                <button
                  type="button"
                  onClick={() => void handleShareTrip()}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-white px-3 text-xs font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:bg-[#102647]"
                >
                  {shareState !== 'idle' ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : (
                    <Share2 className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{shareLabel}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
