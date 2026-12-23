import { useTranslation } from 'react-i18next';
import { useIsFocused } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Linking, Platform, Vibration, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import LeafletMap, { type LeafletMapRef } from '../../components/LeafletMap';
import PassengerStopGuide from '../../components/PassengerStopGuide';
import { passengerStyles as s, PassengerSelect } from '../../components/PassengerUI';
import WalkingDirectionsPanel from '../../components/WalkingDirectionsPanel';
import { FormScrollView, triggerHaptic } from '../../components/AppUI';
import { useLocation } from '../../contexts/LocationContext';
import { useNetwork } from '../../contexts/NetworkContext';
import { useAuth } from '../../contexts/AuthContext';
import { usePassengerJourney } from '../../contexts/PassengerJourneyContext';
import { type TerminalData, type VehicleData } from '../../services/offlineTransitService';
import { loadLoadingZones, loadPassengerFareData } from '../../services/passengerDataService';
import { quotePassengerFare, validFareMatrix, verifiedRideDistance } from '../../services/passengerFare';
import { DESTINATION_RADIUS_METERS, STOP_SEARCH_METERS, atPassengerDestination, passengerPlanRide } from '../../services/passengerTrip';
import { distanceMeters, evaluateBoardingLocation, outsideLoadingZone, trackNoLoadingWait, type LoadingZone, type NoLoadingWait } from '../../services/passengerSafety';
import { getWalkingDirections, type WalkingRoute } from '../../services/walkingDirections';
import PassengerDestinationSearch from '../../components/PassengerDestinationSearch';
import PassengerRouteRow from '../../components/PassengerRouteRow';
import TransitBottomSheet, { type SheetSnap } from '../../components/TransitBottomSheet';
import SegmentedControl from '../../components/SegmentedControl';
import Life360UnitCard from '../../components/Life360UnitCard';
import { type PassengerPlace } from '../../services/passengerPlaces';
import {
  evaluateRideAlert,
  findNextApproachingUnit,
  RIDE_ALERT_THRESHOLDS,
  type ApproachingUnit,
  type OccupancyStatus,
  type RideAlertTarget,
  type RideAlertThreshold,
} from '../../services/rideAlert';
import { locationDescription, locationQuality, telemetryFix, vehicleTelemetryReadout, type MeasuredFix } from '../../services/locationQuality';
import {
  appendLiveTrail,
  ESAKAY_OPERATIONS,
  formatRelativeAge,
  movementKind,
  nearestPlaceLabel,
  speedPinColor,
  speedSeverity,
  updatePeakSpeed,
} from '../../services/life360Telemetry';
import { rideLeg, selectJourneyStop, confirmedPassengerUse, permitsPassengerUse, passengerStopOptions, passengerUseLabel } from '../../services/routeMap';
import { Colors, glassBackdrop } from '../../constants/theme';
import { useAppTheme } from '../../contexts/ThemeContext';
import { manilaDateKey } from '../../utils/reportingPeriod';
import { passengerMapOverview } from '../../services/passengerMapOverview';
import { activeServiceNotices, loadActiveServiceNotices, type ServiceNotice } from '../../services/serviceNotices';
import { arrivalForRoute } from '../../../supabase/functions/herobot-chat/arrival';
import {
  loadSavedPlaces,
  recordRecentDestination,
  saveSavedPlaces,
  toggleFavoriteStop,
  type FavoriteStopLabel,
  type SavedPlacesState,
} from '../../services/savedPlaces';

