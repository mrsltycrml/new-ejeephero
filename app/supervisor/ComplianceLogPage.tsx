import { useMemo, useState } from 'react';
import { Download, CheckCircle2, Printer, XCircle, Search } from 'lucide-react';
import { useAuth } from '../core/auth';
import { supabase } from '../core/supabase';
import { downloadCsv, OPERATOR_SPEED_CAP_KPH } from '../core/transitMath';
import { useI18n } from '../core/i18n';
import type { SpeedEventRecord, TripViolationRecord, UserProfile } from '../core/types';
import { ComplianceSpeedTable } from './ComplianceSpeedTable';
import { Badge, Button, Card, EmptyState, errorText, formatTime, inputClass, Notice, PageHeader, Segmented, tdClass, thClass } from './ui';

interface ComplianceLogPageProps {
  tripViolations: TripViolationRecord[];
  speedEvents: SpeedEventRecord[];
  drivers: UserProfile[];
  onRefresh: () => Promise<void> | void;
}

type LogTab = 'trips' | 'speed';
type ViolationStatusFilter = 'all' | 'pending_review' | 'confirmed' | 'dismissed';

export function ComplianceLogPage({ tripViolations, speedEvents, drivers, onRefresh }: ComplianceLogPageProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [tab, setTab] = useState<LogTab>('trips');
  const [statusFilter, setStatusFilter] = useState<ViolationStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

  const driverNames = useMemo(() => {
    const map = new Map<string, string>();
    drivers.forEach(d => map.set(d.id, d.full_name || d.email || d.id.slice(0, 8)));
    return map;
  }, [drivers]);

  const filteredTrips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tripViolations.filter(v => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (!q) return true;
      const dName = (v.driver_id ? driverNames.get(v.driver_id) : '') ?? '';
      const stopsText = Array.isArray(v.missed_stops) ? v.missed_stops.join(' ') : '';
      return `${v.body_number ?? ''} ${v.plate_number ?? ''} ${dName} ${v.reason ?? ''} ${stopsText}`.toLowerCase().includes(q);
    });
  }, [tripViolations, statusFilter, query, driverNames]);

  const filteredSpeed = useMemo(() => {
    const q = query.trim().toLowerCase();
    return speedEvents.filter(e => {
      if (!q) return true;
      const dName = (e.driver_id ? driverNames.get(e.driver_id) : '') ?? '';
      return `${e.body_number ?? ''} ${e.plate_number ?? ''} ${dName} ${e.zone_label ?? ''}`.toLowerCase().includes(q);
    });
  }, [speedEvents, query, driverNames]);

  const isQaOrSelfViolation = (v: TripViolationRecord) =>
    Boolean(
      /^TEST-/i.test((v.body_number ?? '').trim()) ||
        (user?.id && v.driver_id === user.id),
    );

  const handleReview = async (violation: TripViolationRecord, status: 'confirmed' | 'dismissed') => {
    if (status === 'confirmed' && isQaOrSelfViolation(violation)) {
      setNotice({
        tone: 'red',
        text: t(
          'Blocked confirming TEST-01 / supervisor-owned trip-cut row to prevent accidental account suspension. Use Dismiss after demos.',
          'Pinigilan ang pagkumpirma ng TEST-01 / sariling account row upang hindi masuspinde ang supervisor. I-Dismiss na lang.',
        ),
      });
      return;
    }
    setBusyId(violation.id);
    setNotice(null);
    try {
      const { error } = await supabase.from('trip_violations').update({ status }).eq('id', violation.id);
      if (error) throw error;
      setNotice({
        tone: 'green',
        text: status === 'confirmed'
          ? t('Trip-cutting violation confirmed (-15 pts).', 'Kinumpirma ang trip-cutting (-15 pts).')
          : t('Trip-cutting flag dismissed.', 'Na-dismiss ang trip-cutting flag.'),
      });
      await onRefresh();
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Update failed.', 'Nabigo ang pag-update.')) });
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Event Type', 'Timestamp', 'Driver', 'Body Number', 'Plate Number',
      'Status', 'Speed (km/h)', 'Cap (km/h)', 'Deduction', 'Missed Stops / Zone', 'Reason',
    ];
    const tripRows = filteredTrips.map(v => [
      'trip_cutting',
      v.created_at ?? '',
      (v.driver_id && driverNames.get(v.driver_id)) || v.driver_id || '',
      v.body_number ?? '',
      v.plate_number ?? '',
      v.status ?? '',
      '',
      '',
      v.status === 'confirmed' ? -15 : 0,
      Array.isArray(v.missed_stops) ? v.missed_stops.join(' | ') : '',
      v.reason ?? '',
    ]);
    const speedRows = filteredSpeed.map(e => [
      'overspeed',
      e.created_at ?? '',
      (e.driver_id && driverNames.get(e.driver_id)) || e.driver_id || '',
      e.body_number ?? '',
      e.plate_number ?? '',
      e.policy_type ?? 'operator_cap',
      Number(e.speed_kph ?? 0).toFixed(1),
      Number(e.limit_kph ?? OPERATOR_SPEED_CAP_KPH).toFixed(1),
      -(Number(e.score_deduction ?? 5)),
      e.zone_label ?? 'eSAKAY company speed cap',
      `Exceeded ${e.limit_kph ?? OPERATOR_SPEED_CAP_KPH} km/h cap`,
    ]);
    downloadCsv('ejeephero-compliance-violations.csv', headers, [...tripRows, ...speedRows]);
  };

  const statusTone = (status?: string | null) =>
    status === 'confirmed' ? 'red' : status === 'pending_review' ? 'amber' : 'neutral';

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Trip-Cutting & Speed Log', 'Log ng Trip-Cutting at Bilis')}
        subtitle={t(
          `Audit incomplete Route 1 trips and overspeed events exceeding the ${OPERATOR_SPEED_CAP_KPH} km/h operator speed cap.`,
          `Suriin ang putol na biyahe sa Route 1 at sobrang bilis lagpas sa ${OPERATOR_SPEED_CAP_KPH} km/h.`,
        )}
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              <span>{t('Print / Save PDF', 'I-print / PDF')}</span>
            </Button>
            <Button variant="primary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              <span>{t('Export Violations CSV', 'I-export ang CSV')}</span>
            </Button>
          </div>
        }
      />

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<LogTab>
            label={t('Compliance log section', 'Seksyon ng compliance')}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'trips', label: `${t('Trip-Cutting', 'Putol na Biyahe')} (${tripViolations.length})` },
              { value: 'speed', label: `${t('Overspeed Events', 'Sobra sa Bilis')} (${speedEvents.length})` },
            ]}
          />
          {tab === 'trips' && (
            <Segmented<ViolationStatusFilter>
              label={t('Filter violation status', 'Salain ayon sa estado')}
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: t('All', 'Lahat') },
                { value: 'pending_review', label: t('Pending Review', 'For Review') },
                { value: 'confirmed', label: t('Confirmed', 'Kumpirmado') },
                { value: 'dismissed', label: t('Dismissed', 'Dismissed') },
              ]}
            />
          )}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('Search unit, driver, stop…', 'Hanapin yunit, drayber…')}
            className={`${inputClass} !pl-9 !py-1.5`}
          />
        </div>
      </div>

      {tab === 'trips' ? (
        <Card className="overflow-hidden [&>div]:p-0">
          {filteredTrips.length === 0 ? (
            <EmptyState>{t('No trip-cutting flags match this filter.', 'Walang trip-cutting flag sa filter na ito.')}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50">
                  <tr>
                    <th className={thClass}>{t('Time / Unit', 'Oras / Yunit')}</th>
                    <th className={thClass}>{t('Driver', 'Drayber')}</th>
                    <th className={thClass}>{t('Missed Stops & Reason', 'Hindi Nadaanan at Dahilan')}</th>
                    <th className={thClass}>{t('Status', 'Estado')}</th>
                    <th className={thClass}>{t('Review Action', 'Aksyon')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTrips.map(v => (
                    <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className={tdClass}>
                        <p className="font-bold text-slate-900 dark:text-slate-50">{v.body_number || '—'}</p>
                        <p className="font-mono text-xs text-slate-500">{v.plate_number || '—'}</p>
                        <p className="mt-0.5 text-xs text-slate-400 tabular-nums">{formatTime(v.created_at)}</p>
                      </td>
                      <td className={tdClass}>
                        <span className="font-medium">{(v.driver_id && driverNames.get(v.driver_id)) || t('Driver', 'Drayber')}</span>
                      </td>
                      <td className={tdClass}>
                        <div className="flex flex-wrap gap-1">
                          {Array.isArray(v.missed_stops) && v.missed_stops.length > 0 ? (
                            v.missed_stops.map((stop, idx) => (
                              <Badge key={`${v.id}-${idx}`} tone="amber">{stop}</Badge>
                            ))
                          ) : (
                            <Badge tone="neutral">{t('Stops unspecified', 'Walang listahan')}</Badge>
                          )}
                        </div>
                        {v.reason && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{v.reason}</p>}
                      </td>
                      <td className={tdClass}><Badge tone={statusTone(v.status)}>{v.status}</Badge></td>
                      <td className={tdClass}>
                        <div className="flex flex-wrap gap-1.5">
                          {v.status !== 'confirmed' && (
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={busyId === v.id || isQaOrSelfViolation(v)}
                              title={
                                isQaOrSelfViolation(v)
                                  ? t('QA / supervisor-owned row — use Dismiss instead', 'QA / sariling account row — i-Dismiss')
                                  : undefined
                              }
                              onClick={() => void handleReview(v, 'confirmed')}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{t('Confirm Violation', 'Kumpirmahin')}</span>
                            </Button>
                          )}
                          {v.status !== 'dismissed' && (
                            <Button variant="secondary" size="sm" disabled={busyId === v.id} onClick={() => void handleReview(v, 'dismissed')}>
                              <XCircle className="h-3.5 w-3.5" />
                              <span>{t('Dismiss', 'I-dismiss')}</span>
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <ComplianceSpeedTable events={filteredSpeed} driverNames={driverNames} />
      )}
    </div>
  );
}
