import { Check, Footprints, MapPin, Minus, Plus, Sparkles, Tag } from 'lucide-react';
import type { FareQuoteResult, PassengerCategory, StopRecord, WalkSaveTip } from '../core/types';
import { useI18n } from '../core/i18n';
import { formatPhp, formatWalkMeters } from './commuterHelpers';
import { computeFareCheckout } from './fareCheckout';

interface FareSummaryCardProps {
  category: PassengerCategory;
  quote: FareQuoteResult;
  walkTip: WalkSaveTip | null;
  onApplyWalkTip: () => void;
  passengerCount?: number;
  onChangePassengerCount?: (next: number) => void;
  tenderedBill?: number | null;
  onSelectTenderedBill?: (bill: number | null) => void;
  onOpenStopOnMap?: (stop: StopRecord) => void;
}

export function FareSummaryCard({
  category,
  quote,
  walkTip,
  onApplyWalkTip,
  passengerCount,
  onChangePassengerCount,
  tenderedBill,
  onSelectTenderedBill,
  onOpenStopOnMap,
}: FareSummaryCardProps) {
  const { t } = useI18n();
  const checkout = computeFareCheckout(quote.payable, passengerCount ?? 1, tenderedBill ?? null);
  const totalDiscountSaved = Math.round(quote.discountSaved * checkout.passengerCount * 100) / 100;

  return (
    <div className="space-y-2.5 lg:order-2 lg:col-span-5 lg:sticky lg:top-4">
      <section className="overflow-hidden rounded-3xl border border-[#0A2540]/20 bg-gradient-to-br from-[#0A2540] via-[#0F2F5B] to-[#103466] p-4 text-white shadow-lg shadow-[#0A2540]/25 sm:p-5 dark:border-[#FACC15]/35 dark:from-[#0C1D36] dark:via-[#0A2540] dark:to-[#103466]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-blue-100">
              {t('LTFRB Fare', 'LTFRB Pamasahe')}
            </p>
            <p className="apple-display mt-1 text-[42px] leading-none font-black tabular-nums text-white sm:text-5xl">
              {formatPhp(checkout.totalFare)}
            </p>
            {checkout.passengerCount > 1 && (
              <p className="mt-1.5 inline-flex items-center rounded-full bg-white/12 px-2 py-0.5 text-xs font-semibold tabular-nums text-blue-100">
                {checkout.passengerCount} × {formatPhp(quote.payable)}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FACC15] px-2.5 py-1 text-xs font-extrabold text-[#0A2540] shadow-xs">
              <Tag className="h-3 w-3" aria-hidden="true" />
              {category === 'regular' ? t('Regular', 'Regular') : t('20% Off', '20% Off')}
            </span>
            {totalDiscountSaved > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/95 px-2.5 py-1 text-xs font-bold tabular-nums text-white shadow-xs">
                {t('Save', 'Tipid')} {formatPhp(totalDiscountSaved)}
              </span>
            )}
          </div>
        </div>

        {(onChangePassengerCount || onSelectTenderedBill) && (
          <div className="mt-3 space-y-2 rounded-2xl bg-black/20 p-2.5 backdrop-blur-md">
            {(onChangePassengerCount || checkout.changeAmount != null) && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {onChangePassengerCount && (
                  <div
                    className="inline-flex items-center gap-1 rounded-xl bg-white/10 p-0.5"
                    role="group"
                    aria-label={t('Riders', 'Pasahero')}
                  >
                    <button
                      type="button"
                      disabled={checkout.passengerCount <= 1}
                      aria-label={t('Decrease riders', 'Bawasan')}
                      onClick={() => onChangePassengerCount(checkout.passengerCount - 1)}
                      className="apple-press inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-9 text-center text-sm font-black tabular-nums text-white">
                      {checkout.passengerCount}×
                    </span>
                    <button
                      type="button"
                      disabled={checkout.passengerCount >= 10}
                      aria-label={t('Increase riders', 'Dagdagan')}
                      onClick={() => onChangePassengerCount(checkout.passengerCount + 1)}
                      className="apple-press inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {checkout.changeAmount != null && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex min-h-9 shrink-0 items-center rounded-xl bg-[#FACC15] px-2.5 text-xs font-black tabular-nums text-[#0A2540] shadow-xs"
                  >
                    {t('Change', 'Sukli')} {formatPhp(checkout.changeAmount)}
                  </span>
                )}
              </div>
            )}

            {onSelectTenderedBill && checkout.eligibleBills.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label={t('Cash bill', 'Bayad')}
              >
                {checkout.eligibleBills.map((bill) => {
                  const active = checkout.tenderedBill === bill;
                  return (
                    <button
                      key={bill}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectTenderedBill(active ? null : bill)}
                      className={`apple-press min-h-9 min-w-[3.1rem] flex-1 whitespace-nowrap rounded-xl border px-1.5 text-xs font-extrabold tabular-nums transition ${
                        active
                          ? 'border-[#FACC15] bg-[#FACC15] text-[#0A2540] shadow-xs'
                          : 'border-white/18 bg-white/10 text-white hover:bg-white/18'
                      }`}
                    >
                      ₱{bill}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-2xl bg-black/20 px-3 py-2 text-xs backdrop-blur-md">
          <div>
            <p className="text-[11px] text-blue-200">{t('Distance', 'Layo')}</p>
            <p className="mt-0.5 font-bold tabular-nums text-[#FACC15]">{quote.distanceKm.toFixed(2)} km</p>
          </div>
          <div>
            <p className="text-[11px] text-blue-200">{t('Bracket', 'Bracket')}</p>
            <p className="mt-0.5 font-bold tabular-nums">≤ {quote.bracketKm} km</p>
          </div>
          <div>
            <p className="text-[11px] text-blue-200">{t('Effective', 'Simula')}</p>
            <p className="mt-0.5 font-bold tabular-nums">{quote.effectiveFrom}</p>
          </div>
        </div>
      </section>

      {walkTip ? (
        <section className="rounded-2xl border border-emerald-300/90 bg-emerald-50/95 p-2.5 shadow-xs backdrop-blur-xl sm:p-3 dark:border-emerald-800/80 dark:bg-emerald-950/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Footprints className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-bold tabular-nums text-emerald-950 sm:text-sm dark:text-emerald-100">
                  <span className="shrink-0 text-emerald-700 dark:text-emerald-300">
                    {t('Save', 'Tipid')} {formatPhp(walkTip.pesoSaved)}
                  </span>
                  <span className="shrink-0 text-emerald-500/70" aria-hidden="true">·</span>
                  <span className="shrink-0">
                    {walkTip.kind === 'walk_origin'
                      ? `${t('Walk', 'Lakad')} ${formatWalkMeters(walkTip.walkMeters)} →`
                      : `${t('Exit', 'Baba')} · ${formatWalkMeters(walkTip.walkMeters)} ·`}
                  </span>
                  <span className="min-w-0 truncate">{walkTip.alternateStop.name}</span>
                </p>
              </div>
            </div>
            <div className="flex w-full shrink-0 items-center gap-1.5 sm:w-auto">
              {onOpenStopOnMap && (
                <button
                  type="button"
                  onClick={() => onOpenStopOnMap(walkTip.alternateStop)}
                  className="apple-press inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700/80 dark:bg-emerald-950/80 dark:text-emerald-200 dark:hover:bg-emerald-900/70"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Map', 'Mapa')}
                </button>
              )}
              <button
                type="button"
                onClick={onApplyWalkTip}
                className="apple-press inline-flex min-h-10 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 sm:flex-none"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Use Stop', 'Gamitin')}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300">
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('Best fare', 'Pinakasulit')}</span>
        </div>
      )}
    </div>
  );
}
