import { useCallback, useEffect, useMemo, useState } from 'react';
import { Gauge, Map, Menu, ShieldAlert } from 'lucide-react';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { supabase } from '../core/supabase';
import { fetchTransitCatalog } from '../core/transitStore';
import { useLiveFleetTracker } from '../core/useLiveFleetTracker';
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
import { SafetyScorecardsPage } from './SafetyScorecardsPage';
import { SosIncidentsPage } from './SosIncidentsPage';
import { SupervisorAuthGate } from './SupervisorAuthGate';
import { SupervisorKpiHeader } from './SupervisorKpiHeader';
import { SupervisorSidebar } from './SupervisorSidebar';
import { UnitsDriversPage } from './UnitsDriversPage';
import type { SupervisorPageId } from './supervisorConstants';

export function SupervisorApp() {
  const { user, profile, loading, isAdmin, signOut } = useAuth();
  const { t } = useI18n();
  const [activePage, setActivePage] = useState<SupervisorPageId>('map');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [stops, setStops] = useState<StopRecord[]>([]);
  const [fareMatrix, setFareMatrix] = useState<FareMatrixRecord | null>(null);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [tripViolations, setTripViolations] = useState<TripViolationRecord[]>([]);
  const [speedEvents, setSpeedEvents] = useState<SpeedEventRecord[]>([]);
  const [drivers, setDrivers] = useState<UserProfile[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const fleetTracker = useLiveFleetTracker({
    stops,
    drivers,
    currentProfile: profile,
    includeSupervisorMetadata: true,
    enabled: isAdmin,
  });
  const vehicles = fleetTracker.vehicles;

  const loadCatalog = useCallback(async () => {
    const catalog = await fetchTransitCatalog();
    setRoutes(catalog.routes);
    setStops(catalog.stops);
    setFareMatrix(catalog.activeFareMatrix);
  }, []);

  const loadOperations = useCallback(async () => {
    setRefreshing(true);
    try {
      const [incidentsRes, tripsRes, speedRes, driversRes] = await Promise.all([
        supabase.rpc('get_fleet_incidents'),
        supabase
          .from('trip_violations')
          .select('id,vehicle_id,driver_id,route_id,body_number,plate_number,reason,missed_stops,last_latitude,last_longitude,status,auto_confirmed,reviewed_at,created_at')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('speed_events')
          .select('id,vehicle_id,driver_id,route_id,body_number,plate_number,policy_type,zone_label,speed_kph,limit_kph,score_deduction,latitude,longitude,created_at')
          .order('created_at', { ascending: false })
          .limit(200),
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
      setRefreshing(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([fleetTracker.refresh(), loadOperations()]);
  }, [fleetTracker.refresh, loadOperations]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadCatalog();
    void loadOperations();

    const opsTimer = window.setInterval(() => void loadOperations(), 20000);

    const channel = supabase
      .channel('supervisor-portal-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_events' }, () => {
        void loadOperations();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'speed_events' }, () => {
        void loadOperations();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_violations' }, () => {
        void loadOperations();
      })
      .subscribe();

    return () => {
      window.clearInterval(opsTimer);
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, loadCatalog, loadOperations]);

  const counts = useMemo(() => {
    const openIncidents = incidents.filter(i => i.status !== 'resolved').length;
    const pendingViolations = tripViolations.filter(v => v.status === 'pending_review').length;
    const activeTripFlags = tripViolations.filter(v => v.status !== 'dismissed').length;
    const pendingDrivers = drivers.filter(d => d.status === 'pending').length;
    return {
      activeUnits: vehicles.length,
      overspeedEvents: speedEvents.length,
      tripCuttingFlags: activeTripFlags,
      openIncidents,
      pendingViolations,
      pendingDrivers,
    };
  }, [vehicles, speedEvents, tripViolations, incidents, drivers]);

  if (loading || !user || !isAdmin) {
    return <SupervisorAuthGate />;
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SupervisorSidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        counts={{
          activeUnits: counts.activeUnits,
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
        />

        <main className="mx-auto w-full max-w-[1600px] flex-1 p-3 pb-24 sm:p-4 sm:pb-24 lg:p-6 lg:pb-6">
          <div className={activePage === 'map' ? '' : 'hidden'}>
            <LiveFleetMapPage
              isActive={activePage === 'map'}
              routes={routes}
              stops={stops}
              vehicles={vehicles}
              incidents={incidents}
              onRefresh={() => void refreshAll()}
            />
          </div>
          {activePage === 'incidents' && (
            <SosIncidentsPage incidents={incidents} onIncidentsSynced={setIncidents} />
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
            <UnitsDriversPage drivers={drivers} onDriversChanged={refreshAll} />
          )}
          {activePage === 'qalab' && (
            <QaDefenseLabPage
              routes={routes}
              stops={stops}
              fareMatrix={fareMatrix}
              onRefresh={refreshAll}
            />
          )}
        </main>

        {/* Mobile bottom navigation bar (< lg); desktop uses left sidebar */}
        <nav
          aria-label={t('Supervisor mobile navigation', 'Nabigasyon ng superbisor sa mobile')}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-xl lg:hidden dark:border-slate-800 dark:bg-slate-950/95"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 py-1.5">
            {[
              { id: 'map' as const, label: t('Live Map', 'Mapa'), icon: Map, badge: counts.activeUnits || undefined, tone: 'bg-blue-600' },
              { id: 'incidents' as const, label: 'SOS', icon: ShieldAlert, badge: counts.openIncidents || undefined, tone: 'bg-red-600' },
              { id: 'compliance' as const, label: t('Logs', 'Log'), icon: Gauge, badge: counts.pendingViolations || undefined, tone: 'bg-amber-500 text-slate-950' },
            ].map(({ id, label, icon: Icon, badge, tone }) => {
              const active = activePage === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActivePage(id)}
                  className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-[11px] font-semibold transition active:scale-[0.96] ${
                    active
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                      : 'text-slate-500 hover:bg-slate-100/70 dark:text-slate-400 dark:hover:bg-slate-900'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{label}</span>
                  {badge !== undefined && (
                    <span className={`absolute top-1 right-2.5 min-w-4 rounded-full px-1 text-center text-[9px] font-bold leading-4 text-white tabular-nums ${tone}`}>
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100/70 active:scale-[0.96] dark:text-slate-400 dark:hover:bg-slate-900"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
              <span>{t('Menu', 'Menu')}</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}

export default SupervisorApp;
