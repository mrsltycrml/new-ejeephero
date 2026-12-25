import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Gauge,
  LocateFixed,
  Maximize2,
  Play,
  PowerOff,
  Radio,
  Route,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { parseUnitQueryParam } from '../core/arrivalAlerts';
import { buildDemoFleetVehicles, isDemoVehicleId } from '../core/demoFleet';
import { Life360DriverCard } from '../core/Life360DriverCard';
import { formatLiveAge } from '../core/liveTracking';
import { supabase } from '../core/supabase';
import { OPERATOR_SPEED_CAP_KPH, SPEED_WARN_KPH } from '../core/transitMath';
import { useI18n } from '../core/i18n';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';
import type {
  GeoPoint,
  IncidentRecord,
  RouteRecord,
  StaleActiveShift,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { shortRouteLabel } from '../core/routeVisuals';
import { extractRouteCoords } from '../commuter/commuterHelpers';
import { FleetMapCanvas } from './FleetMapCanvas';
import { ServiceNoticeBar } from './ServiceNoticeBar';
import { QA_BODY_NUMBER } from './supervisorConstants';
import { Badge, cx, errorText, Notice } from './ui';

type RosterFilter = 'all' | 'moving' | 'stopped' | 'overspeed';

const ROSTER_SPEED_BAR_MAX_KPH = 30;
const ROSTER_SPEED_CAP_NOTCH_PCT = (OPERATOR_SPEED_CAP_KPH / ROSTER_SPEED_BAR_MAX_KPH) * 100;

interface LiveFleetMapPageProps {
  isActive: boolean;
  routes: RouteRecord[];
  stops: StopRecord[];
  vehicles: TrackedVehicleTelemetry[];
  staleShifts?: StaleActiveShift[];
  incidents: IncidentRecord[];
  weather?: MakatiWeatherSnapshot | null;
  focusIncident?: { incident: IncidentRecord; seq: number } | null;
  onRefresh: () => void;
}

const ROSTER_AVATAR_CLASS = {
  stopped: 'bg-slate-600 text-white',
  cruising: 'bg-[#0A2540] text-white dark:bg-[#103466] dark:text-[#FACC15]',
  caution: 'bg-[#FACC15] text-[#0A2540]',
  overspeed: 'bg-red-600 text-white',
} as const;

const ROSTER_SPEED_CLASS = {
  stopped: 'bg-slate-800 text-slate-100 dark:bg-slate-700',
  cruising: 'bg-white text-[#0A2540] border border-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15] dark:border-[#FACC15]/60',
  caution: 'bg-[#FACC15] text-[#0A2540] border border-[#EAB308]',
  overspeed: 'bg-red-600 text-white shadow-sm shadow-red-600/35',
} as const;

const ROSTER_BAR_CLASS = {
  stopped: 'bg-slate-400 dark:bg-slate-500',
  cruising: 'bg-[#0A2540] dark:bg-[#FACC15]',
  caution: 'bg-[#EAB308] dark:bg-[#FACC15]',
  overspeed: 'bg-red-600',
} as const;

function rosterInitials(v: TrackedVehicleTelemetry): string {
  if (v.driver_name?.trim()) {
    const parts = v.driver_name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }
  const body = v.body_number?.trim() || 'EJ';
  if (/^TEST/i.test(body)) return 'QA';
  const digits = body.replace(/\D+/g, '');
  if (digits.length >= 1) return digits.slice(-2).padStart(2, '0');
  return body.slice(0, 2).toUpperCase();
}

export function LiveFleetMapPage({
  isActive,
  routes,
  stops,
  vehicles,
  staleShifts = [],
  incidents,
  weather,
  focusIncident,
  onRefresh,
}: LiveFleetMapPageProps) {
  const { lang, t } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [followId, setFollowId] = useState<string | null>(null);
  const [showTrails, setShowTrails] = useState(true);
  const [selectedRouteId, setSelectedRouteId] = useState<'all' | string>('all');
  const [demoMode, setDemoMode] = useState(false);
  const [demoVehicles, setDemoVehicles] = useState<TrackedVehicleTelemetry[]>([]);
  const [fitFleetSignal, setFitFleetSignal] = useState(0);
  const [focusTarget, setFocusTarget] = useState<{ latitude: number; longitude: number; seq: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('all');
  const [endingShift, setEndingShift] = useState(false);
  const [endingStaleId, setEndingStaleId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const pendingDeepLinkRef = useRef<string | null>(
    typeof window !== 'undefined' ? parseUnitQueryParam(window.location.search) : null,
  );

  // Reset route filter if the selected route was archived/removed.
  useEffect(() => {
    if (selectedRouteId !== 'all' && !routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId('all');
    }
  }, [routes, selectedRouteId]);

  const visibleRoutes = useMemo(
    () => (selectedRouteId === 'all' ? routes : routes.filter((r) => r.id === selectedRouteId)),
    [routes, selectedRouteId],
  );
  const visibleStops = useMemo(
    () => (selectedRouteId === 'all' ? stops : stops.filter((s) => s.route_id === selectedRouteId)),
    [stops, selectedRouteId],
  );
  const visibleLiveVehicles = useMemo(
    () => (selectedRouteId === 'all' ? vehicles : vehicles.filter((v) => v.route_id === selectedRouteId)),
    [vehicles, selectedRouteId],
  );
  const visibleStaleShifts = useMemo(
    () => (selectedRouteId === 'all' ? staleShifts : staleShifts.filter((s) => s.route_id === selectedRouteId)),
    [staleShifts, selectedRouteId],
  );

  // Convert active route coordinates to GeoPoint[] for local demo preview.
  const routeCoords = useMemo<GeoPoint[]>(
    () => extractRouteCoords(visibleRoutes[0], visibleStops),
    [visibleRoutes, visibleStops],
  );

  // Auto-clear demo preview as soon as real live telemetry arrives.
  useEffect(() => {
    if (vehicles.length > 0 && demoMode) {
      setDemoMode(false);
      setDemoVehicles([]);
      setSelectedId((curr) => (isDemoVehicleId(curr) ? null : curr));
      setFollowId((curr) => (isDemoVehicleId(curr) ? null : curr));
    }
  }, [vehicles.length, demoMode]);

  // Tick local demo fleet smoothly every 1200ms (never writes to Supabase).
  useEffect(() => {
    if (!demoMode || vehicles.length > 0) {
      setDemoVehicles([]);
      return;
    }
    const tick = () => {
      setDemoVehicles(buildDemoFleetVehicles(routeCoords, visibleStops, Date.now()));
    };
    tick();
    const timer = window.setInterval(tick, 1200);
    return () => window.clearInterval(timer);
  }, [demoMode, vehicles.length, routeCoords, visibleStops]);

  const isDemoActive = demoMode && vehicles.length === 0;
  const displayVehicles = isDemoActive ? demoVehicles : visibleLiveVehicles;

  const handleToggleDemo = () => {
    if (vehicles.length > 0) return;
    setDemoMode((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedId((curr) => (isDemoVehicleId(curr) ? null : curr));
        setFollowId((curr) => (isDemoVehicleId(curr) ? null : curr));
        setDemoVehicles([]);
      }
      return next;
    });
  };

  // Honor ?unit=BODY deep links once when matching live vehicle arrives (real vehicles only).
  useEffect(() => {
    const unit = pendingDeepLinkRef.current;
    if (!unit || vehicles.length === 0) return;
    const match = vehicles.find((v) => v.body_number.trim().toUpperCase() === unit);
    if (!match) return;
    pendingDeepLinkRef.current = null;
    setSelectedId(match.id);
    setFollowId(match.id);
  }, [vehicles]);

  // Jump-to-incident map focus triggered from SOS Inbox or Dispatch Alert toast (real vehicles only).
  useEffect(() => {
    if (!focusIncident) return;
    const inc = focusIncident.incident;
    setFollowId(null);
    if (Number.isFinite(inc.latitude) && Number.isFinite(inc.longitude)) {
      setFocusTarget({ latitude: inc.latitude, longitude: inc.longitude, seq: focusIncident.seq });
    }
    if (inc.vehicle_id || inc.vehicle_body_number) {
      const match = vehicles.find(
        (v) =>
          (inc.vehicle_id && v.id === inc.vehicle_id) ||
          (inc.vehicle_body_number &&
            v.body_number.trim().toUpperCase() === inc.vehicle_body_number.trim().toUpperCase()),
      );
      if (match) setSelectedId(match.id);
    }
  }, [focusIncident]);

  // Keyboard shortcuts while Live Fleet Map is active (f: fit, t: trails, Esc: clear)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFollowId(null);
        setFitFleetSignal((n) => n + 1);
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setShowTrails((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        setFollowId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive]);

  const selectedVehicle = useMemo(
    () => displayVehicles.find((v) => v.id === selectedId) ?? null,
    [displayVehicles, selectedId],
  );

  const openIncidentCount = useMemo(
    () => incidents.filter((i) => i.status !== 'resolved').length,
    [incidents],
  );

  const fleetSummary = useMemo(() => {
    const moving = displayVehicles.filter((v) => v.speedState !== 'stopped').length;
    const stopped = displayVehicles.filter((v) => v.speedState === 'stopped').length;
    const overspeed = displayVehicles.filter((v) => v.speedState === 'overspeed').length;
    const avgSpeed = displayVehicles.length
      ? displayVehicles.reduce((acc, v) => acc + Math.max(0, v.speed || 0), 0) / displayVehicles.length
      : 0;
    const onboard = displayVehicles.reduce((acc, v) => acc + Math.max(0, v.passenger_count || 0), 0);
    const totalCap = displayVehicles.reduce((acc, v) => acc + Math.max(1, v.max_capacity || 22), 0);
    const loadPct = totalCap > 0 ? Math.round((onboard / totalCap) * 100) : 0;
    return { moving, stopped, overspeed, avgSpeed, onboard, totalCap, loadPct };
  }, [displayVehicles]);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return displayVehicles.filter((v) => {
      if (filter === 'moving' && v.speedState === 'stopped') return false;
      if (filter === 'stopped' && v.speedState !== 'stopped') return false;
      if (filter === 'overspeed' && v.speedState !== 'overspeed') return false;
      if (!q) return true;
      return (
        v.body_number.toLowerCase().includes(q) ||
        (v.plate_number || '').toLowerCase().includes(q) ||
        (v.driver_name || '').toLowerCase().includes(q) ||
        v.corridorPlaceLabel.toLowerCase().includes(q)
      );
    });
  }, [displayVehicles, searchQuery, filter]);

  const handleForceEndShift = async (vehicle: TrackedVehicleTelemetry) => {
    if (isDemoVehicleId(vehicle.id)) return;
    setEndingShift(true);
    setActionMsg(null);
    try {
      const { error } = await supabase.rpc('admin_force_end_shift', {
        target_vehicle_id: vehicle.id,
      });
      if (error) throw error;
      setSelectedId(null);
      setFollowId(null);
      setActionMsg(
        t(`Ended shift for ${vehicle.body_number}.`, `Tinapos ang shift ng ${vehicle.body_number}.`),
      );
      onRefresh();
    } catch (err) {
      setActionMsg(errorText(err, t('Unable to end shift.', 'Hindi matapos ang shift.')));
    } finally {
      setEndingShift(false);
    }
  };

  const handleForceEndStaleShift = async (shift: StaleActiveShift) => {
    setEndingStaleId(shift.id);
    setActionMsg(null);
    try {
      const { error } = await supabase.rpc('admin_force_end_shift', {
        target_vehicle_id: shift.id,
      });
      if (error) throw error;
      setSelectedId((curr) => (curr === shift.id ? null : curr));
      setFollowId((curr) => (curr === shift.id ? null : curr));
      setActionMsg(
        t(`Ended shift for ${shift.body_number}.`, `Tinapos ang shift ng ${shift.body_number}.`),
      );
      onRefresh();
    } catch (err) {
      setActionMsg(errorText(err, t('Unable to end shift.', 'Hindi matapos ang shift.')));
    } finally {
      setEndingStaleId(null);
    }
  };

  const filterChips: Array<{ id: RosterFilter; label: string }> = [
    { id: 'all', label: t('All', 'Lahat') },
    { id: 'moving', label: t('Moving', 'Andar') },
    { id: 'stopped', label: t('Stopped', 'Tigil') },
    { id: 'overspeed', label: t('Fast', 'Mabilis') },
  ];

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-[#F4F7FC] dark:bg-[#061121]">
      <ServiceNoticeBar routes={routes} />
      {actionMsg && <Notice tone="neutral">{actionMsg}</Notice>}

      {/* Compact Live Fleet Telemetry Summary Strip */}
      <div className="apple-glass no-scrollbar flex items-center gap-2 overflow-x-auto whitespace-nowrap rounded-2xl border border-[#0A2540]/12 bg-white/88 px-3 py-2 text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/88 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        {isDemoActive && (
          <Badge tone="navy" className="shrink-0 uppercase tracking-wide">
            <Sparkles className="h-3 w-3" />
            DEMO
          </Badge>
        )}
        <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[#0A2540] dark:text-[#FACC15]">
          <span className="h-2 w-2 rounded-full bg-[#0A2540] dark:bg-[#FACC15]" />
          <span className="tabular-nums">{fleetSummary.moving}</span> {t('moving', 'andar')}
        </span>
        <span className="text-slate-300 dark:text-[#1E3A5F]">·</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-600 dark:text-blue-100/80">
          <span className="h-2 w-2 rounded-full bg-slate-400" />
          <span className="tabular-nums">{fleetSummary.stopped}</span> {t('stopped', 'tigil')}
        </span>
        {fleetSummary.overspeed > 0 && (
          <>
            <span className="text-slate-300 dark:text-[#1E3A5F]">·</span>
            <span className="inline-flex shrink-0 items-center gap-1.5 font-bold text-red-700 dark:text-red-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
              <span className="tabular-nums">{fleetSummary.overspeed}</span> {t('fast', 'mabilis')}
            </span>
          </>
        )}
        <span className="hidden text-slate-300 sm:inline dark:text-[#1E3A5F]">|</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-600 dark:text-blue-100/80">
          <Gauge className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" />
          <strong className="tabular-nums text-[#0A2540] dark:text-slate-100">{fleetSummary.avgSpeed.toFixed(1)}</strong> km/h
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-600 dark:text-blue-100/80">
          <Users className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" />
          <strong className="tabular-nums text-[#0A2540] dark:text-slate-100">{fleetSummary.onboard}/{fleetSummary.totalCap}</strong>
          <span className="tabular-nums text-slate-400">({fleetSummary.loadPct}%)</span>
        </span>
        {weather && (
          <span className="ml-auto hidden shrink-0 rounded-full bg-[#F4F7FC] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#0A2540] md:inline-flex dark:bg-[#081529] dark:text-blue-100">
            {Math.round(weather.tempC)}°C · {weather.conditionLabel}
          </span>
        )}
      </div>

      {routes.length > 1 && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            aria-pressed={selectedRouteId === 'all'}
            onClick={() => setSelectedRouteId('all')}
            className={cx(
              'apple-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold',
              selectedRouteId === 'all'
                ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                : 'apple-glass border-[#0A2540]/12 text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:text-slate-100',
            )}
          >
            {t('All Routes', 'Lahat')}
          </button>
          {routes.map((r) => {
            const active = selectedRouteId === r.id;
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedRouteId(r.id)}
                className={cx(
                  'apple-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold',
                  active
                    ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'apple-glass border-[#0A2540]/12 text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:text-slate-100',
                )}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/80"
                  style={{ backgroundColor: r.color_code || '#0A2540' }}
                  aria-hidden="true"
                />
                <span>{shortRouteLabel(r.name)}</span>
              </button>
            );
          })}
        </div>
      )}

      {visibleStaleShifts.length > 0 && (
        <div
          role="region"
          aria-label={t('Idle shifts', 'Mga idle shift')}
          className="apple-glass flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-50/90 px-3 py-2 text-xs text-[#0A2540] shadow-sm backdrop-blur-xl dark:border-[#FACC15]/40 dark:bg-[#0C1D36]/92 dark:text-slate-100"
        >
          <span className="inline-flex shrink-0 items-center gap-1.5 font-bold text-amber-900 dark:text-[#FACC15]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {visibleStaleShifts.length} {t('idle shift', 'idle shift')}
              {visibleStaleShifts.length === 1 ? '' : 's'}
            </span>
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {visibleStaleShifts.map((shift) => {
              const isEnding = endingStaleId === shift.id;
              return (
                <span
                  key={shift.id}
                  className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-white py-1 pr-1 pl-2.5 text-xs shadow-2xs dark:border-[#1E3A5F] dark:bg-[#081529]"
                >
                  <span className="truncate font-bold text-[#0A2540] dark:text-slate-100">
                    {shift.body_number}
                  </span>
                  {shift.driver_name && (
                    <span className="hidden max-w-[140px] truncate text-[11px] font-medium text-slate-500 sm:inline dark:text-blue-200/75">
                      {shift.driver_name}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={isEnding}
                    aria-label={t(`End shift for ${shift.body_number}`, `Tapusin ang shift ng ${shift.body_number}`)}
                    onClick={() => void handleForceEndStaleShift(shift)}
                    className="apple-press inline-flex min-h-10 shrink-0 touch-manipulation items-center gap-1 rounded-lg bg-[#0A2540] px-2.5 text-[11px] font-bold text-white transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
                  >
                    <PowerOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{isEnding ? t('Ending…', 'Ending…') : t('End Shift', 'End Shift')}</span>
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_372px]">
        <div className="relative flex flex-col gap-3 md:block">
          <div className="relative h-[52dvh] min-h-[340px] rounded-2xl border border-[#0A2540]/12 bg-white shadow-sm sm:h-[520px] xl:h-[calc(100vh-286px)] xl:min-h-[520px] dark:border-[#1E3A5F] dark:bg-[#0C1D36]">
            <FleetMapCanvas
              isActive={isActive}
              routes={visibleRoutes}
              stops={visibleStops}
              vehicles={displayVehicles}
              incidents={incidents}
              selectedVehicleId={selectedId}
              followVehicleId={followId}
              onStopFollow={() => setFollowId(null)}
              showTrails={showTrails}
              fitFleetSignal={fitFleetSignal}
              focusTarget={focusTarget}
              onSelectVehicle={(v) => setSelectedId(v.id)}
            />

            {/* Top-left compact color dots + Fit / Trails / Demo toolbar */}
            <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-wrap items-center gap-1.5 sm:gap-2">
              <div
                aria-label={t('Speed legend', 'Kulay ng bilis')}
                className="apple-glass pointer-events-auto flex items-center gap-2 rounded-xl border border-[#0A2540]/12 bg-white/88 px-2.5 py-1.5 text-[10px] font-bold tabular-nums shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] backdrop-blur-xl sm:text-[11px] dark:border-[#1E3A5F] dark:bg-[#0C1D36]/88 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
              >
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-blue-100/80" title={t('Stopped', 'Tigil')}>
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                  0
                </span>
                <span className="inline-flex items-center gap-1 text-[#0A2540] dark:text-blue-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#0A2540] dark:bg-[#3B82F6]" />
                  &lt;{SPEED_WARN_KPH}
                </span>
                <span className="inline-flex items-center gap-1 text-[#854D0E] dark:text-[#FACC15]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FACC15]" />
                  {SPEED_WARN_KPH}–{OPERATOR_SPEED_CAP_KPH}
                </span>
                <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
                  &gt;{OPERATOR_SPEED_CAP_KPH}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setFollowId(null);
                  setFitFleetSignal((n) => n + 1);
                }}
                className="apple-glass apple-press pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-[#0A2540]/12 bg-white/88 px-3 text-[11px] font-semibold text-[#0A2540] shadow-sm backdrop-blur-xl transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36]/88 dark:text-slate-100 dark:hover:bg-[#102647]"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" />
                <span>{t('Fit', 'Lahat')}</span>
              </button>

              <button
                type="button"
                aria-pressed={showTrails}
                onClick={() => setShowTrails((prev) => !prev)}
                className={cx(
                  'apple-press pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold shadow-sm backdrop-blur-xl transition-transform duration-100 active:scale-[0.97]',
                  showTrails
                    ? 'border-[#0A2540] bg-[#0A2540] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'apple-glass border-[#0A2540]/12 bg-white/88 text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#0C1D36]/88 dark:text-blue-100',
                )}
              >
                <Route className="h-3.5 w-3.5" />
                <span>{t('Trails', 'Bakas')}</span>
              </button>

              {vehicles.length === 0 && (
                <button
                  type="button"
                  aria-pressed={isDemoActive}
                  onClick={handleToggleDemo}
                  className={cx(
                    'apple-press pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 text-[11px] font-bold shadow-sm backdrop-blur-xl transition-transform duration-100 active:scale-[0.97]',
                    isDemoActive
                      ? 'border-[#0A2540] bg-[#0A2540] text-[#FACC15] hover:bg-[#103466] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]'
                      : 'apple-glass border-[#0A2540]/20 bg-white/88 text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#FACC15]/50 dark:bg-[#0C1D36]/88 dark:text-[#FACC15]',
                  )}
                >
                  {isDemoActive ? <X className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isDemoActive ? t('Exit Demo', 'Exit Demo') : t('Demo', 'Demo')}</span>
                </button>
              )}

              {openIncidentCount > 0 && (
                <span className="pointer-events-auto inline-flex min-h-10 items-center gap-1 rounded-xl border border-red-300 bg-red-50/95 px-2.5 text-[11px] font-bold tabular-nums text-red-700 shadow-sm backdrop-blur-xl dark:border-red-800 dark:bg-red-950/90 dark:text-red-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {openIncidentCount} SOS
                </span>
              )}
            </div>
          </div>

          {/* Life360 Driver Inspector Card: stacked below map on phones, floating bottom-left on md+ */}
          {selectedVehicle && (
            <div className="apple-glass-thick rounded-2xl border border-[#0A2540]/12 bg-white/95 p-4 shadow-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-xl md:absolute md:bottom-3 md:left-3 md:right-3 md:z-20 md:max-h-[65%] md:max-w-md md:overflow-y-auto md:shadow-2xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <Life360DriverCard
                vehicle={selectedVehicle}
                stops={stops}
                variant="supervisor"
                isFollowing={followId === selectedVehicle.id}
                onToggleFollow={() =>
                  setFollowId((curr) => (curr === selectedVehicle.id ? null : selectedVehicle.id))
                }
                showTrails={showTrails}
                onToggleTrails={() => setShowTrails((prev) => !prev)}
                onClose={() => {
                  setSelectedId(null);
                  setFollowId(null);
                }}
                onForceEndShift={
                  isDemoVehicleId(selectedVehicle.id)
                    ? undefined
                    : () => void handleForceEndShift(selectedVehicle)
                }
                endingShift={endingShift}
              />
            </div>
          )}
        </div>

        {/* Right-hand Life360 Circle Cards Active Drivers Roster */}
        <aside className="flex max-h-[580px] flex-col rounded-2xl border border-[#0A2540]/12 bg-white/95 shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] xl:max-h-[calc(100vh-270px)] xl:min-h-[540px]">
          <div className="space-y-2.5 border-b border-[#0A2540]/10 p-3 dark:border-[#1E3A5F]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#0A2540] dark:text-slate-100">
                <Radio className={cx('h-4 w-4', isDemoActive ? 'text-[#0A2540] dark:text-[#FACC15]' : 'text-emerald-500')} />
                <span>{t('Active Drivers', 'Mga Drayber')}</span>
              </h2>
              <Badge tone={isDemoActive ? 'navy' : vehicles.length > 0 ? 'green' : 'neutral'} className="tabular-nums">
                {isDemoActive ? `${displayVehicles.length} demo` : `${vehicles.length} live`}
              </Badge>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search driver, unit…', 'Hanapin drayber, yunit…')}
                className="min-h-10 w-full rounded-xl border border-[#0A2540]/15 bg-[#F4F7FC] pr-3 pl-9 text-xs text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:bg-white focus:outline-none dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15]"
              />
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    className={cx(
                      'apple-press min-h-9 shrink-0 touch-manipulation whitespace-nowrap rounded-full px-3 text-[11px] font-semibold transition-transform duration-100 active:scale-[0.97]',
                      active
                        ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                        : 'bg-[#F4F7FC] text-[#0A2540]/80 hover:bg-[#EBF2FF] dark:bg-[#081529] dark:text-blue-200/80 dark:hover:bg-[#102647]',
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {filteredRoster.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EBF2FF] text-[#0A2540] dark:bg-[#FACC15]/15 dark:text-[#FACC15]">
                  <Radio className="h-5 w-5" />
                </span>
                <p className="text-sm font-semibold text-slate-600 dark:text-blue-100/80">
                  {displayVehicles.length === 0
                    ? t('No live units', 'Walang live na yunit')
                    : t('No matches', 'Walang tugma')}
                </p>
                {vehicles.length === 0 && !isDemoActive && (
                  <button
                    type="button"
                    onClick={handleToggleDemo}
                    className="apple-press inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl bg-[#0A2540] px-4 text-xs font-bold text-white shadow-md shadow-[#0A2540]/25 transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{t('Demo', 'Demo')}</span>
                  </button>
                )}
              </div>
            ) : (
              filteredRoster.map((v) => {
                const active = v.id === selectedId;
                const isFollowing = v.id === followId;
                const isDemo = isDemoVehicleId(v.id);
                const isQa = !isDemo && v.body_number?.toUpperCase() === QA_BODY_NUMBER;
                const speedVal = v.speedState === 'stopped' ? 0 : Math.max(0, v.speed || 0);
                const speedLabel = v.speedState === 'stopped' ? '0 km/h' : `${Math.round(speedVal)} km/h`;
                const speedBarPct = Math.min(100, Math.round((speedVal / ROSTER_SPEED_BAR_MAX_KPH) * 100));

                return (
                  <div
                    key={v.id}
                    className={cx(
                      'flex items-stretch gap-2 rounded-2xl border p-2.5 transition-all',
                      active
                        ? 'border-[#0A2540]/60 bg-[#EBF2FF]/90 shadow-sm dark:border-[#FACC15]/60 dark:bg-[#102647]'
                        : 'border-[#0A2540]/10 bg-[#F4F7FC]/70 hover:border-[#0A2540]/25 hover:bg-[#EBF2FF]/50 dark:border-[#1E3A5F] dark:bg-[#081529]/70 dark:hover:border-[#FACC15]/35',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(v.id)}
                      className="flex min-w-0 flex-1 touch-manipulation items-center gap-2.5 text-left transition-transform duration-100 active:scale-[0.99]"
                    >
                      {/* Circular speed-colored initials avatar matching the Life360 map pin */}
                      <span className="relative shrink-0">
                        {v.speedState === 'overspeed' && (
                          <span aria-hidden="true" className="absolute -inset-1 animate-ping rounded-full bg-red-500/40" />
                        )}
                        <span
                          className={cx(
                            'relative flex h-11 w-11 items-center justify-center rounded-full border-2 border-white text-xs font-black tracking-tight shadow-md dark:border-[#0C1D36]',
                            ROSTER_AVATAR_CLASS[v.speedState],
                          )}
                        >
                          {rosterInitials(v)}
                        </span>
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-[#0A2540] dark:text-slate-50">
                            {v.driver_name || v.body_number}
                          </p>
                          {isDemo && <Badge tone="navy" className="px-1.5 py-0 text-[9px] font-extrabold uppercase">DEMO</Badge>}
                          {isQa && <Badge tone="yellow" className="px-1.5 py-0 text-[9px] font-extrabold">LAB</Badge>}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-blue-200/75">
                          {v.corridorPlaceLabel}
                        </p>
                        {/* Mini live speed bar (0..30 km/h with 20 km/h cap notch) */}
                        <div
                          className="relative mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-[#061121]"
                          role="progressbar"
                          aria-label={t('Vehicle speed', 'Bilis ng sasakyan')}
                          aria-valuemin={0}
                          aria-valuemax={ROSTER_SPEED_BAR_MAX_KPH}
                          aria-valuenow={Math.round(speedVal)}
                        >
                          <div
                            className={cx('h-full rounded-full transition-all duration-300', ROSTER_BAR_CLASS[v.speedState])}
                            style={{ width: `${speedBarPct}%` }}
                          />
                          <span
                            aria-hidden="true"
                            title={`${OPERATOR_SPEED_CAP_KPH} km/h cap`}
                            className="absolute inset-y-0 w-0.5 bg-[#0A2540]/75 dark:bg-white/85"
                            style={{ left: `${ROSTER_SPEED_CAP_NOTCH_PCT}%` }}
                          />
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 flex-col items-end justify-between gap-1">
                      <span
                        className={cx(
                          'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums',
                          ROSTER_SPEED_CLASS[v.speedState],
                        )}
                      >
                        {speedLabel}
                      </span>
                      <span className="text-[10px] font-semibold tabular-nums text-slate-500 dark:text-blue-200/70">
                        {v.passenger_count}/{v.max_capacity} · {formatLiveAge(v.recorded_at, Date.now(), lang)}
                      </span>
                      <button
                        type="button"
                        aria-pressed={isFollowing}
                        onClick={() => {
                          setSelectedId(v.id);
                          setFollowId((curr) => (curr === v.id ? null : v.id));
                        }}
                        className={cx(
                          'apple-press inline-flex min-h-7 touch-manipulation items-center gap-1 rounded-full px-2.5 text-[10px] font-bold transition-transform duration-100 active:scale-[0.97]',
                          isFollowing
                            ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                            : 'border border-[#0A2540]/20 bg-white text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#FACC15]/40 dark:bg-[#081529] dark:text-[#FACC15] dark:hover:bg-[#102647]',
                        )}
                      >
                        <LocateFixed className="h-3 w-3 shrink-0" />
                        <span>{isFollowing ? t('Following', 'Sinusundan') : t('Follow', 'Follow')}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
