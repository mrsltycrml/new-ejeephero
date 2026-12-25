import { useEffect, useRef, useState } from 'react';
import { Bot, Calculator, Check, Copy, Map as MapIcon, Phone, Send, ShieldAlert, Trash2, User } from 'lucide-react';
import type { FareMatrixRecord, GeoPoint, GpsFix, LiveVehicle, RouteRecord, StopRecord } from '../core/types';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';
import { shortRouteLabel } from '../core/routeVisuals';
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import {
  buildLocalHeroBotReply,
  inferHeroBotActions,
  type HeroBotAction,
} from './commuterHelpers';

const CHAT_STORAGE_KEY = 'ejeephero_herobot_chat_v2';
const MAX_STORED_MESSAGES = 30;
const ALLOWED_ACTIONS = new Set<HeroBotAction>(['map', 'fare', 'sos', 'call_911']);

type ChatMode = 'deepseek' | 'transit_fallback';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: ChatMode;
  offline?: boolean;
  actions?: HeroBotAction[];
}

export interface HeroBotTabProps {
  routeCoords: GeoPoint[];
  stops: StopRecord[];
  vehicles: LiveVehicle[];
  fareMatrix: FareMatrixRecord | null;
  gps: GpsFix | null;
  weather?: MakatiWeatherSnapshot | null;
  selectedRoute?: RouteRecord | null;
  onOpenMap?: (stop?: StopRecord) => void;
  onOpenFare?: () => void;
  onOpenSos?: () => void;
}

const QUICK_PROMPTS: { labelEn: string; labelFil: string; queryEn: string; queryFil: string }[] = [
  {
    labelEn: 'Next Jeep',
    labelFil: 'Susunod',
    queryEn: 'Where are live e-jeeps now?',
    queryFil: 'Nasaan ang mga live e-jeep?',
  },
  {
    labelEn: 'Nearest',
    labelFil: 'Malapit',
    queryEn: 'Nearest official loading stop?',
    queryFil: 'Pinakamalapit na opisyal na sakayan?',
  },
  {
    labelEn: 'Fares',
    labelFil: 'Pamasahe',
    queryEn: 'Student fare Buendia to Maysilo?',
    queryFil: 'Student fare Buendia to Maysilo?',
  },
  {
    labelEn: 'Walk & Save',
    labelFil: 'Tipid',
    queryEn: 'How does Walk & Save work?',
    queryFil: 'Paano gumagana ang Walk & Save?',
  },
  {
    labelEn: 'Weather',
    labelFil: 'Panahon',
    queryEn: 'Makati weather right now?',
    queryFil: 'Panahon sa Makati ngayon?',
  },
  {
    labelEn: 'SOS',
    labelFil: 'SOS',
    queryEn: 'Emergency SOS hotlines in Makati?',
    queryFil: 'Mga emergency hotline sa Makati?',
  },
];

function sanitizeActions(raw: unknown): HeroBotAction[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<HeroBotAction>();
  const out: HeroBotAction[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && ALLOWED_ACTIONS.has(item as HeroBotAction)) {
      const action = item as HeroBotAction;
      if (!seen.has(action)) {
        seen.add(action);
        out.push(action);
      }
    }
  }
  return out;
}

function makeWelcomeMessage(t: (en: string, fil: string) => string): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content: t(
      'Ask about live jeeps, stops, fares, weather, or SOS.',
      'Magtanong tungkol sa live jeep, sakayan, pamasahe, panahon, o SOS.',
    ),
  };
}

function readStoredMessages(t: (en: string, fil: string) => string): ChatMessage[] {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed
            .filter(
              (item): item is ChatMessage =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as ChatMessage).id === 'string' &&
                ((item as ChatMessage).role === 'user' || (item as ChatMessage).role === 'assistant') &&
                typeof (item as ChatMessage).content === 'string',
            )
            .slice(-MAX_STORED_MESSAGES)
            .map((item) => ({
              id: item.id,
              role: item.role,
              content: item.content,
              mode:
                item.mode === 'deepseek' || item.mode === 'transit_fallback'
                  ? item.mode
                  : undefined,
              offline: item.offline === true ? true : undefined,
              actions: sanitizeActions(item.actions),
            }));
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      // Ignore corrupt sessionStorage entries
    }
  }
  return [makeWelcomeMessage(t)];
}

