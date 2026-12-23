import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import type { StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('Stop Guide', 'Gabay sa Sakayan')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-2xl backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {t('Stop Guide', 'Gabay sa Sakayan')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close', 'Isara')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition active:scale-[0.97] hover:bg-slate-100 dark:hover:bg-slate-800"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50/90 px-3.5 py-3 dark:bg-emerald-950/45">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                {t('Green Stops Only', 'Berdeng Sakayan Lang')}
              </p>
              <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
                MRT Buendia ↔ Maysilo
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-amber-50/90 px-3.5 py-3 dark:bg-amber-950/45">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                {t('Zone Warning', 'Babala sa Zona')}
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                {t('Guides to nearest stop', 'Gabay sa malapit na stop')}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              4 AM–12 AM
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 tabular-nums text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              {stops.length} {t('stops', 'sakayan')}
            </span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onTriggerGeofenceGuide();
              onClose();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-3 text-sm font-bold text-amber-900 transition active:scale-[0.97] hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('Test Guide', 'Subukan')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-2xl bg-blue-600 px-4 text-sm font-bold text-white shadow-xs transition active:scale-[0.97] hover:bg-blue-700"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            {t('Close', 'Isara')}
          </button>
        </div>
      </div>
    </div>
  );
}
