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
    { value: 'light', label: t('Light', 'Liwanag'), icon: Sun },
    { value: 'dark', label: t('Dark', 'Dilim'), icon: Moon },
  ];

  const go = (path: string) => {
    onClose();
    navigateTo(path);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('Settings', 'Settings')}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-[#F7F5FC]/95 shadow-2xl backdrop-blur-xl dark:bg-[#0B0914]/95"
        onClick={(e) => e.stopPropagation()}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        <div className="flex items-center justify-between border-b border-violet-200/70 px-4 py-3 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
            {t('Settings', 'Settings')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close settings', 'Isara ang settings')}
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-full text-slate-500 transition active:scale-[0.97] hover:bg-violet-100/70 hover:text-violet-700 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
          <section className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">
              <Globe className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              {t('Language', 'Wika')}
            </label>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-violet-100/70 p-1 dark:bg-slate-900">
              {(['en', 'fil'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={lang === code}
                  onClick={() => setLang(code)}
                  className={`min-h-11 touch-manipulation rounded-lg px-3 text-sm font-bold transition active:scale-[0.97] ${
                    lang === code
                      ? 'bg-white text-violet-700 shadow-xs dark:bg-violet-950/80 dark:text-violet-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {code === 'en' ? 'EN' : 'FIL'}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
              {t('Theme', 'Tema')}
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-violet-100/70 p-1 dark:bg-slate-900">
              {themeOptions.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className={`flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition active:scale-[0.97] sm:text-sm ${
                    mode === value
                      ? 'bg-white text-violet-700 shadow-xs dark:bg-violet-950/80 dark:text-violet-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              ))}
            </div>
          </section>

          <div className="border-t border-violet-200/70 pt-4 dark:border-slate-800">
            <TrustedContactsSection
              contacts={contacts}
              syncing={syncingContacts}
              onAdd={onAddContact}
              onRemove={onRemoveContact}
            />
          </div>

          <div className="border-t border-violet-200/70 pt-4 dark:border-slate-800">
            <InstallAppCard roleLabel="Commuter" />
          </div>

          <section className="space-y-2 border-t border-violet-200/70 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-400">
              {t('Portals', 'Mga Portal')}
            </h3>
            {user ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-violet-200/60 bg-white p-3 dark:border-slate-800 dark:bg-[#131020]">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                    {profile?.full_name || user.email || t('Account', 'Account')}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {user.email} · {profile?.role ?? 'passenger'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex min-h-11 shrink-0 touch-manipulation items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition active:scale-[0.97] hover:bg-violet-50 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Sign Out', 'Sign Out')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => go('/login')}
                className="flex min-h-11 w-full touch-manipulation items-center justify-between rounded-xl border border-violet-200/70 bg-white px-3.5 text-sm font-bold text-slate-900 transition active:scale-[0.97] hover:bg-violet-50/70 dark:border-slate-800 dark:bg-[#131020] dark:text-slate-100"
              >
                <span className="flex items-center gap-2.5">
                  <LogIn className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  {t('Sign In', 'Sign In')}
                </span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => go('/driver')}
                className="flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-xl border border-violet-200/60 bg-white px-3 text-sm font-bold text-slate-800 transition active:scale-[0.97] hover:bg-violet-50/60 dark:border-slate-800 dark:bg-[#131020] dark:text-slate-200"
              >
                <BusFront className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>{t('Driver', 'Driver')}</span>
                {isApprovedDriver && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500" aria-label={t('Approved', 'Aprubado')} />
                )}
              </button>

              <button
                type="button"
                onClick={() => go('/supervisor')}
                className="flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-xl border border-violet-200/60 bg-white px-3 text-sm font-bold text-slate-800 transition active:scale-[0.97] hover:bg-violet-50/60 dark:border-slate-800 dark:bg-[#131020] dark:text-slate-200"
              >
                <Monitor className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <span>{t('Supervisor', 'Supervisor')}</span>
                {isAdmin && (
                  <span className="h-2 w-2 rounded-full bg-violet-500" aria-label="Admin" />
                )}
              </button>
            </div>
          </section>

          <section className="flex flex-wrap gap-2 border-t border-violet-200/70 pt-3 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <a href="/privacy" className="inline-flex min-h-11 touch-manipulation items-center gap-1 px-2 hover:text-violet-700 dark:hover:text-violet-400">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Privacy', 'Privacy')}
            </a>
            <a href="/support" className="inline-flex min-h-11 touch-manipulation items-center gap-1 px-2 hover:text-violet-700 dark:hover:text-violet-400">
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Support', 'Suporta')}
            </a>
            <a href="/fare-matrix" className="inline-flex min-h-11 touch-manipulation items-center gap-1 px-2 hover:text-violet-700 dark:hover:text-violet-400">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t('LTFRB', 'LTFRB')}
            </a>
          </section>
        </div>
      </div>
    </div>
  );
}
