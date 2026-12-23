import { useEffect, useMemo, useState } from 'react';
import { Award, Download, Printer } from 'lucide-react';
import { supabase } from '../core/supabase';
import { computeDriverScorecards, downloadCsv } from '../core/transitMath';
import { useI18n } from '../core/i18n';
import type { DriverScorecard, SpeedEventRecord, TripViolationRecord, UserProfile } from '../core/types';
import type { PeriodFilter } from './supervisorConstants';
import { Badge, Button, Card, EmptyState, PageHeader, Segmented, tdClass, thClass } from './ui';

interface SafetyScorecardsPageProps {
  drivers: UserProfile[];
  speedEvents: SpeedEventRecord[];
  tripViolations: TripViolationRecord[];
}

export function SafetyScorecardsPage({ drivers, speedEvents, tripViolations }: SafetyScorecardsPageProps) {
  const { t } = useI18n();
  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const [serverCards, setServerCards] = useState<DriverScorecard[] | null>(null);

  useEffect(() => {
    let active = true;
    void supabase
      .rpc('get_driver_safety_report_cards', { p_period: period })
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !Array.isArray(data)) {
          setServerCards(null);
          return;
        }
        const mapped: DriverScorecard[] = data.map((raw) => {
          const row = raw as Record<string, unknown>;
          return {
            driverId: String(row.driver_id ?? ''),
            driverName: String(row.driver_name ?? 'Unnamed Driver'),
            email: typeof row.email === 'string' ? row.email : null,
            status: String(row.driver_status ?? 'approved') as DriverScorecard['status'],
            score: Number(row.score ?? 100),
            speedEventCount: Number(row.speed_event_count ?? 0),
            speedDeductions: Number(row.speed_deductions ?? 0),
            confirmedTripCuts: Number(row.confirmed_trip_cuts ?? 0),
            pendingTripCuts: Number(row.pending_trip_cuts ?? 0),
            tripCutDeductions: Number(row.trip_cut_deductions ?? 0),
            totalDeductions: Number(row.total_deductions ?? 0),
          };
        });
        // Guard against legacy 0-arg RPC response shape missing p_period columns.
        if (mapped.length > 0 && !('speed_event_count' in (data[0] as Record<string, unknown>))) {
          setServerCards(null);
          return;
        }
        setServerCards(mapped);
      });
    return () => {
      active = false;
    };
  }, [period, drivers.length, speedEvents.length, tripViolations.length]);

  const fallbackCards = useMemo(
    () => computeDriverScorecards(drivers, speedEvents, tripViolations, period),
    [drivers, speedEvents, tripViolations, period],
  );
  const scorecards = serverCards ?? fallbackCards;

  const summary = useMemo(() => {
    const activeDrivers = scorecards.filter(d => d.status !== 'pending');
    const count = activeDrivers.length;
    if (count === 0) return { avg: 0, exemplary: 0, needsCoaching: 0, totalDeductions: 0 };
    const totalScore = activeDrivers.reduce((s, d) => s + d.score, 0);
    const exemplary = activeDrivers.filter(d => d.score >= 90).length;
    const needsCoaching = activeDrivers.filter(d => d.score < 75).length;
    const totalDeductions = activeDrivers.reduce((s, d) => s + d.totalDeductions, 0);
    return { avg: Math.round(totalScore / count), exemplary, needsCoaching, totalDeductions };
  }, [scorecards]);

  const handleExportCsv = () => {
    const headers = [
      'Rank',
      'Driver Name',
      'Email',
      'Account Status',
      'Period',
      'Base Score',
      'Overspeed Events',
      'Overspeed Deductions',
      'Confirmed Trip-Cuts',
      'Pending Trip-Cuts',
      'Trip-Cut Deductions',
      'Total Deductions',
      'Final Safety Score',
    ];
    const rows = scorecards.map((sc, idx) => [
      idx + 1,
      sc.driverName,
      sc.email ?? '',
      sc.status,
      period,
      100,
      sc.speedEventCount,
      -sc.speedDeductions,
      sc.confirmedTripCuts,
      sc.pendingTripCuts,
      -sc.tripCutDeductions,
      -sc.totalDeductions,
      sc.score,
    ]);
    downloadCsv(`ejeephero-safety-scorecards-${period}.csv`, headers, rows);
  };

  const scoreColor = (score: number) => {
    if (score >= 90) return { badge: 'green' as const, bar: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400' };
    if (score >= 75) return { badge: 'amber' as const, bar: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' };
    return { badge: 'red' as const, bar: 'bg-red-600', text: 'text-red-600 dark:text-red-400' };
  };

  const statusTone = (status: string) => {
    if (status === 'approved') return 'green' as const;
    if (status === 'pending') return 'amber' as const;
    return 'red' as const;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Driver Safety Scorecards', 'Marka sa Kaligtasan ng Drayber')}
        subtitle={t(
          'Objective 4 fleet compliance scoring: Base 100 minus overspeed deductions and confirmed trip-cutting (-15 pts each).',
          'Base 100 puntos bawas ang sobrang bilis at kumpirmadong putol na biyahe (-15 pts bawat isa).',
        )}
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              <span>{t('Print / Save PDF', 'I-print / PDF')}</span>
            </Button>
            <Button variant="primary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              <span>{t('Export Scorecards CSV', 'I-export ang Scorecards CSV')}</span>
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<PeriodFilter>
          label={t('Reporting period', 'Panahon ng ulat')}
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'today', label: t('Today', 'Ngayong Araw') },
            { value: '7d', label: t('Last 7 Days', 'Huling 7 Araw') },
            { value: '30d', label: t('Last 30 Days', 'Huling 30 Araw') },
            { value: 'all', label: t('All', 'Lahat') },
          ]}
        />
        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
          {scorecards.length} {t('drivers evaluated', 'drayber ang nasuri')}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="[&>div]:p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t('Fleet Average Score', 'Karaniwang Marka')}
          </p>
          <p className={`mt-1 text-2xl font-bold tabular-nums ${scoreColor(summary.avg).text}`}>
            {summary.avg} <span className="text-xs font-normal text-slate-400">/ 100</span>
          </p>
        </Card>
        <Card className="[&>div]:p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t('Exemplary (90–100)', 'Mahusay (90–100)')}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.exemplary}
          </p>
        </Card>
        <Card className="[&>div]:p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t('Needs Review (< 75)', 'Kailangan Suriin (< 75)')}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {summary.needsCoaching}
          </p>
        </Card>
        <Card className="[&>div]:p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t('Total Deductions', 'Kabuuang Bawas')}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            -{summary.totalDeductions} <span className="text-xs font-normal text-slate-400">pts</span>
          </p>
        </Card>
      </div>

      <Card className="overflow-hidden [&>div]:p-0">
        {scorecards.length === 0 ? (
          <EmptyState>{t('No driver accounts found to score.', 'Walang nahanap na drayber.')}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50">
                <tr>
                  <th className={thClass}>#</th>
                  <th className={thClass}>{t('Driver', 'Drayber')}</th>
                  <th className={thClass}>{t('Status', 'Estado')}</th>
                  <th className={thClass}>{t('Safety Score (0–100)', 'Marka (0–100)')}</th>
                  <th className={thClass}>{t('Point-Deduction Breakdown', 'Detalye ng Bawas')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {scorecards.map((sc, idx) => {
                  const col = scoreColor(sc.score);
                  return (
                    <tr key={sc.driverId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className={`${tdClass} font-bold tabular-nums text-slate-400`}>{idx + 1}</td>
                      <td className={tdClass}>
                        <div className="flex items-center gap-2">
                          <Award className={`h-4 w-4 shrink-0 ${col.text}`} />
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-50">{sc.driverName}</p>
                            {sc.email && <p className="text-xs text-slate-500">{sc.email}</p>}
                          </div>
                        </div>
                      </td>
                      <td className={tdClass}>
                        <Badge tone={statusTone(sc.status)}>{sc.status}</Badge>
                      </td>
                      <td className={tdClass}>
                        <div className="flex items-center gap-3">
                          <Badge tone={col.badge} className="min-w-[56px] justify-center tabular-nums">
                            {sc.score} / 100
                          </Badge>
                          <div className="hidden h-2 w-28 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 sm:block">
                            <div className={`h-full rounded-full ${col.bar}`} style={{ width: `${sc.score}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className={tdClass}>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <Badge tone="neutral">Base 100</Badge>
                          <Badge tone={sc.speedEventCount > 0 ? 'amber' : 'neutral'}>
                            {t('Speed', 'Bilis')}: {sc.speedEventCount} (-{sc.speedDeductions} pts)
                          </Badge>
                          <Badge tone={sc.confirmedTripCuts > 0 ? 'red' : 'neutral'}>
                            {t('Trip-Cuts', 'Putol')}: {sc.confirmedTripCuts} (-{sc.tripCutDeductions} pts)
                          </Badge>
                          {sc.pendingTripCuts > 0 && (
                            <Badge tone="blue">{sc.pendingTripCuts} {t('pending review', 'for review')}</Badge>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
