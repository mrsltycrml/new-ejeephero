import { AlertOctagon, CheckCircle2, Clock, MessageSquareWarning, Send, Settings } from 'lucide-react';
import type { ActiveRideLink } from '../core/types';
import { useI18n } from '../core/i18n';

interface SosCountdownCardProps {
  countdownSeconds: number;
  secondsLeft: number;
  dispatched: boolean;
  cancelled?: boolean;
  supervisorStatus: 'idle' | 'sending' | 'sent' | 'error';
  smsUri: string;
  contactCount: number;
  activeRide: ActiveRideLink | null;
  onCancel: () => void;
  onSendNow?: () => void;
  onOpenSettings: () => void;
}

export function SosCountdownCard({
  countdownSeconds,
  secondsLeft,
  dispatched,
  cancelled = false,
  supervisorStatus,
  smsUri,
  contactCount,
  activeRide,
  onCancel,
  onSendNow,
  onOpenSettings,
}: SosCountdownCardProps) {
  const { t } = useI18n();
  const progress = ((countdownSeconds - secondsLeft) / countdownSeconds) * 100;
  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = ringCircumference * (1 - progress / 100);

  if (!dispatched && cancelled) {
    return (
      <div className="mt-4 space-y-3 rounded-2xl border border-[#0A2540]/12 bg-[#F4F7FC] p-4 text-center dark:border-[#1E3A5F] dark:bg-[#081529]">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF2FF] px-3 py-1 text-xs font-bold text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
          {t('Paused', 'Naka-pause')}
        </span>
        {onSendNow && (
          <button
            type="button"
            onClick={onSendNow}
            className="apple-press inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 text-base font-extrabold text-white shadow-md shadow-red-600/25 hover:bg-red-700"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {t('Send SOS', 'Ipadala SOS')}
          </button>
        )}
      </div>
    );
  }

  if (!dispatched) {
    return (
      <div className="mt-4 flex flex-col items-center rounded-2xl bg-red-50/90 px-4 py-5 text-center dark:bg-red-950/40">
        <div className="relative flex h-36 w-36 items-center justify-center">
          <svg className="h-36 w-36 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
            <circle
              cx="50"
              cy="50"
              r="44"
              fill="none"
              stroke="currentColor"
              strokeWidth="8"
              className="text-red-200 dark:text-red-900/70"
            />
            <circle
              cx="50"
              cy="50"
              r="44"
              fill="none"
              stroke="currentColor"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              className="text-red-600 transition-all duration-700 dark:text-red-500"
            />
          </svg>
          <span className="apple-display absolute text-5xl font-black tabular-nums text-red-700 dark:text-red-300">
            {secondsLeft}
          </span>
        </div>

        <p className="mt-3 text-sm font-bold text-red-950 dark:text-red-100 tabular-nums">
          {t(`Sending in ${secondsLeft}s`, `SOS sa ${secondsLeft}s`)}
        </p>
        {activeRide && (
          <span className="mt-1 inline-flex rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-bold tabular-nums text-red-900 dark:bg-red-950 dark:text-red-200">
            {activeRide.bodyNumber} · {activeRide.plateNumber}
          </span>
        )}

        <div className={`mt-4 grid w-full gap-2.5 ${onSendNow ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t(`Cancel SOS (${secondsLeft}s)`, `Kanselahin ang SOS (${secondsLeft}s)`)}
            className="apple-press inline-flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-[#0A2540] px-4 text-base font-extrabold text-white shadow-md hover:bg-[#103466] dark:bg-white dark:text-[#0A2540] dark:hover:bg-[#EBF2FF]"
          >
            {t('Cancel', 'Kansela')}
          </button>
          {onSendNow && (
            <button
              type="button"
              onClick={onSendNow}
              className="apple-press inline-flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-2xl bg-red-600 px-4 text-base font-extrabold text-white shadow-md shadow-red-600/30 hover:bg-red-700"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('Send SOS', 'Send SOS')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-red-300 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/50">
      <div className="flex justify-center">
        {supervisorStatus === 'sent' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('Sent', 'Naipadala')}
          </span>
        ) : supervisorStatus === 'sending' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF9C3] px-3 py-1.5 text-xs font-bold text-[#854D0E] dark:bg-[#1C2A3F] dark:text-[#FACC15]">
            <Clock className="h-4 w-4 shrink-0 animate-pulse" aria-hidden="true" />
            {t('Sending…', 'Ipinapadala…')}
          </span>
        ) : supervisorStatus === 'error' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-200/80 px-3 py-1.5 text-xs font-bold text-red-950 dark:bg-red-900/70 dark:text-red-100">
            <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('Offline — Call/SMS', 'Offline — Tawag/SMS')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF2FF] px-3 py-1.5 text-xs font-bold text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
            {t('SMS Ready', 'Handa SMS')}
          </span>
        )}
      </div>

      <a
        href={smsUri}
        className="apple-press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 text-base font-extrabold text-white shadow-lg shadow-red-600/30 hover:bg-red-700"
      >
        <MessageSquareWarning className="h-5 w-5" aria-hidden="true" />
        {t('Send SMS', 'Ipadala SMS')}
      </a>

      {contactCount === 0 && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="apple-press flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-red-800 hover:bg-red-100/70 dark:text-red-300 dark:hover:bg-red-950"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          {t('Add Contacts', 'Magdagdag Kontak')}
        </button>
      )}
    </div>
  );
}
