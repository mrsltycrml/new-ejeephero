import { useEffect, useState } from 'react';
import { MapPin, X } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('Record Active E-Jeep Ride', 'I-rekord ang Sinasakyang E-Jeep')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
            {t('Record Your E-Jeep for SOS', 'I-rekord ang E-Jeep para sa SOS')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close', 'Isara')}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
          {t(
            'Co-moving rides are auto-recorded via GPS. You can also select a live broadcasting unit or enter its body & plate manually.',
            'Kusang nire-rekord ng GPS ang sinasakyang e-jeep. Maaari ka ring pumili ng aktibong unit o mag-type ng body at plate number.',
          )}
        </p>

        {vehicles.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('Active Units on Route 1', 'Mga Aktibong Unit sa Route 1')}
            </p>
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {vehicles.map((v) => (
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
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition hover:border-blue-500 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <MapPin className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    {v.body_number} · {v.plate_number}
                  </span>
                  <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {Math.round(v.speed ?? 0)} km/h
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleManualSave} className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t('Manual Body & Plate Entry', 'Manu-manong Body at Plaka')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={bodyInput}
              onChange={(e) => setBodyInput(e.target.value)}
              placeholder="EJEEP-04"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-base uppercase text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={plateInput}
              onChange={(e) => setPlateInput(e.target.value)}
              placeholder="NBO-4821"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-base uppercase text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={!bodyInput.trim() && !plateInput.trim()}
              className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              {t('Save Active Ride', 'I-save ang Biyahe')}
            </button>
            {activeRide && (
              <button
                type="button"
                onClick={() => {
                  onEndRide();
                  onClose();
                }}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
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
