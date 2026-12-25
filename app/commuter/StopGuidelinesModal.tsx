import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import type { RouteRecord, StopRecord } from '../core/types';
import { useI18n } from '../core/i18n';

interface StopGuidelinesModalProps {
  open: boolean;
  onClose: () => void;
  stops: StopRecord[];
  selectedRoute?: RouteRecord | null;
  onTriggerGeofenceGuide: () => void;
}

export function StopGuidelinesModal({
  open,
  onClose,
  stops,
  selectedRoute,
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#061121]/55 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('Stop Guide', 'Gabay sa Sakayan')}
      onClick={onClose}
    >
      <div
        className="apple-glass-thick w-full max-w-sm rounded-3xl border border-[#0A2540]/12 p-5 dark:border-[#1E3A5F]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="apple-display text-base font-bold text-[#0A2540] dark:text-slate-50">
              {t('Stop Guide', 'Gabay sa Sakayan')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close', 'Isara')}
            className="apple-press inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-blue-200/80 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
            style={{ userSelect: 'none' }}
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
                {selectedRoute?.name || 'MRT Buendia ↔ Maysilo'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-[#FEF9C3]/85 px-3.5 py-3 dark:bg-[#1C2A3F]/90">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#854D0E] dark:text-[#FACC15]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0A2540] dark:text-[#FEF08A]">
                {t('Zone Warning', 'Babala sa Zona')}
              </p>
              <p className="text-xs text-[#854D0E] dark:text-blue-100/80">
                {t('Guides to nearest stop', 'Gabay sa malapit na stop')}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-[#0A2540]/12 bg-[#F4F7FC] px-3.5 py-2.5 text-xs font-semibold text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
              {selectedRoute?.operating_hours || '4 AM–12 AM'}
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
            className="apple-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[#FACC15]/80 bg-[#FEF9C3] px-3 text-sm font-bold text-[#0A2540] hover:bg-[#FEF08A] dark:border-[#FACC15]/50 dark:bg-[#102647] dark:text-[#FACC15] dark:hover:bg-[#17335D]"
            style={{ userSelect: 'none' }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#854D0E] dark:text-[#FACC15]" aria-hidden="true" />
            <span>{t('Test Guide', 'Subukan')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="apple-press min-h-11 rounded-2xl bg-[#0A2540] px-4 text-sm font-bold text-white shadow-xs hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
            style={{ userSelect: 'none' }}
          >
            {t('Done', 'OK')}
          </button>
        </div>
      </div>
    </div>
  );
}
