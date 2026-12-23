import { Bus, Globe, Radio, Sun } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import type { GpsFix } from '../core/types';
import type { ActiveDriverShift } from './driverTypes';

interface ActiveShiftHeaderProps {
  shift: ActiveDriverShift;
  routeName: string;
  isAdmin: boolean;
  wakeLockActive: boolean;
  gpsFix: GpsFix | null;
  publishAgeSeconds: number | null;
  onRefreshAwakeAndGps: () => void;
}

export function ActiveShiftHeader({
  shift,
  routeName,
  isAdmin,
  wakeLockActive,
  gpsFix,
  publishAgeSeconds,
  onRefreshAwakeAndGps,
}: ActiveShiftHeaderProps) {
  const { lang, setLang, t } = useI18n();

  const accuracyText =
    gpsFix && Number.isFinite(gpsFix.accuracy) ? `±${Math.round(gpsFix.accuracy)}\u00A0m` : null;

  const publishText =
    publishAgeSeconds != null
      ? t(`${publishAgeSeconds}s ago`, `${publishAgeSeconds}s nakalipas`)
      : gpsFix
        ? t('Syncing…', 'Nagsi-sync…')
        : t('Waiting GPS', 'Walang GPS');

  return (
    <header className="safe-pt sticky top-0 z-30 space-y-2.5 border-b border-slate-800/90 bg-slate-950/95 px-4 py-3 backdrop-blur">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 ring-1 ring-emerald-400/40 text-emerald-300">
            <Bus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-slate-50 leading-tight truncate">
              {shift.body_number} ·{' '}
              <span className="font-mono text-sky-300">{shift.plate_number}</span>
            </h1>
            <p className="text-[11px] text-slate-400 truncate">{routeName}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-800"
          >
            <Globe className="h-3.5 w-3.5 text-sky-400" />
            <span>{lang === 'en' ? 'EN' : 'FIL'}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigateTo('/supervisor')}
              className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2 py-1.5 text-[11px] font-bold text-indigo-200"
            >
              {t('Ops', 'Ops')}
            </button>
          )}
        </div>
      </div>

      {/* Prominent Screen Awake · GPS Live Pill + Publish Age */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onRefreshAwakeAndGps}
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${
            gpsFix
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              gpsFix ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
            }`}
          />
          <Sun className="h-3.5 w-3.5 shrink-0" />
          <span>
            {wakeLockActive
              ? t('Screen Awake · GPS Live', 'Gising ang Screen · GPS Live')
              : t('Keep Screen On · GPS Live', 'Panatilihing Bukas · GPS Live')}
          </span>
        </button>

        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-slate-300">
          <Radio className="h-3.5 w-3.5 text-sky-400" />
          <span>{publishText}</span>
          {accuracyText && <span className="text-slate-500">({accuracyText})</span>}
        </span>
      </div>
    </header>
  );
}
