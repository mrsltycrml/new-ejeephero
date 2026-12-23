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
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Table2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('Official 1–50 km LTFRB Fare Matrix', 'Opisyal na 1–50 km LTFRB Fare Matrix')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('Effective', 'Epektibo')} {effectiveFrom} · {t('Active bracket:', 'Aktibong bracket:')}{' '}
              {activeBracketKm} km
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              aria-pressed={compareOld}
              onClick={() => setCompareOld((prev) => !prev)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                compareOld
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {compareOld
                ? t('Comparing Old vs. Sept 28, 2026', 'Kinukumpara ang Luma vs. Set 28, 2026')
                : t('Compare Old vs. New Sept 28, 2026 Rates', 'Ikumpara ang Luma vs. Set 28, 2026')}
            </button>

            <a
              href="/fare-matrix"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              {t('Signed LTFRB Photo', 'Opisyal na Larawan')}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div className="max-h-72 overflow-auto rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">km</th>
                  {compareOld && <th className="px-2.5 py-2">{t('Old Reg', 'Lumang Reg')}</th>}
                  <th className="px-3 py-2">{t('Regular', 'Regular')}</th>
                  {compareOld && <th className="px-2.5 py-2">{t('Old Disc', 'Lumang Disc')}</th>}
                  <th className="px-3 py-2">{t('Student / SC / PWD', 'Student / SC / PWD')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {rows.map((row) => {
                  const isCurrent = row.up_to_km === activeBracketKm;
                  const old = compareOld ? getOldLtfrbRate(row.up_to_km) : null;
                  return (
                    <tr
                      key={row.up_to_km}
                      className={
                        isCurrent
                          ? 'bg-blue-50 font-bold text-blue-900 dark:bg-blue-950/70 dark:text-blue-200'
                          : 'text-slate-700 dark:text-slate-300'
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
