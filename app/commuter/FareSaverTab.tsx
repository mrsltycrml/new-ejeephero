import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import type {
  FareMatrixRecord,
  GeoPoint,
  GpsFix,
  PassengerCategory,
  RouteRecord,
  StopRecord,
} from '../core/types';
import { ROUTE1_OUTBOUND_ID, resolveRouteStrokeColor, shortRouteLabel } from '../core/routeVisuals';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import {
  calculateLtfrbFare,
  findWalkAndSaveTip,
  routeDistanceBetweenPointsKm,
} from '../core/transitMath';
import {
  ROUTE1_DEFAULT_DISTANCE_KM,
  ROUTE1_FALLBACK_STOPS,
  pickDefaultEndpoints,
} from './commuterHelpers';
import { FareSummaryCard } from './FareSummaryCard';
import { FareMiniMap } from './FareMiniMap';
import { FareMatrixTable } from './FareMatrixTable';
import { clampPassengerCount } from './fareCheckout';

interface FareSaverTabProps {
  routes?: RouteRecord[];
  selectedRoute?: RouteRecord | null;
  onSelectRoute?: (routeId: string) => void;
  routeCoords: GeoPoint[];
  stops: StopRecord[];
  fareMatrix: FareMatrixRecord | null;
  gps: GpsFix | null;
  presetTrip?: { originId: string; destId: string; seq: number } | null;
  onOpenStopOnMap?: (stop: StopRecord) => void;
}

const CATEGORIES: { id: PassengerCategory; en: string; fil: string }[] = [
  { id: 'regular', en: 'Regular', fil: 'Regular' },
  { id: 'student', en: 'Student', fil: 'Estudyante' },
  { id: 'senior', en: 'Senior', fil: 'Senior' },
  { id: 'pwd', en: 'PWD', fil: 'PWD' },
];

