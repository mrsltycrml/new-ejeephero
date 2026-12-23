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
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
          <Bus className="h-3.5 w-3.5 text-sky-400" />
          <span>{t('Fleet Unit', 'Unit ng Fleet')}</span>
        </span>
        <div className="flex items-center gap-2">
          {units.length > 0 && (
            <button
              type="button"
              onClick={onToggleManual}
              className="text-xs font-semibold text-sky-400 hover:text-sky-300"
            >
              {showManualInputs
                ? t('Pick from Registry', 'Pumili sa Listahan')
                : t('Manual Entry', 'Manwal na Ilagay')}
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshUnits}
            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:bg-slate-800"
            aria-label={t('Refresh units', 'I-refresh ang mga unit')}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${unitsLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {!showManualInputs ? (
        <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-0.5">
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
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  selected
                    ? 'border-sky-400 bg-sky-500/20 text-slate-50 ring-1 ring-sky-400/50'
                    : unit.in_use_elsewhere
                      ? 'border-slate-800 bg-slate-950/50 text-slate-500 opacity-60 cursor-not-allowed'
                      : 'border-slate-800 bg-slate-950 text-slate-200 hover:border-slate-600'
                }`}
              >
                <p className="text-sm font-bold leading-tight truncate">{unit.body_number}</p>
                <p className="mt-0.5 text-xs font-mono text-slate-400 truncate">
                  {unit.plate_number}
                </p>
                {unit.in_use_elsewhere && (
                  <p className="mt-1 text-[10px] font-semibold uppercase text-amber-400">
                    {t('On Shift', 'Nasa Biyahe')}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="manual-body" className="text-xs text-slate-400">
              {t('Body Number', 'Body Number')}
            </label>
            <input
              id="manual-body"
              type="text"
              value={bodyNumber}
              onChange={(e) => onSelectUnit(e.target.value, plateNumber)}
              placeholder="EJEEP-04"
              className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-semibold text-slate-100 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="manual-plate" className="text-xs text-slate-400">
              {t('Plate Number', 'Plaka')}
            </label>
            <input
              id="manual-plate"
              type="text"
              value={plateNumber}
              onChange={(e) => onSelectUnit(bodyNumber, e.target.value)}
              placeholder="NBO-4821"
              className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono font-semibold text-slate-100 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
