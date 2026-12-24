import { useMemo, useRef, useState } from 'react';
import { Crosshair, Download, Play, RotateCcw, Square } from 'lucide-react';
import { downloadCsv, haversineMeters } from '../core/transitMath';
import { useBrowserGps } from '../core/transitStore';
import { useI18n } from '../core/i18n';
import type { StopRecord } from '../core/types';
import { computeGeoAccuracyStats, GEOFENCE_REFERENCE_POINTS } from './supervisorConstants';
import { Badge, Button, Card, inputClass, Notice, tdClass, thClass } from './ui';

interface GeoSample {
  index: number;
  timestamp: string;
  measuredLat: number;
  measuredLng: number;
  reportedAccuracyM: number;
  radialErrorM: number;
}

export function QaGeoAccuracyBench({ stops }: { stops: StopRecord[] }) {
  const { t } = useI18n();
  const presets = useMemo(() => {
    if (stops.length > 0) {
      return stops.map(s => ({ id: s.id, name: s.name, latitude: s.latitude, longitude: s.longitude }));
    }
    return GEOFENCE_REFERENCE_POINTS.filter(p => p.zone === 'authorized').map(p => ({
      id: p.id, name: p.label, latitude: p.latitude, longitude: p.longitude,
    }));
  }, [stops]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(presets[0]?.id ?? 'custom');
  const [refLat, setRefLat] = useState<string>(() => (presets[0]?.latitude ?? 14.555717).toFixed(6));
  const [refLng, setRefLng] = useState<string>(() => (presets[0]?.longitude ?? 121.035331).toFixed(6));
  const [sampleTarget, setSampleTarget] = useState<number>(10);
  const [sampling, setSampling] = useState(false);
  const [samples, setSamples] = useState<GeoSample[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef(false);
  const liveGps = useBrowserGps(sampling);

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    const match = presets.find(p => p.id === id);
    if (match) {
      setRefLat(match.latitude.toFixed(6));
      setRefLng(match.longitude.toFixed(6));
    }
  };

  const captureSingleFix = (): Promise<GeolocationPosition> =>
    new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        reject(new Error('Browser Geolocation API is unavailable on this device.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        resolve,
        err => reject(new Error(err.message || 'GPS fix failed.')),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
      );
    });

  const recordSamples = async (count: number) => {
    const latNum = Number(refLat);
    const lngNum = Number(refLng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || Math.abs(latNum) > 90 || Math.abs(lngNum) > 180) {
      setError(t('Enter valid surveyed reference coordinates.', 'Ilagay ang wastong reference coordinates.'));
      return;
    }
    stopRef.current = false;
    setSampling(true);
    setError(null);
    const reference = { latitude: latNum, longitude: lngNum };

    try {
      for (let i = 0; i < count; i++) {
        if (stopRef.current) break;
        const pos = await captureSingleFix();
        const radialErrorM = haversineMeters(reference, {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setSamples(prev => [
          ...prev,
          {
            index: prev.length + 1,
            timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
            measuredLat: pos.coords.latitude,
            measuredLng: pos.coords.longitude,
            reportedAccuracyM: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 0,
            radialErrorM,
          },
        ]);
        if (i < count - 1 && !stopRef.current) await new Promise(r => window.setTimeout(r, 900));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to capture GPS fix.');
    } finally {
      setSampling(false);
    }
  };

  const stats = useMemo(() => computeGeoAccuracyStats(samples.map(s => s.radialErrorM)), [samples]);

  const handleExport = () => {
    const refLabel = presets.find(p => p.id === selectedPresetId)?.name ?? 'Custom Reference';
    const headers = [
      'Sample #', 'Timestamp', 'Reference Point', 'Ref Lat', 'Ref Lng',
      'Measured Lat', 'Measured Lng', 'Reported Accuracy (m)', 'Radial Error (m)',
      'Mean Error (m)', 'RMSE (m)', 'Min Error (m)', 'Max Error (m)', '95th-Percentile CEP (m)',
    ];
    const rows = samples.map(s => [
      s.index, s.timestamp, refLabel, refLat, refLng,
      s.measuredLat.toFixed(6), s.measuredLng.toFixed(6), s.reportedAccuracyM.toFixed(1), s.radialErrorM.toFixed(2),
      stats.meanMeters.toFixed(2), stats.rmseMeters.toFixed(2), stats.minMeters.toFixed(2),
      stats.maxMeters.toFixed(2), stats.cep95Meters.toFixed(2),
    ]);
    downloadCsv('geolocation-accuracy-results.csv', headers, rows);
  };

  const summaryCards = [
    { label: 'N', value: String(stats.count) },
    { label: t('Mean', 'Mean'), value: `${stats.meanMeters.toFixed(2)} m` },
    { label: 'RMSE', value: `${stats.rmseMeters.toFixed(2)} m` },
    { label: 'Min / Max', value: `${stats.minMeters.toFixed(1)} / ${stats.maxMeters.toFixed(1)} m` },
    { label: 'CEP 95', value: `${stats.cep95Meters.toFixed(2)} m` },
  ];

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Crosshair className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" />
          <span>{t('GPS Accuracy', 'GPS Accuracy')}</span>
          <Badge tone="blue">Obj 6</Badge>
        </span>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" disabled={samples.length === 0} onClick={() => setSamples([])} className="min-h-10 touch-manipulation">
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('Clear', 'Burahin')}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={samples.length === 0}
            onClick={handleExport}
            aria-label="Export geolocation-accuracy-results.csv"
            title="geolocation-accuracy-results.csv"
            className="min-h-10 touch-manipulation"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="qa-geo-stop" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-blue-200/80">{t('Stop', 'Hintuan')}</label>
            <select id="qa-geo-stop" value={selectedPresetId} onChange={e => handleSelectPreset(e.target.value)} className={inputClass}>
              {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value="custom">{t('Custom Point', 'Custom')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="qa-geo-lat" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-blue-200/80">Lat</label>
            <input id="qa-geo-lat" value={refLat} onChange={e => { setSelectedPresetId('custom'); setRefLat(e.target.value); }} className={`${inputClass} font-mono`} />
          </div>
          <div>
            <label htmlFor="qa-geo-lng" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-blue-200/80">Lng</label>
            <input id="qa-geo-lng" value={refLng} onChange={e => { setSelectedPresetId('custom'); setRefLng(e.target.value); }} className={`${inputClass} font-mono`} />
          </div>
          <div>
            <label htmlFor="qa-geo-n" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-blue-200/80">{t('Samples (N)', 'Sample (N)')}</label>
            <div className="flex gap-2">
              <select id="qa-geo-n" value={sampleTarget} onChange={e => setSampleTarget(Number(e.target.value))} className={`${inputClass} w-24`}>
                {[5, 10, 20, 30].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
              {sampling ? (
                <Button variant="danger" size="sm" className="min-h-10 flex-1 touch-manipulation" onClick={() => { stopRef.current = true; }}>
                  <Square className="h-3.5 w-3.5" />
                  <span>{t('Stop', 'Ihinto')}</span>
                </Button>
              ) : (
                <Button variant="primary" size="sm" aria-label={t('Sample GPS fixes', 'Kumuha ng GPS sample')} className="min-h-10 flex-1 touch-manipulation" onClick={() => void recordSamples(sampleTarget)}>
                  <Play className="h-3.5 w-3.5" />
                  <span>{t('Sample', 'Kumuha')}</span>
                </Button>
              )}
            </div>
          </div>
        </div>

        {(error || liveGps.error) && <Notice tone="red">{error || liveGps.error}</Notice>}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {summaryCards.map(metric => (
            <div key={metric.label} className="rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] px-3 py-2.5 dark:border-[#1E3A5F] dark:bg-[#081529]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-blue-200/75">{metric.label}</p>
              <p className="apple-display mt-0.5 text-base font-bold tracking-tight tabular-nums text-[#0A2540] dark:text-slate-50">{metric.value}</p>
            </div>
          ))}
        </div>

        {samples.length > 0 && (
          <div className="max-h-52 overflow-auto rounded-xl border border-[#0A2540]/12 dark:border-[#1E3A5F]">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 border-b border-[#0A2540]/12 bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529]">
                <tr>
                  <th className={thClass}>#</th>
                  <th className={thClass}>{t('Coords', 'Coords')}</th>
                  <th className={thClass}>{t('Acc', 'Acc')}</th>
                  <th className={thClass}>{t('Error', 'Error')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0A2540]/10 dark:divide-[#1E3A5F]/70">
                {samples.map(s => (
                  <tr key={s.index}>
                    <td className={`${tdClass} tabular-nums`}>{s.index}</td>
                    <td className={`${tdClass} font-mono text-xs`}>{s.measuredLat.toFixed(6)}, {s.measuredLng.toFixed(6)}</td>
                    <td className={`${tdClass} tabular-nums`}>±{s.reportedAccuracyM.toFixed(1)} m</td>
                    <td className={`${tdClass} tabular-nums`}>
                      <Badge tone={s.radialErrorM <= 15 ? 'green' : s.radialErrorM <= 35 ? 'amber' : 'red'}>
                        {s.radialErrorM.toFixed(2)} m
                      </Badge>
                    </td>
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
