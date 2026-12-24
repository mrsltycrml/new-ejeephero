import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bus,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Map as MapIcon,
  Moon,
  PencilLine,
  ShieldCheck,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { useTheme } from '../core/theme';
import { navigateTo } from '../core/transitStore';
import type { UserProfile } from '../core/types';

interface AuthScreensProps {
  initialMode?: 'login' | 'register';
}

type StrengthLevel = 'weak' | 'fair' | 'strong';

function getPasswordStrength(value: string): { level: StrengthLevel; score: number } {
  if (value.length < 8) return { level: 'weak', score: 1 };
  let checks = 0;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) checks += 1;
  if (/\d/.test(value)) checks += 1;
  if (/[^a-zA-Z0-9]/.test(value)) checks += 1;
  if (value.length >= 12) checks += 1;
  if (checks >= 3) return { level: 'strong', score: 3 };
  if (checks >= 1) return { level: 'fair', score: 2 };
  return { level: 'weak', score: 1 };
}

function getInitials(fullName: string | null | undefined, email: string | null | undefined): string {
  const source = (fullName || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function routeAfterAuth(profile: UserProfile | null): void {
  if (
    profile &&
    profile.status === 'approved' &&
    (profile.is_admin || profile.role === 'admin' || profile.role === 'supervisor')
  ) {
    navigateTo('/supervisor');
    return;
  }
  if (profile?.role === 'driver') {
    navigateTo('/driver');
    return;
  }
  navigateTo('/');
}

function PasswordStrengthMeter({
  password,
  t,
}: {
  password: string;
  t: (en: string, fil: string) => string;
}) {
  if (!password) return null;
  const { level, score } = getPasswordStrength(password);
  const label =
    level === 'strong'
      ? t('Strong', 'Malakas')
      : level === 'fair'
        ? t('Fair', 'Katamtaman')
        : t('Weak', 'Mahina');
  const activeColor =
    level === 'strong'
      ? 'bg-emerald-500'
      : level === 'fair'
        ? 'bg-[#FACC15]'
        : 'bg-red-500';
  const labelColor =
    level === 'strong'
      ? 'text-emerald-700 dark:text-emerald-300'
      : level === 'fair'
        ? 'text-[#854D0E] dark:text-[#FACC15]'
        : 'text-red-600 dark:text-red-400';

  return (
    <div className="mt-2 flex items-center gap-2" aria-live="polite">
      <div className="grid flex-1 grid-cols-3 gap-1">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`h-1.5 rounded-full transition-colors duration-200 ${
              step <= score ? activeColor : 'bg-[#0A2540]/10 dark:bg-[#1E3A5F]'
            }`}
          />
        ))}
      </div>
      <span className={`text-[11px] font-bold whitespace-nowrap ${labelColor}`}>
        {label}
        {password.length < 8 ? ` · 8+` : ''}
      </span>
    </div>
  );
}

const INPUT_CLASS =
  'min-h-11 w-full rounded-2xl border border-[#0A2540]/15 bg-white px-3.5 text-base text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/15 sm:text-sm dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-[#FACC15] dark:focus:ring-[#FACC15]/20';

const PRIMARY_BTN_CLASS =
  'apple-press inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#0A2540] px-4 text-sm font-extrabold text-white shadow-sm shadow-[#0A2540]/20 transition-transform duration-100 active:scale-[0.97] hover:bg-[#103466] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]';

