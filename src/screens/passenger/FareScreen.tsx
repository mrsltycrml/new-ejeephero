import { useTranslation } from 'react-i18next';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Switch, Linking, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { passengerStyles as s, PassengerSelect } from '../../components/PassengerUI';
import { FormScrollView } from '../../components/AppUI';
import LeafletMap from '../../components/LeafletMap';
import SegmentedControl from '../../components/SegmentedControl';
import { Colors } from '../../constants/theme';
import { FARE_MATRIX_EFFECTIVE_FROM, FARE_MATRIX_OLD_BY_KM } from '../../constants/fareMatrixReference';
import { useAppTheme } from '../../contexts/ThemeContext';
import { usePassengerJourney } from '../../contexts/PassengerJourneyContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLocation } from '../../contexts/LocationContext';
import { loadPassengerFareMatrices, loadPassengerRideSegments, loadPassengerWalkLinks } from '../../services/passengerDataService';
import type { TransitResult } from '../../services/offlineTransitService';
import { findVerifiedSavings, quotePassengerFare, validFareMatrix, verifiedRideDistance } from '../../services/passengerFare';
import type { FarePassengerType } from '../../services/fareCalculator';
import { manilaDateKey } from '../../utils/reportingPeriod';
import { estimatePairDistanceKm, passengerStopOptions, verifiedRoute, verifiedStop } from '../../services/routeMap';
import { nearbyFareBoardingStop } from '../../services/passengerTrip';
import { passengerMapOverview } from '../../services/passengerMapOverview';
import { distanceMeters } from '../../services/passengerSafety';
import type { Point } from '../../services/locationQuality';

const TYPES: FarePassengerType[] = ['regular', 'student', 'senior', 'pwd'];
const peso = (amount: number) => `₱${amount.toFixed(2)}`;
type PickedFarePoint = { id: string; name: string; point: Point };

function closestFarePoint(target: Point, points: PickedFarePoint[], excludeId?: string): PickedFarePoint | null {
  let best: PickedFarePoint | null = null;
  let bestDist = Infinity;
  for (const item of points) {
    if (item.id === excludeId) continue;
    const d = distanceMeters(target, item.point);
    if (d < bestDist) {
      bestDist = d;
      best = item;
    }
  }
  return best;
}

function defaultFarePair(
  points: PickedFarePoint[],
  routeLines: Point[][],
  userPoint: Point | null,
  destination: { name: string; latitude: number; longitude: number } | null | undefined,
): [PickedFarePoint, PickedFarePoint] | null {
  if (points.length < 2) return null;
  const primary = routeLines.find(line => line.length >= 2);
  const startBase = primary ? closestFarePoint(primary[0], points) ?? points[0] : points[0];
  const endBase = primary
    ? closestFarePoint(primary[primary.length - 1], points, startBase.id) ?? points[points.length - 1]
    : points[points.length - 1];
  let to: PickedFarePoint = endBase;
  if (destination && Number.isFinite(destination.latitude) && Number.isFinite(destination.longitude)) {
    const destPoint = { latitude: destination.latitude, longitude: destination.longitude };
    to = points.find(p => distanceMeters(destPoint, p.point) <= 40) ?? { id: 'pin:to', name: destination.name, point: destPoint };
  }
  let from: PickedFarePoint = startBase;
  if (userPoint) {
    const near = closestFarePoint(userPoint, points);
    if (near && distanceMeters(userPoint, near.point) <= 5000) from = near;
  }
  if (distanceMeters(from.point, to.point) < 5) from = from.id === startBase.id ? endBase : startBase;
  if (distanceMeters(from.point, to.point) < 5) {
    const alt = points.find(p => distanceMeters(p.point, to.point) >= 5);
    if (!alt) return null;
    from = alt;
  }
  return [from, to];
}

function usePlanningRows<T>(read: () => Promise<T[]>, catalog: TransitResult, owner?: string) {
  const [result, setResult] = useState<{ catalog: TransitResult; owner?: string; rows: T[] | null }>();
  useEffect(() => {
    let active = true;
    const finish = (rows: T[] | null) => { if (active) setResult({ catalog, owner, rows }); };
    void read().then(finish, () => finish(null));
    return () => { active = false; };
  }, [read, catalog, owner]);
  return result?.catalog === catalog && result.owner === owner ? result.rows : undefined;
}

