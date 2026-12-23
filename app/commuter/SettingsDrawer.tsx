import { useEffect } from 'react';
import {
  BusFront,
  ExternalLink,
  Globe,
  HelpCircle,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Shield,
  Sun,
  SunMoon,
  X,
} from 'lucide-react';
import type { ThemeMode, TrustedContact } from '../core/types';
import { InstallAppCard } from '../core/InstallAppCard';
import { useAuth } from '../core/auth';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import { TrustedContactsSection } from './TrustedContactsSection';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  contacts: TrustedContact[];
  syncingContacts: boolean;
  onAddContact: (name: string, phone: string) => Promise<{ ok: boolean; error?: string }>;
  onRemoveContact: (phone: string) => Promise<void>;
}

export function SettingsDrawer({
  open,
  onClose,
  contacts,
  syncingContacts,
  onAddContact,
  onRemoveContact,
}: SettingsDrawerProps) {
  const { user, profile, isAdmin, isApprovedDriver, signOut } = useAuth();
  const { mode, setMode } = useTheme();
  const { lang, setLang, t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const themeOptions: { value: ThemeMode; label: string; icon: typeof SunMoon }[] = [
    { value: 'auto', label: t('Auto', 'Auto'), icon: SunMoon },
    { value: 'light', label: t('Light', 'Maliwanag'), icon: Sun },
    { value: 'dark', label: t('Dark', 'Madilim'), icon: Moon },
  ];

  const go = (path: string) => {
    onClose();
    navigateTo(path);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t('Commuter Settings', 'Settings ng Pasahero')}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            {t('Settings & Account', 'Settings at Account')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close settings', 'Isara ang settings')}
            className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
          {/* Wide EN | Filipino segmented toggle (never clips at 390px) */}
          <section className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Language / Wika', 'Wika / Language')}
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              {(['en', 'fil'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={lang === code}
                  onClick={() => setLang(code)}
                  className={`min-h-10 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    lang === code
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {code === 'en' ? 'English (EN)' : 'Filipino'}
                </button>
              ))}
            </div>
          </section>

          {/* Full-width Auto | Light / Maliwanag | Dark / Madilim control */}
          <section className="space-y-2">
            <label className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {t('Appearance', 'Hitsura')}
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              {themeOptions.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-center text-xs font-semibold leading-tight transition sm:flex-row sm:gap-1.5 sm:text-sm ${
                    mode === value
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              ))}
            </div>
          </section>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <TrustedContactsSection
              contacts={contacts}
              syncing={syncingContacts}
              onAdd={onAddContact}
              onRemove={onRemoveContact}
            />
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <InstallAppCard roleLabel="Commuter" />
          </div>

          <section className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {t('Account & Portals', 'Account at Mga Portal')}
            </h3>
            {user ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {profile?.full_name || user.email || t('Signed-in Account', 'Naka-sign in')}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {user.email} · {profile?.role ?? 'passenger'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Sign Out', 'Mag-sign out')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => go('/login')}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              >
                <span className="flex items-center gap-2.5">
                  <LogIn className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  {t('Sign In / Account', 'Mag-sign in / Account')}
                </span>
                <span className="text-xs font-normal text-slate-500">{t('Optional', 'Opsyonal')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => go('/driver')}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200"
            >
              <span className="flex items-center gap-2.5">
                <BusFront className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                {t('Driver Shift Mode', 'Driver Shift Mode')}
              </span>
              {isApprovedDriver && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  {t('Approved', 'Aprubado')}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => go('/supervisor')}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200"
            >
              <span className="flex items-center gap-2.5">
                <Monitor className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                {t('Supervisor PC Portal', 'Supervisor PC Portal')}
              </span>
              {isAdmin && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  Admin
                </span>
              )}
            </button>
          </section>

          <section className="flex flex-wrap gap-3 border-t border-slate-200 pt-3.5 text-xs font-medium text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <a href="/privacy" className="inline-flex items-center gap-1 hover:text-blue-600">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Privacy Policy', 'Patakaran sa Privacy')}
            </a>
            <a href="/support" className="inline-flex items-center gap-1 hover:text-blue-600">
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Support & Hotlines', 'Suporta at Hotlines')}
            </a>
            <a href="/fare-matrix" className="inline-flex items-center gap-1 hover:text-blue-600">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t('LTFRB Matrix', 'LTFRB Matrix')}
            </a>
          </section>
        </div>
      </div>
    </div>
  );
}
