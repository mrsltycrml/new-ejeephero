import { Bus, RefreshCw } from 'lucide-react';
import { useI18n } from '../core/i18n';
import type { AvailableFleetUnit } from './driverTypes';

interface PreShiftUnitPickerProps {
  units: AvailableFleetUnit[];
  unitsLoading: boolean;
  showManualInputs: boolean;
  onToggleManual: () => void;
  onRefreshUnits: () => void;
  bodyNumber: string;
  plateNumber: string;
  onSelectUnit: (body: string, plate: string) => void;
}

export function PreShiftUnitPicker({
  units,
  unitsLoading,
  showManualInputs,
  onToggleManual,
  onRefreshUnits,
  bodyNumber,
  plateNumber,
  onSelectUnit,
}: PreShiftUnitPickerProps) {
  const { t } = useI18n();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-black text-sky-700 dark:text-sky-300">
            2
          </span>
          <Bus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span>{t('Unit', 'Unit')}</span>
        </span>
        <div className="flex items-center gap-1.5">
          {units.length > 0 && (
            <button
              type="button"
              onClick={onToggleManual}
              className="inline-flex min-h-11 touch-manipulation items-center rounded-xl px-2.5 text-xs font-bold text-sky-700 transition hover:bg-sky-500/10 active:scale-[0.97] dark:text-sky-400"
            >
              {showManualInputs ? t('List', 'Listahan') : t('Manual', 'Manwal')}
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshUnits}
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label={t('Refresh units', 'I-refresh')}
          >
            <RefreshCw className={`h-4 w-4 ${unitsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {!showManualInputs ? (
        <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-0.5">
          {units.map((unit) => {
            const selected =
              unit.body_number.toUpperCase() === bodyNumber.toUpperCase() &&
              unit.plate_number.toUpperCase() === plateNumber.toUpperCase();
            return (
              <button
                key={unit.body_number}
                type="button"
                disabled={unit.in_use_elsewhere}
                onClick={() => onSelectUnit(unit.body_number, unit.plate_number)}
                className={`min-h-12 touch-manipulation rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.97] ${
                  selected
                    ? 'border-sky-500 bg-sky-500/15 text-slate-900 ring-1 ring-sky-500/40 dark:border-sky-400 dark:bg-sky-500/20 dark:text-slate-50'
                    : unit.in_use_elsewhere
                      ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-65 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-500'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="truncate text-sm font-black leading-tight">{unit.body_number}</p>
                  {unit.in_use_elsewhere && (
                    <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                      {t('Busy', 'Gamit')}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                  {unit.plate_number}
                </p>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="manual-body" className="text-xs font-bold text-slate-600 dark:text-slate-400">
              {t('Body', 'Body')}
            </label>
            <input
              id="manual-body"
              type="text"
              value={bodyNumber}
              onChange={(e) => onSelectUnit(e.target.value, plateNumber)}
              placeholder="EJEEP-04"
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-sky-400"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="manual-plate" className="text-xs font-bold text-slate-600 dark:text-slate-400">
              {t('Plate', 'Plaka')}
            </label>
            <input
              id="manual-plate"
              type="text"
              value={plateNumber}
              onChange={(e) => onSelectUnit(bodyNumber, e.target.value)}
              placeholder="NBO-4821"
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-mono text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-sky-400"
            />
          </div>
        </div>
      )}
    </div>
  );
}
