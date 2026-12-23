import { useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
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
      setStatusNote(
        t(
          'Status refreshed. Still awaiting supervisor approval.',
          'Na-refresh na. Naghihintay pa rin ng pag-apruba ng superbisor.',
        ),
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <DriverGateShell signedIn onSignOut={() => void onSignOut()}>
      <section className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-slate-900/95 p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 ring-1 ring-amber-400/40 text-amber-400">
            <Clock className="h-6 w-6" />
          </div>
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
              {t('Account Under Review', 'Sinusuri ang Account')}
            </p>
            <h2 className="text-lg font-bold text-slate-50 leading-snug">
              {t(
                'Pending e-Sakay Supervisor Approval',
                'Naghihintay ng Pag-apruba ng e-Sakay Superbisor',
              )}
            </h2>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          {t(
            'An e-Sakay Fleet Supervisor must approve your driver account in Units & Drivers before you can begin a live shift.',
            'Kailangan munang aprubahan ng e-Sakay Fleet Supervisor ang iyong account bago ka makapagsimula ng biyahe.',
          )}
        </p>

        <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-xs text-slate-300 space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">{t('Account', 'Account')}</span>
            <span className="font-semibold text-slate-100 truncate">
              {profile?.full_name || email || 'Driver'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">{t('Status', 'Status')}</span>
            <span className="font-bold text-amber-400 uppercase">{profile?.status || 'pending'}</span>
          </div>
        </div>

        {statusNote && (
          <p className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-amber-200">
            {statusNote}
          </p>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckAgain()}
            className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${checking ? 'animate-spin' : ''}`} />
            <span>{t('Check Status Again', 'Suriin Muli ang Status')}</span>
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              {t('← Commuter Map', '← Mapa')}
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t('Sign Out', 'Mag-sign Out')}</span>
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
      <section className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-slate-900/95 p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 ring-1 ring-rose-400/40 text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-50 leading-snug">
              {isSuspended
                ? t('Driver Account Suspended', 'Suspendido ang Driver Account')
                : t('Driver Access Required', 'Kailangan ng Driver Account')}
            </h2>
            <p className="mt-1 text-sm text-slate-300 leading-relaxed">
              {isSuspended
                ? t(
                    'This account is suspended. Contact your e-Sakay Fleet Supervisor for review.',
                    'Suspendido ang account na ito. Makipag-ugnayan sa iyong e-Sakay Fleet Supervisor.',
                  )
                : t(
                    'Switch to an approved e-Sakay driver or supervisor account to launch a shift.',
                    'Gumamit ng aprubadong e-Sakay driver o supervisor account para magsimula ng biyahe.',
                  )}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="w-full min-h-[48px] rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400"
          >
            {t('← Back to Commuter Map', '← Bumalik sa Mapa ng Pasahero')}
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" />
            <span>{t('Sign Out & Switch Account', 'Mag-sign Out at Magpalit ng Account')}</span>
          </button>
        </div>
      </section>
    </DriverGateShell>
  );
}
