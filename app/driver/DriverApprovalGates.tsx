import { useState } from 'react';
import { ArrowLeft, Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import type { UserProfile } from '../core/types';
import { DriverGateShell } from './DriverGateScreens';

export function DriverPendingGate({
  profile,
  email,
  onRefresh,
  onSignOut,
}: {
  profile: UserProfile | null;
  email?: string | null;
  onRefresh: () => Promise<unknown>;
  onSignOut: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const handleCheckAgain = async () => {
    setChecking(true);
    setStatusNote('');
    try {
      await onRefresh();
      setStatusNote(t('Still pending approval.', 'Naghihintay pa rin.'));
    } finally {
      setChecking(false);
    }
  };

  return (
    <DriverGateShell signedIn onSignOut={() => void onSignOut()}>
      <section className="w-full max-w-md space-y-4 rounded-2xl border border-amber-500/40 bg-white p-5 shadow-xl dark:bg-slate-900/95">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 ring-1 ring-amber-500/35 dark:text-amber-400">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-black leading-tight text-slate-900 dark:text-slate-50">
              {t('Pending Approval', 'Naghihintay')}
            </h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('Awaiting supervisor review', 'Sinusuri ng superbisor')}
            </p>
          </div>
        </div>

        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/80">
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500 dark:text-slate-400">{t('Account', 'Account')}</span>
            <span className="truncate font-bold text-slate-900 dark:text-slate-100">
              {profile?.full_name || email || 'Driver'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500 dark:text-slate-400">{t('Status', 'Status')}</span>
            <span className="font-extrabold uppercase text-amber-700 dark:text-amber-400">
              {profile?.status || 'pending'}
            </span>
          </div>
        </div>

        {statusNote && (
          <p className="rounded-xl border border-amber-500/35 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 dark:bg-slate-950 dark:text-amber-200">
            {statusNote}
          </p>
        )}

        <div className="space-y-2">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckAgain()}
            className="inline-flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-black text-slate-950 transition hover:bg-amber-300 active:scale-[0.97] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t('Check Status', 'Suriin')}</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('Map', 'Mapa')}</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-50 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('Sign Out', 'Labas')}</span>
            </button>
          </div>
        </div>
      </section>
    </DriverGateShell>
  );
}

export function DriverRestrictedGate({
  profile,
  onSignOut,
}: {
  profile: UserProfile | null;
  onSignOut: () => Promise<void>;
}) {
  const { t } = useI18n();
  const isSuspended = profile?.status === 'suspended';

  return (
    <DriverGateShell signedIn onSignOut={() => void onSignOut()}>
      <section className="w-full max-w-md space-y-4 rounded-2xl border border-rose-500/40 bg-white p-5 shadow-xl dark:bg-slate-900/95">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 ring-1 ring-rose-500/35 dark:text-rose-400">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-black leading-tight text-slate-900 dark:text-slate-50">
              {isSuspended ? t('Suspended', 'Suspendido') : t('Driver Only', 'Drayber Lang')}
            </h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {isSuspended
                ? t('Contact your supervisor', 'Kontakin ang superbisor')
                : t('Approved driver account required', 'Kailangan ng driver account')}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="inline-flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-black text-white transition hover:bg-sky-500 active:scale-[0.97] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('Commuter Map', 'Mapa')}</span>
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('Sign Out', 'Labas')}</span>
          </button>
        </div>
      </section>
    </DriverGateShell>
  );
}
