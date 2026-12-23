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
          `Purged TEST-01 QA data: ${counts.vehicles ?? 0} shifts, ${counts.vehicle_positions ?? 0} GPS fixes, ${counts.speed_events ?? 0} speed events, ${counts.trip_violations ?? 0} trip violations, ${counts.sos_events ?? 0} SOS rows.`,
          `Nabura ang datos ng TEST-01: ${counts.vehicles ?? 0} shift, ${counts.vehicle_positions ?? 0} GPS fix, ${counts.speed_events ?? 0} speed event, ${counts.trip_violations ?? 0} violation, ${counts.sos_events ?? 0} SOS.`,
        ),
      });
      await onRefresh();
    } catch (err) {
      setPurgeResult({
        tone: 'red',
        text: errorText(err, t('Failed to purge TEST-01 data.', 'Hindi nabura ang TEST-01 data.')),
      });
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('🧪 QA & Defense Lab', '🧪 QA at Defense Lab')}
        subtitle={t(
          'Objective 6 evaluation suite & indoor classroom defense simulator using isolated unit TEST-01.',
          'Objective 6 na testing suite at indoor classroom defense simulator gamit ang TEST-01.',
        )}
        actions={
          <Button variant="danger" disabled={purging} onClick={() => void handlePurgeTestData()}>
            <Trash2 className="h-4 w-4" />
            <span>{purging ? t('Purging…', 'Binubura…') : t('Purge All [TEST-01] Data', 'Burahin Lahat ng [TEST-01]')}</span>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 px-4 py-3 dark:border-violet-500/30 dark:bg-violet-500/10">
        <div className="flex flex-wrap items-center gap-2 text-xs text-violet-900 dark:text-violet-200">
          <FlaskConical className="h-4 w-4 shrink-0" />
          <Badge tone="violet">[SUPERVISOR TEST LAB]</Badge>
          <span>
            {t(
              'All simulated shifts use body TEST-01 · plate TEST-LAB and can be wiped cleanly in one click.',
              'Lahat ng simulated shift ay may body TEST-01 · TEST-LAB at mabubura sa isang click.',
            )}
          </span>
        </div>
        <Segmented<LabView>
          label={t('QA lab section', 'Seksyon ng QA Lab')}
          value={view}
          onChange={setView}
          options={[
            { value: 'all', label: t('All Tools', 'Lahat') },
            { value: 'simulator', label: t('A. Simulator', 'A. Simulator') },
            { value: 'geo', label: t('B. GPS Accuracy', 'B. GPS Accuracy') },
            { value: 'load', label: t('C. System Load', 'C. System Load') },
          ]}
        />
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
