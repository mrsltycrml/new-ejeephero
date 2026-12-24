import { useEffect, useState } from 'react';
import { Bus, Check, X } from 'lucide-react';
import type { ActiveRideLink, LiveVehicle } from '../core/types';
import { useI18n } from '../core/i18n';

interface RideLinkModalProps {
  open: boolean;
  onClose: () => void;
  vehicles: LiveVehicle[];
  activeRide: ActiveRideLink | null;
  onSelectRide: (ride: ActiveRideLink) => void;
  onEndRide: () => void;
}

export function RideLinkModal({
  open,
  onClose,
  vehicles,
  activeRide,
  onSelectRide,
  onEndRide,
}: RideLinkModalProps) {
  const { t } = useI18n();
  const [bodyInput, setBodyInput] = useState(activeRide?.bodyNumber ?? '');
  const [plateInput, setPlateInput] = useState(activeRide?.plateNumber ?? '');

  useEffect(() => {
    if (open) {
      setBodyInput(activeRide?.bodyNumber ?? '');
      setPlateInput(activeRide?.plateNumber ?? '');
    }
  }, [open, activeRide]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  function handleManualSave(e: React.FormEvent) {
    e.preventDefault();
    const body = bodyInput.trim().toUpperCase().slice(0, 32);
    const plate = plateInput.trim().toUpperCase().slice(0, 32);
    if (!body && !plate) return;
    onSelectRide({
      vehicleId: null,
      bodyNumber: body || plate,
      plateNumber: plate || 'UNSPECIFIED',
      autoDetected: false,
      linkedAt: new Date().toISOString(),
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#061121]/55 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('Select Ride', 'Piliin ang Sakay')}
      onClick={onClose}
    >
      <div
        className="apple-glass-thick w-full max-w-md rounded-3xl border border-[#0A2540]/12 p-5 dark:border-[#1E3A5F]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]">
              <Bus className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="apple-display text-base font-bold text-[#0A2540] dark:text-slate-50">
              {t('Select Ride', 'Piliin ang Sakay')}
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

        {vehicles.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-bold text-slate-500 dark:text-blue-200/75">
              {t('Live Units', 'Live na Unit')}
            </p>
            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              {vehicles.map((v) => {
                const selected = activeRide?.vehicleId === v.id;
                const speed = Math.round(v.speed ?? 0);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      onSelectRide({
                        vehicleId: v.id,
                        bodyNumber: v.body_number,
                        plateNumber: v.plate_number,
                        autoDetected: false,
                        linkedAt: new Date().toISOString(),
                      });
                      onClose();
                    }}
                    className={`apple-press flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-left ${
                      selected
                        ? 'border-[#0A2540] bg-[#EBF2FF] dark:border-[#FACC15] dark:bg-[#102647]'
                        : 'border-[#0A2540]/12 bg-white/80 hover:border-[#0A2540]/35 hover:bg-[#EBF2FF]/60 dark:border-[#1E3A5F] dark:bg-[#081529] dark:hover:border-[#FACC15]/60 dark:hover:bg-[#102647]'
                    }`}
                    style={{ userSelect: 'none' }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          speed > 20 ? 'bg-red-500' : speed > 2 ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate text-sm font-bold text-[#0A2540] dark:text-slate-100">
                        {v.body_number}
                      </span>
                      <span className="truncate font-mono text-xs text-slate-500 dark:text-blue-200/70">
                        {v.plate_number}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-full bg-[#EBF2FF] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                        {speed} km/h
                      </span>
                      {selected && <Check className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleManualSave} className="mt-4 space-y-3 border-t border-[#0A2540]/10 pt-4 dark:border-[#1E3A5F]">
          <p className="text-xs font-bold text-slate-500 dark:text-blue-200/75">
            {t('Manual', 'Manu-mano')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={bodyInput}
              onChange={(e) => setBodyInput(e.target.value)}
              placeholder="EJ-04"
              aria-label={t('Body number', 'Body number')}
              className="min-h-11 rounded-2xl border border-[#0A2540]/18 bg-white px-3.5 text-base font-semibold uppercase text-[#0A2540] placeholder:font-normal placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/15 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15]"
            />
            <input
              type="text"
              value={plateInput}
              onChange={(e) => setPlateInput(e.target.value)}
              placeholder="NBO-4821"
              aria-label={t('Plate number', 'Plate number')}
              className="min-h-11 rounded-2xl border border-[#0A2540]/18 bg-white px-3.5 text-base font-semibold uppercase text-[#0A2540] placeholder:font-normal placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/15 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15]"
            />
          </div>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="submit"
              disabled={!bodyInput.trim() && !plateInput.trim()}
              className="apple-press min-h-11 flex-1 rounded-2xl bg-[#0A2540] px-4 text-sm font-bold text-white shadow-xs hover:bg-[#103466] disabled:opacity-45 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
              style={{ userSelect: 'none' }}
            >
              {t('Select', 'Piliin')}
            </button>
            {activeRide && (
              <button
                type="button"
                onClick={() => {
                  onEndRide();
                  onClose();
                }}
                className="apple-press min-h-11 rounded-2xl border border-red-200 bg-red-50 px-4 text-sm font-bold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
                style={{ userSelect: 'none' }}
              >
                {t('End', 'Tapos')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
