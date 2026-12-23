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
  open: { next: 'acknowledged', en: 'Acknowledge', fil: 'Kilalanin' },
  acknowledged: { next: 'dispatched', en: 'Dispatch', fil: 'Magpadala' },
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
      setError(errorText(err, t('Unable to load fleet incidents.', 'Hindi makuha ang mga insidente.')));
    } finally {
      setRefreshing(false);
    }
  }, [onIncidentsSynced, t]);

  useEffect(() => {
    void fetchInbox();
    const timer = window.setInterval(() => void fetchInbox(), 8000);
    const channel = supabase
      .channel('supervisor-sos-events-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_events' }, () => {
        void fetchInbox();
      })
      .subscribe();
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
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
      setError(errorText(err, t('Could not advance incident status.', 'Hindi na-update ang estado ng insidente.')));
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
      return { tone: 'red' as const, label: t('CRITICAL · PASSENGER SOS', 'KRITIKAL · SOS NG PASAHERO') };
    }
    if (type === 'accident') {
      return { tone: 'red' as const, label: t('HIGH · VEHICULAR ACCIDENT', 'MATAAS · AKSIDENTE') };
    }
    return { tone: 'amber' as const, label: t('MEDIUM · BREAKDOWN', 'KATAMTAMAN · SIRA NG SASAKYAN') };
  };

  const statusTone = (status: string) => {
    if (status === 'open') return 'red' as const;
    if (status === 'acknowledged') return 'amber' as const;
    if (status === 'dispatched') return 'blue' as const;
    return 'green' as const;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('SOS & Fleet Incidents', 'SOS at Insidente ng Flota')}
        subtitle={t(
          'Real-time emergency inbox for commuter SOS alerts, vehicular accidents, and mechanical breakdowns.',
          'Real-time na inbox para sa SOS ng pasahero, aksidente, at mechanical breakdown.',
        )}
        actions={
          <Button variant="secondary" size="sm" disabled={refreshing} onClick={() => void fetchInbox()}>
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{t('Sync Inbox', 'I-sync')}</span>
          </Button>
        }
      />

      {error && <Notice tone="red">{error}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<IncidentFilter>
          label={t('Filter incidents', 'Salain ang insidente')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: t('Open / Active', 'Aktibo') },
            { value: 'passenger_sos', label: t('Passenger SOS', 'SOS') },
            { value: 'accident', label: t('Accident', 'Aksidente') },
            { value: 'breakdown', label: t('Breakdown', 'Breakdown') },
            { value: 'resolved', label: t('Resolved', 'Nalutas') },
            { value: 'all', label: t('All', 'Lahat') },
          ]}
        />
        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
          {filtered.length} {t('incident(s)', 'insidente')}
        </span>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState>
            {t('No matching SOS or fleet incidents in this view.', 'Walang SOS o insidente sa kategoryang ito.')}
          </EmptyState>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filtered.map(inc => {
            const sev = severityMeta(inc.incident_type);
            const next = NEXT_STATUS[inc.status];
            const busy = busyId === inc.id;
            const mapsUrl = `https://www.google.com/maps?q=${inc.latitude},${inc.longitude}`;
            return (
              <Card
                key={inc.id}
                className={inc.status === 'open' ? 'border-red-300 dark:border-red-500/40' : undefined}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldAlert className={`h-4 w-4 shrink-0 ${inc.incident_type === 'breakdown' ? 'text-amber-500' : 'text-red-600'}`} />
                      <Badge tone={sev.tone}>{sev.label}</Badge>
                      <Badge tone={statusTone(inc.status)}>{inc.status.toUpperCase()}</Badge>
                      <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatAge(inc.captured_at || inc.created_at)} · {formatTime(inc.captured_at || inc.created_at)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                      <span>
                        <span className="text-slate-500 dark:text-slate-400">{t('Unit', 'Yunit')}:</span>{' '}
                        <strong className="text-slate-900 dark:text-slate-50">
                          {inc.vehicle_body_number || t('Unlinked Commuter', 'Walang Yunit')}
                        </strong>
                        {inc.vehicle_plate && (
                          <span className="ml-1.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                            ({inc.vehicle_plate})
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                        {inc.latitude.toFixed(6)}, {inc.longitude.toFixed(6)}
                        {inc.gps_accuracy_meters != null && ` (±${Math.round(inc.gps_accuracy_meters)}m)`}
                      </span>
                    </div>

                    {inc.notes && (
                      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                        {inc.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      {onLocateOnMap && (
                        <button
                          type="button"
                          onClick={() => onLocateOnMap(inc)}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 font-semibold text-[#0066CC] hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          <span>{t('Locate on Map', 'Hanapin sa Mapa')}</span>
                        </button>
                      )}
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#0066CC] hover:underline dark:text-blue-400"
                      >
                        <span>{t('Open in Google Maps', 'Buksan sa Google Maps')}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyCoords(inc)}
                        className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{copiedId === inc.id ? t('Copied!', 'Nakopya!') : t('Copy Coords', 'Kopyahin Coords')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {next ? (
                      <Button
                        variant={next.next === 'resolved' ? 'success' : 'primary'}
                        disabled={busy}
                        onClick={() => void handleAdvance(inc)}
                      >
                        {next.next === 'acknowledged' && <Check className="h-4 w-4" />}
                        {next.next === 'dispatched' && <Send className="h-4 w-4" />}
                        {next.next === 'resolved' && <CheckCircle2 className="h-4 w-4" />}
                        <span>{busy ? t('Updating…', 'Ina-update…') : t(next.en, next.fil)}</span>
                      </Button>
                    ) : (
                      <Badge tone="green">{t('Resolved', 'Nalutas na')}</Badge>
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
