import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Navigation, Square } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import type { StopChecklistRow } from './driverTypes';
import { EndShiftWarningModal } from './EndShiftWarningModal';

interface StopChecklistAndEndModalProps {
  routeName: string;
  stops: StopChecklistRow[];
  weakGpsNearNextStop?: boolean;
  endingShift: boolean;
  endModalOpen: boolean;
  onOpenEndModal: () => void;
  onCloseEndModal: () => void;
  onConfirmEndShift: () => void;
  onReportBreakdownInstead: () => void;
}

function formatMeters(meters: number | null): string {
  if (meters == null || !Number.isFinite(meters)) return '—';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)}\u00A0km`;
  return `${Math.round(meters)}\u00A0m`;
}

export function StopChecklistAndEndModal({
  routeName,
  stops,
  weakGpsNearNextStop = false,
  endingShift,
  endModalOpen,
  onOpenEndModal,
  onCloseEndModal,
  onConfirmEndShift,
  onReportBreakdownInstead,
}: StopChecklistAndEndModalProps) {
  const { t } = useI18n();
  const [listOpen, setListOpen] = useState(false);

  const visitedCount = stops.filter((s) => s.visited).length;
  const unvisitedStops = stops.filter((s) => !s.visited);
  const nextRequiredIdx = stops.findIndex((s) => s.isNextRequired);
  const nextRequired =
    nextRequiredIdx >= 0 ? stops[nextRequiredIdx] : unvisitedStops[0] || null;
  const nextDisplayNum = nextRequired
    ? normalizeDisplayStopNumber(
        nextRequired,
        Math.max(0, stops.indexOf(nextRequired)),
        stops,
      )
    : 1;
  const allComplete = stops.length > 0 && unvisitedStops.length === 0;

  return (
    <>
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/95">
        {nextRequired ? (
          <div className="space-y-2 rounded-xl border border-sky-500/40 bg-sky-50 p-3 dark:border-sky-400/50 dark:bg-sky-500/15">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-sm font-black tabular-nums text-white dark:bg-sky-500 dark:text-slate-950">
                  #{nextDisplayNum}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                    {t('Next Stop', 'Susunod')}
                  </p>
                  <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-50">
                    {nextRequired.name}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="inline-flex items-center gap-1 text-base font-black tabular-nums text-sky-700 dark:text-sky-200">
                  <Navigation className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span>{formatMeters(nextRequired.distanceMeters)}</span>
                </p>
              </div>
            </div>

            {weakGpsNearNextStop && (
              <div
                role="status"
                className="inline-flex w-full items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-amber-900 dark:border-amber-400/40 dark:bg-amber-950/70 dark:text-amber-200"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>{t('Move closer (GPS weak)', 'Lumapit (mahina GPS)')}</span>
              </div>
            )}
          </div>
        ) : allComplete ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/45 bg-emerald-50 px-3 py-2.5 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span className="text-sm font-extrabold">
              {t('All stops done', 'Tapos lahat ng hintuan')}
            </span>
          </div>
        ) : (
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t('No stops loaded', 'Walang hintuan')}
          </p>
        )}

        {stops.length > 0 && (
          <div className="space-y-2">
            <button
              type="button"
              aria-expanded={listOpen}
              onClick={() => setListOpen((prev) => !prev)}
              title={routeName}
              className="flex min-h-[48px] w-full touch-manipulation items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/90 px-3.5 text-sm font-bold text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700/80 dark:bg-slate-950/70 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <span className="tabular-nums">
                {t(`All Stops (${visitedCount}/${stops.length})`, `Lahat (${visitedCount}/${stops.length})`)}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 dark:text-slate-400 ${
                  listOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {listOpen && (
              <ol className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                {stops.map((stop, idx) => (
                  <li
                    key={stop.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                      stop.visited
                        ? 'border-emerald-500/35 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/25 dark:text-emerald-200'
                        : stop.isNextRequired
                          ? 'border-sky-500/45 bg-sky-50 font-bold text-slate-900 dark:border-sky-400/50 dark:bg-sky-500/10 dark:text-slate-50'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800/90 dark:bg-slate-950/60 dark:text-slate-400'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {stop.visited ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      ) : (
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black tabular-nums ${
                            stop.isNextRequired
                              ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {normalizeDisplayStopNumber(stop, idx, stops)}
                        </span>
                      )}
                      <span className="truncate">{stop.name}</span>
                    </div>

                    <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums">
                      {stop.visited ? (
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">✓</span>
                      ) : (
                        formatMeters(stop.distanceMeters)
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>

      <button
        type="button"
        disabled={endingShift}
        onClick={onOpenEndModal}
        className="inline-flex min-h-[56px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-slate-900 px-4 text-base font-extrabold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.97] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-rose-500/60 dark:hover:bg-rose-950/50"
      >
        <Square className="h-4 w-4 shrink-0 fill-current text-rose-400" aria-hidden="true" />
        <span>
          {endingShift ? t('Ending…', 'Tinatapos…') : t('End Shift', 'Tapusin')}
        </span>
      </button>

      <EndShiftWarningModal
        open={endModalOpen}
        unvisitedStops={unvisitedStops}
        allStops={stops}
        endingShift={endingShift}
        onClose={onCloseEndModal}
        onConfirmEndShift={onConfirmEndShift}
        onReportBreakdownInstead={onReportBreakdownInstead}
      />
    </>
  );
}
