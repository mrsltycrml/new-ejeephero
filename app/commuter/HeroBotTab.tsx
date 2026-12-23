import { useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, User } from 'lucide-react';
import type { FareMatrixRecord, GeoPoint, GpsFix, LiveVehicle, StopRecord } from '../core/types';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory';
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import { buildLocalHeroBotReply } from './commuterHelpers';

const CHAT_STORAGE_KEY = 'ejeephero_herobot_chat_v1';
const MAX_STORED_MESSAGES = 30;

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: 'live' | 'fallback';
}

interface HeroBotTabProps {
  routeCoords: GeoPoint[];
  stops: StopRecord[];
  vehicles: LiveVehicle[];
  fareMatrix: FareMatrixRecord | null;
  gps: GpsFix | null;
  weather?: MakatiWeatherSnapshot | null;
}

const QUICK_PROMPTS: { labelEn: string; labelFil: string; queryEn: string; queryFil: string }[] = [
  {
    labelEn: 'Next Jeep',
    labelFil: 'Susunod',
    queryEn: 'Where are live e-jeeps now?',
    queryFil: 'Nasaan ang mga live e-jeep?',
  },
  {
    labelEn: 'Nearest Stop',
    labelFil: 'Sakayan',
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
    labelEn: 'Weather',
    labelFil: 'Panahon',
    queryEn: 'Makati weather right now?',
    queryFil: 'Panahon sa Makati ngayon?',
  },
  {
    labelEn: 'Hotlines',
    labelFil: 'Hotlines',
    queryEn: 'Emergency SOS hotlines in Makati?',
    queryFil: 'Mga emergency hotline sa Makati?',
  },
];

function makeWelcomeMessage(t: (en: string, fil: string) => string): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content: t(
      'Hi! Ask about live jeeps, stops, fares, weather, or hotlines.',
      'Kumusta! Magtanong tungkol sa live jeep, sakayan, pamasahe, panahon, o hotline.',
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
          return parsed.slice(-MAX_STORED_MESSAGES) as ChatMessage[];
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
}: HeroBotTabProps) {
  const { lang, t } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>(() => readStoredMessages(t));
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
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
      window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)));
    } catch {
      // Ignore quota issues
    }
  }, [messages]);

  function handleClearChat() {
    const fresh = [makeWelcomeMessage(t)];
    setMessages(fresh);
    try {
      window.sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // Ignore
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

    // Answer live weather or GPS nearest-stop queries locally so quick chips always show real data.
    const lower = trimmed.toLowerCase();
    const isWeatherQuery = /\b(weather|panahon|rain|ulan|temp|temperature|forecast|hot|init)\b/.test(lower);
    const isNearestStopQuery = /\b(nearest|pinakamalapit|closest)\b/.test(lower) && /\b(stop|sakayan|loading|bay|hintuan)\b/.test(lower);
    if ((isWeatherQuery && weather) || (isNearestStopQuery && gps) || !navigator.onLine) {
      const localText = buildLocalHeroBotReply({
        question: trimmed,
        lang,
        stops,
        vehicles,
        fareMatrix,
        routeCoords,
        gps,
        weather,
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: localText, source: 'fallback' },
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
          weather: weather
            ? {
                tempC: weather.tempC,
                conditionLabel: weather.conditionLabel,
                advisory: lang === 'fil' ? weather.commuterTipFil : weather.commuterTipEn,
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
        const data = (await res.json()) as { reply?: string };
        const replyText = typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : null;
        if (replyText) {
          setMessages((prev) => [
            ...prev,
            { id: `a-${Date.now()}`, role: 'assistant', content: replyText, source: 'live' },
          ]);
          return;
        }
      }

      throw new Error('Upstream unavailable');
    } catch {
      const fallbackText = buildLocalHeroBotReply({
        question: trimmed,
        lang,
        stops,
        vehicles,
        fareMatrix,
        routeCoords,
        gps,
        weather,
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: fallbackText, source: 'fallback' },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  return (
    <div className="flex h-full flex-col bg-[#F4F7FC] dark:bg-[#061121]">
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
        {/* Compact Assistant Header + Quick Chips */}
        <div className="border-b border-[#0A2540]/10 bg-white/92 px-3 py-2.5 backdrop-blur-xl sm:px-5 dark:border-[#1E3A5F] dark:bg-[#061121]/92">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/25 dark:bg-[#FACC15] dark:text-[#0A2540]">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-sm font-bold text-[#0A2540] dark:text-slate-50">HeroBot</h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isOnline
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  aria-hidden="true"
                />
                {isOnline ? t('Live', 'Live') : t('Offline', 'Offline')}
              </span>
            </div>
            {messages.length > 1 && (
              <button
                type="button"
                onClick={handleClearChat}
                aria-label={t('Clear chat', 'Burahin')}
                title={t('Clear', 'Burahin')}
                className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full border border-[#0A2540]/12 bg-white text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-200 dark:hover:bg-[#102647]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            {QUICK_PROMPTS.map((chip) => {
              const label = t(chip.labelEn, chip.labelFil);
              const query = t(chip.queryEn, chip.queryFil);
              return (
                <button
                  key={chip.labelEn}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(query)}
                  className="min-h-10 shrink-0 touch-manipulation rounded-full border border-[#0A2540]/15 bg-white px-3.5 text-xs font-bold whitespace-nowrap text-[#0A2540] transition active:scale-[0.97] hover:border-[#0A2540]/40 hover:bg-[#EBF2FF] disabled:opacity-50 dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:border-[#FACC15]/70 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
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
            return (
              <div key={msg.id} className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
                {!isUser && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs ${
                    isUser
                      ? 'rounded-br-sm bg-[#0A2540] text-white shadow-[#0A2540]/20 dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'rounded-bl-sm border border-[#0A2540]/10 bg-white text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.source === 'fallback' && (
                    <span className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-[#081529] dark:text-blue-200/75">
                      {t('Offline', 'Offline')}
                    </span>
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
          className="border-t border-[#0A2540]/10 bg-white/95 px-3 pt-2.5 pb-24 backdrop-blur-xl sm:px-5 dark:border-[#1E3A5F] dark:bg-[#061121]/95"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              enterKeyHint="send"
              maxLength={500}
              placeholder={t('Ask HeroBot…', 'Tanungin si HeroBot…')}
              className="min-h-11 flex-1 rounded-2xl border border-[#0A2540]/15 bg-[#F4F7FC] px-3.5 text-base text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:focus:border-[#FACC15]"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label={t('Send message', 'Ipadala')}
              className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/25 transition active:scale-[0.97] hover:bg-[#103466] disabled:opacity-50 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
