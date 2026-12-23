import { Check, Footprints, Sparkles, Tag } from 'lucide-react';
import type { FareQuoteResult, PassengerCategory, WalkSaveTip } from '../core/types';
import { useI18n } from '../core/i18n';
import { formatPhp, formatWalkMeters } from './commuterHelpers';

interface FareSummaryCardProps {
  category: PassengerCategory;
  quote: FareQuoteResult;
  walkTip: WalkSaveTip | null;
  onApplyWalkTip: () => void;
}

export function FareSummaryCard({
  category,
  quote,
  walkTip,
  onApplyWalkTip,
}: FareSummaryCardProps) {
  const { t } = useI18n();

  return (
    <div className="space-y-3 lg:order-2 lg:col-span-5 lg:sticky lg:top-4">
      <section className="overflow-hidden rounded-3xl border border-[#0A2540]/20 bg-gradient-to-br from-[#0A2540] via-[#103466] to-[#1D4ED8] p-5 text-white shadow-lg shadow-[#0A2540]/25 dark:border-[#FACC15]/35 dark:from-[#0C1D36] dark:via-[#0A2540] dark:to-[#1E3A8A]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-blue-100">
              {t('LTFRB Fare', 'LTFRB Pamasahe')}
            </p>
            <p className="mt-1 text-5xl font-black tracking-tight tabular-nums leading-none text-white">
              {formatPhp(quote.payable)}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FACC15] px-2.5 py-1 text-xs font-extrabold text-[#0A2540] shadow-xs">
              <Tag className="h-3 w-3" aria-hidden="true" />
              {category === 'regular' ? t('Regular', 'Regular') : t('20% Off', '20% Off')}
            </span>
            {quote.discountSaved > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/95 px-2.5 py-1 text-xs font-bold tabular-nums text-white shadow-xs">
                {t('Save', 'Tipid')} {formatPhp(quote.discountSaved)}
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-black/20 px-3 py-2.5 text-xs backdrop-blur-md">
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
        <section className="rounded-2xl border border-emerald-300/90 bg-emerald-50/95 p-3 shadow-xs backdrop-blur-xl dark:border-emerald-800/80 dark:bg-emerald-950/60">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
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
            <button
              type="button"
              onClick={onApplyWalkTip}
              className="inline-flex min-h-11 w-full shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white transition active:scale-[0.97] hover:bg-emerald-700 sm:w-auto"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Use Stop', 'Gamitin')}
            </button>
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