export function HeroBotTab({
  routeCoords,
  stops,
  vehicles,
  fareMatrix,
  gps,
  weather,
  selectedRoute,
  onOpenMap,
  onOpenFare,
  onOpenSos,
}: HeroBotTabProps) {
  const { lang, t } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>(() => readStoredMessages(t));
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)),
      );
    } catch {
      // Ignore quota issues
    }
  }, [messages]);

  const lastMode: ChatMode | null = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant' && messages[i].mode) {
        return messages[i].mode ?? null;
      }
    }
    return null;
  })();

  const statusKind: 'offline' | 'live' | 'instant' = !isOnline
    ? 'offline'
    : lastMode === 'deepseek'
      ? 'live'
      : 'instant';

  function handleClearChat() {
    const fresh = [makeWelcomeMessage(t)];
    setMessages(fresh);
    try {
      window.sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  async function handleCopyReply(id: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1600);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function sendQuestion(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', content: trimmed };
    // Exclude the new user turn because the Edge Function appends `message` itself.
    const priorHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    const inferredActions = inferHeroBotActions(trimmed);

    // Answer live weather, GPS nearest-stop, or offline queries locally for instant real data.
    const lower = trimmed.toLowerCase();
    const isWeatherQuery = /\b(weather|panahon|rain|ulan|temp|temperature|forecast|hot|init)\b/.test(lower);
    const isNearestStopQuery =
      /\b(nearest|pinakamalapit|closest)\b/.test(lower) &&
      /\b(stop|sakayan|loading|bay|hintuan)\b/.test(lower);
    const currentlyOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    if ((isWeatherQuery && weather) || (isNearestStopQuery && gps) || currentlyOffline) {
      const localText = buildLocalHeroBotReply({
        question: trimmed,
        lang,
        stops,
        vehicles,
        fareMatrix,
        routeCoords,
        gps,
        weather,
        route: selectedRoute,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: localText,
          mode: 'transit_fallback',
          offline: currentlyOffline ? true : undefined,
          actions: inferredActions,
        },
      ]);
      setSending(false);
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token || SUPABASE_ANON_KEY;

      const res = await fetch(`${SUPABASE_URL}/functions/v1/herobot-chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: trimmed,
          history: priorHistory,
          lang,
          routeId: selectedRoute?.id ?? null,
          weather: weather
            ? {
                tempC: weather.tempC,
                conditionLabel: weather.conditionLabel,
              }
            : null,
          gps: gps
            ? {
                latitude: gps.latitude,
                longitude: gps.longitude,
              }
            : null,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          reply?: unknown;
          mode?: unknown;
          actions?: unknown;
        };
        const replyText =
          typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : null;
        if (replyText) {
          const responseMode: ChatMode =
            data.mode === 'deepseek' ? 'deepseek' : 'transit_fallback';
          const responseActions = sanitizeActions(data.actions);
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              content: replyText,
              mode: responseMode,
              actions: responseActions.length > 0 ? responseActions : inferredActions,
            },
          ]);
          return;
        }
      }

      throw new Error('Upstream unavailable');
    } catch {
      const fallbackOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      const fallbackText = buildLocalHeroBotReply({
        question: trimmed,
        lang,
        stops,
        vehicles,
        fareMatrix,
        routeCoords,
        gps,
        weather,
        route: selectedRoute,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: fallbackText,
          mode: 'transit_fallback',
          offline: fallbackOffline ? true : undefined,
          actions: inferredActions,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function renderActionChip(action: HeroBotAction) {
    const chipBase =
      'apple-press inline-flex min-h-8 shrink-0 touch-manipulation items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition-transform duration-100 active:scale-[0.97]';

    if (action === 'map') {
      if (!onOpenMap) return null;
      return (
        <button
          key={action}
          type="button"
          onClick={() => onOpenMap()}
          className={`${chipBase} border-[#0A2540]/15 bg-white text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]`}
        >
          <MapIcon className="h-3 w-3" aria-hidden="true" />
          <span>{t('View Map', 'Mapa')}</span>
        </button>
      );
    }

    if (action === 'fare') {
      if (!onOpenFare) return null;
      return (
        <button
          key={action}
          type="button"
          onClick={() => onOpenFare()}
          className={`${chipBase} border-[#0A2540]/15 bg-white text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]`}
        >
          <Calculator className="h-3 w-3" aria-hidden="true" />
          <span>{t('Open Fare', 'Pamasahe')}</span>
        </button>
      );
    }

    if (action === 'sos') {
      if (!onOpenSos) return null;
      return (
        <button
          key={action}
          type="button"
          onClick={() => onOpenSos()}
          className={`${chipBase} border-[#DC2626]/30 bg-red-50 text-[#DC2626] hover:bg-red-100 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300`}
        >
          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
          <span>{t('Open SOS', 'Buksan SOS')}</span>
        </button>
      );
    }

    return (
      <a
        key={action}
        href="tel:911"
        className={`${chipBase} border-[#DC2626]/35 bg-[#DC2626] text-white hover:bg-red-700`}
      >
        <Phone className="h-3 w-3" aria-hidden="true" />
        <span>{t('Call 911', 'Tawag 911')}</span>
      </a>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#F4F7FC] dark:bg-[#061121]">
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
        {/* Compact Assistant Header + Quick Chips */}
        <div className="apple-glass border-b border-[#0A2540]/10 bg-white/90 px-3 py-2.5 backdrop-blur-xl sm:px-5 dark:border-[#1E3A5F] dark:bg-[#061121]/90">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/20 dark:bg-[#FACC15] dark:text-[#0A2540]">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="apple-display shrink-0 text-sm font-extrabold tracking-tight text-[#0A2540] dark:text-slate-50">
                HeroBot
              </h2>
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  statusKind === 'live'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : statusKind === 'offline'
                      ? 'bg-[#FEF9C3] text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]'
                      : 'bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    statusKind === 'live'
                      ? 'bg-emerald-500'
                      : statusKind === 'offline'
                        ? 'bg-[#854D0E] dark:bg-[#FACC15]'
                        : 'bg-[#0A2540] dark:bg-[#FACC15]'
                  }`}
                  aria-hidden="true"
                />
                {statusKind === 'live'
                  ? t('Live', 'Live')
                  : statusKind === 'offline'
                    ? t('Offline', 'Offline')
                    : t('Instant', 'Instant')}
              </span>
              {selectedRoute?.name && (
                <span className="min-w-0 truncate rounded-full border border-[#0A2540]/12 bg-[#F4F7FC] px-2 py-0.5 text-[11px] font-bold text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-200">
                  {shortRouteLabel(selectedRoute.name)}
                </span>
              )}
            </div>
            {messages.length > 1 && (
              <button
                type="button"
                onClick={handleClearChat}
                aria-label={t('Clear chat', 'Burahin')}
                title={t('Clear', 'Burahin')}
                className="apple-press inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full border border-[#0A2540]/12 bg-white text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-200 dark:hover:bg-[#102647]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            {QUICK_PROMPTS.map((chip) => {
              const label = t(chip.labelEn, chip.labelFil);
              const routeFareQuery =
                chip.labelEn === 'Fares' && stops.length >= 2
                  ? `Fare ${stops[0].name.split('/')[0].trim()} to ${stops[stops.length - 1].name.split('/')[0].trim()}?`
                  : null;
              const query = routeFareQuery ?? t(chip.queryEn, chip.queryFil);
              return (
                <button
                  key={chip.labelEn}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(query)}
                  className="apple-press min-h-10 shrink-0 touch-manipulation rounded-full border border-[#0A2540]/15 bg-white px-3.5 text-xs font-bold whitespace-nowrap text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:border-[#0A2540]/40 hover:bg-[#EBF2FF] disabled:opacity-50 dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:border-[#FACC15]/70 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const showFooter = !isUser && msg.id !== 'welcome';
            const actions = showFooter
              ? (msg.actions && msg.actions.length > 0
                  ? msg.actions
                  : inferHeroBotActions(msg.content))
              : [];
            const renderedActions = actions
              .map(renderActionChip)
              .filter((el): el is NonNullable<typeof el> => el !== null);
            const badgeLabel =
              msg.mode === 'deepseek'
                ? t('Live', 'Live')
                : msg.mode === 'transit_fallback'
                  ? msg.offline
                    ? t('Offline', 'Offline')
                    : t('Instant', 'Instant')
                  : null;

            return (
              <div key={msg.id} className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
                {!isUser && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                )}
                <div className={`flex max-w-[84%] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs ${
                      isUser
                        ? 'rounded-br-sm bg-[#0A2540] text-white shadow-[#0A2540]/20 dark:bg-[#FACC15] dark:text-[#0A2540]'
                        : 'rounded-bl-sm border border-[#0A2540]/10 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                    {!isUser && (badgeLabel || showFooter) && (
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <div>
                          {badgeLabel && (
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                msg.mode === 'deepseek'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                  : msg.offline
                                    ? 'bg-[#FEF9C3] text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]'
                                    : 'bg-[#EBF2FF] text-[#0A2540] dark:bg-[#081529] dark:text-slate-200'
                              }`}
                            >
                              {badgeLabel}
                            </span>
                          )}
                        </div>
                        {showFooter && (
                          <button
                            type="button"
                            onClick={() => void handleCopyReply(msg.id, msg.content)}
                            aria-label={copiedId === msg.id ? t('Copied', 'Nakopya') : t('Copy reply', 'Kopyahin')}
                            className="apple-press inline-flex h-7 items-center gap-1 rounded-full px-2 text-[10px] font-bold text-slate-500 transition-transform duration-100 active:scale-[0.95] hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-slate-300 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                <span className="text-emerald-700 dark:text-emerald-300">{t('Copied', 'Nakopya')}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>{t('Copy', 'Kopya')}</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {renderedActions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {renderedActions}
                    </div>
                  )}
                </div>
                {isUser && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FEF9C3] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                )}
              </div>
            );
          })}

          {sending && (
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="inline-flex items-center gap-1 rounded-2xl border border-[#0A2540]/10 bg-white px-3.5 py-2.5 dark:border-[#1E3A5F] dark:bg-[#0C1D36]">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#0A2540] [animation-delay:-0.2s] dark:bg-[#FACC15]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#0A2540] [animation-delay:-0.1s] dark:bg-[#FACC15]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#0A2540] dark:bg-[#FACC15]" />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="apple-glass-thick border-t border-[#0A2540]/10 bg-white/95 px-3 pt-2.5 pb-24 backdrop-blur-xl sm:px-5 dark:border-[#1E3A5F] dark:bg-[#061121]/95"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              enterKeyHint="send"
              maxLength={500}
              placeholder={t('Ask HeroBot…', 'Tanungin si HeroBot…')}
              className="min-h-11 flex-1 rounded-2xl border border-[#0A2540]/15 bg-[#F4F7FC] px-3.5 text-base text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0A2540]/15 sm:text-sm dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:focus:border-[#FACC15] dark:focus:ring-[#FACC15]/20"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label={t('Send message', 'Ipadala')}
              className="apple-press inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/20 transition-transform duration-100 active:scale-[0.97] hover:bg-[#103466] disabled:opacity-50 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
