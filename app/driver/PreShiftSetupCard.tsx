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
  selectedRouteStopCount?: number;
  selectedRouteHours?: string | null;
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
      <div className="space-y-4 rounded-2xl border border-[#0A2540]/12 bg-white/95 p-4 shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="apple-display text-lg font-black tracking-tight text-[#0A2540] dark:text-slate-50">
            {t('Start Shift', 'Simulan')}
          </h2>
          {props.isAdmin && (
            <span className="shrink-0 rounded-full border border-[#0A2540]/20 bg-[#EBF2FF] px-2.5 py-0.5 text-[11px] font-bold text-[#0A2540] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FACC15]">
              {t('Admin', 'Admin')}
            </span>
          )}
        </div>

        {/* Step 1: Route */}
        <div className="space-y-1.5">
          <label
            htmlFor="driver-route-select"
            className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0A2540] dark:text-blue-100"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0A2540] text-[11px] font-black text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]">
              1
            </span>
            <MapPin className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
            <span>{t('Route', 'Ruta')}</span>
          </label>
          <select
            id="driver-route-select"
            value={props.selectedRouteId}
            onChange={(e) => props.onSelectRoute(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-[#0A2540]/18 bg-[#F4F7FC] px-3.5 text-sm font-bold text-[#0A2540] focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:focus:border-[#FACC15] dark:focus:ring-[#FACC15]/25"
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
          {(Boolean(props.selectedRouteStopCount && props.selectedRouteStopCount > 0) ||
            Boolean(props.selectedRouteHours?.trim())) && (
            <p className="truncate px-0.5 text-xs font-semibold tabular-nums text-slate-500 dark:text-blue-200/75">
              {[
                props.selectedRouteStopCount && props.selectedRouteStopCount > 0
                  ? props.selectedRouteStopCount === 1
                    ? t('1 stop', '1 hintuan')
                    : t(`${props.selectedRouteStopCount} stops`, `${props.selectedRouteStopCount} hintuan`)
                  : null,
                props.selectedRouteHours?.trim() || null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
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
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] px-3 py-2 dark:border-[#1E3A5F] dark:bg-[#081529]">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0A2540] dark:text-blue-100">
            <Users className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
            <span>{t('Seats', 'Upuan')}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => props.onChangeMaxCapacity(Math.max(10, props.maxCapacity - 1))}
              className="apple-press flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-[#0A2540]/18 bg-white text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:bg-[#102647]"
              aria-label={t('Decrease seats', 'Bawasan')}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="apple-display w-8 text-center text-base font-black tracking-tight tabular-nums text-[#0A2540] dark:text-slate-50">
              {props.maxCapacity}
            </span>
            <button
              type="button"
              onClick={() => props.onChangeMaxCapacity(Math.min(36, props.maxCapacity + 1))}
              className="apple-press flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-[#0A2540]/18 bg-white text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:bg-[#102647]"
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
              : 'border-[#FACC15]/70 bg-[#FEF9C3] dark:border-[#FACC15]/45 dark:bg-[#1C2A3F]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                gpsReady
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-[#0A2540] text-[#FACC15]'
              }`}
            >
              3
            </span>
            <Navigation
              className={`h-4 w-4 shrink-0 ${
                gpsReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#854D0E] dark:text-[#FACC15]'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-[#0A2540] tabular-nums dark:text-slate-100">
                {props.gpsFix
                  ? gpsReady
                    ? t(`Ready · ±${accuracy ?? '—'}m`, `Handa · ±${accuracy ?? '—'}m`)
                    : t(`Weak · ±${accuracy ?? '—'}m`, `Mahina · ±${accuracy ?? '—'}m`)
                  : props.gpsError
                    ? t('GPS Error', 'GPS Error')
                    : t('No GPS', 'Walang GPS')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={props.onEnableGps}
            className="apple-press min-h-11 shrink-0 touch-manipulation rounded-xl border border-[#0A2540]/20 bg-[#0A2540] px-3 text-xs font-extrabold text-[#FACC15] transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
          >
            {props.gpsEnabled && props.gpsFix
              ? t('Refresh', 'I-refresh')
              : t('Enable', 'Buksan')}
          </button>
        </div>

        {props.startError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-500/50 bg-red-50 px-3 py-2.5 text-xs font-bold text-red-800 dark:bg-red-950/50 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
            <p className="min-w-0 break-words leading-snug">{props.startError}</p>
          </div>
        )}

        <button
          type="button"
          disabled={!canStart}
          onClick={props.onStartShift}
          className="apple-press inline-flex min-h-[56px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-[#0A2540] px-5 text-base font-black text-white shadow-lg shadow-[#0A2540]/25 transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
        >
          <Play className="h-5 w-5 shrink-0 fill-current text-[#FACC15] dark:text-[#0A2540]" aria-hidden="true" />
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
        className="apple-press inline-flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#0A2540]/12 bg-white/95 px-4 text-xs font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-200 dark:hover:bg-[#102647]"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{t('Map', 'Mapa')}</span>
      </button>
    </main>
  );
}
