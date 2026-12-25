import { useCallback, useEffect, useState } from 'react';
import { Megaphone, Send, X } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import { shortRouteLabel } from '../core/routeVisuals';
import type { RouteRecord } from '../core/types';
import { ROUTE1_OUTBOUND_ID, type ServiceNoticeRow } from './supervisorConstants';
import { Badge, Button, errorText, inputClass } from './ui';

interface ServiceNoticeBarProps {
  routes: RouteRecord[];
}

export function ServiceNoticeBar({ routes }: ServiceNoticeBarProps) {
  const { t } = useI18n();
  const [noticeType, setNoticeType] = useState<'delay' | 'detour' | 'closure'>('delay');
  const [targetRouteId, setTargetRouteId] = useState<'all' | string>('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [notices, setNotices] = useState<ServiceNoticeRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

  useEffect(() => {
    if (targetRouteId !== 'all' && !routes.some((r) => r.id === targetRouteId)) {
      setTargetRouteId('all');
    }
  }, [routes, targetRouteId]);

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
      setFeedback({ tone: 'red', text: t('Title & message required.', 'Ilagay ang pamagat at mensahe.') });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const routeId =
      routes.length > 1
        ? targetRouteId === 'all' || !routes.some((r) => r.id === targetRouteId)
          ? null
          : targetRouteId
        : (routes[0]?.id ?? ROUTE1_OUTBOUND_ID);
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
      setFeedback({ tone: 'green', text: t('Notice sent.', 'Naipadala na.') });
      await loadActiveNotices();
    } catch (err) {
      setFeedback({ tone: 'red', text: errorText(err, t('Broadcast failed.', 'Hindi naipadala.')) });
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
  const noticeRouteLabel = (routeId: string | null) => {
    if (routeId === null) return t('All', 'Lahat');
    const match = routes.find((r) => r.id === routeId);
    return match ? shortRouteLabel(match.name) : t('Route', 'Ruta');
  };

  return (
    <div className="apple-glass min-w-0 rounded-2xl border border-[#0A2540]/12 bg-white/88 p-3 shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/88 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <form onSubmit={handleBroadcast} className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#0A2540] dark:text-[#FACC15]">
          <Megaphone className="h-4 w-4" />
          <span>{t('Notice', 'Abiso')}</span>
        </span>
        <select
          aria-label={t('Notice type', 'Uri ng abiso')}
          value={noticeType}
          onChange={e => setNoticeType(e.target.value as 'delay' | 'detour' | 'closure')}
          className="min-h-10 rounded-xl border border-[#0A2540]/15 bg-white px-2.5 text-xs font-semibold text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100"
        >
          <option value="delay">{t('Delay', 'Antala')}</option>
          <option value="detour">{t('Detour', 'Detour')}</option>
          <option value="closure">{t('Closure', 'Sarado')}</option>
        </select>
        {routes.length > 1 && (
          <select
            aria-label={t('Target route', 'Ruta')}
            value={targetRouteId}
            onChange={e => setTargetRouteId(e.target.value)}
            className="min-h-10 max-w-[180px] rounded-xl border border-[#0A2540]/15 bg-white px-2.5 text-xs font-semibold text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100"
          >
            <option value="all">{t('All Routes', 'Lahat ng Ruta')}</option>
            {routes.map(r => (
              <option key={r.id} value={r.id}>
                {shortRouteLabel(r.name)}
              </option>
            ))}
          </select>
        )}
        <input
          aria-label={t('Notice title', 'Pamagat ng abiso')}
          value={title}
          onChange={e => setTitle(e.target.value)}
          maxLength={120}
          placeholder={t('Title…', 'Pamagat…')}
          className={`${inputClass} min-h-10 min-w-[140px] flex-1 !py-1.5 !text-xs`}
        />
        <input
          aria-label={t('Notice message', 'Mensahe ng abiso')}
          value={body}
          onChange={e => setBody(e.target.value)}
          maxLength={500}
          placeholder={t('Message…', 'Mensahe…')}
          className={`${inputClass} min-h-10 min-w-[180px] flex-[1.4] !py-1.5 !text-xs`}
        />
        <select
          aria-label={t('Notice duration', 'Tagal ng abiso')}
          value={durationMinutes}
          onChange={e => setDurationMinutes(Number(e.target.value))}
          className="min-h-10 rounded-xl border border-[#0A2540]/15 bg-white px-2.5 text-xs font-semibold tabular-nums text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100"
        >
          <option value={30}>30m</option>
          <option value={60}>1h</option>
          <option value={120}>2h</option>
          <option value={240}>4h</option>
        </select>
        <Button type="submit" variant="primary" size="sm" disabled={busy} aria-label={t('Broadcast service notice', 'Ipadala ang abiso')} className="min-h-11 touch-manipulation sm:min-h-10">
          <Send className="h-3.5 w-3.5" />
          <span>{busy ? t('Sending…', 'Sending…') : t('Send', 'Ipadala')}</span>
        </Button>
      </form>

      {feedback && (
        <p className={`mt-2 text-xs font-semibold ${feedback.tone === 'green' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
          {feedback.text}
        </p>
      )}

      {notices.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#0A2540]/10 pt-2.5 dark:border-[#1E3A5F]">
          {notices.map(n => (
            <span
              key={n.id}
              className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] py-1 pr-1 pl-2.5 text-xs text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100"
            >
              <Badge tone={typeTone[n.notice_type]}>{n.notice_type}</Badge>
              <span className="max-w-[110px] shrink-0 truncate rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-[#0A2540]/75 dark:bg-[#0C1D36] dark:text-blue-200/80">
                {noticeRouteLabel(n.route_id)}
              </span>
              <span className="min-w-0 max-w-[160px] truncate font-semibold sm:max-w-[200px]">{n.title}</span>
              <button
                type="button"
                aria-label={t('Cancel notice', 'Kanselahin ang abiso')}
                onClick={() => void handleCancel(n.id)}
                className="apple-press inline-flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-lg text-slate-400 transition-transform duration-100 hover:bg-[#EBF2FF] hover:text-red-600 active:scale-[0.95] dark:hover:bg-[#102647]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
