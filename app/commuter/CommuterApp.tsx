import { useCallback, useState } from 'react';
import { Bot, Calculator, Map } from 'lucide-react';
import type { GeofenceAlert, StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';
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
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<CommuterTab>('map');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [ridePickerOpen, setRidePickerOpen] = useState(false);
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [previewGeofence, setPreviewGeofence] = useState<GeofenceAlert | null>(null);
  const [focusStop, setFocusStop] = useState<StopRecord | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);

  const { contacts, syncing: syncingContacts, addContact, removeContact } = useTrustedContacts();
  const transit = useCommuterTransit();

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

  const effectiveGeofence = transit.liveGeofenceAlert?.inUnauthorizedCorridor
    ? transit.liveGeofenceAlert
    : previewGeofence;
  const isGeofencePreview = !transit.liveGeofenceAlert?.inUnauthorizedCorridor && Boolean(previewGeofence);

  const tabs: { id: CommuterTab; label: string; icon: typeof Map }[] = [
    { id: 'map', label: t('Live Map', 'Live Map'), icon: Map },
    { id: 'fare', label: t('Fare & Saver', 'Pamasahe'), icon: Calculator },
    { id: 'herobot', label: t('HeroBot AI', 'HeroBot AI'), icon: Bot },
  ];

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <CommuterHeader
        liveCount={transit.vehicles.length}
        loadingFleet={transit.loadingFleet}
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
        serviceNotice={transit.visibleNotice}
        onDismissNotice={transit.dismissNotice}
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
          />
        )}
      </main>

      <nav
        aria-label={t('Commuter navigation', 'Nabigasyon ng pasahero')}
        className="z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/95"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-1 px-2 py-1.5">
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(id)}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1.5 text-xs font-semibold transition active:scale-[0.96] ${
                  active
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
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
