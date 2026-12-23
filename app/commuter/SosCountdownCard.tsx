import { AlertOctagon, CheckCircle2, Clock, MessageSquareWarning, Settings } from 'lucide-react';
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
      <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {t('Auto-SOS countdown paused', 'Nakapahinga ang auto-SOS countdown')}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {t(
            'Use the incident buttons or hotlines below, or send a panic SOS immediately.',
            'Gamitin ang ulat o hotline sa ibaba, o magpadala agad ng panic SOS.',
          )}
        </p>
        {onSendNow && (
          <button
            type="button"
            onClick={onSendNow}
            className="w-full rounded-2xl bg-red-600 py-3 text-sm font-extrabold text-white shadow-md transition active:scale-[0.98] hover:bg-red-700"
          >
            {t('Send Emergency SOS Now', 'Ipadala ang Emergency SOS Ngayon')}
          </button>
        )}
      </div>
    );
  }

  if (!dispatched) {
    return (
      <div className="mt-4 flex flex-col items-center rounded-2xl bg-red-50/90 px-4 py-5 text-center dark:bg-red-950/40">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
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
          <span className="absolute text-4xl font-black tabular-nums text-red-700 dark:text-red-300">
            {secondsLeft}
          </span>
        </div>

        <p className="mt-3 text-sm font-semibold text-red-950 dark:text-red-100">
          {t(
            `Sending SOS to Supervisor Ops & opening SMS in ${secondsLeft}s…`,
            `Ipinapadala ang SOS sa Supervisor at SMS sa loob ng ${secondsLeft}s…`,
          )}
        </p>
        <p className="mt-1 text-xs text-red-800/80 dark:text-red-300/80">
          {activeRide
            ? `${t('Ride:', 'Sakay:')} ${activeRide.bodyNumber} · ${activeRide.plateNumber}`
            : t('Press Escape or tap Cancel below to stop.', 'Pindutin ang Cancel sa ibaba kung aksidente.')}
        </p>

        <button
          type="button"
          onClick={onCancel}
          className="mt-4 w-full rounded-2xl bg-slate-900 py-3.5 text-base font-bold text-white shadow-md transition active:scale-[0.98] hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
        >
          {t(`Cancel (${secondsLeft}s)`, `Kanselahin (${secondsLeft}s)`)}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-red-300 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/50">
      <div className="flex items-start gap-2 text-sm font-bold text-red-900 dark:text-red-100">
        {supervisorStatus === 'sent' ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        ) : supervisorStatus === 'sending' ? (
          <Clock className="mt-0.5 h-5 w-5 shrink-0 animate-pulse text-amber-600 dark:text-amber-400" aria-hidden="true" />
        ) : (
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
        )}
        <span>
          {supervisorStatus === 'sent'
            ? t('Alert sent to Supervisor PC Inbox!', 'Naipadala ang alerto sa Supervisor PC!')
            : supervisorStatus === 'sending'
              ? t('Alerting Supervisor Ops…', 'Inaalerto ang Supervisor…')
              : supervisorStatus === 'error'
                ? t(
                    'Could not reach Supervisor Ops online — send cellular SMS or call a hotline immediately.',
                    'Hindi naabot ang Supervisor Ops — magpadala ng SMS o tumawag agad sa hotline.',
                  )
                : t('Ready to send cellular SMS alert', 'Handa nang ipadala ang cellular SMS')}
        </span>
      </div>

      <a
        href={smsUri}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3.5 text-base font-extrabold text-white shadow-lg shadow-red-600/30 transition active:scale-[0.98] hover:bg-red-700"
      >
        <MessageSquareWarning className="h-5 w-5" aria-hidden="true" />
        {t('Send Emergency SMS Now', 'Ipadala ang Emergency SMS Ngayon')}
      </a>

      {contactCount === 0 && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-red-800 underline dark:text-red-300"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          {t('Add Trusted Contacts in Settings', 'Magdagdag ng SOS Kontak sa Settings')}
        </button>
      )}
    </div>
  );
}
