import { ShieldCheck, Lock, LogIn, LogOut, Map, Car, Sun, Moon, Monitor, ExternalLink } from 'lucide-react';
import { InstallAppCard } from '../core/InstallAppCard';
import { useAuth } from '../core/auth';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import type { ThemeMode } from '../core/types';
import { Badge, Button, Card, cx } from './ui';

export function SupervisorAuthGate() {
  const { user, profile, loading, signOut } = useAuth();
  const { mode, setMode } = useTheme();
  const { lang, setLang, t } = useI18n();

  const themeOptions: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
    { value: 'auto', label: t('Auto', 'Auto'), icon: Monitor },
    { value: 'light', label: t('Light', 'Maliwanag'), icon: Sun },
    { value: 'dark', label: t('Dark', 'Madilim'), icon: Moon },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-100">
      <header className="apple-glass safe-pt mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 border-b border-[#0A2540]/8 bg-[#F4F7FC]/80 px-5 py-4 backdrop-blur-xl dark:border-[#1E3A5F]/60 dark:bg-[#061121]/80">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/25 dark:bg-[#FACC15] dark:text-[#0A2540]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="apple-display text-sm font-bold tracking-tight">EjeepHero Ops</p>
            <p className="text-xs font-medium text-[#0A2540]/70 dark:text-[#FACC15]">Makati R1</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#0A2540]/12 bg-white/95 p-1 backdrop-blur dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95">
            {themeOptions.map(opt => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMode(opt.value)}
                  className={cx(
                    'apple-press inline-flex min-h-9 touch-manipulation items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-transform duration-100 active:scale-[0.97]',
                    mode === opt.value
                      ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'text-[#0A2540]/70 hover:text-[#0A2540] dark:text-blue-200/75 dark:hover:text-white',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          <div className="inline-flex rounded-xl border border-[#0A2540]/12 bg-white/95 p-1 backdrop-blur dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95">
            {(['en', 'fil'] as const).map(code => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={cx(
                  'apple-press min-h-9 touch-manipulation rounded-lg px-2.5 text-xs font-semibold uppercase transition-transform duration-100 active:scale-[0.97]',
                  lang === code
                    ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'text-[#0A2540]/70 dark:text-blue-200/75',
                )}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-140px)] max-w-md flex-col items-center justify-center gap-4 px-4 py-8 sm:px-6">
        {loading ? (
          <Card className="w-full">
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-[#EBF2FF] border-t-[#0A2540] dark:border-[#1E3A5F] dark:border-t-[#FACC15]" />
              <p className="text-sm font-medium text-slate-600 dark:text-blue-200/75">
                {t('Checking access…', 'Sinusuri…')}
              </p>
            </div>
          </Card>
        ) : !user ? (
          <Card className="w-full">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF2FF] text-[#0A2540] dark:bg-[#FACC15]/15 dark:text-[#FACC15]">
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div>
                  <Badge tone="navy">{t('Ops Portal', 'Ops Portal')}</Badge>
                  <h1 className="apple-display mt-1.5 text-xl font-bold tracking-tight text-[#0A2540] dark:text-slate-50">
                    {t('Supervisor Sign-In', 'Sign-In ng Superbisor')}
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-blue-200/75">
                    {t('Approved account required.', 'Aprubadong account lang.')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button variant="primary" onClick={() => navigateTo('/login')} className="min-h-11 flex-1 touch-manipulation active:scale-[0.97]">
                  <LogIn className="h-4 w-4" />
                  <span>{t('Sign In', 'Mag-sign In')}</span>
                </Button>
                <Button variant="secondary" onClick={() => navigateTo('/')} className="min-h-11 touch-manipulation active:scale-[0.97]">
                  <Map className="h-4 w-4" />
                  <span>{t('Commuter', 'Pasahero')}</span>
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="w-full">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FEF9C3] text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]">
                  <Lock className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <Badge tone="yellow">{t('Restricted', 'Superbisor Lang')}</Badge>
                  <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#0A2540] dark:text-slate-50">
                    {t('Supervisor only', 'Para sa superbisor')}
                  </h1>
                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-blue-200/75">
                    <span className="font-semibold text-[#0A2540] dark:text-slate-100">{profile?.email || user.email || 'Account'}</span>
                    {' · '}
                    <span className="font-mono">{profile?.role ?? 'passenger'}</span>
                    {' · '}
                    <span className="font-mono">{profile?.status ?? 'pending'}</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" onClick={() => navigateTo('/')} className="min-h-11 touch-manipulation active:scale-[0.97]">
                  <Map className="h-4 w-4" />
                  <span>{t('Commuter', 'Pasahero')}</span>
                </Button>
                <Button variant="secondary" onClick={() => navigateTo('/driver')} className="min-h-11 touch-manipulation active:scale-[0.97]">
                  <Car className="h-4 w-4" />
                  <span>{t('Driver', 'Drayber')}</span>
                </Button>
                <Button variant="ghost" onClick={() => void signOut()} className="min-h-11 touch-manipulation active:scale-[0.97]">
                  <LogOut className="h-4 w-4" />
                  <span>{t('Sign Out', 'Mag-sign Out')}</span>
                </Button>
              </div>
            </div>
          </Card>
        )}

        <div className="w-full">
          <InstallAppCard roleLabel="Supervisor" />
        </div>
      </main>

      <footer className="safe-pb mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-5 px-6 py-4 text-xs text-slate-500 dark:text-blue-200/70">
        <a href="/fare-matrix" className="inline-flex items-center gap-1 hover:text-[#0A2540] dark:hover:text-[#FACC15]">
          <span>{t('Fares', 'Taripa')}</span>
          <ExternalLink className="h-3 w-3" />
        </a>
        <a href="/privacy" className="hover:text-[#0A2540] dark:hover:text-[#FACC15]">{t('Privacy', 'Privacy')}</a>
        <a href="/support" className="hover:text-[#0A2540] dark:hover:text-[#FACC15]">{t('Support', 'Suporta')}</a>
      </footer>
    </div>
  );
}
