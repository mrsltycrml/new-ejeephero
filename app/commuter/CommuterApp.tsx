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
  const [focusSeq, setFocusSeq] = useState(0);
  const [dismissedWeatherAt, setDismissedWeatherAt] = useState<number | null>(null);
  const [rideSharedFeedback, setRideSharedFeedback] = useState(false);

  const { contacts, syncing: syncingContacts, addContact, removeContact } = useTrustedContacts();
  const transit = useCommuterTransit();
  const weather = useMakatiWeather(true);

  const handleFocusStop = useCallback((stop: StopRecord) => {
    setActiveTab('map');
    setFocusStop(stop);
    setFocusSeq((n) => n + 1);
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
    const liveMatch = transit.vehicles.find(
      (v) => v.id === ride.vehicleId || v.body_number === ride.bodyNumber,
    );
    const lat = liveMatch?.latitude ?? transit.gps?.latitude ?? 14.5665;
    const lng = liveMatch?.longitude ?? transit.gps?.longitude ?? 121.0298;
    const msg = buildShareableTripMessage({
      bodyNumber: ride.bodyNumber,
      plateNumber: ride.plateNumber || 'N/A',
      speedKph: liveMatch?.speed ?? transit.gps?.speedKph ?? 0,
      exactLocation: liveMatch?.corridorPlaceLabel ?? 'Makati Route 1 Corridor',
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
  }, [transit.activeRide, transit.vehicles, transit.gps, lang]);

  const effectiveGeofence = transit.liveGeofenceAlert?.inUnauthorizedCorridor
    ? transit.liveGeofenceAlert
    : previewGeofence;
  const isGeofencePreview = !transit.liveGeofenceAlert?.inUnauthorizedCorridor && Boolean(previewGeofence);
  const visibleWeatherAdvisory =
    weather && weather.fetchedAt !== dismissedWeatherAt ? weather : null;

  const tabs: { id: CommuterTab; label: string; icon: typeof Map }[] = [
    { id: 'map', label: t('Map', 'Mapa'), icon: Map },
    { id: 'fare', label: t('Fare', 'Pamasahe'), icon: Calculator },
    { id: 'herobot', label: t('HeroBot', 'HeroBot'), icon: Bot },
  ];

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <CommuterHeader
        liveCount={transit.vehicles.length}
        loadingFleet={transit.loadingFleet}
        weather={weather}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSos={() => setSosOpen(true)}
      />

      <ContextualBanners
        geofenceAlert={effectiveGeofence}
        isGeofencePreview={isGeofencePreview}
        onDismissGeofencePreview={() => setPreviewGeofence(null)}
        onFocusStop={handleFocusStop}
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

      <main className="relative min-h-0 flex-1 overflow-hidden">
        <div className={activeTab === 'map' ? 'h-full w-full' : 'hidden'}>
          <LiveMapTab
            isActive={activeTab === 'map'}
            routeCoords={transit.routeCoords}
            stops={transit.stops}
            vehicles={transit.vehicles}
            gps={transit.gps}
            gpsPermission={transit.gpsPermission}
            loadingCatalog={transit.loadingCatalog}
            loadingFleet={transit.loadingFleet}
            focusStop={focusStop}
            focusSeq={focusSeq}
            activeRide={transit.activeRide}
            onSelectRide={transit.selectRide}
            onEndRide={transit.endRide}
            onOpenRidePicker={() => setRidePickerOpen(true)}
            onOpenGuidelines={() => setGuidelinesOpen(true)}
          />
        </div>
        {activeTab === 'fare' && (
          <FareSaverTab
            routeCoords={transit.routeCoords}
            stops={transit.stops}
            fareMatrix={transit.fareMatrix}
            gps={transit.gps}
          />
        )}
        {activeTab === 'herobot' && (
          <HeroBotTab
            routeCoords={transit.routeCoords}
            stops={transit.stops}
            vehicles={transit.vehicles}
            fareMatrix={transit.fareMatrix}
            gps={transit.gps}
            weather={weather}
          />
        )}
      </main>

      <nav
        aria-label={t('Commuter navigation', 'Nabigasyon ng pasahero')}
        className="no-print z-30 border-t border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/85"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-1.5 px-3 py-1.5">
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(id)}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-[11px] font-bold tracking-tight transition active:scale-[0.96] ${
                  active
                    ? 'bg-blue-50/95 text-blue-700 shadow-xs dark:bg-blue-950/80 dark:text-blue-300'
                    : 'text-slate-500 hover:bg-slate-100/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100'
                }`}
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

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
        vehicles={transit.vehicles}
        activeRide={transit.activeRide}
        onSelectRide={transit.selectRide}
        onEndRide={transit.endRide}
      />

      <StopGuidelinesModal
        open={guidelinesOpen}
        onClose={() => setGuidelinesOpen(false)}
        stops={transit.displayStops}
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