export function AuthScreens({ initialMode = 'login' }: AuthScreensProps) {
  const {
    user,
    profile,
    loading,
    isAdmin,
    isApprovedDriver,
    recoveryMode,
    clearRecoveryMode,
    signIn,
    signUp,
    resetPassword,
    updateDisplayName,
    updatePassword,
    deleteAccount,
    signOut,
  } = useAuth();
  const { lang, setLang, t } = useI18n();
  const { isDark, setMode } = useTheme();

  const [authTab, setAuthTab] = useState<'login' | 'register'>(initialMode);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [role, setRole] = useState<'passenger' | 'driver'>('passenger');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Recovery mode state
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);

  // Account Hub inline controls
  const [editNameOpen, setEditNameOpen] = useState(false);
  const [editNameValue, setEditNameValue] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [accountBusy, setAccountBusy] = useState<'name' | 'password' | 'delete' | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);

  useEffect(() => {
    setAuthTab(initialMode);
    setForgotMode(false);
    setResetSent(false);
    setFormError(null);
    setNotice(null);
  }, [initialMode]);

  useEffect(() => {
    if (profile?.full_name) {
      setEditNameValue(profile.full_name);
    }
  }, [profile?.full_name]);

  const switchTab = (next: 'login' | 'register') => {
    setAuthTab(next);
    setForgotMode(false);
    setResetSent(false);
    setFormError(null);
    setNotice(null);
    navigateTo(next === 'register' ? '/register' : '/login');
  };

  const handleOpenForgot = () => {
    setForgotMode(true);
    setResetSent(false);
    setFormError(null);
    setNotice(null);
  };

  const handleExitForgot = () => {
    setForgotMode(false);
    setResetSent(false);
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setNotice(null);

    const cleanEmail = email.trim();

    if (forgotMode) {
      if (!cleanEmail) {
        setFormError(t('Enter your email.', 'Ilagay ang email.'));
        return;
      }
      setSubmitting(true);
      try {
        const res = await resetPassword(cleanEmail);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        setResetSent(true);
        setNotice(t('Reset link sent. Check your email.', 'Naipadala ang reset link sa email.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!cleanEmail || !password) {
      setFormError(t('Enter email & password.', 'Ilagay ang email at password.'));
      return;
    }

    if (authTab === 'register') {
      if (fullName.trim().length < 2) {
        setFormError(t('Enter full name.', 'Ilagay ang buong pangalan.'));
        return;
      }
      if (password.length < 8) {
        setFormError(t('Min 8 characters.', 'Min 8 karakter.'));
        return;
      }
    }

    setSubmitting(true);
    try {
      if (authTab === 'login') {
        const res = await signIn(cleanEmail, password);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        routeAfterAuth(res.profile ?? null);
      } else {
        const res = await signUp(cleanEmail, password, fullName.trim(), role);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        if (res.needsEmailConfirm) {
          setNotice(
            role === 'driver'
              ? t('Verify email · Pending supervisor approval.', 'I-verify ang email · Hintayin ang supervisor.')
              : t('Check email to verify.', 'I-verify sa email.'),
          );
          setAuthTab('login');
          setPassword('');
          return;
        }
        routeAfterAuth(res.profile ?? null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setAccountNotice(null);
    if (recoveryPassword.length < 8) {
      setFormError(t('Min 8 characters.', 'Min 8 karakter.'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await updatePassword(recoveryPassword);
      if (res.error) {
        setFormError(res.error);
        return;
      }
      setRecoveryPassword('');
      setAccountNotice(t('Password updated.', 'Na-update ang password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAccountError(null);
    setAccountNotice(null);
    const clean = editNameValue.trim();
    if (clean.length < 2 || clean.length > 80) {
      setAccountError(t('Name must be 2–80 chars.', '2–80 karakter ang pangalan.'));
      return;
    }
    setAccountBusy('name');
    try {
      const res = await updateDisplayName(clean);
      if (res.error) {
        setAccountError(res.error);
        return;
      }
      setEditNameOpen(false);
      setAccountNotice(t('Name updated.', 'Na-update ang pangalan.'));
    } finally {
      setAccountBusy(null);
    }
  };

  const handleSavePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAccountError(null);
    setAccountNotice(null);
    if (newPassword.length < 8) {
      setAccountError(t('Min 8 characters.', 'Min 8 karakter.'));
      return;
    }
    setAccountBusy('password');
    try {
      const res = await updatePassword(newPassword);
      if (res.error) {
        setAccountError(res.error);
        return;
      }
      setNewPassword('');
      setPasswordOpen(false);
      setAccountNotice(t('Password updated.', 'Na-update ang password.'));
    } finally {
      setAccountBusy(null);
    }
  };

  const handleConfirmDelete = async () => {
    setAccountError(null);
    setAccountNotice(null);
    setAccountBusy('delete');
    try {
      const res = await deleteAccount();
      if (res.error) {
        setAccountError(res.error);
        return;
      }
      setConfirmDeleteOpen(false);
      setAuthTab('login');
      setForgotMode(false);
      setNotice(t('Account deleted.', 'Nabura na ang account.'));
    } finally {
      setAccountBusy(null);
    }
  };

  const roleLabel =
    profile?.role === 'passenger'
      ? t('Commuter', 'Pasahero')
      : profile?.role === 'supervisor'
        ? t('Supervisor', 'Supervisor')
        : profile?.role === 'admin'
          ? t('Admin', 'Admin')
          : profile?.role === 'driver'
            ? t('Driver', 'Drayber')
            : t('Commuter', 'Pasahero');

  const cardClass =
    'apple-glass rounded-3xl border border-[#0A2540]/12 bg-white/95 p-5 shadow-xl shadow-[#0A2540]/10 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95';

  return (
    <div className="flex min-h-dvh flex-col bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-100">
      <header className="apple-glass safe-pt sticky top-0 z-10 border-b border-[#0A2540]/10 bg-[#F4F7FC]/90 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#061121]/90">
        <div className="mx-auto flex max-w-md items-center justify-between px-3 py-2">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="apple-press inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] dark:text-slate-100 dark:hover:bg-[#102647]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('Map', 'Mapa')}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
              className="apple-press inline-flex h-11 min-w-11 items-center justify-center rounded-xl border border-[#0A2540]/12 bg-white px-2.5 text-xs font-extrabold text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:bg-[#102647]"
              aria-label={t('Switch language', 'Palitan ang wika')}
            >
              {lang === 'en' ? 'EN' : 'FIL'}
            </button>
            <button
              type="button"
              onClick={() => setMode(isDark ? 'light' : 'dark')}
              className="apple-press inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#0A2540]/12 bg-white text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-[#FACC15] dark:hover:bg-[#102647]"
              aria-label={t('Toggle dark mode', 'Palitan ang tema')}
            >
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-6">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] shadow-lg shadow-[#0A2540]/20 dark:bg-[#FACC15] dark:text-[#0A2540]">
            <Bus className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="apple-display text-2xl font-extrabold tracking-tight text-[#0A2540] dark:text-white">
            EjeepHero
          </h1>
          <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-300/80">
            e-Sakay · Route 1
          </p>
        </div>

        {loading ? (
          <section className={`${cardClass} flex flex-col items-center gap-3 py-10`} aria-busy="true">
            <span className="h-7 w-7 animate-spin rounded-full border-[2.5px] border-[#0A2540]/15 border-t-[#0A2540] dark:border-[#1E3A5F] dark:border-t-[#FACC15]" />
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-300">
              {t('Loading…', 'Naglo-load…')}
            </p>
          </section>
        ) : recoveryMode ? (
          <section className={cardClass}>
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="apple-display text-lg font-extrabold tracking-tight text-[#0A2540] dark:text-white">
                  {t('New Password', 'Bagong Password')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-300/80">
                  {t('Min 8 characters', 'Min 8 karakter')}
                </p>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-3.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleRecoverySubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="recovery-password"
                  className="mb-1 block text-xs font-bold text-[#0A2540] dark:text-slate-100"
                >
                  {t('New Password', 'Bagong Password')}
                </label>
                <div className="relative">
                  <input
                    id="recovery-password"
                    type={showRecoveryPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={recoveryPassword}
                    onChange={(e) => setRecoveryPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${INPUT_CLASS} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRecoveryPassword((prev) => !prev)}
                    aria-label={showRecoveryPassword ? t('Hide password', 'Itago') : t('Show password', 'Ipakita')}
                    className="apple-press absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 transition-transform duration-100 active:scale-[0.95] hover:text-[#0A2540] dark:hover:text-[#FACC15]"
                  >
                    {showRecoveryPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <PasswordStrengthMeter password={recoveryPassword} t={t} />
              </div>

              <button type="submit" disabled={submitting} className={PRIMARY_BTN_CLASS}>
                {submitting ? t('Saving…', 'Sine-save…') : t('Save', 'I-save')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setRecoveryPassword('');
                  clearRecoveryMode();
                }}
                className="apple-press min-h-11 w-full rounded-2xl text-xs font-bold text-slate-600 transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-slate-300 dark:hover:bg-[#102647] dark:hover:text-white"
              >
                {t('Cancel', 'Kanselahin')}
              </button>
            </form>
          </section>
        ) : user ? (
          <section className={cardClass}>
            {/* Identity Header */}
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0A2540] text-base font-extrabold tracking-tight text-[#FACC15] shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]">
                {getInitials(profile?.full_name, user.email)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-extrabold tracking-tight text-[#0A2540] dark:text-white">
                  {profile?.full_name || user.email}
                </p>
                {user.email && (
                  <p className="truncate text-xs text-slate-500 dark:text-slate-300/80">{user.email}</p>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-full bg-[#EBF2FF] px-2.5 py-0.5 text-xs font-bold text-[#0A2540] dark:bg-[#102647] dark:text-slate-100">
                {roleLabel}
              </span>
              <span
                className={
                  profile?.status === 'approved'
                    ? 'inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold capitalize text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'inline-flex items-center gap-1 rounded-full bg-[#FEF9C3] px-2.5 py-0.5 text-xs font-bold capitalize text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]'
                }
              >
                {profile?.status === 'approved' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {profile?.status || 'pending'}
              </span>
            </div>

            {accountNotice && (
              <div
                role="status"
                className="mt-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              >
                {accountNotice}
              </div>
            )}

            {accountError && (
              <div
                role="alert"
                className="mt-3.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {accountError}
              </div>
            )}

            {/* Quick Launch Portals */}
            <div className="mt-4 grid gap-2">
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className={PRIMARY_BTN_CLASS}
              >
                <MapIcon className="h-4 w-4" aria-hidden="true" />
                <span>{t('Map', 'Mapa')}</span>
              </button>

              {(isApprovedDriver || profile?.role === 'driver' || isAdmin) && (
                <button
                  type="button"
                  onClick={() => navigateTo('/driver')}
                  className="apple-press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#0A2540]/15 bg-white px-4 text-sm font-bold text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
                >
                  <Bus className="h-4 w-4" aria-hidden="true" />
                  <span>{t('Driver', 'Drayber')}</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigateTo('/supervisor')}
                  className="apple-press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#0A2540]/20 bg-[#EBF2FF] px-4 text-sm font-bold text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#DCE8FF] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FACC15] dark:hover:bg-[#17335D]"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{t('Supervisor', 'Supervisor')}</span>
                </button>
              )}
            </div>

            {/* Inline Account Settings */}
            <div className="mt-4 divide-y divide-[#0A2540]/10 overflow-hidden rounded-2xl border border-[#0A2540]/10 bg-[#F4F7FC]/70 dark:divide-[#1E3A5F] dark:border-[#1E3A5F] dark:bg-[#081529]">
              {/* Edit Name */}
              <div>
                <button
                  type="button"
                  aria-expanded={editNameOpen}
                  onClick={() => {
                    setEditNameOpen((v) => !v);
                    setAccountError(null);
                    setAccountNotice(null);
                  }}
                  className="apple-press flex min-h-11 w-full items-center justify-between px-3.5 text-sm font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF]/70 dark:text-slate-100 dark:hover:bg-[#102647]/60"
                >
                  <span className="inline-flex items-center gap-2">
                    <PencilLine className="h-4 w-4 text-[#0A2540]/70 dark:text-[#FACC15]" aria-hidden="true" />
                    {t('Edit Name', 'Pangalan')}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${editNameOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {editNameOpen && (
                  <form onSubmit={handleSaveName} className="space-y-2.5 px-3.5 pb-3.5">
                    <input
                      type="text"
                      aria-label={t('Display name', 'Pangalan')}
                      required
                      minLength={2}
                      maxLength={80}
                      value={editNameValue}
                      onChange={(e) => setEditNameValue(e.target.value)}
                      placeholder="Juan Dela Cruz"
                      className={INPUT_CLASS}
                    />
                    <button
                      type="submit"
                      disabled={accountBusy === 'name'}
                      className={PRIMARY_BTN_CLASS}
                    >
                      {accountBusy === 'name' ? t('Saving…', 'Sine-save…') : t('Save', 'I-save')}
                    </button>
                  </form>
                )}
              </div>

              {/* Change Password */}
              <div>
                <button
                  type="button"
                  aria-expanded={passwordOpen}
                  onClick={() => {
                    setPasswordOpen((v) => !v);
                    setAccountError(null);
                    setAccountNotice(null);
                  }}
                  className="apple-press flex min-h-11 w-full items-center justify-between px-3.5 text-sm font-bold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF]/70 dark:text-slate-100 dark:hover:bg-[#102647]/60"
                >
                  <span className="inline-flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#0A2540]/70 dark:text-[#FACC15]" aria-hidden="true" />
                    {t('Password', 'Password')}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${passwordOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {passwordOpen && (
                  <form onSubmit={handleSavePassword} className="space-y-2.5 px-3.5 pb-3.5">
                    <div className="relative">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        aria-label={t('New password', 'Bagong password')}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder={t('New password', 'Bagong password')}
                        className={`${INPUT_CLASS} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? t('Hide password', 'Itago') : t('Show password', 'Ipakita')}
                        className="apple-press absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 transition-transform duration-100 active:scale-[0.95] hover:text-[#0A2540] dark:hover:text-[#FACC15]"
                      >
                        {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <PasswordStrengthMeter password={newPassword} t={t} />
                    <button
                      type="submit"
                      disabled={accountBusy === 'password'}
                      className={PRIMARY_BTN_CLASS}
                    >
                      {accountBusy === 'password' ? t('Saving…', 'Sine-save…') : t('Save', 'I-save')}
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Session & Danger Actions */}
            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => void signOut()}
                className="apple-press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#0A2540]/12 bg-white px-4 text-sm font-bold text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{t('Sign Out', 'Mag-out')}</span>
              </button>

              {!confirmDeleteOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteOpen(true);
                    setAccountError(null);
                  }}
                  className="apple-press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#DC2626] transition-transform duration-100 active:scale-[0.97] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Delete Account', 'Burahin ang Account')}</span>
                </button>
              ) : (
                <div className="rounded-2xl border border-[#DC2626]/30 bg-red-50/90 p-3 dark:border-red-500/40 dark:bg-red-950/35">
                  <p className="text-center text-xs font-bold text-[#DC2626] dark:text-red-300">
                    {t('Deletes profile & saved data.', 'Mabubura ang profile at data.')}
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={accountBusy === 'delete'}
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="apple-press min-h-11 rounded-xl border border-[#0A2540]/15 bg-white px-3 text-xs font-bold text-[#0A2540] transition-transform duration-100 active:scale-[0.97] hover:bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100"
                    >
                      {t('Cancel', 'Kanselahin')}
                    </button>
                    <button
                      type="button"
                      disabled={accountBusy === 'delete'}
                      onClick={() => void handleConfirmDelete()}
                      className="apple-press min-h-11 rounded-xl bg-[#DC2626] px-3 text-xs font-extrabold text-white transition-transform duration-100 active:scale-[0.97] hover:bg-red-700 disabled:opacity-60"
                    >
                      {accountBusy === 'delete'
                        ? t('Deleting…', 'Binubura…')
                        : t('Confirm Delete', 'Kumpirmahin')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className={cardClass}>
            {!forgotMode ? (
              <div
                role="tablist"
                aria-label={t('Auth mode', 'Mode')}
                className="mb-4 grid grid-cols-2 rounded-2xl bg-[#EBF2FF] p-1 dark:bg-[#081529]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'login'}
                  onClick={() => switchTab('login')}
                  className={`apple-press min-h-11 rounded-xl text-sm font-extrabold transition-transform duration-100 active:scale-[0.97] ${
                    authTab === 'login'
                      ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'text-[#0A2540]/70 hover:text-[#0A2540] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {t('Sign In', 'Sign In')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'register'}
                  onClick={() => switchTab('register')}
                  className={`apple-press min-h-11 rounded-xl text-sm font-extrabold transition-transform duration-100 active:scale-[0.97] ${
                    authTab === 'register'
                      ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                      : 'text-[#0A2540]/70 hover:text-[#0A2540] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {t('Sign Up', 'Sign Up')}
                </button>
              </div>
            ) : (
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="apple-display text-lg font-extrabold tracking-tight text-[#0A2540] dark:text-white">
                  {t('Reset Password', 'I-reset ang Password')}
                </h2>
                <button
                  type="button"
                  onClick={handleExitForgot}
                  className="apple-press inline-flex min-h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-[#0A2540]/75 transition-transform duration-100 active:scale-[0.97] hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-[#FACC15] dark:hover:bg-[#102647]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Back', 'Balik')}</span>
                </button>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="mb-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              >
                {notice}
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="mb-3.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {!forgotMode && authTab === 'register' && (
                <>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('Role', 'Role')}>
                    <button
                      type="button"
                      aria-pressed={role === 'passenger'}
                      onClick={() => setRole('passenger')}
                      className={`apple-press flex min-h-11 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold transition-transform duration-100 active:scale-[0.97] ${
                        role === 'passenger'
                          ? 'border-[#0A2540] bg-[#EBF2FF] text-[#0A2540] dark:border-[#FACC15] dark:bg-[#102647] dark:text-[#FACC15]'
                          : 'border-[#0A2540]/12 bg-white text-slate-600 hover:bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-300'
                      }`}
                    >
                      <User className="h-4 w-4" aria-hidden="true" />
                      <span>{t('Commuter', 'Pasahero')}</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={role === 'driver'}
                      onClick={() => setRole('driver')}
                      className={`apple-press flex min-h-11 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold transition-transform duration-100 active:scale-[0.97] ${
                        role === 'driver'
                          ? 'border-[#0A2540] bg-[#EBF2FF] text-[#0A2540] dark:border-[#FACC15] dark:bg-[#102647] dark:text-[#FACC15]'
                          : 'border-[#0A2540]/12 bg-white text-slate-600 hover:bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-300'
                      }`}
                    >
                      <Bus className="h-4 w-4" aria-hidden="true" />
                      <span>{t('Driver', 'Drayber')}</span>
                    </button>
                  </div>

                  {role === 'driver' && (
                    <p className="rounded-xl border border-[#FACC15]/70 bg-[#FEF9C3] px-3 py-2 text-center text-[11px] font-semibold text-[#854D0E] dark:border-[#FACC15]/40 dark:bg-[#1C2A3F] dark:text-[#FACC15]">
                      {t('Supervisor approval required', 'Kailangan ng supervisor approval')}
                    </p>
                  )}

                  <div>
                    <label
                      htmlFor="auth-full-name"
                      className="mb-1 block text-xs font-bold text-[#0A2540] dark:text-slate-100"
                    >
                      {t('Name', 'Pangalan')}
                    </label>
                    <input
                      id="auth-full-name"
                      type="text"
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={80}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Juan Dela Cruz"
                      className={INPUT_CLASS}
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1 block text-xs font-bold text-[#0A2540] dark:text-slate-100"
                >
                  {t('Email', 'Email')}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={INPUT_CLASS}
                />
              </div>

              {!forgotMode && (
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label
                      htmlFor="auth-password"
                      className="text-xs font-bold text-[#0A2540] dark:text-slate-100"
                    >
                      {t('Password', 'Password')}
                    </label>
                    {authTab === 'login' && (
                      <button
                        type="button"
                        onClick={handleOpenForgot}
                        className="apple-press rounded-lg px-1.5 py-0.5 text-xs font-bold text-[#0A2540]/75 transition-transform duration-100 active:scale-[0.96] hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-[#FACC15] dark:hover:bg-[#102647]"
                      >
                        {t('Forgot?', 'Nakalimutan?')}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                      required
                      minLength={authTab === 'register' ? 8 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`${INPUT_CLASS} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('Hide password', 'Itago') : t('Show password', 'Ipakita')}
                      className="apple-press absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 transition-transform duration-100 active:scale-[0.95] hover:text-[#0A2540] dark:hover:text-[#FACC15]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {authTab === 'register' && <PasswordStrengthMeter password={password} t={t} />}
                </div>
              )}

              <button type="submit" disabled={submitting} className={PRIMARY_BTN_CLASS}>
                {submitting
                  ? t('Wait…', 'Sandali…')
                  : forgotMode
                    ? resetSent
                      ? t('Resend Link', 'Ipadala Ulit')
                      : t('Send Link', 'Ipadala')
                    : authTab === 'login'
                      ? t('Sign In', 'Sign In')
                      : t('Sign Up', 'Sign Up')}
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] font-medium text-slate-500 dark:text-slate-300/75">
              {forgotMode
                ? t('Open the email link to set a new password.', 'Buksan ang link sa email para magpalit.')
                : t('No login needed to track live.', 'Track live nang walang login.')}
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
