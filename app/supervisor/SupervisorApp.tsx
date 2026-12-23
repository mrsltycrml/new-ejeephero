import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../core/auth';
import { supabase } from '../core/supabase';
import { fetchFleetSnapshot, fetchTransitCatalog } from '../core/transitStore';
import type {
  FareMatrixRecord,
  IncidentRecord,
  LiveVehicle,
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
  const [activePage, setActivePage] = useState<SupervisorPageId>('map');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [stops, setStops] = useState<StopRecord[]>([]);
  const [fareMatrix, setFareMatrix] = useState<FareMatrixRecord | null>(null);
  const [vehicles, setVehicles] = useState<LiveVehicle[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [tripViolations, setTripViolations] = useState<TripViolationRecord[]>([]);
  const [speedEvents, setSpeedEvents] = useState<SpeedEventRecord[]>([]);
  const [drivers, setDrivers] = useState<UserProfile[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    const catalog = await fetchTransitCatalog();
    setRoutes(catalog.routes);
    setStops(catalog.stops);
    setFareMatrix(catalog.activeFareMatrix);
  }, []);

  const loadLiveSnapshot = useCallback(async () => {
    const snap = await fetchFleetSnapshot();
    setVehicles(snap.vehicles);
  }, []);

  const loadOperations = useCallback(async () => {
    setRefreshing(true);
    try {
      const [snap, incidentsRes, tripsRes, speedRes, driversRes] = await Promise.all([
        fetchFleetSnapshot(),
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

      setVehicles(snap.vehicles);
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

  useEffect(() => {
    if (!isAdmin) return;
    void loadCatalog();
    void loadOperations();

    const fleetTimer = window.setInterval(() => void loadLiveSnapshot(), 5000);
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
      window.clearInterval(fleetTimer);
      window.clearInterval(opsTimer);
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, loadCatalog, loadLiveSnapshot, loadOperations]);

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
          onRefresh={() => void loadOperations()}
          refreshing={refreshing}
          lastSyncedAt={lastSyncedAt}
        />

        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 lg:p-6">
          {activePage === 'map' && (
            <LiveFleetMapPage
              routes={routes}
              stops={stops}
              vehicles={vehicles}
              onRefresh={() => void loadOperations()}
            />
          )}
          {activePage === 'incidents' && (
            <SosIncidentsPage incidents={incidents} onIncidentsSynced={setIncidents} />
          )}
          {activePage === 'compliance' && (
            <ComplianceLogPage
              tripViolations={tripViolations}
              speedEvents={speedEvents}
              drivers={drivers}
              onRefresh={loadOperations}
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
            <UnitsDriversPage drivers={drivers} onDriversChanged={loadOperations} />
          )}
          {activePage === 'qalab' && (
            <QaDefenseLabPage
              routes={routes}
              stops={stops}
              fareMatrix={fareMatrix}
              onRefresh={loadOperations}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default SupervisorApp;
