import { useState } from 'react';
import { Trash2, FlaskConical } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import type { FareMatrixRecord, RouteRecord, StopRecord } from '../core/types';
import { QaGeoAccuracyBench } from './QaGeoAccuracyBench';
import { QaScenarioSimulator } from './QaScenarioSimulator';
import { QaSystemLoadBench } from './QaSystemLoadBench';
import { Badge, Button, errorText, Notice, PageHeader, Segmented } from './ui';

interface QaDefenseLabPageProps {
  routes: RouteRecord[];
  stops: StopRecord[];
  fareMatrix: FareMatrixRecord | null;
  onRefresh: () => Promise<void> | void;
}

type LabView = 'all' | 'simulator' | 'geo' | 'load';

export function QaDefenseLabPage({ routes, stops, fareMatrix, onRefresh }: QaDefenseLabPageProps) {
  const { t } = useI18n();
  const [view, setView] = useState<LabView>('all');
  const [purging, setPurging] = useState(false);
  const [purgeResult, setPurgeResult] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

  const handlePurgeTestData = async () => {
    setPurging(true);
    setPurgeResult(null);
    try {
      const { data, error } = await supabase.rpc('purge_qa_test_data');
      if (error) throw error;
      const counts = (data ?? {}) as Record<string, number>;
      setPurgeResult({
        tone: 'green',
        text: t(
          `Purged: ${counts.vehicles ?? 0} shifts · ${counts.vehicle_positions ?? 0} GPS · ${counts.speed_events ?? 0} speed · ${counts.trip_violations ?? 0} cuts · ${counts.sos_events ?? 0} SOS`,
          `Nabura: ${counts.vehicles ?? 0} shift · ${counts.vehicle_positions ?? 0} GPS · ${counts.speed_events ?? 0} bilis · ${counts.trip_violations ?? 0} putol · ${counts.sos_events ?? 0} SOS`,
        ),
      });
      await onRefresh();
    } catch (err) {
      setPurgeResult({
        tone: 'red',
        text: errorText(err, t('Purge failed.', 'Hindi nabura.')),
      });
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Test Lab', 'Test Lab')}
        actions={
          <Button variant="danger" disabled={purging} onClick={() => void handlePurgeTestData()} className="min-h-11 touch-manipulation active:scale-[0.97] sm:min-h-10">
            <Trash2 className="h-4 w-4" />
            <span>{purging ? t('Purging…', 'Binubura…') : t('Purge', 'Burahin')}</span>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#0A2540]/15 bg-[#EBF2FF] px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-[#FACC15]/30 dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0A2540] dark:text-[#FACC15]">
          <FlaskConical className="h-4 w-4 shrink-0" />
          <Badge tone="navy">TEST-01</Badge>
          <span className="dark:text-blue-100">{t('Sandbox', 'Sandbox')}</span>
        </div>
        <div className="no-scrollbar max-w-full overflow-x-auto">
          <Segmented<LabView>
            label={t('QA lab section', 'Seksyon ng QA Lab')}
            value={view}
            onChange={setView}
            options={[
              { value: 'all', label: t('All', 'Lahat') },
              { value: 'simulator', label: t('Sim', 'Sim') },
              { value: 'geo', label: 'GPS' },
              { value: 'load', label: 'Load' },
            ]}
          />
        </div>
      </div>

      {purgeResult && <Notice tone={purgeResult.tone}>{purgeResult.text}</Notice>}

      {(view === 'all' || view === 'simulator') && (
        <QaScenarioSimulator routes={routes} stops={stops} onDataMutated={onRefresh} />
      )}
      {(view === 'all' || view === 'geo') && <QaGeoAccuracyBench stops={stops} />}
      {(view === 'all' || view === 'load') && (
        <QaSystemLoadBench routes={routes} stops={stops} fareMatrix={fareMatrix} />
      )}
    </div>
  );
}
