import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import type { StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';
import { ROUTE1_OPERATING_HOURS } from './commuterHelpers';

interface StopGuidelinesModalProps {
  open: boolean;
  onClose: () => void;
  stops: StopRecord[];
  onTriggerGeofenceGuide: () => void;
}

export function StopGuidelinesModal({
  open,
  onClose,
  stops,
  onTriggerGeofenceGuide,
}: StopGuidelinesModalProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('Makati Designated Stop Guidelines', 'Gabay sa Opisyal na Sakayan sa Makati')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
              {t('Official Makati Boarding Rules', 'Opisyal na Alituntunin sa Pagsakay')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close guidelines', 'Isara ang gabay')}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-300">
          <div className="flex items-start gap-2.5 rounded-2xl bg-emerald-50/80 p-3 dark:bg-emerald-950/40">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <p>
              {t(
                'Board and alight strictly inside numbered green e-Sakay designated stops along Makati Route 1 (MRT Buendia ↔ Maysilo Circle).',
                'Sumakay at bumaba lamang sa mga may numerong berdeng opisyal na hintuan ng e-Sakay sa Makati Route 1 (MRT Buendia ↔ Maysilo Circle).',
              )}
            </p>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50/80 p-3 dark:bg-amber-950/40">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <p>
              {t(
                'Real-Time Geofencing automatically warns you if you wait along the Route 1 corridor outside all designated stop zones, guiding you to the nearest legal stop.',
                'Kusang nagbabala ang Real-Time Geofencing kapag naghihintay ka sa bawal na bahagi ng Route 1 at gagabayan ka sa pinakamalapit na legal na sakayan.',
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <Clock className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>
              <strong>{t('Operating Hours:', 'Oras ng Operasyon:')}</strong> {ROUTE1_OPERATING_HOURS} ·{' '}
              {stops.length} {t('verified stops', 'beripikadong sakayan')}
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => {
              onTriggerGeofenceGuide();
              onClose();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Test Geofence Guide', 'Subukan ang Geofence Alert')}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            {t('Got It', 'Naintindihan')}
          </button>
        </div>
      </div>
    </div>
  );
}
