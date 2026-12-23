import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Megaphone, X } from 'lucide-react';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { useMakatiWeather } from '../core/useMakatiWeather';
import { ActiveShiftHeader } from './ActiveShiftHeader';
import { DriverPendingGate, DriverRestrictedGate } from './DriverApprovalGates';
import { DriverLoadingScreen, DriverSignedOutGate } from './DriverGateScreens';
import { DriverTopChrome } from './DriverTopChrome';
import { PreShiftSetupCard } from './PreShiftSetupCard';
import { SpeedometerAndControls } from './SpeedometerAndControls';
import { StopChecklistAndEndModal } from './StopChecklistAndEndModal';
import { useScreenWakeLock } from './driverTypes';
import { useDriverShiftEngine } from './useDriverShiftEngine';

export function DriverApp() {
  const { user, profile, loading, isAdmin, isApprovedDriver, signOut, refreshProfile } = useAuth();
  const { t } = useI18n();
  const [endModalOpen, setEndModalOpen] = useState(false);

  const authorized = Boolean(user && (isApprovedDriver || isAdmin));
  const weather = useMakatiWeather(authorized);

  const engine = useDriverShiftEngine({
    userId: user?.id ?? null,
    authorized,
    isAdmin,
  });

  const { wakeLockActive, reacquireWakeLock } = useScreenWakeLock(Boolean(engine.activeShift));

  // 1. Auth & Approval Gate
  if (loading || (authorized && engine.checkingShift)) {
    return <DriverLoadingScreen />;
  }

  if (!user) {
    return <DriverSignedOutGate />;
  }

  if (!isAdmin && profile?.status === 'pending') {
    return (
      <DriverPendingGate
        profile={profile}
        email={user.email}
        onRefresh={refreshProfile}
        onSignOut={signOut}
      />
    );
  }

  if (!authorized) {
    return <DriverRestrictedGate profile={profile} onSignOut={signOut} />;
  }

  const noticeBanner = engine.activeNotice ? (
    <div
      role="status"
      className="flex items-start justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-950/75 px-3.5 py-2.5 text-xs text-amber-100"
    >
      <div className="flex items-start gap-2 min-w-0">
        <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-bold uppercase tracking-wide text-amber-200">{engine.activeNotice.title}</p>
          {engine.activeNotice.body && (
            <p className="mt-0.5 leading-snug text-amber-100/90">{engine.activeNotice.body}</p>
          )}
        </div>
      </div>
      <button
        type="button"
        aria-label={t('Dismiss notice', 'Isara ang abiso')}
        onClick={engine.dismissNotice}
        className="shrink-0 rounded-full p-1 text-amber-300 hover:bg-amber-900/70"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  // 2. Pre-Shift Setup Card (no open `vehicles` shift for `user.id`)
  if (!engine.activeShift) {
    return (
      <div className="min-h-dvh bg-slate-950 text-slate-50 flex flex-col">
        <DriverTopChrome isAdmin={isAdmin} signedIn onSignOut={() => void signOut()} />
        {noticeBanner && <div className="mx-auto w-full max-w-lg px-4 pt-3">{noticeBanner}</div>}

        {engine.toast && (
          <div className="mx-auto w-full max-w-lg px-4 pt-3">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{engine.toast.message}</span>
            </div>
          </div>
        )}

        <PreShiftSetupCard
          routes={engine.routes}
          selectedRouteId={engine.selectedRouteId}
          onSelectRoute={engine.setSelectedRouteId}
          units={engine.units}
          unitsLoading={engine.unitsLoading}
          onRefreshUnits={() => void engine.refreshUnits()}
          bodyNumber={engine.bodyNumber}
          plateNumber={engine.plateNumber}
          onSelectUnit={engine.setUnitSelection}
          maxCapacity={engine.maxCapacity}
          onChangeMaxCapacity={engine.setMaxCapacity}
          gpsFix={engine.gpsFix}
          gpsError={engine.gpsError}
          gpsEnabled={engine.gpsEnabled}
          onEnableGps={engine.handleEnableGps}
          starting={engine.starting}
          startError={engine.startError}
          onStartShift={() => void engine.handleStartShift()}
          isAdmin={isAdmin}
        />
      </div>
    );
  }

  // 3. Active Shift Single-Screen Cockpit (Zero sub-menus while driving)
  const shift = engine.activeShift;
  const stopsVisitedCount = engine.stopChecklistRows.filter((r) => r.visited).length;

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-50 flex flex-col">
      <ActiveShiftHeader
        shift={shift}
        routeName={engine.activeRouteName}
        isAdmin={isAdmin}
        wakeLockActive={wakeLockActive}
        gpsFix={engine.gpsFix}
        publishAgeSeconds={engine.publishAgeSeconds}
        queuedFixCount={engine.queuedFixCount}
        audioMuted={engine.audioMuted}
        onToggleAudioMuted={engine.toggleAudioMuted}
        onRefreshAwakeAndGps={() => {
          void reacquireWakeLock();
          engine.handleEnableGps();
        }}
      />

      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-3.5 space-y-3.5 pb-8">
        {noticeBanner}
        {engine.toast && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              engine.toast.tone === 'success'
                ? 'border-emerald-500/50 bg-emerald-950/70 text-emerald-100'
                : engine.toast.tone === 'warning'
                  ? 'border-amber-500/50 bg-amber-950/70 text-amber-100'
                  : 'border-rose-500/50 bg-rose-950/70 text-rose-100'
            }`}
          >
            {engine.toast.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            )}
            <span className="leading-snug">{engine.toast.message}</span>
          </div>
        )}

        {(engine.gpsError || engine.telemetryError) && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            <span className="leading-snug">{engine.gpsError || engine.telemetryError}</span>
            <button
              type="button"
              onClick={engine.handleEnableGps}
              className="shrink-0 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950"
            >
              {t('Enable GPS', 'GPS')}
            </button>
          </div>
        )}

        <SpeedometerAndControls
          speedKph={engine.currentSpeedKph}
          safetyScore={engine.safetyScore}
          overspeedCount={engine.overspeedCount}
          passengerCount={shift.passenger_count}
          maxCapacity={shift.max_capacity}
          gpsFix={engine.gpsFix}
          broadcastLocationLabel={engine.broadcastLocationLabel}
          headingLabel={engine.headingLabel}
          shiftElapsedLabel={engine.shiftElapsedLabel}
          shiftDistanceKm={engine.shiftDistanceKm}
          shiftPeakSpeedKph={engine.shiftPeakSpeedKph}
          stopsVisitedCount={stopsVisitedCount}
          totalStopsCount={engine.stopChecklistRows.length}
          weather={weather}
          updatingOccupancy={engine.updatingOccupancy}
          onChangeOccupancy={(n) => void engine.handleChangeOccupancy(n)}
          dispatchingIncident={engine.dispatchingIncident}
          onDispatchIncident={(kind) => void engine.handleDispatchIncident(kind)}
        />

        <StopChecklistAndEndModal
          routeName={engine.activeRouteName}
          stops={engine.stopChecklistRows}
          weakGpsNearNextStop={engine.weakGpsNearNextStop}
          endingShift={engine.endingShift}
          endModalOpen={endModalOpen}
          onOpenEndModal={() => setEndModalOpen(true)}
          onCloseEndModal={() => setEndModalOpen(false)}
          onConfirmEndShift={() => {
            setEndModalOpen(false);
            void engine.handleConfirmEndShift();
          }}
          onReportBreakdownInstead={() => {
            setEndModalOpen(false);
            void engine.handleDispatchIncident('breakdown');
          }}
        />
      </main>
    </div>
  );
}

export default DriverApp;
