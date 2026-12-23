import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../core/i18n';
import { supabase } from '../core/supabase';
import { fetchTransitCatalog, useBrowserGps } from '../core/transitStore';
import type { GpsFix, RouteRecord, StopRecord } from '../core/types';
import {
  endDriverShift,
  fetchActiveDriverShift,
  fetchAvailableFleetUnits,
  startDriverShift,
  updateVehicleOccupancy,
} from './driverService';
import { dispatchDriverIncident, fetchShiftSpeedDeductions } from './driverTelemetryService';
import type { ActiveDriverShift, AvailableFleetUnit, DriverToast } from './driverTypes';
import {
  clearSavedVisitedStops,
  readSavedVisitedStops,
  useShiftTelemetry,
} from './useShiftTelemetry';
import { pruneTelemetryQueue } from './telemetryQueue';

export function useDriverShiftEngine(params: {
  userId: string | null;
  authorized: boolean;
  isAdmin: boolean;
}) {
  const { userId, authorized, isAdmin } = params;
  const { t } = useI18n();

  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [stops, setStops] = useState<StopRecord[]>([]);
  const [units, setUnits] = useState<AvailableFleetUnit[]>([]);
  const [unitsLoading, setUnitsLoading] = useState(false);

  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [bodyNumber, setBodyNumber] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [maxCapacity, setMaxCapacity] = useState(22);

  const [activeShift, setActiveShift] = useState<ActiveDriverShift | null>(null);
  const [checkingShift, setCheckingShift] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [endingShift, setEndingShift] = useState(false);
  const [updatingOccupancy, setUpdatingOccupancy] = useState(false);
  const [dispatchingIncident, setDispatchingIncident] = useState<'accident' | 'breakdown' | null>(null);

  const [gpsEnabled, setGpsEnabled] = useState(true);
  const [visitedStopIds, setVisitedStopIds] = useState<string[]>([]);
  const [shiftDeductions, setShiftDeductions] = useState(0);
  const [overspeedCount, setOverspeedCount] = useState(0);
  const [toast, setToast] = useState<DriverToast | null>(null);
  const [serviceNotice, setServiceNotice] = useState<{
    id: string;
    notice_type: string;
    title: string;
    body: string | null;
  } | null>(null);
  const [dismissedNoticeId, setDismissedNoticeId] = useState<string | null>(null);
  const [audioMuted, setAudioMuted] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ejeephero_driver_audio_muted_v1') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!authorized) {
      setServiceNotice(null);
      return;
    }
    let alive = true;
    const refreshNotices = async () => {
      try {
        const { data } = await supabase
          .from('service_notices')
          .select('id, notice_type, title, body')
          .is('cancelled_at', null)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(1);
        if (!alive) return;
        if (Array.isArray(data) && data.length > 0) {
          setServiceNotice(data[0] as { id: string; notice_type: string; title: string; body: string | null });
        } else {
          setServiceNotice(null);
        }
      } catch {
        // Optional notice fetch
      }
    };
    void refreshNotices();
    const timer = window.setInterval(() => void refreshNotices(), 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [authorized]);

  const pendingOccupancyRef = useRef<number | null>(null);
  const occupancyFlushTimerRef = useRef<number | null>(null);
  const occupancyInFlightRef = useRef(false);
  const activeShiftRef = useRef<ActiveDriverShift | null>(null);
  activeShiftRef.current = activeShift;

  const toggleAudioMuted = useCallback(() => {
    setAudioMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ejeephero_driver_audio_muted_v1', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const gps = useBrowserGps(authorized && gpsEnabled);
  const latestFixRef = useRef<GpsFix | null>(null);
  latestFixRef.current = gps.fix;

  const showToast = useCallback((tone: DriverToast['tone'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToast({ id, tone, message });
    window.setTimeout(() => setToast((curr) => (curr?.id === id ? null : curr)), 5_000);
  }, []);

  const syncDeductionsFromServer = useCallback(() => {
    const shiftId = activeShiftRef.current?.id;
    if (!userId || !shiftId) return;
    void fetchShiftSpeedDeductions(userId, shiftId).then((deductions) => {
      if (activeShiftRef.current?.id !== shiftId) return;
      setShiftDeductions(deductions);
      setOverspeedCount(Math.round(deductions / 5));
    });
  }, [userId]);

  const telemetry = useShiftTelemetry({
    userId,
    activeShift,
    selectedRouteId,
    stops,
    gpsFix: gps.fix,
    visitedStopIds,
    setVisitedStopIds,
    audioMuted,
    onSyncDeductions: syncDeductionsFromServer,
    onRequestGpsRefresh: gps.requestOnce,
    showToast,
  });

  const refreshUnits = useCallback(async () => {
    if (!authorized || !userId) return;
    setUnitsLoading(true);
    try {
      const list = await fetchAvailableFleetUnits(userId);
      setUnits(list);
      const firstOpen = list.find((u) => !u.in_use_elsewhere) ?? list[0];
      if (firstOpen) {
        setBodyNumber((prev) => prev || firstOpen.body_number);
        setPlateNumber((prev) => prev || firstOpen.plate_number);
      }
    } finally {
      setUnitsLoading(false);
    }
  }, [authorized, userId]);

  useEffect(() => {
    if (!authorized || !userId) {
      setActiveShift(null);
      return;
    }
    let cancelled = false;
    setCheckingShift(true);
    void Promise.all([
      fetchTransitCatalog().catch(() => null),
      fetchActiveDriverShift(userId).catch(() => null),
    ]).then(async ([catalog, existingShift]) => {
      if (cancelled) return;
      if (catalog) {
        const activeRoutes = catalog.routes.filter((r) => !r.is_coming_soon);
        const list = activeRoutes.length > 0 ? activeRoutes : catalog.routes;
        setRoutes(list);
        setStops(catalog.stops);
        if (list[0]) setSelectedRouteId((prev) => prev || list[0].id);
      }
      if (existingShift) {
        setActiveShift(existingShift);
        setSelectedRouteId(existingShift.route_id);
        setBodyNumber(existingShift.body_number);
        setPlateNumber(existingShift.plate_number);
        setMaxCapacity(existingShift.max_capacity);
        setVisitedStopIds(readSavedVisitedStops(existingShift.id));
        const deductions = await fetchShiftSpeedDeductions(userId, existingShift.id);
        if (!cancelled) {
          setShiftDeductions(deductions);
          setOverspeedCount(Math.round(deductions / 5));
        }
      } else {
        void refreshUnits();
      }
      setCheckingShift(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authorized, userId, refreshUnits]);

  useEffect(() => {
    return () => {
      if (occupancyFlushTimerRef.current !== null) {
        window.clearTimeout(occupancyFlushTimerRef.current);
        occupancyFlushTimerRef.current = null;
      }
    };
  }, []);

  const handleEnableGps = useCallback(() => {
    setGpsEnabled(true);
    gps.requestOnce();
  }, [gps]);

  const handleStartShift = useCallback(async () => {
    if (!userId || !selectedRouteId) return;
    setStartError(null);
    setStarting(true);
    try {
      const shift = await startDriverShift({
        driverId: userId,
        routeId: selectedRouteId,
        bodyNumber,
        plateNumber,
        maxCapacity,
        isAdmin,
      });
      setActiveShift(shift);
      setVisitedStopIds([]);
      setShiftDeductions(0);
      setOverspeedCount(0);
      setGpsEnabled(true);
      gps.requestOnce();
      showToast('success', t('Shift started. Live GPS telemetry is active.', 'Nagsimula na ang biyahe. Aktibo ang live GPS.'));
    } catch (err) {
      setStartError(err instanceof Error ? err.message : t('Unable to start shift.', 'Hindi masimulan ang biyahe.'));
    } finally {
      setStarting(false);
    }
  }, [userId, selectedRouteId, bodyNumber, plateNumber, maxCapacity, isAdmin, gps, showToast, t]);

  const flushOccupancy = useCallback(async () => {
    if (occupancyInFlightRef.current) return;
    const shift = activeShiftRef.current;
    const target = pendingOccupancyRef.current;
    if (!shift || target === null) return;
    pendingOccupancyRef.current = null;
    occupancyInFlightRef.current = true;
    setUpdatingOccupancy(true);
    try {
      await updateVehicleOccupancy(shift.id, target);
    } catch {
      showToast('warning', t('Could not sync passenger count.', 'Hindi nai-save ang bilang ng pasahero.'));
    } finally {
      occupancyInFlightRef.current = false;
      if (pendingOccupancyRef.current !== null && activeShiftRef.current) {
        void flushOccupancy();
      } else {
        setUpdatingOccupancy(false);
      }
    }
  }, [showToast, t]);

  // Optimistically accept every rapid + / - tap and coalesce network syncs (300ms debounce).
  const handleChangeOccupancy = useCallback(
    (nextCount: number) => {
      const shift = activeShiftRef.current;
      if (!shift) return;
      const clamped = Math.max(0, Math.min(shift.max_capacity, nextCount));
      setActiveShift((curr) => (curr ? { ...curr, passenger_count: clamped } : curr));
      pendingOccupancyRef.current = clamped;
      if (occupancyFlushTimerRef.current !== null) {
        window.clearTimeout(occupancyFlushTimerRef.current);
      }
      occupancyFlushTimerRef.current = window.setTimeout(() => {
        occupancyFlushTimerRef.current = null;
        void flushOccupancy();
      }, 300);
    },
    [flushOccupancy],
  );

  const handleDispatchIncident = useCallback(
    async (incidentType: 'accident' | 'breakdown') => {
      if (!activeShift || dispatchingIncident) return;
      setDispatchingIncident(incidentType);
      try {
        const res = await dispatchDriverIncident({ incidentType, shift: activeShift, fix: latestFixRef.current });
        const label =
          incidentType === 'accident'
            ? t('Accident alert sent to e-Sakay Supervisor.', 'Naipadala ang ulat ng aksidente sa Superbisor.')
            : t('Breakdown alert sent to e-Sakay Supervisor.', 'Naipadala ang ulat ng sira sa Superbisor.');
        showToast('success', res.viaFallback ? `${label} (Indoor fallback)` : label);
      } catch (err) {
        showToast('danger', err instanceof Error ? err.message : t('Incident dispatch failed.', 'Hindi naipadala ang ulat.'));
      } finally {
        setDispatchingIncident(null);
      }
    },
    [activeShift, dispatchingIncident, showToast, t],
  );

  const handleConfirmEndShift = useCallback(async () => {
    if (!activeShift || endingShift) return;
    setEndingShift(true);
    const endedId = activeShift.id;
    try {
      await endDriverShift(endedId);
      clearSavedVisitedStops(endedId);
      pruneTelemetryQueue((item) => item.vehicleId !== endedId);
      pendingOccupancyRef.current = null;
      if (occupancyFlushTimerRef.current !== null) {
        window.clearTimeout(occupancyFlushTimerRef.current);
        occupancyFlushTimerRef.current = null;
      }
      setActiveShift(null);
      setVisitedStopIds([]);
      showToast('success', t('Shift ended cleanly.', 'Natapos nang maayos ang biyahe.'));
      void refreshUnits();
    } catch (err) {
      showToast('danger', err instanceof Error ? err.message : t('Could not end shift.', 'Hindi matapos ang biyahe.'));
    } finally {
      setEndingShift(false);
    }
  }, [activeShift, endingShift, refreshUnits, showToast, t]);

  const setUnitSelection = useCallback((body: string, plate: string) => {
    setBodyNumber(body);
    setPlateNumber(plate);
  }, []);

  const activeRouteName =
    routes.find((r) => r.id === (activeShift?.route_id || selectedRouteId))?.name || 'Makati Route 1';

  const activeNotice =
    serviceNotice && serviceNotice.id !== dismissedNoticeId ? serviceNotice : null;
  const dismissNotice = useCallback(() => {
    setDismissedNoticeId(serviceNotice?.id ?? null);
  }, [serviceNotice?.id]);

  return {
    routes, units, unitsLoading, selectedRouteId, setSelectedRouteId, bodyNumber, plateNumber,
    setUnitSelection, maxCapacity, setMaxCapacity, activeShift, activeRouteName, checkingShift,
    starting, startError, endingShift, updatingOccupancy, dispatchingIncident, gpsEnabled,
    gpsFix: gps.fix, gpsError: gps.error, publishAgeSeconds: telemetry.publishAgeSeconds,
    telemetryError: telemetry.telemetryError, currentSpeedKph: telemetry.currentSpeedKph,
    queuedFixCount: telemetry.queuedFixCount,
    shiftDistanceKm: telemetry.shiftDistanceKm,
    shiftPeakSpeedKph: telemetry.shiftPeakSpeedKph,
    shiftElapsedLabel: telemetry.shiftElapsedLabel,
    audioMuted,
    toggleAudioMuted,
    safetyScore: Math.max(0, 100 - shiftDeductions), overspeedCount,
    stopChecklistRows: telemetry.stopChecklistRows,
    weakGpsNearNextStop: telemetry.weakGpsNearNextStop,
    broadcastLocationLabel: telemetry.broadcastLocationLabel,
    headingLabel: telemetry.headingLabel,
    activeNotice,
    dismissNotice,
    toast, refreshUnits, handleEnableGps,
    handleStartShift, handleChangeOccupancy, handleDispatchIncident, handleConfirmEndShift,
  };
}
