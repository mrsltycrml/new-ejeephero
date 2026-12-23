import { CheckCircle2, Navigation, Square } from 'lucide-react';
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
      {/* Objective 4: Ordered Anti-Trip-Cutting Stop Checklist */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              {t('Ordered Stop Checklist', 'Sunod-sunod na Hintuan')}
            </p>
            <p className="text-xs font-semibold text-slate-300 truncate">{routeName}</p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
              allComplete
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-slate-800 text-slate-200 border border-slate-700'
            }`}
          >
            {visitedCount} / {stops.length} {t('Visited', 'Nadaanan')}
          </span>
        </div>

        {/* Highlighted Next Required Stop */}
        {nextRequired ? (
          <div className="rounded-xl border border-sky-400/50 bg-sky-500/15 p-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500 text-xs font-black text-slate-950">
                  #{nextDisplayNum}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    {t('Next Required Stop', 'Susunod na Hintuan')}
                  </p>
                  <p className="text-sm font-bold text-slate-50 leading-snug break-words">
                    {nextRequired.name}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="inline-flex items-center gap-1 text-sm font-extrabold tabular-nums text-sky-200">
                  <Navigation className="h-3.5 w-3.5 text-sky-400" />
                  <span>{formatMeters(nextRequired.distanceMeters)}</span>
                </p>
                <p className="text-[10px] text-slate-400">
                  {t(
                    `Radius ${nextRequired.geofence_radius_meters}m`,
                    `Saklaw ${nextRequired.geofence_radius_meters}m`,
                  )}
                </p>
              </div>
            </div>
            {weakGpsNearNextStop && (
              <p className="rounded-lg border border-amber-400/40 bg-amber-950/60 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                {t(
                  'Weak GPS accuracy — move closer to the stop center (needs ≤30m accuracy) so server compliance records this stop.',
                  'Mahina ang GPS — lumapit sa gitna ng hintuan (kailangan ≤30m accuracy) para maitala sa server.',
                )}
              </p>
            )}
          </div>
        ) : allComplete ? (
          <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/40 p-3 flex items-center gap-2.5 text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <p className="text-xs font-bold leading-snug">
              {t(
                'All route stops visited in sequence. You may end your shift safely.',
                'Lahat ng hintuan ay nadaanan nang sunod-sunod. Ligtas nang tapusin ang biyahe.',
              )}
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            {t(
              'No verified stops loaded for this route yet.',
              'Walang naka-load na hintuan para sa rutang ito.',
            )}
          </p>
        )}

        {stops.length > 0 && (
          <ol className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
            {stops.map((stop, idx) => (
              <li
                key={stop.id}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                  stop.visited
                    ? 'border-emerald-500/30 bg-emerald-950/25 text-emerald-200'
                    : stop.isNextRequired
                      ? 'border-sky-400/50 bg-sky-500/10 text-slate-50 font-semibold'
                      : 'border-slate-800/90 bg-slate-950/60 text-slate-400'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {stop.visited ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                        stop.isNextRequired
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {normalizeDisplayStopNumber(stop, idx, stops)}
                    </span>
                  )}
                  <span className="truncate">{stop.name}</span>
                </div>

                <span className="shrink-0 font-mono text-[11px] tabular-nums">
                  {stop.visited ? (
                    <span className="font-bold text-emerald-400">
                      ✓ {t('Visited', 'Nadaanan')}
                    </span>
                  ) : (
                    formatMeters(stop.distanceMeters)
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <button
        type="button"
        disabled={endingShift}
        onClick={onOpenEndModal}
        className="w-full min-h-[54px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-bold text-slate-100 hover:border-rose-500/60 hover:bg-rose-950/40 active:scale-[0.99] transition"
      >
        <Square className="h-4 w-4 fill-current text-rose-400 shrink-0" />
        <span>
          {endingShift
            ? t('Ending Shift…', 'Tinatapos ang Biyahe…')
            : t('End Shift', 'Tapusin ang Biyahe')}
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
