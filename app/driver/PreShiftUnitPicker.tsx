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
        <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0A2540] dark:text-blue-100">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0A2540] text-[11px] font-black text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]">
            2
          </span>
          <Bus className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
          <span>{t('Unit', 'Unit')}</span>
        </span>
        <div className="flex items-center gap-1.5">
          {units.length > 0 && (
            <button
              type="button"
              onClick={onToggleManual}
              className="apple-press inline-flex min-h-11 touch-manipulation items-center rounded-xl px-2.5 text-xs font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:text-[#FACC15] dark:hover:bg-[#102647]"
            >
              {showManualInputs ? t('List', 'Listahan') : t('Manual', 'Manwal')}
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshUnits}
            className="apple-press inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200 dark:hover:bg-[#102647]"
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
                className={`apple-press min-h-12 touch-manipulation rounded-xl border px-3 py-2.5 text-left transition-transform duration-100 active:scale-[0.97] ${
                  selected
                    ? 'border-[#0A2540] bg-[#EBF2FF] text-[#0A2540] ring-1 ring-[#0A2540]/30 shadow-xs dark:border-[#FACC15] dark:bg-[#102647] dark:text-slate-50 dark:ring-[#FACC15]/40'
                    : unit.in_use_elsewhere
                      ? 'cursor-not-allowed border-[#0A2540]/10 bg-slate-100 text-slate-400 opacity-65 dark:border-[#1E3A5F]/60 dark:bg-[#081529]/50 dark:text-slate-500'
                      : 'border-[#0A2540]/12 bg-[#F4F7FC] text-[#0A2540] hover:border-[#0A2540]/30 hover:bg-[#EBF2FF]/60 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:border-[#FACC15]/45 dark:hover:bg-[#102647]/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="truncate text-sm font-black leading-tight tracking-tight">{unit.body_number}</p>
                  {unit.in_use_elsewhere && (
                    <span className="shrink-0 rounded-full bg-[#FEF9C3] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]">
                      {t('Busy', 'Gamit')}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-slate-500 dark:text-blue-200/75">
                  {unit.plate_number}
                </p>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="manual-body" className="text-xs font-bold text-[#0A2540]/80 dark:text-blue-100/80">
              {t('Body', 'Body')}
            </label>
            <input
              id="manual-body"
              type="text"
              value={bodyNumber}
              onChange={(e) => onSelectUnit(e.target.value, plateNumber)}
              placeholder="EJEEP-04"
              className="min-h-12 w-full rounded-xl border border-[#0A2540]/18 bg-[#F4F7FC] px-3 text-sm font-bold text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:placeholder:text-blue-200/40 dark:focus:border-[#FACC15] dark:focus:ring-[#FACC15]/25"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="manual-plate" className="text-xs font-bold text-[#0A2540]/80 dark:text-blue-100/80">
              {t('Plate', 'Plaka')}
            </label>
            <input
              id="manual-plate"
              type="text"
              value={plateNumber}
              onChange={(e) => onSelectUnit(bodyNumber, e.target.value)}
              placeholder="NBO-4821"
              className="min-h-12 w-full rounded-xl border border-[#0A2540]/18 bg-[#F4F7FC] px-3 font-mono text-sm font-bold text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:placeholder:text-blue-200/40 dark:focus:border-[#FACC15] dark:focus:ring-[#FACC15]/25"
            />
          </div>
        </div>
      )}
    </div>
  );
}
