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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('Select Ride', 'Piliin ang Sakay')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-2xl backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              <Bus className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {t('Select Ride', 'Piliin ang Sakay')}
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

        {vehicles.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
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
                    className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-left transition active:scale-[0.98] ${
                      selected
                        ? 'border-blue-500 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/60'
                        : 'border-slate-200/80 bg-slate-50/90 hover:border-blue-400 hover:bg-blue-50/60 dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-blue-600'
                    }`}
                    style={{ touchAction: 'manipulation', userSelect: 'none' }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          speed > 20 ? 'bg-red-500' : speed > 2 ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {v.body_number}
                      </span>
                      <span className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                        {v.plate_number}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {speed} km/h
                      </span>
                      {selected && <Check className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleManualSave} className="mt-4 space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t('Manual Entry', 'Manu-mano')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={bodyInput}
              onChange={(e) => setBodyInput(e.target.value)}
              placeholder="EJ-04"
              aria-label={t('Body number', 'Body number')}
              className="min-h-11 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 text-base font-semibold uppercase text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={plateInput}
              onChange={(e) => setPlateInput(e.target.value)}
              placeholder="NBO-4821"
              aria-label={t('Plate number', 'Plate number')}
              className="min-h-11 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 text-base font-semibold uppercase text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="submit"
              disabled={!bodyInput.trim() && !plateInput.trim()}
              className="min-h-11 flex-1 rounded-2xl bg-blue-600 px-4 text-sm font-bold text-white shadow-xs transition active:scale-[0.97] hover:bg-blue-700 disabled:opacity-45"
              style={{ touchAction: 'manipulation', userSelect: 'none' }}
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
                className="min-h-11 rounded-2xl border border-red-200 bg-red-50 px-4 text-sm font-bold text-red-700 transition active:scale-[0.97] hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
                style={{ touchAction: 'manipulation', userSelect: 'none' }}
              >
                {t('End Ride', 'Tapos na')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
