import { useMemo, useState } from 'react';
import { Gauge, Users, Crosshair, Clock, ExternalLink, PowerOff, X, Radio } from 'lucide-react';
import { supabase } from '../core/supabase';
import { OPERATOR_SPEED_CAP_KPH, SPEED_WARN_KPH } from '../core/transitMath';
import { useI18n } from '../core/i18n';
import type { LiveVehicle, RouteRecord, StopRecord } from '../core/types';
import { FleetMapCanvas, speedBucket } from './FleetMapCanvas';
import { ServiceNoticeBar } from './ServiceNoticeBar';
import { QA_BODY_NUMBER } from './supervisorConstants';
import { Badge, Button, cx, errorText, formatAge, formatTime, Notice } from './ui';

interface LiveFleetMapPageProps {
  routes: RouteRecord[];
  stops: StopRecord[];
  vehicles: LiveVehicle[];
  onRefresh: () => void;
}

export function LiveFleetMapPage({ routes, stops, vehicles, onRefresh }: LiveFleetMapPageProps) {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [endingShift, setEndingShift] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const selectedVehicle = useMemo(
    () => vehicles.find(v => v.id === selectedId) ?? null,
    [vehicles, selectedId],
  );

  const handleForceEndShift = async (vehicle: LiveVehicle) => {
    setEndingShift(true);
    setActionMsg(null);
    try {
      const { error } = await supabase.rpc('admin_force_end_shift', { target_vehicle_id: vehicle.id });
      if (error) throw error;
      setSelectedId(null);
      setActionMsg(t(`Ended shift for ${vehicle.body_number}.`, `Tinapos ang shift ng ${vehicle.body_number}.`));
      onRefresh();
    } catch (err) {
      setActionMsg(errorText(err, t('Unable to end shift.', 'Hindi matapos ang shift.')));
    } finally {
      setEndingShift(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <ServiceNoticeBar routes={routes} />
      {actionMsg && <Notice tone="neutral">{actionMsg}</Notice>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_320px]">
        <div className="relative h-[560px] rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:h-[calc(100vh-290px)] xl:min-h-[520px]">
          <FleetMapCanvas
            routes={routes}
            stops={stops}
            vehicles={vehicles}
            selectedVehicleId={selectedId}
            onSelectVehicle={v => setSelectedId(v.id)}
          />

          <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-1.5 text-[11px] font-semibold shadow-sm backdrop-blur dark:border-slate-700/80 dark:bg-slate-900/95">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              &le; {SPEED_WARN_KPH} km/h
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              {SPEED_WARN_KPH}–{OPERATOR_SPEED_CAP_KPH} km/h
            </span>
            <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
              &gt; {OPERATOR_SPEED_CAP_KPH} km/h
            </span>
          </div>

          {selectedVehicle && (
            <div className="absolute bottom-3 left-3 right-3 z-20 max-w-md rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                      {selectedVehicle.body_number}
                    </h3>
                    {selectedVehicle.body_number?.toUpperCase() === QA_BODY_NUMBER && (
                      <Badge tone="violet">SUPERVISOR TEST LAB</Badge>
                    )}
                    <Badge
                      tone={
                        speedBucket(selectedVehicle.speed) === 'over'
                          ? 'red'
                          : speedBucket(selectedVehicle.speed) === 'warn'
                            ? 'amber'
                            : 'green'
                      }
                    >
                      {speedBucket(selectedVehicle.speed) === 'over'
                        ? t('OVERSPEED', 'MABILIS')
                        : speedBucket(selectedVehicle.speed) === 'warn'
                          ? t('CAUTION', 'BABALA')
                          : t('COMPLIANT', 'LIGTAS')}
                    </Badge>
                  </div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('Plate', 'Plaka')}: <span className="font-mono text-slate-800 dark:text-slate-200">{selectedVehicle.plate_number || '—'}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label={t('Close inspector', 'Isara')}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Gauge className="h-3.5 w-3.5" /> {t('Live Speed', 'Bilis')}
                  </span>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                    {(selectedVehicle.speed ?? 0).toFixed(1)} <span className="text-xs font-medium">km/h</span>
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Users className="h-3.5 w-3.5" /> {t('Occupancy', 'Sakay')}
                  </span>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                    {selectedVehicle.passenger_count ?? 0} / {selectedVehicle.max_capacity ?? 23}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Crosshair className="h-3.5 w-3.5" /> {t('GPS Accuracy', 'Katumpakan')}
                  </span>
                  <p className="mt-1 font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                    {selectedVehicle.accuracy != null ? `±${Math.round(selectedVehicle.accuracy)} m` : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Clock className="h-3.5 w-3.5" /> {t('Last Seen', 'Huling Kuha')}
                  </span>
                  <p className="mt-1 font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                    {formatAge(selectedVehicle.recorded_at)} · {formatTime(selectedVehicle.recorded_at)}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <a
                  href={`https://www.google.com/maps?q=${selectedVehicle.latitude},${selectedVehicle.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0066CC] hover:underline dark:text-blue-400"
                >
                  <span>{selectedVehicle.latitude.toFixed(5)}, {selectedVehicle.longitude.toFixed(5)}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <Button variant="danger" size="sm" disabled={endingShift} onClick={() => void handleForceEndShift(selectedVehicle)}>
                  <PowerOff className="h-3.5 w-3.5" />
                  <span>{endingShift ? t('Ending…', 'Tinatapos…') : t('End Shift', 'Tapusin Shift')}</span>
                </Button>
              </div>
            </div>
          )}
        </div>

        <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Radio className="h-4 w-4 text-emerald-500" />
              <span>{t('Active Units', 'Aktibong Yunit')}</span>
            </h2>
            <Badge tone={vehicles.length > 0 ? 'green' : 'neutral'}>{vehicles.length}</Badge>
          </div>
          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {vehicles.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('0 live e-jeeps reporting', '0 aktibong e-jeep ngayon')}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    'Active units appear automatically when drivers start a shift or during a QA Lab TEST-01 run.',
                    'Lalabas dito ang mga yunit kapag nagsimula ang shift ng drayber o sa QA Lab TEST-01.',
                  )}
                </p>
              </div>
            ) : (
              vehicles.map(v => {
                const bucket = speedBucket(v.speed);
                const active = v.id === selectedId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    className={cx(
                      'flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60',
                      active && 'bg-blue-50/70 dark:bg-blue-500/10',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">{v.body_number}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {v.plate_number || '—'} · {v.passenger_count ?? 0}/{v.max_capacity ?? 23} {t('pax', 'sakay')}
                      </p>
                    </div>
                    <div className="text-right">
                      <Badge tone={bucket === 'over' ? 'red' : bucket === 'warn' ? 'amber' : 'green'}>
                        {(v.speed ?? 0).toFixed(0)} km/h
                      </Badge>
                      <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">{formatAge(v.recorded_at)}</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
