import { useCallback, useEffect, useState } from 'react';
import { Megaphone, Send, X } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import type { RouteRecord } from '../core/types';
import { ROUTE1_OUTBOUND_ID, type ServiceNoticeRow } from './supervisorConstants';
import { Badge, Button, errorText, inputClass } from './ui';

interface ServiceNoticeBarProps {
  routes: RouteRecord[];
}

export function ServiceNoticeBar({ routes }: ServiceNoticeBarProps) {
  const { t } = useI18n();
  const [noticeType, setNoticeType] = useState<'delay' | 'detour' | 'closure'>('delay');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [notices, setNotices] = useState<ServiceNoticeRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

  const loadActiveNotices = useCallback(async () => {
    const { data } = await supabase
      .from('service_notices')
      .select('id,route_id,notice_type,title,body,starts_at,expires_at,cancelled_at,created_at')
      .is('cancelled_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(5);
    if (Array.isArray(data)) {
      setNotices(data as ServiceNoticeRow[]);
    }
  }, []);

  useEffect(() => {
    void loadActiveNotices();
  }, [loadActiveNotices]);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      setFeedback({ tone: 'red', text: t('Enter both a title and notice message.', 'Ilagay ang pamagat at mensahe ng abiso.') });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const routeId = routes[0]?.id ?? ROUTE1_OUTBOUND_ID;
    try {
      const rpcRes = await supabase.rpc('supervisor_publish_service_notice', {
        p_route_id: routeId,
        p_notice_type: noticeType,
        p_title: cleanTitle,
        p_body: cleanBody,
        p_duration_minutes: durationMinutes,
      });
      if (rpcRes.error) {
        // Fallback direct insert when admin write policy is active.
        const now = new Date();
        const expires = new Date(now.getTime() + durationMinutes * 60_000);
        const insRes = await supabase.from('service_notices').insert({
          route_id: routeId,
          notice_type: noticeType,
          title: cleanTitle,
          body: cleanBody,
          starts_at: now.toISOString(),
          expires_at: expires.toISOString(),
        });
        if (insRes.error) throw insRes.error;
      }
      setTitle('');
      setBody('');
      setFeedback({ tone: 'green', text: t('Service notice broadcast to commuters.', 'Naipadala na ang abiso sa mga pasahero.') });
      await loadActiveNotices();
    } catch (err) {
      setFeedback({ tone: 'red', text: errorText(err, t('Failed to broadcast notice.', 'Hindi naipadala ang abiso.')) });
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (id: string) => {
    const res = await supabase.rpc('supervisor_cancel_service_notice', { p_id: id });
    if (res.error) {
      await supabase.from('service_notices').update({ cancelled_at: new Date().toISOString() }).eq('id', id);
    }
    await loadActiveNotices();
  };

  const typeTone = { delay: 'amber', detour: 'blue', closure: 'red' } as const;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <form onSubmit={handleBroadcast} className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#0066CC] dark:text-blue-400">
          <Megaphone className="h-4 w-4" />
          <span>{t('Broadcast Notice', 'Magpadala ng Abiso')}</span>
        </span>
        <select
          aria-label={t('Notice type', 'Uri ng abiso')}
          value={noticeType}
          onChange={e => setNoticeType(e.target.value as 'delay' | 'detour' | 'closure')}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="delay">{t('Delay', 'Antala')}</option>
          <option value="detour">{t('Detour', 'Detour')}</option>
          <option value="closure">{t('Closure', 'Sarado')}</option>
        </select>
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          maxLength={120}
          placeholder={t('Notice title (e.g. Heavy traffic on Buendia)', 'Pamagat ng abiso')}
          className={`${inputClass} min-w-[180px] flex-1 !py-1.5 !text-xs`}
        />
        <input
          value={body}
          onChange={e => setBody(e.target.value)}
          maxLength={500}
          placeholder={t('Details for commuters & drivers…', 'Detalye para sa mga pasahero…')}
          className={`${inputClass} min-w-[220px] flex-[1.5] !py-1.5 !text-xs`}
        />
        <select
          aria-label={t('Notice duration', 'Tagal ng abiso')}
          value={durationMinutes}
          onChange={e => setDurationMinutes(Number(e.target.value))}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value={30}>30m</option>
          <option value={60}>1h</option>
          <option value={120}>2h</option>
          <option value={240}>4h</option>
        </select>
        <Button type="submit" variant="primary" size="sm" disabled={busy}>
          <Send className="h-3.5 w-3.5" />
          <span>{busy ? t('Sending…', 'Nagpapadala…') : t('Broadcast', 'Ipadala')}</span>
        </Button>
      </form>

      {feedback && (
        <p className={`mt-2 text-xs font-medium ${feedback.tone === 'green' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
          {feedback.text}
        </p>
      )}

      {notices.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            {t('Active:', 'Aktibo:')}
          </span>
          {notices.map(n => (
            <span
              key={n.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Badge tone={typeTone[n.notice_type]}>{n.notice_type}</Badge>
              <span className="font-semibold">{n.title}</span>
              <button
                type="button"
                aria-label={t('Cancel notice', 'Kanselahin ang abiso')}
                onClick={() => void handleCancel(n.id)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-red-600 dark:hover:bg-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
