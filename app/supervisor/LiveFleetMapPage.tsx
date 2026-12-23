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

const ROSTER_SPEED_CLASS = {
  stopped: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
  cruising: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  caution: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
  overspeed: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
} as const;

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
    { id: 'moving', label: t('Moving', 'Bumabiyahe') },
    { id: 'stopped', label: t('Stopped', 'Tigil') },
    { id: 'overspeed', label: t('Overspeed', 'Mabilis') },
  ];

  return (
    <div className="flex flex-col gap-3.5">
      <ServiceNoticeBar routes={routes} />
      {actionMsg && <Notice tone="neutral">{actionMsg}</Notice>}

      {/* Compact Live Fleet Telemetry Summary Strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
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
              <span className="tabular-nums">{fleetSummary.overspeed}</span> {t('overspeed', 'mabilis')}
            </span>
          </>
        )}
        <span className="hidden text-slate-300 sm:inline dark:text-slate-700">|</span>
        <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
          <Gauge className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          {t('Avg', 'Avg')} <strong className="tabular-nums text-slate-900 dark:text-slate-100">{fleetSummary.avgSpeed.toFixed(1)}</strong> km/h
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
          <Users className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <strong className="tabular-nums text-slate-900 dark:text-slate-100">{fleetSummary.onboard}/{fleetSummary.totalCap}</strong>
          <span className="tabular-nums text-slate-400">({fleetSummary.loadPct}%)</span>
        </span>
        {weather && (
          <span className="ml-auto hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 md:inline-flex dark:bg-slate-800 dark:text-slate-200">
            Makati: {Math.round(weather.tempC)}°C · {weather.conditionLabel}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_360px]">
        <div className="relative flex flex-col gap-3 md:block">
          <div className="relative h-[52dvh] min-h-[340px] rounded-2xl border border-slate-200 bg-white shadow-sm sm:h-[520px] xl:h-[calc(100vh-296px)] xl:min-h-[520px] dark:border-slate-800 dark:bg-slate-900">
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

            {/* Top-left speed legend + toolbar */}
            <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-wrap items-center gap-1.5 sm:gap-2">
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/85 bg-white/95 px-2.5 py-1.5 text-[10px] font-semibold shadow-sm backdrop-blur sm:gap-2.5 sm:px-3 sm:text-[11px] dark:border-slate-700/80 dark:bg-slate-900/95">
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                  {t('Stopped', 'Tigil')}
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  &lt; {SPEED_WARN_KPH}
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  {SPEED_WARN_KPH}–{OPERATOR_SPEED_CAP_KPH}
                </span>
                <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
                  &gt; {OPERATOR_SPEED_CAP_KPH} km/h
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setFollowId(null);
                  setFitFleetSignal((n) => n + 1);
                }}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-200/85 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-sm backdrop-blur hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900/95 dark:text-slate-100"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#0066CC] dark:text-blue-400" />
                <span>{t('Fit Fleet', 'Ipakita Lahat')}</span>
              </button>

              <button
                type="button"
                aria-pressed={showTrails}
                onClick={() => setShowTrails((prev) => !prev)}
                className={cx(
                  'pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold shadow-sm backdrop-blur',
                  showTrails
                    ? 'border-emerald-300 bg-emerald-50/95 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/90 dark:text-emerald-300'
                    : 'border-slate-200/85 bg-white/95 text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/95 dark:text-slate-300',
                )}
              >
                <Route className="h-3.5 w-3.5" />
                <span>{t('Trails', 'Bakas')}</span>
              </button>

              {openIncidentCount > 0 && (
                <span className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-red-300 bg-red-50/95 px-2.5 py-1.5 text-[11px] font-bold text-red-700 shadow-sm dark:border-red-800 dark:bg-red-950/90 dark:text-red-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {openIncidentCount} {t('SOS / Alert', 'SOS / Alerto')}
                </span>
              )}
            </div>
          </div>

          {/* Life360 Driver Inspector Card: stacked below map on phones, floating bottom-left on md+ */}
          {selectedVehicle && (
            <div className="rounded-2xl border border-slate-200 bg-white/97 p-4 shadow-xl backdrop-blur md:absolute md:bottom-3 md:left-3 md:right-3 md:z-20 md:max-h-[65%] md:max-w-md md:overflow-y-auto md:shadow-2xl dark:border-slate-700 dark:bg-slate-900/97">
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
        <aside className="flex max-h-[580px] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:max-h-[calc(100vh-280px)] xl:min-h-[540px]">
          <div className="space-y-2.5 border-b border-slate-100 p-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Radio className="h-4 w-4 text-emerald-500" />
                <span>{t('Active Drivers', 'Mga Aktibong Drayber')}</span>
              </h2>
              <Badge tone={vehicles.length > 0 ? 'green' : 'neutral'}>
                {vehicles.length} {t('live', 'live')}
              </Badge>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search driver, unit, plate, street…', 'Hanapin ang drayber, yunit, plaka…')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0066CC] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
                      'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                      active
                        ? 'bg-[#0066CC] text-white'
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
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {vehicles.length === 0
                    ? t('0 live e-jeeps reporting', '0 aktibong e-jeep ngayon')
                    : t('No units match this filter', 'Walang yunit sa filter na ito')}
                </p>
                {vehicles.length === 0 && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t(
                      'Active drivers appear here automatically when a shift starts or during a QA Lab TEST-01 run.',
                      'Lalabas dito ang mga drayber kapag nagsimula ang shift o sa QA Lab TEST-01.',
                    )}
                  </p>
                )}
              </div>
            ) : (
              filteredRoster.map((v) => {
                const active = v.id === selectedId;
                const isFollowing = v.id === followId;
                const isQa = v.body_number?.toUpperCase() === QA_BODY_NUMBER;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    className={cx(
                      'flex w-full items-start justify-between gap-2.5 px-3.5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60',
                      active && 'bg-blue-50/80 dark:bg-blue-500/10',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                          {v.driver_name || v.body_number}
                        </p>
                        {isQa && <Badge tone="violet">LAB</Badge>}
                        {isFollowing && (
                          <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                            {t('Following', 'Sinusundan')}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {v.body_number} · <span className="font-mono">{v.plate_number || '—'}</span> ·{' '}
                        {v.passenger_count}/{v.max_capacity} {t('pax', 'sakay')}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-700 dark:text-slate-300">
                        {v.corridorPlaceLabel}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span
                        className={cx(
                          'inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                          ROSTER_SPEED_CLASS[v.speedState],
                        )}
                      >
                        {v.speedState === 'stopped' ? t('Stopped', 'Tigil') : `${Math.round(v.speed)} km/h`}
                      </span>
                      <p className="mt-1 text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                        {formatLiveAge(v.recorded_at, Date.now(), lang)}
                      </p>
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
