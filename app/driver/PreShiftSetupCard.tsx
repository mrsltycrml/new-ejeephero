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
    <main className="mx-auto w-full max-w-lg px-4 py-5 space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-400">
              {t('Pre-Shift Setup', 'Paghahanda sa Biyahe')}
            </p>
            <h2 className="text-lg font-bold text-slate-50 leading-snug">
              {t('Prepare e-Jeepney Unit', 'Piliin ang e-Jeepney Unit')}
            </h2>
          </div>
          {props.isAdmin && (
            <span className="shrink-0 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-200">
              {t('Supervisor Mode', 'Superbisor')}
            </span>
          )}
        </div>

        {/* Route Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="driver-route-select"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300"
          >
            <MapPin className="h-3.5 w-3.5 text-sky-400" />
            <span>{t('Assigned Route', 'Ruta ng Biyahe')}</span>
          </label>
          <select
            id="driver-route-select"
            value={props.selectedRouteId}
            onChange={(e) => props.onSelectRoute(e.target.value)}
            className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-semibold text-slate-100 focus:border-sky-400 focus:outline-none"
          >
            {props.routes.length === 0 ? (
              <option value="">{t('Loading Route 1…', 'Nilo-load ang Route 1…')}</option>
            ) : (
              props.routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                </option>
              ))
            )}
          </select>
        </div>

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

        {/* Max Capacity Stepper */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-sky-400 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-slate-200">
                {t('Max Capacity', 'Pinakamaraming Pasahero')}
              </p>
              <p className="text-[11px] text-slate-400">
                {t('Standard e-Jeep: 22', 'Karaniwan: 22')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => props.onChangeMaxCapacity(Math.max(10, props.maxCapacity - 1))}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
              aria-label={t('Decrease capacity', 'Bawasan ang kapasidad')}
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-9 text-center text-base font-bold tabular-nums text-slate-50">
              {props.maxCapacity}
            </span>
            <button
              type="button"
              onClick={() => props.onChangeMaxCapacity(Math.min(36, props.maxCapacity + 1))}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
              aria-label={t('Increase capacity', 'Dagdagan ang kapasidad')}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live GPS Signal Indicator */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
            gpsReady
              ? 'border-emerald-500/40 bg-emerald-950/30'
              : 'border-amber-500/40 bg-amber-950/25'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Navigation
              className={`h-4 w-4 shrink-0 ${gpsReady ? 'text-emerald-400' : 'text-amber-400'}`}
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-100 leading-tight">
                {props.gpsFix
                  ? gpsReady
                    ? t('GPS Signal Ready', 'Handa ang GPS Signal')
                    : t('GPS Accuracy Weak', 'Mahina ang GPS Signal')
                  : t('Waiting for GPS Lock', 'Naghihintay ng GPS')}
              </p>
              <p className="text-xs text-slate-300 tabular-nums mt-0.5 break-words">
                {props.gpsFix
                  ? `${t('Accuracy', 'Katumpakan')}: ±${accuracy ?? '—'}\u00A0m`
                  : props.gpsError ||
                    t(
                      'Enable location access to publish live telemetry.',
                      'Paganahin ang lokasyon para sa live tracking.',
                    )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={props.onEnableGps}
            className="shrink-0 min-h-[38px] rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
          >
            {props.gpsEnabled && props.gpsFix
              ? t('Refresh GPS', 'I-refresh')
              : t('Enable GPS', 'Paganahin ang GPS')}
          </button>
        </div>

        {props.startError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <p className="leading-relaxed">{props.startError}</p>
          </div>
        )}

        <button
          type="button"
          disabled={!canStart}
          onClick={props.onStartShift}
          className="w-full min-h-[56px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-emerald-500 px-5 py-3.5 text-base font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99] transition"
        >
          <Play className="h-5 w-5 fill-current shrink-0" />
          <span>
            {props.starting
              ? t('Starting Shift…', 'Sinisimulan ang Biyahe…')
              : t('Start Shift', 'Simulan ang Biyahe')}
          </span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => navigateTo('/')}
        className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" />
        <span>{t('Back to Commuter Map', 'Bumalik sa Mapa ng Pasahero')}</span>
      </button>
    </main>
  );
}
