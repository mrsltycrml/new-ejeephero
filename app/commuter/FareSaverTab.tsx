import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import type {
  FareMatrixRecord,
  GeoPoint,
  GpsFix,
  PassengerCategory,
  StopRecord,
} from '../core/types';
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

interface FareSaverTabProps {
  routeCoords: GeoPoint[];
  stops: StopRecord[];
  fareMatrix: FareMatrixRecord | null;
  gps: GpsFix | null;
}

const CATEGORIES: { id: PassengerCategory; en: string; fil: string }[] = [
  { id: 'regular', en: 'Regular', fil: 'Regular' },
  { id: 'student', en: 'Student', fil: 'Estudyante' },
  { id: 'senior', en: 'Senior', fil: 'Senior' },
  { id: 'pwd', en: 'PWD', fil: 'PWD' },
];

export function FareSaverTab({ routeCoords, stops, fareMatrix, gps }: FareSaverTabProps) {
  const { t } = useI18n();
  const displayStops = stops.length >= 2 ? stops : ROUTE1_FALLBACK_STOPS;
  const userTouchedRef = useRef(false);

  const initialPair = useMemo(() => pickDefaultEndpoints(displayStops, gps), [displayStops, gps]);
  const [category, setCategory] = useState<PassengerCategory>('regular');
  const [originId, setOriginId] = useState<string>(() => initialPair.origin.id);
  const [destId, setDestId] = useState<string>(() => initialPair.dest.id);

  useEffect(() => {
    if (userTouchedRef.current) {
      const originExists = displayStops.some((s) => s.id === originId);
      const destExists = displayStops.some((s) => s.id === destId);
      if (originExists && destExists) return;
    }
    setOriginId(initialPair.origin.id);
    setDestId(initialPair.dest.id);
  }, [displayStops, initialPair.origin.id, initialPair.dest.id, originId, destId]);

  const originStop = displayStops.find((s) => s.id === originId) ?? displayStops[0];
  const destStop = displayStops.find((s) => s.id === destId) ?? displayStops[displayStops.length - 1];

  const distanceKm = useMemo(() => {
    if (originStop.id === destStop.id) return 1.0;
    const rawKm = routeDistanceBetweenPointsKm(originStop, destStop, routeCoords);
    const isFullEndpoints =
      (/buendia|zodiac/i.test(originStop.name) && /maysilo|city\s*hall/i.test(destStop.name)) ||
      (/maysilo|city\s*hall/i.test(originStop.name) && /buendia|zodiac/i.test(destStop.name));
    if (isFullEndpoints && Math.abs(rawKm - ROUTE1_DEFAULT_DISTANCE_KM) <= 1.25) {
      return ROUTE1_DEFAULT_DISTANCE_KM;
    }
    return Math.max(0.5, Number(rawKm.toFixed(2)));
  }, [originStop, destStop, routeCoords]);

  const quote = useMemo(
    () => calculateLtfrbFare(distanceKm, category, fareMatrix ?? undefined),
    [distanceKm, category, fareMatrix],
  );

  const walkTip = useMemo(() => {
    if (displayStops.length < 3 || originStop.id === destStop.id) return null;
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

  function handleSwap() {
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
    <div className="h-full overflow-y-auto overscroll-contain bg-[#F4F7FC] px-3 pt-4 pb-24 sm:px-5 sm:pt-6 dark:bg-[#061121]">
      <div className="mx-auto max-w-6xl space-y-4">
        <div
          role="tablist"
          aria-label={t('Fare category', 'Kategorya')}
          className="grid grid-cols-4 gap-1 rounded-2xl border border-[#0A2540]/12 bg-white/95 p-1 shadow-xs backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95"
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
                className={`min-h-11 touch-manipulation rounded-xl px-2 py-2 text-center text-xs font-bold transition active:scale-[0.97] sm:text-sm ${
                  active
                    ? 'bg-[#0A2540] text-white shadow-sm shadow-[#0A2540]/25 dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'text-slate-600 hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-blue-100/80 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]'
                }`}
              >
                {t(item.en, item.fil)}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <FareSummaryCard
            category={category}
            quote={quote}
            walkTip={walkTip}
            onApplyWalkTip={handleApplyWalkTip}
          />

          <div className="space-y-4 lg:order-1 lg:col-span-7">
            <section className="space-y-3 rounded-3xl border border-[#0A2540]/12 bg-white/95 p-4 shadow-xs backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0A2540] dark:text-slate-100">
                  {t('Route 1', 'Route 1')}
                </h2>
                <button
                  type="button"
                  onClick={handleSwap}
                  className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-[#EBF2FF] px-3.5 text-xs font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#DCE8FF] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FACC15] dark:hover:bg-[#17335D]"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Swap', 'Palit')}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#0A2540] dark:text-blue-200">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0A2540] text-[11px] font-black text-[#FACC15]">
                      A
                    </span>
                    {t('From (A)', 'Mula (A)')}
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

                <label className="block space-y-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#0A2540] dark:text-[#FACC15]">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FACC15] text-[11px] font-black text-[#0A2540]">
                      B
                    </span>
                    {t('To (B)', 'Papunta (B)')}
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

              <FareMiniMap routeCoords={routeCoords} originStop={originStop} destStop={destStop} />
            </section>

            <FareMatrixTable
              brackets={fareMatrix?.brackets}
              activeBracketKm={quote.bracketKm}
              effectiveFrom={quote.effectiveFrom}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
