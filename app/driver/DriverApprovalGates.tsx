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
      <section className="w-full max-w-md space-y-4 rounded-2xl border border-[#FACC15]/70 bg-white/95 p-5 shadow-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-[#FACC15]/45 dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FEF9C3] text-[#854D0E] ring-1 ring-[#FACC15]/60 dark:bg-[#FACC15]/20 dark:text-[#FACC15] dark:ring-[#FACC15]/40">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="apple-display text-lg font-black leading-tight tracking-tight text-[#0A2540] dark:text-slate-50">
              {t('Pending Approval', 'Naghihintay')}
            </h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-blue-200/75">
              {t('Supervisor review', 'Sinusuri ng superbisor')}
            </p>
          </div>
        </div>

        <div className="space-y-1.5 rounded-xl border border-[#0A2540]/12 bg-[#F4F7FC] px-3.5 py-2.5 text-xs dark:border-[#1E3A5F] dark:bg-[#081529]">
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500 dark:text-blue-200/75">{t('Account', 'Account')}</span>
            <span className="truncate font-bold text-[#0A2540] dark:text-slate-100">
              {profile?.full_name || email || 'Driver'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500 dark:text-blue-200/75">{t('Status', 'Status')}</span>
            <span className="font-extrabold uppercase text-[#854D0E] dark:text-[#FACC15]">
              {profile?.status || 'pending'}
            </span>
          </div>
        </div>

        {statusNote && (
          <p className="rounded-xl border border-[#FACC15]/60 bg-[#FEF9C3] px-3 py-2 text-xs font-bold text-[#854D0E] dark:border-[#FACC15]/40 dark:bg-[#081529] dark:text-[#FACC15]">
            {statusNote}
          </p>
        )}

        <div className="space-y-2">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckAgain()}
            className="apple-press inline-flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#FACC15] px-4 text-sm font-black text-[#0A2540] shadow-sm transition-transform duration-100 hover:bg-[#EAB308] active:scale-[0.97] disabled:opacity-60 dark:hover:bg-[#FDE047]"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t('Check Status', 'Suriin')}</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="apple-press inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-[#F4F7FC] px-3 text-xs font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('Map', 'Mapa')}</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="apple-press inline-flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-[#F4F7FC] px-3 text-xs font-bold text-red-700 transition-transform duration-100 hover:bg-red-50 active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-red-300 dark:hover:bg-red-950/40"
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
      <section className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/45 bg-white/95 p-5 shadow-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-red-500/40 dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-500/15 text-red-600 ring-1 ring-red-500/35 dark:text-red-400">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="apple-display text-lg font-black leading-tight tracking-tight text-[#0A2540] dark:text-slate-50">
              {isSuspended ? t('Suspended', 'Suspendido') : t('Driver Only', 'Drayber Lang')}
            </h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-blue-200/75">
              {isSuspended
                ? t('Contact supervisor', 'Kontakin ang superbisor')
                : t('Approved driver required', 'Kailangan ng driver account')}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="apple-press inline-flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#0A2540] px-4 text-sm font-black text-white shadow-sm shadow-[#0A2540]/20 transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('Map', 'Mapa')}</span>
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="apple-press inline-flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#0A2540]/15 bg-[#F4F7FC] px-4 text-sm font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('Sign Out', 'Labas')}</span>
          </button>
        </div>
      </section>
    </DriverGateShell>
  );
}
