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
          <FlaskConical className="h-4 w-4 text-violet-600 dark:text-violet-400" />
          <span>{t('A. Indoor Classroom Defense Scenario Simulator (TEST-01)', 'A. Defense Scenario Simulator (TEST-01)')}</span>
          <Badge tone="violet">[SUPERVISOR TEST LAB]</Badge>
        </span>
      }
      actions={
        running && (
          <Button variant="secondary" size="sm" onClick={() => { abortRef.current = true; }}>
            <Square className="h-3 w-3" />
            <span>{t('Stop Run', 'Ihinto')}</span>
          </Button>
        )
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {t(
            'Streams Route 1 telemetry under TEST-01 (Plate TEST-LAB). Regular commuter views automatically hide TEST-* units — open /?qa=1 or /?unit=TEST-01 on commuter devices during demos. Always Dismiss (never Confirm) TEST-01 trip-cut rows.',
            'Nagpapadala ng Route 1 telemetry gamit ang TEST-01. Nakatago ang TEST-* sa regular na pasahero — buksan ang /?qa=1 o /?unit=TEST-01 kapag demo. Laging i-Dismiss ang TEST-01 rows.',
          )}
        </p>

        {error && <Notice tone="red">{error}</Notice>}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <Badge tone="green">1 · Life360 Replay</Badge>
            <h3 className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-50">{t('Normal Route 1 Approach', 'Normal na Biyahe')}</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('Smoothly streams interpolated Route 1 steps (0–19 km/h with bearings & trail) for live Life360 tracking & ETA.', 'Nagpapadala ng tuloy-tuloy na GPS steps sa Route 1 (0–19 km/h na may direksyon at bakas) para sa live Life360 tracking.')}</p>
            <Button variant="primary" size="sm" className="mt-3 w-full" disabled={running !== null} onClick={() => void runNormalApproach()}>
              <Play className="h-3.5 w-3.5" />
              <span>{running === 'normal' ? t('Streaming…', 'Nagpapadala…') : t('Run Approach', 'Patakbuhin')}</span>
            </Button>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <Badge tone="red">2 · 27 km/h Spike</Badge>
            <h3 className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-50">{t('Overspeeding 27 km/h Spike', 'Sobrang Bilis 27 km/h')}</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('Publishes 27 km/h fixes + speed_events row so pulsing red pin & deduction trigger live.', 'Nagpapadala ng 27 km/h + speed_events para sa pulang marker at bawas marka.')}</p>
            <Button variant="danger" size="sm" className="mt-3 w-full" disabled={running !== null} onClick={() => void runOverspeedSpike()}>
              <Zap className="h-3.5 w-3.5" />
              <span>{running === 'overspeed' ? t('Triggering…', 'Pinatatakbo…') : t('Trigger 27 km/h', 'I-trigger 27 km/h')}</span>
            </Button>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <Badge tone="amber">3 · Mid-Route End</Badge>
            <h3 className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-50">{t('Trip-Cutting Mid-Route End', 'Putol na Biyahe')}</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('Departs Stop 1, visits Stop 2, skips remaining stops & closes shift to log missed stops.', 'Aalis sa Stop 1, dadaan sa Stop 2, lalaktawan ang iba at tatapusin ang shift.')}</p>
            <Button variant="secondary" size="sm" className="mt-3 w-full" disabled={running !== null} onClick={() => void runTripCutDemo()}>
              <Scissors className="h-3.5 w-3.5" />
              <span>{running === 'tripcut' ? t('Running…', 'Pinatatakbo…') : t('Simulate Trip-Cut', 'I-simulate')}</span>
            </Button>
          </div>
        </div>

        {logs.length > 0 && (
          <div className="rounded-xl bg-slate-950 p-3 font-mono text-xs text-emerald-300">
            {logs.map((line, i) => <div key={i} className="leading-relaxed">{line}</div>)}
          </div>
        )}

        <QaGeofenceRefPanel />
      </div>
    </Card>
  );
}
