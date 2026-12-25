import { useCallback, useState } from 'react';
import { Bot, Calculator, Map } from 'lucide-react';
import { buildShareableTripMessage } from '../core/arrivalAlerts';
import type { GeofenceAlert, StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';
import { useMakatiWeather } from '../core/useMakatiWeather';
import { ROUTE1_FALLBACK_STOPS } from './commuterHelpers';
import { useTrustedContacts } from './useTrustedContacts';
import { useCommuterTransit } from './useCommuterTransit';
import { CommuterHeader } from './CommuterHeader';
import { SettingsDrawer } from './SettingsDrawer';
import { ContextualBanners } from './ContextualBanners';
import { RideLinkModal } from './RideLinkModal';
import { StopGuidelinesModal } from './StopGuidelinesModal';
import { LiveMapTab } from './LiveMapTab';
import { FareSaverTab } from './FareSaverTab';
import { HeroBotTab } from './HeroBotTab';
import { SosModal } from './SosModal';

type CommuterTab = 'map' | 'fare' | 'herobot';

export function CommuterApp() {
  const { lang, t } = useI18n();
  const [activeTab, setActiveTab] = useState<CommuterTab>('map');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [ridePickerOpen, setRidePickerOpen] = useState(false);
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [previewGeofence, setPreviewGeofence] = useState<GeofenceAlert | null>(null);
  const [focusStop, setFocusStop] = useState<StopRecord | null>(null);
  const [focusWalk, setFocusWalk] = useState(false);
  const [focusSeq, setFocusSeq] = useState(0);
  const [farePreset, setFarePreset] = useState<{ originId: string; destId: string; seq: number } | null>(null);
  const [dismissedWeatherAt, setDismissedWeatherAt] = useState<number | null>(null);
  const [rideSharedFeedback, setRideSharedFeedback] = useState(false);

  const { contacts, syncing: syncingContacts, addContact, removeContact } = useTrustedContacts();
  const transit = useCommuterTransit();
  const weather = useMakatiWeather(true);

  const handleFocusStop = useCallback((stop: StopRecord, withWalk = false) => {
    setActiveTab('map');
    setFocusStop(stop);
    setFocusWalk(withWalk);
    setFocusSeq((n) => n + 1);
  }, []);

  const handleOpenFareForStop = useCallback((originId: string, destId: string) => {
    setFarePreset({ originId, destId, seq: Date.now() });
    setActiveTab('fare');
  }, []);

  const handleTriggerGeofenceGuide = useCallback(() => {
    const nearest = transit.displayStops[0] ?? ROUTE1_FALLBACK_STOPS[0];
    setPreviewGeofence({
      inUnauthorizedCorridor: true,
      distanceToCorridorMeters: 14,
      nearestLegalStop: nearest,
      walkToLegalStopMeters: 185,
    });
  }, [transit.displayStops]);

  const handleShareActiveRide = useCallback(async () => {
    const ride = transit.activeRide;
    if (!ride) return;
    const liveMatch = transit.allVehicles.find(
      (v) => v.id === ride.vehicleId || v.body_number === ride.bodyNumber,
    );
    const lat = liveMatch?.latitude ?? transit.gps?.latitude ?? 14.5665;
    const lng = liveMatch?.longitude ?? transit.gps?.longitude ?? 121.0298;
    const msg = buildShareableTripMessage({
      bodyNumber: ride.bodyNumber,
      plateNumber: ride.plateNumber || 'N/A',
      speedKph: liveMatch?.speed ?? transit.gps?.speedKph ?? 0,
      exactLocation: liveMatch?.corridorPlaceLabel ?? transit.selectedRoute?.name ?? 'Makati Route 1 Corridor',
      latitude: lat,
      longitude: lng,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      lang,
    });
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: msg.title, text: msg.text, url: msg.url });
        setRideSharedFeedback(true);
        window.setTimeout(() => setRideSharedFeedback(false), 2000);
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(msg.text);
      setRideSharedFeedback(true);
      window.setTimeout(() => setRideSharedFeedback(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }, [transit.activeRide, transit.allVehicles, transit.selectedRoute?.name, transit.gps, lang]);

  const effectiveGeofence = transit.liveGeofenceAlert?.inUnauthorizedCorridor
    ? transit.liveGeofenceAlert
    : previewGeofence;
  const isGeofencePreview = !transit.liveGeofenceAlert?.inUnauthorizedCorridor && Boolean(previewGeofence);
  const visibleWeatherAdvisory =
    weather && weather.fetchedAt !== dismissedWeatherAt ? weather : null;

  const isMapTab = activeTab === 'map';
  const showWeatherBanner = Boolean(
    visibleWeatherAdvisory &&
      (visibleWeatherAdvisory.severity === 'rain' ||
        visibleWeatherAdvisory.severity === 'storm' ||
        visibleWeatherAdvisory.severity === 'heat'),
  );
  const topBannerCount =
    (effectiveGeofence?.inUnauthorizedCorridor && effectiveGeofence.nearestLegalStop ? 1 : 0) +
    (transit.activeRide ? 1 : 0) +
    (showWeatherBanner ? 1 : 0) +
    (transit.visibleNotice ? 1 : 0);

  const tabs: { id: CommuterTab; label: string; icon: typeof Map }[] = [
    { id: 'map', label: t('Map', 'Mapa'), icon: Map },
    { id: 'fare', label: t('Fare', 'Pamasahe'), icon: Calculator },
    { id: 'herobot', label: t('Chat', 'Chat'), icon: Bot },
  ];

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-100">
      <CommuterHeader
        floating={isMapTab}
        liveCount={transit.vehicles.length}
        loadingFleet={transit.loadingFleet}
        weather={weather}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSos={() => setSosOpen(true)}
        onRefreshFleet={() => void transit.refreshFleet()}
      />

      <ContextualBanners
        floating={isMapTab}
        geofenceAlert={effectiveGeofence}
        isGeofencePreview={isGeofencePreview}
        onDismissGeofencePreview={() => setPreviewGeofence(null)}
        onFocusStop={(stop) => handleFocusStop(stop, true)}
        activeRide={transit.activeRide}
        onOpenRidePicker={() => setRidePickerOpen(true)}
        onEndRide={transit.endRide}
        onShareActiveRide={() => void handleShareActiveRide()}
        rideSharedFeedback={rideSharedFeedback}
        serviceNotice={transit.visibleNotice}
        onDismissNotice={transit.dismissNotice}
        weather={visibleWeatherAdvisory}
        onDismissWeather={() => setDismissedWeatherAt(weather?.fetchedAt ?? null)}
      />

      <main className={`relative min-h-0 flex-1 overflow-hidden ${isMapTab ? 'h-full w-full' : ''}`}>
        <div className={isMapTab ? 'h-full w-full' : 'hidden'}>
          <LiveMapTab
            isActive={isMapTab}
            routes={transit.routes}
            selectedRoute={transit.selectedRoute}
            onSelectRoute={transit.setSelectedRouteId}
            routeCoords={transit.routeCoords}
            stops={transit.stops}
            vehicles={transit.vehicles}
            gps={transit.gps}
            gpsPermission={transit.gpsPermission}
            loadingCatalog={transit.loadingCatalog}
            loadingFleet={transit.loadingFleet}
            focusStop={focusStop}
            focusWalk={focusWalk}
            focusSeq={focusSeq}
            onOpenFareForStop={handleOpenFareForStop}
            activeRide={transit.activeRide}
            onSelectRide={transit.selectRide}
            onEndRide={transit.endRide}
            onOpenRidePicker={() => setRidePickerOpen(true)}
            onOpenGuidelines={() => setGuidelinesOpen(true)}
            topBannerCount={topBannerCount}
          />
        </div>
        {activeTab === 'fare' && (
          <FareSaverTab
            routes={transit.routes}
            selectedRoute={transit.selectedRoute}
            onSelectRoute={transit.setSelectedRouteId}
            routeCoords={transit.routeCoords}
            stops={transit.stops}
            fareMatrix={transit.fareMatrix}
            gps={transit.gps}
            presetTrip={farePreset}
            onOpenStopOnMap={(stop) => handleFocusStop(stop, false)}
          />
        )}
        {activeTab === 'herobot' && (
          <HeroBotTab
            selectedRoute={transit.selectedRoute}
            routeCoords={transit.routeCoords}
            stops={transit.stops}
            vehicles={transit.vehicles}
            fareMatrix={transit.fareMatrix}
            gps={transit.gps}
            weather={weather}
            onOpenMap={(stop) => {
              if (stop) handleFocusStop(stop, false);
              else setActiveTab('map');
            }}
            onOpenFare={() => setActiveTab('fare')}
            onOpenSos={() => setSosOpen(true)}
          />
        )}
      </main>

      <div
        className="no-print pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-4"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <nav
          aria-label={t('Commuter navigation', 'Nabigasyon ng pasahero')}
          className="apple-glass-thick pointer-events-auto grid w-full max-w-[304px] grid-cols-3 gap-1 rounded-full border border-[#0A2540]/12 p-1.5 dark:border-[#1E3A5F]"
        >
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(id)}
                className={`apple-press relative flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2.5 py-2 text-xs font-bold tracking-tight ${
                  active
                    ? 'bg-[#0A2540] text-white shadow-md shadow-[#0A2540]/28 ring-1 ring-white/15 dark:bg-[#FACC15] dark:text-[#0A2540] dark:shadow-[#FACC15]/20 dark:ring-[#0A2540]/10'
                    : 'text-[#0A2540]/75 hover:bg-[#EBF2FF]/80 hover:text-[#0A2540] dark:text-blue-100/80 dark:hover:bg-[#102647]/80 dark:hover:text-[#FACC15]'
                }`}
                style={{ userSelect: 'none' }}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[#FACC15] dark:text-[#0A2540]' : ''}`}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        contacts={contacts}
        syncingContacts={syncingContacts}
        onAddContact={addContact}
        onRemoveContact={removeContact}
      />

      <RideLinkModal
        open={ridePickerOpen}
        onClose={() => setRidePickerOpen(false)}
        vehicles={transit.allVehicles}
        activeRide={transit.activeRide}
        onSelectRide={transit.selectRide}
        onEndRide={transit.endRide}
      />

      <StopGuidelinesModal
        open={guidelinesOpen}
        onClose={() => setGuidelinesOpen(false)}
        stops={transit.displayStops}
        selectedRoute={transit.selectedRoute}
        onTriggerGeofenceGuide={handleTriggerGeofenceGuide}
      />

      <SosModal
        open={sosOpen}
        onClose={() => setSosOpen(false)}
        gps={transit.gps}
        activeRide={transit.activeRide}
        contacts={contacts}
        onOpenSettings={() => setSettingsOpen(true)}
      />
    </div>
  );
}
