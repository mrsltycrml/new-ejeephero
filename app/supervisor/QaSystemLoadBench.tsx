import { useState } from 'react';
import { Activity, Download, Play } from 'lucide-react';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '../core/supabase';
import { calculateLtfrbFare, downloadCsv, findWalkAndSaveTip } from '../core/transitMath';
import { useI18n } from '../core/i18n';
import type { FareMatrixRecord, GeoPoint, RouteRecord, StopRecord } from '../core/types';
import { computeLoadStats, type LoadBenchStats, ROUTE1_FALLBACK_POLYLINE } from './supervisorConstants';
import { Badge, Button, Card, EmptyState, Segmented, tdClass, thClass } from './ui';

interface QaSystemLoadBenchProps {
  routes: RouteRecord[];
  stops: StopRecord[];
  fareMatrix: FareMatrixRecord | null;
}

type ConcurrencyChoice = '10' | '25' | '50';

export function QaSystemLoadBench({ routes, stops, fareMatrix }: QaSystemLoadBenchProps) {
  const { t } = useI18n();
  const [concurrency, setConcurrency] = useState<ConcurrencyChoice>('10');
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<LoadBenchStats[]>([]);

  const runConcurrent = async (
    workload: string,
    n: number,
    fn: (idx: number) => Promise<{ ok: boolean; statusNote?: string }>,
  ): Promise<LoadBenchStats> => {
    const latencies: number[] = [];
    let okCount = 0;
    let rateLimited = 0;

    await Promise.all(
      Array.from({ length: n }, async (_, idx) => {
        const start = performance.now();
        try {
          const res = await fn(idx);
          const elapsed = performance.now() - start;
          latencies.push(elapsed);
          if (res.ok) okCount += 1;
          if (res.statusNote === '429') rateLimited += 1;
        } catch {
          latencies.push(performance.now() - start);
        }
      }),
    );

    const note = rateLimited > 0
      ? `${rateLimited}/${n} rate-limited (HTTP 429 guard active)`
      : `${okCount}/${n} succeeded`;
    return computeLoadStats(workload, n, latencies, okCount, note);
  };

  const handleRunSuite = async () => {
    const n = Number(concurrency);
    setRunning(true);
    const nextResults: LoadBenchStats[] = [];

    try {
      // 1. Live Fleet Snapshot RPC
      const snapStats = await runConcurrent('get_passenger_fleet_snapshot (RPC)', n, async () => {
        const { error } = await supabase.rpc('get_passenger_fleet_snapshot');
        return { ok: !error };
      });
      nextResults.push(snapStats);
      setResults([...nextResults]);

      // 2. LTFRB Fare + Walk-Saver Optimizer Math
      const polyline: GeoPoint[] =
        routes[0]?.coordinates && routes[0].coordinates.length >= 2
          ? routes[0].coordinates
          : ROUTE1_FALLBACK_POLYLINE.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));

      const fallbackStops: StopRecord[] = stops.length >= 2
        ? stops
        : [
            { id: 's1', route_id: 'r1', name: 'MRT Buendia', latitude: 14.555717, longitude: 121.035331, sequence_order: 1, geofence_radius_meters: 50 },
            { id: 's2', route_id: 'r1', name: 'Jupiter St', latitude: 14.562866, longitude: 121.022287, sequence_order: 2, geofence_radius_meters: 50 },
            { id: 's3', route_id: 'r1', name: 'Maysilo Circle', latitude: 14.577491, longitude: 121.034902, sequence_order: 3, geofence_radius_meters: 50 },
          ];
      const origin = fallbackStops[0];
      const dest = fallbackStops[fallbackStops.length - 1];

      const fareStats = await runConcurrent('LTFRB Fare + Walk-Saver Math', n, async idx => {
        const cat = idx % 2 === 0 ? 'regular' : 'student';
        const quote = calculateLtfrbFare(5.0, cat, fareMatrix);
        findWalkAndSaveTip(origin, dest, fallbackStops, polyline, cat, fareMatrix);
        return { ok: quote.payable > 0 };
      });
      nextResults.push(fareStats);
      setResults([...nextResults]);

      // 3. HeroBot AI Edge Function
      const { data: sessionData } = await supabase.auth.getSession();
      const bearer = sessionData.session?.access_token;
      const heroStats = await runConcurrent('herobot-chat (Edge Function)', n, async () => {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
        };
        if (bearer) headers.Authorization = `Bearer ${bearer}`;
        const res = await fetch(`${SUPABASE_URL}/functions/v1/herobot-chat`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ message: 'What is the student fare from MRT Buendia to Maysilo Circle?' }),
        });
        if (res.status === 429) return { ok: false, statusNote: '429' };
        return { ok: res.ok };
      });
      nextResults.push(heroStats);
      setResults([...nextResults]);
    } finally {
      setRunning(false);
    }
  };

  const handleExport = () => {
    const headers = [
      'Workload', 'Concurrency (N)', 'p50 (ms)', 'p95 (ms)',
      'Mean (ms)', 'Max (ms)', 'Success Count', 'Total Count', 'Success %', 'Notes',
    ];
    const rows = results.map(r => [
      r.workload,
      r.concurrency,
      r.p50Ms.toFixed(2),
      r.p95Ms.toFixed(2),
      r.meanMs.toFixed(2),
      r.maxMs.toFixed(2),
      r.successCount,
      r.totalCount,
      r.successPct.toFixed(1),
      r.note,
    ]);
    downloadCsv('system-load-test-results.csv', headers, rows);
  };

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>{t('C. Objective 6 System Load & Latency Benchmark', 'C. System Load at Latency Benchmark')}</span>
        </span>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<ConcurrencyChoice>
            label={t('Concurrent requests', 'Sabay-sabay na request')}
            value={concurrency}
            onChange={setConcurrency}
            options={[
              { value: '10', label: '10 req' },
              { value: '25', label: '25 req' },
              { value: '50', label: '50 req' },
            ]}
          />
          <Button variant="primary" size="sm" disabled={running} onClick={() => void handleRunSuite()}>
            <Play className="h-3.5 w-3.5" />
            <span>{running ? t('Benchmarking…', 'Sinusukat…') : t('Run Load Test', 'Patakbuhin')}</span>
          </Button>
          <Button variant="secondary" size="sm" disabled={results.length === 0} onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            <span>system-load-test-results.csv</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t(
            'Fires concurrent batches against live Supabase snapshot RPC, LTFRB Fare + Walk-Saver math, and herobot-chat Edge Function to record p50, p95, mean, max ms, and success % for Chapter 4.',
            'Nagpapatakbo ng sabay-sabay na request sa snapshot RPC, LTFRB Fare + Walk-Saver math, at herobot-chat para sa p50, p95, mean, max ms, at success %.',
          )}
        </p>

        {results.length === 0 ? (
          <EmptyState>
            {t('Select 10, 25, or 50 concurrent requests and click Run Load Test.', 'Pumili ng 10, 25, o 50 requests at i-click ang Patakbuhin.')}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#0A2540]/12 dark:border-[#1E3A5F]">
            <table className="w-full border-collapse">
              <thead className="border-b border-[#0A2540]/12 bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529]">
                <tr>
                  <th className={thClass}>{t('Workload', 'Serbisyo')}</th>
                  <th className={thClass}>N</th>
                  <th className={thClass}>p50 (ms)</th>
                  <th className={thClass}>p95 (ms)</th>
                  <th className={thClass}>{t('Mean (ms)', 'Mean (ms)')}</th>
                  <th className={thClass}>{t('Max (ms)', 'Max (ms)')}</th>
                  <th className={thClass}>{t('Success %', 'Tagumpay %')}</th>
                  <th className={thClass}>{t('Notes', 'Tala')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0A2540]/10 dark:divide-[#1E3A5F]/70">
                {results.map(r => (
                  <tr key={`${r.workload}-${r.concurrency}`}>
                    <td className={`${tdClass} font-semibold text-[#0A2540] dark:text-slate-50`}>{r.workload}</td>
                    <td className={`${tdClass} tabular-nums`}>{r.concurrency}</td>
                    <td className={`${tdClass} font-mono tabular-nums`}>{r.p50Ms.toFixed(1)}</td>
                    <td className={`${tdClass} font-mono tabular-nums`}>{r.p95Ms.toFixed(1)}</td>
                    <td className={`${tdClass} font-mono tabular-nums`}>{r.meanMs.toFixed(1)}</td>
                    <td className={`${tdClass} font-mono tabular-nums`}>{r.maxMs.toFixed(1)}</td>
                    <td className={tdClass}>
                      <Badge tone={r.successPct >= 95 ? 'green' : r.successPct >= 70 ? 'amber' : 'red'}>
                        {r.successPct.toFixed(1)}%
                      </Badge>
                    </td>
                    <td className={`${tdClass} text-xs text-slate-500`}>{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
