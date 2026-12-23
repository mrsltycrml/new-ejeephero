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

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              hasUnvisited
                ? 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-400/40'
                : 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-400/40'
            }`}
          >
            {hasUnvisited ? <AlertTriangle className="h-6 w-6" /> : <MapPin className="h-6 w-6" />}
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-50 leading-snug">
              {hasUnvisited
                ? t('Unvisited Stops Warning', 'Babala: May Hindi Pa Nadaanan')
                : t('End Active Shift?', 'Tapusin ang Biyahe?')}
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {hasUnvisited
                ? t(
                    'You still have unvisited stops on this run — ending now may record a Trip-Cutting Violation unless there is an emergency/breakdown.',
                    'May mga hintuan ka pang hindi nadadaanan sa biyaheng ito — ang pagtatapos ngayon ay maaaring maitala bilang Trip-Cutting Violation maliban kung may emergency o sira.',
                  )
                : t(
                    'All required stops on this route run have been visited. Confirm to end your shift and stop live GPS publishing.',
                    'Nadaanan na ang lahat ng hintuan sa rutang ito. Kumpirmahin upang tapusin ang biyahe at itigil ang GPS tracking.',
                  )}
            </p>
          </div>
        </div>

        {hasUnvisited && (
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 max-h-28 overflow-y-auto">
            {unvisitedStops.map((s) => {
              const refIdx = Math.max(0, referenceStops.findIndex((item) => item.id === s.id));
              const displayNum = normalizeDisplayStopNumber(s, refIdx, referenceStops);
              return (
                <span
                  key={s.id}
                  className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold text-amber-200"
                >
                  #{displayNum} {s.name}
                </span>
              );
            })}
          </div>
        )}

        <div className="space-y-2 pt-1">
          {hasUnvisited && (
            <button
              type="button"
              onClick={onReportBreakdownInstead}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/60 bg-amber-500/20 px-4 py-2.5 text-sm font-bold text-amber-100 hover:bg-amber-500/30"
            >
              <Wrench className="h-4 w-4 shrink-0" />
              <span>{t('Report Breakdown Instead', 'Mag-ulat ng Sira sa Halip')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400"
          >
            {t('Keep Driving', 'Magpatuloy sa Pagmamaneho')}
          </button>

          <button
            type="button"
            disabled={endingShift}
            onClick={onConfirmEndShift}
            className="w-full min-h-[46px] rounded-xl border border-rose-500/60 bg-rose-950/50 px-4 py-2.5 text-sm font-bold text-rose-200 hover:bg-rose-900/60 disabled:opacity-50"
          >
            {endingShift
              ? t('Ending Shift…', 'Tinatapos…')
              : t('Confirm End Shift', 'Kumpirmahing Tapusin ang Biyahe')}
          </button>
        </div>
      </div>
    </div>
  );
}
