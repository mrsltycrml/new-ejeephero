import type { ReactNode } from 'react';
import { ArrowLeft, LogIn, ShieldCheck } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import { DriverTopChrome } from './DriverTopChrome';

export function DriverGateShell({
  signedIn,
  onSignOut,
  children,
}: {
  signedIn?: boolean;
  onSignOut?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-slate-950 text-slate-50 flex flex-col">
      <DriverTopChrome signedIn={signedIn} onSignOut={onSignOut} />
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">{children}</main>
    </div>
  );
}

export function DriverLoadingScreen() {
  const { t } = useI18n();
  return (
    <DriverGateShell>
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center space-y-3">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-sky-400" />
        <p className="text-sm font-semibold text-slate-200">
          {t('Loading Driver Cockpit…', 'Nilo-load ang Driver Cockpit…')}
        </p>
      </div>
    </DriverGateShell>
  );
}

export function DriverSignedOutGate() {
  const { t } = useI18n();
  return (
    <DriverGateShell>
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/95 p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 ring-1 ring-sky-400/40 text-sky-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-50 leading-snug">
              {t('e-Sakay Driver Cockpit', 'e-Sakay Cockpit ng Drayber')}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {t(
                'Glare-free dark dashboard mode for Route 1 live GPS telemetry, 20 km/h speed cap alerts, stop checklists, and fleet dispatch.',
                'Madilim na dashboard mode para sa Route 1 live GPS, 20 km/h babala sa bilis, checklist ng hintuan, at ulat sa fleet ops.',
              )}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-300 space-y-1">
          <p className="font-semibold text-slate-200">
            {t('Dashboard-Mounted GPS Ready', 'Handa sa Dashboard Mount')}
          </p>
          <p className="leading-relaxed text-slate-400">
            {t(
              'Screen Wake Lock keeps GPS active during your shift for Makati commuters and supervisors.',
              'Pananatilihing gising ng Screen Wake Lock ang GPS habang nasa biyahe para sa mga pasahero at superbisor.',
            )}
          </p>
        </div>

        <div className="space-y-3 pt-1">
          <button
            type="button"
            onClick={() => navigateTo('/login')}
            className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400 active:scale-[0.99] transition"
          >
            <LogIn className="h-5 w-5 shrink-0" />
            <span className="leading-tight text-center">
              {t('Sign In / Register as Driver', 'Mag-sign In / Magparehistro bilang Drayber')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800 active:scale-[0.99] transition"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span className="leading-tight">
              {t('Back to Commuter Map', 'Bumalik sa Mapa ng Pasahero')}
            </span>
          </button>
        </div>
      </section>
    </DriverGateShell>
  );
}