export default function PassengerHomeScreen({ route, navigation }: any) {
  const { t, i18n } = useTranslation();
  const { colors } = useAppTheme();
  const focused = useIsFocused();
  const { fix, quality, errorMsg, foreground, now: locationNow, enableLocation } = useLocation();
  const { isConnected } = useNetwork();
  const { user, getAccessToken } = useAuth();
  const { unit, setUnit, destination, setDestination, place, setPlace, vehicles, vehicleRouteIds, vehicleError, nearby, endRide, selectedRouteId, fleetRouteId, setSelectedRouteId, boardingStop, setBoardingStop, alightingStop, setRideStops, walkingRoutes, transit, refreshTransit, walk, showWalk, getJourneyVersion } = usePassengerJourney();
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const map = useRef<LeafletMapRef>(null);
  const { width, height } = useWindowDimensions();
  const pendingPlace = useRef<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const stops = transit.terminals;
  const routes = transit.routes;
  const [inspectedStop, setInspectedStop] = useState<TerminalData | null>(null);
  const [landmarkId, setLandmarkId] = useState<string | null>(null);
  const [pinListOpen, setPinListOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<'guide' | 'line' | 'stops'>('guide');
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('peek');
  const [canvasHeight, setCanvasHeight] = useState(0);
  const [directionFilter, setDirectionFilter] = useState<'all' | 'outbound' | 'inbound'>('all');
  const [alertThreshold, setAlertThreshold] = useState<RideAlertThreshold>(3);
  const [alertWatch, setAlertWatch] = useState<RideAlertTarget | null>(null);
  const [alertBanner, setAlertBanner] = useState<{ stopName: string; unit: ApproachingUnit } | null>(null);
  const alertedVehicleIds = useRef<Set<string>>(new Set());
  const locatedStops = useMemo(() => stops.filter(t => !selectedRouteId || t.route_id === selectedRouteId), [stops, selectedRouteId]);
  const overview = useMemo(() => passengerMapOverview(routes, locatedStops, selectedRouteId), [routes, locatedStops, selectedRouteId]);
  const landmark = overview?.landmarks.find(p => p.id === landmarkId);
  const searchScope = useMemo(() => ({ routes, stops, selectedRouteId }), [routes, stops, selectedRouteId]);
  const [boardingOpen, setBoardingOpen] = useState(false);
  const [selected, setSelected] = useState<VehicleData | null>(null);
  const [followingUnitId, setFollowingUnitId] = useState<string | null>(null);
  const trailsRef = useRef<Map<string, MeasuredFix[]>>(new Map());
  const peaksRef = useRef<Map<string, number>>(new Map());
  const userPeakRef = useRef<number | null>(null);
  const [zones, setZones] = useState<LoadingZone[]>([]);
  const [serviceNotices, setServiceNotices] = useState<ServiceNotice[]>([]);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlacesState>({ favorites: [], recents: [] });
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let active = true;
    void loadSavedPlaces(user?.id).then(data => { if (active) setSavedPlaces(data); });
    return () => { active = false; };
  }, [user?.id]);
  const [zonesLoading, setZonesLoading] = useState(false);
  const [zonesError, setZonesError] = useState(false);
  const zoneRequest = useRef(0);
  const [walkingBusy, setWalkingBusy] = useState(false);
  const [walkingError, setWalkingError] = useState('');
  const [destinationWalks, setDestinationWalks] = useState<Record<string, WalkingRoute>>({});
  const walkingRequest = useRef(0);
  useEffect(() => {
    walkingRequest.current++;
    setWalkingBusy(false); setWalkingError(''); setDestinationWalks({});
    return () => { walkingRequest.current++; };
  }, [user?.id, selectedRouteId, boardingStop?.id, alightingStop?.id, place?.id, transit.syncedAt]);

  useEffect(() => {
    if (route?.params?.showStopGuide) {
      setBoardingOpen(true);
    }
  }, [route?.params?.showStopGuide]);

  const refreshZones = async () => {
    const request = ++zoneRequest.current;
    setZonesLoading(true);
    setZonesError(false);
    try {
      const [data] = await Promise.all([loadLoadingZones(), refreshTransit()]);
      if (request === zoneRequest.current) setZones(data);
    } catch {
      if (request === zoneRequest.current) setZonesError(true);
    } finally {
      if (request === zoneRequest.current) setZonesLoading(false);
    }
  };

  useEffect(() => {
    const request = ++zoneRequest.current;
    let active = true;
    setZonesLoading(true);
    loadLoadingZones()
      .then((data) => {
        if (active && request === zoneRequest.current) {
          setZones(data);
          setZonesError(false);
        }
      })
      .catch(() => {
        if (active && request === zoneRequest.current) setZonesError(true);
      })
      .finally(() => {
        if (active && request === zoneRequest.current) setZonesLoading(false);
      });
    loadActiveServiceNotices()
      .then(items => { if (active) setServiceNotices(items); })
      .catch(() => { if (active) setServiceNotices([]); });
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => {
      active = false;
      zoneRequest.current++;
      clearInterval(timer);
    };
  }, [isConnected]);

  const routeStops = useMemo(() => stops.filter(t => (!selectedRouteId || t.route_id === selectedRouteId) && confirmedPassengerUse(t))
    .sort((a, b) => a.sequence_order - b.sequence_order), [stops, selectedRouteId]);
  const boardingOptions = passengerStopOptions(routeStops, 'board', alightingStop);
  const alightingOptions = passengerStopOptions(routeStops, 'alight', boardingStop);
  const boarding = evaluateBoardingLocation(foreground && !errorMsg ? fix : null, zonesError ? [] : zones, locationNow, routeStops, t);
  const focusedFix = focused && foreground && !errorMsg ? fix : null;
  const restrictedZone = boarding.kind === 'prohibited' ? boarding.zone ?? null : null;
  const waiting = useRef<NoLoadingWait | null>(null);
  const [warningZoneId, setWarningZoneId] = useState<string | null>(null);
  const notifiedZones = useRef(new Map<string, LoadingZone>());
  useEffect(() => {
    waiting.current = trackNoLoadingWait(waiting.current, restrictedZone, unit ? null : focusedFix, locationNow);
    for (const [id, zone] of notifiedZones.current) {
      if (outsideLoadingZone(zone, focusedFix, locationNow)) notifiedZones.current.delete(id);
    }
    setWarningZoneId(waiting.current?.waiting ? waiting.current.zoneId : null);
    if (!waiting.current?.waiting || !restrictedZone || notifiedZones.current.has(restrictedZone.id)) return;
    notifiedZones.current.set(restrictedZone.id, restrictedZone);
    if (Platform.OS !== 'web') Vibration.vibrate([0, 150, 100, 150]);
  }, [restrictedZone, focusedFix, locationNow, unit]);
  const waitingWarning = !!(focusedFix && !unit && restrictedZone && warningZoneId === restrictedZone.id);

  const activeStop = routeStops.find(stop => stop.id === inspectedStop?.id) ?? null;
  const stopBadgeCode = boardingStop && permitsPassengerUse(boardingStop, 'board') ? t('passenger.home.boardingConfirmed') : t('passenger.home.noBoarding');
  const routeName = (id?: string) => routes.find(item => item.id === id)?.name || t('passenger.home.routeUnavailable');

  const allModeVehicles = isConnected ? vehicles : [];
  const displayed = fleetRouteId
    ? allModeVehicles.filter((v) => v.route_id === fleetRouteId)
    : allModeVehicles;
  const referencePlaces = useMemo(
    () => [
      ...routeStops.map(stop => ({ name: stop.name, latitude: stop.latitude, longitude: stop.longitude })),
      ...(overview?.landmarks ?? []).map(pin => ({ name: pin.name, latitude: pin.point.latitude, longitude: pin.point.longitude })),
    ],
    [routeStops, overview],
  );
  useEffect(() => {
    const activeIds = new Set<string>();
    for (const veh of allModeVehicles) {
      if (veh.is_sample) continue;
      activeIds.add(veh.vehicle_id);
      const fixRow = telemetryFix({ ...veh, captured_at: veh.recorded_at });
      const prevTrail = trailsRef.current.get(veh.vehicle_id) ?? [];
      const nextTrail = appendLiveTrail(prevTrail, fixRow, now);
      if (nextTrail.length) trailsRef.current.set(veh.vehicle_id, nextTrail);
      if (locationQuality(fixRow, now) === 'live') {
        const nextPeak = updatePeakSpeed(peaksRef.current.get(veh.vehicle_id), fixRow.speed);
        if (nextPeak != null) peaksRef.current.set(veh.vehicle_id, nextPeak);
      }
    }
    for (const id of [...trailsRef.current.keys()]) {
      if (!activeIds.has(id)) {
        trailsRef.current.delete(id);
        peaksRef.current.delete(id);
      }
    }
  }, [allModeVehicles, now]);
  const followedVehicle = followingUnitId
    ? allModeVehicles.find(v => v.vehicle_id === followingUnitId && !v.is_sample) || null
    : null;
  useEffect(() => {
    if (!followedVehicle) return;
    map.current?.centerOn(followedVehicle.latitude, followedVehicle.longitude, 17);
  }, [followedVehicle?.vehicle_id, followedVehicle?.latitude, followedVehicle?.longitude]);
  const currentSelected = selected
    ? displayed.find((v) => v.vehicle_id === selected.vehicle_id) || null
    : null;
  const tracked = unit || (selected && vehicleRouteIds.has(selected.route_id) ? selected : null);
  const trackedPosition = tracked ? allModeVehicles.find(vehicle => vehicle.vehicle_id === tracked.vehicle_id) || null : null;
  const trackedId = tracked?.vehicle_id ?? null;
  const trackedTrail = trackedId ? trailsRef.current.get(trackedId) ?? [] : [];
  const trackedPeakSpeed = trackedId ? peaksRef.current.get(trackedId) ?? null : null;
  const trackedFix = trackedPosition ? telemetryFix({ ...trackedPosition, captured_at: trackedPosition.recorded_at }) : null;
  const trackedQualityRaw = trackedFix ? locationQuality(trackedFix, now) : 'unavailable';
  const trackedGpsQuality: 'live' | 'weak' | 'unavailable' =
    trackedQualityRaw === 'live' ? 'live' : trackedQualityRaw === 'weak' ? 'weak' : 'unavailable';
  const trackedNearPlace = trackedPosition ? nearestPlaceLabel(trackedPosition, referencePlaces) : null;
  const telemetry = vehicleTelemetryReadout(trackedPosition, now, t);
  const etaRoute = boardingStop ? routes.find(r => r.id === boardingStop.route_id) : undefined;
  const etaFixes = useMemo(
    () =>
      allModeVehicles
        .filter((v): v is VehicleData & { recorded_at: string } => typeof v.recorded_at === 'string')
        .map(v => ({
          latitude: v.latitude,
          longitude: v.longitude,
          route_id: v.route_id,
          recorded_at: v.recorded_at,
          accuracy: v.accuracy ?? null,
          speed: v.speed,
          heading: v.heading,
        })),
    [allModeVehicles],
  );
  const eta = etaRoute && boardingStop && !unit ? arrivalForRoute(etaRoute, etaFixes, now)(boardingStop) : null;
  const approachAlerted = useRef<string | null>(null);
  useEffect(() => {
    if (!eta || eta.minutes > 2 || !boardingStop || approachAlerted.current === boardingStop.id) return;
    approachAlerted.current = boardingStop.id;
    if (Platform.OS !== 'web') Vibration.vibrate([0, 300, 150, 300]);
  }, [eta?.minutes, boardingStop?.id]);
  const etaLine = boardingStop && !unit ? <View style={[s.section, { marginHorizontal: 16, marginTop: 12 }]}>
    <Text accessibilityLiveRegion="polite" style={s.label}>{eta
      ? t('passenger.home.etaMinutes', { minutes: eta.minutes, stop: boardingStop.name })
      : t('passenger.home.etaUnavailable', { stop: boardingStop.name })}</Text>
    {eta && eta.minutes <= 2 && <Text accessibilityRole="alert" style={s.body}>{t('passenger.home.etaApproaching')}</Text>}
  </View> : null;
  const occupancyText = trackedPosition?.status
    ? trackedPosition.passenger_count != null && trackedPosition.max_capacity != null
      ? `${trackedPosition.status} (${trackedPosition.passenger_count}/${trackedPosition.max_capacity})`
      : trackedPosition.status
    : null;
  const occupancyTone: 'good' | 'warn' | 'full' | 'none' =
    trackedPosition?.status === 'Puno'
      ? 'full'
      : trackedPosition?.status === 'Sakto'
        ? 'warn'
        : trackedPosition?.status
          ? 'good'
          : 'none';
  const shareTrackedViaSms = () => {
    if (!tracked) return;
    const label = [tracked.body_number, tracked.plate_number].filter(Boolean).join(' · ') || t('passenger.home.selectedVehicle');
    const rName = routeName(tracked.route_id);
    const speedStr = telemetry.speed == null ? t('passenger.home.speedUnavailable') : `${Math.round(telemetry.speed)} km/h`;
    const body = t('passenger.life360.shareUnitBody', { unit: label, route: rName, speed: speedStr });
    void Linking.openURL(`sms:?body=${encodeURIComponent(body)}`);
  };
  const trackingCard = tracked && (
    <Life360UnitCard
      unitLabel={tracked.body_number || tracked.plate_number || t('passenger.home.selectedVehicle')}
      plateNumber={tracked.plate_number}
      routeLabel={routeName(tracked.route_id)}
      speedKph={telemetry.speed}
      peakSpeedKph={trackedPeakSpeed}
      isSpeeding={Boolean(trackedPosition?.isSpeeding)}
      occupancyText={occupancyText}
      occupancyTone={occupancyTone}
      gpsLabel={telemetry.gps}
      gpsQuality={trackedGpsQuality}
      accuracyMeters={trackedPosition?.accuracy ?? null}
      recordedAtMs={trackedFix?.timestamp ?? null}
      now={now}
      nearPlace={trackedNearPlace}
      following={followingUnitId === tracked.vehicle_id}
      linked={Boolean(unit && unit.vehicle_id === tracked.vehicle_id)}
      trailCount={trackedTrail.length}
      onLocate={trackedPosition ? () => {
        triggerHaptic('light');
        map.current?.centerOn(trackedPosition.latitude, trackedPosition.longitude, 17);
      } : undefined}
      onToggleFollow={trackedPosition && trackedId ? () => {
        triggerHaptic('light');
        setFollowingUnitId(prev => {
          const next = prev === trackedId ? null : trackedId;
          if (next) map.current?.centerOn(trackedPosition.latitude, trackedPosition.longitude, 17);
          return next;
        });
      } : undefined}
      onShareSms={shareTrackedViaSms}
      onClose={!unit ? () => {
        if (followingUnitId === tracked.vehicle_id) setFollowingUnitId(null);
        setSelected(null);
      } : undefined}
    />
  );
  const locationFresh = foreground && !errorMsg && quality === 'live';
  if (locationFresh && fix?.speed != null) {
    userPeakRef.current = updatePeakSpeed(userPeakRef.current, fix.speed);
  }
  const origin = locationFresh ? fix : null;
  const nearestStop = useMemo(() => {
    if (!origin) return null;
    let best: { stop: TerminalData; meters: number } | null = null;
    for (const stop of routeStops) {
      if (!permitsPassengerUse(stop, 'board')) continue;
      const d = distanceMeters(origin, stop);
      if (!best || d < best.meters) best = { stop, meters: d };
    }
    return best;
  }, [origin, routeStops]);
  const glanceStop = boardingStop || nearestStop?.stop || null;
  const glanceRoute = glanceStop ? routes.find(r => r.id === glanceStop.route_id) : undefined;
  const glanceEta = !unit && glanceStop && glanceRoute ? arrivalForRoute(glanceRoute, etaFixes, now)(glanceStop) : eta;
  const fallbackRouteId = selectedRouteId || routes[0]?.id || '';
  const firstBoardStop = useMemo(() => routeStops.find(s => permitsPassengerUse(s, 'board')) ?? null, [routeStops]);
  const nextTargetStop: RideAlertTarget | null = useMemo(() => {
    if (glanceStop) {
      return { id: glanceStop.id, name: glanceStop.name, routeId: glanceStop.route_id, latitude: glanceStop.latitude, longitude: glanceStop.longitude };
    }
    if (firstBoardStop) {
      return { id: firstBoardStop.id, name: firstBoardStop.name, routeId: firstBoardStop.route_id, latitude: firstBoardStop.latitude, longitude: firstBoardStop.longitude };
    }
    const pin = landmark ?? overview?.landmarks?.[0] ?? null;
    if (pin && fallbackRouteId) {
      return { id: `landmark:${pin.id}`, name: pin.name, routeId: fallbackRouteId, latitude: pin.point.latitude, longitude: pin.point.longitude, isLandmark: true };
    }
    return null;
  }, [glanceStop, firstBoardStop, landmark, overview, fallbackRouteId]);
  const nextTargetRoute = nextTargetStop ? routes.find(r => r.id === nextTargetStop.routeId) : undefined;
  const nextApproaching = useMemo(
    () => (!unit && nextTargetStop ? findNextApproachingUnit(nextTargetRoute, nextTargetStop, allModeVehicles, now) : null),
    [unit, nextTargetStop, nextTargetRoute, allModeVehicles, now],
  );
  const liveCountOnTarget = useMemo(
    () => (nextTargetStop ? allModeVehicles.filter(v => !v.is_sample && v.route_id === nextTargetStop.routeId).length : displayed.length),
    [nextTargetStop, allModeVehicles, displayed.length],
  );
  const activeWatchRoute = alertWatch ? routes.find(r => r.id === alertWatch.routeId) : undefined;
  const rideAlertEval = useMemo(
    () =>
      alertWatch && !unit
        ? evaluateRideAlert({
            route: activeWatchRoute,
            stop: alertWatch,
            vehicles: allModeVehicles,
            thresholdMinutes: alertThreshold,
            alertedVehicleIds: alertedVehicleIds.current,
            now,
          })
        : null,
    [alertWatch, unit, activeWatchRoute, allModeVehicles, alertThreshold, now],
  );
  useEffect(() => {
    if (!alertWatch || !rideAlertEval || rideAlertEval.status !== 'triggered') return;
    const triggered = rideAlertEval.triggeredUnit;
    if (alertedVehicleIds.current.has(triggered.vehicleId)) return;
    alertedVehicleIds.current.add(triggered.vehicleId);
    setAlertBanner({ stopName: alertWatch.name, unit: triggered });
    if (Platform.OS !== 'web') {
      Vibration.vibrate([0, 280, 120, 280]);
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const seatsText = triggered.occupancy
          ? triggered.passengerCount != null && triggered.maxCapacity != null
            ? `${triggered.occupancy} (${triggered.passengerCount}/${triggered.maxCapacity})`
            : triggered.occupancy
          : t('passenger.home.seatsUnknown');
        new Notification(
          t('passenger.home.alertTriggeredTitle', { unit: triggered.unitLabel, minutes: triggered.etaMinutes }),
          { body: t('passenger.home.alertTriggeredBody', { stop: alertWatch.name, seats: seatsText }) },
        );
      } catch {
        // Ignore browser notification restrictions; in-app banner stays visible.
      }
    }
  }, [alertWatch, rideAlertEval, t]);
  const toggleRideAlert = (target: RideAlertTarget) => {
    triggerHaptic('light');
    if (alertWatch?.id === target.id) {
      setAlertWatch(null);
      setAlertBanner(null);
      alertedVehicleIds.current.clear();
      return;
    }
    alertedVehicleIds.current.clear();
    setAlertBanner(null);
    setAlertWatch(target);
    if (Platform.OS === 'web' && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        void Notification.requestPermission?.();
      } catch {
        // Ignore permission dialog failure.
      }
    }
  };
  const selectAlertThreshold = (minutes: RideAlertThreshold) => {
    if (minutes === alertThreshold) return;
    triggerHaptic('light');
    alertedVehicleIds.current.clear();
    setAlertThreshold(minutes);
  };
  const occupancyPillStyle = (status: OccupancyStatus) =>
    status === 'Puno'
      ? { bg: Colors.dangerBg, text: Colors.primaryRed }
      : status === 'Sakto'
        ? { bg: Colors.warningBg, text: Colors.warning }
        : { bg: Colors.paleGreen, text: Colors.brandGreen };
  const atDestination = !!place && atPassengerDestination(origin, place);
  const trip = useMemo(() => place && transit.status === 'ready'
    ? passengerPlanRide(origin, place, routes, stops, { selectedRouteId, boardingStop, alightingStop }) : null,
  [origin, place, routes, stops, selectedRouteId, boardingStop, alightingStop, transit.status]);
  useEffect(() => {
    if (!place || pendingPlace.current !== place.id || !trip || unit || !origin || locationQuality(origin) !== 'live') return;
    pendingPlace.current = null;
    setRideStops(trip.boarding, trip.alighting);
  }, [trip, origin, place, unit, setRideStops]);
  const hasTrip = Boolean(trip);
  const [tripFare, setTripFare] = useState<{ catalog: typeof transit; owner: string | undefined; data: Awaited<ReturnType<typeof loadPassengerFareData>> | null } | null>(null);
  useEffect(() => {
    if (!hasTrip) return;
    let cancelled = false;
    const owner = user?.id;
    void loadPassengerFareData().then(
      data => { if (!cancelled) setTripFare({ catalog: transit, owner, data }); },
      () => { if (!cancelled) setTripFare({ catalog: transit, owner, data: null }); },
    );
    return () => { cancelled = true; };
  }, [hasTrip, transit, user?.id]);
  const fareRead = tripFare && tripFare.catalog === transit && tripFare.owner === user?.id ? tripFare : null;
  const fareDate = manilaDateKey(new Date(now));
  const rideKm = trip && fareRead?.data ? verifiedRideDistance(trip.boarding.id, trip.alighting.id, trip.route.id, fareRead.data.segments, stops) : null;
  const matrix = trip && fareRead?.data?.matrices.find(value => validFareMatrix(value, trip.route.id, fareDate));
  const fareQuote = trip && rideKm != null ? quotePassengerFare(rideKm, 'regular', trip.route, matrix, fareDate) : null;
  const tripApplied = trip && trip.boarding.id === boardingStop?.id && trip.alighting.id === alightingStop?.id;

  const chooseDestination = (stop: TerminalData) => {
    walkingRequest.current++; setWalkingBusy(false); setWalkingError('');
    triggerHaptic('light');
    setInspectedStop(stop);
    setLandmarkId(null);
    setManualOpen(true);
    setSheetTab('stops');
    setSheetSnap(prev => (prev === 'peek' ? 'half' : prev));
    setSelected(null);
  };

  const choosePlace = (value: PassengerPlace) => {
    pendingPlace.current = value.id;
    triggerHaptic('light');
    setPlace(value);
    setBoardingStop(null);
    setDestination(null);
    setInspectedStop(null);
    setLandmarkId(null);
    setManualOpen(false);
    setSheetTab('guide');
    setSheetSnap('half');
    setSelected(null);
    setSavedPlaces(prev => {
      const next = { ...prev, recents: recordRecentDestination(prev.recents, value) };
      void saveSavedPlaces(user?.id, next);
      return next;
    });
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const toggleStopFavorite = (stop: TerminalData, label: FavoriteStopLabel) => {
    triggerHaptic('light');
    setSavedPlaces(prev => {
      const next = { ...prev, favorites: toggleFavoriteStop(prev.favorites, stop, label) };
      void saveSavedPlaces(user?.id, next);
      return next;
    });
  };
  const selectVehicle = (vehicle: VehicleData) => {
    triggerHaptic('light');
    setLandmarkId(null);
    setInspectedStop(null);
    setSelected(vehicle);
    setSheetTab('guide');
    setSheetSnap(prev => (prev === 'closed' ? 'peek' : prev));
    map.current?.centerOn(vehicle.latitude, vehicle.longitude, 17);
  };

  const canBoardUnit = (vehicle: VehicleData) => boardingStop?.route_id === vehicle.route_id && permitsPassengerUse(boardingStop, 'board')
    && boarding.kind !== 'prohibited' && !vehicle.is_sample && nearby.some(item => item.vehicle_id === vehicle.vehicle_id);
  const boardUnit = (vehicle: VehicleData) => {
    if (!canBoardUnit(vehicle)) return;
    triggerHaptic('success');
    setUnit({
      vehicle_id: vehicle.vehicle_id,
      route_id: vehicle.route_id,
      body_number: vehicle.body_number,
      plate_number: vehicle.plate_number,
      source: 'confirmed',
    });
    setBoardingOpen(false);
  };

  const selectedRoute = routes.find(r => r.id === selectedRouteId);
  const selection = { selectedRouteId, boardingStop, alightingStop };
  const canChooseStop = (role: 'boarding' | 'alighting') => activeStop && selectJourneyStop(selection, activeStop, role, routes, stops) !== selection;
  const destinationCandidates = place && !atDestination && transit.status === 'ready' ? routeStops.filter(stop => selectJourneyStop(selection, stop, 'alighting', routes, stops) !== selection)
    .map(stop => ({ stop, distance: distanceMeters(stop, place) })).filter(item => item.distance <= STOP_SEARCH_METERS)
    .sort((a, b) => a.distance - b.distance).slice(0, 3) : [];
  const requestWalk = async (stop: TerminalData, toPlace = false) => {
    if (!permitsPassengerUse(stop, toPlace ? 'alight' : 'board')) return;
    const request = ++walkingRequest.current;
    const journeyVersion = getJourneyVersion();
    setWalkingError('');
    const origin = toPlace ? stop : fix;
    const target = toPlace ? place : stop;
    if (!origin || !target || (!toPlace && (!locationFresh || locationQuality(fix) !== 'live'))) {
      setWalkingError(t('passenger.home.locationNeeded'));
      return;
    }
    if (!isConnected) { setWalkingError(t('passenger.home.offlineWalk')); return; }
    setWalkingBusy(true);
    try {
      const token = await getAccessToken();
      if (request !== walkingRequest.current || journeyVersion !== getJourneyVersion()) return;
      if (!toPlace && locationQuality(fix) !== 'live') { setWalkingError(t('passenger.home.locationExpired')); return; }
      const result = await getWalkingDirections(origin, target, token);
      if (request !== walkingRequest.current || journeyVersion !== getJourneyVersion()) return;
      if (result.status !== 'available') { setWalkingError(t('passenger.home.statuses.' + result.reason, result.reason)); return; }
      if (toPlace) setDestinationWalks(current => ({ ...current, [stop.id]: result.route }));
      showWalk(result.route, toPlace ? stop.name : t('passenger.home.requestedLocation'), toPlace ? place!.name : stop.name, journeyVersion);
    } catch { if (request === walkingRequest.current) setWalkingError(t('passenger.home.walkUnavailable')); }
    finally { if (request === walkingRequest.current) setWalkingBusy(false); }
  };
  const hasPath = selectedRoute ? selectedRoute.coordinates.length > 1 : routes.some(item => item.coordinates.length > 1);
  const walkingFeedback = <>
    {walkingBusy && <Text accessibilityRole="alert" style={s.muted}>{t('passenger.home.findingWalk')}</Text>}
    {!!walkingError && <Text accessibilityRole="alert" style={s.muted}>{walkingError}</Text>}
    {walk && <WalkingDirectionsPanel {...walk} />}
  </>;
  const rideStatus = transit.status !== 'ready' || !routeStops.length || !hasPath
    ? t('passenger.home.unconfirmedTrip')
    : boardingStop || alightingStop ? t('passenger.home.laterStop')
    : !origin ? t('passenger.home.enableForBoarding')
    : t('passenger.home.noDirectRide');
  const result = place && !unit && (atDestination ? <View style={styles.result}>
    <Text accessibilityRole="header" style={styles.resultHeading}>{t('passenger.home.alreadyNearby')}</Text>
    <Text accessibilityLiveRegion="polite" style={s.muted}>{t('passenger.home.nearbyDistance', { distance: DESTINATION_RADIUS_METERS, place: place.name })}</Text>
  </View> : <View style={styles.result}>
    <Text accessibilityRole="header" style={styles.resultHeading}>{trip ? t('passenger.home.suggestedRide') : t('passenger.home.unconfirmedRide')}</Text>
    <Text accessibilityLiveRegion="polite" style={s.muted}>{trip?.route.name || rideStatus}</Text>
    {(trip || destinationCandidates.length > 0) && <View style={styles.itinerary}>
      {trip && <View style={styles.itineraryRow}>
        <Ionicons name="radio-button-on" size={19} color={Colors.brandGreen} />
        <View style={styles.itineraryText}>
          <Text style={s.muted}>{t('passenger.home.boardAt')}</Text><Text style={styles.rowTitle}>{trip.boarding.name}</Text>
          {!!(trip.boarding.boarding_side || trip.boarding.landmark_desc) && (
            <Text style={s.muted}>{t('passenger.home.boardingCurb', { curb: [trip.boarding.boarding_side, trip.boarding.landmark_desc].filter(Boolean).join(' · ') })}</Text>
          )}
          <Text style={s.muted}>{t('passenger.home.tripDirection')}: {trip.boarding.travel_direction || trip.route.name}</Text>
          {trip.boardingProximity != null && <Text style={s.muted}>{t('passenger.home.boardingDistance', { distance: Math.round(trip.boardingProximity) })}</Text>}
        </View>
      </View>}
      <View style={styles.itineraryRow}>
        <Ionicons name="location-outline" size={20} color={Colors.ink} />
        <View style={styles.itineraryText}>
          <Text style={s.muted}>{trip ? t('passenger.home.alightAt') : t('passenger.home.possibleAlight')}</Text>
          <Text style={styles.rowTitle}>{trip?.alighting.name || destinationCandidates[0]?.stop.name || t('passenger.home.unavailable')}</Text>
          {!trip && destinationCandidates.length > 0 && <Text style={s.muted}>{t('passenger.home.connectionUnconfirmed')}</Text>}
          {trip && <Text style={s.muted}>{t('passenger.home.alightingDistance', { distance: Math.round(trip.alightingProximity) })}</Text>}
        </View>
      </View>
    </View>}
    {trip && <View style={styles.fareLine}><Text style={s.label}>{t('passenger.home.regularFare')}</Text>
      <Text style={s.label}>{fareQuote ? `₱${fareQuote.amount.toFixed(2)}` : !fareRead ? t('passenger.home.checking') : t('passenger.home.unavailable')}</Text>
    </View>}
    {trip && (tripApplied ? <>
      <TouchableOpacity accessibilityRole="button" disabled={walkingBusy} style={s.button} onPress={() => void requestWalk(trip.boarding)}>
        <Ionicons name="walk-outline" size={19} color={Colors.white} /><Text style={s.buttonText}>{t('passenger.home.walkToBoard')}</Text>
      </TouchableOpacity>
      {walkingFeedback}
      <TouchableOpacity accessibilityRole="button" style={styles.actionRow} onPress={() => navigation.navigate('Fares', { showSelectedStops: Date.now() })}>
        <Text style={s.label}>{t('passenger.home.fareDiscounts')}</Text><Ionicons name="chevron-forward" size={18} color={Colors.ink} />
      </TouchableOpacity>
    </> : <TouchableOpacity accessibilityRole="button" style={s.button} onPress={() => {
      if (locationQuality(fix) === 'live') setRideStops(trip.boarding, trip.alighting);
    }}><Text style={s.buttonText}>{t('passenger.home.useStops')}</Text></TouchableOpacity>)}
  </View>);
  const locationAction = locationFresh ? t('passenger.home.center') : fix ? t('passenger.home.retryGps') : t('passenger.home.enableLocation');
  const locationDetail = errorMsg ? t('passenger.home.statuses.' + errorMsg, errorMsg) : quality === 'weak'
    ? t('passenger.home.preciseLocation', { status: locationDescription(fix, now, t) })
    : locationDescription(fix, now, t);
  const locationControl = <TouchableOpacity accessibilityRole="button"
    accessibilityLabel={locationFresh ? t('passenger.map.centerOnLocation') : locationAction}
    accessibilityHint={locationDetail}
    onPress={() => locationFresh && fix ? map.current?.centerOn(fix.latitude, fix.longitude) : void enableLocation()}
    style={[styles.locationRow, { backgroundColor: colors.paper, borderColor: colors.border }]}>
    <Ionicons name="locate-outline" size={21} color={colors.action} />
    <View style={styles.itineraryText}><Text style={[s.label, { color: colors.ink }]}>{t('passenger.home.yourLocation')}</Text>
      <Text style={[s.muted, { color: colors.subtleGray }]}>{locationDetail}</Text></View>
    <Text style={[styles.locationAction, { color: colors.action }]}>{locationAction}</Text>
  </TouchableOpacity>;
  const journeyControls = <View style={styles.details}>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: manualOpen }} style={styles.actionRow}
      onPress={() => setManualOpen(open => !open)}>
      <Text style={s.label}>{t('passenger.home.chooseStops')}</Text>
      <Ionicons name={manualOpen ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.ink} />
    </TouchableOpacity>
    {manualOpen && <View style={styles.manual}>
      <PassengerSelect label={t('passenger.home.route')} value={selectedRouteId || ''} options={[{ value: '', label: t('passenger.home.allRoutes') }, ...routes.map(r => ({ value: r.id, label: r.name }))]}
        onSelect={id => { pendingPlace.current = null; setSelectedRouteId(id || null); setInspectedStop(null); setSelected(null); }} />
      {!routeStops.length && <View style={styles.pinDetail}>
        <Text style={s.body}>{transit.status === 'ready' ? t('passenger.home.noPublishedStops') : t('passenger.home.noStopList')}</Text>
        <TouchableOpacity accessibilityRole="button" disabled={zonesLoading} onPress={refreshZones} style={styles.textButton}>
          <Text style={styles.mapLink}>{zonesLoading ? t('passenger.home.checking') : t('passenger.home.checkStops')}</Text>
        </TouchableOpacity>
      </View>}
      <PassengerSelect label={t('passenger.home.boardStop')} value={boardingStop?.id || ''} disabled={!boardingOptions.length}
        options={boardingOptions.map(stop => ({ value: stop.id, label: stop.name }))}
        onSelect={id => setBoardingStop(boardingOptions.find(stop => stop.id === id) || null)} />
      <PassengerSelect label={t('passenger.home.dropStop')} value={alightingStop?.id || ''} disabled={!alightingOptions.length}
        options={alightingOptions.map(stop => ({ value: stop.id, label: stop.name }))}
        onSelect={id => setDestination(alightingOptions.find(stop => stop.id === id) || null)} />
      {boardingStop && alightingStop && !rideLeg(selectedRoute, boardingStop, alightingStop).length && <Text style={s.muted}>{t('passenger.home.noPath')}</Text>}
      {!!activeStop && <View style={{ gap: 8 }}>
        <Text style={s.label}>{activeStop.name} · {routeName(activeStop.route_id)} · {t('passenger.map.labels.' + passengerUseLabel(activeStop))}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <TouchableOpacity accessibilityRole="button" disabled={!canChooseStop('boarding')} accessibilityState={{ disabled: !canChooseStop('boarding') }} onPress={() => setBoardingStop(activeStop)} style={[s.input, !canChooseStop('boarding') && { opacity: 0.5 }]}><Text>{t('passenger.home.boardHere')}</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" disabled={!canChooseStop('alighting')} accessibilityState={{ disabled: !canChooseStop('alighting') }} onPress={() => setDestination(activeStop)} style={[s.input, !canChooseStop('alighting') && { opacity: 0.5 }]}><Text>{t('passenger.home.alightHere')}</Text></TouchableOpacity>
          {(['home', 'work', 'saved'] as const).map(label => {
            const activeFav = savedPlaces.favorites.some(f => f.id === activeStop.id && f.label === label);
            const textKey = label === 'home' ? 'savedHome' : label === 'work' ? 'savedWork' : activeFav ? 'savedStop' : 'saveStop';
            return (
              <TouchableOpacity
                key={label}
                accessibilityRole="button"
                onPress={() => toggleStopFavorite(activeStop, label)}
                style={[s.input, activeFav && { borderColor: Colors.brandGreen, backgroundColor: Colors.paleGreen }]}
              >
                <Text>{t(`passenger.home.${textKey}`)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
    </View>}
    {(boardingStop || alightingStop) && <TouchableOpacity accessibilityRole="button" onPress={() => { setBoardingStop(null); setDestination(null); }}><Text style={s.muted}>{t('passenger.home.clearStops')}</Text></TouchableOpacity>}
    </View>}
    {place && !trip && destinationCandidates.length > 0 && <View style={s.section}>
      <Text style={s.sectionTitle}>{t('passenger.home.nearStops', { place: place.name })}</Text>
      <Text style={s.muted}>{t('passenger.home.straightLineNote')}</Text>
      {destinationCandidates.map(({ stop, distance }) => <View key={stop.id} style={{ gap: 8 }}>
        <Text style={s.label}>{stop.name}</Text>
        <Text style={s.muted}>{t('passenger.home.straightLine', { distance: Math.round(distance), use: t(destinationWalks[stop.id] ? 'passenger.home.walkAvailable' : 'passenger.home.walkUnknown') })}</Text>
        <TouchableOpacity accessibilityRole="button" disabled={walkingBusy} onPress={() => void requestWalk(stop, true)} style={[s.button, s.secondary]}>
          <Text style={s.label}>{t('passenger.home.checkWalk')}</Text>
        </TouchableOpacity>
        {destinationWalks[stop.id] && <TouchableOpacity accessibilityRole="button" onPress={() => {
          setDestination(stop); showWalk(destinationWalks[stop.id], stop.name, place.name); setInspectedStop(stop);
        }} style={s.button}><Text style={s.buttonText}>{t('passenger.home.useAlight')}</Text></TouchableOpacity>}
      </View>)}
    </View>}
    {alightingStop && place && !atDestination && <TouchableOpacity accessibilityRole="button" disabled={walkingBusy} onPress={() => void requestWalk(alightingStop, true)} style={[s.button, s.secondary]}><Text style={s.label}>{t('passenger.home.walkToDestination')}</Text></TouchableOpacity>}
    {(!tripApplied || unit) && walkingFeedback}
    {(boardingOpen || !!activeStop) && <PassengerStopGuide boarding={boarding} landmarks={routeStops} selectedStop={activeStop} onSelectStop={chooseDestination}
      onWalk={stop => void requestWalk(stop)} walkingBusy={walkingBusy} onRefresh={refreshZones} loading={zonesLoading}
      loadError={zonesError || transit.status !== 'ready'} openRequest={route?.params?.showStopGuide ?? (boardingOpen ? 1 : undefined)} />}
  </View>;
  const shareRideViaSms = () => {
    if (!unit) return;
    const label = [unit.body_number, unit.plate_number].filter(Boolean).join(' · ');
    const rName = routeName(unit.route_id);
    const body = t('passenger.home.shareRideBody', { unit: label, route: rName });
    void Linking.openURL(`sms:?body=${encodeURIComponent(body)}`);
  };

  const filteredOverview = useMemo(() => {
    if (!overview) return null;
    if (directionFilter === 'all') return overview;
    return {
      ...overview,
      referenceLines: overview.referenceLines.filter(line => line.referenceDirection === directionFilter),
    };
  }, [overview, directionFilter]);

  const journeyMapProps = { preferMapcn: true, interactiveByDefault: true, routes, terminals: locatedStops, selectedRouteId, boardingStop, alightingStop, walkingRoutes,
    passengerOverview: filteredOverview, selectedTerminal: inspectedStop, onSelectTerminal: chooseDestination, vehicleSelectionKey: selected?.id ?? null,
    onSelectLandmark: (pin: { id: string }) => { setLandmarkId(pin.id); setInspectedStop(null); setSelected(null); } };
  const referenceLines = overview?.referenceLines ?? [];
  const publishedLines = routes.filter(r => (!selectedRouteId || r.id === selectedRouteId) && r.coordinates.length > 1);
  const locatedStop = locatedStops.find(t => t.id === inspectedStop?.id);
  const inspectedPin = landmark?.point ?? locatedStop;
  const pinCount = locatedStops.length + (overview?.landmarks.length ?? 0);
  const inspectedPinCard = inspectedPin ? (
    <View style={[styles.pinDetail, { backgroundColor: colors.paper, borderColor: colors.border }]}>
      <Text style={[s.label, { color: colors.ink }]}>{landmark?.name ?? locatedStop?.name}</Text>
      <Text style={[s.muted, { color: colors.subtleGray }]}>{landmark ? t('passenger.home.landmarkOnly') : locatedStop ? t('passenger.map.labels.' + passengerUseLabel(locatedStop)) : ''}</Text>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(
        `https://earth.google.com/web/@${inspectedPin.latitude},${inspectedPin.longitude},0a,600d,35y,0h,0t,0r`)}>
        <Text style={[styles.mapLink, { color: colors.action }]}>{t('passenger.home.earthPin')}</Text>
      </TouchableOpacity>
    </View>
  ) : null;
  const mapKey = <View style={[styles.mapKey, { backgroundColor: colors.paper, borderColor: colors.border }]}>
    <View style={styles.mapKeyHeading}>
      <Text style={[s.label, { color: colors.ink }]}>{referenceLines.length ? t('passenger.home.referenceMap') : t('passenger.home.routeMap')}</Text>
      {(referenceLines.length > 0 || publishedLines.length > 0) && <TouchableOpacity accessibilityRole="button" style={styles.textButton} onPress={() =>
        map.current?.fitPoints?.([...referenceLines, ...publishedLines].flatMap(line => line.coordinates))}>
        <Text style={[styles.mapLink, { color: colors.action }]}>{t('passenger.home.fullRoute')}</Text>
      </TouchableOpacity>}
    </View>
    {overview && referenceLines.length > 0 && <>
      <View style={styles.mapDirections}>{referenceLines.map(line =>
        <TouchableOpacity key={line.id} accessibilityRole="link" style={styles.mapDirection}
          onPress={() => void Linking.openURL(line.referenceDirection === 'outbound' ? overview.variant.source : overview.variant.returnSource)}>
          <View style={[styles.mapStroke, { backgroundColor: line.color_code }]} />
          <Text style={[styles.mapKeyText, { color: colors.ink }]}>{line.referenceDirection === 'outbound' ? t('passenger.home.toCityHall') : t('passenger.home.toMakati')}</Text>
        </TouchableOpacity>)}</View>
      {pinListOpen && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.home.mapCredit', { source: overview.variant.label })}</Text>}
    </>}
    {pinCount > 0 && <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: pinListOpen }}
      style={styles.mapKeyHeading} onPress={() => setPinListOpen(!pinListOpen)}>
      <Text style={[styles.mapLink, { color: colors.action }]}>{t('passenger.home.stopCount', { total: pinCount })}</Text>
      <Ionicons name={pinListOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.action} />
    </TouchableOpacity>}
    {pinListOpen && <View>{[
      ...locatedStops.map(stop => ({ id: stop.id, name: stop.name, point: stop, select: () => chooseDestination(stop) })),
      ...(overview?.landmarks ?? []).map(pin => ({ id: pin.id, name: pin.name, point: pin.point, select: () => journeyMapProps.onSelectLandmark(pin) })),
    ].map(item => <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityLabel={item.name} style={[styles.actionRow, { borderColor: colors.border }]} onPress={() => {
      item.select(); setPinListOpen(false); map.current?.centerOn(item.point.latitude, item.point.longitude, 17);
    }}>
      <Text style={[s.label, { color: colors.ink }]}>{item.name}</Text><Ionicons name="location-outline" size={18} color={colors.action} />
    </TouchableOpacity>)}</View>}
  </View>;

  // 2) WHERE TO BOARD VIEW (Board 02 left)
  if (boardingOpen) {
    const targetVehicle = currentSelected;
    const canBoardLive = targetVehicle && canBoardUnit(targetVehicle);
    const isProhibited = boarding.kind === 'prohibited';

    return (
      <FormScrollView ref={scroll} style={s.screen} contentContainerStyle={styles.sheetScreen}>
        <View style={styles.subHeader}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('passenger.home.back')}
            onPress={() => setBoardingOpen(false)}
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={24} color={Colors.ink} />
          </TouchableOpacity>
          <Text style={styles.subHeaderTitle}>{t('passenger.home.whereToBoard')}</Text>
        </View>

        <View style={styles.mapFrameSmall}>
          <LeafletMap
            ref={map}
            destinationPlace={place}
            hideOccupancy
            {...journeyMapProps}
            vehicles={displayed}
            userLocation={locationFresh ? fix : null}
            selectedVehicle={targetVehicle}
            isOffline={!isConnected}
            onSelectVehicle={selectVehicle}
          />
          <View style={styles.loadingBayOverlay}>
            <Text style={styles.loadingBayOverlayText}>{boarding.kind === 'allowed' ? t('passenger.home.loadingBay') : t('passenger.home.unverifiedLoading')}</Text>
          </View>
        </View>

        {mapKey}
        {inspectedPinCard}
        {trackingCard}
        {locationControl}
        {result}
        {journeyControls}
        <View style={[styles.boardingStatusRow, isProhibited && styles.boardingStatusDanger]}>
          <Ionicons
            name={isProhibited ? 'warning' : boarding.kind === 'allowed' ? 'checkmark-circle' : 'information-circle'}
            size={22}
            color={isProhibited ? Colors.primaryRed : Colors.brandGreen}
          />
          <View style={{ flex: 1 }}>
            <Text accessibilityRole={waitingWarning ? 'alert' : undefined} style={[styles.rowTitle, isProhibited && { color: Colors.primaryRed }]}>
              {boarding.title}
            </Text>
            <Text style={styles.rowSubtitle}>
              {boarding.detail}
            </Text>
          </View>
        </View>

        <View style={styles.stopSummaryRow}>
          <View style={styles.stopBadgePill}>
            <Text style={styles.stopBadgeText}>{stopBadgeCode}</Text>
          </View>
          <Text style={[styles.rowTitle, { fontSize: 17 }]}>{boardingStop?.name || t('passenger.home.noStopSelected')}</Text>
        </View>

        <View style={s.divider} />

        {targetVehicle && (
          <View style={styles.unitRowCard}>
            <View style={styles.unitIconCircle}>
              <Ionicons name="bus-outline" size={20} color={Colors.brandGreen} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.unitCodeText}>{targetVehicle.body_number}</Text>
                <Text style={styles.rowSubtitle}>{t('passenger.home.plateValue', { plate: targetVehicle.plate_number })}</Text>
              </View>
              <Text style={styles.rowSubtitle}>{routeName(targetVehicle.route_id)}</Text>
            </View>
            <View style={styles.seatBadge}>
              <Text style={styles.seatBadgeText}>{targetVehicle.status || t('passenger.home.occupancyUnavailable')}</Text>
            </View>
          </View>
        )}

        <TouchableOpacity
          accessibilityRole="button"
          disabled={!canBoardLive}
          accessibilityState={{ disabled: !canBoardLive }}
          onPress={() => targetVehicle && canBoardLive && boardUnit(targetVehicle)}
          style={s.button}
        >
          <Text style={s.buttonText}>{t('passenger.home.boarded')}</Text>
        </TouchableOpacity>

        {!canBoardLive && <Text style={s.muted}>{t('passenger.home.boardingHelp')}</Text>}

      </FormScrollView>
    );
  }

  // 3) YOUR RIDE LINKED VIEW (Board 02 middle)
  if (unit) {
    return (
      <FormScrollView ref={scroll} style={s.screen} contentContainerStyle={{ flexGrow: 1, backgroundColor: Colors.paper }}>
        <View style={styles.rideHeaderBar}>
          <Text style={styles.subHeaderTitle}>{t('passenger.home.yourRide')}</Text>
          <View style={styles.linkedPill}>
            <Ionicons name="checkmark-circle" size={16} color={Colors.brandGreen} />
            <Text style={styles.linkedPillText}>{t('passenger.home.linked')}</Text>
          </View>
        </View>

        <View style={{ height: 250, borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.border }}>
          <LeafletMap
            ref={map}
            destinationPlace={place}
            hideOccupancy
            {...journeyMapProps}
            vehicles={displayed}
            vehicleTrail={trackedTrail}
            userLocation={locationFresh ? fix : null}
            selectedVehicle={currentSelected}
            isOffline={!isConnected}
            onSelectVehicle={selectVehicle}
          />
        </View>

        {mapKey}
        {inspectedPinCard}
        {trackingCard}
        {locationControl}
        {journeyControls}
        <View style={[styles.bottomSheetSurface, { backgroundColor: colors.paper, borderColor: colors.border }]}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetHeading}>{t('passenger.home.riding', { unit: unit.body_number })}</Text>

          <View style={styles.kvList}>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>{t('passenger.home.plate')}</Text>
              <Text style={styles.kvValue}>{unit.plate_number || t('passenger.home.unavailable')}</Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>{t('passenger.home.route')}</Text>
              <Text style={styles.kvValue}>{routeName(vehicles.find(v => v.vehicle_id === unit.vehicle_id)?.route_id)}</Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>{t('passenger.home.direction')}</Text>
              <Text style={styles.kvValue}>{destination?.name || t('passenger.home.unavailable')}</Text>
            </View>
          </View>

          <Text style={s.muted}>{t('passenger.home.sosUnit')}</Text>

          <View style={styles.actionRowsGroup}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => navigation.navigate('Fares')}
              style={styles.dividerRow}
            >
              <Ionicons name="calculator-outline" size={20} color={Colors.brandGreen} />
              <Text style={[styles.rowTitle, { flex: 1 }]}>{t('passenger.home.checkFare')}</Text>
              <Ionicons name="chevron-forward" size={18} color={Colors.subtleGray} />
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => navigation.navigate('Safety')}
              style={styles.dividerRow}
            >
              <Ionicons name="shield-outline" size={20} color={Colors.primaryRed} />
              <Text style={[styles.rowTitle, { flex: 1 }]}>{t('passenger.home.safetySos')}</Text>
              <Ionicons name="chevron-forward" size={18} color={Colors.subtleGray} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            onPress={shareRideViaSms}
            style={styles.shareRideBtn}
          >
            <Ionicons name="chatbox-ellipses-outline" size={18} color={Colors.action} />
            <Text style={styles.shareRideText}>{t('passenger.home.shareRide')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => {
              triggerHaptic('light');
              endRide();
              setSelected(null);
            }}
            style={styles.endRideBtn}
          >
            <Text style={styles.endRideText}>{t('passenger.home.endRide')}</Text>
          </TouchableOpacity>
        </View>
      </FormScrollView>
    );
  }

  const visibleNotices = activeServiceNotices(serviceNotices, now, selectedRouteId);
  const wide = width >= 960;
  const lineStops = routeStops.length
    ? routeStops.map(stop => {
        const nearbyVehicles = displayed.filter(v => v.route_id === stop.route_id && distanceMeters(stop, v) <= 450);
        return {
          id: stop.id,
          name: stop.name,
          subtitle: [stop.boarding_side, stop.landmark_desc].filter(Boolean).join(' · ') || t('passenger.map.labels.' + passengerUseLabel(stop)),
          badge: nearbyVehicles.length
            ? nearbyVehicles.map(v => v.body_number || 'e-jeep').join(', ')
            : undefined,
          active: stop.id === boardingStop?.id || stop.id === alightingStop?.id || nearbyVehicles.length > 0,
          color: permitsPassengerUse(stop, 'board') ? Colors.brandGreen : Colors.action,
          onPress: () => {
            chooseDestination(stop);
            map.current?.centerOn(stop.latitude, stop.longitude, 17);
          },
        };
      })
    : (overview?.landmarks ?? []).map(pin => ({
        id: pin.id,
        name: pin.name,
        subtitle: t('passenger.home.landmarkOnly'),
        badge: undefined,
        active: pin.id === landmarkId,
        color: Colors.action,
        onPress: () => {
          journeyMapProps.onSelectLandmark(pin);
          map.current?.centerOn(pin.point.latitude, pin.point.longitude, 17);
        },
      }));

  const homeFav = savedPlaces.favorites.find(fav => fav.label === 'home');
  const workFav = savedPlaces.favorites.find(fav => fav.label === 'work');
  const otherFavs = savedPlaces.favorites.filter(fav => fav.label === 'saved');
  const resolveFavStop = (id?: string) => (id ? stops.find(stop => stop.id === id && permitsPassengerUse(stop, 'board')) ?? null : null);
  const homeStop = resolveFavStop(homeFav?.id);
  const workStop = resolveFavStop(workFav?.id);
  const hasSavedChips = Boolean(homeStop || workStop || otherFavs.length > 0 || savedPlaces.recents.length > 0);
  const quickChips = hasSavedChips ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      contentContainerStyle={wide ? [styles.chipsRow, { backgroundColor: colors.canvas }] : styles.floatingChipsRow}
    >
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => {
          triggerHaptic('light');
          if (homeStop) {
            setBoardingStop(homeStop);
            setInspectedStop(homeStop);
            map.current?.centerOn(homeStop.latitude, homeStop.longitude, 17);
          } else {
            setSheetTab('stops');
            setManualOpen(true);
            setSheetSnap('half');
          }
        }}
        style={[
          styles.quickChip,
          { backgroundColor: wide ? colors.paper : colors.sand, borderColor: colors.border },
          homeStop && [styles.quickChipSaved, { backgroundColor: colors.paleGreen }],
        ]}
      >
        <Ionicons name="home" size={14} color={homeStop ? colors.brandGreen : colors.action} />
        <Text style={[styles.quickChipText, { color: colors.ink }]}>
          {homeStop ? `${t('passenger.home.homeTag')} · ${homeStop.name}` : t('passenger.home.addHomeChip')}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => {
          triggerHaptic('light');
          if (workStop) {
            setBoardingStop(workStop);
            setInspectedStop(workStop);
            map.current?.centerOn(workStop.latitude, workStop.longitude, 17);
          } else {
            setSheetTab('stops');
            setManualOpen(true);
            setSheetSnap('half');
          }
        }}
        style={[
          styles.quickChip,
          { backgroundColor: wide ? colors.paper : colors.sand, borderColor: colors.border },
          workStop && [styles.quickChipSaved, { backgroundColor: colors.paleGreen }],
        ]}
      >
        <Ionicons name="briefcase" size={14} color={workStop ? colors.brandGreen : colors.action} />
        <Text style={[styles.quickChipText, { color: colors.ink }]}>
          {workStop ? `${t('passenger.home.workTag')} · ${workStop.name}` : t('passenger.home.addWorkChip')}
        </Text>
      </TouchableOpacity>
      {otherFavs.map(fav => {
        const targetStop = resolveFavStop(fav.id);
        if (!targetStop) return null;
        return (
          <TouchableOpacity
            key={`fav:${fav.id}`}
            accessibilityRole="button"
            onPress={() => {
              triggerHaptic('light');
              setBoardingStop(targetStop);
              setInspectedStop(targetStop);
              map.current?.centerOn(targetStop.latitude, targetStop.longitude, 17);
            }}
            style={[styles.quickChip, styles.quickChipSaved, { backgroundColor: colors.paleGreen }]}
          >
            <Ionicons name="bookmark" size={14} color={colors.brandGreen} />
            <Text style={[styles.quickChipText, { color: colors.ink }]}>{fav.name}</Text>
          </TouchableOpacity>
        );
      })}
      {savedPlaces.recents.map(rec => (
        <TouchableOpacity
          key={`rec:${rec.id}`}
          accessibilityRole="button"
          onPress={() => choosePlace({ id: rec.id, name: rec.name, address: rec.address, latitude: rec.latitude, longitude: rec.longitude })}
          style={[styles.quickChip, { backgroundColor: wide ? colors.paper : colors.sand, borderColor: colors.border }]}
        >
          <Ionicons name="time-outline" size={14} color={colors.subtleGray} />
          <Text style={[styles.quickChipMuted, { color: colors.subtleGray }]}>{rec.name}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  ) : null;

  const noticesBanner = visibleNotices.length > 0 && (
    <View style={styles.noticeBanner}>
      <Ionicons name="megaphone-outline" size={19} color={Colors.warning} />
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="alert" style={[styles.rowTitle, { fontSize: 14, color: Colors.warning }]}>
          {t(`passenger.notice.${visibleNotices[0].notice_type}`)} · {visibleNotices[0].title}
        </Text>
        <Text style={styles.rowSubtitle}>{visibleNotices[0].body}</Text>
        <Text style={s.muted}>
          {t('passenger.home.noticeUntil', { time: new Date(visibleNotices[0].expires_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' }) })}
        </Text>
      </View>
    </View>
  );

  const noLoadingBanner = !!waitingWarning && (
    <View style={[styles.boardingStatusRow, styles.boardingStatusDanger]}>
      <Ionicons aria-hidden name="warning" size={22} color={Colors.primaryRed} />
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="alert" style={[styles.rowTitle, { color: Colors.primaryRed }]}>{boarding.title}</Text>
        <Text style={styles.rowSubtitle}>{boarding.detail}</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.textButton} onPress={() => setBoardingOpen(true)}>
          <Text style={styles.mapLink}>{t('passenger.home.safeBoarding')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const userNearPlace = locationFresh && fix ? nearestPlaceLabel(fix, referencePlaces) : null;
  const userMove = locationFresh && fix ? movementKind(fix.speed) : 'unknown';
  const userLiveSpeed = locationFresh && fix && typeof fix.speed === 'number' && Number.isFinite(fix.speed) ? Math.round(fix.speed) : null;
  const userAge = locationFresh && fix ? formatRelativeAge(fix.timestamp, now) : null;
  const userAgeText = userAge === 'now' ? t('passenger.life360.justNow') : userAge ? t('passenger.life360.ago', { age: userAge }) : null;
  const userMoveLabel = userMove === 'driving'
    ? t('passenger.life360.riding')
    : userMove === 'walking'
      ? t('passenger.life360.walking')
      : userMove === 'stationary'
        ? t('passenger.life360.stopped')
        : null;
  const userCircleSubtitle = locationFresh
    ? [
        userNearPlace ? t('passenger.life360.nearPlace', { place: userNearPlace.name, meters: userNearPlace.meters }) : locationDetail,
        userAgeText,
        userPeakRef.current != null && userPeakRef.current >= 2 ? t('passenger.life360.peakInline', { speed: Math.round(userPeakRef.current) }) : null,
      ].filter(Boolean).join(' · ')
    : locationDetail;

  const liveMonitorCard = (
    <View style={[styles.circleCard, { backgroundColor: colors.paper, borderColor: colors.border }]}>
      <View style={styles.circleHeader}>
        <View style={styles.circleHeaderLeft}>
          <View style={[styles.nextLiveDot, { backgroundColor: displayed.length > 0 ? colors.brandGreen : locationFresh ? colors.action : colors.tertiaryGray }]} />
          <Text style={[styles.glanceEyebrow, { color: colors.subtleGray }]}>{t('passenger.life360.monitorTitle')}</Text>
          <View style={[styles.circleCountPill, { backgroundColor: displayed.length > 0 ? colors.paleGreen : colors.sand }]}>
            <Text style={[styles.circleCountText, { color: displayed.length > 0 ? colors.brandGreen : colors.subtleGray }]}>
              {displayed.length > 0
                ? t('passenger.life360.activeCount', { count: displayed.length })
                : t('passenger.life360.idleCount')}
            </Text>
          </View>
        </View>
        <Text style={[styles.capMiniText, { color: colors.tertiaryGray }]}>
          {t('passenger.life360.capTag', { cap: ESAKAY_OPERATIONS.operatorSpeedCapKph })}
        </Text>
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={locationFresh ? t('passenger.map.centerOnLocation') : locationAction}
        accessibilityHint={locationDetail}
        onPress={() => (locationFresh && fix ? map.current?.centerOn(fix.latitude, fix.longitude, 17) : void enableLocation())}
        style={styles.circleRow}
      >
        <View style={[styles.circleAvatar, { backgroundColor: locationFresh ? colors.action : colors.sand }]}>
          <Ionicons
            aria-hidden
            name={userMove === 'driving' ? 'car-outline' : userMove === 'walking' ? 'walk-outline' : 'person'}
            size={17}
            color={locationFresh ? Colors.white : colors.subtleGray}
          />
          <View
            style={[
              styles.circleCornerDot,
              { backgroundColor: locationFresh ? colors.brandGreen : colors.borderStrong, borderColor: colors.paper },
            ]}
          />
        </View>
        <View style={styles.circleRowBody}>
          <View style={styles.circleTitleLine}>
            <Text style={[styles.circleName, { color: colors.ink }]} numberOfLines={1}>{t('passenger.home.yourLocation')}</Text>
            {!!userMoveLabel && (
              <View style={[styles.circleMiniChip, { backgroundColor: colors.actionTint }]}>
                <Text style={[styles.circleMiniChipText, { color: colors.action }]}>{userMoveLabel}</Text>
              </View>
            )}
          </View>
          <Text style={[styles.circleSub, { color: colors.subtleGray }]} numberOfLines={2}>{userCircleSubtitle}</Text>
        </View>
        {locationFresh && userLiveSpeed != null ? (
          <View style={[styles.circleSpeedPill, { backgroundColor: userMove === 'driving' ? colors.actionTint : colors.sand }]}>
            <Text style={[styles.circleSpeedVal, { color: userMove === 'driving' ? colors.action : colors.ink }]}>{`${userLiveSpeed}`}</Text>
            <Text style={[styles.circleSpeedUnit, { color: userMove === 'driving' ? colors.action : colors.subtleGray }]}>km/h</Text>
          </View>
        ) : (
          <View style={[styles.circleActionPill, { backgroundColor: colors.actionTint }]}>
            <Text style={[styles.circleActionText, { color: colors.action }]}>{locationAction}</Text>
          </View>
        )}
      </TouchableOpacity>

      {displayed.length === 0 ? (
        <>
          <View style={[styles.circleDivider, { backgroundColor: colors.border }]} />
          <View style={styles.circleRow}>
            <View style={[styles.circleAvatarDashed, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSoft }]}>
              <Ionicons aria-hidden name="bus-outline" size={17} color={colors.tertiaryGray} />
            </View>
            <View style={styles.circleRowBody}>
              <Text style={[styles.circleName, { color: colors.ink }]}>{t('passenger.life360.emptyTitle')}</Text>
              <Text style={[styles.circleSub, { color: colors.subtleGray }]}>{t('passenger.life360.emptySubtitle')}</Text>
            </View>
            <View style={[styles.circleSpeedPill, { backgroundColor: colors.sand }]}>
              <Text style={[styles.circleSpeedVal, { color: colors.tertiaryGray }]}>—</Text>
              <Text style={[styles.circleSpeedUnit, { color: colors.tertiaryGray }]}>km/h</Text>
            </View>
          </View>
        </>
      ) : (
        displayed.map(veh => {
          const vFix = telemetryFix({ ...veh, captured_at: veh.recorded_at });
          const vQual = locationQuality(vFix, now);
          const vLive = vQual === 'live';
          const vSpeed = vLive && vFix.speed != null ? vFix.speed : null;
          const vSev = veh.isSpeeding ? 'over' : speedSeverity(vSpeed, ESAKAY_OPERATIONS.operatorSpeedCapKph);
          const vColor = vLive ? speedPinColor(vSev) : colors.tertiaryGray;
          const vNear = nearestPlaceLabel(veh, referencePlaces);
          const vAge = formatRelativeAge(vFix.timestamp, now);
          const vAgeText = vAge === 'now' ? t('passenger.life360.justNow') : vAge ? t('passenger.life360.ago', { age: vAge }) : null;
          const vSelected = tracked?.vehicle_id === veh.vehicle_id;
          const vCode = (veh.body_number || 'EJ').replace(/^(e-?jeep|unit|ej)\s*/i, '').slice(0, 5) || 'EJ';
          const vPillBg = !vLive || vSev === 'unknown' || vSev === 'stopped'
            ? colors.sand
            : vSev === 'over'
              ? colors.dangerBg
              : vSev === 'caution'
                ? colors.warningBg
                : colors.paleGreen;
          const vPillFg = !vLive || vSev === 'unknown' || vSev === 'stopped'
            ? colors.subtleGray
            : vSev === 'over'
              ? colors.primaryRed
              : vSev === 'caution'
                ? colors.warning
                : colors.brandGreen;
          const vSub = [
            vNear
              ? t('passenger.life360.statusNear', {
                  status: !vLive ? t('passenger.life360.weakGps') : vSev === 'stopped' ? t('passenger.life360.stopped') : t('passenger.life360.driving'),
                  place: vNear.name,
                })
              : !vLive
                ? t('passenger.life360.weakGps')
                : vSev === 'over'
                  ? t('passenger.life360.overLimit')
                  : vSev === 'stopped'
                    ? t('passenger.life360.stopped')
                    : t('passenger.life360.driving'),
            vAgeText,
          ].filter(Boolean).join(' · ');

          return (
            <React.Fragment key={veh.vehicle_id}>
              <View style={[styles.circleDivider, { backgroundColor: colors.border }]} />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: vSelected }}
                onPress={() => selectVehicle(veh)}
                style={[styles.circleRow, vSelected && { backgroundColor: colors.actionTint, borderRadius: 12, marginHorizontal: -6, paddingHorizontal: 6 }]}
              >
                <View style={[styles.circleAvatar, { backgroundColor: vColor }]}>
                  <Text style={styles.circleAvatarCode} numberOfLines={1}>{vCode}</Text>
                  <View style={[styles.circleCornerDot, { backgroundColor: vLive ? vColor : colors.borderStrong, borderColor: colors.paper }]} />
                </View>
                <View style={styles.circleRowBody}>
                  <View style={styles.circleTitleLine}>
                    <Text style={[styles.circleName, { color: colors.ink }]} numberOfLines={1}>
                      {veh.body_number || veh.plate_number || t('passenger.home.selectedVehicle')}
                    </Text>
                    {veh.status && (
                      <View style={[styles.circleMiniChip, { backgroundColor: occupancyPillStyle(veh.status as OccupancyStatus).bg }]}>
                        <Text style={[styles.circleMiniChipText, { color: occupancyPillStyle(veh.status as OccupancyStatus).text }]}>
                          {veh.status}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.circleSub, { color: colors.subtleGray }]} numberOfLines={1}>{vSub}</Text>
                </View>
                <View style={[styles.circleSpeedPill, { backgroundColor: vPillBg }]}>
                  <Text style={[styles.circleSpeedVal, { color: vPillFg }]}>
                    {vSpeed == null ? '—' : `${Math.round(vSpeed)}`}
                  </Text>
                  <Text style={[styles.circleSpeedUnit, { color: vPillFg }]}>km/h</Text>
                </View>
                <Ionicons aria-hidden name="chevron-forward" size={15} color={colors.borderStrong} />
              </TouchableOpacity>
            </React.Fragment>
          );
        })
      )}
    </View>
  );

  const mapNode = (
    <LeafletMap
      ref={map}
      destinationPlace={place}
      hideOccupancy
      {...journeyMapProps}
      vehicles={displayed}
      vehicleTrail={trackedTrail}
      userLocation={locationFresh ? fix : null}
      selectedVehicle={currentSelected}
      isOffline={!isConnected}
      onSelectVehicle={selectVehicle}
    />
  );

  const glassPillBlur = glassBackdrop(18) as object;

  const glassPillStyle = { backgroundColor: colors.glassBg, borderColor: colors.glassBorder };

  const mapOverlays = (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => displayed.length > 0 && map.current?.fitPoints?.(displayed)}
        style={[styles.mapBadge, styles.mapBadgeLeft, glassPillStyle, glassPillBlur, displayed.length > 0 && styles.mapBadgeLive]}
      >
        <View style={[styles.mapStatusDot, { backgroundColor: displayed.length > 0 ? colors.brandGreen : colors.tertiaryGray }]} />
        <Text style={[styles.mapBadgeText, { color: colors.ink }]}>
          {displayed.length > 0
            ? t('passenger.home.liveUnitsBadge', { count: displayed.length })
            : t('passenger.home.scheduleBadge')}
        </Text>
      </TouchableOpacity>

      <View style={styles.mapBadgeRightGroup}>
        {(referenceLines.length > 0 || publishedLines.length > 0) && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('passenger.home.fullRoute')}
            onPress={() => map.current?.fitPoints?.([...referenceLines, ...publishedLines].flatMap(line => line.coordinates))}
            style={[styles.mapPillBtn, glassPillStyle, glassPillBlur]}
          >
            <Ionicons aria-hidden name="scan-outline" size={15} color={colors.ink} />
            <Text style={[styles.mapPillText, { color: colors.ink }]}>{t('passenger.home.fullRoute')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={locationFresh ? t('passenger.map.centerOnLocation') : locationAction}
          onPress={() => (locationFresh && fix ? map.current?.centerOn(fix.latitude, fix.longitude) : void enableLocation())}
          style={[styles.mapIconPill, glassPillStyle, glassPillBlur]}
        >
          <Ionicons name="locate" size={18} color={locationFresh ? colors.action : colors.ink} />
        </TouchableOpacity>
      </View>
    </>
  );

  const sheetTabs = (
    <SegmentedControl
      options={[
        { value: 'guide', label: t('passenger.home.tabGuide') },
        { value: 'line', label: t('passenger.home.tabLine') },
        { value: 'stops', label: t('passenger.home.tabStops') },
      ]}
      value={sheetTab}
      onChange={key => {
        setSheetTab(key);
        if (key === 'stops') setManualOpen(true);
        if (!wide && key !== 'guide') setSheetSnap(prev => (prev === 'peek' ? 'half' : prev));
      }}
    />
  );

  const directionStrip = referenceLines.length > 0 && (
    <SegmentedControl
      size="sm"
      options={[
        { value: 'all', label: t('passenger.home.allDirections') },
        { value: 'outbound', label: t('passenger.home.toCityHall') },
        { value: 'inbound', label: t('passenger.home.toMakati') },
      ]}
      value={directionFilter}
      onChange={val => setDirectionFilter(val as 'all' | 'outbound' | 'inbound')}
    />
  );

  const rideAlertBanner = !!alertBanner && (
    <View accessibilityRole="alert" style={styles.alertBanner}>
      <View style={styles.alertBannerIcon}>
        <Ionicons aria-hidden name="notifications" size={17} color={Colors.white} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={styles.alertBannerTitle}>
          {t('passenger.home.alertTriggeredTitle', { unit: alertBanner.unit.unitLabel, minutes: alertBanner.unit.etaMinutes })}
        </Text>
        <View style={styles.alertBannerMeta}>
          <Text style={styles.alertBannerSub}>
            {t('passenger.home.alertTriggeredBody', {
              stop: alertBanner.stopName,
              seats: alertBanner.unit.occupancy ?? t('passenger.home.seatsUnknown'),
            })}
          </Text>
          {alertBanner.unit.occupancy && (
            <View style={[styles.seatMiniPill, { backgroundColor: occupancyPillStyle(alertBanner.unit.occupancy).bg }]}>
              <Text style={[styles.seatMiniText, { color: occupancyPillStyle(alertBanner.unit.occupancy).text }]}>
                {alertBanner.unit.occupancy}
              </Text>
            </View>
          )}
        </View>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('passenger.home.alertDismiss')}
        onPress={() => setAlertBanner(null)}
        style={styles.alertDismissBtn}
      >
        <Ionicons aria-hidden name="close" size={16} color={Colors.onDark} />
      </TouchableOpacity>
    </View>
  );

  const isAlertArmed = Boolean(alertWatch && nextTargetStop && alertWatch.id === nextTargetStop.id);
  const etaMinutesDisplay = nextApproaching?.etaMinutes ?? glanceEta?.minutes ?? null;
  const glanceCard = (
    <View style={[styles.nextCard, { backgroundColor: colors.paper, borderColor: colors.border }]}>
      <View style={styles.glanceRow}>
        <View style={styles.glanceMain}>
          <View style={styles.nextEyebrowRow}>
            <View style={[styles.nextLiveDot, { backgroundColor: etaMinutesDisplay != null ? colors.brandGreen : liveCountOnTarget > 0 ? colors.action : colors.borderStrong }]} />
            <Text style={[styles.glanceEyebrow, { color: colors.subtleGray }]}>
              {boardingStop
                ? t('passenger.home.boardAt')
                : nearestStop
                  ? t('passenger.home.nearestStop')
                  : t('passenger.home.nextEjeep')}
            </Text>
          </View>
          <Text style={[styles.glanceStop, { color: colors.ink }]} numberOfLines={2}>
            {nextTargetStop ? nextTargetStop.name : t('passenger.home.pickStopPrompt')}
          </Text>
          {nextApproaching ? (
            <View style={styles.unitMetaRow}>
              <View style={[styles.unitCodeChip, { backgroundColor: colors.actionTint }]}>
                <Ionicons aria-hidden name="bus" size={12} color={colors.action} />
                <Text style={[styles.nextUnitCodeText, { color: colors.action }]}>{nextApproaching.unitLabel}</Text>
              </View>
              {nextApproaching.occupancy ? (
                <View style={[styles.seatMiniPill, { backgroundColor: occupancyPillStyle(nextApproaching.occupancy).bg }]}>
                  <Text style={[styles.seatMiniText, { color: occupancyPillStyle(nextApproaching.occupancy).text }]}>
                    {nextApproaching.passengerCount != null && nextApproaching.maxCapacity != null
                      ? `${nextApproaching.occupancy} · ${nextApproaching.passengerCount}/${nextApproaching.maxCapacity}`
                      : nextApproaching.occupancy}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.nextSubtle, { color: colors.subtleGray }]}>{t('passenger.home.seatsUnknown')}</Text>
              )}
            </View>
          ) : (
            <Text accessibilityLiveRegion="polite" style={[styles.nextSubtle, { color: colors.subtleGray }]}>
              {liveCountOnTarget > 0
                ? t('passenger.home.liveUnitRow', { count: liveCountOnTarget })
                : nearestStop && nextTargetStop?.id === nearestStop.stop.id
                  ? t('passenger.home.boardingDistance', { distance: Math.round(nearestStop.meters) })
                  : t('passenger.home.scheduleBadge')}
            </Text>
          )}
          {etaMinutesDisplay != null && etaMinutesDisplay <= 2 && (
            <Text accessibilityRole="alert" style={[s.label, { color: colors.brandGreen, marginTop: 2 }]}>
              {t('passenger.home.etaApproaching')}
            </Text>
          )}
          {nextTargetStop && (
            <View style={styles.inlineAlertRow}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: isAlertArmed }}
                accessibilityLabel={isAlertArmed ? t('passenger.home.alertOff') : t('passenger.home.alertMe')}
                onPress={() => toggleRideAlert(nextTargetStop)}
                style={[
                  styles.alertBtnQuiet,
                  { backgroundColor: isAlertArmed ? colors.actionButton : colors.actionTint },
                ]}
              >
                <Ionicons
                  aria-hidden
                  name={isAlertArmed ? 'notifications' : 'notifications-outline'}
                  size={13.5}
                  color={isAlertArmed ? Colors.white : colors.action}
                />
                <Text style={[styles.alertBtnQuietText, { color: isAlertArmed ? Colors.white : colors.action }]}>
                  {isAlertArmed
                    ? t('passenger.home.alertOn', { minutes: alertThreshold })
                    : t('passenger.home.alertMe')}
                </Text>
              </TouchableOpacity>
              {isAlertArmed && (
                <View style={styles.thresholdWrap}>
                  <SegmentedControl
                    size="sm"
                    options={RIDE_ALERT_THRESHOLDS.map(mins => ({
                      value: String(mins),
                      label: t('passenger.home.alertThreshold', { minutes: mins }),
                    }))}
                    value={String(alertThreshold)}
                    onChange={val => selectAlertThreshold(Number(val) as RideAlertThreshold)}
                  />
                </View>
              )}
            </View>
          )}
        </View>
        <View style={[styles.etaTile, etaMinutesDisplay != null ? [styles.etaTileLive, { backgroundColor: colors.paleGreen }] : [styles.etaTileIdle, { backgroundColor: colors.sand }]]}>
          <Text style={[styles.etaBig, { color: etaMinutesDisplay != null ? colors.brandGreen : colors.subtleGray }]}>
            {etaMinutesDisplay != null ? `${etaMinutesDisplay}` : '—'}
          </Text>
          <Text style={[styles.etaUnit, { color: etaMinutesDisplay != null ? colors.brandGreen : colors.subtleGray }]}>
            {etaMinutesDisplay != null ? 'min' : t('passenger.home.nextEjeep')}
          </Text>
        </View>
      </View>

      {isAlertArmed && rideAlertEval && (
        <Text accessibilityLiveRegion="polite" style={[styles.alertStatusLine, { color: colors.action }]}>
          {rideAlertEval.status === 'no_live_units'
            ? t('passenger.home.alertNoLive', { minutes: alertThreshold })
            : rideAlertEval.status === 'waiting_eta'
              ? t('passenger.home.alertWaitingEta', { count: rideAlertEval.liveCount })
              : t('passenger.home.alertWatching', {
                  stop: alertWatch!.name,
                  unit: rideAlertEval.nextUnit.unitLabel,
                  minutes: rideAlertEval.nextUnit.etaMinutes,
                })}
        </Text>
      )}
    </View>
  );

  const guideTabBody = (
    <View style={styles.tabBody}>
      {trackingCard}
      {glanceCard}
      {liveMonitorCard}
      {directionStrip}
      {place && result}
      {(Boolean(vehicleError) || displayed.length > 0) && (
        <View style={styles.mapCaption}>
          <Ionicons name="bus-outline" size={18} color={colors.subtleGray} />
          <Text style={[s.muted, { flex: 1, color: colors.subtleGray }]}>
            {vehicleError ? t('passenger.home.statuses.' + vehicleError, vehicleError) : t('passenger.home.tapForSpeed')}
          </Text>
          {displayed.length > 0 && (
            <TouchableOpacity accessibilityRole="button" onPress={() => map.current?.fitPoints?.(displayed)}>
              <Text style={[styles.mapLink, { color: colors.action }]}>{t('passenger.home.showUnit', { total: displayed.length, unit: displayed.length === 1 ? 'e-jeep' : 'e-jeeps' })}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );

  const lineTabBody = (
    <View style={styles.tabBody}>
      {!routeStops.length && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.home.liveLineEmpty')}</Text>}
      <View style={[styles.lineCard, { backgroundColor: colors.paper, borderColor: colors.border }]}>
        {lineStops.map((stop, index) => (
          <TouchableOpacity
            key={stop.id}
            accessibilityRole="button"
            onPress={stop.onPress}
            style={styles.lineStopPress}
          >
            <PassengerRouteRow
              first={index === 0}
              last={index === lineStops.length - 1}
              color={stop.color === Colors.action ? colors.action : colors.brandGreen}
              active={stop.active}
              badge={stop.badge}
            >
              <Text style={[styles.rowTitle, { color: colors.ink }]}>{stop.name}</Text>
              <Text style={[s.muted, { color: colors.subtleGray }]}>{stop.subtitle}</Text>
            </PassengerRouteRow>
          </TouchableOpacity>
        ))}
      </View>
      {trackingCard}
    </View>
  );

  const stopsTabBody = (
    <View style={styles.tabBody}>
      {journeyControls}
      {mapKey}
      <TouchableOpacity accessibilityRole="button" style={[styles.actionRow, { borderColor: colors.border }]} onPress={() => setBoardingOpen(true)}>
        <Ionicons name="shield-checkmark-outline" size={20} color={colors.action} />
        <Text style={[s.label, { flex: 1, color: colors.ink }]}>{t('passenger.home.safeBoarding')}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.borderStrong} />
      </TouchableOpacity>
    </View>
  );

  const activeTabBody = sheetTab === 'guide' ? guideTabBody : sheetTab === 'line' ? lineTabBody : stopsTabBody;

  const followedFix = followedVehicle ? telemetryFix({ ...followedVehicle, captured_at: followedVehicle.recorded_at }) : null;
  const followedLive = followedFix ? locationQuality(followedFix, now) === 'live' : false;
  const followedSpeed = followedLive && followedFix?.speed != null ? followedFix.speed : null;
  const followedSev = followedVehicle?.isSpeeding ? 'over' : speedSeverity(followedSpeed, ESAKAY_OPERATIONS.operatorSpeedCapKph);
  const followedDot = followedLive ? speedPinColor(followedSev) : colors.tertiaryGray;
  const followedBanner = followedVehicle && (
    <View style={[styles.followBanner, glassPillStyle, glassPillBlur]}>
      <View style={[styles.nextLiveDot, { backgroundColor: followedDot }]} />
      <Text style={[styles.followBannerText, { color: colors.ink }]} numberOfLines={1}>
        {`${t('passenger.life360.following')} ${followedVehicle.body_number || followedVehicle.plate_number || 'e-jeep'}`}
      </Text>
      <View style={[styles.followSpeedBadge, { backgroundColor: followedSev === 'over' ? colors.dangerBg : colors.actionTint }]}>
        <Text style={[styles.followSpeedText, { color: followedSev === 'over' ? colors.primaryRed : colors.action }]}>
          {followedSpeed != null ? `${Math.round(followedSpeed)} km/h` : '— km/h'}
        </Text>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('passenger.life360.stopFollow')}
        onPress={() => setFollowingUnitId(null)}
        hitSlop={{ top: 6, right: 6, bottom: 6, left: 6 }}
      >
        <Ionicons aria-hidden name="close-circle" size={18} color={colors.subtleGray} />
      </TouchableOpacity>
    </View>
  );

  const mobileSheetOverlay = (
    <View pointerEvents="box-none" style={[styles.mobileMapFabRow, sheetSnap === 'closed' && styles.mobileMapFabSpread]}>
        {sheetSnap === 'closed' && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('passenger.home.sheetShow')}
            onPress={() => {
              triggerHaptic('light');
              setSheetSnap('peek');
            }}
            style={[styles.showDrawerPill, { backgroundColor: colors.actionButton }]}
          >
            <Ionicons aria-hidden name="chevron-up" size={16} color={Colors.white} />
            <Text style={styles.showDrawerText}>{t('passenger.home.sheetShow')}</Text>
          </TouchableOpacity>
        )}
        <View pointerEvents="box-none" style={styles.mobileMapFabGroup}>
          {(referenceLines.length > 0 || publishedLines.length > 0) && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('passenger.home.fullRoute')}
              onPress={() => {
                setFollowingUnitId(null);
                map.current?.fitPoints?.([...referenceLines, ...publishedLines].flatMap(line => line.coordinates));
              }}
              style={[styles.mapPillBtn, glassPillStyle, glassPillBlur]}
            >
              <Ionicons aria-hidden name="scan-outline" size={15} color={colors.ink} />
              <Text style={[styles.mapPillText, { color: colors.ink }]}>{t('passenger.home.fullRoute')}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={locationFresh ? t('passenger.map.centerOnLocation') : locationAction}
            onPress={() => (locationFresh && fix ? map.current?.centerOn(fix.latitude, fix.longitude) : void enableLocation())}
            style={[styles.mapIconPill, glassPillStyle, glassPillBlur]}
          >
            <Ionicons name="locate" size={18} color={locationFresh ? colors.action : colors.ink} />
          </TouchableOpacity>
        </View>
    </View>
  );

  if (wide) {
    return (
      <View style={[styles.desktopSplit, { backgroundColor: colors.canvas }]}>
        <ScrollView ref={scroll} style={[styles.desktopRail, { backgroundColor: colors.canvas, borderRightColor: colors.border }]} contentContainerStyle={styles.desktopRailContent} keyboardShouldPersistTaps="always">
          <PassengerDestinationSearch key={user?.id} scope={searchScope} selectedName={place?.name || destination?.name || ''} online={isConnected} onSelect={choosePlace} />
          {quickChips}
          <View style={[styles.desktopSheetSurface, { backgroundColor: colors.canvas }]}>
            {noticesBanner}
            {noLoadingBanner}
            {rideAlertBanner}
            {sheetTabs}
            {inspectedPinCard}
            {activeTabBody}
          </View>
        </ScrollView>
        <View style={[styles.desktopMapPane, { backgroundColor: colors.mapCanvas }]}>
          {mapNode}
          {mapOverlays}
          {followedBanner && (
            <View pointerEvents="box-none" style={styles.desktopFollowSlot}>
              {followedBanner}
            </View>
          )}
        </View>
      </View>
    );
  }

  const effectiveCanvasHeight = canvasHeight > 200 ? canvasHeight : Math.max(480, (height || 760) - 68);
  const mobileSheetHeader = (
    <View style={styles.sheetHeaderStack}>
      <PassengerDestinationSearch
        key={user?.id}
        floating
        liveCount={displayed.length}
        scope={searchScope}
        selectedName={place?.name || destination?.name || ''}
        online={isConnected}
        onSelect={choosePlace}
        onFocusChange={isFocused => {
          if (isFocused) setSheetSnap('full');
        }}
      />
      {quickChips}
      {sheetTabs}
    </View>
  );

  return (
    <View
      style={[styles.mobileMapRoot, { backgroundColor: colors.mapCanvas }]}
      onLayout={event => {
        const nextH = Math.round(event.nativeEvent.layout.height);
        if (nextH > 200 && Math.abs(nextH - canvasHeight) > 4) setCanvasHeight(nextH);
      }}
    >
      <View style={styles.mobileMapCanvas}>{mapNode}</View>
      {followedBanner && sheetSnap !== 'full' && (
        <View pointerEvents="box-none" style={styles.mobileFollowSlot}>
          {followedBanner}
        </View>
      )}

      <TransitBottomSheet
        containerHeight={effectiveCanvasHeight}
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        resizeLabel={t('passenger.home.sheetExpand')}
        hideLabel={t('passenger.home.sheetHide')}
        topOverlay={mobileSheetOverlay}
        header={mobileSheetHeader}
        scrollRef={scroll}
      >
        {noticesBanner}
        {noLoadingBanner}
        {rideAlertBanner}
        {inspectedPinCard}
        {activeTabBody}
      </TransitBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  textButton: { minHeight: 42, justifyContent: 'center', alignSelf: 'flex-start' },
  mapKey: {
    padding: 14,
    gap: 8,
    borderRadius: 16,
    backgroundColor: Colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  mapKeyHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  mapDirections: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  mapDirection: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28 },
  mapStroke: { width: 20, height: 4, borderRadius: 2 },
  mapKeyText: { color: Colors.ink, fontSize: 13, fontWeight: '500' },
  mapLink: { color: Colors.action, fontSize: 14, fontWeight: '600', paddingVertical: 4 },
  pinDetail: {
    padding: 12,
    gap: 4,
    borderRadius: 14,
    backgroundColor: Colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  home: { flexGrow: 1, backgroundColor: Colors.canvas, paddingBottom: 28 },
  layout: { width: '100%', alignSelf: 'center', backgroundColor: Colors.canvas },
  desktopSplit: { flex: 1, flexDirection: 'row', backgroundColor: Colors.canvas },
  desktopRail: {
    width: 400,
    maxWidth: 400,
    minWidth: 356,
    backgroundColor: Colors.canvas,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Colors.border,
  },
  desktopRailContent: { flexGrow: 1, paddingBottom: 32 },
  desktopSheetSurface: { backgroundColor: Colors.canvas, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, gap: 12 },
  desktopMapPane: { flex: 1, position: 'relative', minHeight: 520, backgroundColor: '#edf1f3' },
  desktopFollowSlot: { position: 'absolute', left: 12, top: 54, zIndex: 15 },
  mobileMapRoot: { flex: 1, position: 'relative', overflow: 'hidden', backgroundColor: '#edf1f3' },
  mobileMapCanvas: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheetHeaderStack: { gap: 10, zIndex: 10 },
  mobileFollowSlot: { position: 'absolute', left: 14, right: 14, top: Platform.OS === 'web' ? 62 : 104, zIndex: 5 },
  followBanner: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
    maxWidth: '100%',
  },
  followBannerText: { fontSize: 12.5, fontWeight: '600', flexShrink: 1 },
  followSpeedBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2.5 },
  followSpeedText: { fontSize: 11.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  circleCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  circleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  circleHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  circleCountPill: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  circleCountText: { fontSize: 10.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  capMiniText: { fontSize: 10.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  circleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 58,
    paddingVertical: 9,
  },
  circleAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  circleAvatarDashed: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleAvatarCode: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  circleCornerDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  circleRowBody: { flex: 1, minWidth: 0, gap: 2 },
  circleTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  circleName: { fontSize: 14.5, fontWeight: '600', letterSpacing: -0.15 },
  circleSub: { fontSize: 12, lineHeight: 16 },
  circleMiniChip: { borderRadius: 999, paddingHorizontal: 6.5, paddingVertical: 1.5 },
  circleMiniChipText: { fontSize: 10, fontWeight: '700' },
  circleSpeedPill: {
    minWidth: 50,
    borderRadius: 11,
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleSpeedVal: { fontSize: 15, lineHeight: 17, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  circleSpeedUnit: { fontSize: 9, fontWeight: '600' },
  circleActionPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  circleActionText: { fontSize: 12, fontWeight: '600' },
  circleDivider: { height: StyleSheet.hairlineWidth, marginLeft: 49 },
  mobileMapFabRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8 },
  mobileMapFabSpread: { justifyContent: 'space-between' },
  mobileMapFabGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  showDrawerPill: {
    minHeight: 40,
    paddingHorizontal: 15,
    borderRadius: 999,
    backgroundColor: Colors.action,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  showDrawerText: { fontSize: 13.5, fontWeight: '600', color: Colors.white, letterSpacing: -0.1 },
  chipsRow: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4, gap: 8, backgroundColor: Colors.canvas },
  floatingChipsRow: { paddingVertical: 1, gap: 8 },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.paper,
  },
  quickChipFloating: {
    backgroundColor: Colors.sand,
    borderColor: 'rgba(28, 28, 30, 0.06)',
  },
  quickChipSaved: {
    borderColor: 'rgba(6, 118, 82, 0.3)',
    backgroundColor: Colors.paleGreen,
  },
  quickChipText: { fontSize: 13, fontWeight: '500', color: Colors.ink, letterSpacing: -0.1 },
  quickChipMuted: { fontSize: 13, fontWeight: '500', color: Colors.subtleGray },
  nextCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.paper,
    padding: 14,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  nextEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nextLiveDot: { width: 7, height: 7, borderRadius: 4 },
  nextSubtle: { fontSize: 13, lineHeight: 18, color: Colors.subtleGray },
  unitMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 },
  unitCodeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.actionTint,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  nextUnitCodeText: { fontSize: 11.5, fontWeight: '600', color: Colors.action, fontVariant: ['tabular-nums'] },
  seatMiniPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  seatMiniText: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  alertControlRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  thresholdWrap: {
    width: 118,
  },
  inlineAlertRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  alertBtnQuiet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 30,
    paddingHorizontal: 11,
    borderRadius: 999,
  },
  alertBtnQuietText: { fontSize: 12, fontWeight: '600', letterSpacing: -0.1 },
  alertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: Colors.action,
  },
  alertBtnArmed: {
    backgroundColor: Colors.actionTint,
    borderWidth: 1,
    borderColor: Colors.action,
  },
  alertBtnText: { fontSize: 13, fontWeight: '600', color: Colors.white, letterSpacing: -0.1 },
  alertBtnTextArmed: { color: Colors.action },
  alertStatusLine: { fontSize: 12, lineHeight: 17, fontWeight: '500', color: Colors.action },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: Colors.midnight,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.navyBorder,
  },
  alertBannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBannerTitle: { fontSize: 14, fontWeight: '600', color: Colors.white, fontVariant: ['tabular-nums'] },
  alertBannerMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  alertBannerSub: { fontSize: 12, lineHeight: 17, color: Colors.onDarkMuted },
  alertDismissBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.navyElevated, alignItems: 'center', justifyContent: 'center' },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
  },
  mapBadge: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: Colors.glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.glassBorder,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  mapBadgeLive: { borderColor: 'rgba(6, 118, 82, 0.35)' },
  mapBadgeLeft: { left: 12, top: 12 },
  mapStatusDot: { width: 7, height: 7, borderRadius: 4 },
  mapBadgeText: { fontSize: 12, fontWeight: '600', color: Colors.ink, fontVariant: ['tabular-nums'] },
  mapBadgeRightGroup: { position: 'absolute', right: 12, bottom: 28, flexDirection: 'row', alignItems: 'center', gap: 8 },
  mapPillBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: Colors.glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.glassBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  mapPillText: { fontSize: 12.5, fontWeight: '600', color: Colors.ink, letterSpacing: -0.1 },
  mapIconPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sheetSurface: { backgroundColor: Colors.paper, borderTopLeftRadius: 22, borderTopRightRadius: 22, marginTop: -16, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, gap: 12 },
  tabBody: { gap: 10 },
  directionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dirPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.paper,
  },
  dirPillSelected: { backgroundColor: Colors.actionTint, borderColor: Colors.action },
  dirDot: { width: 7, height: 7, borderRadius: 4 },
  dirLabel: { fontSize: 12.5, fontWeight: '500', color: Colors.subtleGray },
  dirLabelSelected: { color: Colors.action, fontWeight: '600' },
  glanceCard: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, backgroundColor: Colors.paper, padding: 14 },
  glanceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  glanceMain: { flex: 1, minWidth: 0, gap: 3 },
  glanceEyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 0.3, textTransform: 'uppercase', color: Colors.subtleGray },
  glanceStop: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3, color: Colors.ink },
  glanceEnableBtn: { minHeight: 40, paddingHorizontal: 14, borderRadius: 10, backgroundColor: Colors.action, flexDirection: 'row', alignItems: 'center', gap: 6 },
  glanceEnableText: { fontSize: 13, fontWeight: '600', color: Colors.white },
  etaTile: { minWidth: 66, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  etaTileLive: { backgroundColor: Colors.paleGreen, borderColor: 'rgba(6, 118, 82, 0.3)' },
  etaTileIdle: { backgroundColor: Colors.sand, borderColor: 'transparent' },
  etaBig: { fontSize: 22, fontWeight: '700', color: Colors.brandGreen, fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  etaUnit: { fontSize: 10.5, fontWeight: '600', color: Colors.brandGreen },
  unitDarkCard: {
    backgroundColor: Colors.paper,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  unitDarkTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  unitPillBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.action, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  unitPillText: { fontSize: 13, fontWeight: '600', color: Colors.white },
  unitDarkSpeed: { fontSize: 20, fontWeight: '700', color: Colors.ink, fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  unitDarkMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  seatDarkBadge: { backgroundColor: Colors.paleGreen, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  seatDarkBadgeText: { fontSize: 12, fontWeight: '600', color: Colors.brandGreen },
  unitDarkGps: { fontSize: 12, color: Colors.subtleGray },
  lineCard: { borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, borderRadius: 16, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4, backgroundColor: Colors.paper },
  lineStopPress: { minHeight: 54 },
  shareRideBtn: { minHeight: 46, borderRadius: 12, backgroundColor: Colors.actionTint, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
  shareRideText: { fontSize: 14, fontWeight: '600', color: Colors.action },
  rideDetails: { paddingHorizontal: 4, paddingBottom: 4 },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 58,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.paper,
  },
  locationAction: { fontSize: 13.5, fontWeight: '600', color: Colors.action },
  result: { gap: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, borderRadius: 16, padding: 16, backgroundColor: Colors.paper },
  resultHeading: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, color: Colors.ink },
  itinerary: { gap: 12, paddingVertical: 4 },
  itineraryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itineraryText: { flex: 1, gap: 2 },
  fareLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.actionTint,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  mapColumn: { backgroundColor: Colors.paper },
  mapCaption: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingVertical: 6 },
  tools: { width: '100%', maxWidth: 960, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8 },
  details: { gap: 8 },
  manual: { gap: 10, paddingBottom: 8 },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, borderBottomWidth: 1, borderColor: Colors.border },
  mapContainer: {
    height: 300,
    position: 'relative',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
  },
  bottomSheetSurface: {
    flex: 1,
    backgroundColor: Colors.paper,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    marginTop: -12,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 12,
    borderTopWidth: 1,
    borderColor: Colors.border,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    alignSelf: 'center',
    marginBottom: 4,
  },
  stopBadgePill: {
    backgroundColor: Colors.paleGreen,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginTop: 2,
  },
  stopBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.brandGreen,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
  },
  unitIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.paleGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.ink,
  },
  rowSubtitle: {
    fontSize: 13,
    color: Colors.subtleGray,
    marginTop: 2,
  },
  sheetScreen: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 32,
    gap: 14,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    padding: 4,
    marginLeft: -4,
  },
  subHeaderTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.ink,
  },
  mapFrameSmall: {
    height: 210,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    position: 'relative',
  },
  loadingBayOverlay: {
    position: 'absolute',
    right: 12,
    top: 12,
    backgroundColor: Colors.paleGreen,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.brandGreen,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  loadingBayOverlayText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brandGreen,
  },
  boardingStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.paleGreen,
  },
  boardingStatusDanger: {
    backgroundColor: Colors.dangerBg,
  },
  stopSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  unitRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  unitCodeText: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.ink,
  },
  seatBadge: {
    backgroundColor: Colors.paleGreen,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  seatBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brandGreen,
  },

  rideHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  linkedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.paleGreen,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  linkedPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.brandGreen,
  },
  sheetHeading: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.ink,
  },
  kvList: {
    borderTopWidth: 1,
    borderColor: Colors.border,
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: Colors.border,
  },
  kvLabel: {
    fontSize: 14,
    color: Colors.subtleGray,
  },
  kvValue: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.ink,
  },
  actionRowsGroup: {
    marginTop: 4,
  },
  endRideBtn: {
    alignSelf: 'center',
    paddingVertical: 10,
    marginTop: 4,
  },
  endRideText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.subtleGray,
  },
});
