import { Footprints, Sparkles, Tag } from 'lucide-react';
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
    <div className="space-y-4 lg:order-2 lg:col-span-5 lg:sticky lg:top-4">
      <section className="overflow-hidden rounded-3xl border border-blue-200/80 bg-gradient-to-br from-blue-600 to-blue-700 p-5 text-white shadow-lg dark:border-blue-800 dark:from-blue-700 dark:to-slate-900">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-100">
              {t('Official LTFRB Fare', 'Opisyal na Pamasahe (LTFRB)')}
            </p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums sm:text-5xl">
              {formatPhp(quote.payable)}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold backdrop-blur-xs">
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            {category === 'regular' ? t('Regular', 'Regular') : t('20% Discount', '20% Diskwento')}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-black/15 p-3 text-xs backdrop-blur-xs">
          <div>
            <p className="text-blue-200">{t('Distance', 'Distansya')}</p>
            <p className="mt-0.5 font-bold tabular-nums">{quote.distanceKm.toFixed(2)} km</p>
          </div>
          <div>
            <p className="text-blue-200">{t('Bracket', 'Bracket')}</p>
            <p className="mt-0.5 font-bold tabular-nums">≤ {quote.bracketKm} km</p>
          </div>
          <div>
            <p className="text-blue-200">{t('Effective', 'Epektibo')}</p>
            <p className="mt-0.5 font-bold tabular-nums">{quote.effectiveFrom}</p>
          </div>
        </div>

        {quote.discountSaved > 0 && (
          <p className="mt-3 text-xs font-medium text-emerald-200">
            {t(
              `You save ${formatPhp(quote.discountSaved)} off the ${formatPhp(quote.regular)} regular fare (Student / Senior / PWD statutory discount).`,
              `Makatitipid ka ng ${formatPhp(quote.discountSaved)} mula sa ${formatPhp(quote.regular)} regular na pamasahe (20% diskwento).`,
            )}
          </p>
        )}
      </section>

      {walkTip ? (
        <section className="rounded-3xl border border-emerald-300 bg-emerald-50 p-4 shadow-xs dark:border-emerald-800 dark:bg-emerald-950/60">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white">
              <Footprints className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  {t('Walk & Save Tip', 'Walk & Save Tipid')}
                </p>
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold tabular-nums text-white">
                  {t('Save', 'Tipid')} {formatPhp(walkTip.pesoSaved)}
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-emerald-950 dark:text-emerald-100">
                {walkTip.kind === 'walk_origin'
                  ? t(
                      `Walk ${formatWalkMeters(walkTip.walkMeters)} to board at ${walkTip.alternateStop.name}`,
                      `Maglakad ng ${formatWalkMeters(walkTip.walkMeters)} upang sumakay sa ${walkTip.alternateStop.name}`,
                    )
                  : t(
                      `Alight early at ${walkTip.alternateStop.name} and walk ${formatWalkMeters(walkTip.walkMeters)}`,
                      `Bumaba nang maaga sa ${walkTip.alternateStop.name} at maglakad ng ${formatWalkMeters(walkTip.walkMeters)}`,
                    )}
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-emerald-800 dark:text-emerald-300">
                {t('New fare:', 'Bagong pamasahe:')} <strong>{formatPhp(walkTip.newPayable)}</strong> (
                {walkTip.newDistanceKm.toFixed(2)} km)
              </p>
              <button
                type="button"
                onClick={onApplyWalkTip}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition active:scale-[0.98] hover:bg-emerald-700"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Apply Saver Stop', 'Gamitin ang Tipid na Sakayan')}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
          <Footprints className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <p>
            {t(
              'Walk & Save checks adjacent stops within 600\u00A0m for lower 1-km brackets. Your current selection is already in the best nearby fare bracket.',
              'Sinusuri ng Walk & Save ang mga kalapit na sakayan sa loob ng 600\u00A0m. Nasa pinakasulit nang bracket ang napiling ruta.',
            )}
          </p>
        </div>
      )}
    </div>
  );
}
