import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Gauge,
  Maximize2,
  Radio,
  Route,
  Search,
  Users,
} from 'lucide-react';
import { parseUnitQueryParam } from '../core/arrivalAlerts';
import { Life360DriverCard } from '../core/Life360DriverCard';
import { formatLiveAge } from '../core/liveTracking';
import { supabase } from '../core/supabase';
import { OPERATOR_SPEED_CAP_KPH, SPEED_WARN_KPH } from '../core/transitMath';
import { useI18n } from '../core/i18n';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';
import type {
  IncidentRecord,
  RouteRecord,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { FleetMapCanvas } from './FleetMapCanvas';
import { ServiceNoticeBar } from './ServiceNoticeBar';
import { QA_BODY_NUMBER } from './supervisorConstants';
import { Badge, cx, errorText, Notice } from './ui';

type RosterFilter = 'all' | 'moving' | 'stopped' | 'overspeed';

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
  cruising: 'bg-emerald-600 text-white',
  caution: 'bg-amber-600 text-white',
  overspeed: 'bg-red-600 text-white',
} as const;

const ROSTER_SPEED_CLASS = {
  stopped: 'bg-slate-800 text-slate-100 dark:bg-slate-700',
  cruising: 'bg-white text-slate-900 border border-emerald-500 dark:bg-emerald-950/90 dark:text-emerald-200 dark:border-emerald-500',
  caution: 'bg-amber-400 text-slate-950 border border-amber-500/40',
  overspeed: 'bg-red-600 text-white shadow-sm shadow-red-600/35',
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
  const [fitFleetSignal, setFitFleetSignal] = useState(0);
  const [focusTarget, setFocusTarget] = useState<{ latitude: number; longitude: number; seq: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('all');
  const [endingShift, setEndingShift] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const pendingDeepLinkRef = useRef<string | null>(
    typeof window !== 'undefined' ? parseUnitQueryParam(window.location.search) : null,
  );

  // Honor ?unit=BODY deep links once when matching live vehicle arrives
  useEffect(() => {
    const unit = pendingDeepLinkRef.current;
    if (!unit || vehicles.length === 0) return;
    const match = vehicles.find((v) => v.body_number.trim().toUpperCase() === unit);
    if (!match) return;
    pendingDeepLinkRef.current = null;
    setSelectedId(match.id);
    setFollowId(match.id);
  }, [vehicles]);

  // Jump-to-incident map focus triggered from SOS Inbox or Dispatch Alert toast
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
    () => vehicles.find((v) => v.id === selectedId) ?? null,
    [vehicles, selectedId],
  );

  const openIncidentCount = useMemo(
    () => incidents.filter((i) => i.status !== 'resolved').length,
    [incidents],
  );

  const fleetSummary = useMemo(() => {
    const moving = vehicles.filter((v) => v.speedState !== 'stopped').length;
    const stopped = vehicles.filter((v) => v.speedState === 'stopped').length;
    const overspeed = vehicles.filter((v) => v.speedState === 'overspeed').length;
    const avgSpeed = vehicles.length
      ? vehicles.reduce((acc, v) => acc + Math.max(0, v.speed || 0), 0) / vehicles.length
      : 0;
    const onboard = vehicles.reduce((acc, v) => acc + Math.max(0, v.passenger_count || 0), 0);
    const totalCap = vehicles.reduce((acc, v) => acc + Math.max(1, v.max_capacity || 22), 0);
    const loadPct = totalCap > 0 ? Math.round((onboard / totalCap) * 100) : 0;
    return { moving, stopped, overspeed, avgSpeed, onboard, totalCap, loadPct };
  }, [vehicles]);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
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
  }, [vehicles, searchQuery, filter]);

  const handleForceEndShift = async (vehicle: TrackedVehicleTelemetry) => {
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
    <div className="flex flex-col gap-3">
      <ServiceNoticeBar routes={routes} />
      {actionMsg && <Notice tone="neutral">{actionMsg}</Notice>}

      {/* Compact Live Fleet Telemetry Summary Strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2 text-xs shadow-xs backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span className="tabular-nums">{fleetSummary.moving}</span> {t('moving', 'andar')}
        </span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
          <span className="h-2 w-2 rounded-full bg-slate-400" />
          <span className="tabular-nums">{fleetSummary.stopped}</span> {t('stopped', 'tigil')}
        </span>
        {fleetSummary.overspeed > 0 && (
          <>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="inline-flex items-center gap-1.5 font-bold text-red-700 dark:text-red-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
              <span className="tabular-nums">{fleetSummary.overspeed}</span> {t('fast', 'mabilis')}
            </span>
          </>
        )}
        <span className="hidden text-slate-300 sm:inline dark:text-slate-700">|</span>
        <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
          <Gauge className="h-3.5 w-3.5 text-[#0066CC] dark:text-blue-400" />
          <strong className="tabular-nums text-slate-900 dark:text-slate-100">{fleetSummary.avgSpeed.toFixed(1)}</strong> km/h
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
          <Users className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <strong className="tabular-nums text-slate-900 dark:text-slate-100">{fleetSummary.onboard}/{fleetSummary.totalCap}</strong>
          <span className="tabular-nums text-slate-400">({fleetSummary.loadPct}%)</span>
        </span>
        {weather && (
          <span className="ml-auto hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 md:inline-flex dark:bg-slate-800 dark:text-slate-200">
            {Math.round(weather.tempC)}°C · {weather.conditionLabel}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_360px]">
        <div className="relative flex flex-col gap-3 md:block">
          <div className="relative h-[52dvh] min-h-[340px] rounded-2xl border border-slate-200 bg-white shadow-sm sm:h-[520px] xl:h-[calc(100vh-286px)] xl:min-h-[520px] dark:border-slate-800 dark:bg-slate-900">
            <FleetMapCanvas
              isActive={isActive}
              routes={routes}
              stops={stops}
              vehicles={vehicles}
              incidents={incidents}
              selectedVehicleId={selectedId}
              followVehicleId={followId}
              onStopFollow={() => setFollowId(null)}
              showTrails={showTrails}
              fitFleetSignal={fitFleetSignal}
              focusTarget={focusTarget}
              onSelectVehicle={(v) => setSelectedId(v.id)}
            />

            {/* Top-left compact color dots + Fit / Trails toolbar */}
            <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-wrap items-center gap-1.5 sm:gap-2">
              <div
                aria-label={t('Speed legend', 'Kulay ng bilis')}
                className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-200/85 bg-white/92 px-2.5 py-1.5 text-[10px] font-bold tabular-nums shadow-sm backdrop-blur-xl sm:text-[11px] dark:border-slate-700/80 dark:bg-slate-900/92"
              >
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300" title={t('Stopped', 'Tigil')}>
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                  0
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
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
                className="pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-slate-200/85 bg-white/92 px-3 text-[11px] font-semibold text-slate-800 shadow-sm backdrop-blur-xl transition-all hover:bg-slate-50 active:scale-[0.97] dark:border-slate-700/80 dark:bg-slate-900/92 dark:text-slate-100"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#0066CC] dark:text-blue-400" />
                <span>{t('Fit', 'Lahat')}</span>
              </button>

              <button
                type="button"
                aria-pressed={showTrails}
                onClick={() => setShowTrails((prev) => !prev)}
                className={cx(
                  'pointer-events-auto inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold shadow-sm backdrop-blur-xl transition-all active:scale-[0.97]',
                  showTrails
                    ? 'border-emerald-300 bg-emerald-50/95 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/90 dark:text-emerald-300'
                    : 'border-slate-200/85 bg-white/92 text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/92 dark:text-slate-300',
                )}
              >
                <Route className="h-3.5 w-3.5" />
                <span>{t('Trails', 'Bakas')}</span>
              </button>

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
            <div className="rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-xl md:absolute md:bottom-3 md:left-3 md:right-3 md:z-20 md:max-h-[65%] md:max-w-md md:overflow-y-auto md:shadow-2xl dark:border-slate-700 dark:bg-slate-900/95">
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
                onForceEndShift={() => void handleForceEndShift(selectedVehicle)}
                endingShift={endingShift}
              />
            </div>
          )}
        </div>

        {/* Right-hand Life360 Active Drivers Roster */}
        <aside className="flex max-h-[580px] flex-col rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:max-h-[calc(100vh-270px)] xl:min-h-[540px]">
          <div className="space-y-2.5 border-b border-slate-100 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Radio className="h-4 w-4 text-emerald-500" />
                <span>{t('Active Drivers', 'Mga Drayber')}</span>
              </h2>
              <Badge tone={vehicles.length > 0 ? 'green' : 'neutral'} className="tabular-nums">
                {vehicles.length} live
              </Badge>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search driver, unit…', 'Hanapin drayber, yunit…')}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0066CC] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    className={cx(
                      'min-h-9 touch-manipulation rounded-full px-3 text-[11px] font-semibold transition-all active:scale-[0.97]',
                      active
                        ? 'bg-[#0066CC] text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {filteredRoster.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  {vehicles.length === 0
                    ? t('No live units', 'Walang live na yunit')
                    : t('No matches', 'Walang tugma')}
                </p>
              </div>
            ) : (
              filteredRoster.map((v) => {
                const active = v.id === selectedId;
                const isFollowing = v.id === followId;
                const isQa = v.body_number?.toUpperCase() === QA_BODY_NUMBER;
                const speedLabel = v.speedState === 'stopped' ? '0 km/h' : `${Math.round(v.speed)} km/h`;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    className={cx(
                      'flex min-h-[68px] w-full touch-manipulation items-center gap-3 px-3 py-2.5 text-left transition-all hover:bg-slate-50 active:scale-[0.99] dark:hover:bg-slate-800/60',
                      active && 'bg-blue-50/80 dark:bg-blue-500/10',
                    )}
                  >
                    {/* Circular speed-colored initials avatar matching the Life360 map pin */}
                    <span className="relative shrink-0">
                      {v.speedState === 'overspeed' && (
                        <span aria-hidden="true" className="absolute -inset-1 animate-ping rounded-full bg-red-500/40" />
                      )}
                      <span
                        className={cx(
                          'relative flex h-10 w-10 items-center justify-center rounded-full border-2 border-white text-xs font-black tracking-tight shadow-md',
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
                        {isQa && <Badge tone="violet">LAB</Badge>}
                        {isFollowing && (
                          <span className="shrink-0 rounded-full bg-[#0066CC] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                            {t('Follow', 'Follow')}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {v.corridorPlaceLabel}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={cx(
                          'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums',
                          ROSTER_SPEED_CLASS[v.speedState],
                        )}
                      >
                        {speedLabel}
                      </span>
                      <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {v.passenger_count}/{v.max_capacity} · {formatLiveAge(v.recorded_at, Date.now(), lang)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
