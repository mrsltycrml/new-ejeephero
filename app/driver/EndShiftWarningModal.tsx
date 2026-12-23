import { AlertTriangle, MapPin, Wrench } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import type { StopChecklistRow } from './driverTypes';

interface EndShiftWarningModalProps {
  open: boolean;
  unvisitedStops: StopChecklistRow[];
  allStops?: StopChecklistRow[];
  endingShift: boolean;
  onClose: () => void;
  onConfirmEndShift: () => void;
  onReportBreakdownInstead: () => void;
}

export function EndShiftWarningModal({
  open,
  unvisitedStops,
  allStops,
  endingShift,
  onClose,
  onConfirmEndShift,
  onReportBreakdownInstead,
}: EndShiftWarningModalProps) {
  const { t } = useI18n();
  if (!open) return null;

  const hasUnvisited = unvisitedStops.length > 0;
  const referenceStops = allStops && allStops.length > 0 ? allStops : unvisitedStops;
  const missedCount = unvisitedStops.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center"
    >
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              hasUnvisited
                ? 'bg-amber-500/15 text-amber-600 ring-1 ring-amber-500/35 dark:bg-amber-500/20 dark:text-amber-400'
                : 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/35 dark:bg-emerald-500/20 dark:text-emerald-400'
            }`}
          >
            {hasUnvisited ? (
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            ) : (
              <MapPin className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-extrabold leading-tight text-slate-900 tabular-nums dark:text-slate-50">
              {hasUnvisited
                ? t(
                    `${missedCount} ${missedCount === 1 ? 'stop' : 'stops'} missed`,
                    `${missedCount} hintuan kulang`,
                  )
                : t('End shift?', 'Tapusin?')}
            </h3>
            {hasUnvisited && (
              <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                {t('Logs trip-cutting flag', 'Trip-cutting flag')}
              </p>
            )}
          </div>
        </div>

        {hasUnvisited && (
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/75">
            {unvisitedStops.map((s) => {
              const refIdx = Math.max(
                0,
                referenceStops.findIndex((item) => item.id === s.id),
              );
              const displayNum = normalizeDisplayStopNumber(s, refIdx, referenceStops);
              return (
                <span
                  key={s.id}
                  className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-xs font-bold tabular-nums text-amber-900 dark:text-amber-200"
                >
                  #{displayNum} {s.name}
                </span>
              );
            })}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 w-full touch-manipulation rounded-xl bg-sky-600 px-4 text-sm font-extrabold text-white transition hover:bg-sky-500 active:scale-[0.97] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            {t('Keep Driving', 'Magpatuloy')}
          </button>

          {hasUnvisited && (
            <button
              type="button"
              onClick={onReportBreakdownInstead}
              className="inline-flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 text-sm font-extrabold text-amber-900 transition hover:bg-amber-500/25 active:scale-[0.97] dark:text-amber-100"
            >
              <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('Breakdown', 'Sira')}</span>
            </button>
          )}

          <button
            type="button"
            disabled={endingShift}
            onClick={onConfirmEndShift}
            className="min-h-12 w-full touch-manipulation rounded-xl border border-rose-500/50 bg-rose-50 px-4 text-sm font-extrabold text-rose-700 transition hover:bg-rose-100 active:scale-[0.97] disabled:opacity-50 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60"
          >
            {endingShift
              ? t('Ending…', 'Tinatapos…')
              : hasUnvisited
                ? t('End Anyway', 'Tapusin Na')
                : t('End Shift', 'Tapusin')}
          </button>
        </div>
      </div>
    </div>
  );
}
