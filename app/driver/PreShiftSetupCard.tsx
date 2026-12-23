import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  MapPin,
  Minus,
  Navigation,
  Play,
  Plus,
  Users,
} from 'lucide-react';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import type { GpsFix, RouteRecord } from '../core/types';
import type { AvailableFleetUnit } from './driverTypes';
import { PreShiftUnitPicker } from './PreShiftUnitPicker';

interface PreShiftSetupCardProps {
  routes: RouteRecord[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  units: AvailableFleetUnit[];
  unitsLoading: boolean;
  onRefreshUnits: () => void;
  bodyNumber: string;
  plateNumber: string;
  onSelectUnit: (body: string, plate: string) => void;
  maxCapacity: number;
  onChangeMaxCapacity: (next: number) => void;
  gpsFix: GpsFix | null;
  gpsError: string | null;
  gpsEnabled: boolean;
  onEnableGps: () => void;
  starting: boolean;
  startError: string | null;
  onStartShift: () => void;
  isAdmin: boolean;
}

export function PreShiftSetupCard(props: PreShiftSetupCardProps) {
  const { t } = useI18n();
  const [manualMode, setManualMode] = useState(false);

  const showManualInputs = manualMode || (!props.unitsLoading && props.units.length === 0);
  const accuracy =
    props.gpsFix && Number.isFinite(props.gpsFix.accuracy) ? Math.round(props.gpsFix.accuracy) : null;
  const gpsReady = Boolean(props.gpsFix && (accuracy == null || accuracy <= 50));

  const canStart =
    !props.starting &&
    Boolean(props.selectedRouteId) &&
    props.bodyNumber.trim().length > 0 &&
    props.plateNumber.trim().length > 0;

  return (
    <main className="mx-auto w-full max-w-lg space-y-3 px-3 py-4">
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800/90 dark:bg-[#111018]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-slate-50">
            {t('Start Shift', 'Simulan ang Biyahe')}
          </h2>
          {props.isAdmin && (
            <span className="shrink-0 rounded-full border border-violet-400/40 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300">
              {t('Admin', 'Admin')}
            </span>
          )}
        </div>

        {/* Step 1: Route */}
        <div className="space-y-1.5">
          <label
            htmlFor="driver-route-select"
            className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-500/15 text-[11px] font-black text-violet-700 dark:text-violet-300">
              1
            </span>
            <MapPin className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span>{t('Route', 'Ruta')}</span>
          </label>
          <select
            id="driver-route-select"
            value={props.selectedRouteId}
            onChange={(e) => props.onSelectRoute(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold text-slate-900 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-[#0B0914] dark:text-slate-100 dark:focus:border-violet-500"
          >
            {props.routes.length === 0 ? (
              <option value="">{t('Loading…', 'Nilo-load…')}</option>
            ) : (
              props.routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Step 2: Unit */}
        <PreShiftUnitPicker
          units={props.units}
          unitsLoading={props.unitsLoading}
          showManualInputs={showManualInputs}
          onToggleManual={() => setManualMode((prev) => !prev)}
          onRefreshUnits={props.onRefreshUnits}
          bodyNumber={props.bodyNumber}
          plateNumber={props.plateNumber}
          onSelectUnit={props.onSelectUnit}
        />

        {/* Compact Seat Capacity */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0914]/85">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            <Users className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span>{t('Seats', 'Upuan')}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => props.onChangeMaxCapacity(Math.max(10, props.maxCapacity - 1))}
              className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-900 transition hover:bg-violet-50 active:scale-[0.97] dark:border-slate-700 dark:bg-[#131020] dark:text-slate-100 dark:hover:bg-slate-800"
              aria-label={t('Decrease seats', 'Bawasan')}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="w-8 text-center text-base font-black tabular-nums text-slate-900 dark:text-slate-50">
              {props.maxCapacity}
            </span>
            <button
              type="button"
              onClick={() => props.onChangeMaxCapacity(Math.min(36, props.maxCapacity + 1))}
              className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-900 transition hover:bg-violet-50 active:scale-[0.97] dark:border-slate-700 dark:bg-[#131020] dark:text-slate-100 dark:hover:bg-slate-800"
              aria-label={t('Increase seats', 'Dagdagan')}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Step 3: GPS */}
        <div
          className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${
            gpsReady
              ? 'border-emerald-500/45 bg-emerald-50 dark:bg-emerald-950/30'
              : 'border-amber-500/45 bg-amber-50 dark:bg-amber-950/25'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                gpsReady
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
              }`}
            >
              3
            </span>
            <Navigation
              className={`h-4 w-4 shrink-0 ${
                gpsReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-slate-900 tabular-nums dark:text-slate-100">
                {props.gpsFix
                  ? gpsReady
                    ? t(`GPS Ready · ±${accuracy ?? '—'}m`, `GPS Handa · ±${accuracy ?? '—'}m`)
                    : t(`GPS Weak · ±${accuracy ?? '—'}m`, `GPS Mahina · ±${accuracy ?? '—'}m`)
                  : props.gpsError
                    ? t('GPS Error', 'GPS Error')
                    : t('No GPS', 'Walang GPS')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={props.onEnableGps}
            className="min-h-11 shrink-0 touch-manipulation rounded-xl border border-violet-500/45 bg-violet-500/15 px-3 text-xs font-extrabold text-violet-800 transition hover:bg-violet-500/25 active:scale-[0.97] dark:text-violet-200"
          >
            {props.gpsEnabled && props.gpsFix
              ? t('Refresh', 'I-refresh')
              : t('Enable', 'Buksan')}
          </button>
        </div>

        {props.startError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" aria-hidden="true" />
            <p className="min-w-0 break-words leading-snug">{props.startError}</p>
          </div>
        )}

        <button
          type="button"
          disabled={!canStart}
          onClick={props.onStartShift}
          className="inline-flex min-h-[56px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 text-base font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-5 w-5 shrink-0 fill-current" aria-hidden="true" />
          <span>
            {props.starting
              ? t('Starting…', 'Sinisimulan…')
              : t('Start Shift', 'Simulan')}
          </span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => navigateTo('/')}
        className="inline-flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-violet-50 hover:text-violet-700 active:scale-[0.97] dark:border-slate-800 dark:bg-[#111018] dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{t('Commuter Map', 'Mapa')}</span>
      </button>
    </main>
  );
}
