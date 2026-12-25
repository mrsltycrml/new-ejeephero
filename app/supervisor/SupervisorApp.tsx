import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Gauge, Keyboard, Map as MapIcon, MapPin, Menu, ShieldAlert, X } from 'lucide-react';
import {
  playDispatchAlertChime,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from '../core/alertSound';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { supabase } from '../core/supabase';
import { fetchTransitCatalog } from '../core/transitStore';
import { useLiveFleetTracker } from '../core/useLiveFleetTracker';
import { useMakatiWeather } from '../core/useMakatiWeather';
import type {
  FareMatrixRecord,
  IncidentRecord,
  RouteRecord,
  SpeedEventRecord,
  StopRecord,
  TripViolationRecord,
  UserProfile,
} from '../core/types';
import { ComplianceLogPage } from './ComplianceLogPage';
import { LiveFleetMapPage } from './LiveFleetMapPage';
import { QaDefenseLabPage } from './QaDefenseLabPage';
import { RoutesStopsPage } from './RoutesStopsPage';
import { SafetyScorecardsPage } from './SafetyScorecardsPage';
import { SosIncidentsPage } from './SosIncidentsPage';
import { SupervisorAuthGate } from './SupervisorAuthGate';
import { SupervisorKpiHeader } from './SupervisorKpiHeader';
import { SupervisorSidebar } from './SupervisorSidebar';
import { UnitsDriversPage } from './UnitsDriversPage';
import type { SupervisorPageId } from './supervisorConstants';

const SOUND_KEY = 'ejeephero_supervisor_alerts_sound_v1';
const PAGE_ORDER: SupervisorPageId[] = ['map', 'routes', 'incidents', 'compliance', 'scorecards', 'roster', 'qalab'];

interface DispatchToast {
  id: string;
  severity: 'sos' | 'overspeed';
  title: string;
  detail: string;
  incident?: IncidentRecord;
}

export function SupervisorApp() {
  const { user, profile, loading, isAdmin, signOut } = useAuth();
  const { t } = useI18n();
  const [activePage, setActivePage] = useState<SupervisorPageId>('map');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusIncident, setFocusIncident] = useState<{ incident: IncidentRecord; seq: number } | null>(null);
  const [dispatchToast, setDispatchToast] = useState<DispatchToast | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SOUND_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() =>
    typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted',
  );

  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [stops, setStops] = useState<StopRecord[]>([]);
  const [fareMatrix, setFareMatrix] = useState<FareMatrixRecord | null>(null);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [tripViolations, setTripViolations] = useState<TripViolationRecord[]>([]);
  const [speedEvents, setSpeedEvents] = useState<SpeedEventRecord[]>([]);
  const [drivers, setDrivers] = useState<UserProfile[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const seenIncidentIdsRef = useRef<Set<string> | null>(null);
  const overspeedAlertCooldownRef = useRef<Map<string, number>>(new Map());
  const lastCatalogVersionRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const weather = useMakatiWeather(isAdmin);

  const fleetTracker = useLiveFleetTracker({
    stops,
    drivers,
    currentProfile: profile,
    includeSupervisorMetadata: true,
    enabled: isAdmin,
  });
  const vehicles = fleetTracker.vehicles;

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SOUND_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleRequestNotifications = useCallback(async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifEnabled(res === 'granted');
  }, []);

  const handleLocateOnMap = useCallback((incident: IncidentRecord) => {
    setActivePage('map');
    setFocusIncident((prev) => ({ incident, seq: (prev?.seq ?? 0) + 1 }));
    setDispatchToast(null);
  }, []);

  const loadCatalog = useCallback(async () => {
    const catalog = await fetchTransitCatalog({ includeComingSoon: true });
    setRoutes(catalog.routes);
    setStops(catalog.stops);
    setFareMatrix(catalog.activeFareMatrix);
  }, []);

  useEffect(() => {
    if (!isAdmin || !fleetTracker.catalogVersion) return;
    if (lastCatalogVersionRef.current === null) {
      lastCatalogVersionRef.current = fleetTracker.catalogVersion;
      return;
    }
    if (lastCatalogVersionRef.current !== fleetTracker.catalogVersion) {
      lastCatalogVersionRef.current = fleetTracker.catalogVersion;
      void loadCatalog();
    }
  }, [isAdmin, fleetTracker.catalogVersion, loadCatalog]);

  const opsInFlightRef = useRef(false);
  const opsPendingRef = useRef(false);
  const opsDebounceRef = useRef<number | null>(null);

  const loadOperations = useCallback(async () => {
    if (opsInFlightRef.current) {
      opsPendingRef.current = true;
      return;
    }
    opsInFlightRef.current = true;
    setRefreshing(true);
    try {
      const [incidentsRes, tripsRes, speedRes, driversRes] = await Promise.all([
        supabase.rpc('get_fleet_incidents'),
        supabase
          .from('trip_violations')
          .select('id,vehicle_id,driver_id,route_id,body_number,plate_number,reason,missed_stops,last_latitude,last_longitude,status,auto_confirmed,reviewed_at,created_at')
          .order('created_at', { ascending: false })
          .limit(1000),
        supabase
          .from('speed_events')
          .select('id,vehicle_id,driver_id,route_id,body_number,plate_number,policy_type,zone_label,speed_kph,limit_kph,score_deduction,latitude,longitude,created_at')
          .order('created_at', { ascending: false })
          .limit(1000),
        supabase
          .from('profiles')
          .select('id,email,role,status,is_admin,is_approved,full_name,created_at')
          .eq('role', 'driver')
          .order('full_name', { ascending: true }),
      ]);

      if (!incidentsRes.error && Array.isArray(incidentsRes.data)) {
        setIncidents(incidentsRes.data as IncidentRecord[]);
      }
      if (!tripsRes.error && Array.isArray(tripsRes.data)) {
        setTripViolations(tripsRes.data as TripViolationRecord[]);
      }
      if (!speedRes.error && Array.isArray(speedRes.data)) {
        setSpeedEvents(speedRes.data as SpeedEventRecord[]);
      }
      if (!driversRes.error && Array.isArray(driversRes.data)) {
        setDrivers(driversRes.data as UserProfile[]);
      }
      setLastSyncedAt(new Date().toISOString());
    } finally {
      opsInFlightRef.current = false;
      setRefreshing(false);
      if (opsPendingRef.current) {
        opsPendingRef.current = false;
        void loadOperations();
      }
    }
  }, []);

  const scheduleLoadOperations = useCallback(() => {
    if (opsDebounceRef.current !== null) return;
    opsDebounceRef.current = window.setTimeout(() => {
      opsDebounceRef.current = null;
      void loadOperations();
    }, 400);
  }, [loadOperations]);

  const refreshAll = useCallback(async () => {
    await Promise.all([fleetTracker.refresh(), loadOperations(), loadCatalog()]);
  }, [fleetTracker.refresh, loadOperations, loadCatalog]);

  // Seed & fire real-time SOS / accident / breakdown alerts
  useEffect(() => {
    if (!isAdmin || lastSyncedAt === null) return;
    const openRows = incidents.filter((i) => i.status !== 'resolved');
    if (seenIncidentIdsRef.current === null) {
      seenIncidentIdsRef.current = new Set(openRows.map((i) => i.id));
      return;
    }
    const fresh = openRows.find((i) => !seenIncidentIdsRef.current!.has(i.id));
    openRows.forEach((i) => seenIncidentIdsRef.current!.add(i.id));
    if (fresh) {
      const label = fresh.incident_type.replace('_', ' ').toUpperCase();
      const title = `NEW ${label}`;
      const detail = `${fresh.vehicle_body_number || 'Commuter'} · ${fresh.latitude.toFixed(4)}, ${fresh.longitude.toFixed(4)}`;
      if (soundEnabledRef.current) playDispatchAlertChime('sos');
      sendBrowserNotification(title, detail, `ejeephero-sos-${fresh.id}`);
      setDispatchToast({ id: `sos-${fresh.id}`, severity: 'sos', title, detail, incident: fresh });
    }
  }, [isAdmin, incidents, lastSyncedAt]);

  // Real-time overspeed alert chime + desktop notification (only fresh live fixes, 30s cooldown per unit)
  useEffect(() => {
    if (!isAdmin || vehicles.length === 0) return;
    const now = Date.now();
    for (const v of vehicles) {
      if (v.speedState !== 'overspeed') continue;
      if (v.signalFreshness !== 'live' || v.ageSeconds > 20) continue;
      const last = overspeedAlertCooldownRef.current.get(v.id) ?? 0;
      if (now - last < 30_000) continue;
      overspeedAlertCooldownRef.current.set(v.id, now);
      const title = `OVERSPEED: ${v.body_number}`;
      const detail = `${v.speed.toFixed(1)} km/h · ${v.corridorPlaceLabel}`;
      if (soundEnabledRef.current) playDispatchAlertChime('overspeed');
      sendBrowserNotification(title, detail, `ejeephero-speed-${v.id}`);
      setDispatchToast((curr) =>
        curr?.severity === 'sos' ? curr : { id: `spd-${v.id}-${now}`, severity: 'overspeed', title, detail },
      );
      break;
    }
  }, [isAdmin, vehicles]);

  // Desktop keyboard shortcuts (1-6 pages, r refresh, ? shortcuts modal)
  useEffect(() => {
    if (!isAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        void refreshAll();
        return;
      }
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < PAGE_ORDER.length) {
        e.preventDefault();
        setActivePage(PAGE_ORDER[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdmin, shortcutsOpen, refreshAll]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadCatalog();
    void loadOperations();

    const opsTimer = window.setInterval(() => void loadOperations(), 20000);

    const channel = supabase
      .channel('supervisor-portal-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_events' }, () => {
        scheduleLoadOperations();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'speed_events' }, () => {
        scheduleLoadOperations();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_violations' }, () => {
        scheduleLoadOperations();
      })
      .subscribe();

    return () => {
      window.clearInterval(opsTimer);
      if (opsDebounceRef.current !== null) {
        window.clearTimeout(opsDebounceRef.current);
        opsDebounceRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, loadCatalog, loadOperations, scheduleLoadOperations]);

  const liveRoutes = useMemo(() => routes.filter((r) => !r.is_coming_soon), [routes]);
  const liveStops = useMemo(() => {
    const liveIds = new Set(liveRoutes.map((r) => r.id));
    return stops.filter((s) => liveIds.has(s.route_id));
  }, [stops, liveRoutes]);

  const counts = useMemo(() => {
    const openIncidents = incidents.filter(i => i.status !== 'resolved').length;
    const pendingViolations = tripViolations.filter(v => v.status === 'pending_review').length;
    const activeTripFlags = tripViolations.filter(v => v.status !== 'dismissed').length;
    const pendingDrivers = drivers.filter(d => d.status === 'pending').length;
    return {
      activeUnits: vehicles.length,
      routesCount: routes.length,
      overspeedEvents: speedEvents.length,
      tripCuttingFlags: activeTripFlags,
      openIncidents,
      pendingViolations,
      pendingDrivers,
    };
  }, [vehicles, routes.length, speedEvents, tripViolations, incidents, drivers]);

  if (loading || !user || !isAdmin) {
    return <SupervisorAuthGate />;
  }

  return (
    <div className="flex min-h-screen bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-100">
      <div className="no-print">
        <SupervisorSidebar
          activePage={activePage}
          onSelectPage={setActivePage}
          counts={{
            activeUnits: counts.activeUnits,
            routesCount: counts.routesCount,
            openIncidents: counts.openIncidents,
            pendingViolations: counts.pendingViolations,
            pendingDrivers: counts.pendingDrivers,
          }}
          profile={profile}
          userEmail={user.email}
          onSignOut={() => void signOut()}
          drawerOpen={drawerOpen}
          onCloseDrawer={() => setDrawerOpen(false)}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <SupervisorKpiHeader
          metrics={{
            activeUnits: counts.activeUnits,
            overspeedEvents: counts.overspeedEvents,
            tripCuttingFlags: counts.tripCuttingFlags,
            openIncidents: counts.openIncidents,
          }}
          activePage={activePage}
          onSelectPage={setActivePage}
          onOpenDrawer={() => setDrawerOpen(true)}
          onRefresh={() => void refreshAll()}
          refreshing={refreshing}
          lastSyncedAt={lastSyncedAt}
          weather={weather}
          soundEnabled={soundEnabled}
          onToggleSound={toggleSound}
          notifEnabled={notifEnabled}
          onRequestNotifications={() => void handleRequestNotifications()}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1600px] flex-1 p-3 pb-24 sm:p-4 sm:pb-24 lg:p-6 lg:pb-6">
          <div className={activePage === 'map' ? '' : 'hidden'}>
            <LiveFleetMapPage
              isActive={activePage === 'map'}
              routes={liveRoutes}
              stops={liveStops}
              vehicles={vehicles}
              staleShifts={fleetTracker.staleShifts}
              incidents={incidents}
              weather={weather}
              focusIncident={focusIncident}
              onRefresh={() => void refreshAll()}
            />
          </div>
          {activePage === 'routes' && (
            <RoutesStopsPage
              routes={routes}
              stops={stops}
              onCatalogChanged={loadCatalog}
            />
          )}
          {activePage === 'incidents' && (
            <SosIncidentsPage
              incidents={incidents}
              onIncidentsSynced={setIncidents}
              onLocateOnMap={handleLocateOnMap}
            />
          )}
          {activePage === 'compliance' && (
            <ComplianceLogPage
              tripViolations={tripViolations}
              speedEvents={speedEvents}
              drivers={drivers}
              onRefresh={refreshAll}
            />
          )}
          {activePage === 'scorecards' && (
            <SafetyScorecardsPage
              drivers={drivers}
              speedEvents={speedEvents}
              tripViolations={tripViolations}
            />
          )}
          {activePage === 'roster' && (
            <UnitsDriversPage drivers={drivers} routes={routes} onDriversChanged={refreshAll} />
          )}
          {activePage === 'qalab' && (
            <QaDefenseLabPage
              routes={liveRoutes}
              stops={liveStops}
              fareMatrix={fareMatrix}
              onRefresh={refreshAll}
            />
          )}
        </main>

        {/* Mobile bottom navigation bar (< lg); desktop uses left sidebar */}
        <nav
          aria-label={t('Supervisor mobile navigation', 'Nabigasyon ng superbisor sa mobile')}
          className="apple-glass no-print fixed inset-x-0 bottom-0 z-30 border-t border-[#0A2540]/12 bg-white/88 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-xl lg:hidden dark:border-[#1E3A5F] dark:bg-[#0C1D36]/88 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 py-1.5">
            {[
              { id: 'map' as const, label: t('Live Map', 'Mapa'), icon: MapIcon, badge: counts.activeUnits || undefined, tone: 'bg-[#0A2540] text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]' },
              { id: 'incidents' as const, label: 'SOS', icon: ShieldAlert, badge: counts.openIncidents || undefined, tone: 'bg-red-600 text-white' },
              { id: 'compliance' as const, label: t('Logs', 'Log'), icon: Gauge, badge: counts.pendingViolations || undefined, tone: 'bg-[#FACC15] text-[#0A2540]' },
            ].map(({ id, label, icon: Icon, badge, tone }) => {
              const active = activePage === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActivePage(id)}
                  className={`apple-press relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-[11px] font-semibold transition-transform duration-100 active:scale-[0.97] ${
                    active
                      ? 'bg-[#EBF2FF] text-[#0A2540] dark:bg-[#FACC15]/15 dark:text-[#FACC15]'
                      : 'text-slate-500 hover:bg-[#EBF2FF]/60 dark:text-blue-200/75 dark:hover:bg-[#102647]'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{label}</span>
                  {badge !== undefined && (
                    <span className={`absolute top-1 right-2.5 min-w-4 rounded-full px-1 text-center text-[9px] font-bold leading-4 tabular-nums ${tone}`}>
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="apple-press flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-[11px] font-semibold text-slate-500 transition-transform duration-100 hover:bg-[#EBF2FF]/60 active:scale-[0.97] dark:text-blue-200/75 dark:hover:bg-[#102647]"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
              <span>{t('Menu', 'Menu')}</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Floating Real-Time Dispatch Alert Toast */}
      {dispatchToast && (
        <div
          role="alert"
          className={`no-print fixed right-4 bottom-20 z-50 w-[min(92vw,360px)] rounded-2xl border p-3.5 text-white shadow-2xl backdrop-blur-xl lg:bottom-5 ${
            dispatchToast.severity === 'sos'
              ? 'border-red-400 bg-red-600/95'
              : 'border-amber-400 bg-amber-600/95'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="text-xs leading-snug">
                <p className="font-extrabold uppercase tracking-wide">{dispatchToast.title}</p>
                <p className="mt-0.5 opacity-95">{dispatchToast.detail}</p>
              </div>
            </div>
            <button
              type="button"
              aria-label={t('Dismiss alert', 'Isara')}
              onClick={() => setDispatchToast(null)}
              className="apple-press rounded-full p-1 transition-transform duration-100 hover:bg-white/20 active:scale-[0.97]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            {dispatchToast.incident && (
              <button
                type="button"
                onClick={() => handleLocateOnMap(dispatchToast.incident!)}
                className="apple-press inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97]"
              >
                <MapPin className="h-3 w-3" />
                {t('Locate', 'Hanapin')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActivePage(dispatchToast.severity === 'sos' ? 'incidents' : 'compliance');
                setDispatchToast(null);
              }}
              className="apple-press rounded-lg border border-white/40 bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white transition-transform duration-100 hover:bg-white/25 active:scale-[0.97]"
            >
              {dispatchToast.severity === 'sos' ? t('Open SOS', 'Buksan SOS') : t('View Log', 'Tingnan')}
            </button>
          </div>
        </div>
      )}

      {/* Desktop Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#061121]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t('Keyboard Shortcuts', 'Mga Keyboard Shortcut')}
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="apple-glass-thick w-full max-w-sm rounded-2xl border border-[#0A2540]/12 bg-white/95 p-5 shadow-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#0A2540]/10 pb-3 dark:border-[#1E3A5F]">
              <div className="flex items-center gap-2 font-bold text-[#0A2540] dark:text-slate-50">
                <Keyboard className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" />
                <span>{t('Shortcuts', 'Shortcuts')}</span>
              </div>
              <button
                type="button"
                aria-label={t('Close shortcuts', 'Isara')}
                onClick={() => setShortcutsOpen(false)}
                className="apple-press rounded-full p-1 text-slate-400 transition-transform duration-100 hover:bg-[#EBF2FF] hover:text-[#0A2540] active:scale-[0.97] dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-3 space-y-2 text-xs">
              {[
                ['1 – 7', t('Switch Supervisor pages', 'Magpalit ng pahina')],
                ['R', t('Refresh fleet & operations data', 'I-refresh ang fleet data')],
                ['F', t('Fit all live units on map', 'Ipakita lahat ng yunit')],
                ['T', t('Toggle speed trails', 'Buksan/isara ang bakas')],
                ['Esc', t('Clear driver selection / close modal', 'Isara o i-clear')],
                ['?', t('Toggle this shortcuts guide', 'Buksan/isara ang gabay')],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600 dark:text-blue-200/80">{desc}</dt>
                  <dd>
                    <kbd className="rounded-md border border-[#0A2540]/20 bg-[#F4F7FC] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-[#FACC15]">
                      {key}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}

export default SupervisorApp;
