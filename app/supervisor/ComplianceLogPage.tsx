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
        text: t('Blocked: TEST-* / self row. Use Dismiss.', 'Bawal i-confirm: TEST-* / sariling row. I-Dismiss.'),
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
          ? t('Confirmed (-15 pts).', 'Kumpirmado (-15 pts).')
          : t('Dismissed.', 'Na-dismiss.'),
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
        title={t('Speed & Cuts', 'Bilis & Putol')}
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.print()} className="min-h-11 touch-manipulation active:scale-[0.97] sm:min-h-10">
              <Printer className="h-3.5 w-3.5" />
              <span>{t('Print', 'I-print')}</span>
            </Button>
            <Button variant="primary" size="sm" onClick={handleExportCsv} className="min-h-11 touch-manipulation !bg-violet-600 hover:!bg-violet-700 focus-visible:!outline-violet-600 active:scale-[0.97] sm:min-h-10">
              <Download className="h-3.5 w-3.5" />
              <span>{t('Export CSV', 'Export CSV')}</span>
            </Button>
          </div>
        }
      />

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="no-scrollbar flex max-w-full items-center gap-2 overflow-x-auto pb-0.5">
          <Segmented<LogTab>
            label={t('Compliance log section', 'Seksyon ng compliance')}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'trips', label: `${t('Trip Cuts', 'Putol')} (${tripViolations.length})` },
              { value: 'speed', label: `${t('Overspeed', 'Mabilis')} (${speedEvents.length})` },
            ]}
          />
          {tab === 'trips' && (
            <Segmented<ViolationStatusFilter>
              label={t('Filter violation status', 'Salain ayon sa estado')}
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: t('All', 'Lahat') },
                { value: 'pending_review', label: t('Pending', 'Review') },
                { value: 'confirmed', label: t('Confirmed', 'Kumpirmado') },
                { value: 'dismissed', label: t('Dismissed', 'Dismissed') },
              ]}
            />
          )}
        </div>
        <div className="relative w-full sm:w-60">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('Search unit, driver…', 'Hanapin yunit, drayber…')}
            className={`${inputClass} min-h-10 !py-1.5 !pl-9 !text-xs focus:!border-violet-600 focus:!ring-violet-600/20`}
          />
        </div>
      </div>

      {tab === 'trips' ? (
        <Card className="overflow-hidden border-violet-200/60 dark:border-violet-500/15 dark:bg-[#110E1E] [&>div]:p-0">
          {filteredTrips.length === 0 ? (
            <EmptyState>{t('No trip cuts', 'Walang putol na biyahe')}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="border-b border-violet-200/60 bg-[#F7F5FC]/80 dark:border-violet-500/15 dark:bg-[#0B0914]/60">
                  <tr>
                    <th className={thClass}>{t('Unit', 'Yunit')}</th>
                    <th className={thClass}>{t('Driver', 'Drayber')}</th>
                    <th className={thClass}>{t('Missed / Reason', 'Hindi Nadaanan')}</th>
                    <th className={thClass}>{t('Status', 'Estado')}</th>
                    <th className={thClass}>{t('Action', 'Aksyon')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-100/70 dark:divide-violet-500/10">
                  {filteredTrips.map(v => (
                    <tr key={v.id} className="hover:bg-violet-50/40 dark:hover:bg-violet-500/5">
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
                            <Badge tone="neutral">{t('Unspecified', 'Walang listahan')}</Badge>
                          )}
                        </div>
                        {v.reason && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{v.reason}</p>}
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
                                  ? t('QA/self row — Dismiss only', 'QA/self row — i-Dismiss')
                                  : undefined
                              }
                              onClick={() => void handleReview(v, 'confirmed')}
                              className="min-h-10 touch-manipulation active:scale-[0.97]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{t('Confirm', 'Kumpirmahin')}</span>
                            </Button>
                          )}
                          {v.status !== 'dismissed' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busyId === v.id}
                              onClick={() => void handleReview(v, 'dismissed')}
                              className="min-h-10 touch-manipulation active:scale-[0.97]"
                            >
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
