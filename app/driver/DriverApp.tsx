import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Megaphone, X } from 'lucide-react';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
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
      className="flex items-start justify-between gap-2 rounded-xl border border-amber-500/45 bg-amber-50 pl-3 pr-1 text-xs text-amber-900 dark:bg-amber-950/75 dark:text-amber-100"
    >
      <div className="flex min-w-0 items-start gap-2 py-2.5">
        <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5 break-words">
          <p className="font-bold leading-snug">{engine.activeNotice.title}</p>
          {engine.activeNotice.body && engine.activeNotice.body !== engine.activeNotice.title && (
            <p className="font-medium leading-snug text-amber-800/90 dark:text-amber-200/90">
              {engine.activeNotice.body}
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        aria-label={t('Dismiss notice', 'Isara')}
        onClick={engine.dismissNotice}
        className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-lg text-amber-700 transition hover:bg-amber-200/70 active:scale-[0.97] dark:text-amber-300 dark:hover:bg-amber-900/70"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  // 2. Pre-Shift Setup Card (no open `vehicles` shift for `user.id`)
  if (!engine.activeShift) {
    return (
      <div className="flex min-h-dvh flex-col bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-50">
        <DriverTopChrome isAdmin={isAdmin} signedIn onSignOut={() => void signOut()} />
        {noticeBanner && <div className="mx-auto w-full max-w-lg px-3 pt-3">{noticeBanner}</div>}

        {engine.toast && (
          <div className="mx-auto w-full max-w-lg px-3 pt-3">
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span className="truncate">{engine.toast.message}</span>
            </div>
          </div>
        )}

        <PreShiftSetupCard
          routes={engine.routes}
          selectedRouteId={engine.selectedRouteId}
          onSelectRoute={engine.setSelectedRouteId}
          selectedRouteStopCount={engine.selectedRouteStopCount}
          selectedRouteHours={engine.selectedRouteHours}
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
  const nextStopIdx = engine.stopChecklistRows.findIndex((r) => r.isNextRequired);
  const nextStop = nextStopIdx >= 0 ? engine.stopChecklistRows[nextStopIdx] : null;
  const nextStopNumber = nextStop
    ? normalizeDisplayStopNumber(nextStop, nextStopIdx, engine.stopChecklistRows)
    : null;

  return (
    <div className="flex min-h-dvh flex-col bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-50">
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

      <main className="mx-auto w-full max-w-lg flex-1 space-y-3 px-3 py-3 pb-6">
        {noticeBanner}
        {engine.toast && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
              engine.toast.tone === 'success'
                ? 'border-emerald-500/45 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-100'
                : engine.toast.tone === 'warning'
                  ? 'border-amber-500/45 bg-amber-50 text-amber-900 dark:bg-amber-950/70 dark:text-amber-100'
                  : 'border-rose-500/45 bg-rose-50 text-rose-800 dark:bg-rose-950/70 dark:text-rose-100'
            }`}
          >
            {engine.toast.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            )}
            <span className="truncate">{engine.toast.message}</span>
          </div>
        )}

        {(engine.gpsError || engine.telemetryError) && (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-500/45 bg-amber-50 py-1.5 pl-3 pr-1.5 text-xs font-bold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <span className="min-w-0 break-words py-1.5 leading-snug">{engine.gpsError || engine.telemetryError}</span>
            <button
              type="button"
              onClick={engine.handleEnableGps}
              className="min-h-11 shrink-0 touch-manipulation rounded-lg bg-amber-400 px-3 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 active:scale-[0.97]"
            >
              {t('GPS', 'GPS')}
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
          nextStop={nextStop}
          nextStopNumber={nextStopNumber}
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
