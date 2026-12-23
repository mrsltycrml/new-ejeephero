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
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="safe-pt mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0066CC] text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold tracking-tight">EjeepHero Supervisor</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('e-Sakay Makati Fleet Control Portal', 'e-Sakay Makati Kontrol ng Flota')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {themeOptions.map(opt => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMode(opt.value)}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors',
                    mode === opt.value
                      ? 'bg-[#0066CC] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {(['en', 'fil'] as const).map(code => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={cx(
                  'rounded-md px-2.5 py-1 text-xs font-semibold uppercase transition-colors',
                  lang === code
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300',
                )}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-140px)] max-w-xl flex-col items-center justify-center gap-4 px-4 py-8 sm:px-6">
        {loading ? (
          <Card className="w-full">
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-[#0066CC] dark:border-slate-700" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {t('Checking supervisor credentials…', 'Sinusuri ang kredensyal ng superbisor…')}
              </p>
            </div>
          </Card>
        ) : !user ? (
          <Card className="w-full">
            <div className="space-y-5">
              <div className="flex items-start gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0066CC] dark:bg-blue-500/15 dark:text-blue-300">
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div>
                  <Badge tone="blue">{t('PC Operations Portal', 'PC Portal ng Operasyon')}</Badge>
                  <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {t('Supervisor Sign-In Required', 'Kinakailangan ang Sign-In ng Superbisor')}
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {t(
                      'Sign in with an approved e-Sakay supervisor account to monitor live Makati Route 1 units, dispatch SOS incidents, audit compliance, and run the Objective 6 QA Lab.',
                      'Mag-sign in gamit ang aprubadong account ng superbisor upang subaybayan ang mga e-jeep sa Makati Route 1, rumesponde sa SOS, at gamitin ang QA Lab.',
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button variant="primary" onClick={() => navigateTo('/login')} className="flex-1">
                  <LogIn className="h-4 w-4" />
                  <span>{t('Sign In as Supervisor', 'Mag-sign In Bilang Superbisor')}</span>
                </Button>
                <Button variant="secondary" onClick={() => navigateTo('/')}>
                  <Map className="h-4 w-4" />
                  <span>{t('Commuter Live Map', 'Mapa ng Pasahero')}</span>
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="w-full">
            <div className="space-y-5">
              <div className="flex items-start gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  <Lock className="h-6 w-6" />
                </span>
                <div>
                  <Badge tone="amber">{t('Supervisor Access Required', 'Para sa Superbisor Lamang')}</Badge>
                  <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {t('This account does not have supervisor access', 'Walang pahintulot bilang superbisor ang account na ito')}
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {t(
                      'Signed in as',
                      'Naka-sign in bilang',
                    )}{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{profile?.email || user.email || 'Account'}</span>{' '}
                    ({t('role', 'papel')}: <span className="font-mono">{profile?.role ?? 'passenger'}</span>,{' '}
                    {t('status', 'estado')}: <span className="font-mono">{profile?.status ?? 'pending'}</span>).
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button variant="primary" onClick={() => navigateTo('/')}>
                  <Map className="h-4 w-4" />
                  <span>{t('Go to Commuter App', 'Pumunta sa Pasahero')}</span>
                </Button>
                <Button variant="secondary" onClick={() => navigateTo('/driver')}>
                  <Car className="h-4 w-4" />
                  <span>{t('Go to Driver Cockpit', 'Pumunta sa Drayber')}</span>
                </Button>
                <Button variant="ghost" onClick={() => void signOut()}>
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

      <footer className="safe-pb mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-5 px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
        <a href="/fare-matrix" className="inline-flex items-center gap-1 hover:text-[#0066CC]">
          <span>{t('LTFRB Fare Matrix', 'Taripa ng LTFRB')}</span>
          <ExternalLink className="h-3 w-3" />
        </a>
        <a href="/privacy" className="hover:text-[#0066CC]">{t('Privacy Policy', 'Patakaran sa Privacy')}</a>
        <a href="/support" className="hover:text-[#0066CC]">{t('Support & Hotlines', 'Suporta at Hotline')}</a>
      </footer>
    </div>
  );
}