export default function FareScreen({ navigation, route: screenRoute }: any) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const { transit, refreshTransit, selectedRouteId, setSelectedRouteId, boardingStop, setBoardingStop, alightingStop, setAlightingStop, destinationPlace, showWalk, getJourneyVersion } = usePassengerJourney();
  const journeyVersion = getJourneyVersion();
  const { user } = useAuth();
  const { now, fix, foreground, errorMsg } = useLocation();
  const matrices = usePlanningRows(loadPassengerFareMatrices, transit, user?.id);
  const segments = usePlanningRows(loadPassengerRideSegments, transit, user?.id);
  const walks = usePlanningRows(loadPassengerWalkLinks, transit, user?.id);
  const [refreshing, setRefreshing] = useState(false);
  const [mode, setMode] = useState<'distance' | 'stops'>('stops');
  const manualModeRef = useRef(false);
  const manualPickRef = useRef(false);
  const autoDestRef = useRef<string | null>(null);
  const gpsSeededRef = useRef(false);
  useEffect(() => {
    if (screenRoute?.params?.showSelectedStops) {
      manualModeRef.current = true;
      setMode('stops');
    }
  }, [screenRoute?.params?.showSelectedStops]);
  const [type, setType] = useState<FarePassengerType>('regular');
  const [fromPick, setFromPick] = useState<PickedFarePoint | null>(null);
  const [toPick, setToPick] = useState<PickedFarePoint | null>(null);
  const [activeSlot, setActiveSlot] = useState<'from' | 'to'>('from');
  const [stepFree, setStepFree] = useState(false);
  const [walkExpanded, setWalkExpanded] = useState(false);
  const [matrixExpanded, setMatrixExpanded] = useState(false);
  const [matrixCompare, setMatrixCompare] = useState<'new' | 'compare'>('compare');
  const [maxWalk, setMaxWalk] = useState(500);
  const scroll = useRef<React.ElementRef<typeof FormScrollView>>(null);
  const route = !selectedRouteId && transit.routes.length === 1 ? transit.routes[0] : transit.routes.find(item => item.id === selectedRouteId);
  useEffect(() => {
    setFromPick(null);
    setToPick(null);
    setActiveSlot('from');
    manualModeRef.current = false;
    manualPickRef.current = false;
    autoDestRef.current = null;
    gpsSeededRef.current = false;
  }, [route?.id]);
  const stops = transit.terminals.filter(stop => stop.route_id === route?.id).sort((a, b) => a.sequence_order - b.sequence_order);
  const boardingOptions = passengerStopOptions(stops, 'board', alightingStop);
  const alightingOptions = passengerStopOptions(stops, 'alight', boardingStop);
  const overview = route ? passengerMapOverview(transit.routes, transit.terminals, transit.routes.length > 1 ? route.id : null) : null;
  const pickablePoints: PickedFarePoint[] = [
    ...stops.filter(verifiedStop).map(stop => ({
      id: `stop:${stop.id}`,
      name: stop.name,
      point: { latitude: stop.latitude, longitude: stop.longitude },
    })),
    ...(overview?.landmarks ?? []).map(pin => ({
      id: `landmark:${pin.id}`,
      name: pin.name,
      point: pin.point,
    })),
  ];
  const routeLines = [
    ...(route && verifiedRoute(route) ? [route.coordinates] : []),
    ...(overview?.referenceLines.map(line => line.coordinates) ?? []),
  ];
  const samePoint = Boolean(fromPick && toPick && distanceMeters(fromPick.point, toPick.point) < 5);
  const estimated = mode === 'distance' && fromPick && toPick && !samePoint
    ? estimatePairDistanceKm(fromPick.point, toPick.point, routeLines)
    : null;
  const applyPick = (item: PickedFarePoint) => {
    manualPickRef.current = true;
    if (activeSlot === 'from') {
      setFromPick(item);
      setActiveSlot('to');
    } else {
      setToPick(item);
    }
  };
  const pickedPins = [
    ...(fromPick ? [{ id: 'fare-pick-from', name: fromPick.name, role: 'Board' as const, isSelected: true, ...fromPick.point }] : []),
    ...(toPick ? [{ id: 'fare-pick-to', name: toPick.name, role: 'Alight' as const, isSelected: true, ...toPick.point }] : []),
  ];
  const today = manilaDateKey(new Date(now));
  const matrix = matrices?.find(item => route && validFareMatrix(item, route.id, today));
  const canAutoLandmarkEstimate = Boolean(
    matrix && (!boardingOptions.length || !alightingOptions.length) && pickablePoints.length >= 2,
  );
  const hasUserFix = Boolean(foreground && !errorMsg && fix);
  useEffect(() => {
    if (!canAutoLandmarkEstimate) return;
    if (!manualModeRef.current && mode !== 'distance') setMode('distance');
    if (manualPickRef.current) return;
    const destId = destinationPlace?.id ?? null;
    const destChanged = destId !== autoDestRef.current;
    const gpsArrived = hasUserFix && !gpsSeededRef.current;
    if ((!fromPick && !toPick) || destChanged || gpsArrived) {
      const pair = defaultFarePair(pickablePoints, routeLines, hasUserFix ? fix! : null, destinationPlace);
      if (pair) {
        autoDestRef.current = destId;
        if (hasUserFix) gpsSeededRef.current = true;
        setFromPick(pair[0]);
        setToPick(pair[1]);
        setActiveSlot('to');
      }
    }
  }, [canAutoLandmarkEstimate, route?.id, destinationPlace?.id, hasUserFix]);
  const km = mode === 'distance' ? (estimated ? estimated.km : null)
    : boardingStop && alightingStop && route && segments && boardingStop.sequence_order < alightingStop.sequence_order
      ? verifiedRideDistance(boardingStop.id, alightingStop.id, route.id, segments, stops) : null;
  const quote = route && km != null ? quotePassengerFare(km, type, route, matrix, today) : null;
  const nearbyBoarding = mode === 'stops' && !boardingStop && alightingStop && segments &&
    transit.status === 'ready' && !refreshing && foreground && !errorMsg
    ? nearbyFareBoardingStop(fix, now, alightingStop, stops, segments) : null;
  const savings = !refreshing && mode === 'stops' && route && boardingStop && alightingStop && matrices && segments && walks
    ? findVerifiedSavings({ originId: boardingStop.id, destinationId: alightingStop.id, routeId: route.id, type, stops,
      segments, walks, matrix, stepFreeOnly: stepFree, maxWalkMeters: maxWalk, date: today }) : null;
  const category = t('passenger.fare.' + type);
  const fareError = matrices === null ? t('passenger.fare.refreshError')
    : mode === 'stops' && segments === null ? t('passenger.fare.distanceUnavailable') : '';
  const loading = refreshing || matrices === undefined || (mode === 'stops' && segments === undefined);
  function fareHint() {
    if (!transit.routes.length) return transit.status === 'ready' ? t('passenger.fare.noActiveRoutes') : t('passenger.fare.loadRoutes');
    if (!route) return t('passenger.fare.chooseRoute');
    if (!matrix) return t('passenger.fare.askTable');
    if (mode === 'distance') {
      if (!km || km <= 0) return t('passenger.fare.knownDistance');
      return t('passenger.fare.outsideTable');
    }
    if (!boardingOptions.length || !alightingOptions.length) return t('passenger.fare.unknownStops');
    if (!boardingStop || !alightingStop) return t('passenger.fare.choosePair');
    return km == null ? t('passenger.fare.unconfirmedDistance') : t('passenger.fare.outsideTable');
  }
  function walkHint() {
    if (mode !== 'stops') return t('passenger.fare.compareBoarding');
    if (walks === null || matrices === null || segments === null) return t('passenger.fare.refreshComparison');
    if (loading || walks === undefined) return t('passenger.fare.loadingWalks');
    if (!route) return transit.routes.length ? t('passenger.fare.walkRoute') : t('passenger.fare.refreshRoutes');
    const stopIds = new Set(stops.map(stop => stop.id));
    if (!walks.some(walk => stopIds.has(walk.from_stop_id) && stopIds.has(walk.to_stop_id))) return t('passenger.fare.noWalks');
    if (!matrix) return t('passenger.fare.matrixNeeded');
    if (!boardingOptions.length || !alightingOptions.length) return t('passenger.fare.confirmStops');
    return savings ? t('passenger.fare.reasons.' + savings.reason, savings.reason) : t('passenger.fare.choosePair');
  }
  const stopPrompt = (boarding: boolean) => {
    if (!route) return t('passenger.fare.routeFirst');
    if (!stops.length && transit.status === 'unavailable') return t('passenger.fare.refreshStops');
    if (boarding && alightingStop && passengerStopOptions(stops, 'board', null).length) return t('passenger.fare.clearDropHint');
    if (!boarding && boardingStop && passengerStopOptions(stops, 'alight', null).length) return t('passenger.fare.clearBoardHint');
    return boarding ? t('passenger.fare.askBoard') : t('passenger.fare.askDrop');
  };
  const refresh = async () => {
    setRefreshing(true);
    try { await refreshTransit(); } finally { setRefreshing(false); }
  };

  const cardSurface = { backgroundColor: colors.paper, borderColor: colors.border };
  const activeBracketKm = matrix && km != null ? matrix.brackets.find(b => b.up_to_km >= km)?.up_to_km ?? null : null;
  const supportsOldCompare = Boolean(matrix && matrix.effective_from === FARE_MATRIX_EFFECTIVE_FROM);
  const baseBracket = matrix?.brackets[0] ?? null;

  return (
    <FormScrollView ref={scroll} style={[s.screen, { backgroundColor: colors.canvas }]} contentContainerStyle={[s.content, styles.layout]}>
      <View style={[s.heroBanner, styles.pageHeader]}>
        <View style={styles.headingRow}>
          <Text style={[styles.eyebrowText, { color: colors.subtleGray }]}>{t('passenger.fare.estimateEyebrow')}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.fare.refreshAll')} accessibilityState={{ disabled: refreshing }}
            disabled={refreshing} onPress={() => void refresh()} style={[styles.refreshPill, cardSurface, refreshing && { opacity: 0.6 }]}>
            <Ionicons aria-hidden name="refresh-outline" size={15} color={colors.action} />
            <Text style={[styles.refreshLabel, { color: colors.action }]}>{t('passenger.fare.refresh')}</Text>
          </TouchableOpacity>
        </View>
        <Text accessibilityRole="header" style={[s.heroTitle, { color: colors.ink }]}>{t('passenger.nav.fare')}</Text>
      </View>

      <View style={[styles.quoteCard, cardSurface]}>
        {fareError ? <Text accessibilityRole="alert" style={[styles.ticketDetail, { color: colors.subtleGray }]}>{fareError}</Text>
          : loading ? <Text accessibilityLiveRegion="polite" style={[styles.ticketDetail, { color: colors.subtleGray }]}>{t('passenger.fare.loading')}</Text>
          : quote ? <>
            <View style={styles.total}>
              <Text style={[styles.ticketEyebrow, { color: colors.subtleGray }]}>{t('passenger.fare.payable', { category })}</Text>
              <Text style={[styles.amount, { color: colors.ink }]}>{peso(quote.amount)}</Text>
              {mode === 'distance' && fromPick && toPick && (
                <Text style={[styles.ticketDetail, { color: colors.ink, fontWeight: '600' }]} numberOfLines={2}>
                  {`${fromPick.name} → ${toPick.name}`}
                </Text>
              )}
              <Text style={[styles.ticketDetail, { color: colors.subtleGray }]}>{route!.name} · {t(mode === 'distance' ? 'passenger.fare.enteredKm' : 'passenger.fare.rideKm', { km: km!.toFixed(2) })}</Text>
            </View>
            <View style={[styles.ticketFooter, { borderTopColor: colors.border }]}>
              <Text style={[styles.ticketDetail, { color: colors.subtleGray }]}>{t('passenger.fare.discountBreakdown', { regular: peso(quote.regular), discount: peso(quote.discount) })}</Text>
              <Text style={[styles.ticketDetail, { color: colors.subtleGray }]}>{t(quote.effective_to ? 'passenger.fare.dateRange' : 'passenger.fare.effective', {
                start: quote.effective_from, end: quote.effective_to, verified: new Date(quote.verified_at).toLocaleDateString(),
              })}</Text>
              <Text style={[styles.payOnboardNote, { color: colors.subtleGray }]}>{t('passenger.fare.payOnboardNote')}</Text>
              <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(quote.source)} style={styles.source}>
                <Text style={[styles.sourceText, { color: colors.action }]}>{t('passenger.fare.source')}</Text>
                <Ionicons aria-hidden name="open-outline" size={15} color={colors.action} />
              </TouchableOpacity>
            </View>
          </> : <>
            {mode === 'distance' && estimated != null && (
              <Text style={[styles.heroKmText, { color: colors.action }]}>{t('passenger.fare.autoKmHero', { km: estimated.km.toFixed(2) })}</Text>
            )}
            <Text style={[styles.unavailableTitle, { color: colors.ink }]}>{t('passenger.fare.unavailable')}</Text>
            <Text accessibilityLiveRegion="polite" style={[styles.ticketDetail, { color: colors.subtleGray }]}>{fareHint()}</Text>
            <View style={[styles.onboardPill, { borderTopColor: colors.border }]}>
              <Ionicons aria-hidden name="information-circle-outline" size={15} color={colors.subtleGray} />
              <Text style={[styles.payOnboardNote, { color: colors.subtleGray }]}>{t('passenger.fare.payOnboardNote')}</Text>
            </View>
          </>}
      </View>

      <View style={styles.controls}>
        <View style={[s.section, cardSurface]}>
          {transit.routes.length === 1 && canAutoLandmarkEstimate && route ? (
            <Text style={[styles.singleRouteCaption, { color: colors.subtleGray }]}>{route.name}</Text>
          ) : (
            <PassengerSelect label={t('passenger.home.route')} value={route?.id || ''} inline={transit.routes.length <= 3} disabled={!transit.routes.length}
              options={transit.routes.map(item => ({ value: item.id, label: item.name }))} onSelect={setSelectedRouteId} />
          )}
          {transit.status !== 'ready' && <Text style={[s.muted, { color: colors.subtleGray }]}>{transit.syncedAt ? t('passenger.fare.cached', { date: new Date(transit.syncedAt).toLocaleString() }) : t('passenger.fare.unavailableRoutes')}</Text>}
          {!canAutoLandmarkEstimate && (
            <SegmentedControl
              options={[
                { value: 'stops', label: t('passenger.fare.selectedStops') },
                { value: 'distance', label: t('passenger.fare.enterDistance') },
              ]}
              value={mode}
              onChange={next => {
                manualModeRef.current = true;
                setMode(next);
              }}
            />
          )}
          {mode === 'stops' ? <View style={styles.stopPairCard}>
            <View style={styles.stopPairRail} aria-hidden>
              <View style={[styles.railDot, { backgroundColor: Colors.brandGreen }]} />
              <View style={styles.railLine} />
              <View style={[styles.railDot, { backgroundColor: Colors.action }]} />
            </View>
            <View style={styles.stopPairFields}>
              <PassengerSelect label={t('passenger.home.boardStop')} value={boardingStop?.id || ''} inline={boardingOptions.length <= 3} emptyLabel={stopPrompt(true)}
                options={[...boardingOptions.map(stop => ({ value: stop.id, label: stop.name })), ...(boardingStop ? [{ value: '', label: t('passenger.fare.clearBoard') }] : [])]}
                onSelect={id => setBoardingStop(boardingOptions.find(stop => stop.id === id) || null)} />
              <PassengerSelect label={t('passenger.home.dropStop')} value={alightingStop?.id || ''} inline={alightingOptions.length <= 3} emptyLabel={stopPrompt(false)}
                options={[...alightingOptions.map(stop => ({ value: stop.id, label: stop.name })), ...(alightingStop ? [{ value: '', label: t('passenger.fare.clearDrop') }] : [])]}
                onSelect={id => setAlightingStop(alightingOptions.find(stop => stop.id === id) || null)} />
            </View>
          </View> : <View style={styles.field}>
            <View style={styles.pickSlotRow}>
              <View style={styles.slotSegWrap}>
                <SegmentedControl<'from' | 'to'>
                  size="sm"
                  options={[
                    { value: 'from', label: t('passenger.fare.pickingSlotFrom') },
                    { value: 'to', label: t('passenger.fare.pickingSlotTo') },
                  ]}
                  value={activeSlot}
                  onChange={setActiveSlot}
                />
              </View>
              {fromPick && toPick && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t('passenger.fare.swapPoints')}
                  onPress={() => {
                    manualPickRef.current = true;
                    const prevFrom = fromPick;
                    setFromPick(toPick);
                    setToPick(prevFrom);
                  }}
                  style={styles.quietIconBtn}
                >
                  <Ionicons aria-hidden name="swap-vertical" size={17} color={colors.action} />
                </TouchableOpacity>
              )}
              {(fromPick || toPick) && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t('passenger.fare.clearPoints')}
                  onPress={() => {
                    manualPickRef.current = true;
                    setFromPick(null);
                    setToPick(null);
                    setActiveSlot('from');
                  }}
                  style={styles.quietTextBtn}
                >
                  <Text style={[styles.quietTextLabel, { color: colors.subtleGray }]}>{t('passenger.fare.clearPoints')}</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.pickMapBox}>
              <LeafletMap
                preferMapcn
                interactiveByDefault
                routes={route ? [route] : transit.routes}
                terminals={stops}
                vehicles={[]}
                selectedRouteId={route?.id ?? null}
                passengerOverview={overview}
                pickedPins={pickedPins}
                onSelectTerminal={stop => {
                  if (verifiedStop(stop)) {
                    applyPick({ id: `stop:${stop.id}`, name: stop.name, point: { latitude: stop.latitude, longitude: stop.longitude } });
                  }
                }}
                onSelectLandmark={pin => applyPick({ id: `landmark:${pin.id}`, name: pin.name, point: pin.point })}
                onPickPoint={point => {
                  const nearby = pickablePoints.find(item => distanceMeters(point, item.point) <= 40);
                  applyPick(nearby ?? {
                    id: `pin:${activeSlot}`,
                    name: t('passenger.fare.pinnedPoint', { lat: point.latitude.toFixed(4), lng: point.longitude.toFixed(4) }),
                    point,
                  });
                }}
              />
            </View>

            <Text style={s.muted}>{t('passenger.fare.pickMapHint')}</Text>

            <View style={styles.stopPairCard}>
              <View style={styles.stopPairRail} aria-hidden>
                <View style={[styles.railDot, { backgroundColor: Colors.brandGreen }]} />
                <View style={styles.railLine} />
                <View style={[styles.railDot, { backgroundColor: Colors.action }]} />
              </View>
              <View style={styles.stopPairFields}>
                <PassengerSelect
                  label={t('passenger.fare.pickFrom')}
                  value={fromPick?.id || ''}
                  emptyLabel={t('passenger.fare.pickFromPrompt')}
                  options={[
                    ...(fromPick?.id.startsWith('pin:') ? [{ value: fromPick.id, label: fromPick.name }] : []),
                    ...pickablePoints.map(item => ({ value: item.id, label: item.name })),
                    ...(fromPick ? [{ value: '', label: t('passenger.fare.clearFrom') }] : []),
                  ]}
                  onSelect={id => {
                    manualPickRef.current = true;
                    if (!id) { setFromPick(null); setActiveSlot('from'); return; }
                    const chosen = pickablePoints.find(item => item.id === id);
                    if (chosen) { setFromPick(chosen); if (!toPick) setActiveSlot('to'); }
                  }}
                />
                <PassengerSelect
                  label={t('passenger.fare.pickTo')}
                  value={toPick?.id || ''}
                  emptyLabel={t('passenger.fare.pickToPrompt')}
                  options={[
                    ...(toPick?.id.startsWith('pin:') ? [{ value: toPick.id, label: toPick.name }] : []),
                    ...pickablePoints.map(item => ({ value: item.id, label: item.name })),
                    ...(toPick ? [{ value: '', label: t('passenger.fare.clearTo') }] : []),
                  ]}
                  onSelect={id => {
                    manualPickRef.current = true;
                    if (!id) { setToPick(null); setActiveSlot('to'); return; }
                    const chosen = pickablePoints.find(item => item.id === id);
                    if (chosen) setToPick(chosen);
                  }}
                />
              </View>
            </View>

            {estimated != null && !quote && (
              <View style={[styles.estimatedCard, { backgroundColor: colors.surfaceSoft, borderColor: colors.border }]}>
                <View style={styles.grow}>
                  <Text style={[s.label, { color: colors.ink }]}>{t('passenger.fare.estimatedDistanceLabel')}</Text>
                  <Text style={[s.muted, { color: colors.subtleGray }]}>{t(estimated.basis === 'route' ? 'passenger.fare.basisRoute' : 'passenger.fare.basisStraight')}</Text>
                </View>
                <View style={[styles.estimatedKmBadge, { backgroundColor: colors.actionTint }]}>
                  <Text style={[styles.estimatedKmText, { color: colors.action }]}>{`${estimated.km.toFixed(2)} km`}</Text>
                </View>
              </View>
            )}

            {samePoint && <Text accessibilityRole="alert" style={[s.muted, { color: colors.primaryRed }]}>{t('passenger.fare.samePointError')}</Text>}
            {!samePoint && estimated && estimated.km > 200 && <Text accessibilityRole="alert" style={[s.muted, { color: colors.primaryRed }]}>{t('passenger.fare.distanceRange')}</Text>}
          </View>}
          {mode === 'stops' && nearbyBoarding && <TouchableOpacity accessibilityRole="button" style={[styles.nearbyCard, { backgroundColor: colors.paleGreen }]}
            onPress={() => setBoardingStop(nearbyBoarding.stop)}>
            <Ionicons aria-hidden name="navigate-outline" size={18} color={colors.brandGreen} />
            <View style={styles.grow}>
              <Text style={[s.label, { color: colors.ink }]}>{t('passenger.fare.useNearbyBoarding', { stop: nearbyBoarding.stop.name })}</Text>
              <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.fare.nearbyStraightLine', { distance: Math.round(nearbyBoarding.distance) })}</Text>
            </View>
          </TouchableOpacity>}
          {mode === 'stops' && destinationPlace && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.fare.destinationCoverage', { place: destinationPlace.name })}</Text>}
          <View style={[s.divider, { backgroundColor: colors.border }]} />
          <PassengerSelect label={t('passenger.fare.passengerCategory')} value={type} inline options={TYPES.map(id => ({ value: id, label: t('passenger.fare.' + id) }))}
            onSelect={value => { const selected = TYPES.find(id => id === value); if (selected) setType(selected); }} />
          {type !== 'regular' && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.fare.eligibility', { category })}</Text>}
          {!loading && quote && !wide && <TouchableOpacity accessibilityRole="button" onPress={() => scroll.current?.scrollTo({ y: 0, animated: false })} style={[s.button, { backgroundColor: colors.actionButton }]}>
            <Text style={s.buttonText}>{t('passenger.fare.viewQuote', { fare: peso(quote.amount) })}</Text>
          </TouchableOpacity>}
        </View>

        {matrix && (
          <View style={[s.section, cardSurface]}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded: matrixExpanded }}
              onPress={() => setMatrixExpanded(!matrixExpanded)}
              style={styles.disclosure}
            >
              <View style={[styles.matrixIconBox, { backgroundColor: colors.actionTint }]}>
                <Ionicons aria-hidden name="list-outline" size={20} color={colors.action} />
              </View>
              <View style={styles.grow}>
                <Text style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.fare.matrixTitle')}</Text>
                <Text style={[s.muted, { color: colors.subtleGray }]}>
                  {t('passenger.fare.matrixEffectiveTag', { date: matrix.effective_from })}
                </Text>
              </View>
              <Ionicons aria-hidden name={matrixExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.borderStrong} />
            </TouchableOpacity>
            {matrixExpanded && (
              <>
                <View style={[s.divider, { backgroundColor: colors.border }]} />
                {baseBracket && (
                  <View style={[styles.baseFareChip, { backgroundColor: colors.actionTint }]}>
                    <Text style={[styles.baseFareChipText, { color: colors.action }]}>
                      {t('passenger.fare.matrixBaseSummary', { regular: peso(baseBracket.regular), discounted: peso(baseBracket.discounted) })}
                    </Text>
                  </View>
                )}
                {supportsOldCompare && (
                  <SegmentedControl
                    size="sm"
                    options={[
                      { value: 'new', label: t('passenger.fare.matrixNewOnly') },
                      { value: 'compare', label: t('passenger.fare.matrixCompareOld') },
                    ]}
                    value={matrixCompare}
                    onChange={setMatrixCompare}
                  />
                )}
                <View style={[styles.matrixTable, { borderColor: colors.border }]}>
                  <View style={[styles.matrixRow, styles.matrixHead, { backgroundColor: colors.surfaceSoft, borderBottomColor: colors.border }]}>
                    <Text style={[styles.matrixCellKm, styles.matrixHeadText, { color: colors.subtleGray }]}>{t('passenger.fare.matrixColKm')}</Text>
                    {supportsOldCompare && matrixCompare === 'compare' && (
                      <>
                        <Text style={[styles.matrixCell, styles.matrixHeadText, { color: colors.subtleGray }]}>{t('passenger.fare.matrixColOldReg')}</Text>
                        <Text style={[styles.matrixCell, styles.matrixHeadText, { color: colors.subtleGray }]}>{t('passenger.fare.matrixColOldDisc')}</Text>
                      </>
                    )}
                    <Text style={[styles.matrixCell, styles.matrixHeadText, { color: colors.ink }]}>{t('passenger.fare.matrixColNewReg')}</Text>
                    <Text style={[styles.matrixCell, styles.matrixHeadText, { color: colors.ink }]}>{t('passenger.fare.matrixColNewDisc')}</Text>
                  </View>
                  {matrix.brackets.map((bracket, idx) => {
                    const isActive = activeBracketKm === bracket.up_to_km;
                    const oldRow = supportsOldCompare ? FARE_MATRIX_OLD_BY_KM.get(bracket.up_to_km) : undefined;
                    const showOld = supportsOldCompare && matrixCompare === 'compare';
                    return (
                      <View
                        key={bracket.up_to_km}
                        style={[
                          styles.matrixRow,
                          idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                          isActive && { backgroundColor: colors.actionTint },
                        ]}
                      >
                        <View style={styles.matrixKmWrap}>
                          <Text style={[styles.matrixKmVal, { color: isActive ? colors.action : colors.ink }]}>{`${bracket.up_to_km}`}</Text>
                          {isActive && <View style={[styles.tripDot, { backgroundColor: colors.action }]} />}
                        </View>
                        {showOld && (
                          <>
                            <Text style={[styles.matrixCell, styles.matrixOldVal, { color: colors.subtleGray }]}>
                              {oldRow ? oldRow.oldRegular.toFixed(2) : '—'}
                            </Text>
                            <Text style={[styles.matrixCell, styles.matrixOldVal, { color: colors.subtleGray }]}>
                              {oldRow ? oldRow.oldDiscounted.toFixed(2) : '—'}
                            </Text>
                          </>
                        )}
                        <Text style={[styles.matrixCell, styles.matrixNewVal, { color: isActive ? colors.action : colors.ink }]}>
                          {peso(bracket.regular)}
                        </Text>
                        <Text style={[styles.matrixCell, styles.matrixNewVal, { color: isActive ? colors.action : colors.ink }]}>
                          {peso(bracket.discounted)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <Text style={[styles.matrixNote, { color: colors.subtleGray }]}>{t('passenger.fare.matrixDiscountNote')}</Text>
                <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(matrix.source_url)} style={styles.source}>
                  <Text style={[styles.sourceText, { color: colors.action }]}>{t('passenger.fare.source')}</Text>
                  <Ionicons aria-hidden name="open-outline" size={15} color={colors.action} />
                </TouchableOpacity>
              </>
            )}
          </View>
        )}

        {(!canAutoLandmarkEstimate || (walks && walks.length > 0)) && (
        <View style={[s.section, cardSurface, savings?.status === 'available' && [styles.walkCardHighlight, { borderColor: colors.brandGreen }]]}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: walkExpanded }} onPress={() => setWalkExpanded(!walkExpanded)} style={styles.disclosure}>
            <View style={[styles.walkIconBox, { backgroundColor: colors.paleGreen }]}>
              <Ionicons aria-hidden name="walk-outline" size={22} color={colors.brandGreen} />
            </View>
            <View style={styles.grow}>
              <Text style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.fare.walkSave')}</Text>
              {savings?.status === 'available' && (
                <View style={[styles.savingPill, { backgroundColor: colors.paleGreen }]}>
                  <Text style={[styles.savingPillText, { color: colors.brandGreen }]}>{t('passenger.fare.cheaperFare')}</Text>
                </View>
              )}
              {!walkExpanded && savings?.status !== 'available' && (
                <Text accessibilityLiveRegion="polite" style={[s.muted, { color: colors.subtleGray }]}>{walkHint()}</Text>
              )}
            </View>
            <Ionicons aria-hidden name={walkExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.borderStrong} />
          </TouchableOpacity>
          {walkExpanded && <>
            <View style={[s.divider, { backgroundColor: colors.border }]} />
            {!savings ? <><Text accessibilityLiveRegion="polite" style={[s.muted, { color: colors.subtleGray }]}>{walkHint()}</Text>
              {mode === 'distance' && <TouchableOpacity accessibilityRole="button" onPress={() => { manualModeRef.current = true; setMode('stops'); }} style={[s.input, { backgroundColor: colors.sand, borderColor: colors.border }]}><Text style={[s.label, { color: colors.ink }]}>{t('passenger.fare.useSelected')}</Text></TouchableOpacity>}
            </> : <>
            <PassengerSelect label={t('passenger.fare.maxWalk')} value={String(maxWalk)} options={[100, 250, 500, 1000, 2000].map(value => ({ value: String(value), label: `${value} m` }))} onSelect={value => setMaxWalk(Number(value))} />
            <View style={styles.disclosure}><Text style={[s.label, styles.grow, { color: colors.ink }]}>{t('passenger.fare.stepFree')}</Text><Switch accessibilityLabel={t('passenger.fare.stepFreeLabel')} value={stepFree} onValueChange={setStepFree} trackColor={{ true: colors.brandGreen }} /></View>
              <Text style={[s.label, { color: colors.ink }]}>{savings.status === 'available' ? t('passenger.fare.lowerFare') : savings.status === 'no-saving' ? t('passenger.fare.noSaving') : t('passenger.fare.comparisonUnavailable')}</Text>
              <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.fare.reasons.' + savings.reason, savings.reason)}</Text>
              {savings.suggestions.map(item => (
                <View key={`${item.stop.id}:${item.walk.source_url}`} style={[styles.suggestion, { borderColor: colors.border }]}>
                  <Text style={[s.label, { color: colors.success }]}>{t('passenger.fare.saveAmount', { amount: peso(item.savings) })}</Text>
                  <Text style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.home.boardAtStop', { stop: item.stop.name })}</Text>
                  <Text style={[s.body, { color: colors.ink }]}>{t('passenger.fare.walkingDistance', { distance: Math.round(item.walk.distance_meters), minutes: item.minutes, stop: boardingStop!.name })}</Text>
                  <Text style={[s.body, { color: colors.ink }]}>{t('passenger.fare.reducedFare', { category, current: peso(item.currentFare), lower: peso(item.fare) })}</Text>
                  <Text style={[s.muted, { color: colors.subtleGray }]}>{item.walk.accessible === true ? t('passenger.fare.stepFreeVerified') : item.walk.accessible === false ? t('passenger.fare.hasSteps') : t('passenger.fare.stepFreeUnknown')}</Text>
                  <TouchableOpacity accessibilityRole="button" onPress={() => {
                    const stop = boardingOptions.find(value => value.id === item.stop.id);
                    if (journeyVersion !== getJourneyVersion() || !stop || !boardingStop || !matrix || !validFareMatrix(matrix, route!.id, manilaDateKey(new Date()))) return;
                    const fromLabel = boardingStop.name;
                    setBoardingStop(stop); showWalk(item.walk, fromLabel, stop.name); navigation.navigate('Map');
                  }} style={[s.button, { backgroundColor: colors.actionButton }]}><Text style={[s.buttonText, { flexShrink: 1, textAlign: 'center' }]}>{t('passenger.fare.useWalk')}</Text></TouchableOpacity>
                </View>
              ))}
            </>}
          </>}
        </View>
        )}
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  layout: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', maxWidth: 1060 },
  pageHeader: { width: '100%', gap: 2 },
  quoteCard: {
    flexBasis: 320,
    flexGrow: 3,
    flexShrink: 1,
    minWidth: 0,
    gap: 10,
    backgroundColor: Colors.paper,
    borderRadius: 20,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.045,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  controls: { flexBasis: 360, flexGrow: 5, flexShrink: 1, minWidth: 0, gap: 14 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  eyebrowText: { color: Colors.subtleGray, fontSize: 11.5, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase', flexShrink: 1 },
  refreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: Colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    flexShrink: 0,
  },
  refreshLabel: { color: Colors.action, fontSize: 12.5, fontWeight: '600' },
  total: { gap: 4, paddingVertical: 2 },
  ticketEyebrow: { color: Colors.subtleGray, fontSize: 13, fontWeight: '500' },
  amount: { color: Colors.ink, fontSize: 44, lineHeight: 50, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1.2 },
  unavailableTitle: { color: Colors.ink, fontSize: 18, fontWeight: '600', letterSpacing: -0.3 },
  ticketDetail: { color: Colors.subtleGray, fontSize: 14, lineHeight: 20 },
  ticketFooter: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, paddingTop: 12, gap: 6 },
  onboardPill: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  payOnboardNote: { flex: 1, color: Colors.subtleGray, fontSize: 12.5, lineHeight: 18, fontWeight: '500' },
  source: { flexDirection: 'row', gap: 5, alignItems: 'center', minHeight: 40, alignSelf: 'flex-start' },
  sourceText: { fontSize: 14, fontWeight: '600', color: Colors.action },
  stopPairCard: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  stopPairRail: { width: 16, alignItems: 'center', paddingTop: 36, paddingBottom: 18 },
  railDot: { width: 10, height: 10, borderRadius: 5 },
  railLine: { width: 2, flex: 1, backgroundColor: Colors.borderStrong, marginVertical: 4 },
  stopPairFields: { flex: 1, gap: 12, minWidth: 0 },
  nearbyCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: Colors.paleGreen, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(6, 118, 82, 0.3)' },
  singleRouteCaption: { fontSize: 13, fontWeight: '600', letterSpacing: -0.1 },
  field: { gap: 10 },
  pickSlotRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slotSegWrap: { flex: 1, minWidth: 0 },
  quietIconBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  quietTextBtn: { minHeight: 34, paddingHorizontal: 6, justifyContent: 'center' },
  quietTextLabel: { fontSize: 13, fontWeight: '600' },
  slotPill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, backgroundColor: Colors.paper },
  slotPillActive: { borderColor: Colors.action, backgroundColor: Colors.actionTint },
  slotPillText: { fontSize: 13, fontWeight: '500', color: Colors.subtleGray },
  slotPillTextActive: { color: Colors.action, fontWeight: '600' },
  iconActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 10, borderRadius: 999, backgroundColor: Colors.sand },
  iconActionText: { fontSize: 12.5, fontWeight: '600', color: Colors.ink },
  pickMapBox: { height: 240, borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, backgroundColor: Colors.canvas },
  estimatedCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: Colors.surfaceSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border },
  estimatedKmBadge: { backgroundColor: Colors.actionTint, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  estimatedKmText: { color: Colors.action, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  heroKmText: { color: Colors.action, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  disclosure: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  walkCardHighlight: { borderColor: Colors.brandGreen, borderWidth: 1.5 },
  walkIconBox: { width: 38, height: 38, borderRadius: 10, backgroundColor: Colors.paleGreen, alignItems: 'center', justifyContent: 'center' },
  matrixIconBox: { width: 38, height: 38, borderRadius: 10, backgroundColor: Colors.actionTint, alignItems: 'center', justifyContent: 'center' },
  baseFareChip: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: Colors.actionTint },
  baseFareChipText: { fontSize: 12, fontWeight: '600', color: Colors.action, fontVariant: ['tabular-nums'] },
  matrixTable: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, overflow: 'hidden' },
  matrixRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 10, gap: 4 },
  matrixHead: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 9 },
  matrixHeadText: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.2 },
  matrixCellKm: { width: 38, textAlign: 'left' },
  matrixKmWrap: { width: 38, flexDirection: 'row', alignItems: 'center', gap: 4 },
  matrixKmVal: { fontSize: 12.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  tripDot: { width: 6, height: 6, borderRadius: 3 },
  matrixCell: { flex: 1, textAlign: 'right', fontSize: 12.5, fontVariant: ['tabular-nums'] },
  matrixOldVal: { fontWeight: '400' },
  matrixNewVal: { fontWeight: '600' },
  matrixNote: { fontSize: 12, lineHeight: 17 },
  savingPill: { alignSelf: 'flex-start', backgroundColor: Colors.paleGreen, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  savingPillText: { fontSize: 11, fontWeight: '600', color: Colors.brandGreen },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  suggestion: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, paddingTop: 12, gap: 8 },
  saving: { color: Colors.success },
});
