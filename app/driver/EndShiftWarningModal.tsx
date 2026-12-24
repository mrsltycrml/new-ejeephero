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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#061121]/70 p-4 backdrop-blur-sm sm:items-center"
    >
      <div className="apple-glass-thick w-full max-w-md space-y-4 rounded-2xl border border-[#0A2540]/12 bg-white/95 p-5 shadow-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              hasUnvisited
                ? 'bg-[#FEF9C3] text-[#854D0E] ring-1 ring-[#FACC15]/60 dark:bg-[#FACC15]/20 dark:text-[#FACC15] dark:ring-[#FACC15]/40'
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
            <h3 className="apple-display text-lg font-extrabold leading-tight tracking-tight text-[#0A2540] tabular-nums dark:text-slate-50">
              {hasUnvisited
                ? t(
                    `${missedCount} ${missedCount === 1 ? 'stop' : 'stops'} missed`,
                    `${missedCount} hintuan kulang`,
                  )
                : t('End shift?', 'Tapusin?')}
            </h3>
            {hasUnvisited && (
              <p className="text-xs font-bold text-[#854D0E] dark:text-[#FACC15]">
                {t('Logs trip-cut flag', 'Trip-cut flag')}
              </p>
            )}
          </div>
        </div>

        {hasUnvisited && (
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] p-2.5 dark:border-[#1E3A5F] dark:bg-[#081529]">
            {unvisitedStops.map((s) => {
              const refIdx = Math.max(
                0,
                referenceStops.findIndex((item) => item.id === s.id),
              );
              const displayNum = normalizeDisplayStopNumber(s, refIdx, referenceStops);
              return (
                <span
                  key={s.id}
                  className="rounded-lg border border-[#FACC15]/60 bg-[#FEF9C3] px-2.5 py-1 text-xs font-bold tabular-nums text-[#854D0E] dark:border-[#FACC15]/40 dark:bg-[#FACC15]/15 dark:text-[#FACC15]"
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
            className="apple-press min-h-12 w-full touch-manipulation rounded-xl bg-[#0A2540] px-4 text-sm font-extrabold text-white shadow-sm shadow-[#0A2540]/20 transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
          >
            {t('Keep Driving', 'Magpatuloy')}
          </button>

          {hasUnvisited && (
            <button
              type="button"
              onClick={onReportBreakdownInstead}
              className="apple-press inline-flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#FACC15] bg-[#FEF9C3] px-4 text-sm font-extrabold text-[#0A2540] transition-transform duration-100 hover:bg-[#FACC15]/40 active:scale-[0.97] dark:border-[#FACC15]/50 dark:bg-[#FACC15]/15 dark:text-[#FACC15] dark:hover:bg-[#FACC15]/25"
            >
              <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('Breakdown', 'Sira')}</span>
            </button>
          )}

          <button
            type="button"
            disabled={endingShift}
            onClick={onConfirmEndShift}
            className="apple-press min-h-12 w-full touch-manipulation rounded-xl border border-red-500/45 bg-red-50 px-4 text-sm font-extrabold text-red-700 transition-transform duration-100 hover:bg-red-100 active:scale-[0.97] disabled:opacity-50 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-200 dark:hover:bg-red-900/60"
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
