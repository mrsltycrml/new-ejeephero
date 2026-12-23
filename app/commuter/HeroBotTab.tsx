import { useEffect, useRef, useState } from 'react';
import { Bot, Send, Sparkles, Trash2, User } from 'lucide-react';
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

const QUICK_PROMPTS: { en: string; fil: string }[] = [
  { en: 'Where are live e-jeeps now?', fil: 'Nasaan ang mga live e-jeep?' },
  { en: 'Student fare Buendia to Maysilo?', fil: 'Student fare Buendia to Maysilo?' },
  { en: 'Makati weather right now?', fil: 'Panahon sa Makati ngayon?' },
  { en: 'Nearest official loading stop?', fil: 'Pinakamalapit na opisyal na sakayan?' },
  { en: 'How does Walk & Save work?', fil: 'Paano gumagana ang Walk & Save?' },
];

function makeWelcomeMessage(t: (en: string, fil: string) => string): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content: t(
      'Kumusta! I am HeroBot, your e-Sakay Route 1 transit assistant. Ask me about live driver locations & speeds, Sept 28, 2026 LTFRB fares, Makati weather, Walk & Save tips, or designated loading stops — no sign-in required.',
      'Kumusta! Ako si HeroBot, ang iyong gabay sa e-Sakay Route 1. Magtanong tungkol sa live lokasyon at bilis ng drayber, Set 28, 2026 LTFRB pamasahe, panahon sa Makati, Walk & Save, o mga opisyal na sakayan — hindi kailangang mag-sign in.',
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
    <div className="flex h-full flex-col bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
        {/* Compact Assistant Header + Quick Chips */}
        <div className="border-b border-slate-200/80 bg-white/90 px-3 py-3 backdrop-blur-md sm:px-5 dark:border-slate-800 dark:bg-slate-950/90">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-xs">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">HeroBot AI</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('English & Taglish · Live Route 1 & Weather · Guest ready', 'English at Taglish · Live Route 1 at Panahon · Guest ready')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  aria-label={t('Clear chat history', 'Burahin ang usapan')}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('Clear', 'Burahin')}</span>
                </button>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isOnline
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {isOnline ? t('Online', 'Online') : t('Offline Cache', 'Offline Cache')}
              </span>
            </div>
          </div>

          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            {QUICK_PROMPTS.map((chip) => {
              const label = t(chip.en, chip.fil);
              return (
                <button
                  key={chip.en}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(label)}
                  className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition active:scale-[0.97] hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"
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
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs ${
                    isUser
                      ? 'rounded-br-sm bg-blue-600 text-white'
                      : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.source === 'fallback' && (
                    <p className="mt-1.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                      {t('Answered from live local Route 1 transit cache', 'Sinagot mula sa lokal na Route 1 transit data')}
                    </p>
                  )}
                </div>
                {isUser && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                )}
              </div>
            );
          })}

          {sending && (
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="inline-flex items-center gap-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-200 bg-white px-3 py-2.5 sm:px-5 dark:border-slate-800 dark:bg-slate-950"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              enterKeyHint="send"
              maxLength={500}
              placeholder={t('Ask about fares, stops, or live ETAs…', 'Magtanong tungkol sa pamasahe, sakayan, o ETA…')}
              className="flex-1 rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label={t('Send message', 'Ipadala ang mensahe')}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-xs transition active:scale-[0.96] hover:bg-blue-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