export function FareSaverTab({
  routes,
  selectedRoute,
  onSelectRoute,
  routeCoords,
  stops,
  fareMatrix,
  gps,
  presetTrip,
  onOpenStopOnMap,
}: FareSaverTabProps) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const isRoute1Selected = !selectedRoute || selectedRoute.id === ROUTE1_OUTBOUND_ID;
  const routeNeedsStops = !isRoute1Selected && stops.length < 2;
  const displayStops =
    stops.length >= 2 ? stops : isRoute1Selected ? ROUTE1_FALLBACK_STOPS : stops;
  const userTouchedRef = useRef(false);

  const initialPair = useMemo(
    () => (displayStops.length >= 2 ? pickDefaultEndpoints(displayStops, gps) : null),
    [displayStops, gps],
  );
  const [category, setCategory] = useState<PassengerCategory>('regular');
  const [originId, setOriginId] = useState<string>(() => initialPair?.origin.id ?? '');
  const [destId, setDestId] = useState<string>(() => initialPair?.dest.id ?? '');
  const [passengerCount, setPassengerCount] = useState(1);
  const [tenderedBill, setTenderedBill] = useState<number | null>(null);

  useEffect(() => {
    if (!initialPair) return;
    if (userTouchedRef.current) {
      const originExists = displayStops.some((s) => s.id === originId);
      const destExists = displayStops.some((s) => s.id === destId);
      if (originExists && destExists) return;
    }
    setOriginId(initialPair.origin.id);
    setDestId(initialPair.dest.id);
  }, [displayStops, initialPair, originId, destId]);

  useEffect(() => {
    if (!presetTrip) return;
    const originExists = displayStops.some((s) => s.id === presetTrip.originId);
    const destExists = displayStops.some((s) => s.id === presetTrip.destId);
    if (!originExists || !destExists) return;
    userTouchedRef.current = true;
    setOriginId(presetTrip.originId);
    setDestId(presetTrip.destId);
    // Apply only when a new presetTrip sequence is sent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetTrip?.seq]);

  const originStop = displayStops.find((s) => s.id === originId) ?? displayStops[0];
  const destStop = displayStops.find((s) => s.id === destId) ?? displayStops[displayStops.length - 1];

  const distanceKm = useMemo(() => {
    if (!originStop || !destStop || originStop.id === destStop.id) return 1.0;
    const rawKm = routeDistanceBetweenPointsKm(originStop, destStop, routeCoords);
    const isFullEndpoints =
      isRoute1Selected &&
      ((/buendia|zodiac/i.test(originStop.name) && /maysilo|city\s*hall/i.test(destStop.name)) ||
        (/maysilo|city\s*hall/i.test(originStop.name) && /buendia|zodiac/i.test(destStop.name)));
    if (isFullEndpoints && Math.abs(rawKm - ROUTE1_DEFAULT_DISTANCE_KM) <= 1.25) {
      return ROUTE1_DEFAULT_DISTANCE_KM;
    }
    return Math.max(0.5, Number(rawKm.toFixed(2)));
  }, [originStop, destStop, routeCoords, isRoute1Selected]);

  const quote = useMemo(
    () => calculateLtfrbFare(distanceKm, category, fareMatrix ?? undefined),
    [distanceKm, category, fareMatrix],
  );

  const walkTip = useMemo(() => {
    if (!originStop || !destStop || displayStops.length < 3 || originStop.id === destStop.id) return null;
    return findWalkAndSaveTip(
      originStop,
      destStop,
      displayStops,
      routeCoords,
      category,
      fareMatrix ?? undefined,
      600,
    );
  }, [originStop, destStop, displayStops, routeCoords, category, fareMatrix]);

  const routeColor = useMemo(
    () => resolveRouteStrokeColor(selectedRoute?.color_code, isDark, isRoute1Selected),
    [selectedRoute?.color_code, isDark, isRoute1Selected],
  );

  function handleSwap() {
    if (!originStop || !destStop) return;
    userTouchedRef.current = true;
    setOriginId(destStop.id);
    setDestId(originStop.id);
  }

  function handleApplyWalkTip() {
    if (!walkTip) return;
    userTouchedRef.current = true;
    if (walkTip.kind === 'walk_origin') {
      setOriginId(walkTip.alternateStop.id);
    } else {
      setDestId(walkTip.alternateStop.id);
    }
  }

  return (
    <div className="h-full overflow-y-auto overscroll-contain bg-[#F4F7FC] px-3 pt-3 pb-24 sm:px-5 sm:pt-5 dark:bg-[#061121]">
      <div className="mx-auto max-w-6xl space-y-3">
        {(routes?.length ?? 0) > 1 && onSelectRoute && (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {routes!.map((r) => {
              const active = r.id === selectedRoute?.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    userTouchedRef.current = false;
                    onSelectRoute(r.id);
                  }}
                  className={`apple-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${
                    active
                      ? 'border-[#0A2540] bg-[#0A2540] text-white shadow-xs dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'apple-glass border-[#0A2540]/12 text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:text-slate-100'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/80"
                    style={{ backgroundColor: r.color_code || '#0A2540' }}
                    aria-hidden="true"
                  />
                  <span>{shortRouteLabel(r.name)}</span>
                </button>
              );
            })}
          </div>
        )}

        <div
          role="tablist"
          aria-label={t('Fare category', 'Kategorya')}
          className="apple-glass grid grid-cols-4 gap-1 rounded-2xl border border-[#0A2540]/12 p-1 dark:border-[#1E3A5F]"
        >
          {CATEGORIES.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-pressed={active}
                onClick={() => setCategory(item.id)}
                className={`apple-press min-h-11 rounded-xl px-2 py-2 text-center text-xs font-bold sm:text-sm ${
                  active
                    ? 'bg-[#0A2540] text-white shadow-sm shadow-[#0A2540]/25 dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'text-[#0A2540]/75 hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-blue-100/80 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]'
                }`}
              >
                {t(item.en, item.fil)}
              </button>
            );
          })}
        </div>

        {routeNeedsStops || !originStop || !destStop ? (
          <div className="apple-glass rounded-3xl border border-[#0A2540]/12 p-6 text-center dark:border-[#1E3A5F]">
            <p className="apple-display text-sm font-bold text-[#0A2540] dark:text-slate-100">
              {selectedRoute?.name || t('Selected Route', 'Napiling Ruta')}
            </p>
            <p className="mt-1 text-xs font-medium text-slate-600 dark:text-blue-200/75">
              {t(
                'This route needs at least 2 stops for fare quotes.',
                'Kailangan ng hindi bababa sa 2 stops ang rutang ito para sa pamasahe.',
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start lg:gap-4">
            <FareSummaryCard
              category={category}
              quote={quote}
              walkTip={walkTip}
              onApplyWalkTip={handleApplyWalkTip}
              passengerCount={passengerCount}
              onChangePassengerCount={(n) => setPassengerCount(clampPassengerCount(n))}
              tenderedBill={tenderedBill}
              onSelectTenderedBill={setTenderedBill}
              onOpenStopOnMap={onOpenStopOnMap}
            />

            <div className="space-y-3 lg:order-1 lg:col-span-7">
              <section className="apple-glass space-y-3 rounded-3xl border border-[#0A2540]/12 p-3.5 sm:p-4 dark:border-[#1E3A5F]">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="apple-display truncate text-sm font-bold text-[#0A2540] dark:text-slate-100">
                    {selectedRoute ? shortRouteLabel(selectedRoute.name) : t('Route 1', 'Route 1')}
                  </h2>
                  <button
                    type="button"
                    onClick={handleSwap}
                    className="apple-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-[#EBF2FF] px-3 text-xs font-bold text-[#0A2540] hover:bg-[#DCE8FF] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FACC15] dark:hover:bg-[#17335D]"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('Swap', 'Palit')}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#0A2540] dark:text-blue-200">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0A2540] text-[11px] font-black text-[#FACC15]">
                        A
                      </span>
                      {t('From', 'Mula')}
                    </span>
                    <select
                      value={originStop.id}
                      onChange={(e) => {
                        userTouchedRef.current = true;
                        setOriginId(e.target.value);
                      }}
                      className="min-h-11 w-full touch-manipulation rounded-xl border border-[#0A2540]/18 bg-white px-3 py-2 text-base font-medium text-[#0A2540] focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15]"
                    >
                      {displayStops.map((s, idx) => (
                        <option key={s.id} value={s.id}>
                          {normalizeDisplayStopNumber(s, idx, displayStops)}. {s.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#0A2540] dark:text-[#FACC15]">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FACC15] text-[11px] font-black text-[#0A2540]">
                        B
                      </span>
                      {t('To', 'Papunta')}
                    </span>
                    <select
                      value={destStop.id}
                      onChange={(e) => {
                        userTouchedRef.current = true;
                        setDestId(e.target.value);
                      }}
                      className="min-h-11 w-full touch-manipulation rounded-xl border border-[#0A2540]/18 bg-white px-3 py-2 text-base font-medium text-[#0A2540] focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15]"
                    >
                      {displayStops.map((s, idx) => (
                        <option key={s.id} value={s.id}>
                          {normalizeDisplayStopNumber(s, idx, displayStops)}. {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <FareMiniMap
                  routeCoords={routeCoords}
                  originStop={originStop}
                  destStop={destStop}
                  routeColor={routeColor}
                />
              </section>

              <FareMatrixTable
                brackets={fareMatrix?.brackets}
                activeBracketKm={quote.bracketKm}
                effectiveFrom={quote.effectiveFrom}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
