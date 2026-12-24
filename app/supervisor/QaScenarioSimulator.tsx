import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Zap, Scissors, Square, FlaskConical } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import type { RouteRecord, StopRecord } from '../core/types';
import { QA_BODY_NUMBER, QA_PLATE_NUMBER, ROUTE1_OUTBOUND_ID } from './supervisorConstants';
import {
  activateQaTestVehicle,
  buildSmoothQaRouteSteps,
  ensureQaOverspeedRow,
  FALLBACK_QA_STOPS,
  publishQaPosition,
  sleepMs,
} from './qaScenarioRunner';
import { QaGeofenceRefPanel } from './QaGeofenceRefPanel';
import { Badge, Button, Card, errorText, Notice } from './ui';

interface QaScenarioSimulatorProps {
  routes: RouteRecord[];
  stops: StopRecord[];
  onDataMutated: () => Promise<void> | void;
}

export function QaScenarioSimulator({ routes, stops, onDataMutated }: QaScenarioSimulatorProps) {
  const { user, profile } = useAuth();
  const { t } = useI18n();
  const [running, setRunning] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef(false);

  // Stop any active simulation loop when navigating away from the QA tab.
  useEffect(() => {
    return () => {
      abortRef.current = true;
    };
  }, []);

  const routeId = useMemo(
    () => routes.find(r => r.id === ROUTE1_OUTBOUND_ID)?.id ?? routes[0]?.id ?? ROUTE1_OUTBOUND_ID,
    [routes],
  );

  const routeStops = useMemo(() => {
    const matching = stops.filter(s => s.route_id === routeId);
    const list = matching.length >= 2 ? matching : stops;
    return list.length >= 2
      ? list.map(s => ({ name: s.name, latitude: s.latitude, longitude: s.longitude }))
      : FALLBACK_QA_STOPS;
  }, [stops, routeId]);

  const appendLog = (msg: string) => {
    const ts = new Date().toLocaleTimeString('en-PH', { hour12: false });
    setLogs(prev => [`[${ts}] ${msg}`, ...prev].slice(0, 14));
  };

  const getDriverId = () => {
    const id = profile?.id ?? user?.id;
    if (!id) throw new Error('Supervisor session required.');
    return id;
  };

  const runNormalApproach = async () => {
    abortRef.current = false;
    setRunning('normal');
    setError(null);
    try {
      const vehicleId = await activateQaTestVehicle(routeId, getDriverId());
      appendLog(`Activated ${QA_BODY_NUMBER} (${QA_PLATE_NUMBER}) on Route 1.`);
      const smoothSteps = buildSmoothQaRouteSteps(routeStops.slice(0, 6), 4);
      for (let i = 0; i < smoothSteps.length; i++) {
        if (abortRef.current) break;
        const step = smoothSteps[i];
        await publishQaPosition(vehicleId, step.latitude, step.longitude, step.speed, step.heading);
        appendLog(
          `Step ${i + 1}/${smoothSteps.length}: ${step.speed} km/h (${Math.round(step.heading)}°) · ${step.name}`,
        );
        await onDataMutated();
        if (i < smoothSteps.length - 1) await sleepMs(1200);
      }
      appendLog('Smooth Life360 replay complete. TEST-01 stays live on Supervisor Map and Commuter ?qa=1 / ?unit=TEST-01.');
    } catch (err) {
      setError(errorText(err, 'Normal approach scenario failed.'));
    } finally {
      setRunning(null);
    }
  };

  const runOverspeedSpike = async () => {
    abortRef.current = false;
    setRunning('overspeed');
    setError(null);
    try {
      const driverId = getDriverId();
      const vehicleId = await activateQaTestVehicle(routeId, driverId);
      await publishQaPosition(vehicleId, 14.5651, 121.0261, 27, 52);
      appendLog('Published spike fix #1 (27 km/h) along J.P. Rizal / Makati Ave.');
      await sleepMs(1200);
      if (abortRef.current) return;
      await publishQaPosition(vehicleId, 14.565532, 121.026584, 27, 52);
      await ensureQaOverspeedRow(vehicleId, driverId, routeId, 14.565532, 121.026584);
      appendLog('Overspeed 27 km/h event logged (-5 pts). Red pulsing pin active on Live Map.');
      await onDataMutated();
    } catch (err) {
      setError(errorText(err, 'Overspeed spike scenario failed.'));
    } finally {
      setRunning(null);
    }
  };

  const runTripCutDemo = async () => {
    abortRef.current = false;
    setRunning('tripcut');
    setError(null);
    try {
      const vehicleId = await activateQaTestVehicle(routeId, getDriverId());
      const s1 = routeStops[0];
      const s2 = routeStops[1] ?? FALLBACK_QA_STOPS[1];
      const midLat = s1.latitude + (s2.latitude - s1.latitude) * 0.45;
      const midLng = s1.longitude + (s2.longitude - s1.longitude) * 0.45;

      await publishQaPosition(vehicleId, s1.latitude, s1.longitude, 6, 30);
      appendLog(`Departed Stop 1: ${s1.name}`);
      await sleepMs(1100);
      if (abortRef.current) return;
      await publishQaPosition(vehicleId, midLat, midLng, 16, 35);
      await sleepMs(1100);
      if (abortRef.current) return;
      await publishQaPosition(vehicleId, s2.latitude, s2.longitude, 12, 40);
      appendLog(`Visited Stop 2: ${s2.name}. Skipping remaining Route 1 stops…`);
      await sleepMs(800);

      const { error: endErr } = await supabase
        .from('vehicles')
        .update({ is_active: false, ended_at: new Date().toISOString() })
        .eq('id', vehicleId);
      if (endErr) throw endErr;
      appendLog('Closed TEST-01 mid-route. Check Trip-Cutting & Speed Log (Dismiss after demo — do not Confirm QA rows).');
      await onDataMutated();
    } catch (err) {
      setError(errorText(err, 'Trip-cutting scenario failed.'));
    } finally {
      setRunning(null);
    }
  };

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" />
          <span>{t('Simulator', 'Simulator')}</span>
          <Badge tone="navy">TEST-01</Badge>
        </span>
      }
      actions={
        running && (
          <Button variant="secondary" size="sm" onClick={() => { abortRef.current = true; }} className="min-h-10 touch-manipulation">
            <Square className="h-3 w-3" />
            <span>{t('Stop', 'Ihinto')}</span>
          </Button>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-blue-200/75">
          <span className="rounded-full bg-[#EBF2FF] px-2.5 py-1 font-mono font-semibold text-[#0A2540] dark:bg-[#081529] dark:text-blue-100">
            /?qa=1
          </span>
          <span className="rounded-full bg-[#FEF9C3] px-2.5 py-1 font-semibold text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]">
            {t('Dismiss TEST-01 rows', 'I-Dismiss ang TEST-01')}
          </span>
        </div>

        {error && <Notice tone="red">{error}</Notice>}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="flex flex-col justify-between rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC]/60 p-3.5 dark:border-[#1E3A5F] dark:bg-[#081529]/70">
            <div>
              <Badge tone="green">1 · Replay</Badge>
              <h3 className="mt-2 text-sm font-bold text-[#0A2540] dark:text-slate-50">{t('Normal Trip', 'Normal Biyahe')}</h3>
              <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-blue-200/75">0–19 km/h · {t('live trail', 'live bakas')}</p>
            </div>
            <Button variant="primary" size="sm" aria-label={t('Run normal Route 1 replay', 'Patakbuhin ang replay')} className="mt-3 min-h-11 w-full touch-manipulation" disabled={running !== null} onClick={() => void runNormalApproach()}>
              <Play className="h-3.5 w-3.5" />
              <span>{running === 'normal' ? t('Running…', 'Tumatakbo…') : t('Run', 'Patakbuhin')}</span>
            </Button>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC]/60 p-3.5 dark:border-[#1E3A5F] dark:bg-[#081529]/70">
            <div>
              <Badge tone="red">2 · Spike</Badge>
              <h3 className="mt-2 text-sm font-bold text-[#0A2540] dark:text-slate-50">{t('Overspeed', 'Lampas Bilis')}</h3>
              <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-blue-200/75">27 km/h · -5 pts</p>
            </div>
            <Button variant="danger" size="sm" aria-label={t('Run overspeed 27 km/h spike', 'I-trigger ang overspeed')} className="mt-3 min-h-11 w-full touch-manipulation" disabled={running !== null} onClick={() => void runOverspeedSpike()}>
              <Zap className="h-3.5 w-3.5" />
              <span>{running === 'overspeed' ? t('Running…', 'Tumatakbo…') : t('Spike', 'I-trigger')}</span>
            </Button>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC]/60 p-3.5 dark:border-[#1E3A5F] dark:bg-[#081529]/70">
            <div>
              <Badge tone="yellow">3 · Cut</Badge>
              <h3 className="mt-2 text-sm font-bold text-[#0A2540] dark:text-slate-50">{t('Trip Cut', 'Putol Biyahe')}</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-blue-200/75">{t('Stops 1–2 · logs cut', 'Stop 1–2 · cut')}</p>
            </div>
            <Button variant="secondary" size="sm" aria-label={t('Run mid-route trip cut demo', 'I-simulate ang trip cut')} className="mt-3 min-h-11 w-full touch-manipulation" disabled={running !== null} onClick={() => void runTripCutDemo()}>
              <Scissors className="h-3.5 w-3.5" />
              <span>{running === 'tripcut' ? t('Running…', 'Tumatakbo…') : t('Cut', 'Putol')}</span>
            </Button>
          </div>
        </div>

        {logs.length > 0 && (
          <div className="rounded-xl border border-[#1E3A5F] bg-[#061121] p-3 font-mono text-xs tabular-nums text-emerald-300">
            {logs.map((line, i) => <div key={i} className="leading-relaxed">{line}</div>)}
          </div>
        )}

        <QaGeofenceRefPanel />
      </div>
    </Card>
  );
}
