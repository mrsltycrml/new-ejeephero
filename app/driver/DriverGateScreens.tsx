import type { ReactNode } from 'react';
import { ArrowLeft, Gauge, LogIn, MapPin, Navigation, ShieldCheck } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { OPERATOR_SPEED_CAP_KPH } from '../core/transitMath';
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
    <div className="flex min-h-dvh flex-col bg-[#F7F5FC] text-slate-950 dark:bg-[#0B0914] dark:text-slate-50">
      <DriverTopChrome signedIn={signedIn} onSignOut={onSignOut} />
      <main className="flex flex-1 items-center justify-center p-4">{children}</main>
    </div>
  );
}

export function DriverLoadingScreen() {
  const { t } = useI18n();
  return (
    <DriverGateShell>
      <div className="w-full max-w-xs space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800/90 dark:bg-[#111018]">
        <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600 dark:border-slate-700 dark:border-t-violet-400" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
          {t('Loading…', 'Nilo-load…')}
        </p>
      </div>
    </DriverGateShell>
  );
}

export function DriverSignedOutGate() {
  const { t } = useI18n();
  return (
    <DriverGateShell>
      <section className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800/90 dark:bg-[#111018]">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-600 ring-1 ring-violet-500/35 dark:bg-violet-500/20 dark:text-violet-400">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-black leading-tight text-slate-900 dark:text-slate-50">
              {t('Driver Cockpit', 'Cockpit ng Drayber')}
            </h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('Route 1 Live Telemetry', 'Route 1 Live GPS')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-center dark:border-slate-800 dark:bg-[#0B0914]/85">
            <Navigation className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {t('Live GPS', 'Live GPS')}
            </span>
          </div>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-center dark:border-slate-800 dark:bg-[#0B0914]/85">
            <Gauge className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span className="text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
              {OPERATOR_SPEED_CAP_KPH} km/h
            </span>
          </div>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-center dark:border-slate-800 dark:bg-[#0B0914]/85">
            <MapPin className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {t('Stops', 'Hintuan')}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => navigateTo('/login')}
            className="inline-flex min-h-[56px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-violet-600 px-4 text-base font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-violet-500 active:scale-[0.97]"
          >
            <LogIn className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t('Sign In', 'Mag-sign In')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="inline-flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 text-xs font-bold text-slate-800 transition hover:bg-violet-50 hover:text-violet-700 active:scale-[0.97] dark:border-slate-700 dark:bg-[#131020] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('Commuter Map', 'Mapa')}</span>
          </button>
        </div>
      </section>
    </DriverGateShell>
  );
}
