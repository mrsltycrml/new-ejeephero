import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldAlert, Check, Send, CheckCircle2, Copy, ExternalLink, MapPin, RefreshCw } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import type { IncidentRecord } from '../core/types';
import { Badge, Button, Card, EmptyState, errorText, formatAge, formatTime, Notice, PageHeader, Segmented } from './ui';

interface SosIncidentsPageProps {
  incidents: IncidentRecord[];
  onIncidentsSynced: (rows: IncidentRecord[]) => void;
  onLocateOnMap?: (incident: IncidentRecord) => void;
}

type IncidentFilter = 'active' | 'all' | 'passenger_sos' | 'accident' | 'breakdown' | 'resolved';

const NEXT_STATUS: Record<string, { next: 'acknowledged' | 'dispatched' | 'resolved'; en: string; fil: string } | undefined> = {
  open: { next: 'acknowledged', en: 'Ack', fil: 'Ack' },
  acknowledged: { next: 'dispatched', en: 'Dispatch', fil: 'Dispatch' },
  dispatched: { next: 'resolved', en: 'Resolve', fil: 'Lutasin' },
};

export function SosIncidentsPage({ incidents, onIncidentsSynced, onLocateOnMap }: SosIncidentsPageProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<IncidentFilter>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchInbox = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_fleet_incidents');
      if (rpcErr) throw rpcErr;
      onIncidentsSynced(Array.isArray(data) ? (data as IncidentRecord[]) : []);
      setError(null);
    } catch (err) {
      setError(errorText(err, t('Sync failed.', 'Hindi makuha ang insidente.')));
    } finally {
      setRefreshing(false);
    }
  }, [onIncidentsSynced, t]);

  useEffect(() => {
    void fetchInbox();
  }, [fetchInbox]);

  const filtered = useMemo(() => {
    return incidents.filter(inc => {
      if (filter === 'active') return inc.status !== 'resolved';
      if (filter === 'resolved') return inc.status === 'resolved';
      if (filter === 'all') return true;
      return inc.incident_type === filter;
    });
  }, [incidents, filter]);

  const handleAdvance = async (incident: IncidentRecord) => {
    const step = NEXT_STATUS[incident.status];
    if (!step) return;
    setBusyId(incident.id);
    setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('advance_fleet_incident', {
        p_id: incident.id,
        p_next_status: step.next,
      });
      if (rpcErr) throw rpcErr;
      await fetchInbox();
    } catch (err) {
      setError(errorText(err, t('Update failed.', 'Hindi na-update.')));
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyCoords = async (inc: IncidentRecord) => {
    const text = `${inc.latitude.toFixed(6)}, ${inc.longitude.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(inc.id);
      window.setTimeout(() => setCopiedId(prev => (prev === inc.id ? null : prev)), 1800);
    } catch {
      // Clipboard API may be blocked in insecure contexts.
    }
  };

  const severityMeta = (type: string) => {
    if (type === 'passenger_sos') {
      return { tone: 'red' as const, label: 'SOS' };
    }
    if (type === 'accident') {
      return { tone: 'red' as const, label: t('Accident', 'Aksidente') };
    }
    return { tone: 'amber' as const, label: t('Breakdown', 'Breakdown') };
  };

  const statusTone = (status: string) => {
    if (status === 'open') return 'red' as const;
    if (status === 'acknowledged') return 'yellow' as const;
    if (status === 'dispatched') return 'blue' as const;
    return 'green' as const;
  };

  const statusLabel = (status: string) => {
    if (status === 'open') return t('Open', 'Bukas');
    if (status === 'acknowledged') return 'Ack';
    if (status === 'dispatched') return t('Dispatched', 'Dispatched');
    return t('Resolved', 'Nalutas');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('SOS Inbox', 'SOS Inbox')}
        actions={
          <Button variant="secondary" size="sm" disabled={refreshing} onClick={() => void fetchInbox()} className="min-h-11 touch-manipulation active:scale-[0.97] sm:min-h-10">
            <RefreshCw className={`h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'I-refresh')}</span>
          </Button>
        }
      />

      {error && <Notice tone="red">{error}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar max-w-full overflow-x-auto">
          <Segmented<IncidentFilter>
            label={t('Filter incidents', 'Salain ang insidente')}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: t('Active', 'Aktibo') },
              { value: 'passenger_sos', label: 'SOS' },
              { value: 'accident', label: t('Accident', 'Aksidente') },
              { value: 'breakdown', label: t('Breakdown', 'Breakdown') },
              { value: 'resolved', label: t('Resolved', 'Nalutas') },
              { value: 'all', label: t('All', 'Lahat') },
            ]}
          />
        </div>
        <span className="text-xs font-semibold text-slate-500 tabular-nums dark:text-blue-200/75">
          {filtered.length}
        </span>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState>{t('No incidents', 'Walang insidente')}</EmptyState>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map(inc => {
            const sev = severityMeta(inc.incident_type);
            const next = NEXT_STATUS[inc.status];
            const busy = busyId === inc.id;
            const mapsUrl = `https://www.google.com/maps?q=${inc.latitude},${inc.longitude}`;
            return (
              <Card
                key={inc.id}
                className={inc.status === 'open' ? 'border-red-300 dark:border-red-500/45' : undefined}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldAlert className={`h-4 w-4 shrink-0 ${inc.incident_type === 'breakdown' ? 'text-amber-500' : 'text-red-600'}`} />
                      <Badge tone={sev.tone}>{sev.label}</Badge>
                      <Badge tone={statusTone(inc.status)}>{statusLabel(inc.status)}</Badge>
                      <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-blue-200/70">
                        {formatAge(inc.captured_at || inc.created_at)} · {formatTime(inc.captured_at || inc.created_at)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="font-bold text-[#0A2540] dark:text-slate-50">
                        {inc.vehicle_body_number || t('Commuter SOS', 'Pasahero SOS')}
                        {inc.vehicle_plate && (
                          <span className="ml-1.5 font-mono text-xs font-normal text-slate-500 dark:text-blue-200/70">
                            {inc.vehicle_plate}
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-blue-100/80">
                        {inc.latitude.toFixed(5)}, {inc.longitude.toFixed(5)}
                        {inc.gps_accuracy_meters != null && ` (±${Math.round(inc.gps_accuracy_meters)}m)`}
                      </span>
                    </div>

                    {inc.notes && (
                      <p className="rounded-xl bg-[#F4F7FC] px-3 py-2 text-xs text-[#0A2540] dark:bg-[#081529] dark:text-blue-100">
                        {inc.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                      {onLocateOnMap && (
                        <button
                          type="button"
                          onClick={() => onLocateOnMap(inc)}
                          className="apple-press inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl bg-[#EBF2FF] px-3 font-semibold text-[#0A2540] transition-transform duration-100 hover:bg-[#DCE8FF] active:scale-[0.97] dark:bg-[#FACC15]/15 dark:text-[#FACC15] dark:hover:bg-[#FACC15]/25"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          <span>{t('Locate', 'Hanapin')}</span>
                        </button>
                      )}
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="apple-press inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-white px-3 font-semibold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>{t('Maps', 'Maps')}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyCoords(inc)}
                        className="apple-press inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl px-2.5 font-semibold text-slate-500 transition-transform duration-100 hover:bg-[#EBF2FF] hover:text-[#0A2540] active:scale-[0.97] dark:text-blue-200/75 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{copiedId === inc.id ? t('Copied', 'Nakopya') : t('Copy', 'Kopya')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {next ? (
                      <Button
                        variant={next.next === 'resolved' ? 'success' : 'primary'}
                        disabled={busy}
                        onClick={() => void handleAdvance(inc)}
                        className="min-h-11 touch-manipulation active:scale-[0.97]"
                      >
                        {next.next === 'acknowledged' && <Check className="h-4 w-4" />}
                        {next.next === 'dispatched' && <Send className="h-4 w-4" />}
                        {next.next === 'resolved' && <CheckCircle2 className="h-4 w-4" />}
                        <span>{busy ? t('Saving…', 'Saving…') : t(next.en, next.fil)}</span>
                      </Button>
                    ) : (
                      <Badge tone="green">{t('Resolved', 'Nalutas')}</Badge>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
