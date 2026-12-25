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
  UserCog,
  X,
} from 'lucide-react';
import type { ThemeMode, TrustedContact } from '../core/types';
import { useSpringDrawer } from '../core/appleMotion';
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
  const { rendered, scrimProgress, isDragging, drawerProps, handleClose } = useSpringDrawer({
    open,
    onClose,
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleClose]);

  if (!rendered) return null;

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
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={t('Settings', 'Settings')}
    >
      <div
        aria-hidden="true"
        onClick={handleClose}
        className="absolute inset-0 bg-[#061121]/55 backdrop-blur-xs"
        style={{ opacity: scrimProgress }}
      />
      <div
        {...drawerProps}
        onClick={(e) => e.stopPropagation()}
        className={`apple-glass-thick relative flex h-full w-full max-w-md flex-col border-l border-[#0A2540]/12 dark:border-[#1E3A5F] ${
          isDragging ? 'cursor-grabbing select-none' : ''
        }`}
        style={{
          ...drawerProps.style,
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        <div className="flex items-center justify-between border-b border-[#0A2540]/10 px-4 py-3 dark:border-[#1E3A5F]">
          <h2 className="apple-display text-base font-bold text-[#0A2540] dark:text-slate-50">
            {t('Settings', 'Settings')}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t('Close settings', 'Isara ang settings')}
            className="apple-press inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-slate-300 dark:hover:bg-[#102647] dark:hover:text-[#FACC15]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
          <section className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-blue-200/80">
              <Globe className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
              {t('Language', 'Wika')}
            </label>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EBF2FF] p-1 dark:bg-[#081529]">
              {(['en', 'fil'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  data-lang-code={code}
                  aria-pressed={lang === code}
                  onClick={() => setLang(code)}
                  className={`apple-press min-h-11 rounded-lg px-3 text-sm font-bold ${
                    lang === code
                      ? 'bg-[#0A2540] text-white shadow-xs dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'text-[#0A2540]/75 hover:text-[#0A2540] dark:text-blue-100/75'
                  }`}
                >
                  {code === 'en' ? 'EN' : 'FIL'}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <label className="text-xs font-bold text-slate-600 dark:text-blue-200/80">
              {t('Theme', 'Tema')}
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EBF2FF] p-1 dark:bg-[#081529]">
              {themeOptions.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  data-theme-mode={value}
                  aria-label={value === 'auto' ? t('Auto theme', 'Auto na tema') : label}
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className={`apple-press flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold sm:text-sm ${
                    mode === value
                      ? 'bg-[#0A2540] text-white shadow-xs dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'text-[#0A2540]/75 hover:text-[#0A2540] dark:text-blue-100/75'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              ))}
            </div>
          </section>

          <div className="border-t border-[#0A2540]/10 pt-4 dark:border-[#1E3A5F]">
            <TrustedContactsSection
              contacts={contacts}
              syncing={syncingContacts}
              onAdd={onAddContact}
              onRemove={onRemoveContact}
            />
          </div>

          <div className="border-t border-[#0A2540]/10 pt-4 dark:border-[#1E3A5F]">
            <InstallAppCard roleLabel="Commuter" />
          </div>

          <section className="space-y-2 border-t border-[#0A2540]/10 pt-4 dark:border-[#1E3A5F]">
            <h3 className="text-xs font-bold text-slate-600 dark:text-blue-200/80">
              {t('Portals', 'Mga Portal')}
            </h3>
            {user ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => go('/login')}
                  className="apple-press flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[#0A2540]/12 bg-white/90 px-3.5 py-2.5 text-left hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:hover:bg-[#102647]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]">
                      <UserCog className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-[#0A2540] dark:text-slate-100">
                        {profile?.full_name || user.email || t('Account', 'Account')}
                      </span>
                      <span className="block truncate text-xs text-slate-500 dark:text-blue-200/70">
                        {user.email} · {profile?.role ?? 'passenger'}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-[#EBF2FF] px-2.5 py-1 text-[11px] font-bold text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                    {t('Account', 'Account')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="apple-press inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#0A2540]/15 bg-white/90 px-3 text-xs font-bold text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200 dark:hover:bg-[#102647]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Sign Out', 'Sign Out')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => go('/login')}
                className="apple-press flex min-h-11 w-full items-center justify-between rounded-xl border border-[#0A2540]/12 bg-white/90 px-3.5 text-sm font-bold text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
              >
                <span className="flex items-center gap-2.5">
                  <LogIn className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
                  {t('Sign In', 'Sign In')}
                </span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => go('/driver')}
                className="apple-press flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#0A2540]/12 bg-white/90 px-3 text-sm font-bold text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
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
                className="apple-press flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#0A2540]/12 bg-white/90 px-3 text-sm font-bold text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
              >
                <Monitor className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
                <span>{t('Supervisor', 'Supervisor')}</span>
                {isAdmin && (
                  <span className="h-2 w-2 rounded-full bg-[#FACC15]" aria-label="Admin" />
                )}
              </button>
            </div>
          </section>

          <section className="flex flex-wrap gap-2 border-t border-[#0A2540]/10 pt-3 text-xs font-semibold text-slate-600 dark:border-[#1E3A5F] dark:text-blue-200/75">
            <a href="/privacy" className="apple-press inline-flex min-h-11 items-center gap-1 px-2 hover:text-[#0A2540] dark:hover:text-[#FACC15]">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Privacy', 'Privacy')}
            </a>
            <a href="/support" className="apple-press inline-flex min-h-11 items-center gap-1 px-2 hover:text-[#0A2540] dark:hover:text-[#FACC15]">
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Support', 'Suporta')}
            </a>
            <a href="/fare-matrix" className="apple-press inline-flex min-h-11 items-center gap-1 px-2 hover:text-[#0A2540] dark:hover:text-[#FACC15]">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t('LTFRB', 'LTFRB')}
            </a>
          </section>
        </div>
      </div>
    </div>
  );
}
