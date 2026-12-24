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
    <div className="flex min-h-dvh flex-col bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-50">
      <DriverTopChrome signedIn={signedIn} onSignOut={onSignOut} />
      <main className="flex flex-1 items-center justify-center p-4">{children}</main>
    </div>
  );
}

export function DriverLoadingScreen() {
  const { t } = useI18n();
  return (
    <DriverGateShell>
      <div className="w-full max-w-xs space-y-3 rounded-2xl border border-[#0A2540]/12 bg-white/95 p-6 text-center shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-[#EBF2FF] border-t-[#0A2540] dark:border-[#1E3A5F] dark:border-t-[#FACC15]" />
        <p className="text-sm font-bold text-[#0A2540] dark:text-slate-200">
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
      <section className="w-full max-w-md space-y-5 rounded-2xl border border-[#0A2540]/12 bg-white/95 p-5 shadow-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="apple-display text-lg font-black leading-tight tracking-tight text-[#0A2540] dark:text-slate-50">
              {t('Driver Cockpit', 'Cockpit ng Drayber')}
            </h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-blue-200/75">
              {t('Route 1 Telemetry', 'Route 1 Live GPS')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col items-center gap-1 rounded-xl border border-[#0A2540]/10 bg-[#F4F7FC] px-2 py-2.5 text-center dark:border-[#1E3A5F] dark:bg-[#081529]">
            <Navigation className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span className="text-[11px] font-bold text-[#0A2540] dark:text-slate-200">
              {t('Live GPS', 'Live GPS')}
            </span>
          </div>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-[#0A2540]/10 bg-[#F4F7FC] px-2 py-2.5 text-center dark:border-[#1E3A5F] dark:bg-[#081529]">
            <Gauge className="h-4 w-4 text-[#854D0E] dark:text-[#FACC15]" aria-hidden="true" />
            <span className="text-[11px] font-bold tabular-nums text-[#0A2540] dark:text-slate-200">
              {OPERATOR_SPEED_CAP_KPH} km/h
            </span>
          </div>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-[#0A2540]/10 bg-[#F4F7FC] px-2 py-2.5 text-center dark:border-[#1E3A5F] dark:bg-[#081529]">
            <MapPin className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
            <span className="text-[11px] font-bold text-[#0A2540] dark:text-slate-200">
              {t('Stops', 'Hintuan')}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => navigateTo('/login')}
            className="apple-press inline-flex min-h-[56px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-[#0A2540] px-4 text-base font-black text-white shadow-lg shadow-[#0A2540]/25 transition-transform duration-100 hover:bg-[#103466] active:scale-[0.97] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
          >
            <LogIn className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t('Sign In', 'Mag-sign In')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="apple-press inline-flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#0A2540]/15 bg-[#F4F7FC] px-4 text-xs font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200 dark:hover:bg-[#102647]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('Map', 'Mapa')}</span>
          </button>
        </div>
      </section>
    </DriverGateShell>
  );
}
