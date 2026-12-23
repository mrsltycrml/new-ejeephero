import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Gauge,
  LocateFixed,
  Maximize2,
  Play,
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
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { FleetMapCanvas } from './FleetMapCanvas';
import { ServiceNoticeBar } from './ServiceNoticeBar';
import { normalizeRouteCoordinates, QA_BODY_NUMBER } from './supervisorConstants';
import { Badge, cx, errorText, Notice } from './ui';

type RosterFilter = 'all' | 'moving' | 'stopped' | 'overspeed';

const ROSTER_SPEED_BAR_MAX_KPH = 30;
const ROSTER_SPEED_CAP_NOTCH_PCT = (OPERATOR_SPEED_CAP_KPH / ROSTER_SPEED_BAR_MAX_KPH) * 100;

interface LiveFleetMapPageProps {
  isActive: boolean;
  routes: RouteRecord[];
  stops: StopRecord[];
  vehicles: TrackedVehicleTelemetry[];
  incidents: IncidentRecord[];
  weather?: MakatiWeatherSnapshot | null;
  focusIncident?: { incident: IncidentRecord; seq: number } | null;
  onRefresh: () => void;
}

const ROSTER_AVATAR_CLASS = {
  stopped: 'bg-slate-600 text-white',
  cruising: 'bg-violet-600 text-white',
  caution: 'bg-amber-500 text-white',
  overspeed: 'bg-red-600 text-white',
} as const;

const ROSTER_SPEED_CLASS = {
  stopped: 'bg-slate-800 text-slate-100 dark:bg-slate-700',
  cruising: 'bg-white text-violet-700 border border-violet-600 dark:bg-violet-950/90 dark:text-violet-200 dark:border-violet-500',
  caution: 'bg-amber-400 text-slate-950 border border-amber-500/40',
  overspeed: 'bg-red-600 text-white shadow-sm shadow-red-600/35',
} as const;

