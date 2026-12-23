import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Table2 } from 'lucide-react';
import type { FareBracket } from '../core/types';
import { useI18n } from '../core/i18n';
import { SEPT_2026_FALLBACK_BRACKETS } from '../core/transitMath';
import { formatPhp, getOldLtfrbRate } from './commuterHelpers';

interface FareMatrixTableProps {
  brackets?: FareBracket[];
  activeBracketKm: number;
  effectiveFrom: string;
}

export function FareMatrixTable({
  brackets,
  activeBracketKm,
  effectiveFrom,
}: FareMatrixTableProps) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [compareOld, setCompareOld] = useState(false);

  const rows = brackets && brackets.length > 0 ? brackets : SEPT_2026_FALLBACK_BRACKETS;

  return (
    <section className="overflow-hidden rounded-3xl border border-[#0A2540]/12 bg-white/95 shadow-xs backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex min-h-12 w-full touch-manipulation items-center justify-between gap-3 px-4 py-3 text-left transition active:scale-[0.99] hover:bg-[#EBF2FF]/60 dark:hover:bg-[#102647]/60"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Table2 className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
          <h3 className="truncate text-sm font-bold text-[#0A2540] dark:text-slate-100">
            {t('Fare Table', 'Talaan')}
          </h3>
          <span className="shrink-0 rounded-full bg-[#EBF2FF] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
            ≤ {activeBracketKm} km
          </span>
        </div>
        <span className="shrink-0 rounded-full bg-[#EBF2FF] p-1.5 text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-[#0A2540]/10 px-4 py-3.5 dark:border-[#1E3A5F]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={compareOld}
                onClick={() => setCompareOld((prev) => !prev)}
                className={`min-h-11 touch-manipulation rounded-xl border px-3 text-xs font-bold transition active:scale-[0.97] ${
                  compareOld
                    ? 'border-[#0A2540] bg-[#EBF2FF] text-[#0A2540] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'border-slate-300 bg-white text-[#0A2540] hover:bg-[#EBF2FF]/60 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200'
                }`}
              >
                {compareOld ? t('Hide Old', 'Itago Luma') : t('Compare Old', 'Luma vs Bago')}
              </button>
              <span className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                {effectiveFrom}
              </span>
            </div>

            <a
              href="/fare-matrix"
              className="inline-flex min-h-11 touch-manipulation items-center gap-1 px-1 text-xs font-bold text-[#0A2540] hover:underline dark:text-[#FACC15]"
            >
              {t('LTFRB Photo', 'Larawan')}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div className="max-h-72 overflow-auto rounded-2xl border border-[#0A2540]/12 dark:border-[#1E3A5F]">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead className="sticky top-0 z-10 bg-[#EBF2FF] text-[11px] font-bold uppercase text-[#0A2540] dark:bg-[#081529] dark:text-blue-200">
                <tr>
                  <th className="px-3 py-2">km</th>
                  {compareOld && <th className="px-2.5 py-2">{t('Old Reg', 'Luma')}</th>}
                  <th className="px-3 py-2">{t('Regular', 'Regular')}</th>
                  {compareOld && <th className="px-2.5 py-2">{t('Old Disc', 'Luma')}</th>}
                  <th className="px-3 py-2">{t('Discounted', 'Diskwento')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E3A5F]">
                {rows.map((row) => {
                  const isCurrent = row.up_to_km === activeBracketKm;
                  const old = compareOld ? getOldLtfrbRate(row.up_to_km) : null;
                  return (
                    <tr
                      key={row.up_to_km}
                      className={
                        isCurrent
                          ? 'bg-[#FEF9C3] font-bold text-[#0A2540] dark:bg-[#FACC15]/15 dark:text-[#FACC15]'
                          : 'text-slate-700 dark:text-slate-200'
                      }
                    >
                      <td className="px-3 py-2">
                        {row.up_to_km} km{isCurrent ? ' ●' : ''}
                      </td>
                      {compareOld && (
                        <td className="px-2.5 py-2 text-slate-400 line-through">
                          {old ? formatPhp(old.regular) : '—'}
                        </td>
                      )}
                      <td className="px-3 py-2 font-semibold">{formatPhp(row.regular)}</td>
                      {compareOld && (
                        <td className="px-2.5 py-2 text-slate-400 line-through">
                          {old ? formatPhp(old.discounted) : '—'}
                        </td>
                      )}
                      <td className="px-3 py-2 font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatPhp(row.discounted)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