const ROSTER_BAR_CLASS = {
  stopped: 'bg-slate-400 dark:bg-slate-500',
  cruising: 'bg-violet-600 dark:bg-violet-500',
  caution: 'bg-amber-500',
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
  incidents,
  weather,
  focusIncident,
  onRefresh,
}: LiveFleetMapPageProps) {
  const { lang, t } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [followId, setFollowId] = useState<string | null>(null);
  const [showTrails, setShowTrails] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [demoVehicles, setDemoVehicles] = useState<TrackedVehicleTelemetry[]>([]);
  const [fitFleetSignal, setFitFleetSignal] = useState(0);
  const [focusTarget, setFocusTarget] = useState<{ latitude: number; longitude: number; seq: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('all');
  const [endingShift, setEndingShift] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const pendingDeepLinkRef = useRef<string | null>(
    typeof window !== 'undefined' ? parseUnitQueryParam(window.location.search) : null,
  );

  // Convert GeoJSON [lng, lat] Route 1 coordinates to GeoPoint[] for local demo preview.
  const routeCoords = useMemo<GeoPoint[]>(
    () =>
      normalizeRouteCoordinates((routes[0] as { coordinates?: unknown } | undefined)?.coordinates).map(
        ([longitude, latitude]) => ({ latitude, longitude }),
      ),
    [routes],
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
      setDemoVehicles(buildDemoFleetVehicles(routeCoords, stops, Date.now()));
    };
    tick();
    const timer = window.setInterval(tick, 1200);
    return () => window.clearInterval(timer);
  }, [demoMode, vehicles.length, routeCoords, stops]);

  const isDemoActive = demoMode && vehicles.length === 0;
  const displayVehicles = isDemoActive ? demoVehicles : vehicles;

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

  const filterChips: Array<{ id: RosterFilter; label: string }> = [
    { id: 'all', label: t('All', 'Lahat') },
    { id: 'moving', label: t('Moving', 'Andar') },
    { id: 'stopped', label: t('Stopped', 'Tigil') },
    { id: 'overspeed', label: t('Fast', 'Mabilis') },
  ];

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-[#F7F5FC] dark:bg-[#0B0914]">
      <ServiceNoticeBar routes={routes} />
      {actionMsg && <Notice tone="neutral">{actionMsg}</Notice>}

      {/* Compact Live Fleet Telemetry Summary Strip */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto whitespace-nowrap rounded-2xl border border-violet-200/70 bg-white/95 px-3 py-2 text-xs shadow-xs backdrop-blur dark:border-violet-500/20 dark:bg-[#110E1E]/95">
        {isDemoActive && (
          <Badge tone="violet" className="shrink-0 uppercase tracking-wide">
            <Sparkles className="h-3 w-3" />
            DEMO
          </Badge>
        )}
        <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
          <span className="h-2 w-2 rounded-full bg-violet-600 dark:bg-violet-400" />
          <span className="tabular-nums">{fleetSummary.moving}</span> {t('moving', 'andar')}
        </span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
          <span className="h-2 w-2 rounded-full bg-slate-400" />
          <span className="tabular-nums">{fleetSummary.stopped}</span> {t('stopped', 'tigil')}
        </span>
        {fleetSummary.overspeed > 0 && (
          <>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="inline-flex shrink-0 items-center gap-1.5 font-bold text-red-700 dark:text-red-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
              <span className="tabular-nums">{fleetSummary.overspeed}</span> {t('fast', 'mabilis')}
            </span>
          </>
        )}
        <span className="hidden text-slate-300 sm:inline dark:text-slate-700">|</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
          <Gauge className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
          <strong className="tabular-nums text-slate-900 dark:text-slate-100">{fleetSummary.avgSpeed.toFixed(1)}</strong> km/h
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
          <Users className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <strong className="tabular-nums text-slate-900 dark:text-slate-100">{fleetSummary.onboard}/{fleetSummary.totalCap}</strong>
          <span className="tabular-nums text-slate-400">({fleetSummary.loadPct}%)</span>
        </span>
        {weather && (
          <span className="ml-auto hidden shrink-0 rounded-full bg-[#F7F5FC] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 md:inline-flex dark:bg-[#0B0914] dark:text-slate-200">
            {Math.round(weather.tempC)}°C · {weather.conditionLabel}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_372px]">
        <div className="relative flex flex-col gap-3 md:block">
          <div className="relative h-[52dvh] min-h-[340px] rounded-2xl border border-violet-200/70 bg-white shadow-sm sm:h-[520px] xl:h-[calc(100vh-286px)] xl:min-h-[520px] dark:border-violet-500/20 dark:bg-[#110E1E]">
            <FleetMapCanvas
              isActive={isActive}
              routes={routes}
              stops={stops}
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
                className="pointer-events-auto flex items-center gap-2 rounded-xl border border-violet-200/70 bg-white/92 px-2.5 py-1.5 text-[10px] font-bold tabular-nums shadow-sm backdrop-blur-xl sm:text-[11px] dark:border-violet-500/25 dark:bg-[#110E1E]/92"
              >
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300" title={t('Stopped', 'Tigil')}>
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                  0
                </span>
                <span className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-violet-600" />
                  &lt;{SPEED_WARN_KPH}
                </span>
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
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
                className="pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-violet-200/70 bg-white/92 px-3 text-[11px] font-semibold text-slate-800 shadow-sm backdrop-blur-xl transition-all hover:bg-violet-50 active:scale-[0.97] dark:border-violet-500/25 dark:bg-[#110E1E]/92 dark:text-slate-100"
              >
                <Maximize2 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                <span>{t('Fit', 'Lahat')}</span>
              </button>

              <button
                type="button"
                aria-pressed={showTrails}
                onClick={() => setShowTrails((prev) => !prev)}
                className={cx(
                  'pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold shadow-sm backdrop-blur-xl transition-all active:scale-[0.97]',
                  showTrails
                    ? 'border-violet-300 bg-violet-50/95 text-violet-800 dark:border-violet-600 dark:bg-violet-950/90 dark:text-violet-200'
                    : 'border-violet-200/70 bg-white/92 text-slate-700 dark:border-violet-500/25 dark:bg-[#110E1E]/92 dark:text-slate-300',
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
                    'pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 text-[11px] font-bold shadow-sm backdrop-blur-xl transition-all active:scale-[0.97]',
                    isDemoActive
                      ? 'border-violet-600 bg-violet-600 text-white shadow-violet-600/35 hover:bg-violet-700'
                      : 'border-violet-300/90 bg-white/92 text-violet-700 hover:bg-violet-50 dark:border-violet-500/40 dark:bg-[#110E1E]/92 dark:text-violet-300',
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
            <div className="rounded-2xl border border-violet-200/80 bg-white/95 p-4 shadow-xl backdrop-blur-xl md:absolute md:bottom-3 md:left-3 md:right-3 md:z-20 md:max-h-[65%] md:max-w-md md:overflow-y-auto md:shadow-2xl dark:border-violet-500/25 dark:bg-[#110E1E]/95">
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
        <aside className="flex max-h-[580px] flex-col rounded-2xl border border-violet-200/70 bg-white shadow-sm dark:border-violet-500/20 dark:bg-[#110E1E] xl:max-h-[calc(100vh-270px)] xl:min-h-[540px]">
          <div className="space-y-2.5 border-b border-violet-100/80 p-3 dark:border-violet-500/15">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Radio className={cx('h-4 w-4', isDemoActive ? 'text-violet-600 dark:text-violet-400' : 'text-emerald-500')} />
                <span>{t('Active Drivers', 'Mga Drayber')}</span>
              </h2>
              <Badge tone={isDemoActive ? 'violet' : vehicles.length > 0 ? 'green' : 'neutral'} className="tabular-nums">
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
                className="min-h-10 w-full rounded-xl border border-violet-200/70 bg-[#F7F5FC] pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:bg-white focus:outline-none dark:border-violet-500/20 dark:bg-[#0B0914] dark:text-slate-100"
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
                      'min-h-9 shrink-0 touch-manipulation whitespace-nowrap rounded-full px-3 text-[11px] font-semibold transition-all active:scale-[0.97]',
                      active
                        ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/25'
                        : 'bg-[#F7F5FC] text-slate-600 hover:bg-violet-100/70 dark:bg-[#0B0914] dark:text-slate-300 dark:hover:bg-violet-500/15',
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
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
                  <Radio className="h-5 w-5" />
                </span>
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {displayVehicles.length === 0
                    ? t('No live units', 'Walang live na yunit')
                    : t('No matches', 'Walang tugma')}
                </p>
                {vehicles.length === 0 && !isDemoActive && (
                  <button
                    type="button"
                    onClick={handleToggleDemo}
                    className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-xs font-bold text-white shadow-md shadow-violet-600/30 transition-all hover:bg-violet-700 active:scale-[0.97]"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{t('Preview Demo', 'Preview Demo')}</span>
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
                        ? 'border-violet-400/90 bg-violet-50/80 shadow-sm dark:border-violet-500/50 dark:bg-violet-500/12'
                        : 'border-violet-100/90 bg-[#F7F5FC]/60 hover:border-violet-200 hover:bg-violet-50/40 dark:border-violet-500/15 dark:bg-[#0B0914]/55 dark:hover:border-violet-500/30',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(v.id)}
                      className="flex min-w-0 flex-1 touch-manipulation items-center gap-2.5 text-left transition-transform active:scale-[0.99]"
                    >
                      {/* Circular speed-colored initials avatar matching the Life360 map pin */}
                      <span className="relative shrink-0">
                        {v.speedState === 'overspeed' && (
                          <span aria-hidden="true" className="absolute -inset-1 animate-ping rounded-full bg-red-500/40" />
                        )}
                        <span
                          className={cx(
                            'relative flex h-11 w-11 items-center justify-center rounded-full border-2 border-white text-xs font-black tracking-tight shadow-md dark:border-[#110E1E]',
                            ROSTER_AVATAR_CLASS[v.speedState],
                          )}
                        >
                          {rosterInitials(v)}
                        </span>
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                            {v.driver_name || v.body_number}
                          </p>
                          {isDemo && <Badge tone="violet" className="px-1.5 py-0 text-[9px] font-extrabold uppercase">DEMO</Badge>}
                          {isQa && <Badge tone="violet" className="px-1.5 py-0 text-[9px] font-extrabold">LAB</Badge>}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {v.corridorPlaceLabel}
                        </p>
                        {/* Mini live speed bar (0..30 km/h with 20 km/h cap notch) */}
                        <div
                          className="relative mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-800"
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
                            className="absolute inset-y-0 w-0.5 bg-slate-900/75 dark:bg-white/85"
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
                      <span className="text-[10px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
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
                          'inline-flex min-h-7 touch-manipulation items-center gap-1 rounded-full px-2.5 text-[10px] font-bold transition-all active:scale-[0.96]',
                          isFollowing
                            ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/25'
                            : 'border border-violet-200 bg-white text-violet-700 hover:bg-violet-50 dark:border-violet-500/30 dark:bg-violet-950/50 dark:text-violet-300',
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
